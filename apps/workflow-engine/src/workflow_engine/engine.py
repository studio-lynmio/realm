"""SpiffWorkflow 3.2 BPMN Engine core operations with two-phase locking."""

from __future__ import annotations

import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from SpiffWorkflow.bpmn.specs.defaults import (
    ServiceTask,
    UserTask,
)
from SpiffWorkflow.bpmn.specs.event_definitions import (
    ErrorEventDefinition,
    SignalEventDefinition,
)
from SpiffWorkflow.bpmn.specs.event_definitions.timer import TimerEventDefinition
from SpiffWorkflow.bpmn.util.event import BpmnEvent
from SpiffWorkflow.bpmn.workflow import BpmnWorkflow
from SpiffWorkflow.task import TaskState

from workflow_engine.parser import AsyncServiceTask, LynmioBpmnParser
from workflow_engine.sandbox import (
    RestrictedPythonScriptEngine,
    validate_bpmn_expressions,
)
from workflow_engine.serializer import (
    configure_serializer,
    extract_execution_summary,
)

logger = logging.getLogger(__name__)

VALID_FUNCTIONAL_CLASSES = {
    "writing",
    "concept_design",
    "storyboarding",
    "previs",
    "modeling",
    "rigging",
    "lookdev",
    "layout",
    "animation",
    "mocap_cleanup",
    "lighting",
    "fx",
    "rendering",
    "editorial",
    "conform_finish",
    "titles_graphics",
    "audio_post",
    "dailies_packaging",
    "distribution",
    "tool_dev",
    "pipeline_td",
    "shader_rd",
    "ci_automation",
    "web_maintenance",
    "server_ops",
    "backup_security",
    "compositing",
    "review",
}


def parse_spec_from_xml(bpmn_xml: str) -> Any:
    """Parses BPMN XML using LynmioBpmnParser and returns the top-level process specification."""
    parser = LynmioBpmnParser()
    parser.add_bpmn_str(bpmn_xml)
    if not parser.process_parsers:
        raise ValueError("No executable process found in BPMN XML")
    return next(iter(parser.process_parsers.values())).get_spec()


def validate_definition_xml(bpmn_xml: str) -> dict[str, Any]:
    """Validates BPMN XML syntax and runs RestrictedPython AST static analysis."""
    spec = parse_spec_from_xml(bpmn_xml)
    validate_bpmn_expressions(spec)
    return {
        "valid": True,
        "process_id": getattr(spec, "bpmn_id", getattr(spec, "name", "unknown")),
        "task_count": len(getattr(spec, "task_specs", {})),
    }


