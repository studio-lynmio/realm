"""Wave 2 Integration Test Suite for SpiffWorkflow 3.2 Headless Engine & Workers.

Covers:
1. Parallel advance_instance Serialization & Monotonic Lock Version
2. Deadlock Regression (Phase A SKIP LOCKED + Phase B FOR UPDATE -> Zero 40P01)
3. Deterministic Timer SLA Wakeup & Non-interrupting Boundary Service Task
4. Full md_avatar_autofit.bpmn Path Matrix (10 paths + error catching & cancellation)
5. FastAPI Control Plane Endpoints (/healthz, /validate, /instances, /cancel, /signal)
"""

from __future__ import annotations

import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from workflow_engine.app import app
from workflow_engine.db import get_connection
from workflow_engine.engine import (
    advance_instance,
    cancel_instance,
    start_instance,
)
from workflow_engine.workers import (
    process_async_jobs_once,
    process_outbox_once,
    tick_timers_once,
)

FIXTURE_PATH = (
    Path(__file__).resolve().parent.parent / "fixtures" / "md_avatar_autofit.bpmn"
)

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://realm:realm_local_dev_only@127.0.0.1:5432/realm_test_011_w2",
)


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    """Ensure test database has schema migrations and clean state."""
    os.environ["TEST_DATABASE_URL"] = TEST_DB_URL
    os.environ["WORKFLOW_WORKER_ENABLED"] = "false"  # Disable background worker during sync tests


@pytest.fixture
def db_conn():
    """Yields a psycopg database connection to the isolated test database."""
    with get_connection(TEST_DB_URL, autocommit=False) as conn:
        yield conn


@pytest.fixture(autouse=True)
def clean_db_state(db_conn):
    """Ensures clean state across tests by removing leftover rows from omc_core tables."""
    with db_conn.cursor() as cur:
        cur.execute("DELETE FROM omc_core.workflow_events_outbox")
        cur.execute("DELETE FROM omc_core.workflow_async_jobs")
        cur.execute("DELETE FROM omc_core.workflow_timers")
        cur.execute("DELETE FROM omc_core.workflow_task_bindings")
        cur.execute("DELETE FROM omc_core.workflow_instances")
        cur.execute("DELETE FROM omc_core.tasks")
        cur.execute("DELETE FROM omc_core.entities WHERE entity_kind = 'task'")
    db_conn.commit()
    yield


@pytest.fixture
def avatar_autofit_def_id(db_conn) -> str:
    """Inserts and publishes md_avatar_autofit.bpmn workflow definition in test DB."""
    xml_content = FIXTURE_PATH.read_text("utf-8")
    with db_conn.cursor() as cur:
        # Create or update published definition
        cur.execute(
            """
            INSERT INTO omc_core.workflow_definitions (
              id, key, version, name, description, bpmn_xml, status, created_by
            )
            VALUES (
              gen_random_uuid(), 'md_avatar_autofit_test', 1,
              'MD Avatar AutoFit Test', 'Integration test definition',
              %s, 'published', 'test_runner'
            )
            ON CONFLICT (key, version) DO UPDATE
            SET bpmn_xml = EXCLUDED.bpmn_xml, status = 'published'
            RETURNING id
            """,
            (xml_content,),
        )
        row = cur.fetchone()
        def_id = str(row["id"])
    db_conn.commit()
    return def_id


