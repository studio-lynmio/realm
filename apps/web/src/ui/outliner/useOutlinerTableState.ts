import type {
  ColumnOrderState,
  ColumnPinningState,
  ColumnSizingState,
  OnChangeFn,
  RowSelectionState,
  SortingState,
  Updater,
  VisibilityState,
} from "@tanstack/react-table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export const OUTLINER_COLUMN_SIZING_STORAGE_KEY =
  "realm.outlinerColumnSizing" as const;

export const TASK_STATUS_ORDER_ASC = [
  "created",
  "ready",
  "suspended_ready",
  "reserved",
  "suspended_reserved",
  "in_progress",
  "suspended_in_progress",
  "completed",
  "failed",
  "error",
  "obsolete",
  "exited",
] as const;

export const TASK_STATUS_ORDER_DESC = [
  "completed",
  "failed",
  "error",
  "in_progress",
  "suspended_in_progress",
  "reserved",
  "suspended_reserved",
  "ready",
  "suspended_ready",
  "created",
  "obsolete",
  "exited",
] as const;

const PRIORITY_WEIGHTS: Record<string, number> = {
  urgent: 5,
  high: 4,
  medium: 3,
  low: 2,
  none: 1,
};

/**
 * Domain comparator for task priority.
 * Order: urgent > high > medium > low > none.
 */
export function comparePriority(
  aPriority?: string | null,
  bPriority?: string | null,
  dir: "asc" | "desc" = "asc",
): number {
  const wA = aPriority ? (PRIORITY_WEIGHTS[aPriority] ?? 0) : 0;
  const wB = bPriority ? (PRIORITY_WEIGHTS[bPriority] ?? 0) : 0;
  const diff = wA - wB;
  return dir === "desc" ? -diff : diff;
}

/**
 * Domain comparator for task status using WS-HumanTask 1.1 progression order.
 */
export function compareTaskStatus(
  aStatus?: string | null,
  bStatus?: string | null,
  dir: "asc" | "desc" = "asc",
): number {
  const order = dir === "desc" ? TASK_STATUS_ORDER_DESC : TASK_STATUS_ORDER_ASC;
  const idxA = aStatus ? order.indexOf(aStatus as (typeof order)[number]) : -1;
  const idxB = bStatus ? order.indexOf(bStatus as (typeof order)[number]) : -1;

  const rankA = idxA === -1 ? 999 : idxA;
  const rankB = idxB === -1 ? 999 : idxB;

  return rankA - rankB;
}

/**
 * Domain comparator for dates (dueAt ?? plannedAt ?? deferUntil), nulls last.
 */
export function compareDates(
  aDate?: string | null,
  bDate?: string | null,
  dir: "asc" | "desc" = "asc",
): number {
  if (!aDate && !bDate) return 0;
  if (!aDate) return 1;
  if (!bDate) return -1;

  const timeA = new Date(aDate).getTime();
  const timeB = new Date(bDate).getTime();

  if (Number.isNaN(timeA) && Number.isNaN(timeB)) return 0;
  if (Number.isNaN(timeA)) return 1;
  if (Number.isNaN(timeB)) return -1;

  const diff = timeA - timeB;
  return dir === "desc" ? -diff : diff;
}

/**
 * Domain comparator for task owner display name, nulls last.
 */
export function compareOwner(
  aOwner?: string | null,
  bOwner?: string | null,
  dir: "asc" | "desc" = "asc",
): number {
  if (!aOwner && !bOwner) return 0;
  if (!aOwner) return 1;
  if (!bOwner) return -1;

  const diff = aOwner.localeCompare(bOwner);
  return dir === "desc" ? -diff : diff;
}

/**
 * Domain comparator for estimated hours, nulls last.
 */
export function compareEstimate(
  aHours?: number | null,
  bHours?: number | null,
  dir: "asc" | "desc" = "asc",
): number {
  if (aHours === null || aHours === undefined) {
    if (bHours === null || bHours === undefined) return 0;
    return 1;
  }
  if (bHours === null || bHours === undefined) {
    return -1;
  }

  const diff = aHours - bHours;
  return dir === "desc" ? -diff : diff;
}

