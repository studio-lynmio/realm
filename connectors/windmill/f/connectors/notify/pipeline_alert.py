"""Layer-2 Windmill CE connector: standard pipeline notification / webhook alert."""

from __future__ import annotations

import json
import urllib.request
from typing import Any


def main(
    event: str = "pipeline_alert",
    reason: str = "Workflow notification",
    webhook_url: str = "",
    metadata: dict[str, Any] | None = None,
    _realm_ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Dispatches a pipeline alert (and optional JSON webhook POST) from Windmill CE."""
    payload = {
        "event": event,
        "reason": reason,
        "metadata": metadata or {},
        "job_id": (_realm_ctx or {}).get("job_id"),
        "instance_id": (_realm_ctx or {}).get("instance_id"),
    }

    delivered_status: int | None = None
    target = webhook_url.strip()
    if target.startswith(("http://", "https://")):
        req = urllib.request.Request(
            target,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            delivered_status = int(resp.status)

    return {
        "notified": True,
        "event": event,
        "reason": reason,
        "webhook_status": delivered_status,
    }
