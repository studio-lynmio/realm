import { Button, Space, Typography } from "antd";
import type { CSSProperties } from "react";
import { useMemo } from "react";
import {
  type CellProps,
  type Column,
  DataSheetGrid,
  keyColumn,
  textColumn,
} from "react-datasheet-grid";
import "react-datasheet-grid/dist/style.css";
import { REALM_PALETTE } from "./theme";

export interface DatasheetColumnDef<TRow extends Record<string, unknown>> {
  key: keyof TRow & string;
  title: string;
  type?: "text" | "select";
  options?: readonly string[];
  readOnly?: boolean;
  basis?: number;
  grow?: number;
}

export interface DatasheetViewProps<TRow extends Record<string, unknown>> {
  rows: readonly TRow[];
  columns: readonly DatasheetColumnDef<TRow>[];
  rowKey?: keyof TRow & string;
  height?: number;
  onRowsChange: (nextRows: TRow[], changedRowIndexes: number[]) => void;
  onOpenRow?: (row: TRow) => void;
}

interface SelectCellData {
  options: readonly string[];
}

function SelectCell<TRow extends Record<string, unknown>>({
  rowData,
  columnData,
  focus,
  active,
  disabled,
  setRowData,
  stopEditing,
  columnIndex,
}: CellProps<TRow, SelectCellData> & { fieldKey?: string }) {
  void columnIndex;
  void active;
  void focus;
  return (
    <select
      aria-label="cell-select"
      disabled={disabled}
      value={typeof rowData.__cellValue === "string" ? rowData.__cellValue : ""}
      onChange={(e) => {
        setRowData({ ...rowData, __cellValue: e.target.value } as TRow);
        stopEditing({ nextRow: false });
      }}
      onBlur={() => stopEditing({ nextRow: false })}
      style={{
        width: "100%",
        height: "100%",
        border: "none",
        background: "transparent",
        color: REALM_PALETTE.textPrimary,
        padding: "0 6px",
        outline: "none",
        fontSize: 12,
      }}
    >
      {columnData.options.map((opt) => (
        <option
          key={opt}
          value={opt}
          style={{
            backgroundColor: REALM_PALETTE.bgElevated,
            color: REALM_PALETTE.textPrimary,
          }}
        >
          {opt}
        </option>
      ))}
    </select>
  );
}

function createSelectColumn<TRow extends Record<string, unknown>>(
  key: keyof TRow & string,
  options: readonly string[],
): Partial<Column<TRow, SelectCellData, string>> {
  return {
    columnData: { options },
    component: (props: CellProps<TRow, SelectCellData>) => {
      const currentValue = String(props.rowData[key] ?? "");
      return (
        <SelectCell
          {...props}
          rowData={{ ...props.rowData, __cellValue: currentValue } as TRow}
          setRowData={(next) => {
            const picked = String(
              (next as Record<string, unknown>).__cellValue ?? currentValue,
            );
            props.setRowData({ ...props.rowData, [key]: picked });
          }}
        />
      );
    },
    deleteValue: ({ rowData }) => ({ ...rowData, [key]: options[0] ?? "" }),
    copyValue: ({ rowData }) => String(rowData[key] ?? ""),
    pasteValue: ({ rowData, value }) => {
      const trimmed = value.trim();
      const matched = options.includes(trimmed)
        ? trimmed
        : String(rowData[key] ?? "");
      return { ...rowData, [key]: matched };
    },
    isCellEmpty: ({ rowData }) => !rowData[key],
  };
}

const DSG_DARK_VARS: CSSProperties = {
  ["--dsg-border-color" as string]: REALM_PALETTE.border,
  ["--dsg-selection-border-color" as string]: REALM_PALETTE.accent,
  ["--dsg-selection-background-color" as string]: "rgba(56, 139, 253, 0.12)",
  ["--dsg-selection-disabled-border-color" as string]: "#484f58",
  ["--dsg-selection-disabled-background-color" as string]:
    "rgba(255, 255, 255, 0.04)",
  ["--dsg-header-text-color" as string]: REALM_PALETTE.textSecondary,
  ["--dsg-header-active-text-color" as string]: REALM_PALETTE.textPrimary,
  ["--dsg-cell-background-color" as string]: REALM_PALETTE.bgElevated,
  ["--dsg-cell-disabled-background-color" as string]: "#13171d",
  ["--dsg-scroll-shadow-color" as string]: "rgba(0, 0, 0, 0.5)",
  color: REALM_PALETTE.textPrimary,
};

export function DatasheetView<TRow extends Record<string, unknown>>({
  rows,
  columns,
  rowKey = "id" as keyof TRow & string,
  height = 460,
  onRowsChange,
  onOpenRow,
}: DatasheetViewProps<TRow>) {
  const mutableRows = useMemo(() => rows.map((r) => ({ ...r })), [rows]);

  const dsgColumns = useMemo<Column<TRow>[]>(() => {
    const built: Column<TRow>[] = columns.map((col) => {
      const baseCol: Column<TRow> =
        col.type === "select" && col.options
          ? {
              ...createSelectColumn<TRow>(col.key, col.options),
              id: col.key,
              title: col.title,
              basis: col.basis ?? 150,
              grow: col.grow ?? 0,
              disabled: Boolean(col.readOnly),
            }
          : {
              ...keyColumn<TRow, keyof TRow & string>(
                col.key,
                textColumn as unknown as Partial<
                  Column<TRow[keyof TRow & string], unknown, string>
                >,
              ),
              id: col.key,
              title: col.title,
              basis: col.basis ?? 160,
              grow: col.grow ?? 1,
              disabled: Boolean(col.readOnly),
            };
      return baseCol;
    });

    if (onOpenRow) {
      built.push({
        id: "__inspect",
        title: "详情",
        basis: 76,
        grow: 0,
        shrink: 0,
        disabled: true,
        component: ({ rowData }) => (
          <div
            style={{
              width: "100%",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Button
              size="small"
              type="link"
              onClick={(e) => {
                e.stopPropagation();
                onOpenRow(rowData);
              }}
            >
              检查
            </Button>
          </div>
        ),
      });
    }

    return built;
  }, [columns, onOpenRow]);

  return (
    <div
      data-testid="datasheet-view"
      className="realm-dsg-dark"
      style={{
        ...DSG_DARK_VARS,
        border: `1px solid ${REALM_PALETTE.border}`,
        borderRadius: 8,
        backgroundColor: REALM_PALETTE.bgElevated,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "6px 12px",
          borderBottom: `1px solid ${REALM_PALETTE.border}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Space size={12}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Datasheet 电子表格视图 · 双击/Enter 编辑 · Cmd/Ctrl+C/V 粘贴 ·
            拖拽右下角填充
          </Typography.Text>
        </Space>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          共 {mutableRows.length} 行
        </Typography.Text>
      </div>
      <DataSheetGrid<TRow>
        value={mutableRows}
        columns={dsgColumns}
        rowKey={rowKey}
        height={height}
        lockRows
        addRowsComponent={false}
        onChange={(nextValue, operations) => {
          const changed = new Set<number>();
          for (const op of operations) {
            if (op.type === "UPDATE") {
              for (let idx = op.fromRowIndex; idx < op.toRowIndex; idx += 1) {
                changed.add(idx);
              }
            }
          }
          onRowsChange(nextValue, Array.from(changed));
        }}
      />
    </div>
  );
}
