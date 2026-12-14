"""Deadlock-free background workers for outbox events, timers, and async connector jobs."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import secrets
from datetime import UTC, datetime
from typing import Any

from workflow_engine.connectors import ConnectorRegistry
from workflow_engine.db import get_connection, listen_for_events
from workflow_engine.engine import advance_instance
from workflow_engine.windmill_client import WindmillClient, WindmillConfig

logger = logging.getLogger(__name__)

default_registry = ConnectorRegistry()


class PayloadTooLargeError(ValueError):
    """Raised when serialized job output_data exceeds WORKFLOW_JOB_MAX_OUTPUT_BYTES."""


def compute_retry_backoff_sec(attempts: int) -> int:
    """Computes exponential retry backoff in seconds: 1 -> 10s, 2 -> 30s, >= 3 -> 90s."""
    if attempts <= 1:
        return 10
    if attempts == 2:
        return 30
    return 90


def validate_output_payload_size(
    output_data: Any,
    max_bytes: int | None = None,
) -> None:
    """Validates that serialized output_data JSON does not exceed max_bytes."""
    limit = (
        max_bytes
        if max_bytes is not None
        else WindmillConfig.from_env().max_output_bytes
    )
    serialized = json.dumps(output_data if output_data is not None else {})
    size = len(serialized.encode("utf-8"))
    if size > limit:
        raise PayloadTooLargeError(
            f"output_data size ({size} bytes) exceeds limit ({limit} bytes)"
        )


def apply_job_outcome(
    conn: Any,
    job_id: Any,
    *,
    outcome: str,
    output_data: Any = None,
    error: str | None = None,
    fault_name: str | None = None,
    fault_data: dict[str, Any] | None = None,
    max_output_bytes: int | None = None,
) -> str:
    """Atomically applies Camunda 3-state job outcome (completed / failed / bpmn_error).

    Locks ONLY workflow.workflow_async_jobs WHERE id = %s FOR UPDATE (never workflow_instances)
    and emits workflow_events_outbox + pg_notify('workflow_events', instance_id).
    Returns one of: 'not_found', 'already_terminal', 'completed', 'bpmn_error', 'retry_scheduled', 'failed'.
    """
    effective_outcome = outcome
    effective_fault_name = fault_name
    effective_fault_data = fault_data
    effective_error = error

    if (
        effective_outcome == "completed"
        and isinstance(output_data, dict)
        and "_bpmn_error" in output_data
    ):
        effective_outcome = "bpmn_error"
        raw_err = output_data["_bpmn_error"]
        if isinstance(raw_err, dict):
            effective_fault_name = effective_fault_name or str(
                raw_err.get("fault_name") or raw_err.get("error_code") or "BpmnError"
            )
            effective_fault_data = effective_fault_data or (
                raw_err.get("fault_data")
                if isinstance(raw_err.get("fault_data"), dict)
                else raw_err
            )
            effective_error = effective_error or str(
                raw_err.get("message") or effective_fault_name
            )
        else:
            effective_fault_name = effective_fault_name or str(raw_err or "BpmnError")
            effective_fault_data = effective_fault_data or {"error": effective_fault_name}
            effective_error = effective_error or effective_fault_name

    if effective_outcome == "completed":
        normalized_output = (
            output_data
            if isinstance(output_data, dict)
            else ({"result": output_data} if output_data is not None else {})
        )
        validate_output_payload_size(normalized_output, max_bytes=max_output_bytes)
    else:
        normalized_output = {}

    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, instance_id, spiff_task_id, status, attempts, max_attempts
            FROM workflow.workflow_async_jobs
            WHERE id = %s
            FOR UPDATE
            """,
            (str(job_id),),
        )
        row = cur.fetchone()
        if not row:
            conn.commit()
            return "not_found"

        if row["status"] in ("completed", "failed", "cancelled"):
            conn.commit()
            return "already_terminal"

        inst_id = str(row["instance_id"])
        spiff_id = str(row["spiff_task_id"])

        if effective_outcome == "bpmn_error":
            f_name = effective_fault_name or "BpmnError"
            err_msg = effective_error or f_name
            f_data = effective_fault_data or {"error": err_msg}
            cur.execute(
                """
                UPDATE workflow.workflow_async_jobs
                SET status = 'failed',
                    last_error = %s,
                    completed_at = now(),
                    leased_until = NULL,
                    next_poll_at = NULL
                WHERE id = %s
                """,
                (err_msg, str(job_id)),
            )
            cur.execute(
                """
                INSERT INTO workflow.workflow_events_outbox (
                  instance_id, event_type, spiff_task_id, payload
                )
                VALUES (%s, 'service_job_failed', %s, %s::jsonb)
                """,
                (
                    inst_id,
                    spiff_id,
                    json.dumps({"fault_name": f_name, "fault_data": f_data}),
                ),
            )
            cur.execute("SELECT pg_notify('workflow_events', %s)", (inst_id,))
            conn.commit()
            return "bpmn_error"

        if effective_outcome == "completed":
            cur.execute(
                """
                UPDATE workflow.workflow_async_jobs
                SET status = 'completed',
                    completed_at = now(),
                    leased_until = NULL,
                    next_poll_at = NULL
                WHERE id = %s
                """,
                (str(job_id),),
            )
            cur.execute(
                """
                INSERT INTO workflow.workflow_events_outbox (
                  instance_id, event_type, spiff_task_id, payload
                )
                VALUES (%s, 'service_job_completed', %s, %s::jsonb)
                """,
                (
                    inst_id,
                    spiff_id,
                    json.dumps({"output_data": normalized_output}),
                ),
            )
            cur.execute("SELECT pg_notify('workflow_events', %s)", (inst_id,))
            conn.commit()
            return "completed"

        # Technical failure (outcome == 'failed' or 'cancelled')
        err_msg = effective_error or "Service job failed"
        if row["attempts"] < row["max_attempts"] and effective_outcome != "cancelled":
            backoff_sec = compute_retry_backoff_sec(int(row["attempts"]))
            cur.execute(
                """
                UPDATE workflow.workflow_async_jobs
                SET status = 'pending',
                    available_at = now() + (%s * interval '1 second'),
                    last_error = %s,
                    leased_until = NULL,
                    external_provider = NULL,
                    external_run_id = NULL,
                    external_logs_url = NULL,
                    callback_token_hash = NULL,
                    dispatched_at = NULL,
                    next_poll_at = NULL
                WHERE id = %s
                """,
                (backoff_sec, err_msg, str(job_id)),
            )
            conn.commit()
            return "retry_scheduled"

        f_name = effective_fault_name or "ServiceJobError"
        f_data = effective_fault_data or {"error": err_msg}
        cur.execute(
            """
            UPDATE workflow.workflow_async_jobs
            SET status = 'failed',
                last_error = %s,
                completed_at = now(),
                leased_until = NULL,
                next_poll_at = NULL
            WHERE id = %s
            """,
            (err_msg, str(job_id)),
        )
        cur.execute(
            """
            INSERT INTO workflow.workflow_events_outbox (
              instance_id, event_type, spiff_task_id, payload
            )
            VALUES (%s, 'service_job_failed', %s, %s::jsonb)
            """,
            (
                inst_id,
                spiff_id,
                json.dumps({"fault_name": f_name, "fault_data": f_data}),
            ),
        )
        cur.execute("SELECT pg_notify('workflow_events', %s)", (inst_id,))
        conn.commit()
        return "failed"