def start_instance(
    conn: Any,
    definition_id: uuid.UUID | str,
    context_id: uuid.UUID | str | None = None,
    subject_entity_id: uuid.UUID | str | None = None,
    initial_data: dict[str, Any] | None = None,
    started_by: str = "system",
) -> dict[str, Any]:
    """Starts a new workflow instance from a published definition."""
    def_uuid = str(definition_id)
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, key, version, name, bpmn_xml, status
            FROM omc_core.workflow_definitions
            WHERE id = %s
            """,
            (def_uuid,),
        )
        def_row = cur.fetchone()
        if not def_row:
            raise ValueError(f"Workflow definition {definition_id} not found")
        if def_row["status"] != "published":
            raise ValueError(
                f"Workflow definition {definition_id} has status {def_row['status']!r}, expected 'published'"
            )

        spec = parse_spec_from_xml(def_row["bpmn_xml"])
        wf = BpmnWorkflow(spec, script_engine=RestrictedPythonScriptEngine())

        init_vars = dict(initial_data or {})
        if init_vars:
            wf.set_data(**init_vars)
            for t in wf.get_tasks():
                t.set_data(**init_vars)

        wf.refresh_waiting_tasks()
        if init_vars:
            for t in wf.get_tasks():
                t.set_data(**init_vars)

        wf.do_engine_steps()

        status = "completed" if wf.is_completed() else "waiting"
        serializer = configure_serializer()
        state_json = serializer.serialize_json(wf)
        summary = extract_execution_summary(wf)

        instance_id = uuid.uuid4()
        cur.execute(
            """
            INSERT INTO omc_core.workflow_instances (
              id, definition_id, context_id, subject_entity_id,
              status, state_json, execution_summary, started_by
            )
            VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s)
            RETURNING id, definition_id, context_id, subject_entity_id, status,
                      execution_summary, lock_version, started_by, started_at
            """,
            (
                instance_id,
                def_uuid,
                str(context_id) if context_id else None,
                str(subject_entity_id) if subject_entity_id else None,
                status,
                state_json,
                json.dumps(summary),
                started_by,
            ),
        )
        row = cur.fetchone()

        _project_workflow_state(cur, instance_id, context_id, wf)

    conn.commit()
    return dict(row)


def advance_instance(conn: Any, instance_id: uuid.UUID | str) -> dict[str, Any] | None:
    """Executes Phase B: Locks instance row FOR UPDATE, applies events, runs steps, and projects state."""
    inst_uuid = str(instance_id)

    with conn.cursor() as cur:
        # Phase B Lock: Must lock workflow_instances first to eliminate AB-BA deadlocks
        cur.execute(
            """
            SELECT id, definition_id, context_id, subject_entity_id, status,
                   state_json, execution_summary, lock_version, error_detail
            FROM omc_core.workflow_instances
            WHERE id = %s
            FOR UPDATE
            """,
            (inst_uuid,),
        )
        inst_row = cur.fetchone()
        if not inst_row:
            return None

        if inst_row["status"] in ("completed", "failed", "cancelled"):
            return dict(inst_row)

        serializer = configure_serializer()
        raw_state = inst_row["state_json"]
        if isinstance(raw_state, dict):
            raw_state = json.dumps(raw_state)
        wf = serializer.deserialize_json(raw_state)
        wf.script_engine = RestrictedPythonScriptEngine()
        for sp in getattr(wf, "subprocesses", {}).values():
            sp.script_engine = wf.script_engine

        # 1. Check for due timers in workflow_timers for this instance
        cur.execute(
            """
            SELECT id, spiff_task_id, bpmn_element_id
            FROM omc_core.workflow_timers
            WHERE instance_id = %s AND status = 'pending' AND fire_at <= now()
            FOR UPDATE
            """,
            (inst_uuid,),
        )
        due_timers = cur.fetchall()
        due_timer_ids: list[int] = []
        for dt in due_timers:
            due_timer_ids.append(dt["id"])
            target_spiff_id = str(dt["spiff_task_id"])
            for t in wf.get_tasks(state=TaskState.WAITING):
                if str(t.id) == target_spiff_id:
                    # Expire timer so refresh_waiting_tasks triggers it
                    past_iso = (datetime.now(UTC) - timedelta(seconds=1)).isoformat()
                    t._set_internal_data(event_fired=True, event_value=past_iso)

        if due_timer_ids:
            cur.execute(
                """
                UPDATE omc_core.workflow_timers
                SET status = 'fired',
                    leased_until = NULL
                WHERE id = ANY(%s)
                """,
                (due_timer_ids,),
            )

        # 2. Fetch pending or leased outbox events for this instance
        cur.execute(
            """
            SELECT id, event_type, realm_task_id, spiff_task_id, payload
            FROM omc_core.workflow_events_outbox
            WHERE instance_id = %s
              AND (status = 'pending' OR (status = 'pending' AND leased_until IS NOT NULL))
            ORDER BY id ASC
            FOR UPDATE
            """,
            (inst_uuid,),
        )
        outbox_rows = cur.fetchall()

        instance_failed = False
        error_detail = inst_row.get("error_detail")
        processed_event_ids: list[int] = []

        for evt in outbox_rows:
            evt_id = evt["id"]
            evt_type = evt["event_type"]
            spiff_id = str(evt["spiff_task_id"]) if evt.get("spiff_task_id") else None
            payload = evt["payload"] if isinstance(evt["payload"], dict) else json.loads(evt["payload"] or "{}")

            processed_event_ids.append(evt_id)

            if evt_type == "human_task_completed":
                task_found = False
                for t in wf.get_tasks(state=TaskState.READY):
                    if spiff_id and str(t.id) == spiff_id:
                        output_data = payload.get("output_data", {})
                        if isinstance(output_data, dict):
                            t.set_data(**output_data)
                        t.complete()
                        task_found = True
                        break
                if not task_found:
                    logger.warning("human_task_completed: task %s not ready in workflow %s", spiff_id, inst_uuid)

            elif evt_type == "human_task_skipped":
                for t in wf.get_tasks(state=TaskState.READY):
                    if spiff_id and str(t.id) == spiff_id:
                        out_data = payload.get("output_data", {})
                        if isinstance(out_data, dict):
                            t.set_data(**out_data)
                        t.set_data(skipped=True, skip_reason=payload.get("skip_reason"))
                        t.complete()
                        break

            elif evt_type == "human_task_failed":
                fault_name = payload.get("fault_name") or "HumanTaskError"
                fault_data = payload.get("fault_data") or {}
                err_code = (
                    payload.get("error_code")
                    or (fault_data.get("code") if isinstance(fault_data, dict) else None)
                    or (fault_data.get("error_code") if isinstance(fault_data, dict) else None)
                    or fault_name
                )
                error_event = BpmnEvent(ErrorEventDefinition(fault_name, code=err_code))
                caught_count = wf.top_workflow.event_manager.catch(error_event)
                if caught_count == 0:
                    instance_failed = True
                    error_detail = {
                        "fault_name": fault_name,
                        "fault_data": fault_data,
                        "source": "human_task_failed",
                        "spiff_task_id": spiff_id,
                    }

            elif evt_type == "service_job_completed":
                out_data = payload.get("output_data") or payload.get("result") or payload
                task_found = False
                for t in wf.get_tasks(state=TaskState.READY):
                    if spiff_id and str(t.id) == spiff_id:
                        if isinstance(out_data, dict):
                            t.set_data(**out_data)
                        t.complete()
                        task_found = True
                        break
                if not task_found:
                    logger.warning("service_job_completed: task %s not ready in workflow %s", spiff_id, inst_uuid)

            elif evt_type == "service_job_failed":
                fault_name = payload.get("fault_name") or "ServiceJobError"
                fault_data = payload.get("fault_data") or {}
                err_code = (
                    payload.get("error_code")
                    or (fault_data.get("code") if isinstance(fault_data, dict) else None)
                    or (fault_data.get("error_code") if isinstance(fault_data, dict) else None)
                    or fault_name
                )
                error_event = BpmnEvent(ErrorEventDefinition(fault_name, code=err_code))
                caught_count = wf.top_workflow.event_manager.catch(error_event)
                if caught_count == 0:
                    instance_failed = True
                    error_detail = {
                        "fault_name": fault_name,
                        "fault_data": fault_data,
                        "source": "service_job_failed",
                        "spiff_task_id": spiff_id,
                    }

            elif evt_type == "signal_received":
                signal_name = payload.get("signal_name") or "Signal"
                signal_event = BpmnEvent(SignalEventDefinition(signal_name))
                wf.top_workflow.event_manager.catch(signal_event)

        # 3. Engine execution steps
        if not instance_failed:
            wf.refresh_waiting_tasks()
            wf.do_engine_steps()

        # 4. Determine status
        if instance_failed:
            new_status = "failed"
            completed_at = datetime.now(UTC)
        elif wf.is_completed():
            new_status = "completed"
            completed_at = datetime.now(UTC)
        else:
            new_status = "waiting"
            completed_at = None

        # 5. Project state to DB
        _project_workflow_state(cur, inst_uuid, inst_row["context_id"], wf)

        # 6. Mark processed outbox events
        if processed_event_ids:
            cur.execute(
                """
                UPDATE omc_core.workflow_events_outbox
                SET status = 'processed',
                    processed_at = now(),
                    leased_until = NULL
                WHERE id = ANY(%s)
                """,
                (processed_event_ids,),
            )

        # 7. Update instance row
        summary = extract_execution_summary(wf)
        new_state_json = serializer.serialize_json(wf)

        cur.execute(
            """
            UPDATE omc_core.workflow_instances
            SET status = %s,
                state_json = %s,
                execution_summary = %s::jsonb,
                error_detail = %s::jsonb,
                lock_version = lock_version + 1,
                completed_at = %s
            WHERE id = %s
            RETURNING id, definition_id, context_id, subject_entity_id, status,
                      execution_summary, error_detail, lock_version, started_by, started_at, completed_at
            """,
            (
                new_status,
                new_state_json,
                json.dumps(summary),
                json.dumps(error_detail) if error_detail else None,
                completed_at,
                inst_uuid,
            ),
        )
        updated_row = cur.fetchone()

    conn.commit()
    return dict(updated_row) if updated_row else None


def cancel_instance(conn: Any, instance_id: uuid.UUID | str) -> dict[str, Any] | None:
    """Cancels a running or waiting workflow instance, cascading cancellation to tasks, timers, and jobs."""
    inst_uuid = str(instance_id)

    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, status, lock_version
            FROM omc_core.workflow_instances
            WHERE id = %s
            FOR UPDATE
            """,
            (inst_uuid,),
        )
        row = cur.fetchone()
        if not row:
            return None
        if row["status"] in ("completed", "failed", "cancelled"):
            return dict(row)

        # Cancel active task bindings and bound tasks
        cur.execute(
            """
            UPDATE omc_core.workflow_task_bindings
            SET binding_status = 'cancelled'
            WHERE instance_id = %s AND binding_status = 'active'
            RETURNING realm_task_id
            """,
            (inst_uuid,),
        )
        bound_tasks = [r["realm_task_id"] for r in cur.fetchall()]

        if bound_tasks:
            cur.execute(
                """
                UPDATE omc_core.entities
                SET status = 'exited'
                WHERE id = ANY(%s) AND status NOT IN ('completed', 'failed', 'exited')
                """,
                (bound_tasks,),
            )
            cur.execute(
                """
                UPDATE omc_core.tasks
                SET completed_at = now()
                WHERE entity_id = ANY(%s) AND completed_at IS NULL
                """,
                (bound_tasks,),
            )

        # Cancel pending timers
        cur.execute(
            """
            UPDATE omc_core.workflow_timers
            SET status = 'cancelled'
            WHERE instance_id = %s AND status = 'pending'
            """,
            (inst_uuid,),
        )

        # Cancel pending/running async jobs
        cur.execute(
            """
            UPDATE omc_core.workflow_async_jobs
            SET status = 'cancelled'
            WHERE instance_id = %s AND status IN ('pending', 'running')
            """,
            (inst_uuid,),
        )

        # Update instance status
        cur.execute(
            """
            UPDATE omc_core.workflow_instances
            SET status = 'cancelled',
                completed_at = now(),
                lock_version = lock_version + 1
            WHERE id = %s
            RETURNING id, definition_id, context_id, subject_entity_id, status,
                      execution_summary, error_detail, lock_version, started_by, started_at, completed_at
            """,
            (inst_uuid,),
        )
        updated = cur.fetchone()

    conn.commit()
    return dict(updated) if updated else None


