"""FastAPI application for Lynmio BPMN Workflow Engine control plane."""

from __future__ import annotations

import asyncio
import logging
import os
import uuid
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel

from workflow_engine.db import get_connection, get_db_url
from workflow_engine.engine import (
    cancel_instance,
    signal_instance,
    start_instance,
    validate_definition_xml,
)
from workflow_engine.workers import run_worker_loop

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Pydantic Request / Response Models
# ---------------------------------------------------------------------------


class ValidateDefinitionRequest(BaseModel):
    bpmn_xml: str | None = None


class StartInstanceRequest(BaseModel):
    definition_id: uuid.UUID
    context_id: uuid.UUID | None = None
    subject_entity_id: uuid.UUID | None = None
    initial_data: dict[str, Any] | None = None
    started_by: str = "system"


class SignalInstanceRequest(BaseModel):
    signal_name: str
    payload: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Lifespan Management
# ---------------------------------------------------------------------------


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initializes background worker loop on startup and stops cleanly on shutdown."""
    dsn = get_db_url()
    worker_enabled = os.environ.get("WORKFLOW_WORKER_ENABLED", "true").lower() in ("true", "1")
    poll_sec = float(os.environ.get("WORKFLOW_TIMER_POLL_SEC", "2.0"))

    stop_event = asyncio.Event()
    worker_task: asyncio.Task[None] | None = None

    if worker_enabled and dsn:
        logger.info("Starting workflow worker loop (poll_sec=%.1f)", poll_sec)
        worker_task = asyncio.create_task(
            run_worker_loop(dsn, registry=None, poll_sec=poll_sec, stop_event=stop_event)
        )

    try:
        yield
    finally:
        if worker_task:
            logger.info("Stopping workflow worker loop...")
            stop_event.set()
            try:
                await asyncio.wait_for(worker_task, timeout=5.0)
            except (TimeoutError, asyncio.CancelledError):
                pass
            logger.info("Workflow worker loop stopped.")


app = FastAPI(
    title="Lynmio Workflow Engine",
    version="0.1.0",
    lifespan=lifespan,
)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------


@app.get("/healthz")
def healthz() -> dict[str, str]:
    """Liveness & readiness probe."""
    return {
        "status": "healthy",
        "service": "workflow-engine",
        "version": "0.1.0",
    }


@app.post("/internal/definitions/{definition_id}/validate")
def validate_definition(
    definition_id: uuid.UUID,
    req: ValidateDefinitionRequest | None = None,
) -> dict[str, Any]:
    """Validates BPMN XML syntax and runs RestrictedPython AST static analysis."""
    bpmn_xml: str | None = None
    if req and req.bpmn_xml:
        bpmn_xml = req.bpmn_xml
    else:
        dsn = get_db_url()
        with get_connection(dsn) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT bpmn_xml FROM workflow.workflow_definitions WHERE id = %s",
                (str(definition_id),),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Workflow definition {definition_id} not found",
                )
            bpmn_xml = row["bpmn_xml"]

    try:
        return validate_definition_xml(bpmn_xml)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@app.post("/internal/instances", status_code=status.HTTP_201_CREATED)
def create_instance(req: StartInstanceRequest) -> dict[str, Any]:
    """Starts a new workflow instance from a published definition."""
    dsn = get_db_url()
    try:
        with get_connection(dsn) as conn:
            return start_instance(
                conn=conn,
                definition_id=req.definition_id,
                context_id=req.context_id,
                subject_entity_id=req.subject_entity_id,
                initial_data=req.initial_data,
                started_by=req.started_by,
            )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.exception("Error starting workflow instance")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc


@app.post("/internal/instances/{instance_id}/cancel")
def cancel_workflow_instance(instance_id: uuid.UUID) -> dict[str, Any]:
    """Cancels a running or waiting workflow instance."""
    dsn = get_db_url()
    with get_connection(dsn) as conn:
        res = cancel_instance(conn, instance_id)
        if not res:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Workflow instance {instance_id} not found",
            )
        return res


@app.post("/internal/instances/{instance_id}/signal")
def signal_workflow_instance(
    instance_id: uuid.UUID,
    req: SignalInstanceRequest,
) -> dict[str, Any]:
    """Dispatches a signal to a workflow instance."""
    dsn = get_db_url()
    with get_connection(dsn) as conn:
        signal_instance(
            conn=conn,
            instance_id=instance_id,
            signal_name=req.signal_name,
            payload=req.payload,
            immediate=True,
        )
    return {"status": "signaled", "instance_id": str(instance_id)}
