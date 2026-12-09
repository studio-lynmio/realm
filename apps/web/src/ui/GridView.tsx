import {
  Grid,
  type IApi,
  type IColumnConfig,
  type IRow,
} from "@svar-ui/react-grid";
import "@svar-ui/react-grid/style.css";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { SvarThemeBridge } from "./SvarThemeBridge";

export interface GridColumnDef {
  id: string;
  header: string;
  width?: number;
  flexgrow?: number;
  sort?: boolean;
  editable?: boolean;
  editorType?: "text" | "combo" | "richselect";
  options?: ReadonlyArray<{ id: string; label: string }>;
}

export interface GridViewProps<TRow extends Record<string, unknown>> {
  rows: readonly TRow[];
  columns: readonly GridColumnDef[];
  selectedIds?: ReadonlySet<string> | undefined;
  onSelectionChange?: ((selectedIds: string[]) => void) | undefined;
  onRowClick?: ((row: TRow) => void) | undefined;
  onOpenRowDetail?: ((row: TRow) => void) | undefined;
  onRowContextMenu?: ((row: TRow, event: React.MouseEvent) => void) | undefined;
  onCellUpdate?:
    | ((rowId: string, columnId: string, value: unknown) => void)
    | undefined;
  undoRevision?: number | undefined;
}

