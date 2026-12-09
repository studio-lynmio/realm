// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  commitRedo,
  commitUndo,
  createEmptyUndoStack,
  isEditableTarget,
  popForRedo,
  popForUndo,
  pushUndoCommand,
  type UndoableCommand,
} from "../src/domain/undoStack";

function createDummyCommand(
  id: string,
  label = `Command ${id}`,
): UndoableCommand {
  return {
    id,
    label,
    category: "update",
    undo: vi.fn(async () => {}),
    redo: vi.fn(async () => {}),
    createdAt: Date.now(),
  };
}

describe("undoStack domain logic", () => {
  it("initializes with empty stacks", () => {
    const state = createEmptyUndoStack();
    expect(state.undoStack).toEqual([]);
    expect(state.redoStack).toEqual([]);
  });

  it("pushes commands to undoStack and clears redoStack", () => {
    let state = createEmptyUndoStack();
    const cmd1 = createDummyCommand("1");
    const cmd2 = createDummyCommand("2");

    state = pushUndoCommand(state, cmd1);
    expect(state.undoStack).toEqual([cmd1]);
    expect(state.redoStack).toEqual([]);

    // simulate an undone state with redo item
    state = {
      ...state,
      redoStack: [cmd1],
    };

    state = pushUndoCommand(state, cmd2);
    expect(state.undoStack).toEqual([cmd2, cmd1]);
    expect(state.redoStack).toEqual([]); // cleared
  });

  it("truncates undoStack when exceeding maxDepth", () => {
    let state = createEmptyUndoStack();
    for (let i = 1; i <= 35; i++) {
      state = pushUndoCommand(state, createDummyCommand(String(i)));
    }

    expect(state.undoStack.length).toBe(30);
    expect(state.undoStack[0]?.id).toBe("35");
    expect(state.undoStack[29]?.id).toBe("6");
  });

  it("handles popForUndo and commitUndo correctly", () => {
    let state = createEmptyUndoStack();
    const cmd1 = createDummyCommand("1");
    const cmd2 = createDummyCommand("2");
    state = pushUndoCommand(state, cmd1);
    state = pushUndoCommand(state, cmd2);

    const { command: popped, nextState } = popForUndo(state);
    expect(popped?.id).toBe("2");
    expect(nextState.undoStack.map((c) => c.id)).toEqual(["1"]);
    expect(nextState.redoStack).toEqual([]);

    // If undo async succeeds, commit to redo
    expect(popped).not.toBeNull();
    if (!popped) return;
    const committed = commitUndo(nextState, popped);
    expect(committed.redoStack.map((c) => c.id)).toEqual(["2"]);

    // If undo failed, state remains nextState without polluting redoStack
  });

  it("handles popForRedo and commitRedo correctly", () => {
    let state = createEmptyUndoStack();
    const cmd = createDummyCommand("1");
    state = commitUndo(state, cmd);
    expect(state.redoStack.map((c) => c.id)).toEqual(["1"]);

    const { command: popped, nextState } = popForRedo(state);
    expect(popped?.id).toBe("1");
    expect(nextState.redoStack).toEqual([]);

    expect(popped).not.toBeNull();
    if (!popped) return;
    const committed = commitRedo(nextState, popped);
    expect(committed.undoStack.map((c) => c.id)).toEqual(["1"]);
  });

  it("returns null when popping empty stacks", () => {
    const state = createEmptyUndoStack();
    expect(popForUndo(state).command).toBeNull();
    expect(popForRedo(state).command).toBeNull();
  });
});

describe("isEditableTarget", () => {
  it("returns false for non-HTMLElement or null", () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget({} as unknown as EventTarget)).toBe(false);
  });

  it("returns true for input, textarea, and select", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const div = document.createElement("div");

    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(select)).toBe(true);
    expect(isEditableTarget(div)).toBe(false);
  });

  it("returns true for contenteditable elements", () => {
    const div = document.createElement("div");
    div.contentEditable = "true";
    expect(isEditableTarget(div)).toBe(true);
  });

  it("returns true for children of .bn-editor, .wx-cell-editor, .ant-modal-wrap, .ant-select-open", () => {
    const bnEditor = document.createElement("div");
    bnEditor.className = "bn-editor";
    const child = document.createElement("span");
    bnEditor.appendChild(child);
    document.body.appendChild(bnEditor);

    expect(isEditableTarget(child)).toBe(true);

    const cellEditor = document.createElement("div");
    cellEditor.className = "wx-cell-editor";
    const cellChild = document.createElement("p");
    cellEditor.appendChild(cellChild);
    document.body.appendChild(cellEditor);

    expect(isEditableTarget(cellChild)).toBe(true);

    const modalWrap = document.createElement("div");
    modalWrap.className = "ant-modal-wrap";
    const modalButton = document.createElement("button");
    modalWrap.appendChild(modalButton);
    document.body.appendChild(modalWrap);

    expect(isEditableTarget(modalButton)).toBe(true);

    // Clean up
    bnEditor.remove();
    cellEditor.remove();
    modalWrap.remove();
  });
});
