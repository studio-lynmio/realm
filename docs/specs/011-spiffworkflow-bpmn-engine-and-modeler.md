# 011 — SpiffWorkflow BPMN Execution Engine & `bpmn-js` Modeler Integration

- **Status**: Draft (Queued after Spec 010 — Start with Wave 0 Spike before Wave 1 DB/Ontology)
- **Date**: 2026-12-10
- **Dependencies**:
  - `docs/specs/006-ws-humantask-lifecycle-and-review-loop.md` (`0018_ws_humantask_lifecycle.sql`, `0004_task_humantask_rpcs.sql`)
  - `docs/specs/009-outliner-tanstack-table-upgrade.md`
  - `docs/specs/010-bpmn-task-taxonomy-and-service-connectors.md` (`0022_task_ontology_columns_and_bpmn_taxonomy.sql`)
  - `SpiffWorkflow` Python library (`3.2.x`, library-only — **never** deploy SpiffArena)
  - `bpmn-js` (canvas modeler & viewer only — custom React 19 / Ant Design v6 properties panel)
- **Scope**:
  - `apps/workflow-engine/` (thin headless Python service + Outbox/Timer/Async-Job workers)
  - `ontology/omc-profile.yaml` + `db/migrations/0023_bpmn_workflow_engine.sql` + `db/functions/0004_task_humantask_rpcs.sql` + `db/functions/0006_workflow_rpcs.sql` + `db/tests/`
  - `apps/api/src/routes/workflows.ts` (Hono `/ext/workflows/*` auth-checked proxy)
  - `apps/web/src/domain/bpmn/` & `apps/web/src/features/workflows/` (`bpmn-js` modeler, custom `lynmio:` moddle extensions, React properties panel, instance tracker)
  - End-to-end acceptance workflow: `apps/workflow-engine/fixtures/md_avatar_autofit.bpmn` (Marvelous Designer Custom Avatar Import Troubleshooting)
- **Explicitly Out of Scope**:
  - Deploying SpiffArena (Flask backend / SpiffArena frontend)
  - Kubernetes / Argo CD manifests (belong exclusively in `studio-lynmio/k8s-gitops` per `AGENTS.md`)
  - Bundling `bpmn-js-properties-panel`

---

## 1. Architecture Overview & Non-Negotiable Reliability Invariants (P0)

`lynmio-realm` adopts a three-layer split with PostgreSQL (`omc_core` + `api` schemas) as the single source of truth:

1. **Frontend Modeling & Tracking (`apps/web`)**: React 19 + Ant Design v6 + `bpmn-js` (pure canvas) + custom React properties panel querying PostGraphile v5 (`v1_participants`, `v1_contexts`, SKOS `pref_label` vocabularies) and writing `lynmio:` `moddleExtensions`.
2. **Business & HumanTask Layer (`ontology/` → `db/` → `apps/api`)**: LinkML → PostgreSQL → PostGraphile v5 carrying OMC entities, WS-HumanTask 1.1 12-state lifecycle (`0018`), explicit ontology task taxonomy (`task_functional_class`, `task_structural_class`, `service_connector_type` from `010` / `0022`), RLS, and transactional workflow outbox emission.
3. **Headless Execution Layer (`apps/workflow-engine/`)**: Thin Python 3.12 (`uv` + `FastAPI` + `SpiffWorkflow` + `psycopg[binary]`) service connected directly to the same PostgreSQL database (`realm_dev` / `realm_test`), bridging `bpmn:UserTask` ↔ `omc_core.tasks`, dispatching long-running `bpmn:ServiceTask` jobs asynchronously by `service_connector_type`, and waking long-lived BPMN `Timer` events.

### P0 Invariants

1. **Zero State Brain-Split (Transactional Outbox)**:
   - HumanTask completion, failure, or skip NEVER relies on a two-phase frontend call (`GraphQL -> Hono`) or ephemeral `LISTEN/NOTIFY` alone.
   - `api.task_complete`, `api.task_fail`, and `api.task_skip` in `db/functions/0004_task_humantask_rpcs.sql` MUST atomically insert a pending row into `omc_core.workflow_events_outbox` inside the **same PostgreSQL transaction** whenever the task has an `active` row in `omc_core.workflow_task_bindings` (emitting `pg_notify('workflow_events', instance_id::text)` purely as a low-latency wakeup hint).
   - `workflow-engine` consumes Outbox events idempotently (verifying `spiff_task_id` is still `READY`/`WAITING` before advancing).