def process_outbox_once(conn: Any, limit: int = 20) -> int:
    """Phase A: Leases pending outbox events using FOR UPDATE SKIP LOCKED, commits immediately,

    then in Phase B advances each distinct instance.
    Returns the count of leased events.
    """
    with conn.cursor() as cur:
        cur.execute(
            """
            WITH leased AS (
              SELECT id, instance_id
              FROM workflow.workflow_events_outbox
              WHERE status = 'pending'
                AND available_at <= now()
                AND (leased_until IS NULL OR leased_until < now())
              ORDER BY available_at ASC, id ASC
              LIMIT %s
              FOR UPDATE SKIP LOCKED
            )
            UPDATE workflow.workflow_events_outbox o
            SET leased_until = now() + interval '60 seconds',
                attempts = o.attempts + 1
            FROM leased
            WHERE o.id = leased.id
            RETURNING o.id, o.instance_id
            """,
            (limit,),
        )
        leased_rows = cur.fetchall()

    conn.commit()

    if not leased_rows:
        return 0

    distinct_instance_ids = sorted({str(r["instance_id"]) for r in leased_rows})
    for inst_id in distinct_instance_ids:
        try:
            advance_instance(conn, inst_id)
        except Exception:
            logger.exception("Error advancing instance %s during outbox processing", inst_id)

    return len(leased_rows)


