# 015 — Outliner & Modal Actions Column Capability Routing (Auto-Deduplication & Source Ops)

- **Status**: Draft (Deferred until Ontology Editor → Spec `012` → Spec `013` complete)
- **Date**: 2026-12-12
- **Upstream Dependencies (MUST complete in order before implementing this spec)**:
  1. Ontology Editor → Database pipeline stabilization
  2. `012-standards-aligned-terminology-and-triage-filter.md` (canonical `lifecyclePhase`, `showDescriptions`, GTD purge)
  3. `013-naming-review-checklist.md` + `013-ws-humantask-transition-ssot.md` (finalized DB SSOT `omc_core.task_transition_rules`, canonical operation `category` + `ui_placement`, and canonical switch names such as `includeAssignmentOps` if approved)
- **Scope**:
  - `apps/web/src/ui/outliner/` (`outlinerActionRouting.ts`, `OutlinerGroupTable.tsx`, `outlinerColumns.tsx`, `ActionSplitButton.tsx`, `StatusTriggerPopover.tsx`)
  - `apps/web/src/ui/ExternalLinksControl.tsx` (+ extracted `useExternalLinkActions.ts`)
  - `apps/web/src/features/entity-detail/` (`EntityDetailView.tsx`, `EntitySubtasksSection.tsx`)
  - `apps/web/src/ui/topbar/ColumnConfigPopover.tsx`
  - `apps/web/test/`

---

## 1. Problem Statement & Current Gaps (Post-`a3e5a72`)

Commit `a3e5a72` partially wired `includeHumanTaskOps` and improved `ActionSplitButton` primary-action fallbacks (`ready → ["claim", "start"]`, `in_progress → ["complete", "complete_review_approve"]`). However, the current implementation still has **4 structural gaps**:

1. **`includeSourceOps` is an unwired dead toggle**:
   - `ActionsColumnConfig.includeSourceOps` exists in `types.ts`, `viewSettings.ts`, `viewPresets.ts`, and `ColumnConfigPopover.tsx`, but is never read by `OutlinerGroupTable.tsx` or `ActionSplitButton.tsx`.
   - When the `Source` column is hidden (including the default Modal subtasks table `["owner", "status", "priority", "dates", "actions"]`), `Paste source` and `Open in <App>` never appear in `Actions`.
2. **`hideWhenColumnVisible` ("Auto-deduplicate Visible") only deduplicates `Owner`**:
   - In `OutlinerGroupTable.tsx` (lines 397–420), `hideWhenColumnVisible` is only checked for `owner`.
   - Even when `Status` is visible and interactive, `Actions` still unconditionally renders `Start` / `Suspend` / `Complete` (HumanTask status ops) unless the user manually unchecks `Human Task Operations`.
   - Also note: `a3e5a72` pushes `"protocol"` into `allowedScopes` whenever `includeHumanTaskOps` is true; after Spec `013` lands, protocol-only system faults (`error`) MUST remain `is_human_ui_visible = false` and never leak into human UI popovers.
3. **Fragmented per-cell routing logic (no SSOT)**:
   - Visibility-based action routing is duplicated across `OutlinerGroupTable.tsx` (`actions`, `status`, `owner`, `source` cells) and `outlinerColumns.tsx` (`name` bullet fallback when `isOwnerHidden && isStatusHidden`).
4. **Modal Subtasks host capability drift**:
   - `EntityDetailView.tsx` already maintains `externalLinkRules` and `client.setEntityExternalLinks`, but neither `EntityDetailView.tsx` nor `EntitySubtasksSection.tsx` forwards `externalLinkRules`, `resolveTaskExternalLinks`, `resolveCandidateExternalLink`, `onSaveTaskExternalLinks`, `actionsColumnConfig`, or `statusColumnConfig` into `TaskOutlinerTable`.

---

## 2. Naming Alignment Policy (Zero New Synonyms)

Do **not** invent new parallel terms (e.g., `ActionDomain` / `ownership`) in this module. Bind directly to the canonical identifiers finalized by `013-naming-review-checklist.md` and `013-ws-humantask-transition-ssot.md`:

- **WS-HumanTask Operations**: Use the finalized `013` rule metadata (`category` + `ui_placement`, or current `actionScope` until `013` lands) rather than hardcoded operation lists (`FORWARD_OPS`).
- **Config Switches (`ActionsColumnConfig`)**: Reuse the exact persisted config keys (`includeHumanTaskOps`, `includeOwnerOps` / `includeAssignmentOps` per `013` checklist #10, `includeSourceOps`, `hideWhenColumnVisible`, `ownerOpsScope`, `displayStyle`).
- **External Links (`Source`)**: Keep external links as their own model (`ExternalLinkItemView` / `ResolvedExternalLinkView`) composed into the `Actions` UI slot — do **not** shoehorn external links into WS-HumanTask `TaskActionDescriptor`.

---

## 3. Target Module Architecture (3 Clean Modules)

### 3.1 Pure Routing Resolver: `apps/web/src/ui/outliner/outlinerActionRouting.ts`

Single pure function (zero React dependencies, 100% unit-testable) that computes the exact responsibility matrix for all columns in one place:

```ts
export interface OutlinerActionRoutingInput {
  visibleColumns: ReadonlySet<string>;
  actionsColumnConfig: ActionsColumnConfig;
  statusColumnConfig: StatusColumnConfig;
  capabilities: {
    hasTaskActions: boolean;
    hasSourceActions: boolean;
  };
}

export interface OutlinerActionRoutingPlan {
  actionsCol: {
    humanTaskOps: boolean; // WS-HumanTask status/review ops
    ownerOps: boolean; // WS-HumanTask assignment/owner ops
    sourceOps: boolean; // External links (Open / Paste / Add source)
    displayStyle: "split" | "menu";
  };
  statusCol: {
    humanTaskOps: boolean;
    ownerOps: boolean;
  };
  ownerCol: {
    ownerOps: boolean;
  };
  bulletFallback: {
    enabled: boolean;
    humanTaskOps: boolean;
    ownerOps: boolean;
  };
}
```

**Canonical Routing Rules (`resolveOutlinerActionRouting`)**:

1. `isStatusVisible = visibleColumns.has("status")`
2. `isOwnerVisible = visibleColumns.has("owner")`
3. `isSourceVisible = visibleColumns.has("source")`
4. `dedupe = actionsColumnConfig.hideWhenColumnVisible`
5. `actionsCol`:
   - `humanTaskOps = capabilities.hasTaskActions && actionsColumnConfig.includeHumanTaskOps && !(dedupe && isStatusVisible)`
   - `ownerOps = capabilities.hasTaskActions && (ownerOpsScope === "always" || (ownerOpsScope === "auto" && actionsColumnConfig.includeOwnerOps && !(dedupe && isOwnerVisible)))`
   - `sourceOps = capabilities.hasSourceActions && actionsColumnConfig.includeSourceOps && !(dedupe && isSourceVisible)`
6. `statusCol`:
   - `humanTaskOps = capabilities.hasTaskActions`
   - `ownerOps = capabilities.hasTaskActions && (statusColumnConfig.ownerOpsScope === "always" || (statusColumnConfig.ownerOpsScope === "auto" && !isOwnerVisible))`
7. `ownerCol`:
   - `ownerOps = capabilities.hasTaskActions`
8. `bulletFallback`:
   - `enabled = capabilities.hasTaskActions && !isStatusVisible && !isOwnerVisible`

**Resulting Behavior Matrix (with `hideWhenColumnVisible: true`)**:

| Preset / Host                | Visible Columns                                   | `Actions` Column Content                                                                                                           |
| :--------------------------- | :------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------- |
| **Modal Subtasks (Default)** | `owner, status, priority, dates, actions`         | `Owner` & `Status` deduplicated → shows **Source ops** (`Paste source` / `Open in <App>`)                                          |
| **Workbench Default**        | `owner, status, priority, dates, actions`         | Same as Modal — consistent across hosts                                                                                            |
| **Focus Preset**             | `priority, dates, actions`                        | `Owner`, `Status`, `Source` all hidden → aggregates **HumanTask + Owner + Source**                                                 |
| **All Columns Visible**      | `owner, status, priority, dates, source, actions` | Deduplicated (shows `Fault` for `failed`/`error`, otherwise quiet); disabling `hideWhenColumnVisible` shows all checked categories |

> **Open Product Check before Implementation**: Confirm whether `Workbench Default` should keep `Status` interactive + deduplicate `HumanTask` out of `Actions` (strictly honoring `hideWhenColumnVisible: true`), OR whether `Status` should be display-only when `Actions` is visible. Do not hardcode exceptions until confirmed.

---

### 3.2 Shared External Link Hook & Composable `ActionSplitButton`

1. **Extract `apps/web/src/ui/useExternalLinkActions.ts`** from `ExternalLinksControl.tsx`:
   - Encapsulates clipboard read (`navigator.clipboard.readText`), `resolveCandidateLink` auto-save, manual add popover state, and `onNotifySuccess`.
   - Consumed by both `ExternalLinksControl` (`Source` column / detail bar) and `ActionSplitButton` (`Source` section in `Actions` column) — zero duplicated clipboard/save logic.
2. **Composable `ActionSplitButton.tsx`**:
   - Accepts `routingPlan.actionsCol`, server-driven `actions` (post-`013`), and optional `sourceLinks` context.
   - **Primary Split Trigger Resolution** (pure helper `resolvePrimarySplitTrigger`):
     1. If `actionsCol.humanTaskOps` is active → first enabled forward operation from `013` `isForwardAction` metadata (ordered by `uiSortOrder`).
     2. Else if `actionsCol.ownerOps` is active → `claim` (when task is `ready` and user is eligible).
     3. Else if `actionsCol.sourceOps` is active →
        - 1 resolved link → `Open in <App>`
        - 2+ resolved links → `Open… (N)`
        - 0 links & editable → `Paste source`
     4. Otherwise (or when `displayStyle === "menu"`) → generic `Actions ▾`.
   - **Popover Sections**: Render only active sections in consistent order (`Lifecycle` / `Assignment` / `Review` / `Source`), driven by `routingPlan.actionsCol`.

---

### 3.3 Host Capability Parity (Workbench & Entity Detail Modal)

- Update `EntityDetailView.tsx` and `EntitySubtasksSection.tsx` to pass the same external-link and column-config props into `TaskOutlinerTable`:
  - `externalLinkRules`, `onSaveExternalLinkRules`
  - `resolveTaskExternalLinks`, `resolveCandidateExternalLink`, `onSaveTaskExternalLinks`
  - `actionsColumnConfig`, `statusColumnConfig` (defaulting to `DEFAULT_ACTIONS_COLUMN_CONFIG` / `DEFAULT_STATUS_COLUMN_CONFIG` or inheriting active view settings)
- Eliminate any divergence where a column capability works in Workbench but silently disappears in Modal.

---

## 4. Verification Gate (When Ready to Implement)

1. **Unit Tests (`apps/web/test/outlinerActionRouting.test.ts`)**:
   - Verify all column-visibility combinations (Default, Modal compact, Focus, All-Visible, `hideWhenColumnVisible: false`, `ownerOpsScope: auto | always | never`).
   - Verify `resolvePrimarySplitTrigger` priority across HumanTask, Owner, and Source (`0` / `1` / `N` links).
2. **Component Tests (`apps/web/test/actionSplitButton.test.tsx`)**:
   - Verify Modal default columns (`owner + status` visible, `source` hidden) render `Paste source` / `Open in <App>` in `Actions` without duplicating `Start`/`Suspend`.
   - Verify `Focus` preset renders Lifecycle + Assignment + Source sections cleanly.
3. **Standard Web Gate**:

   ```bash
   pnpm biome check apps/web/
   ./node_modules/.bin/tsc -p apps/web/tsconfig.json --noEmit
   ./apps/web/node_modules/.bin/vitest run --root apps/web
   ```
