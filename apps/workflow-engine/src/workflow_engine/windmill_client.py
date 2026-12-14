"""Lightweight synchronous Windmill REST client and path-safety helpers."""

from __future__ import annotations

import copy
import os
import re
from dataclasses import dataclass
from typing import Any, Literal

import httpx

ACTION_KEY_PATTERN = re.compile(r"^[a-z0-9_]+(\.[a-z0-9_]+)*$")


@dataclass(frozen=True)
class WindmillConfig:
    """Runtime configuration for Windmill connector dispatch and reconciliation."""

    connector_backend: str = "local"
    base_url: str = "http://127.0.0.1:8000"
    public_url: str = "http://127.0.0.1:8000"
    workspace: str = "admins"
    token: str = ""
    connector_root: str = "f/connectors"
    internal_url: str = "http://workflow-engine:8090"
    max_output_bytes: int = 65536
    max_dispatched_sec: int = 14400

    @classmethod
    def from_env(cls) -> WindmillConfig:
        base_url = os.environ.get("WINDMILL_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
        public_url = (os.environ.get("WINDMILL_PUBLIC_URL") or base_url).rstrip("/")
        return cls(
            connector_backend=os.environ.get("CONNECTOR_BACKEND", "local").strip().lower(),
            base_url=base_url,
            public_url=public_url,
            workspace=os.environ.get("WINDMILL_WORKSPACE", "admins").strip() or "admins",
            token=os.environ.get("WINDMILL_TOKEN", ""),
            connector_root=(
                os.environ.get("WINDMILL_CONNECTOR_ROOT", "f/connectors").strip("/")
                or "f/connectors"
            ),
            internal_url=os.environ.get(
                "WORKFLOW_ENGINE_INTERNAL_URL", "http://workflow-engine:8090"
            ).rstrip("/"),
            max_output_bytes=int(os.environ.get("WORKFLOW_JOB_MAX_OUTPUT_BYTES", "65536")),
            max_dispatched_sec=int(os.environ.get("WORKFLOW_JOB_MAX_DISPATCHED_SEC", "14400")),
        )


@dataclass(frozen=True)
class WindmillJobState:
    """Normalized Windmill job status returned by get_job_status."""

    status: Literal["running", "completed", "failed", "cancelled"]
    result: Any = None
    error: str | None = None


def resolve_script_path(action_key: str, connector_root: str = "f/connectors") -> str:
    """Validates action_key against allowlist and maps it to a Windmill script path."""
    if not action_key or not ACTION_KEY_PATTERN.match(action_key):
        raise ValueError(
            f"Invalid action_key {action_key!r}: must match ^[a-z0-9_]+(\\.[a-z0-9_]+)*$"
        )
    root = connector_root.strip("/")
    return f"{root}/{action_key.replace('.', '/')}"


def _strip_realm_ctx_from_schema(raw_schema: Any) -> dict[str, Any]:
    """Removes internal _realm_ctx from a Windmill script JSON Schema."""
    if not isinstance(raw_schema, dict):
        return {"type": "object", "properties": {}}
    schema = copy.deepcopy(raw_schema)
    props = schema.get("properties")
    if isinstance(props, dict):
        props.pop("_realm_ctx", None)
    required = schema.get("required")
    if isinstance(required, list):
        schema["required"] = [item for item in required if item != "_realm_ctx"]
    return schema


class WindmillClient:
    """Synchronous HTTP client for Windmill CE job dispatch, polling, and script discovery."""

    def __init__(
        self,
        config: WindmillConfig | None = None,
        *,
        http_client: httpx.Client | None = None,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.config = config or WindmillConfig.from_env()
        self._owns_client = http_client is None
        if http_client is not None:
            self._client = http_client
        else:
            headers: dict[str, str] = {}
            if self.config.token:
                headers["Authorization"] = f"Bearer {self.config.token}"
            self._client = httpx.Client(
                base_url=self.config.base_url,
                headers=headers,
                timeout=30.0,
                transport=transport,
            )

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def _headers(self) -> dict[str, str]:
        if self.config.token:
            return {"Authorization": f"Bearer {self.config.token}"}
        return {}

    def run_script_async(self, action_key: str, payload: dict[str, Any]) -> tuple[str, str]:
        """Dispatches an async Windmill script job and returns (external_run_id, external_logs_url)."""
        script_path = resolve_script_path(action_key, self.config.connector_root)
        url = f"/api/w/{self.config.workspace}/jobs/run/p/{script_path}"
        resp = self._client.post(url, json=payload, headers=self._headers())
        resp.raise_for_status()

        run_id: str
        content_type = resp.headers.get("content-type", "")
        if "application/json" in content_type:
            parsed = resp.json()
            if isinstance(parsed, dict):
                run_id = str(parsed.get("id") or parsed.get("uuid") or "")
            else:
                run_id = str(parsed)
        else:
            run_id = resp.text.strip().strip('"')

        if not run_id:
            raise RuntimeError(f"Windmill returned empty job id for {script_path}")

        logs_url = (
            f"{self.config.public_url}/run/{run_id}?workspace={self.config.workspace}"
        )
        return run_id, logs_url

    def get_job_status(self, external_run_id: str) -> WindmillJobState:
        """Queries Windmill job state and normalizes it to running/completed/failed/cancelled."""
        url = f"/api/w/{self.config.workspace}/jobs_u/get/{external_run_id}"
        resp = self._client.get(url, headers=self._headers())
        resp.raise_for_status()
        data = resp.json()
        if not isinstance(data, dict):
            return WindmillJobState(status="running")

        job_type = data.get("type")
        canceled = bool(data.get("canceled")) or (
            data.get("canceled_by") is not None and data.get("success") is not True
        )
        if canceled:
            reason = data.get("canceled_reason") or "Job cancelled in Windmill"
            return WindmillJobState(status="cancelled", error=str(reason))

        if job_type != "CompletedJob" and data.get("success") is None:
            return WindmillJobState(status="running")

        if data.get("success") is True:
            return WindmillJobState(status="completed", result=data.get("result"))

        result = data.get("result")
        error_msg: str
        if isinstance(result, dict) and result.get("error"):
            error_msg = str(result["error"])
        elif data.get("error"):
            error_msg = str(data["error"])
        elif result is not None:
            error_msg = str(result)
        else:
            error_msg = "Windmill job failed"
        return WindmillJobState(status="failed", result=result, error=error_msg)

    def cancel_job(
        self, external_run_id: str, reason: str = "external_job_timeout"
    ) -> None:
        """Requests cancellation of a queued or running Windmill job."""
        url = f"/api/w/{self.config.workspace}/jobs_u/queue/cancel/{external_run_id}"
        resp = self._client.post(url, json={"reason": reason}, headers=self._headers())
        resp.raise_for_status()

    def list_connector_scripts(self) -> list[dict[str, Any]]:
        """Lists connector scripts under WINDMILL_CONNECTOR_ROOT with _realm_ctx stripped."""
        root = self.config.connector_root.strip("/")
        url = f"/api/w/{self.config.workspace}/scripts/list"
        resp = self._client.get(
            url, params={"path_start": root}, headers=self._headers()
        )
        resp.raise_for_status()
        raw_scripts = resp.json()
        if not isinstance(raw_scripts, list):
            return []

        connectors: list[dict[str, Any]] = []
        prefix = f"{root}/"
        for item in raw_scripts:
            if not isinstance(item, dict):
                continue
            path = str(item.get("path") or "")
            if not path.startswith(prefix):
                continue

            action_key = path[len(prefix) :].replace("/", ".")
            detail = item
            if detail.get("schema") is None:
                detail_resp = self._client.get(
                    f"/api/w/{self.config.workspace}/scripts/get/p/{path}",
                    headers=self._headers(),
                )
                if detail_resp.is_success:
                    detail_json = detail_resp.json()
                    if isinstance(detail_json, dict):
                        detail = {**item, **detail_json}

            connectors.append(
                {
                    "actionKey": action_key,
                    "scriptPath": path,
                    "summary": detail.get("summary") or action_key,
                    "description": detail.get("description") or "",
                    "workerTag": detail.get("tag") or "default",
                    "dispatchMode": "async",
                    "inputSchema": _strip_realm_ctx_from_schema(detail.get("schema")),
                }
            )

        return connectors
