# 009 — Task Outliner TanStack Table v8 Engine Upgrade

- **Status**: Draft (Ready for Implementation after Spec 008)
- **Date**: 2026-12-09
- **Dependencies**:
  - `docs/specs/006-ws-humantask-lifecycle-and-review-loop.md`
  - `docs/specs/008-task-filter-engine-and-view-presets.md`
  - `@tanstack/react-table` `^8.21.3` (already installed in `apps/web/package.json`)
- **Scope**: Task Outliner (`TaskOutlinerTable.tsx`, `OutlinerGroupTable.tsx`, `outlinerColumns.tsx`, `OutlinerRow.tsx`, `outlinerTypes.ts`, `ViewTopBar.tsx`, `WorkbenchPage.tsx`). Explicitly **out of scope**: legacy `Grid` view and pagination (`getPaginationRowModel` is NOT used).

---

## 1. Motivation & Architectural Direction

`OutlinerGroupTable.tsx` currently uses only `getCoreRowModel()` and `getExpandedRowModel()` from `@tanstack/react-table` v8, while manually implementing column visibility (`columns.filter` + repeated `isColVisible`), hardcoded column order, static header `<th>` markup in `TaskOutlinerTable.tsx`, ad-hoc `selectedTaskIds` sets, and a disabled `🔍 Search (Coming soon)` button in `ViewTopBar.tsx`.

This specification upgrades the Task Outliner to leverage `@tanstack/react-table` v8's headless feature set while preserving the Outliner's multi-group DnD, inline composers, and **dual-mode left-gutter alignment geometry**.

### Architecture Decision: Shared Controlled State Over Multi-Group Tables (Not Single `getGroupedRowModel`)

Keep `OutlinerGroupTable` per group rather than flattening into a single `getGroupedRowModel()` `<table>`:

- `OutlinerGroupHeader` provides `@dnd-kit` droppable status-transition targets, independent collapse state, `gap: 20px` visual separation, and per-group `+ Add Task` (`InlineTaskComposer`) footers.
- Instead of duplicating column definitions and visibility checks between `TaskOutlinerTable`'s sticky `<thead>` and each `OutlinerGroupTable`, lift a **single shared TanStack table state** (`columnVisibility`, `columnOrder`, `columnSizing`, `columnPinning`, `sorting`, `globalFilter`, `rowSelection`) to `TaskOutlinerTable` (or a shared `useOutlinerTableState` hook) and drive both the sticky header and every `OutlinerGroupTable` from the exact same column definitions and `getVisibleLeafColumns()` order.

---

## 2. Critical Geometry Contract: Dual-Mode Gutter & Negative-Margin Alignment

**Every feature in this spec (`columnSizing`, `columnPinning`, `columnOrder`, `rowSelection`, horizontal scrolling) MUST preserve the two existing left-edge alignment modes verbatim:**

| Constant / Helper (`outlinerTypes.ts`) | Value                                                         |
| :------------------------------------- | :------------------------------------------------------------ |
| `OUTLINER_GUTTER_WIDTH`                | `38px` (drag handle + row checkbox)                           |
| `OUTLINER_CARET_WIDTH`                 | `22px`                                                        |
| `getOutlinerGlyphOffset(compact)`      | `22 + (compact ? 6 : 8)` → `28px` (compact) / `30px` (normal) |

### Mode A — Main Workbench Outliner (`alignGlyphToCss` provided → `insetGutter = false`)

- The outer wrapper shifts left by `marginLeft: calc(${alignGlyphToCss} - ${glyphOffset}px)` so each row's `StatusGlyph` aligns vertically with the page header / breadcrumb / `ViewTopBar` left rail.
- The `38px` drag handle + checkbox gutter hangs **outside** the `name` cell via negative absolute positioning:
  `position: absolute; left: -38px; width: 38px; top: 0;`
- `<th>Task</th>` uses `paddingLeft: glyphOffset` (`gutterOffset = 0`).
- `OutlinerGroupHeader` uses `leftInset = 0`.
- Tree guide lines and inline description notes use `inlineGutterWidth = 0`.

### Mode B — Modal / `EntityDetailView` / Drawer / Subtasks (`alignGlyphToCss` omitted → `insetGutter = true`)

- There is no outer page margin for negative overflow to hang into.
- The `38px` drag handle + checkbox gutter renders **inline inside the `name` cell** (`flexShrink: 0; width: 38px`).
- `<th>Task</th>` uses `paddingLeft: 38 + glyphOffset`.
- `OutlinerGroupHeader` uses `leftInset = 38`.
- Tree guide lines (`row.depth > 0`) and inline description notes both add `inlineGutterWidth = 38`.

