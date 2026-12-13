# 012 — Standards-Aligned Terminology Unification, Legacy GTD Purge & Composable Triage Filter

- **Status**: Draft (Ready for Implementation)
- **Date**: 2026-12-10
- **Normative References**:
  - OASIS WS-HumanTask 1.1 — §3.1.1 (Generic Human Roles: `actualOwner`, `potentialOwners`, `excludedOwners`), §4.10 (State Transitions & Substates: `Initial`, `Active`, `Suspended`, `Final`), §7.1.1 (Task Operations)
  - OMG Business Process Model and Notation (BPMN) 2.0.2 — §13.2.2 (Activity Lifecycle)
  - MovieLabs OMC v2.8 (`omc:Task`, `omc:Context`, `omc:description`)
  - Upstream Specs: `005` (Cognitive View Presets), `006` (WS-HumanTask Lifecycle), `008` (Task Filter Engine), `010` (Explicit Ontology Task Taxonomy)
- **Scope**: `apps/web/src/domain/`, `apps/web/src/features/workbench/`, `apps/web/src/features/entity-detail/`, `apps/web/src/ui/`, `apps/web/test/`, and `docs/specs/005-view-type-and-instance-prototype-memo.md`.

---

## 1. Purpose & Non-Negotiable Naming Principles

Following the ontology discipline established in Spec 010 (`task_functional_class` / `task_structural_class` / `service_connector_type`), every Task lifecycle concept, filter field, grouping key, and UI toggle MUST have **one canonical identifier** anchored to its authoritative standard:

1. **Zero Multi-Synonym Drift**: Never expose the same concept under 3–4 internal aliases (`TaskLifecyclePhase` vs. `stateGroup` vs. `"stage"` vs. `"State Group"`).
2. **Strict Entity Boundary**: Cross-entity coarse categories (`StatusCategory`: `not_started | active | done | closed` for Assets, Contexts, Documents, Channels, Participants) MUST remain cleanly separated from **Task-specific WS-HumanTask 1.1 lifecycle phases** (`TaskLifecyclePhase`: `initial | active | suspended | final`).
3. **Zero Dead GTD Task Statuses**: Legacy MVP GTD task statuses (`inbox`, `todo`, `next`, `paused`, `blocked`, `done`, `cancelled`) MUST NOT appear in Task runtime logic, fallbacks, or discipline-slot aggregation.
4. **Backward-Compatible Read Normalizers Only**: Legacy persisted tokens (`"stage"`, `"stateGroup"`, `"showNotes"`, `"paused"`) are accepted **solely** at storage/URL hydration boundaries (`normalizeViewSettings`, `viewCodec`, `useWorkbenchUrlState`) and immediately normalized to canonical keys.

---

## 2. Canonical Terminology Matrix (4 Unifications)

### 2.1 WS-HumanTask 4-Phase Collection → `lifecyclePhase` (`TaskLifecyclePhase`)

| Layer                                                                                   | Current (Fragmented)                           | Canonical Target                                                            | Normative Basis                                                                                                                  |
| :-------------------------------------------------------------------------------------- | :--------------------------------------------- | :-------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| Domain Type & Helper (`stateMachine.ts`)                                                | `TaskLifecyclePhase` / `getTaskLifecyclePhase` | **`TaskLifecyclePhase`** / **`getTaskLifecyclePhase`** _(keep)_             | OASIS WS-HumanTask 1.1 §4.10 & BPMN 2.0.2 §13.2.2                                                                                |
| Filter Engine Field (`taskFilterEngine.ts`, `TaskFilterBuilder.tsx`, `viewPresets.ts`)  | `stateGroup`                                   | **`lifecyclePhase`** _(accept `"stateGroup"` as legacy read alias)_         | Eliminates `TaskLifecyclePhase` vs. `stateGroup` split                                                                           |
| Outliner Group Key (`taskTree.ts`, `OutlinerGroupHeader.tsx`, `OutlinerGroupTable.tsx`) | `"stage"`                                      | **`"lifecyclePhase"`** _(accept `"stage"` in URL normalizer)_               | Removes hardcoded `opt.value === "stage" ? "State Group" : opt.label` hacks in `WorkbenchPage.tsx:103` & `ViewPresetBar.tsx:494` |
| UI Default Display Label                                                                | `"State Group"` / `"Stage"`                    | **`"Lifecycle Phase"`** (values: `Initial`, `Active`, `Suspended`, `Final`) | Mirrors Spec 010 decoupled `prefLabel` convention                                                                                |