export function GridView<TRow extends Record<string, unknown>>({
  rows,
  columns,
  selectedIds,
  onSelectionChange,
  onRowClick,
  onOpenRowDetail,
  onRowContextMenu,
  onCellUpdate,
  undoRevision,
}: GridViewProps<TRow>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<IApi | null>(null);

  const onRowClickRef = useRef(onRowClick);
  onRowClickRef.current = onRowClick;

  const onOpenRowDetailRef = useRef(onOpenRowDetail);
  onOpenRowDetailRef.current = onOpenRowDetail;

  const onRowContextMenuRef = useRef(onRowContextMenu);
  onRowContextMenuRef.current = onRowContextMenu;

  const onSelectionChangeRef = useRef(onSelectionChange);
  onSelectionChangeRef.current = onSelectionChange;

  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const onCellUpdateRef = useRef(onCellUpdate);
  onCellUpdateRef.current = onCellUpdate;

  const rowByIdRef = useRef<Map<string, TRow>>(new Map());
  rowByIdRef.current = useMemo(() => {
    const map = new Map<string, TRow>();
    for (const row of rows) {
      const id = String(row.id ?? "");
      if (id) {
        map.set(id, row);
      }
    }
    return map;
  }, [rows]);

  const svarColumns = useMemo<IColumnConfig[]>(
    () =>
      columns.map((col) => {
        const mapped: IColumnConfig = {
          id: col.id,
          header: col.header,
          sort: col.sort ?? true,
          resize: true,
        };
        if (col.width !== undefined) {
          mapped.width = col.width;
        }
        if (col.flexgrow !== undefined) {
          mapped.flexgrow = col.flexgrow;
        }
        if (col.editable) {
          mapped.editor = col.editorType ?? "text";
          if (col.options) {
            mapped.options = col.options.map((opt) => ({
              id: opt.id,
              label: opt.label,
            }));
          }
        }
        return mapped;
      }),
    [columns],
  );

  const svarRows = useMemo<IRow[]>(
    () => rows.map((row) => ({ ...row }) as IRow),
    [rows],
  );

  const handleInit = useCallback((api: IApi) => {
    apiRef.current = api;

    if (selectedIdsRef.current && selectedIdsRef.current.size > 0) {
      const dataStore = (
        api as {
          getStores?: () => { data?: { setState?: (st: unknown) => void } };
        }
      ).getStores?.()?.data;
      if (dataStore && typeof dataStore.setState === "function") {
        dataStore.setState({
          selectedRows: Array.from(selectedIdsRef.current),
        });
      } else {
        for (const id of selectedIdsRef.current) {
          void api.exec("select-row", { id, toggle: true, mode: true });
        }
      }
    }

    api.on("select-row", (ev) => {
      if (onRowClickRef.current) {
        const matched = rowByIdRef.current.get(String(ev.id));
        if (matched) {
          onRowClickRef.current(matched);
        }
      }
      if (onSelectionChangeRef.current) {
        queueMicrotask(() => {
          if (!apiRef.current || !onSelectionChangeRef.current) return;
          const currentSelected = (
            apiRef.current.getState().selectedRows ?? []
          ).map(String);
          onSelectionChangeRef.current(
            currentSelected.length > 0 ? currentSelected : [String(ev.id)],
          );
        });
      }
    });

    api.on("update-cell", (ev) => {
      if (!onCellUpdateRef.current) {
        return;
      }
      onCellUpdateRef.current(String(ev.id), String(ev.column), ev.value);
    });
  }, []);

  useEffect(() => {
    if (!apiRef.current || !selectedIds) return;
    const currentSelected = (apiRef.current.getState().selectedRows ?? []).map(
      String,
    );
    const currentSet = new Set(currentSelected);
    let changed = currentSet.size !== selectedIds.size;
    if (!changed) {
      for (const id of selectedIds) {
        if (!currentSet.has(id)) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      const dataStore = (
        apiRef.current as {
          getStores?: () => { data?: { setState?: (st: unknown) => void } };
        }
      ).getStores?.()?.data;
      if (dataStore && typeof dataStore.setState === "function") {
        dataStore.setState({ selectedRows: Array.from(selectedIds) });
      } else {
        for (const id of selectedIds) {
          void apiRef.current.exec("select-row", {
            id,
            toggle: true,
            mode: true,
          });
        }
      }
    }
  }, [selectedIds]);

  useEffect(() => {
    if (undoRevision === undefined) return;
    if (apiRef.current) {
      apiRef.current.exec("close-editor", { ignore: true });
    }
    const activeEditor = containerRef.current?.querySelector<HTMLElement>(
      ".wx-cell-editor, .wx-editor, input, textarea",
    );
    activeEditor?.blur();
  }, [undoRevision]);

  const editableColumnIds = useMemo(() => {
    const set = new Set<string>();
    for (const col of columns) {
      if (col.editable || col.editorType) {
        set.add(col.id);
      }
    }
    return set;
  }, [columns]);

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          ".wx-cell-editor, .wx-editor, input, textarea, select, .wx-checkbox, [data-action]",
        )
      ) {
        return;
      }
      const cellEl = target?.closest<HTMLElement>(".wx-cell, [data-col-id]");
      if (cellEl) {
        const colId = cellEl.getAttribute("data-col-id");
        if (colId && editableColumnIds.has(colId)) {
          return;
        }
      }
      const rowEl = target?.closest<HTMLElement>(".wx-row, [data-id]");
      if (!rowEl) return;
      if (cellEl) {
        const cells = Array.from(rowEl.querySelectorAll(".wx-cell"));
        const cellIndex = cells.indexOf(cellEl);
        if (cellIndex >= 0 && cellIndex < columns.length) {
          const col = columns[cellIndex];
          if (col && (col.editable || col.editorType)) {
            return;
          }
        }
      }
      const rowId = rowEl.getAttribute("data-id");
      if (!rowId) return;
      const matched = rowByIdRef.current.get(rowId);
      if (matched && onOpenRowDetailRef.current) {
        onOpenRowDetailRef.current(matched);
      }
    },
    [columns, editableColumnIds],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(".wx-cell-editor, .wx-editor, input, textarea, select")
      ) {
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        const selected = apiRef.current?.getState().selectedRows;
        const targetId =
          selected && selected.length > 0 ? String(selected[0]) : null;
        if (targetId) {
          const matched = rowByIdRef.current.get(targetId);
          if (matched && onOpenRowDetailRef.current) {
            e.preventDefault();
            onOpenRowDetailRef.current(matched);
          }
        }
      }
    },
    [],
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const rowEl = target?.closest<HTMLElement>(".wx-row, [data-id]");
      if (!rowEl) {
        // Blank space clicked below or outside rows -> allow bubbling to CanvasContextMenu
        return;
      }
      const rowId = rowEl.getAttribute("data-id");
      if (!rowId) return;
      const matched = rowByIdRef.current.get(rowId);
      if (!matched) return;

      e.preventDefault();
      e.stopPropagation();

      if (apiRef.current) {
        const currentSelected = (
          apiRef.current.getState().selectedRows ?? []
        ).map(String);
        if (!currentSelected.includes(rowId)) {
          void apiRef.current.exec("select-row", { id: rowId });
          if (onSelectionChangeRef.current) {
            onSelectionChangeRef.current([rowId]);
          }
        }
      }

      if (onRowContextMenuRef.current) {
        onRowContextMenuRef.current(matched, e);
      }
    },
    [],
  );

  return (
    <SvarThemeBridge
      data-testid="svar-grid-view"
      style={{
        height: "100%",
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <section
        ref={containerRef}
        aria-label="Data Grid"
        data-testid="grid-container"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: grid container section needs keyboard focus for shortcuts
        tabIndex={0}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleKeyDown}
        onContextMenu={handleContextMenu}
        style={{
          width: "100%",
          height: "100%",
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          outline: "none",
        }}
      >
        <Grid
          data={svarRows}
          columns={svarColumns}
          select
          multiselect
          init={handleInit}
        />
      </section>
    </SvarThemeBridge>
  );
}
