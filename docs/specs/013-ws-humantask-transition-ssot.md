# 013 — WS-HumanTask 1.1 Transition SSOT & De-Gluing Architecture

- **Status:** Draft (Ready for Implementation)
- **Date:** 2026-12-10
- **Normative References:**
  - OASIS WS-HumanTask 1.1 CS-01: https://docs.oasis-open.org/bpel4people/ws-humantask-1.1-spec-cs-01.html
  - OASIS WS-HumanTask 1.1 CD-07 (§4.10.4 Subtask Event Propagation): https://docs.oasis-open.org/bpel4people/ws-humantask-1.1-spec-cd-07.html
- **Upstream Specs:** `006` (WS-HumanTask Lifecycle), `010` (Task Review Loop), `011` (BPMN Workflow Engine), `012` (Standards-Aligned Terminology & Triage Filter)
- **Scope:**
  - PostgreSQL SSOT schema, guard trigger, and unified RPC engine (`db/migrations/0024_ws_humantask_transition_ssot.sql`, `db/functions/0004_task_humantask_rpcs.sql`)
  - SpiffWorkflow BPMN engine convergence (`apps/workflow-engine/src/workflow_engine/engine.py`)
  - Frontend thin-client refactor (`apps/web/src/domain/stateMachine.ts`, `apps/web/src/domain/clients/graphqlClient.ts`, `apps/web/src/domain/clients/mockClient.ts`, `apps/web/src/features/entity-detail/EntityPropertyGrid.tsx`, `apps/web/src/features/entity-detail/useEntityDetailActions.ts`, `apps/web/src/ui/outliner/StatusTriggerPopover.tsx`)

---

## 1. Problem Statement & 5-Way Glue Diagnosis

Although `0018_ws_humantask_lifecycle.sql` and `0004_task_humantask_rpcs.sql` moved task transitions into PostgreSQL functions, **there is no declarative Single Source of Truth (SSOT)** for allowed transitions, role predicates, side effects, or UI visibility. Instead, transition rules are currently duplicated and diverging across five independent layers:

1. **17 Fat PostgreSQL RPCs (`db/functions/0004_task_humantask_rpcs.sql`)**:
   - `api.task_activate` through `api.task_complete_review` (17 separate RPCs across ~2,400 lines) each hand-roll `FOR UPDATE` locking, `status` validation, role checks, `prov_activities` insertion, webhook enqueueing, and workflow event emission.
   - There is no transition-rules table and no server-side `available_operations` query RPC, forcing the frontend to guess which actions are legal.
2. **Frontend Duplicated State Machine (`apps/web/src/domain/stateMachine.ts`, L602–1160)**:
   - ~550 lines re-implement WS-HumanTask transition rules, role resolution (`isPotentialOwner`, `isActualOwner`, `isAdmin`), and target states inside `getAvailableTaskOperations`.
   - Any rule change in Postgres silently drifts from the UI until manually mirrored in TypeScript.
3. **17-Case GraphQL Router & Divergent Mock (`apps/web/src/domain/clients/graphqlClient.ts`, L518–764; `mockClient.ts`, L841–1150)**:
   - `graphqlClient.ts` maintains a 240-line 17-case `switch` mapping `executeTaskOperation` to 17 separate GraphQL mutations.
   - `mockClient.ts` re-implements the state machine a **third** time while omitting most pre-state and role checks.
4. **Hardcoded UI Action Wiring & Scope Leakage (`apps/web/src/features/entity-detail/useEntityDetailActions.ts`, L125–175; `StatusTriggerPopover.tsx`, L394–600; `EntityPropertyGrid.tsx`, L103)**:
   - `useEntityDetailActions.ts` duplicates another `switch (desc.operation)` to assemble payloads.
   - `StatusTriggerPopover.tsx` hardcodes `FORWARD_OPS` and row layout groupings instead of reading operation metadata.
   - `EntityPropertyGrid.tsx:103` passes `allowedScopes={["status", "protocol"]}`, leaking the system-only `Protocol Error` fault transition into the human status popover.
5. **BPMN Engine Raw SQL Bypass (`apps/workflow-engine/src/workflow_engine/engine.py`, L435–447, L660–672)**:
   - SpiffWorkflow executes raw `UPDATE omc_core.entities SET status = 'exited' WHERE id = ANY(%s) AND status NOT IN ('completed', 'failed', 'exited')`, completely bypassing PostgreSQL RPCs, subtask cascades, and PROV-O logging.

---