@pytest.fixture
def error_handling_def_id(db_conn) -> str:
    """Inserts and publishes a BPMN process with an ErrorBoundaryEvent for testing caught errors."""
    xml_content = """<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                  xmlns:lynmio="https://lynmio.com/schema/bpmn/1.0"
                  id="Def_ErrorTest"
                  targetNamespace="https://lynmio.com/workflow">
  <bpmn:error id="Error_Topology" name="TopologyError" errorCode="ERR_NON_MANIFOLD" />
  <bpmn:process id="Process_ErrorHandling" isExecutable="true">
    <bpmn:startEvent id="Start_1" />
    <bpmn:serviceTask id="Service_Inspect" lynmio:taskFunctionalClass="rigging" lynmio:serviceConnectorType="external_worker" lynmio:actionKey="dcc.inspect_avatar_mesh" />
    <bpmn:boundaryEvent id="Boundary_Err" attachedToRef="Service_Inspect">
      <bpmn:errorEventDefinition id="ErrDef_1" errorRef="Error_Topology" />
    </bpmn:boundaryEvent>
    <bpmn:userTask id="User_ManualRemesh" lynmio:taskFunctionalClass="rigging" />
    <bpmn:endEvent id="End_Normal" />
    <bpmn:endEvent id="End_ErrorHandled" />
    <bpmn:sequenceFlow id="f1" sourceRef="Start_1" targetRef="Service_Inspect" />
    <bpmn:sequenceFlow id="f2" sourceRef="Service_Inspect" targetRef="End_Normal" />
    <bpmn:sequenceFlow id="f3" sourceRef="Boundary_Err" targetRef="User_ManualRemesh" />
    <bpmn:sequenceFlow id="f4" sourceRef="User_ManualRemesh" targetRef="End_ErrorHandled" />
  </bpmn:process>
</bpmn:definitions>
"""
    with db_conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO omc_core.workflow_definitions (
              id, key, version, name, description, bpmn_xml, status, created_by
            )
            VALUES (
              gen_random_uuid(), 'error_handling_test', 1,
              'Error Handling Test', 'Test error boundary catching',
              %s, 'published', 'test_runner'
            )
            ON CONFLICT (key, version) DO UPDATE
            SET bpmn_xml = EXCLUDED.bpmn_xml, status = 'published'
            RETURNING id
            """,
            (xml_content,),
        )
        row = cur.fetchone()
        def_id = str(row["id"])
    db_conn.commit()
    return def_id


# ============================================================================
# 1. Parallel advance_instance Serialization & Monotonic Lock Version
# ============================================================================


def test_parallel_advance_instance_monotonic_lock_version(avatar_autofit_def_id):
    """Verify that multiple concurrent threads calling advance_instance on the same instance

    are cleanly serialized by the Phase B FOR UPDATE lock, resulting in strictly monotonic
    lock_version increments with zero concurrency exceptions or state corruption.
    """
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
            started_by="test_concurrency",
        )
    inst_id = str(inst["id"])
    initial_version = inst["lock_version"]

    def _call_advance(idx: int) -> int:
        with get_connection(TEST_DB_URL) as conn:
            updated = advance_instance(conn, inst_id)
            assert updated is not None
            return updated["lock_version"]

    num_threads = 6
    with ThreadPoolExecutor(max_workers=num_threads) as executor:
        futures = [executor.submit(_call_advance, i) for i in range(num_threads)]
        versions = [f.result() for f in futures]

    # Verify that all calls succeeded and final version reflects monotonic increments
    with get_connection(TEST_DB_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT lock_version, status FROM omc_core.workflow_instances WHERE id = %s",
                (inst_id,),
            )
            final_row = cur.fetchone()

    final_version = final_row["lock_version"]
    assert final_version == initial_version + num_threads
    assert final_row["status"] == "waiting"


# ============================================================================
# 2. Deadlock Regression (Zero AB-BA Deadlocks)
# ============================================================================


def test_deadlock_regression_zero_deadlocks(avatar_autofit_def_id):
    """Verify that concurrent outbox processing, timer ticking, and instance advancement

    never trigger PostgreSQL 40P01 deadlocks due to the two-phase lock invariant.
    """
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
        )
    inst_id = str(inst["id"])

    # Simulate simultaneous outbox processing, timer ticking, and advance_instance
    errors: list[Exception] = []

    def _worker_outbox():
        try:
            with get_connection(TEST_DB_URL) as conn:
                process_outbox_once(conn, limit=10)
        except Exception as e:
            errors.append(e)

    def _worker_timers():
        try:
            with get_connection(TEST_DB_URL) as conn:
                tick_timers_once(conn, limit=10)
        except Exception as e:
            errors.append(e)

    def _worker_advance():
        try:
            with get_connection(TEST_DB_URL) as conn:
                advance_instance(conn, inst_id)
        except Exception as e:
            errors.append(e)

    workers = [
        _worker_outbox,
        _worker_timers,
        _worker_advance,
        _worker_outbox,
        _worker_advance,
    ]
    with ThreadPoolExecutor(max_workers=len(workers)) as executor:
        list(executor.map(lambda fn: fn(), workers))

    # Assert no deadlock (40P01) or other errors occurred
    assert len(errors) == 0, f"Concurrent workers encountered errors: {errors}"


# ============================================================================
# 3. Deterministic Timer SLA Wakeup & Non-interrupting Boundary Service Task
# ============================================================================


def test_timer_cleanup_sla_wakeup_non_interrupting(avatar_autofit_def_id):
    """Verify that non-interrupting Timer_CleanUpSLA fires and registers Service_NotifyCleanUpSLA

    while User_CleanUpAndSimplify remains active and unblocked.
    """
    with get_connection(TEST_DB_URL) as conn:
        # Step 1: Start instance
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
        )
        inst_id = str(inst["id"])

        # AutoInspect mesh -> creates async job
        process_async_jobs_once(conn)
        # Advance instance with inspection result
        process_outbox_once(conn)

        # Step 2: Complete User_CheckGeometryIssues with clean_in_blender
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT realm_task_id, spiff_task_id FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CheckGeometryIssues' AND binding_status = 'active'
                """,
                (inst_id,),
            )
            b_row = cur.fetchone()
            assert b_row is not None
            task_id = b_row["realm_task_id"]
            spiff_id = b_row["spiff_task_id"]

            # Verify Phase 4A Method B columns are synchronized on projected UserTask
            cur.execute(
                """
                SELECT has_task_type, has_task_status
                FROM omc_core.tasks
                WHERE entity_id = %s
                """,
                (task_id,),
            )
            t_row = cur.fetchone()
            assert t_row is not None
            assert t_row["has_task_type"] == "https://lynmio.com/ontology/user_task"
            assert t_row["has_task_status"] == "https://lynmio.com/ontology/task_status_ready"

            # Emit human task completed event
            cur.execute(
                """
                INSERT INTO omc_core.workflow_events_outbox (
                  instance_id, event_type, realm_task_id, spiff_task_id, payload
                )
                VALUES (%s, 'human_task_completed', %s, %s, %s::jsonb)
                """,
                (
                    inst_id,
                    task_id,
                    spiff_id,
                    json.dumps({
                        "output_data": {
                            "geometry_clean_action": "clean_in_blender",
                            "has_geometry_issues": True,
                        }
                    }),
                ),
            )
        conn.commit()
        process_outbox_once(conn)

        # Step 3: Verify User_CleanUpAndSimplify is active and Timer_CleanUpSLA is pending
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT bpmn_element_id, binding_status FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CleanUpAndSimplify'
                """,
                (inst_id,),
            )
            cleanup_b = cur.fetchone()
            assert cleanup_b is not None
            assert cleanup_b["binding_status"] == "active"

            cur.execute(
                """
                SELECT id, bpmn_element_id, status FROM omc_core.workflow_timers
                WHERE instance_id = %s AND bpmn_element_id = 'Timer_CleanUpSLA'
                """,
                (inst_id,),
            )
            timer_row = cur.fetchone()
            assert timer_row is not None
            assert timer_row["status"] == "pending"

            # Fast-forward timer to past
            cur.execute(
                "UPDATE omc_core.workflow_timers SET fire_at = now() - interval '10 seconds' WHERE id = %s",
                (timer_row["id"],),
            )
        conn.commit()

        # Step 4a: Phase A Lease Invariant (Crash-safe: remains 'pending' with leased_until)
        with conn.cursor() as cur:
            cur.execute(
                """
                WITH due AS (
                  SELECT id, instance_id
                  FROM omc_core.workflow_timers
                  WHERE status = 'pending'
                    AND fire_at <= now()
                    AND (leased_until IS NULL OR leased_until < now())
                  ORDER BY fire_at ASC
                  LIMIT 1
                  FOR UPDATE SKIP LOCKED
                )
                UPDATE omc_core.workflow_timers t
                SET leased_until = now() + interval '60 seconds'
                FROM due
                WHERE t.id = due.id
                RETURNING t.id, t.status, t.leased_until
                """
            )
            leased_timer = cur.fetchone()
            assert leased_timer is not None
            assert leased_timer["status"] == "pending", "Timer must stay 'pending' during Phase A lease"
            assert leased_timer["leased_until"] is not None
        conn.commit()

        # Step 4b: Phase B advance_instance commits -> transitions to 'fired' and clears leased_until
        advance_instance(conn, inst_id)

        with conn.cursor() as cur:
            cur.execute(
                "SELECT status, leased_until FROM omc_core.workflow_timers WHERE id = %s",
                (timer_row["id"],),
            )
            fired_timer = cur.fetchone()
            assert fired_timer["status"] == "fired"
            assert fired_timer["leased_until"] is None

        # Step 5: Verify both User_CleanUpAndSimplify and Service_NotifyCleanUpSLA are active
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT execution_summary FROM omc_core.workflow_instances WHERE id = %s
                """,
                (inst_id,),
            )
            summary = cur.fetchone()["execution_summary"]
            active_ids = summary["activeElementIds"]
            assert "User_CleanUpAndSimplify" in active_ids
            assert "Service_NotifyCleanUpSLA" in active_ids

        # Step 6: Process async job for Service_NotifyCleanUpSLA
        jobs_processed = process_async_jobs_once(conn)
        assert jobs_processed == 1
        process_outbox_once(conn)

        # SLA branch reached End_SLANotified; User_CleanUpAndSimplify is still active!
        with conn.cursor() as cur:
            cur.execute(
                "SELECT execution_summary FROM omc_core.workflow_instances WHERE id = %s",
                (inst_id,),
            )
            summary = cur.fetchone()["execution_summary"]
            assert "End_SLANotified" in summary["completedElementIds"]
            assert "User_CleanUpAndSimplify" in summary["activeElementIds"]

        # Step 7: Complete User_CleanUpAndSimplify with working_now = True -> advances to End_Done
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT realm_task_id, spiff_task_id FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CleanUpAndSimplify' AND binding_status = 'active'
                """,
                (inst_id,),
            )
            cleanup_b = cur.fetchone()
            cur.execute(
                """
                INSERT INTO omc_core.workflow_events_outbox (
                  instance_id, event_type, realm_task_id, spiff_task_id, payload
                )
                VALUES (%s, 'human_task_completed', %s, %s, %s::jsonb)
                """,
                (
                    inst_id,
                    cleanup_b["realm_task_id"],
                    cleanup_b["spiff_task_id"],
                    json.dumps({"output_data": {"working_now": True}}),
                ),
            )
        conn.commit()
        process_outbox_once(conn)

        # Instance must now be completed at End_Done
        with conn.cursor() as cur:
            cur.execute(
                "SELECT status, execution_summary FROM omc_core.workflow_instances WHERE id = %s",
                (inst_id,),
            )
            final_row = cur.fetchone()
            assert final_row["status"] == "completed"
            assert "End_Done" in final_row["execution_summary"]["completedElementIds"]


# ============================================================================
# 4. Full Path Matrix for md_avatar_autofit.bpmn
# ============================================================================


def _complete_active_user_task(conn: Any, inst_id: str, bpmn_id: str, output_data: dict[str, Any]) -> None:
    """Helper to atomically emit a human_task_completed event and advance the instance."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT realm_task_id, spiff_task_id FROM omc_core.workflow_task_bindings
            WHERE instance_id = %s AND bpmn_element_id = %s AND binding_status = 'active'
            """,
            (inst_id, bpmn_id),
        )
        b = cur.fetchone()
        assert b is not None, f"No active binding found for {bpmn_id} in instance {inst_id}"
        cur.execute(
            """
            INSERT INTO omc_core.workflow_events_outbox (
              instance_id, event_type, realm_task_id, spiff_task_id, payload
            )
            VALUES (%s, 'human_task_completed', %s, %s, %s::jsonb)
            """,
            (inst_id, b["realm_task_id"], b["spiff_task_id"], json.dumps({"output_data": output_data})),
        )
    conn.commit()
    process_outbox_once(conn)


def test_path_1_clean_mesh_happy_path(avatar_autofit_def_id):
    """Path 1: Clean mesh (no geometry issues) -> Humanoid -> A/T Pose -> Visible -> Measure -> Done."""
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2, "pose_loop_count": 0, "max_pose_loops": 2},
        )
        inst_id = str(inst["id"])

        # AutoInspect returns no issues
        process_async_jobs_once(conn)
        process_outbox_once(conn)

        # User_CheckGeometryIssues -> has_geometry_issues = False
        _complete_active_user_task(conn, inst_id, "User_CheckGeometryIssues", {"has_geometry_issues": False})

        # User_CheckHumanoid -> is_humanoid = True
        _complete_active_user_task(conn, inst_id, "User_CheckHumanoid", {"is_humanoid": True})

        # User_CheckPose -> is_a_or_t_pose = True
        _complete_active_user_task(conn, inst_id, "User_CheckPose", {"is_a_or_t_pose": True})

        # User_CheckVisibility -> is_visible_on_screen = True
        _complete_active_user_task(conn, inst_id, "User_CheckVisibility", {"is_visible_on_screen": True})

        # User_MeasureHeight -> height_comparison = 'bigger'
        _complete_active_user_task(conn, inst_id, "User_MeasureHeight", {"height_comparison": "bigger"})

        # User_ScaleDown -> working_now = True
        _complete_active_user_task(conn, inst_id, "User_ScaleDown", {"working_now": True})

        # Verify completed at End_Done
        with conn.cursor() as cur:
            cur.execute("SELECT status, execution_summary FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            row = cur.fetchone()
            assert row["status"] == "completed"
            assert "End_Done" in row["execution_summary"]["completedElementIds"]


def test_path_3_humanoid_false_manual_fallback(avatar_autofit_def_id):
    """Path 3: Non-humanoid avatar branches to User_ManualFallback and completes at End_ManualFallback."""
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
        )
        inst_id = str(inst["id"])

        process_async_jobs_once(conn)
        process_outbox_once(conn)

        _complete_active_user_task(conn, inst_id, "User_CheckGeometryIssues", {"has_geometry_issues": False})
        _complete_active_user_task(conn, inst_id, "User_CheckHumanoid", {"is_humanoid": False})
        _complete_active_user_task(conn, inst_id, "User_ManualFallback", {"fallback_notes": "Quadruped avatar"})

        with conn.cursor() as cur:
            cur.execute("SELECT status, execution_summary FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            row = cur.fetchone()
            assert row["status"] == "completed"
            assert "End_ManualFallback" in row["execution_summary"]["completedElementIds"]


def test_path_5_geometry_loop_limit_escalation(avatar_autofit_def_id):
    """Path 5: Geometry cleanup fails repeatedly, reaching max_geometry_loops=1, and escalates to support."""
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 1},
        )
        inst_id = str(inst["id"])

        process_async_jobs_once(conn)
        process_outbox_once(conn)

        # Check issues -> has issues -> User_CleanUpAndSimplify
        _complete_active_user_task(conn, inst_id, "User_CheckGeometryIssues", {"has_geometry_issues": True})

        # User_CleanUpAndSimplify with working_now = False -> increments loop to 1
        _complete_active_user_task(conn, inst_id, "User_CleanUpAndSimplify", {"working_now": False})

        # Loop limit reached (1 >= 1) -> Service_EscalateSupport
        with conn.cursor() as cur:
            cur.execute("SELECT execution_summary FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            summary = cur.fetchone()["execution_summary"]
            assert summary["loopCounts"]["geometry"] == 1
            assert "Service_EscalateSupport" in summary["activeElementIds"]

        # Process escalation connector job
        process_async_jobs_once(conn)
        process_outbox_once(conn)

        with conn.cursor() as cur:
            cur.execute("SELECT status, execution_summary FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            row = cur.fetchone()
            assert row["status"] == "completed"
            assert "End_ContactSupport" in row["execution_summary"]["completedElementIds"]


def test_path_7_human_task_skipped(avatar_autofit_def_id):
    """Path 7: Task is skipped via human_task_skipped outbox event."""
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
        )
        inst_id = str(inst["id"])

        process_async_jobs_once(conn)
        process_outbox_once(conn)

        # Skip User_CheckGeometryIssues
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT realm_task_id, spiff_task_id FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CheckGeometryIssues' AND binding_status = 'active'
                """,
                (inst_id,),
            )
            b = cur.fetchone()
            cur.execute(
                """
                INSERT INTO omc_core.workflow_events_outbox (
                  instance_id, event_type, realm_task_id, spiff_task_id, payload
                )
                VALUES (%s, 'human_task_skipped', %s, %s, %s::jsonb)
                """,
                (
                    inst_id,
                    b["realm_task_id"],
                    b["spiff_task_id"],
                    json.dumps({
                        "skip_reason": "Pre-validated mesh",
                        "output_data": {"has_geometry_issues": False},
                    }),
                ),
            )
        conn.commit()
        process_outbox_once(conn)

        # Task advanced past CheckGeometryIssues
        with conn.cursor() as cur:
            cur.execute("SELECT execution_summary FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            summary = cur.fetchone()["execution_summary"]
            assert "User_CheckGeometryIssues" in summary["completedElementIds"]


def test_path_8_uncaught_error_fails_instance(avatar_autofit_def_id):
    """Path 8: An uncaught error event fails the instance with status='failed' and error_detail populated."""
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(conn=conn, definition_id=avatar_autofit_def_id)
        inst_id = str(inst["id"])

        process_async_jobs_once(conn)
        process_outbox_once(conn)

        # Emit uncaught human_task_failed
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT realm_task_id, spiff_task_id FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CheckGeometryIssues'
                """,
                (inst_id,),
            )
            b = cur.fetchone()
            cur.execute(
                """
                INSERT INTO omc_core.workflow_events_outbox (
                  instance_id, event_type, realm_task_id, spiff_task_id, payload
                )
                VALUES (%s, 'human_task_failed', %s, %s, %s::jsonb)
                """,
                (
                    inst_id,
                    b["realm_task_id"],
                    b["spiff_task_id"],
                    json.dumps({"fault_name": "FATAL_MESH_CORRUPTION", "fault_data": {"vertex_error": "NaN"}}),
                ),
            )
        conn.commit()
        process_outbox_once(conn)

        with conn.cursor() as cur:
            cur.execute("SELECT status, error_detail FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            row = cur.fetchone()
            assert row["status"] == "failed"
            assert row["error_detail"]["fault_name"] == "FATAL_MESH_CORRUPTION"


def test_path_9_caught_error_boundary_event(error_handling_def_id):
    """Path 9: Boundary error event catches matching fault and routes cleanly along exception flow."""
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(conn=conn, definition_id=error_handling_def_id)
        inst_id = str(inst["id"])

        # Service_Inspect is ready
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT spiff_task_id FROM omc_core.workflow_async_jobs
                WHERE instance_id = %s AND bpmn_element_id = 'Service_Inspect'
                """,
                (inst_id,),
            )
            job = cur.fetchone()
            spiff_id = job["spiff_task_id"]

            # Emit service job failed with catchable error TopologyError (code: ERR_NON_MANIFOLD)
            cur.execute(
                """
                INSERT INTO omc_core.workflow_events_outbox (
                  instance_id, event_type, spiff_task_id, payload
                )
                VALUES (%s, 'service_job_failed', %s, %s::jsonb)
                """,
                (
                    inst_id,
                    spiff_id,
                    json.dumps({"fault_name": "TopologyError", "fault_data": {"code": "ERR_NON_MANIFOLD"}}),
                ),
            )
        conn.commit()
        process_outbox_once(conn)

        # Boundary caught the error! User_ManualRemesh must now be active
        with conn.cursor() as cur:
            cur.execute("SELECT status, execution_summary FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            row = cur.fetchone()
            assert row["status"] == "waiting"
            assert "User_ManualRemesh" in row["execution_summary"]["activeElementIds"]

        # Complete User_ManualRemesh -> advances to End_ErrorHandled
        _complete_active_user_task(conn, inst_id, "User_ManualRemesh", {"remesh_done": True})

        with conn.cursor() as cur:
            cur.execute("SELECT status, execution_summary FROM omc_core.workflow_instances WHERE id = %s", (inst_id,))
            row = cur.fetchone()
            assert row["status"] == "completed"
            assert "End_ErrorHandled" in row["execution_summary"]["completedElementIds"]


def test_path_10_cancel_instance(avatar_autofit_def_id):
    """Path 10: cancel_instance marks instance 'cancelled', cancels bound tasks to 'exited', and cancels timers."""
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(conn=conn, definition_id=avatar_autofit_def_id)
        inst_id = str(inst["id"])

        process_async_jobs_once(conn)
        process_outbox_once(conn)

        # Now User_CheckGeometryIssues is active
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT realm_task_id FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CheckGeometryIssues'
                """,
                (inst_id,),
            )
            b = cur.fetchone()
            realm_task_id = b["realm_task_id"]

        # Cancel the workflow instance
        res = cancel_instance(conn, inst_id)
        assert res["status"] == "cancelled"

        # Verify task entity was transitioned to 'exited' and binding to 'cancelled'
        with conn.cursor() as cur:
            cur.execute("SELECT status FROM omc_core.entities WHERE id = %s", (realm_task_id,))
            assert cur.fetchone()["status"] == "exited"

            cur.execute("SELECT binding_status FROM omc_core.workflow_task_bindings WHERE realm_task_id = %s", (realm_task_id,))
            assert cur.fetchone()["binding_status"] == "cancelled"


# ============================================================================
# 5. FastAPI Control Plane Endpoints
# ============================================================================


def test_fastapi_healthz():
    """Verify GET /healthz endpoint returns 200 healthy."""
    client = TestClient(app)
    response = client.get("/healthz")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "workflow-engine"


def test_fastapi_validate_definition(avatar_autofit_def_id):
    """Verify POST /internal/definitions/{id}/validate endpoint."""
    client = TestClient(app)
    response = client.post(f"/internal/definitions/{avatar_autofit_def_id}/validate")
    assert response.status_code == 200
    data = response.json()
    assert data["valid"] is True
    assert data["process_id"] == "Process_MdAvatarAutofit"


def test_fastapi_instances_crud_lifecycle(avatar_autofit_def_id):
    """Verify POST /internal/instances, /signal, and /cancel endpoints."""
    client = TestClient(app)

    # 1. Start instance
    start_payload = {
        "definition_id": avatar_autofit_def_id,
        "initial_data": {"geometry_loop_count": 0, "max_geometry_loops": 2},
        "started_by": "api_test_user",
    }
    response = client.post("/internal/instances", json=start_payload)
    assert response.status_code == 201
    data = response.json()
    inst_id = data["id"]
    assert data["status"] == "waiting"

    # 2. Dispatch signal
    signal_payload = {"signal_name": "TestSignal", "payload": {"foo": "bar"}}
    res_signal = client.post(f"/internal/instances/{inst_id}/signal", json=signal_payload)
    assert res_signal.status_code == 200
    assert res_signal.json()["status"] == "signaled"

    # 3. Cancel instance
    res_cancel = client.post(f"/internal/instances/{inst_id}/cancel")
    assert res_cancel.status_code == 200
    assert res_cancel.json()["status"] == "cancelled"


# ============================================================================
# 6. Audit Regression: RestrictedPythonScriptEngine & Crash-Safe Timer Leasing
# ============================================================================


def test_advance_instance_enforces_restricted_python_script_engine(avatar_autofit_def_id):
    """Verify that advance_instance attaches RestrictedPythonScriptEngine at runtime

    so conditions and script tasks strictly execute within the RestrictedPython sandbox.
    """
    from unittest.mock import patch
    from workflow_engine.sandbox import RestrictedPythonScriptEngine

    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
        )
        inst_id = str(inst["id"])

        process_async_jobs_once(conn)
        process_outbox_once(conn)

        # Complete User_CheckGeometryIssues to trigger gateway condition evaluation in advance_instance
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT realm_task_id, spiff_task_id FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CheckGeometryIssues' AND binding_status = 'active'
                """,
                (inst_id,),
            )
            b_row = cur.fetchone()
            task_id = b_row["realm_task_id"]
            spiff_id = b_row["spiff_task_id"]

            # Verify Phase 4A Method B columns are synchronized on projected UserTask
            cur.execute(
                """
                SELECT has_task_type, has_task_status
                FROM omc_core.tasks
                WHERE entity_id = %s
                """,
                (task_id,),
            )
            t_row = cur.fetchone()
            assert t_row is not None
            assert t_row["has_task_type"] == "https://lynmio.com/ontology/user_task"
            assert t_row["has_task_status"] == "https://lynmio.com/ontology/task_status_ready"

            cur.execute(
                """
                INSERT INTO omc_core.workflow_events_outbox (
                  instance_id, event_type, realm_task_id, spiff_task_id, payload
                )
                VALUES (%s, 'human_task_completed', %s, %s, %s::jsonb)
                """,
                (
                    inst_id,
                    task_id,
                    spiff_id,
                    json.dumps({
                        "output_data": {
                            "has_geometry_issues": False,
                        }
                    }),
                ),
            )
        conn.commit()

        # Spy on RestrictedPythonScriptEngine.evaluate to prove it is called during advance_instance
        with patch.object(
            RestrictedPythonScriptEngine,
            "evaluate",
            wraps=RestrictedPythonScriptEngine().evaluate,
        ) as mock_eval:
            process_outbox_once(conn)
            assert mock_eval.call_count > 0, (
                "Runtime expression evaluation in advance_instance must execute via RestrictedPythonScriptEngine"
            )