> **Scope Guard**: `StatusCategory` (`not_started | active | done | closed`) and `getStatusCategory(kind, status)` remain strictly for **non-Task** entities (`asset`, `context`, `distribution_channel`, `document`, `participant`). Task grouping, filtering, and final-state checks MUST use `getTaskLifecyclePhase` / `isTerminalTaskStatus`.

### 2.2 Task Owner → `actualOwner` (UI/Filter) & Explicit DB Boundary

| Layer                                                                | Current                                       | Canonical Target                                                                                                                                                                       | Normative Basis                                                                  |
| :------------------------------------------------------------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------- |
| Filter Engine Field (`taskFilterEngine.ts`, `TaskFilterBuilder.tsx`) | `actualOwner`                                 | **`actualOwner`** _(keep)_                                                                                                                                                             | WS-HumanTask 1.1 §3.1.1 (`actualOwner` vs. `potentialOwners` / `excludedOwners`) |
| UI Column & View Options (`viewPresets.ts`, `viewSettings.ts`)       | `owner` (`ownerDisplayMode`, `ownerOpsScope`) | **`owner` / `Actual Owner`** _(keep)_                                                                                                                                                  | Clean user-facing shorthand aligned with `actualOwner`                           |
| Domain / DB Column (`types.ts`, `omc_core.tasks`)                    | `assigneeId` (`assignee_id`)                  | Retain `assigneeId` until a dedicated DB migration renames `assignee_id` → `actual_owner_id`; **forbid introducing any new `assignee*` names** in frontend domain, filter, or UI code. | Avoids churn while keeping frontend strictly WS-HumanTask aligned                |

### 2.3 Suspended vs. Paused & Final vs. Closed (Purging Legacy GTD Terms)