## 2. Adversarial Compliance Matrix (OASIS WS-HumanTask 1.1 vs. Current Implementation)

Auditing the current codebase against OASIS WS-HumanTask 1.1 (CS-01 / CD-07) exposes **10 concrete normative and engineering defects**:

| #   | Defect                                          | OASIS WS-HumanTask 1.1 Requirement                                                                                                                                               | Current Codebase Behavior                                                                                                                                                                                           | Severity |
| --- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | **`Error` exposed as human UI button**          | §8 defines `Error` as a non-recoverable **system/protocol fault** triggered by the task processor or coordination protocol, never a human UI action.                             | `stateMachine.ts:1138` exposes `protocol_error` to `studio_director+`; `EntityPropertyGrid.tsx:103` passes `allowedScopes={["status", "protocol"]}`, rendering a red **Protocol Error** button in the user popover. | High     |
| 2   | **`Resume` missing subtask cascade**            | CD-07 §4.10.4 requires parent `suspend` **and** `resume` to propagate to eligible subtasks so subtasks return to their prior pre-suspension states.                              | `api.task_suspend` calls `omc_core.ht_cascade_suspend_subtasks`, but `api.task_resume` (`0004:1019–1117`) has no `ht_cascade_resume_subtasks`, leaving subtasks permanently stuck in `suspended_*`.                 | Critical |
| 3   | **`Nominate` single-user only**                 | §7.1.1: `nominate` accepts 1..N organizational entities. 1 user → `Reserved` (actual owner); >1 users → `Ready` with `POTENTIAL_OWNER` pool.                                     | `api.task_nominate(p_task_id, p_assignee_id)` (`0004:435`) accepts only a single `uuid` and unconditionally transitions to `reserved`.                                                                              | High     |
| 4   | **`Delegate` omits `POTENTIAL_OWNER` pool**     | §4.10.3 / §7.1.1: delegating to a user must ensure the delegatee is in the task's `POTENTIAL_OWNER` set when an explicit pool is active, in addition to becoming `ACTUAL_OWNER`. | `api.task_delegate` (`0004:1470–1590`) overwrites `assignee_id` without inserting a `POTENTIAL_OWNER` edge for the delegatee.                                                                                       | Medium   |
| 5   | **`Forward` wipes all `POTENTIAL_OWNER` edges** | §4.10.3: forwarding replaces **only** the forwarding caller in the `POTENTIAL_OWNER` set with the target recipient(s), preserving other existing potential owners.               | `api.task_forward` (`0004:1705`) deletes **all** `POTENTIAL_OWNER` rows for the task before inserting the target, silently stripping unrelated team members.                                                        | High     |
| 6   | **BPMN engine bypass & terminal overwrite**     | Terminal states (`Completed`, `Failed`, `Error`, `Exited`, `Obsolete`) are immutable (§4.7).                                                                                     | `engine.py:437, 662` filters only `NOT IN ('completed', 'failed', 'exited')`, omitting `'error'` and `'obsolete'`, overwriting terminal states while skipping subtask cascades and `prov_activities`.               | Critical |
| 7   | **Review macro RPCs stall BPMN workflows**      | Any terminal or handoff transition on a workflow-bound task must notify the coordinating process engine.                                                                         | `api.task_complete_and_request_review` (`0004:1995`) and `api.task_complete_review` (`0004:2238`) never call `omc_core.emit_workflow_task_event`, leaving bound SpiffWorkflow instances stuck in `waiting`.         | Critical |
| 8   | **No DB-level transition guard**                | State machine invariants must be enforced at the storage boundary regardless of caller.                                                                                          | `0018_ws_humantask_lifecycle.sql` only defines a static `CHECK (status IN (...))`; no `BEFORE UPDATE OF status` trigger blocks illegal direct SQL `UPDATE`s on `omc_core.entities`.                                 | High     |
| 9   | **`MockClient` behavioral drift**               | Test/mock environments must enforce the same transition and role preconditions as production.                                                                                    | `mockClient.ts:841–1020` skips state and role checks for `activate`, `claim`, `release`, `skip`, `delegate`, and `forward`.                                                                                         | Medium   |
| 10  | **Fake webhook cascade counts**                 | Event payloads should report accurate cascade impact for downstream automations.                                                                                                 | `0004_task_humantask_rpcs.sql` hardcodes `'cascadedSubtaskCount', 0` in all `enqueue_webhook_event` calls because `ht_cascade_*` helpers return `void`.                                                             | Low      |

---

