"""BpmnWorkflowSerializer configuration and execution_summary extractor."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from SpiffWorkflow.bpmn.serializer.config import DEFAULT_CONFIG
from SpiffWorkflow.bpmn.serializer.default.task_spec import (
    BpmnTaskSpecConverter,
    ScriptTaskConverter,
)
from SpiffWorkflow.bpmn.serializer.default.workflow import TaskConverter
from SpiffWorkflow.bpmn.serializer.workflow import BpmnWorkflowSerializer
from SpiffWorkflow.bpmn.specs.defaults import (
    ManualTask,
    NoneTask,
    ScriptTask,
    ServiceTask,
    UserTask,
)
from SpiffWorkflow.bpmn.specs.mixins.events.event_types import CatchingEvent
from SpiffWorkflow.task import Task, TaskState

from workflow_engine.parser import AsyncServiceTask


class LynmioTaskSpecMixin:
    """Mixin that guarantees lossless round-trip of lynmio:* metadata."""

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


class LynmioTaskSpecConverter(LynmioTaskSpecMixin, BpmnTaskSpecConverter):
    pass


class LynmioScriptTaskConverter(LynmioTaskSpecMixin, ScriptTaskConverter):
    pass


class RobustTaskConverter(TaskConverter):
    """Task converter that guarantees deterministic data retention across serialization cycles.

    Standard SpiffWorkflow 3.2 TaskConverter attempts delta compression against task.parent,
    which loses variables if task dictionaries are restored in non-topographical order.
    RobustTaskConverter serializes and deserializes the full materialized task.data directly.
    """

    def to_dict(self, task: Any) -> dict[str, Any]:
        d = super().to_dict(task)
        d["data"] = self.registry.convert(task.data)
        return d

    def from_dict(self, dct: dict[str, Any], workflow: Any) -> Any:
        task_spec = workflow.spec.task_specs.get(dct["task_spec"])
        task = self.target_class(workflow, task_spec, state=dct["state"], id=UUID(dct["id"]))
        task._parent = UUID(dct["parent"]) if dct["parent"] is not None else None
        task._children = [UUID(child) for child in dct["children"]]
        task.last_state_change = dct["last_state_change"]
        task.triggered = dct["triggered"]
        task.internal_data = self.registry.restore(dct["internal_data"])
        if isinstance(task_spec, CatchingEvent) and task.has_state(TaskState.WAITING):
            task.workflow.top_workflow.event_manager.add_task(task)
        task.data = self.registry.restore(dct.get("data", {}))
        return task


def configure_serializer(
    custom_config: dict[type, type] | None = None,
) -> BpmnWorkflowSerializer:
    """Configures a BpmnWorkflowSerializer with Lynmio custom task specs and converters."""
    config = dict(DEFAULT_CONFIG)
    config[Task] = RobustTaskConverter
    config[AsyncServiceTask] = LynmioTaskSpecConverter
    config[ServiceTask] = LynmioTaskSpecConverter
    config[UserTask] = LynmioTaskSpecConverter
    config[ManualTask] = LynmioTaskSpecConverter
    config[NoneTask] = LynmioTaskSpecConverter
    config[ScriptTask] = LynmioScriptTaskConverter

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

    # Loop counts from top-level workflow variables merged with active/latest task data
    wf_data: dict[str, Any] = dict(getattr(workflow, "data", {}) or {})
    for task in workflow.get_tasks():
        if getattr(task, "data", None) and isinstance(task.data, dict):
            for k in ("geometry_loop_count", "pose_loop_count"):
                if k in task.data and task.data[k] is not None:
                    wf_data[k] = task.data[k]
    if hasattr(workflow, "last_task") and workflow.last_task and getattr(workflow.last_task, "data", None):
        for k in ("geometry_loop_count", "pose_loop_count"):
            if k in workflow.last_task.data and workflow.last_task.data[k] is not None:
                wf_data[k] = workflow.last_task.data[k]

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