| Location                                                                                | Current (Legacy GTD / Bug)                                                                                                                                  | Canonical Target                                                                                                                                                                                                                                                  |
| :-------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/domain/taskAvailability.ts:8,50`                                          | `TaskAvailability` returns `"paused"` for `suspended_ready / suspended_reserved / suspended_in_progress`                                                    | Rename member `"paused"` → **`"suspended"`** (`"available" \| "deferred" \| "blocked" \| "suspended" \| "closed"` — or `"final"` if Task-only).                                                                                                                   |
| `apps/web/src/features/workbench/useWorkbenchData.ts:762–774`                           | **Live Bug**: `resolveSlotStatus` checks `in_review`, `paused`, `next`, `planned`, and falls back to `"inbox"` (none of which exist on WS-HumanTask tasks!) | Rewrite `resolveSlotStatus` and `ContextDisciplineSlotStatus` strictly over WS-HumanTask 1.1 states: `completed` → `in_progress` → `suspended_in_progress \| suspended_reserved \| suspended_ready` → `reserved` → `ready` → `created` (fallback `"created"`).    |
| `apps/web/src/features/entity-detail/EntityRelationsSection.tsx:296`                    | `<StatusGlyph status={other?.status ?? "inbox"} size={14} />`                                                                                               | Change fallback to **`"created"`**.                                                                                                                                                                                                                               |
| `apps/web/src/ui/theme.ts:144–146`                                                      | All 3 `suspended_*` entries in `STATUS_LABELS` map to identical `"Suspended"` (causes duplicate labels in Filter multi-select & split-group headers)        | Map to **`"Suspended (Ready)"`**, **`"Suspended (Reserved)"`**, **`"Suspended (In Progress)"`**; reserve plain `"Suspended"` strictly for the combined group header when `suspendedGroupMode === "combined"`.                                                     |
| `apps/web/src/ui/theme.ts` & `apps/web/src/ui/status-glyph/registry.ts`                 | Dead Task-only GTD keys (`inbox`, `todo`, `next`, `paused`, `blocked`, `done`, `cancelled`) mixed alongside live non-Task keys                              | Remove dead Task-only GTD keys after verifying zero remaining references; retain live non-Task entity statuses (`draft`, `planned`, `active`, `locked`, `submitted`, `in_review` [Asset], `approved`, `published`, `live`, `deprecated`, `inactive`, `archived`). |
| `showClosed` (`useWorkbenchData.ts`, `useWorkbenchUrlState.ts`, `WorkbenchContent.tsx`) | Passed through Task codepaths even though Task filtering uses `lifecyclePhase = "final"`                                                                    | Restrict `showClosed` strictly to non-Task entities (`Asset / Context / Document / Channel`) and Kanban non-Task columns; Task views control final states exclusively via `RuleGroupType` (`lifecyclePhase`).                                                     |

### 2.4 Task Description Toggle → `showDescriptions` (Retire `showNotes`)

| Location                                                           | Current                                                    | Canonical Target                                                                                                                                                |
| :----------------------------------------------------------------- | :--------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useWorkbenchUrlState.ts:186,356`                                  | `showNotes` state + `localStorage` key `"realm.showNotes"` | Rename state to **`showDescriptions`** and storage key to **`"realm.showDescriptions"`** (one-time fallback read from `"realm.showNotes"` if new key is unset). |
| `WorkbenchContent.tsx`, `OutlinerGroupTable.tsx`, `ViewTopBar.tsx` | Passes both `showNotes` and `showDescriptions`             | Standardize on **`showDescriptions`** everywhere; keep legacy `raw.showNotes` read fallback solely inside `normalizeViewSettings` (`viewSettings.ts`).          |

---

## 3. Composable `Triage` Preset & `dependency` Filter Field (Zero Special-Case Presets)

Per architectural consensus, `Triage` MUST NOT introduce a hardcoded OmniFocus-style `visibility: "triage"` enum. Instead, it is expressed purely as a standard composable `RuleGroupType` in `taskFilterEngine.ts`:

### 3.1 Add `dependency` Field to `taskFilterEngine.ts` & `TaskFilterBuilder.tsx`

- Field name: **`dependency`** (UI label: `"Dependency"`)
- Supported values:
  - `"blocked"` — Task has at least one upstream `DEPENDS_ON` target whose status is neither `"completed"` nor `"obsolete"` (consistent with `isTaskAvailable` in `taskFilterEngine.ts:88–97`).
  - `"blocking"` — Task is not terminal and at least one non-terminal downstream task has `DEPENDS_ON` pointing to this task.
  - `"none"` — Neither `"blocked"` nor `"blocking"`.
- Supported operators: `"="`, `"!="`, `"in"`, `"notIn"`.

### 3.2 Upgrade `BUILT_IN_VIEW_PRESETS.triage` (`apps/web/src/domain/viewPresets.ts`)

Replace the current placeholder filter (`availability = remaining`, which duplicates `Engage`) and fix `dimUnavailable`:

```ts
triage: {
  id: "triage",
  name: "Triage",
  summary: "Status · Blockers · Due · Compact",
  columnPresetId: "default",
  isBuiltIn: true,
  options: {
    groupBy: "status",
    filter: {
      combinator: "and",
      rules: [
        { field: "availability", operator: "=", value: "remaining" },
        {
          combinator: "or",
          rules: [
            { field: "lifecyclePhase", operator: "=", value: "initial" },
            {
              field: "dependency",
              operator: "in",
              value: ["blocked", "blocking"],
            },
            { field: "dueAt", operator: "<=", value: "next_48h" },
          ],
        },
      ],
    },
    showDescriptions: false,
    dimUnavailable: false, // Blocked / initial items are the primary targets in Triage — never dim them
    dimFinalized: true,
    suspendedGroupMode: "combined",
    ownerDisplayMode: "avatar_only",
    showContextBadge: true,
    showDependencyBadges: true,
    showSubtaskBadge: true,
    sortBy: "priority",
    sortDir: "desc",
    monochromeBullets: false,
    actionsColumnConfig: {
      includeHumanTaskOps: true,
      ownerOpsScope: "auto",
      displayStyle: "split",
    },
    statusColumnConfig: {
      ownerOpsScope: "auto",
    },
  },
}
```