## 3. SSOT Data Model & Guard Trigger (`db/migrations/0024_ws_humantask_transition_ssot.sql`)

> **Migration Policy:** Never modify `0018_ws_humantask_lifecycle.sql` in place. All schema additions live in a new forward migration `db/migrations/0024_ws_humantask_transition_ssot.sql`.

### 3.1 Declarative Rule Table: `omc_core.task_transition_rules`

```sql
CREATE TABLE omc_core.task_transition_rules (
  from_status           text        NOT NULL,
  operation             text        NOT NULL,
  to_status             text,                   -- NULL when dynamically resolved (e.g., nominate: 1->reserved, N->ready; complete_review)
  target_resolver       text        NOT NULL DEFAULT 'static'
                        CHECK (target_resolver IN ('static', 'nominate_pool', 'review_decision', 'same_status')),
  allowed_roles         text[]      NOT NULL,   -- Subset of: 'actual_owner', 'potential_owner', 'business_admin', 'task_initiator', 'system'
  scope                 text        NOT NULL
                        CHECK (scope IN ('status', 'assignment', 'review', 'protocol')),
  is_human_ui_visible   boolean     NOT NULL DEFAULT true,
  is_forward_action     boolean     NOT NULL DEFAULT false,
  requires_skippable    boolean     NOT NULL DEFAULT false,
  requires_payload      boolean     NOT NULL DEFAULT false,
  payload_schema_hint   text,                   -- e.g., 'assignee_ids', 'assignee_id', 'suspend_until', 'fault', 'output', 'review_request', 'review_decision'
  cascades_subtasks     text        NOT NULL DEFAULT 'none'
                        CHECK (cascades_subtasks IN ('none', 'suspend', 'resume', 'exit', 'obsolete')),
  emits_workflow_event  boolean     NOT NULL DEFAULT false,
  ui_sort_order         smallint    NOT NULL DEFAULT 100,
  spec_ref              text        NOT NULL,   -- Normative OASIS WS-HumanTask 1.1 section or Lynmio domain spec
  PRIMARY KEY (from_status, operation)
);

CREATE INDEX idx_task_transition_rules_from_ui
  ON omc_core.task_transition_rules (from_status, is_human_ui_visible, ui_sort_order);
```

Expose a read-only PostGraphile view so clients, codegen, and test suites can inspect the exact rule matrix:

```sql
CREATE OR REPLACE VIEW api.v1_task_transition_rules AS
SELECT
  from_status,
  operation,
  to_status,
  target_resolver,
  allowed_roles,
  scope,
  is_human_ui_visible,
  is_forward_action,
  requires_skippable,
  requires_payload,
  payload_schema_hint,
  cascades_subtasks,
  emits_workflow_event,
  ui_sort_order,
  spec_ref
FROM omc_core.task_transition_rules
ORDER BY from_status, ui_sort_order, operation;

GRANT SELECT ON api.v1_task_transition_rules TO realm_app_user;
```

### 3.2 Normative Seed Matrix (All 12 States)

Terminal states (`completed`, `failed`, `error`, `exited`, `obsolete`) have **zero** outgoing rows. Non-terminal states seed the exact OASIS WS-HumanTask 1.1 transitions plus Lynmio's review macros:

