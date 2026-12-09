# Spec 011 Wave 0 Spike Findings — SpiffWorkflow 3.2.x & Sandbox

## 1. Runtime Versions & Environment

- **Python**: `3.12.15` (macOS arm64, pinned via `requires-python = ">=3.12,<3.13"`)
- **SpiffWorkflow**: `3.2.0`
- **RestrictedPython**: `9.0` (with `_inplacevar_` guard for augmented assignment `+=`, `safe_getattr` for dunder blocking)
- **lxml**: `6.2.1` (requires UTF-8 byte encoding `bpmn_str.encode("utf-8")` to bypass XML declaration errors)

## 2. Serializer Converter Registration Pattern (Wave 2 Reference)

In `SpiffWorkflow 3.2.0`, `ServiceTask` is omitted from `DEFAULT_CONFIG`. Custom task specs and subclasses must be registered in the serializer dictionary configuration:

```python
from SpiffWorkflow.bpmn.serializer.workflow import BpmnWorkflowSerializer
from SpiffWorkflow.bpmn.specs.defaults import ServiceTask, UserTask
from workflow_engine.parser import AsyncServiceTask
from workflow_engine.serializer import LynmioTaskSpecConverter

config = dict(BpmnWorkflowSerializer.DEFAULT_CONFIG)
converter = LynmioTaskSpecConverter()
config[AsyncServiceTask] = converter
config[ServiceTask] = converter
config[UserTask] = converter
serializer = BpmnWorkflowSerializer(registry=BpmnWorkflowSerializer.configure(config=config))
```
`LynmioTaskSpecConverter` ensures two-way lossless mapping between `spec.extensions` dict and Python instance attributes (`task_functional_class`, `service_connector_type`, `action_key`, `instructions`, `form_schema`).

## 3. Verified `execution_summary` JSON Snapshot

Derived purely from active/completed tasks where `task.task_spec.bpmn_id is not None` (filtering Petri-net synthetic join/split nodes):

```json
{
  "completedElementIds": [
    "Start_AvatarImportAlert",
    "Service_AutoInspectMesh",
    "User_CheckGeometryIssues",
    "GW_HasGeometryIssues",
    "Timer_CleanUpSLA"
  ],
  "activeElementIds": ["User_CleanUpAndSimplify", "Service_NotifyCleanUpSLA"],
  "waitingElementIds": [],
  "erroredElementIds": [],
  "loopCounts": { "geometry": 0, "pose": 0 }
}
```

## 4. SpiffWorkflow 3.2.x Architecture Quirks & Solutions

1. **Async ServiceTask Suspension**: Setting `self.manual = True` on `AsyncServiceTask` (subclassing `ServiceTask`) halts engine execution in `TaskState.READY` without executing inline I/O. External worker injection resumes via `task.complete()`.
2. **Timer Event Definition & Fire Time Extraction**:
   - `DurationTimerEventDefinition` parses ISO 8601 duration via Python evaluation (`'PT2S'`).
   - When active, target UTC timestamp is retrieved via `task._get_internal_data('event_value')` (ISO 8601 string) without evaluating external state.
   - Non-interrupting boundary timers spawn concurrent execution branches without cancelling parent tasks.
3. **BPMN Error Boundary Event Routing vs Uncaught**:
   - Dispatched via `event = BpmnEvent(ErrorEventDefinition('Name', code='ERR_CODE'))`.
   - `count = workflow.top_workflow.event_manager.catch(event)`. If `count > 0`, it matched an attached boundary event (cancelling the parent task). If `count == 0`, it is uncaught and leaves the task active for transactional escalation.
4. **Task State Bitmask Handling**: `TaskState` uses enum bitmasks (`READY = 16`, `WAITING = 8`, `COMPLETED = 64`, `CANCELLED = 128`, `ERROR = 512`). Querying requires `workflow.get_tasks(state=TaskState.READY)` (keyword argument required).
