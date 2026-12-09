import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { type GridColumnDef, GridView } from "../src/ui/GridView";

interface TestRow extends Record<string, unknown> {
  id: string;
  code: string;
  name: string;
  status: string;
  priority?: string;
}

const mockColumns: readonly GridColumnDef[] = [
  { id: "code", header: "Code", width: 120 },
  {
    id: "name",
    header: "Name",
    flexgrow: 1,
    editable: true,
    editorType: "text",
  },
  {
    id: "status",
    header: "Status",
    width: 120,
    editable: true,
    editorType: "richselect",
    options: [
      { id: "inbox", label: "Inbox" },
      { id: "in_progress", label: "In Progress" },
      { id: "completed", label: "Completed" },
    ],
  },
  {
    id: "priority",
    header: "Priority",
    width: 100,
    editable: true,
    editorType: "richselect",
    options: [
      { id: "urgent", label: "Urgent" },
      { id: "high", label: "High" },
      { id: "medium", label: "Medium" },
    ],
  },
];

const mockRows: readonly TestRow[] = [
  {
    id: "row-1",
    code: "TSK-001",
    name: "Model high poly mesh",
    status: "inbox",
    priority: "high",
  },
  {
    id: "row-2",
    code: "TSK-002",
    name: "Rig character skeleton",
    status: "in_progress",
    priority: "urgent",
  },
];

describe("GridView (SVAR Grid Deep Overhaul)", () => {
  it("renders grid container and columns with options", () => {
    render(
      <GridView
        rows={mockRows}
        columns={mockColumns}
        selectedIds={new Set(["row-1"])}
      />,
    );

    const gridContainer = screen.getByTestId("svar-grid-view");
    expect(gridContainer).toBeInTheDocument();
  });

  it("does not call onOpenRowDetail on single click (G1 decoupled)", () => {
    const onOpenRowDetail = vi.fn();
    const onRowClick = vi.fn();

    render(
      <GridView
        rows={mockRows}
        columns={mockColumns}
        onOpenRowDetail={onOpenRowDetail}
        onRowClick={onRowClick}
      />,
    );

    const container = screen.getByTestId("grid-container");
    const rowEl = document.createElement("div");
    rowEl.setAttribute("data-id", "row-1");
    rowEl.className = "wx-row";
    container.appendChild(rowEl);

    fireEvent.click(rowEl);

    expect(onOpenRowDetail).not.toHaveBeenCalled();
  });

  it("calls onOpenRowDetail on double-clicking a row (G1)", () => {
    const onOpenRowDetail = vi.fn();

    render(
      <GridView
        rows={mockRows}
        columns={mockColumns}
        onOpenRowDetail={onOpenRowDetail}
      />,
    );

    const container = screen.getByTestId("grid-container");
    const rowEl = document.createElement("div");
    rowEl.setAttribute("data-id", "row-2");
    rowEl.className = "wx-row";
    container.appendChild(rowEl);

    fireEvent.doubleClick(rowEl);

    expect(onOpenRowDetail).toHaveBeenCalledTimes(1);
    expect(onOpenRowDetail).toHaveBeenCalledWith(mockRows[1]);
  });

  it("does not open row detail when double-clicking inside an editor", () => {
    const onOpenRowDetail = vi.fn();

    render(
      <GridView
        rows={mockRows}
        columns={mockColumns}
        onOpenRowDetail={onOpenRowDetail}
      />,
    );

    const container = screen.getByTestId("grid-container");
    const rowEl = document.createElement("div");
    rowEl.setAttribute("data-id", "row-1");
    rowEl.className = "wx-row";

    const editorEl = document.createElement("input");
    editorEl.className = "wx-cell-editor";
    rowEl.appendChild(editorEl);
    container.appendChild(rowEl);

    fireEvent.doubleClick(editorEl);

    expect(onOpenRowDetail).not.toHaveBeenCalled();
  });

  it("calls onRowContextMenu and stops propagation when right clicking a row (G3)", () => {
    const onRowContextMenu = vi.fn();
    const parentContextMenu = vi.fn();

    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: test container
      <div onContextMenu={parentContextMenu}>
        <GridView
          rows={mockRows}
          columns={mockColumns}
          onRowContextMenu={onRowContextMenu}
        />
      </div>,
    );

    const container = screen.getByTestId("grid-container");
    const rowEl = document.createElement("div");
    rowEl.setAttribute("data-id", "row-1");
    rowEl.className = "wx-row";
    container.appendChild(rowEl);

    fireEvent.contextMenu(rowEl);

    expect(onRowContextMenu).toHaveBeenCalledTimes(1);
    expect(onRowContextMenu).toHaveBeenCalledWith(
      mockRows[0],
      expect.any(Object),
    );
    expect(parentContextMenu).not.toHaveBeenCalled();
  });

  it("bubbles contextmenu event to parent CanvasContextMenu when clicking blank space (G3)", () => {
    const onRowContextMenu = vi.fn();
    const parentContextMenu = vi.fn();

    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: test container
      <div onContextMenu={parentContextMenu}>
        <GridView
          rows={mockRows}
          columns={mockColumns}
          onRowContextMenu={onRowContextMenu}
        />
      </div>,
    );

    const container = screen.getByTestId("grid-container");
    const blankArea = document.createElement("div");
    blankArea.className = "wx-body-empty";
    container.appendChild(blankArea);

    fireEvent.contextMenu(blankArea);

    expect(onRowContextMenu).not.toHaveBeenCalled();
    expect(parentContextMenu).toHaveBeenCalledTimes(1);
  });
});