| `from_status`           | `operation`                   | `to_status`             | `target_resolver` | `allowed_roles`                                   | `scope`      | `is_human_ui_visible` | `is_forward_action` | `cascades_subtasks` | `emits_workflow_event` | `spec_ref`                               |
| ----------------------- | ----------------------------- | ----------------------- | ----------------- | ------------------------------------------------- | ------------ | --------------------- | ------------------- | ------------------- | ---------------------- | ---------------------------------------- |
| `created`               | `activate`                    | `ready`                 | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `true`              | `none`              | `false`                | WS-HT §4.7.1                             |
| `created`               | `nominate`                    | `NULL`                  | `nominate_pool`   | `{business_admin}`                                | `assignment` | `true`                | `true`              | `none`              | `false`                | WS-HT §7.1.1                             |
| `created`               | `skip`                        | `obsolete`              | `static`          | `{business_admin,task_initiator}`                 | `status`     | `true`                | `false`             | `obsolete`          | `true`                 | WS-HT §4.7.1 (`requires_skippable=true`) |
| `created`               | `exit`                        | `exited`                | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `created`               | `protocol_error`              | `error`                 | `static`          | `{system}`                                        | `protocol`   | `false`               | `false`             | `exit`              | `true`                 | WS-HT §8                                 |
| `ready`                 | `claim`                       | `reserved`              | `static`          | `{potential_owner}`                               | `status`     | `true`                | `true`              | `none`              | `false`                | WS-HT §4.7.1                             |
| `ready`                 | `start`                       | `in_progress`           | `static`          | `{potential_owner}`                               | `status`     | `true`                | `true`              | `none`              | `false`                | WS-HT §4.7.1                             |
| `ready`                 | `delegate`                    | `reserved`              | `static`          | `{potential_owner,business_admin}`                | `assignment` | `true`                | `false`             | `none`              | `false`                | WS-HT §4.10.3                            |
| `ready`                 | `forward`                     | `ready`                 | `same_status`     | `{potential_owner,business_admin}`                | `assignment` | `true`                | `false`             | `none`              | `false`                | WS-HT §4.10.3                            |
| `ready`                 | `suspend`                     | `suspended_ready`       | `static`          | `{potential_owner,business_admin}`                | `status`     | `true`                | `false`             | `suspend`           | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `ready`                 | `suspend_until`               | `suspended_ready`       | `static`          | `{potential_owner,business_admin}`                | `status`     | `true`                | `false`             | `suspend`           | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `ready`                 | `skip`                        | `obsolete`              | `static`          | `{potential_owner,business_admin,task_initiator}` | `status`     | `true`                | `false`             | `obsolete`          | `true`                 | WS-HT §4.7.1 (`requires_skippable=true`) |
| `ready`                 | `exit`                        | `exited`                | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `ready`                 | `protocol_error`              | `error`                 | `static`          | `{system}`                                        | `protocol`   | `false`               | `false`             | `exit`              | `true`                 | WS-HT §8                                 |
| `reserved`              | `start`                       | `in_progress`           | `static`          | `{actual_owner}`                                  | `status`     | `true`                | `true`              | `none`              | `false`                | WS-HT §4.7.1                             |
| `reserved`              | `release`                     | `ready`                 | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `false`             | `none`              | `false`                | WS-HT §4.7.1                             |
| `reserved`              | `delegate`                    | `reserved`              | `same_status`     | `{actual_owner,business_admin}`                   | `assignment` | `true`                | `false`             | `none`              | `false`                | WS-HT §4.10.3                            |
| `reserved`              | `forward`                     | `ready`                 | `static`          | `{actual_owner,business_admin}`                   | `assignment` | `true`                | `false`             | `none`              | `false`                | WS-HT §4.10.3                            |
| `reserved`              | `suspend`                     | `suspended_reserved`    | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `false`             | `suspend`           | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `reserved`              | `suspend_until`               | `suspended_reserved`    | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `false`             | `suspend`           | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `reserved`              | `skip`                        | `obsolete`              | `static`          | `{actual_owner,business_admin,task_initiator}`    | `status`     | `true`                | `false`             | `obsolete`          | `true`                 | WS-HT §4.7.1 (`requires_skippable=true`) |
| `reserved`              | `exit`                        | `exited`                | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `reserved`              | `protocol_error`              | `error`                 | `static`          | `{system}`                                        | `protocol`   | `false`               | `false`             | `exit`              | `true`                 | WS-HT §8                                 |
| `in_progress`           | `complete`                    | `completed`             | `static`          | `{actual_owner}`                                  | `status`     | `true`                | `true`              | `none`              | `true`                 | WS-HT §4.7.1                             |
| `in_progress`           | `complete_and_request_review` | `completed`             | `static`          | `{actual_owner}`                                  | `review`     | `true`                | `true`              | `none`              | `true`                 | Spec 010                                 |
| `in_progress`           | `complete_review`             | `completed`             | `review_decision` | `{actual_owner}`                                  | `review`     | `true`                | `true`              | `none`              | `true`                 | Spec 010                                 |
| `in_progress`           | `stop`                        | `reserved`              | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `false`             | `none`              | `false`                | WS-HT §4.7.1                             |
| `in_progress`           | `release`                     | `ready`                 | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `false`             | `none`              | `false`                | WS-HT §4.7.1                             |
| `in_progress`           | `delegate`                    | `reserved`              | `static`          | `{actual_owner,business_admin}`                   | `assignment` | `true`                | `false`             | `none`              | `false`                | WS-HT §4.10.3                            |
| `in_progress`           | `forward`                     | `ready`                 | `static`          | `{actual_owner,business_admin}`                   | `assignment` | `true`                | `false`             | `none`              | `false`                | WS-HT §4.10.3                            |
| `in_progress`           | `suspend`                     | `suspended_in_progress` | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `false`             | `suspend`           | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `in_progress`           | `suspend_until`               | `suspended_in_progress` | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `false`             | `suspend`           | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `in_progress`           | `fail`                        | `failed`                | `static`          | `{actual_owner}`                                  | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `in_progress`           | `skip`                        | `obsolete`              | `static`          | `{actual_owner,business_admin,task_initiator}`    | `status`     | `true`                | `false`             | `obsolete`          | `true`                 | WS-HT §4.7.1 (`requires_skippable=true`) |
| `in_progress`           | `exit`                        | `exited`                | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `in_progress`           | `protocol_error`              | `error`                 | `static`          | `{system}`                                        | `protocol`   | `false`               | `false`             | `exit`              | `true`                 | WS-HT §8                                 |
| `suspended_ready`       | `resume`                      | `ready`                 | `static`          | `{potential_owner,business_admin}`                | `status`     | `true`                | `true`              | `resume`            | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `suspended_ready`       | `exit`                        | `exited`                | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `suspended_ready`       | `protocol_error`              | `error`                 | `static`          | `{system}`                                        | `protocol`   | `false`               | `false`             | `exit`              | `true`                 | WS-HT §8                                 |
| `suspended_reserved`    | `resume`                      | `reserved`              | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `true`              | `resume`            | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `suspended_reserved`    | `exit`                        | `exited`                | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `suspended_reserved`    | `protocol_error`              | `error`                 | `static`          | `{system}`                                        | `protocol`   | `false`               | `false`             | `exit`              | `true`                 | WS-HT §8                                 |
| `suspended_in_progress` | `resume`                      | `in_progress`           | `static`          | `{actual_owner,business_admin}`                   | `status`     | `true`                | `true`              | `resume`            | `false`                | WS-HT §4.7.1 / §4.10.4                   |
| `suspended_in_progress` | `exit`                        | `exited`                | `static`          | `{business_admin,system}`                         | `status`     | `true`                | `false`             | `exit`              | `true`                 | WS-HT §4.7.1                             |
| `suspended_in_progress` | `protocol_error`              | `error`                 | `static`          | `{system}`                                        | `protocol`   | `false`               | `false`             | `exit`              | `true`                 | WS-HT §8                                 |

