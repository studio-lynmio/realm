"""BpmnWorkflowSerializer configuration and execution_summary extractor."""

from __future__ import annotations

from typing import Any

from SpiffWorkflow.bpmn.serializer.config import DEFAULT_CONFIG
from SpiffWorkflow.bpmn.serializer.default.task_spec import BpmnTaskSpecConverter
from SpiffWorkflow.bpmn.serializer.workflow import BpmnWorkflowSerializer
from SpiffWorkflow.bpmn.specs.defaults import ServiceTask, UserTask
from SpiffWorkflow.task import TaskState

from workflow_engine.parser import AsyncServiceTask


class LynmioTaskSpecConverter(BpmnTaskSpecConverter):
    """TaskSpecConverter that guarantees lossless round-trip of lynmio:* metadata."""

    def to_dict(self, spec: Any) -> dict[str, Any]:
        dct = super().to_dict(spec)
        ext = dct.get("extensions", {}) or {}
        attr_map = {
            "task_functional_class": "taskFunctionalClass",
            "service_connector_type": "serviceConnectorType",
            "action_key": "actionKey",
            "max_attempts": "maxAttempts",
            "assignee_id": "assigneeId",
            "is_skipable": "isSkipable",
            "form_schema_key": "formSchemaKey",
            "instructions": "instructions",
            "potential_owners": "potentialOwners",
            "form_schema": "formSchema",
            "payload_template": "payloadTemplate",
        }
        for attr, key in attr_map.items():
            val = getattr(spec, attr, None)
            if val is not None and key not in ext:
                ext[key] = val
        dct["extensions"] = ext
        return dct

    def from_dict(self, dct: dict[str, Any]) -> Any:
        spec = super().from_dict(dct)
        ext = getattr(spec, "extensions", {}) or {}
        key_map = {
            "taskFunctionalClass": "task_functional_class",
            "serviceConnectorType": "service_connector_type",
            "actionKey": "action_key",
            "maxAttempts": "max_attempts",
            "assigneeId": "assignee_id",
            "isSkipable": "is_skipable",
            "formSchemaKey": "form_schema_key",
            "instructions": "instructions",
            "potentialOwners": "potential_owners",
            "formSchema": "form_schema",
            "payloadTemplate": "payload_template",
        }
        for ext_key, attr in key_map.items():
            if ext_key in ext:
                setattr(spec, attr, ext[ext_key])
        if isinstance(spec, (ServiceTask, AsyncServiceTask)):
            spec.manual = True
        return spec


def configure_serializer(
    custom_config: dict[type, type] | None = None,
) -> BpmnWorkflowSerializer:
    """Configures a BpmnWorkflowSerializer with Lynmio custom task specs and converters."""
    config = dict(DEFAULT_CONFIG)
    config[AsyncServiceTask] = LynmioTaskSpecConverter
    config[ServiceTask] = LynmioTaskSpecConverter
    config[UserTask] = LynmioTaskSpecConverter

    if custom_config:
        config.update(custom_config)

    registry = BpmnWorkflowSerializer.configure(config=config)
    return BpmnWorkflowSerializer(registry=registry)


def extract_execution_summary(workflow: Any) -> dict[str, Any]:
    """Projects live SpiffWorkflow task tree state into Spec 011 §2.1 execution_summary shape.

    JSON Shape:
    {
      "completedElementIds": [],
      "activeElementIds": [],
      "waitingElementIds": [],
      "erroredElementIds": [],
      "loopCounts": { "geometry": 0, "pose": 0 }
    }
    """
    completed_ids: list[str] = []
    active_ids: list[str] = []
    waiting_ids: list[str] = []
    errored_ids: list[str] = []

    seen_completed: set[str] = set()
    seen_active: set[str] = set()
    seen_waiting: set[str] = set()
    seen_errored: set[str] = set()

    # Traverse tasks in workflow tree
    for task in workflow.get_tasks():
        spec = getattr(task, "task_spec", None)
        if not spec:
            continue

        bpmn_id = getattr(spec, "bpmn_id", None)
        # Filter out Spiff internal synthetic tasks (which have bpmn_id is None)
        if not bpmn_id or not isinstance(bpmn_id, str):
            continue

        state = task.state
        if state == TaskState.COMPLETED:
            if bpmn_id not in seen_completed:
                seen_completed.add(bpmn_id)
                completed_ids.append(bpmn_id)
        elif state == TaskState.READY:
            if bpmn_id not in seen_active:
                seen_active.add(bpmn_id)
                active_ids.append(bpmn_id)
        elif state == TaskState.WAITING:
            if bpmn_id not in seen_waiting:
                seen_waiting.add(bpmn_id)
                waiting_ids.append(bpmn_id)
        elif state == TaskState.ERROR:
            if bpmn_id not in seen_errored:
                seen_errored.add(bpmn_id)
                errored_ids.append(bpmn_id)

    # Loop counts from top-level workflow variables
    wf_data = getattr(workflow, "data", {}) or {}
    # Also fallback to last_task.data if present
    if not wf_data and hasattr(workflow, "last_task") and workflow.last_task:
        wf_data = workflow.last_task.data or {}

    geometry_loops = int(wf_data.get("geometry_loop_count", 0))
    pose_loops = int(wf_data.get("pose_loop_count", 0))

    return {
        "completedElementIds": completed_ids,
        "activeElementIds": active_ids,
        "waitingElementIds": waiting_ids,
        "erroredElementIds": errored_ids,
        "loopCounts": {
            "geometry": geometry_loops,
            "pose": pose_loops,
        },
    }
