"""Wave 0 Spike Acceptance Test Suite for SpiffWorkflow 3.2.x.

Covers:
1. Extension & Serializer Round-Trip (lossless lynmio:* attributes and structured children)
2. Clean Halting (refresh_waiting_tasks + do_engine_steps, async ServiceTask pause, UserTask, TimerBoundaryEvent)
3. RestrictedPython Sandbox (allowed math/logic, blocked globals/builtins, static AST pre-validation)
4. BPMN Error Catching & Uncaught Policy (ErrorBoundaryEvent vs uncaught event detection)
5. md_avatar_autofit.bpmn Core Paths & execution_summary Projection
"""

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import pytest

from SpiffWorkflow.bpmn.specs.event_definitions import ErrorEventDefinition
from SpiffWorkflow.bpmn.util.event import BpmnEvent
from SpiffWorkflow.bpmn.workflow import BpmnWorkflow
from SpiffWorkflow.bpmn.serializer.workflow import (
    BpmnWorkflowSerializer,
)
from SpiffWorkflow.task import TaskState

from workflow_engine.parser import AsyncServiceTask, LynmioBpmnParser
from workflow_engine.sandbox import (
    RestrictedPythonScriptEngine,
    SecurityError,
    validate_bpmn_expressions,
)
from workflow_engine.serializer import (
    configure_serializer,
    extract_execution_summary,
)

FIXTURE_PATH = (
    Path(__file__).resolve().parent.parent / "fixtures" / "md_avatar_autofit.bpmn"
)


@pytest.fixture
def avatar_autofit_spec():
    """Load and parse the full md_avatar_autofit BPMN specification."""
    parser = LynmioBpmnParser()
    parser.add_bpmn_file(str(FIXTURE_PATH))
    return parser.get_spec("Process_MdAvatarAutofit")


@pytest.fixture
def initialized_workflow(avatar_autofit_spec):
    """Instantiate a BpmnWorkflow with initialized loop counters."""
    wf = BpmnWorkflow(avatar_autofit_spec)
    start_task = wf.get_tasks()[0]
    start_task.set_data(
        geometry_loop_count=0,
        pose_loop_count=0,
        max_geometry_loops=2,
        max_pose_loops=2,
    )
    return wf


# ============================================================================
# 1. Extension & Serializer Round-Trip
# ============================================================================