2. **Deadlock-Free Strict Lock Ordering (`workflow_instances` FIRST)**:
   - No code path may hold a row lock on `workflow_timers`, `workflow_events_outbox`, or `workflow_async_jobs` while acquiring `SELECT ... FROM omc_core.workflow_instances FOR UPDATE`.
   - Every worker executes in two strictly separated phases:
     - **Phase A (Short Lease Tx, NO lock on `workflow_instances`)**: Claim due rows with `FOR UPDATE SKIP LOCKED`, set `leased_until = now() + interval '60 seconds'`, deduplicate `DISTINCT instance_id`, and **`COMMIT` immediately** to release queue/timer row locks.
     - **Phase B (`advance_instance(instance_id)` Tx)**: Acquire `SELECT ... FROM omc_core.workflow_instances WHERE id = $1 FOR UPDATE` **first**, apply leased outbox events or `refresh_waiting_tasks()`, execute `do_engine_steps()`, project `tasks` / `timers` / `async_jobs` / `execution_summary`, mark consumed outbox/timer rows `processed`/`fired`, and **`COMMIT`**.
3. **SpiffWorkflow 3.2.x Execution API & Custom Extension Serialization**:
   - Always use `workflow.refresh_waiting_tasks()` followed by `workflow.do_engine_steps()` (NOT `workflow.run_all()`) so execution advances all automated nodes and halts cleanly at `UserTask` / `ManualTask` / waiting events.
   - Explicitly register custom `TaskSpecConverter` classes via `BpmnWorkflowSerializer.configure(...)` (or verify lossless round-trip via Spiff's native `extensions` dict in Wave 0 Spike) so `lynmio:*` metadata is preserved across serialize/deserialize cycles.
4. **No Heavy I/O or 3D Processing Inside `FOR UPDATE` Transactions**:
   - Any `bpmn:ServiceTask` performing disk/network I/O or heavy compute (`external_worker`, `http`, `mail`, `shell`, `send_event`, `ai_agent`, `rag_vector`, `a2a_agent`) MUST NOT run synchronously inside `advance_instance`.
   - Inside the short `advance_instance` transaction, hitting an async `ServiceTask` enqueues a row into `omc_core.workflow_async_jobs` and suspends the node; an async Job Worker claims the job, executes I/O **outside any DB transaction**, and writes `service_job_completed` / `service_job_failed` back to `omc_core.workflow_events_outbox`.

---

## 2. Data Model (`ontology/omc-profile.yaml` & `0023_bpmn_workflow_engine.sql`)

> **Execution Order Rule**: Finalize `ontology/omc-profile.yaml` and `0023_bpmn_workflow_engine.sql` in **Wave 1** only after the **Wave 0 Spike** confirms SpiffWorkflow 3.2.x's exact serializer format, extension payload, and `execution_summary` schema.

### 2.1 Core Tables (`omc_core`)

1. **`omc_core.workflow_definitions`**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `key text NOT NULL`, `version integer NOT NULL`, `name text NOT NULL`, `description text NULL`
   - `bpmn_xml text NOT NULL`
   - `status text NOT NULL CHECK (status IN ('draft', 'published', 'archived'))`
   - `created_by text NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
   - `UNIQUE (key, version)`

2. **`omc_core.workflow_instances`**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `definition_id uuid NOT NULL REFERENCES omc_core.workflow_definitions(id)`
   - `context_id uuid NULL REFERENCES omc_core.entities(id)`
   - `subject_entity_id uuid NULL REFERENCES omc_core.entities(id)`
   - `status text NOT NULL CHECK (status IN ('running', 'waiting', 'completed', 'failed', 'cancelled'))`
   - `state_json jsonb NOT NULL` (**Engine-private**; NEVER exposed in `api.v1_workflow_instances`)
   - `execution_summary jsonb NOT NULL DEFAULT '{}'::jsonb`:

     ```json
     {
       "completedElementIds": ["Start_AvatarImportAlert", "Service_AutoInspectMesh"],
       "activeElementIds": ["User_CleanUpAndSimplify"],
       "waitingElementIds": ["Timer_CleanUpSLA"],
       "erroredElementIds": [],
       "loopCounts": { "geometry": 1, "pose": 0 }
     }
     ```
   - `error_detail jsonb NULL`
   - `lock_version bigint NOT NULL DEFAULT 1`
   - `started_by text NOT NULL`, `started_at timestamptz NOT NULL DEFAULT now()`, `completed_at timestamptz NULL`
   - **Indexes**: `idx_wf_instances_context (context_id)`, `idx_wf_instances_subject (subject_entity_id)`, `idx_wf_instances_status (status)`.
   - **Variable Hygiene**: Never store raw 3D diagnostic dumps or binaries in Spiff variables (prevents `state_json` TOAST write amplification). Store full reports in R2 (`/ext/media`) or `omc_core.documents` and pass only compact summaries + `report_uri`.

3. **`omc_core.workflow_task_bindings`**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE`
   - `spiff_task_id uuid NOT NULL`, `bpmn_element_id text NOT NULL`
   - `realm_task_id uuid NOT NULL REFERENCES omc_core.tasks(entity_id) ON DELETE CASCADE`
   - `form_schema jsonb NULL`
   - `binding_status text NOT NULL DEFAULT 'active' CHECK (binding_status IN ('active', 'completed', 'failed', 'skipped', 'cancelled'))`
   - `UNIQUE (instance_id, spiff_task_id)`, `UNIQUE (realm_task_id)`

4. **`omc_core.workflow_timers`**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE`
   - `spiff_task_id uuid NOT NULL`, `bpmn_element_id text NOT NULL`
   - `fire_at timestamptz NOT NULL`
   - `status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'fired', 'cancelled'))`
   - `leased_until timestamptz NULL`
   - `UNIQUE (instance_id, spiff_task_id)`
   - Partial index: `idx_wf_timers_due ON omc_core.workflow_timers (fire_at) WHERE status = 'pending'`

5. **`omc_core.workflow_events_outbox`**
   - `id bigserial PRIMARY KEY`
   - `instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE`
   - `event_type text NOT NULL CHECK (event_type IN ('human_task_completed', 'human_task_failed', 'human_task_skipped', 'service_job_completed', 'service_job_failed', 'signal_received'))`
   - `realm_task_id uuid NULL`, `spiff_task_id uuid NULL`
   - `payload jsonb NOT NULL DEFAULT '{}'::jsonb`
   - `status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'dead_letter'))`
   - `attempts integer NOT NULL DEFAULT 0`, `available_at timestamptz NOT NULL DEFAULT now()`, `leased_until timestamptz NULL`, `last_error text NULL`
   - `created_at timestamptz NOT NULL DEFAULT now()`, `processed_at timestamptz NULL`
   - Partial index: `idx_wf_outbox_pending ON omc_core.workflow_events_outbox (available_at, id) WHERE status = 'pending'`

6. **`omc_core.workflow_async_jobs`**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE`
   - `spiff_task_id uuid NOT NULL`, `bpmn_element_id text NOT NULL`
   - `service_connector_type text NOT NULL` (matches Spec 010 `ServiceConnectorType`: `external_worker`, `send_event`, `http`, `mail`, `shell`, `ai_agent`, `rag_vector`, `a2a_agent`, etc.)
   - `action_key text NOT NULL` (e.g. `dcc.inspect_avatar_mesh`, `notify.support_escalation`)
   - `input_payload jsonb NOT NULL DEFAULT '{}'::jsonb`
   - `status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled'))`
   - `attempts integer NOT NULL DEFAULT 0`, `max_attempts integer NOT NULL DEFAULT 3`
   - `leased_until timestamptz NULL`, `last_error text NULL`
   - `created_at timestamptz NOT NULL DEFAULT now()`, `completed_at timestamptz NULL`
   - `UNIQUE (instance_id, spiff_task_id)`
   - Partial index: `idx_wf_async_jobs_pending ON omc_core.workflow_async_jobs (created_at) WHERE status = 'pending'`

