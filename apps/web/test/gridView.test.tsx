import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { App as AntdApp } from "antd";
import { describe, expect, it, vi } from "vitest";
import { UndoProvider, useUndo } from "../src/features/undo/UndoContext";
import { type GridColumnDef, GridView } from "../src/ui/GridView";

interface RevisionTestControls {
  pushCmd: () => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

function UndoRevisionTestConsumer({
  onMount,
  onRevisionChange,
}: {
  onMount: (ctrl: RevisionTestControls) => void;
  onRevisionChange: (rev: number) => void;
}) {
  const { revision, pushUndo, undoLatest, redoLatest } = useUndo();
  onRevisionChange(revision);
  onMount({
    pushCmd: () => {
      pushUndo({
        category: "update",
        label: "Test action",
        undo: async () => {},
        redo: async () => {},
      });
    },
    undo: undoLatest,
    redo: redoLatest,
  });
  return <div data-testid="revision">{revision}</div>;
}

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
      { id: "ready", label: "Ready" },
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
    status: "ready",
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

  it("does not trigger onOpenRowDetail when double-clicking editable columns (name, status, priority)", () => {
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

    const nameCell = document.createElement("div");
    nameCell.className = "wx-cell";
    nameCell.setAttribute("data-col-id", "name");
    rowEl.appendChild(nameCell);

    const statusCell = document.createElement("div");
    statusCell.className = "wx-cell";
    statusCell.setAttribute("data-col-id", "status");
    rowEl.appendChild(statusCell);

    container.appendChild(rowEl);

    // Double clicking editable "name" cell
    fireEvent.doubleClick(nameCell);
    expect(onOpenRowDetail).not.toHaveBeenCalled();

    // Double clicking editable "status" cell
    fireEvent.doubleClick(statusCell);
    expect(onOpenRowDetail).not.toHaveBeenCalled();
  });

  it("triggers onOpenRowDetail when double-clicking read-only column (code)", () => {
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

    const codeCell = document.createElement("div");
    codeCell.className = "wx-cell";
    codeCell.setAttribute("data-col-id", "code");
    rowEl.appendChild(codeCell);

    container.appendChild(rowEl);

    fireEvent.doubleClick(codeCell);
    expect(onOpenRowDetail).toHaveBeenCalledTimes(1);
    expect(onOpenRowDetail).toHaveBeenCalledWith(mockRows[0]);
  });

  it("triggers onOpenRowDetail when double-clicking read-only column with editorType configured (e.g. status with editable: false)", () => {
    const onOpenRowDetail = vi.fn();
    const columnsWithReadOnlyStatus: readonly GridColumnDef[] = [
      { id: "code", header: "Code", width: 120 },
      {
        id: "status",
        header: "Status",
        width: 120,
        editable: false,
        editorType: "richselect",
        options: [
          { id: "ready", label: "Ready" },
          { id: "in_progress", label: "In Progress" },
        ],
      },
    ];

    render(
      <GridView
        rows={mockRows}
        columns={columnsWithReadOnlyStatus}
        onOpenRowDetail={onOpenRowDetail}
      />,
    );

    const container = screen.getByTestId("grid-container");
    const rowEl = document.createElement("div");
    rowEl.setAttribute("data-id", "row-1");
    rowEl.className = "wx-row";

    const statusCell = document.createElement("div");
    statusCell.className = "wx-cell";
    statusCell.setAttribute("data-col-id", "status");
    rowEl.appendChild(statusCell);

    container.appendChild(rowEl);

    fireEvent.doubleClick(statusCell);
    expect(onOpenRowDetail).toHaveBeenCalledTimes(1);
    expect(onOpenRowDetail).toHaveBeenCalledWith(mockRows[0]);
  });

  it("UndoContext provides monotonically increasing revision on undo and redo", async () => {
    let capturedRevision = 0;
    let controls: RevisionTestControls | undefined;

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AntdApp>
          <UndoProvider>
            <UndoRevisionTestConsumer
              onMount={(ctrl) => {
                controls = ctrl;
              }}
              onRevisionChange={(rev) => {
                capturedRevision = rev;
              }}
            />
          </UndoProvider>
        </AntdApp>
      </QueryClientProvider>,
    );

    expect(capturedRevision).toBe(0);

    // Push an undo command
    act(() => {
      controls?.pushCmd();
    });
    // Pushing an undo doesn't trigger undoLatest yet, revision remains 0
    expect(capturedRevision).toBe(0);

    // Call undoLatest -> revision should increment to 1
    await act(async () => {
      await controls?.undo();
    });
    expect(capturedRevision).toBe(1);

    // Call redoLatest -> revision should increment to 2
    await act(async () => {
      await controls?.redo();
    });
    expect(capturedRevision).toBe(2);

    // Undo again -> revision should increment to 3
    await act(async () => {
      await controls?.undo();
    });
    expect(capturedRevision).toBe(3);
  });
});
