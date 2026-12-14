"""Deadlock-free background workers for outbox events, timers, and async connector jobs."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from workflow_engine.connectors import ConnectorRegistry
from workflow_engine.db import get_connection, listen_for_events
from workflow_engine.engine import advance_instance

logger = logging.getLogger(__name__)

default_registry = ConnectorRegistry()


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
    limit: int = 10,
) -> int:
    """Phase A: Leases pending async connector jobs using FOR UPDATE SKIP LOCKED, commits immediately.

    Executes connectors OUTSIDE any DB transaction, then in Phase C records the completion/failure
    and emits outbox events atomically.
    Returns the count of processed jobs.
    """
    reg = registry or default_registry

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

        # Execute connector OUTSIDE DB transaction
        success = False
        error_msg: str | None = None
        result: dict[str, Any] = {}
        try:
            result = reg.execute(
                conn_type,
                action_key,
                payload,
                context={"instance_id": inst_id, "spiff_task_id": spiff_id},
            )
            success = True
        except Exception as exc:
            error_msg = str(exc)
            logger.warning("Connector execution failed for job %s: %s", job_id, exc)

        # Phase C: Update job status and emit outbox event in short transaction
        with conn.cursor() as cur:
            if success:
                cur.execute(
                    """
                    UPDATE workflow.workflow_async_jobs
                    SET status = 'completed',
                        completed_at = now(),
                        leased_until = NULL
                    WHERE id = %s
                    """,
                    (job_id,),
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
                        json.dumps({"output_data": result}),
                    ),
                )
                cur.execute("SELECT pg_notify('workflow_events', %s)", (inst_id,))
            else:
                if job["attempts"] >= job["max_attempts"]:
                    cur.execute(
                        """
                        UPDATE workflow.workflow_async_jobs
                        SET status = 'failed',
                            last_error = %s,
                            leased_until = NULL
                        WHERE id = %s
                        """,
                        (error_msg, job_id),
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
                            json.dumps({
                                "fault_name": "ServiceJobError",
                                "fault_data": {"error": error_msg},
                            }),
                        ),
                    )
                    cur.execute("SELECT pg_notify('workflow_events', %s)", (inst_id,))
                else:
                    cur.execute(
                        """
                        UPDATE workflow.workflow_async_jobs
                        SET status = 'pending',
                            last_error = %s,
                            leased_until = NULL
                        WHERE id = %s
                        """,
                        (error_msg, job_id),
                    )

        conn.commit()

    return len(leased_jobs)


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
    with get_connection(dsn) as conn:
        tick_timers_once(conn)
        process_outbox_once(conn)
        process_async_jobs_once(conn, registry=registry)