### Horizontal Scroll, `columnPinning` & Cell Containment Rules (Mandatory)

CSS `overflow-x: auto` clips any descendant positioned at `left: -38px`. Therefore:

1. When `insetGutter === false` (Main Workbench Outliner), if horizontal scrolling is active (because total column widths exceed viewport width), the scroll container MUST reserve a `38px` left bleed buffer (`paddingLeft: OUTLINER_GUTTER_WIDTH`, compensated by `marginLeft: calc(${alignGlyphToCss} - ${glyphOffset + OUTLINER_GUTTER_WIDTH}px)` on the outer wrapper) so the negative-margin drag handle and checkbox are **never clipped** and remain visually anchored at the exact same `StatusGlyph` rail.
2. When `name` is pinned left (`columnPinning: { left: ["name"] }`), the pinned `<th>` / `<td>` uses `position: sticky; left: 0; zIndex: 2` with an opaque background matching the surface (`#0c0c0c` / `#111111` / hover `#181818`), and in `insetGutter === false` mode the sticky `left` offset accounts for the `38px` bleed buffer (`left: OUTLINER_GUTTER_WIDTH`) so the overhanging gutter scrolls cleanly without overlapping scrolled-under columns.
3. **Strict Cell Overflow, Flush Cell Geometry & Ellipsis Containment (No Cell-Inside-Cell / No Excel-Style Bleeding)**:
   - Under `table-layout: fixed`, every non-`name` side column `<td>` (`owner`, `status`, `priority`, `dates`, `estimate`, `source`) MUST enforce `padding: 0`, `vertical-align: top`, and `overflow: hidden` — no double-padded rounded box nested inside a padded `<td>` (so icons/avatars have full breathing room, e.g. `24px` circular owner avatar / `18px` unassigned icon).
   - Every side-cell trigger (`.realm-cell-trigger`, `TaskOwnerActionDropdown`, priority/date/source labels) MUST sit flush inside its `<td>` (`width: 100%; min-height: 42px` normal / `36px` compact, matching the `name` cell's `36px + 3px*2` / `32px + 2px*2` single-line height; `padding: 0 8px`; `border-radius: 0`; `max-width: 100%; min-width: 0; overflow: hidden`), and plain-text side cells (`td.realm-outliner-cell > span`, e.g. `estimate`) share the exact same `min-height` and vertical centering, with `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` on inner text `<span>`s.
   - Only the `name` `<td>` retains its normal vertical padding (`paddingLeft: 0`) and full-row inline description layout (never disturbed by side-cell flush styling), and in Mode A (`insetGutter === false`) retains `overflow: visible` for its `left: -38px` gutter while its inner title container still truncates cleanly with `min-width: 0; overflow: hidden; text-overflow: ellipsis`.
4. **Generous `name` Column Floor in Narrow Containers (Modal / Drawer Subtasks)**:
   - The `name` column MUST enforce a generous minimum width (`minWidth: 360px` in Workbench, `minWidth: 320px` in compact Modal/Drawer Subtasks) instead of shrinking to squeeze all `default` columns into a narrow modal.
   - When `name` + `default` side columns exceed the modal/container width, side columns scroll horizontally cleanly under the pinned `name` column while keeping `EntitySubtasksSection`'s `alignGlyphToCss="var(--detail-content-indent)"` alignment intact.
5. Both Mode A (`WorkbenchPage` and `EntitySubtasksSection` with `alignGlyphToCss`) and Mode B (embedded tables without `alignGlyphToCss`) MUST be visually verified after any change to `<colgroup>`, `<thead>`, or `outlinerColumns.tsx`.

---

## 3. P0 Capabilities

### 3.1 Controlled Column State, Resize, Drag-to-Reorder & Pinning

Replace manual `columns.filter(...)` and hardcoded `<col>` / `<th>` markup with TanStack Table controlled state:

1. **`columnVisibility` (`VisibilityState`)**:
   - Derived from the active Column Preset / `visibleColumns`; pinned `name` column sets `enableHiding: false`.
   - `TaskOutlinerTable` header and every `OutlinerGroupTable` iterate `table.getVisibleLeafColumns()` to emit matching `<colgroup>` `<col>` tags and `<th>` / `<td>` cells.
2. **`columnOrder` (`ColumnOrderState`) + Header Drag-to-Reorder (Custom Mode Only)**:
   - In `Custom` mode (`enableColumnCustomization = true`), users can drag non-pinned column headers (`owner`, `status`, `priority`, `dates`, `estimate`, `source`) horizontally to reorder columns. Built-in presets keep deterministic preset column order without drag handles.
   - Reordering updates `columnOrder` live and feeds into the `Columns` preset dirty/update flow defined in Spec 008 §6.4 (`Update "<Preset Name>"` / `+ New column preset…` persists both visibility and order).
3. **`columnSizing` (`ColumnSizingState`) + Drag-to-Resize (Custom Mode Only)**:
   - Built-in presets rely on crisp auto-computed column widths (`computeOutlinerColumnWidths`, defaulting `owner` to `56px` / `52px` compact whenever `ownerDisplayMode !== "avatar_name"`) with **no manual resize handles**; manual `columnResizeMode: "onChange"` drag handles are enabled **only** in `Custom` mode (`enableColumnCustomization = true`).
   - `name` remains fluid with a generous floor (`width: auto`, `minWidth: 360px` workbench / `320px` compact modal) so task titles never get crushed when all `default` columns are shown.
   - In `Custom` mode, dragging a header's right resize handle updates `columnSizing` smoothly across the sticky header and all group tables simultaneously; double-clicking resets that column back to its auto-computed width (`localStorage` key `realm.outlinerColumnSizing`).
4. **`columnPinning` (`ColumnPinningState`)**:
   - Default `{ left: ["name"], right: [] }` so when optional columns (`code`, `estimate`, `suspendUntil`, `source`, etc.) cause horizontal overflow, `Task` stays pinned on the left without clipping the negative-margin gutter (§2).

### 3.2 Column Header Sorting & Multi-Sort (`getSortedRowModel`)

1. Enable `getSortedRowModel()` with controlled `sorting: SortingState` (`enableMultiSort: true`, `Shift + Click` for secondary sort).
2. Clicking any sortable column header (`name`, `owner`, `status`, `priority`, `dates`, `estimate`) cycles `asc → desc → none` (clearing back to `manual` `sortOrder`).
3. **Tree-Preserving Sort**: Sorting operates on sibling nodes at each level of the `PART_OF` hierarchy (`subRows` stay attached under their parent task).
4. **Custom Domain Comparators**:
   - `priority`: `urgent > high > medium > low > none`
   - `status`: WS-HumanTask 1.1 lifecycle progression order (`TASK_STATUS_ORDER_ASC` / `DESC`)
   - `dates`: earliest active deadline (`dueAt ?? plannedAt ?? deferUntil`), nulls last
   - `owner`: participant display name (`localeCompare`), unclaimed (`null`) last
   - `estimate`: numeric `estimatedHours`, nulls last
5. Sync single-column header sorting cleanly with `ViewOptions.sortBy` / `sortDir` when applicable, while allowing richer multi-column `sorting` state in the Outliner.

### 3.3 Live Toolbar Search (`globalFilter` + `getFilteredRowModel`)

1. Enable the currently disabled `🔍 Search` button in `ViewTopBar.tsx` (expanding into an inline compact dark `<Input>` on click or keyboard shortcut `/`, clearing on `Esc`).
2. Wire TanStack `getFilteredRowModel()` with `globalFilter` and `filterFromLeafRows: true`:
   - Runs **on top of** Spec 008's structured `react-querybuilder` filter output (zero conflict between structured filters and quick search).
   - Matches case-insensitively across `task.code`, `task.name`, `task.description`, owner display name, context label(s), and `task.faultName`.
   - Because `filterFromLeafRows: true`, matching a subtask automatically keeps its ancestor chain visible and temporarily expands matching branches.
   - Empty groups after search are hidden automatically; show a clear `"No tasks match '<query>'"` empty state with a 1-click `Clear search` button.

---

## 4. P1 Capabilities

### 4.1 Unified `rowSelection` & Floating Batch Action Bar

1. Replace the ad-hoc external `selectedTaskIds` set with TanStack `rowSelection: RowSelectionState` (`enableRowSelection: true`, `enableSubRowSelection: false` by default so selecting a parent does not silently mutate subtasks unless explicitly chosen).
2. **Interaction Upgrades**:
   - `Shift + Click` on a row checkbox selects the contiguous visible range within the outliner.
   - Hovering or clicking a group header exposes a group-level select-all checkbox (indeterminate when partially selected) aligned to the exact `OUTLINER_GUTTER_WIDTH` rail (§2).
3. **Floating Batch Action Bar**:
   - Appears at the bottom-center of the workbench viewport whenever `selectedCount > 0` (`X selected` + `Clear` / `Esc`).
   - Supported batch actions:
     - **Priority**: set priority across all selected tasks.
     - **Schedule**: batch set `deferUntil` / `dueAt`.
     - **Context**: assign or move to a Context.
     - **WS-HumanTask Operations**: compute the **intersection** of legal operations across all selected tasks via `getAvailableTaskOperations` (e.g., if all selected are `ready` and user is Potential Owner, show `Claim` / `Start` / `Suspend`; if all selected are `in_progress` and user is Actual Owner, show `Complete` / `Suspend` / `Stop` / `Release`).
     - **Archive / Delete**: batch archive or soft-delete with confirmation.

### 4.2 Group Header / Column Rollup Aggregations

1. Use column-level rollup helpers (aligned with TanStack `aggregationFn` conventions) to display compact summary metrics in `OutlinerGroupHeader` (or optional group footer row):
   - **Task count** (existing) + **completed/remaining ratio** when viewing mixed states (e.g. `Organize` preset).
   - **Total `Estimate` hours** (e.g., `14.5h`) summed across visible tasks in the group whenever the `Estimate` column is visible or any task in the group has `estimatedHours`.

---

## 5. P2 Capability (On-Demand)

### 5.1 Virtualized Rendering (`@tanstack/react-virtual`)

- Only activate when total rendered rows across visible groups exceed a threshold (e.g. `> 200` rows) to avoid unnecessary DOM complexity on small studio contexts.
- Preserves continuous scrolling without pagination, while keeping `OutlinerGroupHeader` sticky and `@dnd-kit` drag-and-drop functional.

---

## 6. Implementation Waves & Verification Plan

### Wave 1 — Shared Column Engine, Dual-Mode Alignment, Resize, Reorder & Pinning (`P0`)

- Extract `useOutlinerTableState` hook in `apps/web/src/ui/outliner/` managing `columnVisibility`, `columnOrder`, `columnSizing`, `columnPinning`, `sorting`, and `globalFilter`.
- Refactor `TaskOutlinerTable.tsx` sticky header and `OutlinerGroupTable.tsx` to render `<colgroup>` and cells strictly from `table.getVisibleLeafColumns()`.
- Implement the §2 `38px` bleed-buffer scroll wrapper so `insetGutter = false` (Workbench) never clips negative-margin drag handles/checkboxes, and verify `insetGutter = true` (Modal / `EntityDetailView`) alignment.
- Pass `getTaskOwnerLabel` into `computeOutlinerColumnWidths`, enforce strict side-cell `overflow: hidden` + `text-overflow: ellipsis` containment (zero Excel-style cross-cell bleeding), add drag-to-resize handles (double-click to reset), and header drag-to-reorder synced with Column Presets.

### Wave 2 — Header Sorting & Live Toolbar Search (`P0`)

- Enable `getSortedRowModel()` with domain comparators (`priority`, `status`, `dates`, `owner`, `estimate`) and `Shift + Click` multi-sort indicators in `TaskOutlinerTable` headers.
- Activate `🔍 Search` in `ViewTopBar.tsx` (`/` shortcut, `Esc` to clear) wired to TanStack `globalFilter` + `getFilteredRowModel()` (`filterFromLeafRows: true`).

### Wave 3 — Unified `rowSelection`, Batch Action Bar & Group Rollups (`P1`)

- Migrate `selectedTaskIds` to TanStack `rowSelection` with `Shift + Click` range select and group header select-all.
- Add `apps/web/src/ui/outliner/OutlinerBatchActionBar.tsx` (Priority, Dates, Context, Archive/Delete, and intersected WS-HumanTask operations).
- Add `Estimate` hour rollups to `OutlinerGroupHeader`.

### Verification

- Unit tests for domain sort comparators, `filterFromLeafRows` tree search, intersected WS-HumanTask batch operations, and `columnSizing`/`columnOrder` persistence.
- Visual regression check in both **Main Workbench Outliner (`insetGutter = false`)** and **Entity Detail / Modal (`insetGutter = true`)** across horizontal scroll, column resize, and multi-select states.
- Run:
  - `pnpm --filter @realm/web check:layers`
  - `pnpm --filter @realm/web test`
  - `pnpm verify`