### 3.3 Storage-Layer Guard Trigger

Block any raw SQL `UPDATE omc_core.entities SET status = ...` on `entity_type = 'Task'` that bypasses the unified SSOT engine:

```sql
CREATE OR REPLACE FUNCTION omc_core.trg_guard_task_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.entity_type = 'Task' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF current_setting('realm.ht_transition_guard', true) IS DISTINCT FROM 'ok' THEN
      RAISE EXCEPTION
        'Direct UPDATE of Task.status (% -> %) is forbidden. Use api.task_execute_operation() or omc_core.ht_system_exit_task().',
        OLD.status, NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_task_status_transition ON omc_core.entities;
CREATE TRIGGER trg_guard_task_status_transition
  BEFORE UPDATE OF status ON omc_core.entities
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_guard_task_status_transition();
```

Only `api.task_execute_operation` and `omc_core.ht_system_exit_task` (plus internal cascade helpers called inside them) execute `PERFORM set_config('realm.ht_transition_guard', 'ok', true);` scoped strictly to the active transaction.

---

## 4. Unified Database Transition Engine (`db/functions/0004_task_humantask_rpcs.sql`)

### 4.1 Role Resolver: `omc_core.ht_resolve_caller_roles`

Centralize WS-HumanTask role resolution in one pure helper so read (`available_operations`) and write (`execute_operation`) never disagree:

- Returns `text[]` containing any matching roles from `{'actual_owner', 'potential_owner', 'business_admin', 'task_initiator', 'system'}`:
  - `'actual_owner'`: `assignee_id = p_actor_id`
  - `'potential_owner'`: explicit `POTENTIAL_OWNER` edge exists for `p_actor_id`, **or** no explicit `POTENTIAL_OWNER` edges exist on the task and `p_actor_id` is an active project member (open pool semantics).
  - `'business_admin'`: explicit `BUSINESS_ADMIN` edge exists for `p_actor_id`, or caller has studio/project admin role (`studio_director`, `producer`, `supervisor`).
  - `'task_initiator'`: `created_by = p_actor_id` or `TASK_INITIATOR` edge.
  - `'system'`: only when invoked via internal system context (`current_setting('realm.ht_actor_mode', true) = 'system'`).