def tick_timers_once(conn: Any, limit: int = 20) -> int:
    """Phase A: Leases due timers using FOR UPDATE SKIP LOCKED, commits immediately,

    then in Phase B advances each affected instance.
    Returns the count of ticked timers.
    """
    with conn.cursor() as cur:
        cur.execute(
            """
            WITH due AS (
              SELECT id, instance_id
              FROM workflow.workflow_timers
              WHERE status = 'pending'
                AND fire_at <= now()
                AND (leased_until IS NULL OR leased_until < now())
              ORDER BY fire_at ASC
              LIMIT %s
              FOR UPDATE SKIP LOCKED
            )
            UPDATE workflow.workflow_timers t
            SET leased_until = now() + interval '60 seconds'
            FROM due
            WHERE t.id = due.id
            RETURNING t.id, t.instance_id, t.spiff_task_id
            """,
            (limit,),
        )
        ticked_rows = cur.fetchall()

    conn.commit()

    if not ticked_rows:
        return 0

    distinct_instance_ids = sorted({str(r["instance_id"]) for r in ticked_rows})
    for inst_id in distinct_instance_ids:
        try:
            advance_instance(conn, inst_id)
        except Exception:
            logger.exception("Error advancing instance %s during timer tick", inst_id)

    return len(ticked_rows)