### 2.2 Public API Views (`api`) & RLS

- Expose `api.v1_workflow_definitions`, `api.v1_workflow_instances` (**excluding `state_json`**, exposing `execution_summary` and `error_detail`), and `api.v1_workflow_task_bindings` with `security_invoker = true` and role grants matching `0004_rls_and_grants.sql`.
- Keep `workflow_events_outbox`, `workflow_timers`, and `workflow_async_jobs` strictly private to `omc_core`.

---

## 3. WS-HumanTask 1.1 Terminal State Parity & Error Policy (P1)

| Realm WS-HumanTask RPC (`0004_task_humantask_rpcs.sql`)  | Post-State  | Outbox `event_type`                                        | SpiffWorkflow Engine Action                                                                                                                                    |
| :------------------------------------------------------- | :---------- | :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.task_complete(p_task_id, p_output_data)`            | `completed` | `human_task_completed`                                     | Inject `output_data` + `{"_task_outcome": "completed"}` → `spiff_task.complete()` → `do_engine_steps()`                                                        |
| `api.task_skip(p_task_id, p_reason)`                     | `obsolete`  | `human_task_skipped`                                       | Inject `{"_task_outcome": "skipped", "_skip_reason": reason}` → `spiff_task.complete()` → `do_engine_steps()`                                                  |
| `api.task_fail(p_task_id, p_fault_name, p_fault_data)`   | `failed`    | `human_task_failed`                                        | Construct `BpmnEvent(ErrorEventDefinition(name=fault_name, code=fault_code), payload=fault_data)` → `workflow.top_workflow.catch(event)` → `do_engine_steps()` |
| Engine-initiated cancellation (`api.task_protocol_exit`) | `exited`    | _(None — `binding_status` flipped to `'cancelled'` first)_ | Prevents infinite feedback loop when interrupting boundary events cancel a `UserTask`                                                                          |

### Uncaught BPMN Error Policy

After `workflow.top_workflow.catch(event)`:

- If a matching `ErrorBoundaryEvent` catches the error and cancels/replaces the waiting task, continue `do_engine_steps()` along the boundary path.
- If **uncaught**, mark `workflow_instances.status = 'failed'`, record `error_detail` (`fault_name`, `bpmn_element_id`, `reason: "uncaught_bpmn_error"`), cancel pending timers/jobs for that instance, and stop cleanly.

---

## 4. Headless Engine Sandbox & Deterministic Worker Design (`apps/workflow-engine/`)

1. **`RestrictedPython` Script Sandbox**:
   - Configure SpiffWorkflow's `PythonScriptEngine` with `RestrictedPython` and a strict builtin allowlist (`len`, `min`, `max`, `round`, `abs`, `bool`, `int`, `float`, `str`, `list`, `dict`, `any`, `all`).
   - Block `__import__`, `open`, `exec`, `eval`, `compile`, and underscore attribute traversal.
   - Validate all BPMN expressions at definition publish time (`POST /internal/definitions/:id/validate`).
2. **Testable Single-Tick Worker Entrypoints**:
   - Expose `process_outbox_once(conn, limit=20)`, `tick_timers_once(conn, limit=20)`, and `process_async_jobs_once(conn, limit=10)` so pytest runs synchronously without flaky `sleep()` polling.
   - Route async jobs by `(service_connector_type, action_key)` aligned with Spec 010 connectors.
   - Make runtime polling intervals env-configurable (`WORKFLOW_TIMER_POLL_SEC`, default `2.0`, test `0.2`), paired with `LISTEN workflow_events` for low-latency wakeup.

---

## 5. Frontend Modeler & `lynmio:` `moddleExtensions` (`apps/web`)

Follow `apps/web` layering (`ui -> domain -> features -> pages`, verified by `pnpm --filter @realm/web check:layers`):

1. **`apps/web/src/domain/bpmn/lynmioModdle.json`** (`xmlns:lynmio="https://lynmio.com/schema/bpmn/1.0"`):
   - **BPMN Structural Class Mapping (Spec 010)**: `task_structural_class` maps 1-to-1 to the standard BPMN 2.0 XML element tag (`<bpmn:task>`, `<bpmn:userTask>`, `<bpmn:serviceTask>`, `<bpmn:scriptTask>`, etc.) — **no redundant `lynmio:` attribute for BPMN task structural class**.
   - **Short scalar XML attributes** (canonical `snake_case` keys; UI displays decoupled `skos:prefLabel`):
     - `bpmn:UserTask`: `lynmio:taskFunctionalClass` (`omc:TaskFunctionalClass`), `lynmio:assigneeId`, `lynmio:isSkipable`, `lynmio:formSchemaKey`
     - `bpmn:ServiceTask`: `lynmio:taskFunctionalClass` (`omc:TaskFunctionalClass`), `lynmio:serviceConnectorType` (Spec 010 connector), `lynmio:actionKey`, `lynmio:maxAttempts`
   - **Structured / multi-line `<bpmn:extensionElements>` child elements** (avoids `&quot;` escaping in Git diffs):
     - `<lynmio:Instructions>`
     - `<lynmio:PotentialOwners><lynmio:Owner participantId="..."/></lynmio:PotentialOwners>`
     - `<lynmio:FormSchema>`
     - `<lynmio:PayloadTemplate>`
2. **Custom React Properties Panel (`apps/web/src/features/workflows/BpmnPropertiesPanel.tsx`)**:
   - Ant Design v6 panel bound to `bpmn-js` selection/change events, pulling `v1_participants`, `v1_contexts`, and SKOS `pref_label` vocabularies from PostGraphile v5.
3. **Instance Tracker (`apps/web/src/features/workflows/WorkflowInstanceViewer.tsx`)**:
   - Read-only `BpmnViewer` highlighting nodes strictly from `v1_workflow_instances.execution_summary` via `canvas.addMarker()`.

---

## 6. Acceptance Use Case: `md_avatar_autofit.bpmn` (Marvelous Designer Custom Avatar Import)

Encodes the Marvelous Designer Custom Avatar Import Troubleshooting flowchart and **Imported OBJ/FBX Avatar Best Practice** (`1 mesh body`, `closed geometry`, `1,200–2,000 mm`, `A-Pose`, `2 arms / 2 legs / 1 head`, `OBJ/FBX`, `correct normal direction`).

- **Independent Loop Counters**:
  - `geometry_loop_count = 0` (`max_geometry_loops = 2`) for Geometry Cleanup, Visibility Re-import, and Height Scale failure loops back to start.
  - `pose_loop_count = 0` (`max_pose_loops = 2`) for Pose Adjustment loop (never steals retries from geometry cleanup).

| Element ID                     | BPMN Structural Class & Connector (`Spec 010`)                                                  | Outgoing Logic & Guards                                                                                                                                                                                                                      |
| :----------------------------- | :---------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Start_AvatarImportAlert`      | `StartEvent`                                                                                    | Init `geometry_loop_count = 0`, `pose_loop_count = 0`, `max_geometry_loops = 2`, `max_pose_loops = 2` → `Service_AutoInspectMesh`                                                                                                            |
| `Service_AutoInspectMesh`      | `ServiceTask` (`serviceConnectorType="external_worker"`, `actionKey="dcc.inspect_avatar_mesh"`) | Async job via `workflow_async_jobs` (writes compact `inspect_summary` + `inspect_report_uri`) → `User_CheckGeometryIssues`                                                                                                                   |
| `User_CheckGeometryIssues`     | `UserTask` (`taskFunctionalClass="rigging"`)                                                    | Verify holes, multiple avatars, overlapping limbs, extra blend shapes/skeletons; outputs `has_geometry_issues: bool` → `GW_HasGeometryIssues`                                                                                                |
| `GW_HasGeometryIssues`         | `ExclusiveGateway`                                                                              | `True` → `User_CleanUpAndSimplify`; `False` → `User_CheckHumanoid`                                                                                                                                                                           |
| `User_CleanUpAndSimplify`      | `UserTask` + Non-Interrupting `TimerBoundaryEvent` (`Timer_CleanUpSLA`)                         | Remove extra layers/blend shapes/rigs & weld to 1 mesh; outputs `working_now: bool` → `GW_CleanUpWorking`. Boundary Timer (`PT4H` prod / `PT2S` test) → `Service_NotifyCleanUpSLA` (`serviceConnectorType="send_event"`) → `End_SLANotified` |
| `GW_CleanUpWorking`            | `ExclusiveGateway`                                                                              | `working_now == True` → `End_Done`; `False` → `Script_IncrementGeometryLoop`                                                                                                                                                                 |
| `Script_IncrementGeometryLoop` | `ScriptTask`                                                                                    | `geometry_loop_count = geometry_loop_count + 1` → `GW_GeometryLoopLimit`                                                                                                                                                                     |
| `GW_GeometryLoopLimit`         | `ExclusiveGateway`                                                                              | `geometry_loop_count < max_geometry_loops` → `User_CheckGeometryIssues`; `>=` → `Service_EscalateSupport`                                                                                                                                    |
| `User_CheckHumanoid`           | `UserTask`                                                                                      | Verify `2 arms, 2 legs, 1 head`; outputs `is_humanoid: bool` → `GW_IsHumanoid`                                                                                                                                                               |
| `GW_IsHumanoid`                | `ExclusiveGateway`                                                                              | `False` → `User_ManualFallback` → `End_ManualFallback`; `True` → `User_CheckPose`                                                                                                                                                            |
| `User_CheckPose`               | `UserTask`                                                                                      | Verify A-Pose / T-Pose; outputs `is_a_or_t_pose: bool` → `GW_IsATPose`                                                                                                                                                                       |
| `GW_IsATPose`                  | `ExclusiveGateway`                                                                              | `False` → `User_AdjustPose`; `True` → `User_CheckVisibility`                                                                                                                                                                                 |
| `User_AdjustPose`              | `UserTask`                                                                                      | Adjust avatar into A-Pose/T-Pose matching default avatars; outputs `working_now: bool` → `GW_PoseWorking`                                                                                                                                    |
| `GW_PoseWorking`               | `ExclusiveGateway`                                                                              | `working_now == True` → `End_Done`; `False` → `Script_IncrementPoseLoop`                                                                                                                                                                     |
| `Script_IncrementPoseLoop`     | `ScriptTask`                                                                                    | `pose_loop_count = pose_loop_count + 1` → `GW_PoseLoopLimit`                                                                                                                                                                                 |
| `GW_PoseLoopLimit`             | `ExclusiveGateway`                                                                              | `pose_loop_count < max_pose_loops` → `User_AdjustPose`; `>=` → `Service_EscalateSupport`                                                                                                                                                     |
| `User_CheckVisibility`         | `UserTask`                                                                                      | Verify avatar visible on screen; outputs `is_visible_on_screen: bool` → `GW_IsVisible`                                                                                                                                                       |
| `GW_IsVisible`                 | `ExclusiveGateway`                                                                              | `False` → `User_ReimportScaleUnit`; `True` → `User_MeasureHeight`                                                                                                                                                                            |
| `User_ReimportScaleUnit`       | `UserTask`                                                                                      | Re-import with different `%` or unit (`in`, `cm`, `mm`); outputs `working_now: bool` → `GW_ReimportWorking`                                                                                                                                  |
| `GW_ReimportWorking`           | `ExclusiveGateway`                                                                              | `working_now == True` → `End_Done`; `False` → `Script_IncrementGeometryLoop`                                                                                                                                                                 |
| `User_MeasureHeight`           | `UserTask`                                                                                      | Measure height (`1,200–2,000 mm`); outputs `height_comparison: "bigger" \| "smaller" \| "same"` → `GW_HeightCompare`                                                                                                                         |
| `GW_HeightCompare`             | `ExclusiveGateway`                                                                              | `'bigger'` → `User_ScaleDown`; `'smaller'` → `User_ScaleUp`; `'same'` → `Service_EscalateSupport`                                                                                                                                            |
| `User_ScaleDown`               | `UserTask`                                                                                      | Re-import at smaller unit/`%` or Property Editor scale; outputs `working_now: bool` → `GW_ScaleWorking`                                                                                                                                      |
| `User_ScaleUp`                 | `UserTask`                                                                                      | Re-import at larger unit/`%` or Property Editor scale; outputs `working_now: bool` → `GW_ScaleWorking`                                                                                                                                       |
| `GW_ScaleWorking`              | `ExclusiveGateway`                                                                              | `working_now == True` → `End_Done`; `False` → `Script_IncrementGeometryLoop`                                                                                                                                                                 |
| `Service_EscalateSupport`      | `ServiceTask` (`serviceConnectorType="send_event"`, `actionKey="notify.support_escalation"`)    | Async job creating support escalation / DingTalk webhook alert → `End_ContactSupport`                                                                                                                                                        |