### 4.2 Cascade Helpers Returning `int` (Fixing Defects #2 and #10)

Refactor all subtask cascade helpers to return the actual affected row count (`integer`) instead of `void`, and add the missing `resume` cascade:

- `omc_core.ht_cascade_suspend_subtasks(p_parent_id uuid, p_actor_id uuid, p_suspend_until timestamptz) RETURNS integer`
- `omc_core.ht_cascade_resume_subtasks(p_parent_id uuid, p_actor_id uuid) RETURNS integer` — recursively resumes subtasks in `suspended_ready → ready`, `suspended_reserved → reserved`, `suspended_in_progress → in_progress`, clears `suspended_until`, and records `prov_activities` per resumed subtask.
- `omc_core.ht_cascade_exit_subtasks(p_parent_id uuid, p_actor_id uuid, p_reason text) RETURNS integer` — exits all non-terminal subtasks (excluding `completed`, `failed`, `error`, `exited`, `obsolete`).
- `omc_core.ht_cascade_obsolete_subtasks(p_parent_id uuid, p_actor_id uuid, p_reason text) RETURNS integer`

Pass the returned `v_cascaded_count` directly into `enqueue_webhook_event(..., jsonb_build_object(..., 'cascadedSubtaskCount', v_cascaded_count))`, eliminating hardcoded `0`.

### 4.3 Unified Read RPC: `api.task_available_operations`

```sql
CREATE OR REPLACE FUNCTION api.task_available_operations(
  p_task_id uuid,
  p_include_protocol boolean DEFAULT false
)
RETURNS TABLE (
  operation           text,
  to_status           text,
  target_resolver     text,
  scope               text,
  is_forward_action   boolean,
  requires_payload    boolean,
  payload_schema_hint text,
  ui_sort_order       smallint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
AS $$ ... $$;
```

Evaluation logic:

1. Fetch the task (`status`, `is_skippable`, `task_role` / review metadata, `assignee_id`).
2. Call `omc_core.ht_resolve_caller_roles(p_task_id, auth.current_user_id())`.
3. Join `omc_core.task_transition_rules r` where:
   - `r.from_status = v_task.status`
   - `r.allowed_roles && v_caller_roles`
   - `(p_include_protocol OR r.is_human_ui_visible = true)`
   - `(NOT r.requires_skippable OR v_task.is_skippable = true)`
   - Domain review guards: `complete_and_request_review` only when the task is not itself a review task; `complete_review` only when the task is an active review task.
4. Order by `r.ui_sort_order, r.operation`.

### 4.4 Unified Write RPC: `api.task_execute_operation`

```sql
CREATE OR REPLACE FUNCTION api.task_execute_operation(
  p_task_id   uuid,
  p_operation text,
  p_payload   jsonb DEFAULT '{}'::jsonb
)
RETURNS omc_core.entities
LANGUAGE plpgsql SECURITY DEFINER
AS $$ ... $$;
```

Execution pipeline (single transaction):

