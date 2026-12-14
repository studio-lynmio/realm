"""Offline integration & unit tests for Wave 2 Windmill Connector Runtime."""

from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from workflow_engine.app import _CONNECTOR_CACHE, app
from workflow_engine.db import get_connection
from workflow_engine.engine import advance_instance, start_instance
from workflow_engine.windmill_client import (
    WindmillClient,
    WindmillConfig,
    resolve_script_path,
)
from workflow_engine.workers import (
    apply_job_outcome,
    compute_retry_backoff_sec,
    process_async_jobs_once,
    process_outbox_once,
    reconcile_dispatched_jobs_once,
)

FIXTURE_PATH = (
    Path(__file__).resolve().parent.parent / "fixtures" / "md_avatar_autofit.bpmn"
)

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://realm:realm_local_dev_only@127.0.0.1:5432/realm_test",
)


@pytest.fixture
def db_conn():
    with get_connection(TEST_DB_URL, autocommit=False) as conn:
        yield conn


@pytest.fixture(autouse=True)
def clean_db_state(db_conn, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", TEST_DB_URL)
    _CONNECTOR_CACHE["payload"] = None
    _CONNECTOR_CACHE["expires_at"] = 0.0
    app.state.windmill_client = None

    with db_conn.cursor() as cur:
        cur.execute("DELETE FROM workflow.workflow_events_outbox")
        cur.execute("DELETE FROM workflow.workflow_async_jobs")
        cur.execute("DELETE FROM workflow.workflow_timers")
        cur.execute("DELETE FROM workflow.workflow_task_bindings")
        cur.execute("DELETE FROM workflow.workflow_instances")
        cur.execute("DELETE FROM omc_core.tasks")
        cur.execute("DELETE FROM omc_core.entities WHERE entity_kind = 'task'")
    db_conn.commit()


def _seed_published_definition(db_conn, key_suffix: str) -> uuid.UUID:
    bpmn_xml = FIXTURE_PATH.read_text(encoding="utf-8")
    key = f"windmill_test_{key_suffix}_{uuid.uuid4().hex[:8]}"
    with db_conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO workflow.workflow_definitions (key, name, version, status, bpmn_xml, created_by)
            VALUES (%s, 'Windmill Test Workflow', 1, 'published', %s, 'test-suite')
            RETURNING id
            """,
            (key, bpmn_xml),
        )
        def_id = cur.fetchone()["id"]
    db_conn.commit()
    return def_id


def test_resolve_script_path_validates_and_rejects_traversal():
    assert (
        resolve_script_path("dcc.inspect_avatar_mesh")
        == "f/connectors/dcc/inspect_avatar_mesh"
    )
    assert (
        resolve_script_path("p4.submit_asset_changelist", "f/custom")
        == "f/custom/p4/submit_asset_changelist"
    )

    for bad_key in [
        "../secret",
        "dcc/inspect_avatar_mesh",
        "dcc..inspect",
        ".dcc.inspect",
        "dcc.inspect.",
        "DCC.Inspect",
        "",
    ]:
        with pytest.raises(ValueError):
            resolve_script_path(bad_key)


def test_async_dispatch_and_pull_reconcile_happy_path(db_conn, monkeypatch):
    monkeypatch.setenv("CONNECTOR_BACKEND", "windmill")
    monkeypatch.setenv("WINDMILL_BASE_URL", "http://windmill.local:8000")
    monkeypatch.setenv("WINDMILL_PUBLIC_URL", "https://wm.studio.local")
    monkeypatch.setenv("WINDMILL_WORKSPACE", "studio")

    dispatched_payloads: list[dict[str, Any]] = []
    poll_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal poll_count
        if request.method == "POST" and "/jobs/run/p/f/connectors/dcc/inspect_avatar_mesh" in str(request.url):
            dispatched_payloads.append(json.loads(request.content.decode("utf-8")))
            return httpx.Response(200, json="wm-job-uuid-001")
        if request.method == "GET" and "/jobs_u/get/wm-job-uuid-001" in str(request.url):
            poll_count += 1
            if poll_count == 1:
                return httpx.Response(200, json={"type": "QueuedJob", "id": "wm-job-uuid-001"})
            return httpx.Response(
                200,
                json={
                    "type": "CompletedJob",
                    "id": "wm-job-uuid-001",
                    "success": True,
                    "result": {
                        "inspect_summary": {"vertex_count": 18000, "watertight": True},
                        "inspect_report_uri": "r2://previews/qc_001.json",
                    },
                },
            )
        return httpx.Response(404, json={"error": "unexpected"})

    wm_client = WindmillClient(
        WindmillConfig.from_env(),
        transport=httpx.MockTransport(handler),
    )

    def_id = _seed_published_definition(db_conn, "happy")
    started = start_instance(
        db_conn,
        def_id,
        initial_data={"humanoid_ready": False},
        started_by="test-director",
    )
    inst_id = started["id"]

    # Process async job -> dispatches to Windmill
    processed = process_async_jobs_once(db_conn, windmill_client=wm_client)
    assert processed == 1
    assert len(dispatched_payloads) == 1
    assert "_realm_ctx" in dispatched_payloads[0]
    assert dispatched_payloads[0]["_realm_ctx"]["instance_id"] == str(inst_id)

    with db_conn.cursor() as cur:
        cur.execute(
            """
            SELECT status, dispatch_mode, external_provider, external_run_id,
                   external_logs_url, callback_token_hash, dispatched_at, next_poll_at
            FROM workflow.workflow_async_jobs
            WHERE instance_id = %s
            """,
            (inst_id,),
        )
        job_row = cur.fetchone()
        assert job_row["status"] == "dispatched"
        assert job_row["dispatch_mode"] == "async"
        assert job_row["external_provider"] == "windmill"
        assert job_row["external_run_id"] == "wm-job-uuid-001"
        assert (
            job_row["external_logs_url"]
            == "https://wm.studio.local/run/wm-job-uuid-001?workspace=studio"
        )
        assert job_row["callback_token_hash"] is not None
        assert job_row["dispatched_at"] is not None

        # Force next_poll_at due for immediate reconciliation tick
        cur.execute(
            "UPDATE workflow.workflow_async_jobs SET next_poll_at = now() - interval '1 second' WHERE instance_id = %s",
            (inst_id,),
        )
    db_conn.commit()

    # Poll 1: still running -> remains dispatched
    reconciled_1 = reconcile_dispatched_jobs_once(db_conn, windmill_client=wm_client)
    assert reconciled_1 == 1
    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status FROM workflow.workflow_async_jobs WHERE instance_id = %s",
            (inst_id,),
        )
        assert cur.fetchone()["status"] == "dispatched"
        cur.execute(
            "UPDATE workflow.workflow_async_jobs SET next_poll_at = now() - interval '1 second' WHERE instance_id = %s",
            (inst_id,),
        )
    db_conn.commit()

    # Poll 2: completed -> emits service_job_completed outbox
    reconciled_2 = reconcile_dispatched_jobs_once(db_conn, windmill_client=wm_client)
    assert reconciled_2 == 1

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status FROM workflow.workflow_async_jobs WHERE instance_id = %s",
            (inst_id,),
        )
        assert cur.fetchone()["status"] == "completed"
        cur.execute(
            "SELECT event_type, payload FROM workflow.workflow_events_outbox WHERE instance_id = %s",
            (inst_id,),
        )
        outbox = cur.fetchone()
        assert outbox["event_type"] == "service_job_completed"
        assert outbox["payload"]["output_data"]["inspect_summary"]["vertex_count"] == 18000

    # Outbox advances BPMN to next step (User_CheckGeometryIssues)
    process_outbox_once(db_conn)
    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT bpmn_element_id FROM workflow.workflow_task_bindings WHERE instance_id = %s AND binding_status = 'active'",
            (inst_id,),
        )
        binding = cur.fetchone()
        assert binding is not None
        assert binding["bpmn_element_id"] == "User_CheckGeometryIssues"

    wm_client.close()


def test_technical_failure_exponential_backoff_until_exhausted(db_conn):
    assert compute_retry_backoff_sec(1) == 10
    assert compute_retry_backoff_sec(2) == 30
    assert compute_retry_backoff_sec(3) == 90
    assert compute_retry_backoff_sec(5) == 90

    def_id = _seed_published_definition(db_conn, "backoff")
    started = start_instance(db_conn, def_id, started_by="test-director")
    inst_id = started["id"]

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT id FROM workflow.workflow_async_jobs WHERE instance_id = %s",
            (inst_id,),
        )
        job_id = cur.fetchone()["id"]

    # Attempt 1 -> 10s backoff
    with db_conn.cursor() as cur:
        cur.execute(
            "UPDATE workflow.workflow_async_jobs SET attempts = 1, status = 'running' WHERE id = %s",
            (str(job_id),),
        )
    db_conn.commit()
    res1 = apply_job_outcome(db_conn, job_id, outcome="failed", error="Network glitch 1")
    assert res1 == "retry_scheduled"
    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status, EXTRACT(EPOCH FROM (available_at - now())) AS delay_sec FROM workflow.workflow_async_jobs WHERE id = %s",
            (str(job_id),),
        )
        row = cur.fetchone()
        assert row["status"] == "pending"
        assert 5 <= row["delay_sec"] <= 12

    # Attempt 2 -> 30s backoff
    with db_conn.cursor() as cur:
        cur.execute(
            "UPDATE workflow.workflow_async_jobs SET attempts = 2, status = 'running' WHERE id = %s",
            (str(job_id),),
        )
    db_conn.commit()
    res2 = apply_job_outcome(db_conn, job_id, outcome="failed", error="Network glitch 2")
    assert res2 == "retry_scheduled"
    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status, EXTRACT(EPOCH FROM (available_at - now())) AS delay_sec FROM workflow.workflow_async_jobs WHERE id = %s",
            (str(job_id),),
        )
        row = cur.fetchone()
        assert row["status"] == "pending"
        assert 25 <= row["delay_sec"] <= 32

    # Attempt 3 (max_attempts=3) -> terminal failed + service_job_failed outbox
    with db_conn.cursor() as cur:
        cur.execute(
            "UPDATE workflow.workflow_async_jobs SET attempts = 3, status = 'running' WHERE id = %s",
            (str(job_id),),
        )
    db_conn.commit()
    res3 = apply_job_outcome(db_conn, job_id, outcome="failed", error="Final failure")
    assert res3 == "failed"
    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status, last_error FROM workflow.workflow_async_jobs WHERE id = %s",
            (str(job_id),),
        )
        row = cur.fetchone()
        assert row["status"] == "failed"
        assert row["last_error"] == "Final failure"
        cur.execute(
            "SELECT event_type, payload FROM workflow.workflow_events_outbox WHERE instance_id = %s",
            (inst_id,),
        )
        outbox = cur.fetchone()
        assert outbox["event_type"] == "service_job_failed"
        assert outbox["payload"]["fault_name"] == "ServiceJobError"


def test_camunda_bpmn_error_never_retries_and_forwards_fault_name(db_conn):
    def_id = _seed_published_definition(db_conn, "bpmn_err")
    started = start_instance(db_conn, def_id, started_by="test-director")
    inst_id = started["id"]

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT id FROM workflow.workflow_async_jobs WHERE instance_id = %s",
            (inst_id,),
        )
        job_id = cur.fetchone()["id"]
        cur.execute(
            "UPDATE workflow.workflow_async_jobs SET attempts = 1, status = 'dispatched' WHERE id = %s",
            (str(job_id),),
        )
    db_conn.commit()

    # Even with attempts=1 < max_attempts=3, _bpmn_error goes straight to terminal failed
    res = apply_job_outcome(
        db_conn,
        job_id,
        outcome="completed",
        output_data={
            "_bpmn_error": {
                "fault_name": "InvalidTopologyError",
                "message": "Non-manifold mesh cannot auto-fit",
                "fault_data": {"non_manifold_edges": 42},
            }
        },
    )
    assert res == "bpmn_error"

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status, last_error FROM workflow.workflow_async_jobs WHERE id = %s",
            (str(job_id),),
        )
        row = cur.fetchone()
        assert row["status"] == "failed"
        assert row["last_error"] == "Non-manifold mesh cannot auto-fit"

        cur.execute(
            "SELECT event_type, payload FROM workflow.workflow_events_outbox WHERE instance_id = %s",
            (inst_id,),
        )
        outbox = cur.fetchone()
        assert outbox["event_type"] == "service_job_failed"
        assert outbox["payload"]["fault_name"] == "InvalidTopologyError"
        assert outbox["payload"]["fault_data"] == {"non_manifold_edges": 42}


def test_dispatched_job_timeout_cancels_windmill_and_records_timeout(db_conn, monkeypatch):
    monkeypatch.setenv("WORKFLOW_JOB_MAX_DISPATCHED_SEC", "60")
    cancelled_ids: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST" and "/jobs_u/queue/cancel/" in str(request.url):
            cancelled_ids.append(str(request.url).split("/")[-1])
            return httpx.Response(200, json={"status": "cancelled"})
        return httpx.Response(500)

    wm_client = WindmillClient(
        WindmillConfig.from_env(),
        transport=httpx.MockTransport(handler),
    )

    def_id = _seed_published_definition(db_conn, "timeout")
    started = start_instance(db_conn, def_id, started_by="test-director")
    inst_id = started["id"]

    expired_dispatched_at = datetime.now(UTC) - timedelta(seconds=120)
    with db_conn.cursor() as cur:
        cur.execute(
            """
            UPDATE workflow.workflow_async_jobs
            SET status = 'dispatched',
                attempts = 3,
                external_provider = 'windmill',
                external_run_id = 'wm-timeout-999',
                dispatched_at = %s,
                next_poll_at = now() - interval '1 second'
            WHERE instance_id = %s
            """,
            (expired_dispatched_at, inst_id),
        )
    db_conn.commit()

    count = reconcile_dispatched_jobs_once(db_conn, windmill_client=wm_client)
    assert count == 1
    assert cancelled_ids == ["wm-timeout-999"]

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status, last_error FROM workflow.workflow_async_jobs WHERE instance_id = %s",
            (inst_id,),
        )
        row = cur.fetchone()
        assert row["status"] == "failed"
        assert row["last_error"] == "external_job_timeout"

    wm_client.close()


def test_optional_callback_security_payload_limit_and_idempotency(db_conn, monkeypatch):
    monkeypatch.setenv("CONNECTOR_BACKEND", "windmill")

    captured_ctx: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST" and "/jobs/run/p/" in str(request.url):
            body = json.loads(request.content.decode("utf-8"))
            captured_ctx.update(body["_realm_ctx"])
            return httpx.Response(200, json="wm-cb-run-001")
        return httpx.Response(404)

    wm_client = WindmillClient(
        WindmillConfig.from_env(),
        transport=httpx.MockTransport(handler),
    )

    def_id = _seed_published_definition(db_conn, "callback")
    started = start_instance(db_conn, def_id, started_by="test-director")
    inst_id = started["id"]
    process_async_jobs_once(db_conn, windmill_client=wm_client)
    wm_client.close()

    job_id = captured_ctx["job_id"]
    valid_token = captured_ctx["callback_token"]

    client = TestClient(app)

    # 1. Missing token -> 401
    r_missing = client.post(
        f"/internal/jobs/{job_id}/callback",
        json={"status": "completed", "output_data": {"ok": True}},
    )
    assert r_missing.status_code == 401

    # 2. Invalid token -> 401
    r_wrong = client.post(
        f"/internal/jobs/{job_id}/callback",
        headers={"Authorization": "Bearer wrong-token"},
        json={"status": "completed", "output_data": {"ok": True}},
    )
    assert r_wrong.status_code == 401

    # 3. Oversized payload (> 64 KiB) -> 413
    r_big = client.post(
        f"/internal/jobs/{job_id}/callback",
        headers={"Authorization": f"Bearer {valid_token}"},
        json={"status": "completed", "output_data": {"blob": "x" * 70000}},
    )
    assert r_big.status_code == 413

    # 4. Valid callback -> 200 completed + outbox row
    r_ok = client.post(
        f"/internal/jobs/{job_id}/callback",
        headers={"Authorization": f"Bearer {valid_token}"},
        json={"status": "completed", "output_data": {"watertight": True}},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["status"] == "completed"

    # 5. Replay -> 200 already_terminal, no duplicate outbox row
    r_replay = client.post(
        f"/internal/jobs/{job_id}/callback",
        headers={"Authorization": f"Bearer {valid_token}"},
        json={"status": "completed", "output_data": {"watertight": True}},
    )
    assert r_replay.status_code == 200
    assert r_replay.json()["status"] == "already_terminal"

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT count(*)::int AS cnt FROM workflow.workflow_events_outbox WHERE instance_id = %s",
            (inst_id,),
        )
        assert cur.fetchone()["cnt"] == 1


def test_connectors_catalog_discovery_and_graceful_degradation(monkeypatch):
    monkeypatch.setenv("CONNECTOR_BACKEND", "windmill")

    def ok_handler(request: httpx.Request) -> httpx.Response:
        if "/scripts/list" in str(request.url):
            return httpx.Response(
                200,
                json=[
                    {
                        "path": "f/connectors/dcc/inspect_avatar_mesh",
                        "summary": "Inspect Avatar Mesh",
                        "description": "Validates mesh watertightness",
                        "tag": "dcc-blender",
                        "schema": {
                            "type": "object",
                            "required": ["asset_uri", "_realm_ctx"],
                            "properties": {
                                "asset_uri": {"type": "string"},
                                "_realm_ctx": {"type": "object"},
                            },
                        },
                    }
                ],
            )
        return httpx.Response(404)

    app.state.windmill_client = WindmillClient(
        WindmillConfig.from_env(),
        transport=httpx.MockTransport(ok_handler),
    )

    client = TestClient(app)
    resp = client.get("/internal/connectors?refresh=1")
    assert resp.status_code == 200
    data = resp.json()
    assert data["provider"] == "windmill"
    assert data["degraded"] is False
    assert len(data["connectors"]) == 1
    conn_desc = data["connectors"][0]
    assert conn_desc["actionKey"] == "dcc.inspect_avatar_mesh"
    assert conn_desc["dispatchMode"] == "async"
    assert "_realm_ctx" not in conn_desc["inputSchema"]["properties"]
    assert "_realm_ctx" not in conn_desc["inputSchema"]["required"]

    # Simulate Windmill unreachable -> graceful degradation to local registry
    def fail_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Windmill offline")

    app.state.windmill_client = WindmillClient(
        WindmillConfig.from_env(),
        transport=httpx.MockTransport(fail_handler),
    )
    resp_deg = client.get("/internal/connectors?refresh=1")
    assert resp_deg.status_code == 200
    deg_data = resp_deg.json()
    assert deg_data["provider"] == "local"
    assert deg_data["degraded"] is True
    assert len(deg_data["connectors"]) >= 3


def test_windmill_cancelled_job_is_terminal_without_retry(db_conn):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET" and "/jobs_u/get/wm-cancel-001" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "type": "CompletedJob",
                    "id": "wm-cancel-001",
                    "canceled": True,
                    "canceled_reason": "Aborted by operator in Windmill",
                },
            )
        return httpx.Response(404)

    wm_client = WindmillClient(
        WindmillConfig.from_env(),
        transport=httpx.MockTransport(handler),
    )

    def_id = _seed_published_definition(db_conn, "cancelled")
    started = start_instance(db_conn, def_id, started_by="test-director")
    inst_id = started["id"]

    with db_conn.cursor() as cur:
        cur.execute(
            """
            UPDATE workflow.workflow_async_jobs
            SET status = 'dispatched',
                attempts = 1,
                max_attempts = 3,
                external_provider = 'windmill',
                external_run_id = 'wm-cancel-001',
                dispatched_at = now(),
                next_poll_at = now() - interval '1 second'
            WHERE instance_id = %s
            """,
            (inst_id,),
        )
    db_conn.commit()

    count = reconcile_dispatched_jobs_once(db_conn, windmill_client=wm_client)
    assert count == 1
    wm_client.close()

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT status, last_error FROM workflow.workflow_async_jobs WHERE instance_id = %s",
            (inst_id,),
        )
        row = cur.fetchone()
        assert row["status"] == "failed"
        assert row["last_error"] == "Aborted by operator in Windmill"

        cur.execute(
            "SELECT event_type FROM workflow.workflow_events_outbox WHERE instance_id = %s",
            (inst_id,),
        )
        outbox = cur.fetchone()
        assert outbox is not None
        assert outbox["event_type"] == "service_job_failed"