def process_async_jobs_once(
    conn: Any,
    registry: ConnectorRegistry | None = None,
    windmill_client: WindmillClient | None = None,
    limit: int = 10,
) -> int:
    """Phase A: Leases pending async connector jobs using FOR UPDATE SKIP LOCKED, commits immediately.

    Executes local connectors or dispatches async Windmill jobs OUTSIDE any DB transaction,
    then in Phase C records the completion/dispatched/failure state atomically.
    Returns the count of processed jobs.
    """
    cfg = WindmillConfig.from_env()
    use_windmill = cfg.connector_backend == "windmill" or windmill_client is not None

    with conn.cursor() as cur:
        cur.execute(
            """
            WITH pending_jobs AS (
              SELECT id, instance_id, spiff_task_id, bpmn_element_id,
                     has_service_task_implementation, action_key, input_payload,
                     attempts, max_attempts
              FROM workflow.workflow_async_jobs
              WHERE status = 'pending'
                AND available_at <= now()
                AND (leased_until IS NULL OR leased_until < now())
              ORDER BY available_at ASC, created_at ASC
              LIMIT %s
              FOR UPDATE SKIP LOCKED
            )
            UPDATE workflow.workflow_async_jobs j
            SET status = 'running',
                leased_until = now() + interval '120 seconds',
                attempts = j.attempts + 1
            FROM pending_jobs
            WHERE j.id = pending_jobs.id
            RETURNING j.id, j.instance_id, j.spiff_task_id, j.bpmn_element_id,
                      j.has_service_task_implementation, j.action_key, j.input_payload,
                      j.attempts, j.max_attempts
            """,
            (limit,),
        )
        leased_jobs = cur.fetchall()

    conn.commit()

    if not leased_jobs:
        return 0

    reg = registry or default_registry
    wm_client = windmill_client
    owns_wm_client = False
    if use_windmill and wm_client is None:
        wm_client = WindmillClient(cfg)
        owns_wm_client = True

    try:
        for job in leased_jobs:
            job_id = job["id"]
            inst_id = str(job["instance_id"])
            spiff_id = str(job["spiff_task_id"])
            conn_type = job["has_service_task_implementation"]
            action_key = job["action_key"]
            payload = job["input_payload"]
            if not isinstance(payload, dict):
                try:
                    payload = json.loads(payload or "{}")
                except Exception:
                    payload = {}

            has_explicit_override = (
                registry is not None and registry.get(conn_type, action_key) is not None
            )

            if use_windmill and not has_explicit_override and wm_client is not None:
                # Windmill Async Dispatch (Phase B outside DB tx)
                callback_token = secrets.token_urlsafe(32)
                token_hash = hashlib.sha256(callback_token.encode("utf-8")).hexdigest()
                dispatch_payload = {
                    **payload,
                    "_realm_ctx": {
                        "job_id": str(job_id),
                        "instance_id": inst_id,
                        "spiff_task_id": spiff_id,
                        "bpmn_element_id": job["bpmn_element_id"],
                        "callback_url": f"{cfg.internal_url}/internal/jobs/{job_id}/callback",
                        "callback_token": callback_token,
                    },
                }

                try:
                    ext_run_id, ext_logs_url = wm_client.run_script_async(
                        action_key, dispatch_payload
                    )
                except Exception as exc:
                    logger.warning("Windmill dispatch failed for job %s: %s", job_id, exc)
                    apply_job_outcome(conn, job_id, outcome="failed", error=str(exc))
                    continue

                # Phase C: Short transaction recording dispatched state
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE workflow.workflow_async_jobs
                        SET status = 'dispatched',
                            dispatch_mode = 'async',
                            external_provider = 'windmill',
                            external_run_id = %s,
                            external_logs_url = %s,
                            callback_token_hash = %s,
                            dispatched_at = now(),
                            next_poll_at = now() + interval '15 seconds',
                            leased_until = NULL
                        WHERE id = %s
                        """,
                        (ext_run_id, ext_logs_url, token_hash, str(job_id)),
                    )
                conn.commit()
                continue

            # Local deterministic synchronous execution (Phase B outside DB tx)
            try:
                result = reg.execute(
                    conn_type,
                    action_key,
                    payload,
                    context={"instance_id": inst_id, "spiff_task_id": spiff_id},
                )
            except Exception as exc:
                logger.warning("Connector execution failed for job %s: %s", job_id, exc)
                apply_job_outcome(conn, job_id, outcome="failed", error=str(exc))
                continue

            try:
                apply_job_outcome(
                    conn,
                    job_id,
                    outcome="completed",
                    output_data=result,
                    max_output_bytes=cfg.max_output_bytes,
                )
            except PayloadTooLargeError as exc:
                apply_job_outcome(conn, job_id, outcome="failed", error=str(exc))
    finally:
        if owns_wm_client and wm_client is not None:
            wm_client.close()

    return len(leased_jobs)


def reconcile_dispatched_jobs_once(
    conn: Any,
    windmill_client: WindmillClient | None = None,
    limit: int = 20,
) -> int:
    """Pull reconciler for dispatched async jobs.

    Phase A: Leases due dispatched jobs and bumps next_poll_at with backoff (15s->30s->60s->120s), commits.
    Phase B: Queries Windmill job status (or cancels timed-out jobs) outside DB tx.
    Phase C: Applies terminal/retry outcome via apply_job_outcome.
    """
    cfg = WindmillConfig.from_env()

    with conn.cursor() as cur:
        cur.execute(
            """
            WITH due_jobs AS (
              SELECT id, instance_id, spiff_task_id, external_run_id, dispatched_at, attempts, max_attempts
              FROM workflow.workflow_async_jobs
              WHERE status = 'dispatched'
                AND next_poll_at <= now()
              ORDER BY next_poll_at ASC, dispatched_at ASC
              LIMIT %s
              FOR UPDATE SKIP LOCKED
            )
            UPDATE workflow.workflow_async_jobs j
            SET next_poll_at = now() + (
              CASE
                WHEN EXTRACT(EPOCH FROM (now() - COALESCE(j.dispatched_at, now()))) < 60 THEN 15
                WHEN EXTRACT(EPOCH FROM (now() - COALESCE(j.dispatched_at, now()))) < 300 THEN 30
                WHEN EXTRACT(EPOCH FROM (now() - COALESCE(j.dispatched_at, now()))) < 900 THEN 60
                ELSE 120
              END * interval '1 second'
            )
            FROM due_jobs
            WHERE j.id = due_jobs.id
            RETURNING j.id, j.instance_id, j.spiff_task_id, j.external_run_id,
                      j.dispatched_at, j.attempts, j.max_attempts
            """,
            (limit,),
        )
        due_jobs = cur.fetchall()

    conn.commit()

    if not due_jobs:
        return 0

    wm_client = windmill_client
    owns_wm_client = False
    if wm_client is None:
        wm_client = WindmillClient(cfg)
        owns_wm_client = True

    now_utc = datetime.now(UTC)

    try:
        for job in due_jobs:
            job_id = job["id"]
            ext_run_id = job["external_run_id"]
            dispatched_at = job["dispatched_at"]

            if not ext_run_id:
                apply_job_outcome(
                    conn,
                    job_id,
                    outcome="failed",
                    error="Missing external_run_id for dispatched job",
                )
                continue

            if dispatched_at is not None:
                if dispatched_at.tzinfo is None:
                    dispatched_utc = dispatched_at.replace(tzinfo=UTC)
                else:
                    dispatched_utc = dispatched_at.astimezone(UTC)
                elapsed_sec = (now_utc - dispatched_utc).total_seconds()
                if elapsed_sec > cfg.max_dispatched_sec:
                    try:
                        wm_client.cancel_job(ext_run_id, reason="external_job_timeout")
                    except Exception as exc:
                        logger.warning(
                            "Failed to cancel timed-out Windmill job %s: %s",
                            ext_run_id,
                            exc,
                        )
                    apply_job_outcome(
                        conn,
                        job_id,
                        outcome="failed",
                        error="external_job_timeout",
                    )
                    continue

            try:
                state = wm_client.get_job_status(ext_run_id)
            except Exception as exc:
                logger.warning(
                    "Windmill status poll failed for job %s (%s): %s",
                    job_id,
                    ext_run_id,
                    exc,
                )
                continue

            if state.status == "running":
                continue

            if state.status == "completed":
                try:
                    apply_job_outcome(
                        conn,
                        job_id,
                        outcome="completed",
                        output_data=state.result,
                        max_output_bytes=cfg.max_output_bytes,
                    )
                except PayloadTooLargeError as exc:
                    apply_job_outcome(
                        conn,
                        job_id,
                        outcome="failed",
                        error=str(exc),
                    )
                continue

            apply_job_outcome(
                conn,
                job_id,
                outcome=state.status,
                error=state.error or f"Windmill job {state.status}",
            )
    finally:
        if owns_wm_client and wm_client is not None:
            wm_client.close()

    return len(due_jobs)


async def run_worker_loop(
    dsn: str,
    registry: ConnectorRegistry | None = None,
    poll_sec: float = 2.0,
    stop_event: asyncio.Event | None = None,
) -> None:
    """Asynchronous worker loop listening for PostgreSQL NOTIFY on 'workflow_events'

    and polling timers and async jobs every poll_sec seconds.
    """
    event = stop_event or asyncio.Event()

    async def _notify_listener() -> None:
        try:
            async for payload in listen_for_events(dsn, "workflow_events", timeout_sec=poll_sec):
                if event.is_set():
                    break
                if payload:
                    try:
                        # Advance instance directly in separate thread with short connection
                        inst_uuid = payload.strip()
                        await asyncio.to_thread(_advance_instance_sync, dsn, inst_uuid)
                    except Exception:
                        logger.exception("Error handling notification for instance %s", payload)
        except asyncio.CancelledError:
            pass

    async def _periodic_ticker() -> None:
        while not event.is_set():
            try:
                await asyncio.to_thread(_tick_and_process_sync, dsn, registry)
            except Exception:
                logger.exception("Error during periodic tick")
            try:
                await asyncio.sleep(poll_sec)
            except asyncio.CancelledError:
                break

    listener_task = asyncio.create_task(_notify_listener())
    ticker_task = asyncio.create_task(_periodic_ticker())

    try:
        await event.wait()
    finally:
        listener_task.cancel()
        ticker_task.cancel()
        await asyncio.gather(listener_task, ticker_task, return_exceptions=True)


def _advance_instance_sync(dsn: str, instance_id: str) -> None:
    with get_connection(dsn) as conn:
        advance_instance(conn, instance_id)


def _tick_and_process_sync(dsn: str, registry: ConnectorRegistry | None) -> None:
    cfg = WindmillConfig.from_env()
    with get_connection(dsn) as conn:
        tick_timers_once(conn)
        process_outbox_once(conn)
        process_async_jobs_once(conn, registry=registry)
        if cfg.connector_backend == "windmill":
            reconcile_dispatched_jobs_once(conn)
