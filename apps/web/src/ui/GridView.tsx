import {
  Grid,
  WillowDark as GridWillowDark,
  type IApi,
  type IColumnConfig,
  type IRow,
} from "@svar-ui/react-grid";
import "@svar-ui/react-grid/style.css";
import { useCallback, useMemo, useRef } from "react";
import { SvarThemeBridge } from "./SvarThemeBridge";

export interface GridColumnDef {
  id: string;
  header: string;
  width?: number;
  flexgrow?: number;
  sort?: boolean;
  editable?: boolean;
}

export interface GridViewProps<TRow extends Record<string, unknown>> {
  rows: readonly TRow[];
  columns: readonly GridColumnDef[];
  onRowClick?: (row: TRow) => void;
  onCellUpdate?: (rowId: string, columnId: string, value: unknown) => void;
}

export function GridView<TRow extends Record<string, unknown>>({
  rows,
  columns,
  onRowClick,
  onCellUpdate,
}: GridViewProps<TRow>) {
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
          mapped.editor = "text";
        }
        return mapped;
      }),
    [columns],
  );

  const svarRows = useMemo<IRow[]>(
    () => rows.map((row) => ({ ...row }) as IRow),
    [rows],
  );

  const handleInit = useCallback(
    (api: IApi) => {
      api.on("select-row", (ev) => {
        if (!onRowClick) {
          return;
        }
        const matched = rowByIdRef.current.get(String(ev.id));
        if (matched) {
          onRowClick(matched);
        }
      });

      api.on("update-cell", (ev) => {
        if (!onCellUpdate) {
          return;
        }
        onCellUpdate(String(ev.id), String(ev.column), ev.value);
      });
    },
    [onRowClick, onCellUpdate],
  );

  return (
    <SvarThemeBridge data-testid="svar-grid-view">
      <GridWillowDark fonts={false}>
        <div style={{ width: "100%", height: 480 }}>
          <Grid
            data={svarRows}
            columns={svarColumns}
            select
            init={handleInit}
          />
        </div>
      </GridWillowDark>
    </SvarThemeBridge>
  );
}