---

## 7. Implementation Waves (Spike-First)

### Wave 0 — `apps/workflow-engine` Spike Prototype (Run Before Ontology / SQL)

- Scaffold `apps/workflow-engine/` (`uv`, `SpiffWorkflow>=3.2,<3.3`, `RestrictedPython`, `pytest`) and author `fixtures/md_avatar_autofit.bpmn`.
- Prove via unit tests:
  1. Custom `BpmnParser` + `BpmnWorkflowSerializer` round-trip preserves `<bpmn:extensionElements>` `lynmio:*` metadata (`taskFunctionalClass`, `serviceConnectorType`, `actionKey`, `Instructions`, `FormSchema`, `PotentialOwners`).
  2. `refresh_waiting_tasks()` + `do_engine_steps()` halts cleanly on `UserTask`, `TimerBoundaryEvent`, and async `ServiceTask`.
  3. `RestrictedPython` blocks unsafe builtins while running gateway expressions.
  4. `BpmnEvent(ErrorEventDefinition(...))` + `workflow.top_workflow.catch(event)` handles caught & uncaught errors.
  5. Lock down the exact `execution_summary` JSON shape from live SpiffWorkflow task trees.

### Wave 1 — Ontology SSOT, PostgreSQL Migration, Outbox & pgTAP