def test_extension_and_serializer_round_trip(avatar_autofit_spec):
    """Verify that lynmio:* scalar attributes and extension elements are parsed and

    preserved losslessly through BpmnWorkflowSerializer round-trip.
    """
    # 1. Verify parser captured extensions on the spec
    auto_inspect_spec = avatar_autofit_spec.task_specs["Service_AutoInspectMesh"]
    assert isinstance(auto_inspect_spec, AsyncServiceTask)
    assert auto_inspect_spec.manual is True
    assert auto_inspect_spec.task_functional_class == "rigging"
    assert auto_inspect_spec.service_connector_type == "external_worker"
    assert auto_inspect_spec.action_key == "dcc.inspect_avatar_mesh"
    assert auto_inspect_spec.max_attempts == 3

    check_geo_spec = avatar_autofit_spec.task_specs["User_CheckGeometryIssues"]
    assert check_geo_spec.task_functional_class == "rigging"
    assert check_geo_spec.actual_owner_id == "p-lead-rigging"
    assert check_geo_spec.is_skipable is False
    assert check_geo_spec.form_schema_key == "md_geometry_check"
    assert "Verify non-manifold edges" in check_geo_spec.instructions
    assert "p-lead-rigging" in check_geo_spec.potential_owners
    assert "has_geometry_issues" in check_geo_spec.form_schema["properties"]

    # 2. Run workflow to initial ready task
    wf = BpmnWorkflow(avatar_autofit_spec)
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # 3. Serialize to JSON
    serializer = configure_serializer()
    wf_json = serializer.serialize_json(wf)
    assert isinstance(wf_json, str)
    assert "Service_AutoInspectMesh" in wf_json
    assert "dcc.inspect_avatar_mesh" in wf_json
    assert "p-lead-rigging" in wf_json

    # 4. Deserialize into a fresh BpmnWorkflow
    restored_wf = serializer.deserialize_json(wf_json)
    assert isinstance(restored_wf, BpmnWorkflow)

    # 5. Assert spec attributes and extensions preserved on restored workflow
    restored_inspect = restored_wf.spec.task_specs["Service_AutoInspectMesh"]
    assert isinstance(restored_inspect, AsyncServiceTask)
    assert restored_inspect.manual is True
    assert restored_inspect.task_functional_class == "rigging"
    assert restored_inspect.service_connector_type == "external_worker"
    assert restored_inspect.action_key == "dcc.inspect_avatar_mesh"

    restored_user = restored_wf.spec.task_specs["User_CheckGeometryIssues"]
    assert restored_user.task_functional_class == "rigging"
    assert restored_user.actual_owner_id == "p-lead-rigging"
    assert restored_user.form_schema_key == "md_geometry_check"
    assert "has_geometry_issues" in restored_user.form_schema["properties"]

    # Ready task is identical
    ready_tasks = [
        t
        for t in restored_wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert len(ready_tasks) == 1
    assert ready_tasks[0].task_spec.bpmn_id == "Service_AutoInspectMesh"


# ============================================================================
# 2. Clean Halting & Task States
# ============================================================================


def test_clean_halting_and_async_service_task(initialized_workflow):
    """Verify execution halts at async ServiceTask, UserTask, and registers

    non-interrupting TimerBoundaryEvent without blocking the UserTask.
    """
    wf = initialized_workflow

    # Step 1: Start -> halts at async ServiceTask
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert ready == ["Service_AutoInspectMesh"]
    summary = extract_execution_summary(wf)
    assert summary["activeElementIds"] == ["Service_AutoInspectMesh"]
    assert summary["waitingElementIds"] == []

    # Step 2: External worker completes ServiceTask with payload
    task_inspect = wf.get_tasks(state=TaskState.READY)[0]
    task_inspect.set_data(
        inspect_summary="Non-manifold edges detected at neck joint",
        inspect_report_uri="realm://reports/mesh_inspect_001.json",
        has_geometry_issues=True,
    )
    task_inspect.complete()

    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Step 3: Halts at UserTask (User_CheckGeometryIssues)
    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert ready == ["User_CheckGeometryIssues"]
    summary = extract_execution_summary(wf)
    assert summary["activeElementIds"] == ["User_CheckGeometryIssues"]

    # Step 4: Complete User_CheckGeometryIssues -> advances to User_CleanUpAndSimplify
    user_task = wf.get_tasks(state=TaskState.READY)[0]
    user_task.set_data(geometry_clean_action="clean_in_blender")
    user_task.complete()

    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Step 5: User_CleanUpAndSimplify is active; non-interrupting Timer_CleanUpSLA is WAITING
    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    waiting = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.WAITING)
        if t.task_spec.bpmn_id
    ]

    assert ready == ["User_CleanUpAndSimplify"]
    assert waiting == ["Timer_CleanUpSLA"]

    summary = extract_execution_summary(wf)
    assert summary["activeElementIds"] == ["User_CleanUpAndSimplify"]
    assert summary["waitingElementIds"] == ["Timer_CleanUpSLA"]


# ============================================================================
# 3. RestrictedPython Sandbox
# ============================================================================