def signal_instance(
    conn: Any,
    instance_id: uuid.UUID | str,
    signal_name: str,
    payload: dict[str, Any] | None = None,
    immediate: bool = True,
) -> None:
    """Emits a signal into the outbox and pg_notifies listeners."""
    inst_uuid = str(instance_id)
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO omc_core.workflow_events_outbox (
              instance_id, event_type, payload
            )
            VALUES (%s, 'signal_received', %s::jsonb)
            """,
            (
                inst_uuid,
                json.dumps({"signal_name": signal_name, "payload": payload or {}}),
            ),
        )
        cur.execute("SELECT pg_notify('workflow_events', %s)", (inst_uuid,))
    conn.commit()

    if immediate:
        advance_instance(conn, instance_id)


def _project_workflow_state(
    cur: Any,
    instance_id: uuid.UUID | str,
    context_id: uuid.UUID | str | None,
    wf: BpmnWorkflow,
) -> None:
    """Projects SpiffWorkflow task states into omc_core tables within the current transaction."""
    inst_uuid = str(instance_id)

    # 1. Project READY UserTasks -> entities, tasks, workflow_task_bindings
    for t in wf.get_tasks(state=TaskState.READY):
        if not isinstance(t.task_spec, UserTask):
            continue

        spiff_task_id = str(t.id)
        cur.execute(
            """
            SELECT id FROM omc_core.workflow_task_bindings
            WHERE instance_id = %s AND spiff_task_id = %s
            """,
            (inst_uuid, spiff_task_id),
        )
        if cur.fetchone():
            continue

        # Resolve assignee if specified
        assignee_str = getattr(t.task_spec, "assignee_id", None)
        target_assignee_id: str | None = None
        if assignee_str:
            cur.execute(
                """
                SELECT p.entity_id
                FROM omc_core.participants p
                JOIN omc_core.entities e ON e.id = p.entity_id
                WHERE e.id::text = %s OR e.code = %s OR p.oidc_sub = %s
                LIMIT 1
                """,
                (assignee_str, assignee_str, assignee_str),
            )
            p_row = cur.fetchone()
            if p_row:
                target_assignee_id = str(p_row["entity_id"])

        entity_id = uuid.uuid4()
        bpmn_elem_id = getattr(t.task_spec, "bpmn_id", "UserTask")
        short_inst = inst_uuid[:8]
        short_task = spiff_task_id[:8]
        code = f"TSK-WF-{short_inst}-{bpmn_elem_id}-{short_task}"
        name = getattr(t.task_spec, "bpmn_name", None) or getattr(t.task_spec, "name", None) or bpmn_elem_id
        description = getattr(t.task_spec, "instructions", "") or ""
        status = "reserved" if target_assignee_id else "ready"

        raw_func = (
            getattr(t.task_spec, "has_task_functional_class", None)
            or getattr(t.task_spec, "task_functional_class", None)
            or "review"
        )
        func_class = str(raw_func).removeprefix("https://lynmio.com/ontology/")
        if func_class not in VALID_FUNCTIONAL_CLASSES:
            func_class = "review"

        cur.execute(
            """
            SELECT concept_iri
            FROM omc_meta.skos_concepts
            WHERE scheme_iri = 'https://lynmio.com/ontology/TaskFunctionalClassScheme'
              AND (concept_iri = %s OR notation = %s)
            LIMIT 1
            """,
            (str(raw_func), func_class),
        )
        fc_row = cur.fetchone()
        has_task_func_iri = fc_row["concept_iri"] if fc_row else None
        has_task_status_iri = f"https://lynmio.com/ontology/task_status_{status}"

        is_skipable = bool(getattr(t.task_spec, "is_skipable", False))
        form_schema = getattr(t.task_spec, "form_schema", None)
        form_schema_json = json.dumps(form_schema) if form_schema else None

        # Insert entity
        cur.execute(
            """
            INSERT INTO omc_core.entities (
              id, entity_kind, code, name, description, status, custom_attrs, created_by
            )
            VALUES (%s, 'task', %s, %s, %s, %s, '{}'::jsonb, 'workflow-engine')
            """,
            (str(entity_id), code, name, description, status),
        )

        # Insert task (Method B Full-IRI columns + backward-compatible legacy columns)
        cur.execute(
            """
            INSERT INTO omc_core.tasks (
              entity_id, task_functional_class, task_structural_class,
              priority, assignee_id, context_id, is_skipable,
              has_task_type, has_task_status, has_task_functional_class
            )
            VALUES (
              %s, %s, 'user_task', 'medium', %s, %s, %s,
              'https://lynmio.com/ontology/user_task', %s, %s
            )
            """,
            (
                str(entity_id),
                func_class,
                target_assignee_id,
                str(context_id) if context_id else None,
                is_skipable,
                has_task_status_iri,
                has_task_func_iri,
            ),
        )

        # Insert binding
        cur.execute(
            """
            INSERT INTO omc_core.workflow_task_bindings (
              instance_id, spiff_task_id, bpmn_element_id, realm_task_id,
              form_schema, binding_status
            )
            VALUES (%s, %s, %s, %s, %s::jsonb, 'active')
            """,
            (
                inst_uuid,
                spiff_task_id,
                bpmn_elem_id,
                str(entity_id),
                form_schema_json,
            ),
        )

    # 2. Cancel bindings for UserTasks that are no longer active in SpiffWorkflow
    cur.execute(
        """
        SELECT id, spiff_task_id, realm_task_id
        FROM omc_core.workflow_task_bindings
        WHERE instance_id = %s AND binding_status = 'active'
        """,
        (inst_uuid,),
    )
    active_bindings = cur.fetchall()
    ready_or_waiting_spiff_ids = {
        str(t.id)
        for t in wf.get_tasks()
        if t.state in (TaskState.READY, TaskState.WAITING, TaskState.COMPLETED)
    }
    cancelled_task_ids: list[str] = []

    for b in active_bindings:
        b_spiff_id = str(b["spiff_task_id"])
        # If task state is CANCELLED or task is no longer in valid flow
        spiff_task = next((t for t in wf.get_tasks() if str(t.id) == b_spiff_id), None)
        if spiff_task is None or spiff_task.state == TaskState.CANCELLED:
            cur.execute(
                """
                UPDATE omc_core.workflow_task_bindings
                SET binding_status = 'cancelled'
                WHERE id = %s
                """,
                (b["id"],),
            )
            cancelled_task_ids.append(str(b["realm_task_id"]))

    if cancelled_task_ids:
        cur.execute(
            """
            UPDATE omc_core.entities
            SET status = 'exited'
            WHERE id = ANY(%s) AND status NOT IN ('completed', 'failed', 'exited')
            """,
            (cancelled_task_ids,),
        )
        cur.execute(
            """
            UPDATE omc_core.tasks
            SET completed_at = now()
            WHERE entity_id = ANY(%s) AND completed_at IS NULL
            """,
            (cancelled_task_ids,),
        )

    # 3. Project WAITING Timers -> workflow_timers
    for t in wf.get_tasks(state=TaskState.WAITING):
        event_def = getattr(t.task_spec, "event_definition", None)
        if not isinstance(event_def, TimerEventDefinition):
            continue

        spiff_task_id = str(t.id)
        cur.execute(
            """
            SELECT id FROM omc_core.workflow_timers
            WHERE instance_id = %s AND spiff_task_id = %s
            """,
            (inst_uuid, spiff_task_id),
        )
        if cur.fetchone():
            continue

        event_val = t.internal_data.get("event_value")
        if event_val:
            try:
                fire_at = datetime.fromisoformat(event_val)
            except Exception:
                fire_at = datetime.now(UTC)
        else:
            fire_at = datetime.now(UTC)

        bpmn_id = getattr(t.task_spec, "bpmn_id", "TimerEvent")
        cur.execute(
            """
            INSERT INTO omc_core.workflow_timers (
              instance_id, spiff_task_id, bpmn_element_id, fire_at, status
            )
            VALUES (%s, %s, %s, %s, 'pending')
            """,
            (inst_uuid, spiff_task_id, bpmn_id, fire_at),
        )

    # 4. Cancel pending timers that are no longer waiting
    cur.execute(
        """
        SELECT id, spiff_task_id
        FROM omc_core.workflow_timers
        WHERE instance_id = %s AND status = 'pending'
        """,
        (inst_uuid,),
    )
    pending_timers = cur.fetchall()
    for pt in pending_timers:
        pt_spiff_id = str(pt["spiff_task_id"])
        spiff_task = next((t for t in wf.get_tasks() if str(t.id) == pt_spiff_id), None)
        if spiff_task is None or spiff_task.state != TaskState.WAITING:
            cur.execute(
                """
                UPDATE omc_core.workflow_timers
                SET status = 'cancelled'
                WHERE id = %s
                """,
                (pt["id"],),
            )

    # 5. Project READY AsyncServiceTasks -> workflow_async_jobs
    for t in wf.get_tasks(state=TaskState.READY):
        spec = t.task_spec
        is_async_svc = isinstance(spec, AsyncServiceTask) or (
            isinstance(spec, ServiceTask) and getattr(spec, "manual", False)
        )
        if not is_async_svc:
            continue

        spiff_task_id = str(t.id)
        cur.execute(
            """
            SELECT id FROM omc_core.workflow_async_jobs
            WHERE instance_id = %s AND spiff_task_id = %s
            """,
            (inst_uuid, spiff_task_id),
        )
        if cur.fetchone():
            continue

        bpmn_id = getattr(spec, "bpmn_id", "ServiceTask")
        raw_conn = (
            getattr(spec, "has_service_task_implementation", None)
            or getattr(spec, "service_connector_type", None)
            or "external_worker"
        )
        conn_type = str(raw_conn).removeprefix("https://lynmio.com/ontology/")
        action_key = getattr(spec, "action_key", None) or "default.action"
        payload = getattr(spec, "payload_template", None) or getattr(t, "data", {}) or {}
        max_attempts = int(getattr(spec, "max_attempts", 3) or 3)

        cur.execute(
            """
            INSERT INTO omc_core.workflow_async_jobs (
              instance_id, spiff_task_id, bpmn_element_id,
              service_connector_type, action_key, input_payload,
              max_attempts, status
            )
            VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, 'pending')
            """,
            (
                inst_uuid,
                spiff_task_id,
                bpmn_id,
                conn_type,
                action_key,
                json.dumps(payload),
                max_attempts,
            ),
        )