- Update `ontology/omc-profile.yaml` (`WorkflowDefinition`, `WorkflowInstance`, aligned with Spec 010 namespaces) and run `pnpm lint:ontology && pnpm generate:ontology`.
- Add `db/migrations/0023_bpmn_workflow_engine.sql`, update `db/functions/0004_task_humantask_rpcs.sql` (transactional outbox emission on `task_complete`, `task_fail`, `task_skip`), add `db/functions/0006_workflow_rpcs.sql`, and add `db/tests/07_workflow_outbox_and_rls.sql`.
- Gate: `pnpm lint:ontology && pnpm db:migrate && pnpm test:db`.

### Wave 2 — Headless Engine Service, Concurrency Locks, Workers & Full Case Matrix

- Implement FastAPI control plane, `advance_instance` (`SELECT ... FOR UPDATE`), `process_outbox_once`, `tick_timers_once`, `process_async_jobs_once`, and add `workflow-engine` to `docker-compose.yml`.
- Pytest integration suite against `realm_test`:
  - Concurrent `asyncio.gather` advancement on same `instance_id` (no lost updates).
  - AB-BA deadlock regression test (simultaneous `task_complete` + `tick_timers_once` on same `instance_id`, zero `40P01` errors).
  - Deterministic `Timer_CleanUpSLA` (`PT2S`) wakeup via `tick_timers_once()`.
  - Full `md_avatar_autofit.bpmn` path matrix (Geometry clean-up, Geometry loop limit, Non-humanoid, Pose loop limit, Visibility re-import, Height `bigger`/`smaller` → `GW_ScaleWorking`, Height `same`, `task_skip`, and uncaught `task_fail`).

### Wave 3 — Hono Proxy, GraphQL Codegen & React `bpmn-js` Modeler (`apps/api` + `apps/web`)

- Add `apps/api/src/routes/workflows.ts` (`/ext/workflows/*`), export GraphQL schema, run `pnpm --filter @realm/web codegen`.
- Implement `lynmioModdle.json`, `BpmnModelerView`, `BpmnPropertiesPanel`, `WorkflowInstanceViewer` (`execution_summary`-driven), and `form_schema` drawer completion.
- Gate: `pnpm --filter @realm/web check:layers && pnpm --filter @realm/web test && pnpm verify`.
