# 006 — WS-HumanTask 1.1 Task Lifecycle & Zero-Camunda Review Loop

- **Status**: Draft (Ready for Wave 1 Implementation)
- **Date**: 2026-12-09
- **Normative Reference**: [OASIS WS-HumanTask 1.1 Committee Specification 01 (2010-08-17)](https://docs.oasis-open.org/bpel4people/ws-humantask-1.1-spec-cs-01.html) — §4.10 (Human Task Behavior and State Transitions), §7.1.1 (Participant Operations), §8 (Coordination Protocol)
- **Scope**: `entity_kind = 'task'` only (`asset`, `context`, `distribution_channel`, `participant`, `document` lifecycles remain unchanged).

---

## 1. Motivation & Core Principles

The current 8-state task model (`inbox`, `planned`, `next`, `in_progress`, `paused`, `in_review`, `completed`, `cancelled`, introduced in `db/migrations/0017_task_status_8state_and_completed_at.sql`) allows unrestricted transitions between any two states via `api.transition_entity_status` and direct `assignee_id` mutation via `api.update_task`.

This specification replaces that model with a **pure OASIS WS-HumanTask 1.1 state machine**:

1. **Read-Only Status**: `omc_core.entities.status` for `task` cannot be patched directly. `api.transition_entity_status` MUST reject `entity_kind = 'task'` (`ERRCODE = '42501'`). All transitions happen exclusively through semantic participant or coordination RPCs.
2. **Coupled Ownership Invariants**: `omc_core.tasks.assignee_id` represents the WS-HumanTask **Actual Owner** and MUST NOT be directly mutated via `api.update_task`; it is mutated only by ownership-changing operations (`claim`, `start`, `release`, `delegate`, `forward`, `nominate`).
3. **Pure Spec States, No `in_review` Hack**: Execution and Review are modeled as separate, immutable WS-HumanTask instances linked via `DERIVED_FROM` (and sharing the same `PART_OF` parent task / `context_id`). Every completed execution or review round remains permanently in `completed`.
4. **Zero-Camunda Review Loop**: Instead of an external BPMN engine, two atomic PL/pgSQL macro RPCs (`api.task_complete_and_request_review` and `api.task_complete_review`) implement the "Execution → Review → Approve / Reject & Rework" loop inside a single PostgreSQL transaction.
5. **Pragmatic Small-Team Defaults**:
   - **Open Potential Owner Pool**: If a task has no explicit `POTENTIAL_OWNER` relationship edges, any active `studio_artist` or higher (not listed in `EXCLUDED_OWNER`) is treated as a Potential Owner and may `claim` or `start`.
   - **Self-Review Allowed by Default**: `api.task_complete_and_request_review` defaults to `p_exclude_maker = false` (does **not** auto-add the maker to `EXCLUDED_OWNER`). The `EXCLUDED_OWNER` guard is still implemented in full per WS-HumanTask 1.1 so 4-eyes enforcement can be enabled per-call or globally later.

---

## 2. §4.10 State Machine & Data Invariants

### 2.1 TaskStatus Enum (12 Values = 10 Spec States with 3 Suspended Substates)

| Category       | Status Value            | WS-HumanTask 1.1 Name            | `assignee_id` (Actual Owner) Invariant | Terminal? |
| :------------- | :---------------------- | :------------------------------- | :------------------------------------- | :-------- |
| Initial / Pool | `created`               | `CREATED`                        | `NULL`                                 | No        |
|                | `ready`                 | `READY`                          | `NULL`                                 | No        |
| Owned / Active | `reserved`              | `RESERVED`                       | `NOT NULL`                             | No        |
|                | `in_progress`           | `IN_PROGRESS`                    | `NOT NULL`                             | No        |
| Suspended      | `suspended_ready`       | `SUSPENDED` (from `READY`)       | `NULL`                                 | No        |
|                | `suspended_reserved`    | `SUSPENDED` (from `RESERVED`)    | `NOT NULL`                             | No        |
|                | `suspended_in_progress` | `SUSPENDED` (from `IN_PROGRESS`) | `NOT NULL`                             | No        |
| Final          | `completed`             | `COMPLETED`                      | Preserved (historical owner)           | **Yes**   |
|                | `failed`                | `FAILED`                         | Preserved                              | **Yes**   |
|                | `error`                 | `ERROR`                          | Preserved / Nullable                   | **Yes**   |
|                | `exited`                | `EXITED`                         | Preserved / Nullable                   | **Yes**   |
|                | `obsolete`              | `OBSOLETE`                       | Preserved / Nullable                   | **Yes**   |

### 2.2 Database Table & Constraint Changes (`0018_ws_humantask_lifecycle.sql`)

1. **`omc_core.entities` (`chk_entities_status_by_kind`)**:
   - Replace task status list with the 12 values above.
   - Data migration mapping for existing rows before `VALIDATE CONSTRAINT`:
     - `inbox`, `planned`, `next` → `reserved` (if `assignee_id IS NOT NULL`) else `ready`
     - `in_progress` → `in_progress` (if `assignee_id IS NOT NULL`) else `ready`
     - `in_review` → `in_progress` (if `assignee_id IS NOT NULL`) else `ready`
     - `paused` → `suspended_in_progress` (if `assignee_id IS NOT NULL`) else `suspended_ready`
     - `completed` → `completed`
     - `cancelled` → `exited`
2. **`omc_core.tasks` new columns**:
   - `is_skipable boolean NOT NULL DEFAULT false`
   - `suspend_until timestamptz NULL`
   - `output_data jsonb NULL`
   - `fault_name text NULL`
   - `fault_data jsonb NULL`
   - `CHECK` constraint enforcing `actual_owner` (`assignee_id`) invariants on non-final states (enforced via trigger or table CHECK across `entities`/`tasks`, plus strict RPC enforcement).
3. **`omc_core.relationships` (`relationship_type` CHECK constraint)**:
   - Add `'POTENTIAL_OWNER'` and `'EXCLUDED_OWNER'` (also added to `ontology/omc-profile.yaml` `RelationshipType` enum).
4. **`api.create_task` initial state**:
   - If `p_assignee_id IS NOT NULL`: initial status = `'reserved'`.
   - Else if `p_defer_until IS NOT NULL AND p_defer_until > now()`: initial status = `'created'`.
   - Else: initial status = `'ready'`.
5. **`api.v1_tasks` view**:
   - Expose `is_skipable`, `suspend_until`, `output_data`, `fault_name`, `fault_data`.

---

## 3. Generic Human Roles Mapping

| WS-HumanTask Role          | `lynmio-realm` Resolution                                                                                                                                               |
| :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Task Initiator**         | `omc_core.entities.created_by = current_caller_sub()`                                                                                                                   |
| **Actual Owner**           | `omc_core.tasks.assignee_id = current_actor_id`                                                                                                                         |
| **Business Administrator** | `pg_has_role(current_caller_role(), 'studio_director', 'MEMBER')` (`studio_director`, `studio_admin`)                                                                   |
| **Excluded Owner**         | Exists `(task_id, actor_id, 'EXCLUDED_OWNER')` in `omc_core.relationships`                                                                                              |
| **Potential Owner**        | Caller is `studio_artist+`, NOT an Excluded Owner, and either: (a) no `POTENTIAL_OWNER` edges exist on the task, OR (b) exists `(task_id, actor_id, 'POTENTIAL_OWNER')` |
| **Pipeline Coordinator**   | `studio_director+` or participant with `participant_type = 'pipeline_tool'`                                                                                             |

---

## 4. §7.1.1 Participant Operations & §8 Coordination RPCs

All RPCs live in `db/functions/0004_task_humantask_rpcs.sql`, lock the task row with `SELECT ... FOR UPDATE`, validate `(pre_state, role)`, update `entities.status` / `tasks.*`, and append a W3C PROV-O `status_transition` activity to `omc_core.prov_activities` with `payload.operation`.

### 4.1 §7.1.1 Participant Operations

| RPC Function                                              | Pre-State(s)                                                     | Post-State                                                       | Authorized Caller                                                                | Side Effects                                                                                               |
| :-------------------------------------------------------- | :--------------------------------------------------------------- | :--------------------------------------------------------------- | :------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| `api.task_activate(p_task_id)`                            | `created`                                                        | `ready`                                                          | Business Admin                                                                   | Activates deferred/created task                                                                            |
| `api.task_nominate(p_task_id, p_assignee_id)`             | `created`                                                        | `reserved`                                                       | Business Admin                                                                   | Rejects Excluded Owner; sets `assignee_id = p_assignee_id`                                                 |
| `api.task_claim(p_task_id)`                               | `ready`                                                          | `reserved`                                                       | Potential Owner                                                                  | Sets `assignee_id = caller_actor_id`                                                                       |
| `api.task_start(p_task_id)`                               | `ready`, `reserved`                                              | `in_progress`                                                    | `ready`: Potential Owner; `reserved`: **Actual Owner only**                      | If `ready`, sets `assignee_id = caller_actor_id`; sets `start_at = COALESCE(start_at, now())`              |
| `api.task_stop(p_task_id)`                                | `in_progress`                                                    | `reserved`                                                       | **Actual Owner only**                                                            | Keeps `assignee_id`                                                                                        |
| `api.task_release(p_task_id)`                             | `reserved`, `in_progress`                                        | `ready`                                                          | Actual Owner / Business Admin                                                    | Sets `assignee_id = NULL`                                                                                  |
| `api.task_suspend(p_task_id, p_until?)`                   | `ready`, `reserved`, `in_progress`                               | `suspended_ready`, `suspended_reserved`, `suspended_in_progress` | `ready`: Potential Owner / Admin; `reserved`/`in_progress`: Actual Owner / Admin | Sets `suspend_until = p_until`; cascades `suspend` to non-final subtasks (§4.3)                            |
| `api.task_resume(p_task_id)`                              | `suspended_ready`, `suspended_reserved`, `suspended_in_progress` | `ready`, `reserved`, `in_progress`                               | Same as corresponding `suspend`                                                  | Clears `suspend_until = NULL`                                                                              |
| `api.task_complete(p_task_id, p_output_data?)`            | `in_progress`                                                    | `completed`                                                      | **Actual Owner only**                                                            | Sets `completed_at = now()`, `output_data = p_output_data`; cascades `exited` to non-final subtasks (§4.3) |
| `api.task_fail(p_task_id, p_fault_name, p_fault_data?)`   | `in_progress`                                                    | `failed`                                                         | **Actual Owner only**                                                            | Sets `completed_at = now()`, `fault_name`, `fault_data`; cascades `exited` to non-final subtasks (§4.3)    |
| `api.task_skip(p_task_id, p_reason?)`                     | `created`, `ready`, `reserved`, `in_progress`                    | `obsolete`                                                       | Initiator / Actual Owner / Business Admin                                        | Requires `is_skipable = true`; sets `completed_at = now()`; cascades `exited` to non-final subtasks (§4.3) |
| `api.task_delegate(p_task_id, p_target_participant_id)`   | `ready`, `reserved`, `in_progress`                               | `reserved`                                                       | Potential Owner (`ready`) / Actual Owner / Business Admin                        | Rejects Excluded Owner; sets `assignee_id = p_target_participant_id`                                       |
| `api.task_forward(p_task_id, p_target_participant_ids[])` | `ready`, `reserved`, `in_progress`                               | `ready`                                                          | Potential Owner (`ready`) / Actual Owner / Business Admin                        | Sets `assignee_id = NULL`; replaces `POTENTIAL_OWNER` edges                                                |

> **Strict Authorization Parity (Frontend & Backend)**: Both `db/functions/0004_task_humantask_rpcs.sql` and `apps/web/src/domain/stateMachine.ts` MUST enforce the exact table above. Business Administrators (`studio_director` / `studio_admin`) MUST NOT bypass Actual Owner exclusivity on `reserved → start`, `stop`, `complete` (including review macro completions), or `fail`; to take over another participant's task, a Business Administrator uses `delegate` (to themselves) or `release` first.

### 4.2 §8 Coordination Protocol (Local DB-Only Phase)

No external Outbox table or n8n orchestration is required in Phase 1. Only local transactional coordination RPCs are implemented:

| RPC Function                                                      | Pre-State(s)        | Post-State | Authorized Caller                     | Side Effects                                                                                                                                  |
| :---------------------------------------------------------------- | :------------------ | :--------- | :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.task_protocol_exit(p_task_id, p_reason?)`                    | Any non-final state | `exited`   | Business Admin / Pipeline Coordinator | Recursively cascades `exited` to all non-final descendant tasks linked via `PART_OF`; sets `completed_at = now()`                             |
| `api.task_protocol_error(p_task_id, p_fault_name, p_fault_data?)` | Any non-final state | `error`    | Business Admin / Pipeline Coordinator | Recursively cascades `exited` to all non-final descendant tasks linked via `PART_OF`; sets `completed_at = now()`, `fault_name`, `fault_data` |

### 4.3 §4.10.4 Subtask Event Propagation (Strict Downward Propagation)

Per [OASIS WS-HumanTask 1.1 §4.10.4](https://docs.oasis-open.org/bpel4people/ws-humantask-1.1-spec-cs-01.html), a finalized parent task MUST NEVER leave active/non-final `PART_OF` subtasks orphaned. State transitions on a parent task propagate downward recursively to all `PART_OF` descendant tasks within the same PostgreSQL transaction (and identically in `mockClient.ts`):

| Parent Task Operation / Event                                | Downward Effect on `PART_OF` Descendant Subtasks                                                                                                                                                                                                                     |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `complete`, `complete_and_request_review`, `complete_review` | Recursively transition all non-final descendants to **`exited`** (`completed_at = now()`, PROV-O `status_transition` with `payload.propagatedFrom = parentId`). Already-final descendants (`completed`, `failed`, `error`, `exited`, `obsolete`) are left untouched. |
| `fail`, `skip`, `protocol_exit`, `protocol_error`            | Recursively transition all non-final descendants to **`exited`** (`completed_at = now()`). Already-final descendants are left untouched.                                                                                                                             |
| `suspend`, `suspend_until`                                   | Recursively suspend non-final, non-suspended descendants (`ready → suspended_ready`, `reserved → suspended_reserved`, `in_progress → suspended_in_progress`, propagating `suspend_until` if set). Already-suspended or final descendants are ignored.                |

#### Frontend Confirmation UX for Cascading Completion

- Before executing `complete` (or `complete_and_request_review` / `complete_review`) on a task that has `N > 0` non-final `PART_OF` descendant subtasks, the UI MUST display a confirmation dialog stating:
  - How many unfinished subtasks (`N`) exist under this task, and that completing the parent will mark all `N` unfinished subtasks as **`Exited`** per WS-HumanTask 1.1 §4.10.4.
- On confirmation, the backend RPC atomically transitions the parent to `completed` and cascades all non-final descendants to `exited`, preventing orphaned subtasks from ever floating out of their parent group.

---

## 5. Zero-Camunda Review Loop Macro RPCs

Two atomic macro RPCs compose pure WS-HumanTask instances without mutating completed tasks:

### 5.1 `api.task_complete_and_request_review`

```sql
api.task_complete_and_request_review(
  p_task_id uuid,
  p_output_data jsonb DEFAULT NULL,
  p_reviewer_id uuid DEFAULT NULL,
  p_exclude_maker boolean DEFAULT false
) RETURNS api.v1_tasks -- returns the newly created Review task
```

1. Calls internal `task_complete` logic on `p_task_id` (`in_progress → completed`, stores `p_output_data`).
2. Computes `v_round` from `COALESCE((custom_attrs->>'review_round')::int, 1)`.
3. Creates a new task (`task_type = 'review'`, `code = <base_code>-REV-<round>` or unique suffix, `name = <base_name> [Review #<round>]`), inheriting `context_id`, `priority`, and the same `PART_OF` parent task (if any).
4. Stores `review_round`, `maker_id` (original `assignee_id`), and `source_task_id` in `custom_attrs` (or structured metadata) and links `(new_review_task) --[DERIVED_FROM]--> (p_task_id)`.
5. If `p_exclude_maker = true` and `maker_id IS NOT NULL`, inserts `(new_review_task) --[EXCLUDED_OWNER]--> (maker_id)`.
6. If `p_reviewer_id IS NOT NULL`, sets initial status `'reserved'` with `assignee_id = p_reviewer_id`; otherwise sets initial status `'ready'`.

### 5.2 `api.task_complete_review`

```sql
api.task_complete_review(
  p_review_task_id uuid,
  p_decision text, -- 'approved' | 'rejected'
  p_comment text DEFAULT ''
) RETURNS api.v1_tasks -- returns completed review task if approved, or newly created rework task if rejected
```

1. Validates `task_type = 'review'` and `p_decision IN ('approved', 'rejected')`.
2. Completes `p_review_task_id` (`in_progress → completed`) with `output_data = jsonb_build_object('review_result', p_decision, 'review_comment', p_comment)`.
3. **XOR Gateway**:
   - If `p_decision = 'approved'`: returns the completed review task.
   - If `p_decision = 'rejected'`: resolves the upstream execution task via `DERIVED_FROM` to read original `task_type`, `maker_id`, and `next_round = v_round + 1`; creates a new execution task (`name = <base_name> [Rework #<next_round>]`, `description = p_comment`, inheriting `context_id`, `task_type`, `PART_OF`, linked via `DERIVED_FROM → p_review_task_id`), and auto-assigns `assignee_id = maker_id` with initial status `'reserved'` (or `'ready'` if `maker_id IS NULL`). Returns the new rework task.

---

## 6. Frontend Interaction Specification (`apps/web`)

1. **Read-Only Status Column + Action Popover**:
   - Retain a single `Status` column in `ContextOutlinerTable` and task inspector.
   - Clicking the Status badge no longer opens a status `<Select>`. Instead, it opens a **Color-Coded Action Popover** with icons showing only legal operations computed by `getAvailableTaskOperations(task, actor)` in `apps/web/src/domain/stateMachine.ts`.
   - Terminal states (`completed`, `failed`, `error`, `exited`, `obsolete`) render as static badges with no action popover.
2. **Action Grouping & Secondary Modals**:
   - Primary / frequent actions at top (`Claim`, `Start`, `Complete`, `Complete & Send to Review`, `Approve`, `Reject & Rework`, `Resume`).
   - Secondary actions separated below (`Stop`, `Release`, `Suspend`, `Delegate`, `Skip`, `Fail`).
   - Coordinator actions (`Exit`) visually separated in danger tone for `studio_director` / `studio_admin`.
   - Parameterized actions (`Delegate`, `Suspend Until`, `Fail`, `Reject & Rework`, `Exit`) open a lightweight confirmation modal to capture required fields.

---

## 7. Implementation Waves

- **Wave 1 (Backend & Ontology SSOT)**:
  - `ontology/omc-profile.yaml` + `pnpm generate:ontology`
  - `db/migrations/0018_ws_humantask_lifecycle.sql`
  - `db/functions/0001_api_rpcs.sql` (lock down `transition_entity_status`, `update_task`, update `create_task`)
  - `db/functions/0004_task_humantask_rpcs.sql` (§7.1.1 + §8 + Review Loop Macro RPCs)
  - `db/tests/02_state_machine_and_jsonschema.sql` & `db/tests/05_ws_humantask.sql` (pgTAP)
- **Wave 2 (API Schema Export & Frontend Action Popover)**:
  - PostGraphile schema export + `apps/web` `graphql-codegen`
  - `apps/web/src/domain/stateMachine.ts`, `types.ts`, `ui/status-glyph/registry.ts`, `ui/theme.ts`
  - `TaskStatusActionPopover` component + `ContextOutlinerTable` & Inspector integration + Vitest tests