def test_restricted_python_sandbox_allowed_and_blocked():
    """Verify safe python expressions execute properly and dangerous constructs are blocked."""
    engine = RestrictedPythonScriptEngine()

    class DummyTask:

        def __init__(self, data):
            self.data = data
            self.workflow = None

    task = DummyTask({
        "geometry_loop_count": 1,
        "max_geometry_loops": 2,
        "height_comparison": "bigger",
        "is_humanoid": True,
        "items": [1, 2, 3],
        "rate": 1.256,
    })

    # Allowed expressions
    assert (
        engine.evaluate(task, "geometry_loop_count < max_geometry_loops")
        is True
    )
    assert engine.evaluate(task, "height_comparison == 'bigger'") is True
    assert engine.evaluate(task, "is_humanoid == True") is True
    assert engine.evaluate(task, "len(items) == 3") is True
    assert engine.evaluate(task, "round(rate, 2) == 1.26") is True
    assert engine.evaluate(task, "max([10, 20, 5]) == 20") is True

    # Allowed script execution
    engine.execute(task, "geometry_loop_count += 1")
    assert task.data["geometry_loop_count"] == 2

    # Forbidden: __import__
    with pytest.raises(SecurityError):
        engine.execute(task, "__import__('os').system('echo pwned')")

    # Forbidden: open
    with pytest.raises(SecurityError):
        engine.execute(task, "open('/etc/passwd')")

    # Forbidden: eval / exec / compile
    with pytest.raises(SecurityError):
        engine.evaluate(task, "eval('1 + 1')")

    with pytest.raises(SecurityError):
        engine.execute(task, "exec('x = 1')")

    with pytest.raises(SecurityError):
        engine.execute(task, "compile('1', '', 'eval')")

    # Forbidden: dunder traversal / private attribute access
    with pytest.raises(SecurityError):
        engine.evaluate(task, "().__class__.__mro__")

    with pytest.raises(SecurityError):
        engine.evaluate(task, "items.__class__")


def test_static_validation_of_bpmn_expressions(avatar_autofit_spec):
    """Verify static publish-time validation catches illegal expressions and passes valid ones."""
    # Valid specification must pass with 0 errors
    validate_bpmn_expressions(avatar_autofit_spec)

    # Inject illegal script into a script task and verify validation catches it
    corrupted_parser = LynmioBpmnParser()
    corrupted_parser.add_bpmn_file(str(FIXTURE_PATH))
    corrupted_spec = corrupted_parser.get_spec("Process_MdAvatarAutofit")

    corrupted_spec.task_specs["Script_IncrementGeometryLoop"].script = (
        "__import__('os').listdir('.')"
    )
    with pytest.raises(SecurityError) as exc_info:
        validate_bpmn_expressions(corrupted_spec)
    assert "Script_IncrementGeometryLoop" in str(exc_info.value)


# ============================================================================
# 4. BPMN Error Catching & Uncaught Policy
# ============================================================================


def test_bpmn_error_catching_and_uncaught_policy():
    """Verify ErrorEventDefinition caught by attached ErrorBoundaryEvent routes

    cleanly, and uncaught error detection returns caught == 0.
    """
    bpmn_xml = """<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                  xmlns:lynmio="https://lynmio.com/schema/bpmn/1.0"
                  id="Def_ErrorTest"
                  targetNamespace="https://lynmio.com/workflow">
  <bpmn:error id="Error_Topology" name="TopologyError" errorCode="ERR_NON_MANIFOLD" />
  <bpmn:process id="Process_ErrorHandling" isExecutable="true">
    <bpmn:startEvent id="Start_1" />
    <bpmn:serviceTask id="Service_Inspect" lynmio:taskFunctionalClass="humanoid_topology_validation" />
    <bpmn:boundaryEvent id="Boundary_Err" attachedToRef="Service_Inspect">
      <bpmn:errorEventDefinition id="ErrDef_1" errorRef="Error_Topology" />
    </bpmn:boundaryEvent>
    <bpmn:userTask id="User_ManualRemesh" />
    <bpmn:endEvent id="End_Normal" />
    <bpmn:endEvent id="End_ErrorHandled" />
    <bpmn:sequenceFlow id="f1" sourceRef="Start_1" targetRef="Service_Inspect" />
    <bpmn:sequenceFlow id="f2" sourceRef="Service_Inspect" targetRef="End_Normal" />
    <bpmn:sequenceFlow id="f3" sourceRef="Boundary_Err" targetRef="User_ManualRemesh" />
    <bpmn:sequenceFlow id="f4" sourceRef="User_ManualRemesh" targetRef="End_ErrorHandled" />
  </bpmn:process>
</bpmn:definitions>
"""
    parser = LynmioBpmnParser()
    parser.add_bpmn_str(bpmn_xml)
    wf = BpmnWorkflow(parser.get_spec("Process_ErrorHandling"))

    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert ready == ["Service_Inspect"]

    # 1. Test Uncaught Policy: Dispatch unknown error code
    unknown_event = BpmnEvent(
        ErrorEventDefinition("UnknownError", code="ERR_UNKNOWN")
    )
    uncaught_count = wf.top_workflow.event_manager.catch(unknown_event)
    assert uncaught_count == 0  # Uncaught error detected cleanly

    # Workflow state unaffected
    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert ready == ["Service_Inspect"]

    # 2. Test Caught Policy: Dispatch matching error
    matching_event = BpmnEvent(
        ErrorEventDefinition("TopologyError", code="ERR_NON_MANIFOLD")
    )
    caught_count = wf.top_workflow.event_manager.catch(matching_event)
    assert caught_count == 1  # Successfully caught by Boundary_Err

    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Original service task cancelled, execution routed to User_ManualRemesh
    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert ready == ["User_ManualRemesh"]

    # Complete error handling path to end
    remesh_task = wf.get_tasks(state=TaskState.READY)[0]
    remesh_task.complete()

    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    summary = extract_execution_summary(wf)
    assert "End_ErrorHandled" in summary["completedElementIds"]
    assert "End_Normal" not in summary["completedElementIds"]