def test_timer_crash_safe_leasing_and_firing_atomic_phase_b(avatar_autofit_def_id):
    """Verify that tick_timers_once leases timers in Phase A without marking them 'fired',

    and that 'fired' status is committed atomically in Phase B by advance_instance.
    """
    with get_connection(TEST_DB_URL) as conn:
        inst = start_instance(
            conn=conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
        )
        inst_id = str(inst["id"])

        # AutoInspect mesh -> creates async job
        process_async_jobs_once(conn)
        process_outbox_once(conn)

        # Complete User_CheckGeometryIssues with clean_in_blender
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT realm_task_id, spiff_task_id FROM omc_core.workflow_task_bindings
                WHERE instance_id = %s AND bpmn_element_id = 'User_CheckGeometryIssues' AND binding_status = 'active'
                """,
                (inst_id,),
            )
            b_row = cur.fetchone()
            task_id = b_row["realm_task_id"]
            spiff_id = b_row["spiff_task_id"]

            # Verify Phase 4A Method B columns are synchronized on projected UserTask
            cur.execute(
                """
                SELECT has_task_type, has_task_status
                FROM omc_core.tasks
                WHERE entity_id = %s
                """,
                (task_id,),
            )
            t_row = cur.fetchone()
            assert t_row is not None
            assert t_row["has_task_type"] == "https://lynmio.com/ontology/user_task"
            assert t_row["has_task_status"] == "https://lynmio.com/ontology/task_status_ready"

            cur.execute(
                """
                INSERT INTO omc_core.workflow_events_outbox (
                  instance_id, event_type, realm_task_id, spiff_task_id, payload
                )
                VALUES (%s, 'human_task_completed', %s, %s, %s::jsonb)
                """,
                (
                    inst_id,
                    task_id,
                    spiff_id,
                    json.dumps({
                        "output_data": {
                            "geometry_clean_action": "clean_in_blender",
                            "has_geometry_issues": True,
                        }
                    }),
                ),
            )
        conn.commit()
        process_outbox_once(conn)

        # Fast-forward timer to past
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE omc_core.workflow_timers
                SET fire_at = now() - interval '10 seconds'
                WHERE instance_id = %s AND bpmn_element_id = 'Timer_CleanUpSLA'
                RETURNING id, status
                """,
                (inst_id,),
            )
            timer_row = cur.fetchone()
            assert timer_row is not None
            assert timer_row["status"] == "pending"
            timer_id = timer_row["id"]
        conn.commit()

        # Run tick_timers_once: leases in Phase A, then advances in Phase B
        ticked = tick_timers_once(conn)
        assert ticked == 1

        # In DB, timer is now 'fired' with leased_until NULL
        with conn.cursor() as cur:
            cur.execute(
                "SELECT status, leased_until FROM omc_core.workflow_timers WHERE id = %s",
                (timer_id,),
            )
            final_row = cur.fetchone()
            assert final_row["status"] == "fired"
            assert final_row["leased_until"] is None