1. Lock task row (`SELECT ... FROM omc_core.entities WHERE id = p_task_id AND entity_type = 'Task' FOR UPDATE`).
2. Look up `(v_task.status, p_operation)` in `omc_core.task_transition_rules`; raise `P0001` (`INVALID_TRANSITION`) if missing.
3. Verify `v_rule.allowed_roles && omc_core.ht_resolve_caller_roles(...)`; raise `42501` (`FORBIDDEN_ROLE`) if unauthorized.
4. Verify `requires_skippable` and review-task preconditions.
5. Set `PERFORM set_config('realm.ht_transition_guard', 'ok', true);`.
6. Execute operation-specific state & assignment mutations, fixing all normative defects:
   - **`nominate` (Defect #3)**: accepts `p_payload->'assigneeIds'` (array of UUIDs, also accepting legacy scalar `assigneeId` normalized to 1-element array). If `cardinality = 1`: set `assignee_id = ids[1]`, `status = 'reserved'`, ensure `POTENTIAL_OWNER` edge. If `cardinality > 1`: set `assignee_id = NULL`, `status = 'ready'`, insert `POTENTIAL_OWNER` edges for all `ids`.
   - **`delegate` (Defect #4)**: requires `assigneeId`. Sets `assignee_id = target`, `status = 'reserved'`. If the task has any explicit `POTENTIAL_OWNER` rows, `INSERT ... ON CONFLICT DO NOTHING` to ensure `target` is in `POTENTIAL_OWNER`.
   - **`forward` (Defect #5)**: requires `assigneeId` (or `assigneeIds`). Deletes **only** `POTENTIAL_OWNER` edge for `v_actor_id` (not all rows!), inserts `POTENTIAL_OWNER` edge(s) for target(s), clears `assignee_id` if caller was `actual_owner`, transitions `reserved`/`in_progress` → `ready` (or stays `ready`).
   - **`resume` (Defect #2)**: clears `suspended_until`, restores pre-suspension status, calls `v_cascaded_count := omc_core.ht_cascade_resume_subtasks(...)`.
   - **`complete_and_request_review` & `complete_review` (Defect #7)**: perform existing review-task creation / rejection re-open logic **and** emit `omc_core.emit_workflow_task_event` whenever `v_rule.emits_workflow_event = true` and the task reaches a terminal state.
7. Run configured `v_rule.cascades_subtasks` helper and capture `v_cascaded_count`.
8. Insert `prov_activities` audit record (`from_status`, `to_status`, `operation`, `actor_id`, `payload`, `cascaded_subtask_count`).
9. Enqueue webhook event with accurate `cascadedSubtaskCount`.
10. If `v_rule.emits_workflow_event = true`, call `omc_core.emit_workflow_task_event(p_task_id, v_new_status, p_operation, p_payload)`.
11. Return updated `omc_core.entities` row.

### 4.5 System Internal Exit RPC: `omc_core.ht_system_exit_task`

For backend services (SpiffWorkflow BPMN engine, boundary timer/error handlers, protocol fault handlers):

```sql
CREATE OR REPLACE FUNCTION omc_core.ht_system_exit_task(
  p_task_id              uuid,
  p_operation            text DEFAULT 'exit',   -- 'exit' or 'protocol_error'
  p_reason               text DEFAULT NULL,
  p_workflow_instance_id uuid DEFAULT NULL
)
RETURNS boolean -- true if transitioned, false if already terminal (idempotent)
LANGUAGE plpgsql SECURITY DEFINER
AS $$ ... $$;
```

- Idempotently returns `false` if task is already in any of the 5 terminal states (`completed`, `failed`, `error`, `exited`, `obsolete`).
- Sets `realm.ht_actor_mode = 'system'` (transaction-local) and delegates to `api.task_execute_operation(p_task_id, p_operation, jsonb_build_object('reason', p_reason, 'workflowInstanceId', p_workflow_instance_id))`, guaranteeing subtask cascade, PROV-O logging, and webhook delivery.

### 4.6 Zero-Break Legacy Compatibility Wrappers

Keep all 17 existing `api.task_*` RPC signatures during Phase 1 as 3–5 line thin wrappers calling `api.task_execute_operation(...)`. Zero duplicated validation or SQL remains inside any wrapper; deprecate and remove legacy wrappers in a subsequent release once external callers migrate.

---

## 5. SpiffWorkflow Engine Convergence (`apps/workflow-engine/src/workflow_engine/engine.py`)

Replace both raw `UPDATE omc_core.entities SET status = 'exited' ...` blocks at **L435–447** (instance cancellation) and **L660–672** (boundary/cancel event cleanup) with calls to `omc_core.ht_system_exit_task`:

```python
# Replace raw UPDATE omc_core.entities SET status = 'exited' ...
cur.execute(
    """
    SELECT omc_core.ht_system_exit_task(task_id, 'exit', %s, %s)
    FROM unnest(%s::uuid[]) AS task_id
    """,
    (reason, str(instance_id), task_ids),
)
```

Outcome:

- Terminal states `'error'` and `'obsolete'` are never overwritten (fixes Defect #6).
- Subtasks cascade cleanly to `exited`.
- `prov_activities` records the BPMN cancellation with `workflowInstanceId`.
- The new DB guard trigger (`trg_guard_task_status_transition`) passes without exception.

---

## 6. Frontend Thin-Client De-Gluing

| File                                                                       | Current Glue                                                                    | Target Thin-Client State                                                                                                                                                                                                      |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/domain/clients/graphqlClient.ts` (L518–764)                  | 240-line 17-case `switch` dispatching 17 GraphQL mutations                      | Single `taskExecuteOperation(taskId, operation, payload)` mutation + `taskAvailableOperations(taskId)` query (~35 lines).                                                                                                     |
| `apps/web/src/domain/stateMachine.ts` (L602–1160)                          | ~550 lines re-implementing transition table, role predicates, and target states | Delete transition/role logic. Retain only pure presentation metadata map (`OPERATION_UI_META`: icon, i18n label, intent color, modal form key) and status badge display helpers (~120 lines).                                 |
| `apps/web/src/domain/clients/mockClient.ts` (L841–1150)                    | Third divergent state machine skipping pre-state/role checks                    | Evaluate transitions against a generated JSON/TS snapshot of `omc_core.task_transition_rules` (`packages/shared/generated/taskTransitionRules.json`) using a single 40-line evaluator shared by mock tests (fixes Defect #9). |
| `apps/web/src/features/entity-detail/EntityPropertyGrid.tsx` (L103)        | `allowedScopes={["status", "protocol"]}` leaking `Protocol Error` to UI         | Change to `allowedScopes={["status"]}` (fixes Defect #1).                                                                                                                                                                     |
| `apps/web/src/features/entity-detail/useEntityDetailActions.ts` (L125–175) | Redundant `switch (desc.operation)` payload builder                             | Pass `desc.operation` + modal payload directly to `client.executeTaskOperation(taskId, desc.operation, payload)`.                                                                                                             |
| `apps/web/src/ui/outliner/StatusTriggerPopover.tsx` (L394–600)             | Hardcoded `FORWARD_OPS` and manual row ordering                                 | Render directly from server-returned `AvailableTaskOperation[]` grouped by `isForwardAction` and ordered by `uiSortOrder`.                                                                                                    |

---

## 7. Phased Implementation, Verification Gates & Atomic Commits

All database migrations and tests MUST run against an isolated test database (`realm_test_ht_ssot`) in a dedicated git worktree—never against the live development database.

### Commit 1: DB SSOT Migration, Unified Engine & pgTAP Suite

- **Files:**
  - `db/migrations/0024_ws_humantask_transition_ssot.sql`
  - `db/functions/0004_task_humantask_rpcs.sql`
  - `db/tests/test_ws_humantask_ssot.sql` (new pgTAP suite)
  - `packages/shared/generated/taskTransitionRules.json` (exported from `api.v1_task_transition_rules`)
- **Verification Gate (`realm_test_ht_ssot`):**
  - Apply all migrations `0001..0024` + `db/functions/*` cleanly from scratch.
  - `pg_prove db/tests/test_ws_humantask_ssot.sql` verifies:
    1. Raw `UPDATE omc_core.entities SET status = 'exited'` raises `check_violation`.
    2. `protocol_error` is never returned by `api.task_available_operations(id, false)`.
    3. `suspend` → `resume` cascades to nested subtasks and returns accurate non-zero `cascadedSubtaskCount`.
    4. `nominate` with 1 UUID → `reserved`; with 2+ UUIDs → `ready` + `POTENTIAL_OWNER` edges.
    5. `delegate` preserves/adds `POTENTIAL_OWNER` edge.
    6. `forward` removes only caller's `POTENTIAL_OWNER` edge and retains other owners.
    7. `complete_and_request_review` and `complete_review` emit workflow outbox events.
    8. All 17 legacy `api.task_*` wrappers delegate cleanly to `api.task_execute_operation`.

### Commit 2: SpiffWorkflow Engine Convergence & Pytest Suite

- **Files:**
  - `apps/workflow-engine/src/workflow_engine/engine.py`
  - `apps/workflow-engine/tests/test_engine_task_exit.py`
- **Verification Gate:**
  - `pytest apps/workflow-engine/tests` passes against `realm_test_ht_ssot`, confirming workflow cancellation calls `ht_system_exit_task`, leaves `error`/`obsolete` tasks untouched, cascades subtasks, and writes `prov_activities`.

### Commit 3: Frontend Thin-Client Refactor & Web Verification

- **Files:**
  - `apps/web/src/domain/clients/graphqlClient.ts`
  - `apps/web/src/domain/stateMachine.ts`
  - `apps/web/src/domain/clients/mockClient.ts`
  - `apps/web/src/features/entity-detail/EntityPropertyGrid.tsx`
  - `apps/web/src/features/entity-detail/useEntityDetailActions.ts`
  - `apps/web/src/ui/outliner/StatusTriggerPopover.tsx`
  - Updated unit tests in `apps/web/src/domain/__tests__/`
- **Verification Gate:**
  - PostGraphile schema export confirms `taskAvailableOperations` and `taskExecuteOperation` match TypeScript bindings.
  - `pnpm --filter web test` (`vitest`) passes, including popover regression test verifying `Suspended (Reserved)` shows only `Resume` and `Exit` (never `Protocol Error`).
  - `pnpm --filter web lint` (`biome`) and `tsc --noEmit` pass with zero errors.