# ============================================================================
# 5. Core md_avatar_autofit Paths & execution_summary Projection
# ============================================================================


def test_path_cleanup_happy_and_timer_sla(initialized_workflow):
    """Test Path A: Geometry cleanup happy path with non-interrupting Timer_CleanUpSLA firing."""
    wf = initialized_workflow
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # 1. Complete AutoInspectMesh with issues
    t_inspect = wf.get_tasks(state=TaskState.READY)[0]
    t_inspect.set_data(
        inspect_summary="Holes detected",
        inspect_report_uri="realm://mesh.json",
        has_geometry_issues=True,
    )
    t_inspect.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # 2. Complete CheckGeometryIssues
    t_check = wf.get_tasks(state=TaskState.READY)[0]
    t_check.set_data(geometry_clean_action="clean_in_blender")
    t_check.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # 3. User_CleanUpAndSimplify is active, Timer_CleanUpSLA is waiting
    timer_task = [
        t
        for t in wf.get_tasks(state=TaskState.WAITING)
        if t.task_spec.bpmn_id == "Timer_CleanUpSLA"
    ][0]

    # Fast-forward timer to expired state
    past_iso = (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()
    timer_task._set_internal_data(event_value=past_iso)

    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Non-interrupting timer fired: both User_CleanUpAndSimplify and Service_NotifyCleanUpSLA are READY
    ready_ids = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert "User_CleanUpAndSimplify" in ready_ids
    assert "Service_NotifyCleanUpSLA" in ready_ids

    # Complete SLA notification (send_event connector)
    t_sla = [
        t
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id == "Service_NotifyCleanUpSLA"
    ][0]
    t_sla.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    summary = extract_execution_summary(wf)
    assert "End_SLANotified" in summary["completedElementIds"]

    # Now complete User_CleanUpAndSimplify with working_now = True
    t_cleanup = [
        t
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id == "User_CleanUpAndSimplify"
    ][0]
    t_cleanup.set_data(working_now=True)
    t_cleanup.complete()

    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    final_summary = extract_execution_summary(wf)
    assert "End_Done" in final_summary["completedElementIds"]
    assert final_summary["activeElementIds"] == []
    assert final_summary["waitingElementIds"] == []
    assert final_summary["loopCounts"]["geometry"] == 0


def test_path_geometry_loop_limit_escalation(initialized_workflow):
    """Test Path B: Geometry loop reaches limit (max_geometry_loops=2) and escalates to support."""
    wf = initialized_workflow
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # AutoInspectMesh
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(
        inspect_summary="Bad mesh",
        inspect_report_uri="realm://x",
        has_geometry_issues=True,
    )
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # CheckGeometryIssues
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(geometry_clean_action="clean_in_blender")
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Loop 1: CleanUpAndSimplify (working_now = False)
    t = [
        t
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id == "User_CleanUpAndSimplify"
    ][0]
    t.set_data(working_now=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Returns to User_CheckGeometryIssues with loop count 1
    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert ready == ["User_CheckGeometryIssues"]
    s1 = extract_execution_summary(wf)
    assert s1["loopCounts"]["geometry"] == 1

    # Loop 2: User_CheckGeometryIssues
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(geometry_clean_action="clean_in_blender", has_geometry_issues=True)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Loop 2: CleanUpAndSimplify (working_now = False)
    t = [
        t
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id == "User_CleanUpAndSimplify"
    ][0]
    t.set_data(working_now=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Limit reached: routes to Service_EscalateSupport
    ready = [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ]
    assert ready == ["Service_EscalateSupport"]
    s2 = extract_execution_summary(wf)
    assert s2["loopCounts"]["geometry"] == 2
    assert s2["loopCounts"]["pose"] == 0

    # Complete escalation to End_ContactSupport
    t_esc = wf.get_tasks(state=TaskState.READY)[0]
    t_esc.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    s3 = extract_execution_summary(wf)
    assert "End_ContactSupport" in s3["completedElementIds"]


def test_path_pose_loop_limit_and_counter_isolation(initialized_workflow):
    """Test Path C: Pose loop retries to max_pose_loops=2 while geometry_loop_count remains 0."""
    wf = initialized_workflow
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # AutoInspect -> has_geometry_issues = False
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(
        inspect_summary="Clean mesh",
        inspect_report_uri="realm://x",
        has_geometry_issues=False,
    )
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # CheckGeometryIssues
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(has_geometry_issues=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # User_CheckHumanoid -> is_humanoid = True
    t = [
        t
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id == "User_CheckHumanoid"
    ][0]
    t.set_data(is_humanoid=True)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # User_CheckPose -> is_a_or_t_pose = False
    t = [
        t
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id == "User_CheckPose"
    ][0]
    t.set_data(is_a_or_t_pose=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Reaches User_AdjustPose
    assert [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ] == ["User_AdjustPose"]

    # Pose Loop 1: working_now = False
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(working_now=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Loops back to User_AdjustPose
    assert [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ] == ["User_AdjustPose"]
    s1 = extract_execution_summary(wf)
    assert s1["loopCounts"]["pose"] == 1
    assert s1["loopCounts"]["geometry"] == 0  # STRICT ISOLATION

    # Pose Loop 2: working_now = False
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(working_now=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Limit reached -> Service_EscalateSupport
    assert [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ] == ["Service_EscalateSupport"]
    s2 = extract_execution_summary(wf)
    assert s2["loopCounts"]["pose"] == 2
    assert s2["loopCounts"]["geometry"] == 0  # STRICT ISOLATION


def test_path_non_humanoid_fallback(initialized_workflow):
    """Test Path D: Non-humanoid input branches to User_ManualFallback -> End_ManualFallback."""
    wf = initialized_workflow
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # AutoInspect -> has_geometry_issues = False
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(
        inspect_summary="Quadruped",
        inspect_report_uri="realm://x",
        has_geometry_issues=False,
    )
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # User_CheckGeometryIssues
    t = wf.get_tasks(state=TaskState.READY)[0]
    t.set_data(has_geometry_issues=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # User_CheckHumanoid -> is_humanoid = False
    t = [
        t
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id == "User_CheckHumanoid"
    ][0]
    t.set_data(is_humanoid=False)
    t.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    # Routes to User_ManualFallback
    assert [
        t.task_spec.bpmn_id
        for t in wf.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ] == ["User_ManualFallback"]

    t_fallback = wf.get_tasks(state=TaskState.READY)[0]
    t_fallback.complete()
    wf.refresh_waiting_tasks()
    wf.do_engine_steps()

    summary = extract_execution_summary(wf)
    assert "End_ManualFallback" in summary["completedElementIds"]
    assert "End_Done" not in summary["completedElementIds"]


def test_path_height_comparison_branches(initialized_workflow):
    """Test Path E: Height comparison branches ('bigger' -> scale down -> Done, 'same' -> Escalate)."""
    # Helper to advance up to User_MeasureHeight
    def advance_to_measure_height(workflow):
        workflow.refresh_waiting_tasks()
        workflow.do_engine_steps()

        # AutoInspect
        t = workflow.get_tasks(state=TaskState.READY)[0]
        t.set_data(
            inspect_summary="Ok",
            inspect_report_uri="realm://x",
            has_geometry_issues=False,
        )
        t.complete()
        workflow.refresh_waiting_tasks()
        workflow.do_engine_steps()

        # CheckGeometryIssues
        t = workflow.get_tasks(state=TaskState.READY)[0]
        t.set_data(has_geometry_issues=False)
        t.complete()
        workflow.refresh_waiting_tasks()
        workflow.do_engine_steps()

        # Humanoid
        t = [
            t
            for t in workflow.get_tasks(state=TaskState.READY)
            if t.task_spec.bpmn_id == "User_CheckHumanoid"
        ][0]
        t.set_data(is_humanoid=True)
        t.complete()
        workflow.refresh_waiting_tasks()
        workflow.do_engine_steps()

        # Pose
        t = [
            t
            for t in workflow.get_tasks(state=TaskState.READY)
            if t.task_spec.bpmn_id == "User_CheckPose"
        ][0]
        t.set_data(is_a_or_t_pose=True)
        t.complete()
        workflow.refresh_waiting_tasks()
        workflow.do_engine_steps()

        # Visibility
        t = [
            t
            for t in workflow.get_tasks(state=TaskState.READY)
            if t.task_spec.bpmn_id == "User_CheckVisibility"
        ][0]
        t.set_data(is_visible_on_screen=True)
        t.complete()
        workflow.refresh_waiting_tasks()
        workflow.do_engine_steps()

        assert [
            t.task_spec.bpmn_id
            for t in workflow.get_tasks(state=TaskState.READY)
            if t.task_spec.bpmn_id
        ] == ["User_MeasureHeight"]

    # Branch 1: Height bigger -> Scale Down -> Done
    wf1 = initialized_workflow
    advance_to_measure_height(wf1)

    t_measure = wf1.get_tasks(state=TaskState.READY)[0]
    t_measure.set_data(height_comparison="bigger", measured_height_mm=2600)
    t_measure.complete()
    wf1.refresh_waiting_tasks()
    wf1.do_engine_steps()

    assert [
        t.task_spec.bpmn_id
        for t in wf1.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ] == ["User_ScaleDown"]

    t_scale = wf1.get_tasks(state=TaskState.READY)[0]
    t_scale.set_data(working_now=True)
    t_scale.complete()
    wf1.refresh_waiting_tasks()
    wf1.do_engine_steps()

    s1 = extract_execution_summary(wf1)
    assert "End_Done" in s1["completedElementIds"]

    # Branch 2: Height same -> Escalate
    spec = wf1.spec
    wf2 = BpmnWorkflow(spec)
    start_task = wf2.get_tasks()[0]
    start_task.set_data(
        geometry_loop_count=0,
        pose_loop_count=0,
        max_geometry_loops=2,
        max_pose_loops=2,
    )
    advance_to_measure_height(wf2)

    t_measure = wf2.get_tasks(state=TaskState.READY)[0]
    t_measure.set_data(height_comparison="same", measured_height_mm=1750)
    t_measure.complete()
    wf2.refresh_waiting_tasks()
    wf2.do_engine_steps()

    assert [
        t.task_spec.bpmn_id
        for t in wf2.get_tasks(state=TaskState.READY)
        if t.task_spec.bpmn_id
    ] == ["Service_EscalateSupport"]