class TestPhase4BSSOTGuardAndSystemExit:
    """Verifies engine.py routes task cancellations through omc_core.ht_system_exit_task."""

    def test_cancel_instance_uses_ht_system_exit_task_and_preserves_terminal_states(
        self, db_conn, avatar_autofit_def_id
    ):
        import uuid
        from workflow_engine.engine import cancel_instance, start_instance

        inst = start_instance(
            conn=db_conn,
            definition_id=avatar_autofit_def_id,
            initial_data={"geometry_loop_count": 0, "max_geometry_loops": 2},
            started_by="test-cancel",
        )
        inst_id = str(inst["id"])

        with db_conn.cursor() as cur:
            # Create an active bound UserTask
            cur.execute(
                """
                INSERT INTO omc_core.entities (entity_kind, code, name, status, created_by)
                VALUES ('task', 'TSK-WF-ACT-1', 'WF Active Task', 'ready', 'workflow-engine')
                RETURNING id
                """
            )
            active_task_id = str(cur.fetchone()["id"])
            cur.execute(
                """
                INSERT INTO omc_core.tasks (
                  entity_id, task_functional_class, task_structural_class,
                  has_task_type, has_task_status
                )
                VALUES (
                  %s, 'review', 'user_task',
                  'https://lynmio.com/ontology/user_task',
                  'https://lynmio.com/ontology/task_status_ready'
                )
                """,
                (active_task_id,),
            )
            cur.execute(
                """
                INSERT INTO omc_core.workflow_task_bindings (
                  instance_id, spiff_task_id, bpmn_element_id, realm_task_id, binding_status
                )
                VALUES (%s, %s, 'User_Active', %s, 'active')
                """,
                (inst_id, str(uuid.uuid4()), active_task_id),
            )

            # Create a PART_OF child subtask under the active task
            cur.execute(
                """
                INSERT INTO omc_core.entities (entity_kind, code, name, status, created_by)
                VALUES ('task', 'TSK-WF-SUB-1', 'WF Child Subtask', 'ready', 'workflow-engine')
                RETURNING id
                """
            )
            sub_id = str(cur.fetchone()["id"])
            cur.execute(
                """
                INSERT INTO omc_core.tasks (
                  entity_id, task_functional_class, task_structural_class,
                  has_task_type, has_task_status
                )
                VALUES (
                  %s, 'review', 'user_task',
                  'https://lynmio.com/ontology/user_task',
                  'https://lynmio.com/ontology/task_status_ready'
                )
                """,
                (sub_id,),
            )
            cur.execute(
                """
                INSERT INTO omc_core.relationships (source_id, target_id, relationship_type, created_by)
                VALUES (%s, %s, 'PART_OF', 'workflow-engine')
                """,
                (sub_id, active_task_id),
            )

            # Create another bound task already in terminal 'error' state
            cur.execute(
                """
                INSERT INTO omc_core.entities (entity_kind, code, name, status, created_by)
                VALUES ('task', 'TSK-WF-ERR-1', 'WF Terminal Error Task', 'ready', 'workflow-engine')
                RETURNING id
                """
            )
            err_task_id = str(cur.fetchone()["id"])
            cur.execute(
                """
                INSERT INTO omc_core.tasks (
                  entity_id, task_functional_class, task_structural_class,
                  has_task_type, has_task_status
                )
                VALUES (
                  %s, 'review', 'user_task',
                  'https://lynmio.com/ontology/user_task',
                  'https://lynmio.com/ontology/task_status_ready'
                )
                """,
                (err_task_id,),
            )
            cur.execute(
                "SELECT omc_core.ht_system_exit_task(%s::uuid, 'error', 'PREEXISTING_ERR', %s::uuid)",
                (err_task_id, inst_id),
            )
            cur.execute(
                """
                INSERT INTO omc_core.workflow_task_bindings (
                  instance_id, spiff_task_id, bpmn_element_id, realm_task_id, binding_status
                )
                VALUES (%s, %s, 'User_Err', %s, 'active')
                """,
                (inst_id, str(uuid.uuid4()), err_task_id),
            )
        db_conn.commit()

        cancelled = cancel_instance(db_conn, inst_id)
        assert cancelled is not None
        assert cancelled["status"] == "cancelled"

        with db_conn.cursor() as cur:
            cur.execute(
                """
                SELECT e.status, t.has_task_status
                FROM omc_core.entities e
                JOIN omc_core.tasks t ON t.entity_id = e.id
                WHERE e.id = %s
                """,
                (active_task_id,),
            )
            active_after = cur.fetchone()
            assert active_after["status"] == "exited"
            assert active_after["has_task_status"] == "https://lynmio.com/ontology/task_status_exited"

            cur.execute(
                "SELECT status FROM omc_core.entities WHERE id = %s",
                (sub_id,),
            )
            assert cur.fetchone()["status"] == "exited"

            cur.execute(
                "SELECT status FROM omc_core.entities WHERE id = %s",
                (err_task_id,),
            )
            assert cur.fetchone()["status"] == "error"

            cur.execute(
                """
                SELECT payload->>'operation' AS op
                FROM omc_core.prov_activities
                WHERE entity_id = %s AND activity_type = 'status_transition'
                ORDER BY started_at DESC, id DESC
                LIMIT 1
                """,
                (active_task_id,),
            )
            assert cur.fetchone()["op"] == "exit"