- **Explicit Exclusion of `suspended_*`**: Intentional WS-HumanTask `suspend` (e.g., waiting on external client feedback until `suspendUntil`) is **not** a triage alert unless it is also overdue or blocking downstream tasks.
- Add `"next_48h"` relative time token (`ctxNow.getTime() + 48 * 3600000`) alongside `"today"`, `"overdue"`, and `"next_7d"` in `parseTargetTime` (`taskFilterEngine.ts:138`).

---

## 4. Phased Implementation Plan & Verification Gate

> **Execution Precondition**: Commit or stash any unrelated WIP currently in the working tree before starting Phase 1 so each phase lands as a clean atomic commit.

- **Phase 1 (Bug Fixes & Dead GTD Status Purge)**:
  - Fix `resolveSlotStatus` (`useWorkbenchData.ts:762–774`) & `ContextDisciplineSlotStatus` (`ContextOutlinerTable.tsx`) to use WS-HumanTask 1.1 statuses.
  - Fix `EntityRelationsSection.tsx:296` `"inbox"` → `"created"`.
  - Rename `TaskAvailability` `"paused"` → `"suspended"` (`taskAvailability.ts` + callers + tests).
  - Disambiguate `STATUS_LABELS` for `suspended_ready / suspended_reserved / suspended_in_progress` (`theme.ts`) and purge dead Task-only GTD keys from `theme.ts` & `registry.ts`.
  - **Atomic Commit 1**: `fix(web): replace legacy GTD task statuses with WS-HumanTask 1.1 across discipline slots, availability, and labels`
- **Phase 2 (Canonical Naming Unification: `lifecyclePhase` & `showDescriptions`)**:
  - Unify `stateGroup` / `"stage"` → `lifecyclePhase` across `taskFilterEngine.ts`, `TaskFilterBuilder.tsx`, `taskTree.ts`, `viewPresets.ts`, `WorkbenchPage.tsx`, `ViewPresetBar.tsx`, and `OutlinerGroupHeader.tsx` (with read-only legacy normalizers for persisted `"stateGroup"` / `"stage"`).
  - Unify `showNotes` → `showDescriptions` across `useWorkbenchUrlState.ts`, `WorkbenchContent.tsx`, `OutlinerGroupTable.tsx`, and `ViewTopBar.tsx` (with read-only legacy fallback).
  - **Atomic Commit 2**: `refactor(web): unify TaskLifecyclePhase (lifecyclePhase) and showDescriptions naming across filter, grouping, and URL state`
- **Phase 3 (Composable `dependency` Filter & `Triage` Preset)**:
  - Add `dependency` (`blocked | blocking | none`) and `"next_48h"` token to `taskFilterEngine.ts` + `TaskFilterBuilder.tsx`.
  - Update `BUILT_IN_VIEW_PRESETS.triage` (`viewPresets.ts`) + `docs/specs/005-view-type-and-instance-prototype-memo.md`.
  - Add unit tests in `taskFilterEngine.test.ts` and `viewPresets.test.ts` verifying `Triage` includes `initial` / `blocked` / `blocking` / `due <= 48h` and excludes plain `suspended_*`.
  - **Atomic Commit 3**: `feat(web): add dependency filter field and upgrade Triage preset to composable RuleGroupType`
- **Mandatory Gate**:

  ```bash
  pnpm biome check apps/web/
  ./node_modules/.bin/tsc -p apps/web/tsconfig.json --noEmit
  ./apps/web/node_modules/.bin/vitest run --root apps/web
  ```