function resolveUpdater<T>(updaterOrValue: Updater<T>, prev: T): T {
  return typeof updaterOrValue === "function"
    ? (updaterOrValue as (prev: T) => T)(prev)
    : updaterOrValue;
}

function loadPersistedSizing(
  storageKey: string | null | undefined,
): ColumnSizingState {
  if (!storageKey || typeof window === "undefined" || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function persistSizing(
  storageKey: string | null | undefined,
  sizing: ColumnSizingState,
): void {
  if (!storageKey || typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    if (Object.keys(sizing).length === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(sizing));
    }
  } catch {
    // ignore quota/storage errors
  }
}

export interface UseOutlinerTableStateOptions {
  visibleColumns?: readonly string[] | undefined;
  defaultColumnOrder?: readonly string[] | undefined;
  storageKey?: string | null | undefined;
  initialSorting?: SortingState | undefined;
  initialColumnPinning?: ColumnPinningState | undefined;
  onColumnOrderChange?: ((order: string[]) => void) | undefined;
  onColumnSizingChange?: ((sizing: ColumnSizingState) => void) | undefined;
  sizingResetRevision?: number | undefined;
}

export interface OutlinerTableStateResult {
  // Column Visibility
  columnVisibility: VisibilityState;
  setColumnVisibility: OnChangeFn<VisibilityState>;

  // Column Order & Reorder Helper
  columnOrder: ColumnOrderState;
  setColumnOrder: OnChangeFn<ColumnOrderState>;
  reorderColumns: (sourceColId: string, targetColId: string) => void;

  // Column Sizing & Double-Click Reset Helper
  columnSizing: ColumnSizingState;
  setColumnSizing: OnChangeFn<ColumnSizingState>;
  resetColumnSizing: (columnId?: string) => void;

  // Column Pinning
  columnPinning: ColumnPinningState;
  setColumnPinning: OnChangeFn<ColumnPinningState>;

  // Sorting
  sorting: SortingState;
  setSorting: OnChangeFn<SortingState>;
  cycleColumnSort: (columnId: string, multiSort?: boolean) => void;

  // Live Toolbar Search (Global Filter)
  globalFilter: string;
  setGlobalFilter: (query: string) => void;

  // Row Selection & Batch Helpers
  rowSelection: RowSelectionState;
  setRowSelection: OnChangeFn<RowSelectionState>;
  selectedIds: string[];
  isRowSelected: (id: string) => boolean;
  toggleRowSelection: (id: string, select?: boolean) => void;
  clearSelection: () => void;
  selectRange: (
    fromId: string,
    toId: string,
    allVisibleIds: readonly string[],
  ) => void;
  toggleGroupSelection: (
    groupTaskIds: readonly string[],
    select?: boolean,
  ) => void;
  isGroupFullySelected: (groupTaskIds: readonly string[]) => boolean;
  isGroupPartiallySelected: (groupTaskIds: readonly string[]) => boolean;
}

export const DEFAULT_OUTLINER_COLUMN_ORDER: readonly string[] = [
  "name",
  "owner",
  "status",
  "priority",
  "dates",
  "estimate",
  "source",
  "actions",
] as const;

export function useOutlinerTableState(
  options: UseOutlinerTableStateOptions = {},
): OutlinerTableStateResult {
  const {
    visibleColumns,
    defaultColumnOrder = DEFAULT_OUTLINER_COLUMN_ORDER,
    storageKey = OUTLINER_COLUMN_SIZING_STORAGE_KEY,
    initialSorting = [],
    initialColumnPinning = { left: ["name"], right: [] },
    onColumnOrderChange,
    onColumnSizingChange,
    sizingResetRevision,
  } = options;

  // 1. Column Visibility: derived from visibleColumns, name pinned non-hideable
  const columnVisibility = useMemo<VisibilityState>(() => {
    if (!visibleColumns) {
      return { name: true };
    }
    const visibleSet = new Set(visibleColumns);
    const vis: VisibilityState = { name: true };
    for (const col of defaultColumnOrder) {
      if (col === "name") continue;
      vis[col] = visibleSet.has(col);
    }
    for (const col of visibleColumns) {
      vis[col] = true;
    }
    return vis;
  }, [visibleColumns, defaultColumnOrder]);

  const setColumnVisibility: OnChangeFn<VisibilityState> = useCallback(
    (_updater) => {
      // Column visibility in outliner is driven declaratively by visibleColumns
    },
    [],
  );

  // 2. Column Order & Reorder Helper
  const [columnOrder, setColumnOrderState] = useState<ColumnOrderState>(() => [
    ...defaultColumnOrder,
  ]);

  const setColumnOrder: OnChangeFn<ColumnOrderState> = useCallback(
    (updater) => {
      setColumnOrderState((prev) => {
        const next = resolveUpdater(updater, prev);
        onColumnOrderChange?.(next);
        return next;
      });
    },
    [onColumnOrderChange],
  );

  const reorderColumns = useCallback(
    (sourceColId: string, targetColId: string) => {
      if (sourceColId === targetColId) return;
      setColumnOrderState((prev) => {
        const newOrder = [...prev];
        const sourceIdx = newOrder.indexOf(sourceColId);
        const targetIdx = newOrder.indexOf(targetColId);
        if (sourceIdx === -1 || targetIdx === -1) return prev;

        newOrder.splice(sourceIdx, 1);
        newOrder.splice(targetIdx, 0, sourceColId);
        onColumnOrderChange?.(newOrder);
        return newOrder;
      });
    },
    [onColumnOrderChange],
  );

  // 3. Column Sizing (persisted to localStorage)
  const [columnSizing, setColumnSizingState] = useState<ColumnSizingState>(() =>
    loadPersistedSizing(storageKey),
  );

  const initialMountRef = useRef(true);
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    if (sizingResetRevision !== undefined) {
      setColumnSizingState({});
      if (storageKey && typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(storageKey);
      }
    }
  }, [sizingResetRevision, storageKey]);

  useEffect(() => {
    if (storageKey) {
      persistSizing(storageKey, columnSizing);
    }
  }, [storageKey, columnSizing]);

  const setColumnSizing: OnChangeFn<ColumnSizingState> = useCallback(
    (updater) => {
      setColumnSizingState((prev) => {
        const next = resolveUpdater(updater, prev);
        onColumnSizingChange?.(next);
        return next;
      });
    },
    [onColumnSizingChange],
  );

  const resetColumnSizing = useCallback((columnId?: string) => {
    setColumnSizingState((prev) => {
      if (columnId) {
        if (!(columnId in prev)) return prev;
        const next = { ...prev };
        delete next[columnId];
        return next;
      }
      return {};
    });
  }, []);

  // 4. Column Pinning (default: { left: ["name"], right: [] })
  const [columnPinning, setColumnPinningState] =
    useState<ColumnPinningState>(initialColumnPinning);

  const setColumnPinning: OnChangeFn<ColumnPinningState> = useCallback(
    (updater) => {
      setColumnPinningState((prev) => resolveUpdater(updater, prev));
    },
    [],
  );

  // 5. Sorting (Multi-sort enabled)
  const [sorting, setSortingState] = useState<SortingState>(initialSorting);

  const setSorting: OnChangeFn<SortingState> = useCallback((updater) => {
    setSortingState((prev) => resolveUpdater(updater, prev));
  }, []);

  const cycleColumnSort = useCallback((columnId: string, multiSort = false) => {
    setSortingState((prev) => {
      const existingIdx = prev.findIndex((s) => s.id === columnId);
      const existing = existingIdx !== -1 ? prev[existingIdx] : null;

      if (!existing) {
        const nextItem = { id: columnId, desc: false };
        return multiSort ? [...prev, nextItem] : [nextItem];
      }

      if (!existing.desc) {
        const updated = { id: columnId, desc: true };
        if (multiSort) {
          const next = [...prev];
          next[existingIdx] = updated;
          return next;
        }
        return [updated];
      }

      // desc -> clear
      if (multiSort) {
        return prev.filter((s) => s.id !== columnId);
      }
      return [];
    });
  }, []);

  // 6. Live Toolbar Search (Global Filter)
  const [globalFilter, setGlobalFilter] = useState<string>("");

  // 7. Row Selection & Range / Group Helpers
  const [rowSelection, setRowSelectionState] = useState<RowSelectionState>({});

  const setRowSelection: OnChangeFn<RowSelectionState> = useCallback(
    (updater) => {
      setRowSelectionState((prev) => resolveUpdater(updater, prev));
    },
    [],
  );

  const selectedIds = useMemo(() => {
    return Object.keys(rowSelection).filter((id) => rowSelection[id]);
  }, [rowSelection]);

  const isRowSelected = useCallback(
    (id: string) => Boolean(rowSelection[id]),
    [rowSelection],
  );

  const toggleRowSelection = useCallback((id: string, select?: boolean) => {
    setRowSelectionState((prev) => {
      const current = Boolean(prev[id]);
      const nextVal = select !== undefined ? select : !current;
      if (nextVal) {
        return { ...prev, [id]: true };
      }
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setRowSelectionState({});
  }, []);

  const selectRange = useCallback(
    (fromId: string, toId: string, allVisibleIds: readonly string[]) => {
      const idxA = allVisibleIds.indexOf(fromId);
      const idxB = allVisibleIds.indexOf(toId);
      if (idxA === -1 || idxB === -1) return;

      const start = Math.min(idxA, idxB);
      const end = Math.max(idxA, idxB);
      const rangeIds = allVisibleIds.slice(start, end + 1);

      setRowSelectionState((prev) => {
        const next = { ...prev };
        for (const id of rangeIds) {
          next[id] = true;
        }
        return next;
      });
    },
    [],
  );

  const toggleGroupSelection = useCallback(
    (groupTaskIds: readonly string[], select?: boolean) => {
      if (groupTaskIds.length === 0) return;

      setRowSelectionState((prev) => {
        const next = { ...prev };
        const allSelected = groupTaskIds.every((id) => Boolean(prev[id]));
        const shouldSelect = select !== undefined ? select : !allSelected;

        for (const id of groupTaskIds) {
          if (shouldSelect) {
            next[id] = true;
          } else {
            delete next[id];
          }
        }
        return next;
      });
    },
    [],
  );

  const isGroupFullySelected = useCallback(
    (groupTaskIds: readonly string[]) => {
      if (groupTaskIds.length === 0) return false;
      return groupTaskIds.every((id) => Boolean(rowSelection[id]));
    },
    [rowSelection],
  );

  const isGroupPartiallySelected = useCallback(
    (groupTaskIds: readonly string[]) => {
      if (groupTaskIds.length === 0) return false;
      const count = groupTaskIds.filter((id) =>
        Boolean(rowSelection[id]),
      ).length;
      return count > 0 && count < groupTaskIds.length;
    },
    [rowSelection],
  );

  return {
    columnVisibility,
    setColumnVisibility,
    columnOrder,
    setColumnOrder,
    reorderColumns,
    columnSizing,
    setColumnSizing,
    resetColumnSizing,
    columnPinning,
    setColumnPinning,
    sorting,
    setSorting,
    cycleColumnSort,
    globalFilter,
    setGlobalFilter,
    rowSelection,
    setRowSelection,
    selectedIds,
    isRowSelected,
    toggleRowSelection,
    clearSelection,
    selectRange,
    toggleGroupSelection,
    isGroupFullySelected,
    isGroupPartiallySelected,
  };
}
