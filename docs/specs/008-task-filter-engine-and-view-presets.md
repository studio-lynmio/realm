# 008 — Task Filter Engine (`react-querybuilder`), WS-HumanTask State Groups & View Presets

- **Status**: Draft (Ready for Review)
- **Date**: 2026-12-09
- **Normative References**:
  - [OASIS WS-HumanTask 1.1 Committee Specification 01 (2010-08-17)](https://docs.oasis-open.org/bpel4people/ws-humantask-1.1-spec-cs-01.html) — §4.10 (Human Task Behavior and State Transitions)
  - `docs/specs/006-ws-humantask-lifecycle-and-review-loop.md`
  - `react-querybuilder` (`RuleGroupType` structured predicate AST)
- **Scope**: `entity_kind = 'task'` filtering, grouping, and View Presets in `apps/web` (`asset`, `context`, `distribution_channel`, `participant`, and `document` retain their existing `StatusCategory` mappings).

---

## 1. Motivation & Core Principles

Following `006-ws-humantask-lifecycle-and-review-loop.md`, tasks now use the 12-state OASIS WS-HumanTask 1.1 lifecycle. However, the frontend filtering and preset layer still relies on legacy SaaS abstractions:

1. **Obsolete Status Buckets**: `taskTree.ts` (`groupBy === "stage"`), `useWorkbenchData.ts`, and `STATUS_CATEGORY_MAP.task` still map tasks onto `not_started / active / done / closed` instead of the normative WS-HumanTask 1.1 §4.10 state groups (`initial / active / suspended / final`).
2. **Rigid Dual-Flag Filtering**: `ViewOptions` couples `visibility: "available" | "remaining" | "completed" | "all"` with a boolean `showClosed` patch (`taskAvailability.ts:filterTasksByVisibility`). Users cannot compose multi-field rules (e.g., `stateGroup = final` or `actualOwner isNull AND priority in [urgent, high]`).
3. **Hardcoded Preset Semantics**: The 5 built-in View Presets (`Focus`, `Engage`, `Organize`, `Triage`, `Reflect`) express their filters via `visibility` + `showClosed` instead of composable filter rules.

This specification establishes four invariants:

1. **Normative WS-HumanTask State Groups (`TaskLifecyclePhase`)**: Tasks are grouped and filtered exclusively by the 4 OASIS WS-HumanTask 1.1 §4.10 state groups (`initial`, `active`, `suspended`, `final`) — never by `not_started / done / closed`.
2. **Pure OmniFocus Availability Semantics**: The `availability` filter exposes **only** `available` and `remaining`. Internal unavailability reasons (`deferred`, `blocked`, `paused` inside `getTaskAvailability`) remain strictly visual dimming/tooltip diagnostics and are never exposed as filter enum options.
3. **Strict Temporal Separation & Unavailability Rule**: `deferUntil` (OmniFocus schedule: hide until work can begin) and `suspendUntil` (WS-HumanTask runtime suspend timer: task is already active and temporarily suspended) remain strictly separate filter fields. However, any task in a `suspended_*` state — including one whose `suspendUntil` timestamp has not yet elapsed (`suspendUntil > now`) — evaluates as **unavailable** (excluded from `availability = "available"`, still included in `availability = "remaining"`).
4. **No SaaS Slop Presets & No Forced `archived` Wrapper**: Keep the exact 5 built-in presets (`Focus`, `Engage`, `Organize`, `Triage`, `Reflect`) plus user-saved custom presets. Do not inject a mandatory `archived = false` rule into built-in presets, and do not add generic SaaS presets (`My Work`, `Ready to Claim`, `Faults & Blockers`, `Pending Reviews`, `All Terminal`).

---

## 2. Normative WS-HumanTask 1.1 §4.10 State Groups (`TaskLifecyclePhase`)

`apps/web/src/domain/stateMachine.ts` already defines `TaskLifecyclePhase`, `TASK_LIFECYCLE_PHASE_LABELS`, and `getTaskLifecyclePhase(status)`. This spec promotes `TaskLifecyclePhase` to the single source of truth for all task-level grouping and filtering:

| `TaskLifecyclePhase` | Label       | Included `TaskStatus` Values                                     | WS-HumanTask 1.1 §4.10 Basis                                              |
| :------------------- | :---------- | :--------------------------------------------------------------- | :------------------------------------------------------------------------ |
| `initial`            | `Initial`   | `created`                                                        | _"Upon creation, a task goes into its initial state Created."_ (§4.10.1)  |
| `active`             | `Active`    | `ready`, `reserved`, `in_progress`                               | _"when it is in an active state (Ready, Reserved, InProgress)"_ (§4.10.3) |
| `suspended`          | `Suspended` | `suspended_ready`, `suspended_reserved`, `suspended_in_progress` | Suspended substates retaining prior active state                          |
| `final`              | `Final`     | `completed`, `failed`, `error`, `exited`, `obsolete`             | _"final state (Completed, Failed, Error, Exited, Obsolete)"_              |

### Domain Cleanup Requirements

1. **`apps/web/src/domain/stateMachine.ts`**:
   - Export `TASK_LIFECYCLE_PHASE_ORDER: readonly TaskLifecyclePhase[] = ["initial", "active", "suspended", "final"] as const`.
   - Export `TASK_STATUSES_BY_PHASE: Record<TaskLifecyclePhase, readonly TaskStatus[]>` to drive `<OptGroup>` rendering in status pickers and filter value editors.
   - Keep `StatusCategory` (`not_started | active | done | closed`) strictly for non-task entities; audit and remove all `getStatusCategory("task", ...)` call sites.
2. **`apps/web/src/domain/taskTree.ts`**:
   - Update `groupTaskTreeNodes` for `groupBy === "stage"` (UI label: **Lifecycle Phase** / **State Group**) to bucket tasks via `getTaskLifecyclePhase(node.task.status)` and order groups by `TASK_LIFECYCLE_PHASE_ORDER` (respecting `statusGroupOrder` when toggled).
3. **`apps/web/src/features/workbench/useWorkbenchData.ts`**:
   - Replace `getStatusCategory("task", task.status)` in `taskCountsByContextId` and `kanbanColumns` with `task.status === "completed"` / `isTerminalTaskStatus(task.status)` (equivalent to `getTaskLifecyclePhase(task.status) === "final"`).

---

## 3. Filter Engine Architecture (`react-querybuilder`)

### 3.1 Data Model (`RuleGroupType`)

Adopt `react-querybuilder`'s `RuleGroupType` as the canonical filter AST inside `ViewOptions` and `SavedViewConfig`:

```ts
import type { RuleGroupType } from "react-querybuilder";

export interface ViewOptions {
  groupBy: string;
  filter: RuleGroupType;
  showDescriptions: boolean;
  showContextBadge: boolean;
  showDependencyBadges: boolean;
  showSubtaskBadge: boolean;
  dimUnavailable: boolean;
  sortBy: TaskSortBy;
  sortDir: SortDirection;
  monochromeBullets: boolean;
}
```

- `visibility`, `showClosed`, and `showArchived` are **removed** from `ViewOptions` as first-class fields and subsumed cleanly by `filter: RuleGroupType`.
- `SavedViewConfig` retains optional legacy fields (`visibility?`, `showClosed?`, `showArchived?`) strictly for backward-compatible hydration in `normalizeViewSettings()` (see §5.2).

### 3.2 Pure Client-Side Evaluator (`apps/web/src/domain/taskFilterEngine.ts`)

Create a pure, side-effect-free domain module `apps/web/src/domain/taskFilterEngine.ts` (zero React or UI imports, passing `pnpm --filter @realm/web check:layers`):

```ts
export interface TaskFilterEvalContext {
  allTasks: readonly Task[];
  relationships: readonly Relationship[];
  now: Date;
  currentActorId?: string | null;
}

export function evaluateTaskFilterGroup(
  task: Task,
  group: RuleGroupType,
  ctx: TaskFilterEvalContext,
): boolean;

export function filterTasksByQuery(
  tasks: readonly Task[],
  query: RuleGroupType,
  ctx: Omit<TaskFilterEvalContext, "allTasks">,
): Task[];
```

Evaluation semantics:

- Empty `rules: []` matches all non-deleted tasks.
- Supports nested `RuleGroupType` with `combinator: "and" | "or"` and optional `not: true`.
- `allTasks` is always the full non-deleted task set (before filtering) so `DEPENDS_ON` and ancestor `deferUntil` checks in `getTaskAvailability` remain accurate even when upstream tasks are filtered out.
- `availability` evaluation:
  - `"available"` → `getTaskAvailability(task, ctx.allTasks, ctx.relationships, ctx.now) === "available"`. A task is **unavailable** (excluded from `available`) if any of the following holds:
    1. `isTerminalTaskStatus(task.status)` (`stateGroup === "final"`)
    2. Blocked by an upstream `DEPENDS_ON` task whose status is neither `completed` nor `obsolete`
    3. In any `suspended_*` state (`suspended_ready`, `suspended_reserved`, `suspended_in_progress`) **or** has a future `suspendUntil > now`
    4. Has a future `deferUntil > now` (directly or inherited from a `PART_OF` ancestor)
  - `"remaining"` → `!isTerminalTaskStatus(task.status)` (all non-`final` tasks: `initial` + `active` + `suspended`, matching OmniFocus _Remaining_)

---

## 4. Filter Field Registry (`TASK_FILTER_FIELDS`)

All fields are defined in `apps/web/src/domain/taskFilterFields.ts` as `react-querybuilder` `Field[]` descriptors:

| Field (`name`) | Label             | Value Type / Options                                                         | Operators                               | Notes                                                                                                                   |
| :------------- | :---------------- | :--------------------------------------------------------------------------- | :-------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| `availability` | Availability      | `available`, `remaining`                                                     | `=`                                     | Pure OmniFocus binary; no `deferred`/`blocked`/`paused` options                                                         |
| `stateGroup`   | State Group       | `initial`, `active`, `suspended`, `final`                                    | `=`, `!=`, `in`, `notIn`                | Evaluates `getTaskLifecyclePhase(task.status)`                                                                          |
| `status`       | Status            | 12 `TaskStatus` values grouped by `TASK_STATUSES_BY_PHASE`                   | `=`, `!=`, `in`, `notIn`                | Uses `<OptGroup>` (`Initial`, `Active`, `Suspended`, `Final`)                                                           |
| `actualOwner`  | Actual Owner      | Participant IDs (plus special `$me` token resolved via `ctx.currentActorId`) | `=`, `!=`, `null`, `notNull`            | Maps to `task.assigneeId`; WS-HumanTask terminology (never _Assignee_)                                                  |
| `priority`     | Priority          | `urgent`, `high`, `medium`, `low`, `none`                                    | `=`, `!=`, `in`, `notIn`                | Maps to `task.priority`                                                                                                 |
| `taskKind`     | Task Kind         | `task`, `milestone`, `service_task`                                          | `=`, `!=`, `in`                         | Maps to `task.taskKind`                                                                                                 |
| `taskType`     | Discipline / Type | `TASK_TYPES`                                                                 | `=`, `!=`, `in`, `notIn`                | Maps to `task.taskType`                                                                                                 |
| `contextId`    | Context           | Active `Context` IDs                                                         | `=`, `!=`, `in`, `null`, `notNull`      | Matches `task.contextId` or `IN_CONTEXT` relationship edges                                                             |
| `deferUntil`   | Defer Until       | ISO date / relative (`today`, `overdue`, `next_7d`)                          | `<`, `<=`, `>`, `>=`, `null`, `notNull` | OmniFocus schedule only                                                                                                 |
| `dueAt`        | Due Date          | ISO date / relative (`today`, `overdue`, `next_7d`)                          | `<`, `<=`, `>`, `>=`, `null`, `notNull` | Maps to `task.dueAt`                                                                                                    |
| `suspendUntil` | Suspend Until     | ISO date                                                                     | `<`, `<=`, `>`, `>=`, `null`, `notNull` | WS-HumanTask runtime suspend timer; strictly separate from `deferUntil`, and `suspendUntil > now` counts as unavailable |
| `isSkipable`   | Skipable          | Boolean (`true` / `false`)                                                   | `=`                                     | Default remains `false` per BPEL4People 1.1 / WS-HumanTask 1.1                                                          |
| `archived`     | Archived          | Boolean (`true` / `false`)                                                   | `=`                                     | Optional filter field (`Boolean(task.archivedAt)`); never forced into built-in presets                                  |
| `hasFault`     | Has Fault         | Boolean (`true` / `false`)                                                   | `=`                                     | Evaluates `Boolean(task.faultName)` (`failed` / `error` diagnostics)                                                    |

---

## 5. Built-in View Presets & Legacy Config Migration

### 5.1 Built-in View Presets (`apps/web/src/domain/viewPresets.ts`)

Preserve the exact 5 built-in presets, replacing `visibility` + `showClosed` + `showArchived` with clean, orthogonal `RuleGroupType` queries (no forced `archived = false` wrapper):

| Preset       | `filter` (`RuleGroupType`)           | Included WS-HumanTask States                                                                                        | `groupBy` | `sortBy` / `sortDir`    | Key Visual Flags                                                                                            |
| :----------- | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------ | :-------- | :---------------------- | :---------------------------------------------------------------------------------------------------------- |
| **Focus**    | `AND [ availability = "available" ]` | `initial` / `active` that are unblocked, not `deferUntil > now`, and not `suspended` / `suspendUntil > now`         | `status`  | `priority` / `desc`     | `showDescriptions: true`, `dimUnavailable: true`, `showDependencyBadges: false`                             |
| **Engage**   | `AND [ availability = "remaining" ]` | All non-`final` (`initial` + `active` + `suspended`); excludes `completed`, `failed`, `error`, `exited`, `obsolete` | `status`  | `manual` / `desc`       | `showDescriptions: true`, `dimUnavailable: true`, `showDependencyBadges: false`                             |
| **Organize** | `AND []` (Show All)                  | All 12 states (`initial` + `active` + `suspended` + `final`)                                                        | `context` | `manual` / `desc`       | `showDescriptions: true`, `dimUnavailable: false`, `monochromeBullets: true`, `showDependencyBadges: true`  |
| **Triage**   | `AND [ availability = "remaining" ]` | All non-`final` (`initial` + `active` + `suspended`)                                                                | `status`  | `manual` / `desc`       | `showDescriptions: false`, `dimUnavailable: true`, `showDependencyBadges: true`                             |
| **Reflect**  | `AND [ stateGroup = "final" ]`       | All 5 `final` states (`completed`, `failed`, `error`, `exited`, `obsolete`)                                         | `context` | `completed_at` / `desc` | `showDescriptions: false`, `dimUnavailable: false`, `showContextBadge: false`, `showDependencyBadges: true` |

Notes on preset semantics:

- **Focus**: Pure actionable queue (`availability = "available"`). Suspended tasks (including pending `suspendUntil > now`), deferred tasks (`deferUntil > now`), dependency-blocked tasks, and `final` tasks are excluded.
- **Engage & Triage**: Pure `availability = "remaining"` (`stateGroup != "final"`). `failed` and `error` are terminal states with their own fault/recovery actions and do not pollute `Engage`.
- **Organize**: Unfiltered (`rules: []`), displaying all non-deleted tasks across every state group for full structural organization by Context.
- **Reflect**: `stateGroup = "final"`, capturing all 5 WS-HumanTask terminal states chronologically by `completed_at`.
- **No Forced `archived` Rule**: Built-in presets do not inject `archived = false`; users can add an explicit `archived` rule via the Filter Builder whenever needed.
- `doesViewOptionsMatchPreset()` compares `filter` via deterministic structural equality (`areRuleGroupsEqual`, ignoring volatile rule `id` UUIDs) and continues to ignore `sortDir` on `Reflect` so toggling Newest/Oldest does not flip the preset to `custom`.

### 5.2 Backward-Compatible Migration (`normalizeViewSettings` & `viewCodec.ts`)

Existing persisted `SavedViewConfig` records (in PostgreSQL `view_configs`, `localStorage` clipboard, and custom global presets) may contain legacy `visibility`, `showClosed`, and `showArchived` without `filter`.

`normalizeViewSettings(raw, fallback)` migrates legacy configs automatically via `legacyVisibilityToRuleGroup(visibility, showClosed)`:

- `visibility === "available"` → `AND [ availability = "available" ]`
- `visibility === "remaining"` → `AND [ availability = "remaining" ]`
- `visibility === "completed"` → `showClosed ? AND [ stateGroup = "final" ] : AND [ status = "completed" ]`
- `visibility === "all"` → `AND []`

URL serialization in `viewCodec.ts`:

- Encode compact `RuleGroupType` into a `filter` query param (JSON/base64url or canonical compact format) while retaining fallback decoding for existing `f.*` params on non-task entity views.

---

## 6. Frontend UI & AntD 6 Dark Integration

### 6.1 Dependency & Styling

- Add `react-querybuilder` to `apps/web/package.json` (no `@react-querybuilder/antd` adapter required if its AntD peer dependency lags AntD 6; instead implement a thin, zero-bloat AntD 6 `controlElements` map in `apps/web/src/ui/filter/TaskFilterBuilder.tsx`).
- All controls (`Select`, `DatePicker`, `Switch`, `Button`, `Segmented`) use `size="small"` and inherit `apps/web/src/ui/tokens.css` dark surface tokens (`#181818`, `var(--radius-md)`, `1px solid rgba(255,255,255,0.1)`).

### 6.2 Toolbar & Filter Popover UX

1. **Filter Trigger Pill**:
   - Located in the workbench toolbar next to the View Preset selector.
   - Displays active rule count badge (e.g., `Filter · 2`) when non-empty; highlights when the current `filter` diverges from the active preset (`custom`).
2. **Popover / Collapsible Filter Bar**:
   - Clicking opens `TaskFilterBuilder` (`QueryBuilder` with custom AntD 6 `controlElements`).
   - Supports adding rules (`+ Rule`), adding nested groups (`+ Group`), switching `AND` / `OR` combinators, removing individual rules, and one-click `Reset to Preset`.
   - Status value editor renders `<Select mode="multiple">` with `<OptGroup>` headings strictly matching `Initial`, `Active`, `Suspended`, `Final` and reusing the existing status glyph badges.
   - Actual Owner value editor lists active `participants` plus a `Me (Current Actor)` (`$me`) option.
3. **Preset Synchronization**:
   - Selecting any of the 5 built-in presets (or a saved custom preset) replaces `ViewOptions.filter` and display flags atomically.
   - Editing any rule in `TaskFilterBuilder` updates `ViewOptions.filter` live; `doesViewOptionsMatchPreset()` automatically transitions the preset indicator to `Custom` if the rule tree no longer matches a preset, or snaps back to the matching preset if reverted.

---

## 7. Implementation Waves & Verification Plan

### Wave 1 — Domain, State Groups, Evaluator & Codec (`apps/web/src/domain`)

- `apps/web/src/domain/stateMachine.ts`: Add `TASK_LIFECYCLE_PHASE_ORDER` & `TASK_STATUSES_BY_PHASE`.
- `apps/web/src/domain/taskTree.ts`: Switch `groupBy === "stage"` to `getTaskLifecyclePhase` + `TASK_LIFECYCLE_PHASE_ORDER`.
- `apps/web/src/domain/taskFilterFields.ts`: Define `TASK_FILTER_FIELDS` registry.
- `apps/web/src/domain/taskFilterEngine.ts`: Implement `evaluateTaskFilterGroup`, `filterTasksByQuery`, `areRuleGroupsEqual`, and `legacyVisibilityToRuleGroup`.
- `apps/web/src/domain/viewSettings.ts`, `viewPresets.ts`, `types.ts`, `viewCodec.ts`: Migrate `ViewOptions` & 5 built-in presets to `RuleGroupType` with legacy config hydration.
- `apps/web/src/features/workbench/useWorkbenchData.ts`: Wire `filterTasksByQuery` and remove remaining `getStatusCategory("task", ...)` calls.
- **Tests**: Unit tests in `apps/web/src/domain/__tests__/taskFilterEngine.test.ts` covering all 4 `TaskLifecyclePhase` groups, `availability` (`available`/`remaining`, including `suspended_*` and future `suspendUntil > now` as unavailable), `deferUntil` vs `suspendUntil` separation, `actualOwner` (`$me`, `null`, `notNull`), nested `AND`/`OR`, all 5 presets, and legacy `visibility`/`showClosed` migration.

### Wave 2 — `react-querybuilder` UI & Workbench Toolbar (`apps/web/src/ui` & `features/workbench`)

- Install `react-querybuilder` in `apps/web`.
- `apps/web/src/ui/filter/TaskFilterBuilder.tsx`: Custom AntD 6 dark `controlElements` (`FieldSelector`, `OperatorSelector`, `ValueEditor`, `CombinatorSelector`, `ActionElement`).
- `apps/web/src/ui/filter/TaskFilterPopover.tsx`: Toolbar trigger pill + popover + `Reset to Preset`.
- `apps/web/src/features/workbench/WorkbenchToolbar.tsx` & `ViewOptionsPopover.tsx`: Replace legacy `Task Availability Filter` / `Show Closed Tasks` / `Show Archived Tasks` controls with `TaskFilterPopover`, and update `Grouping` label for `stage` → `State Group`.
- **Verification**:
  - `pnpm --filter @realm/web check:layers`
  - `pnpm --filter @realm/web test`
  - `pnpm verify`
