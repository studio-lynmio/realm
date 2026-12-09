export type UndoCategory =
  | "delete"
  | "archive"
  | "status"
  | "update"
  | "move"
  | "create"
  | "batch";

export interface ActionToastButton {
  key: string;
  label: string;
  shortcutHint?: string | undefined; // e.g. "Z" | "1" | "2"
  primary?: boolean | undefined;
  onClick: () => void | Promise<void>;
}

export interface UndoableCommand {
  id: string;
  /** Short action + object, e.g. 删除 "Half-Furry 贴图"、批量归档 5 个任务 */
  label: string;
  category: UndoCategory;
  /** Optional subtitle, e.g. in VRChat Avatar / 含 3 个子任务 */
  subtitle?: string | undefined;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  toastActions?:
    | readonly ActionToastButton[]
    | ((cmdId: string) => readonly ActionToastButton[])
    | undefined;
  createdAt: number;
}

export interface ActionToastItem {
  id: string;
  title: string;
  subtitle?: string | undefined;
  tone: "success" | "undo" | "delete" | "info";
  durationMs: number;
  actions: readonly ActionToastButton[];
  createdAt: number;
}

export interface UndoStackState {
  undoStack: readonly UndoableCommand[];
  redoStack: readonly UndoableCommand[];
}

export const MAX_UNDO_STACK_SIZE = 30;

export function createEmptyUndoStack(): UndoStackState {
  return {
    undoStack: [],
    redoStack: [],
  };
}

export function pushUndoCommand(
  state: UndoStackState,
  cmd: UndoableCommand,
  maxDepth = MAX_UNDO_STACK_SIZE,
): UndoStackState {
  const nextUndo = [cmd, ...state.undoStack].slice(0, maxDepth);
  return {
    undoStack: nextUndo,
    redoStack: [],
  };
}

export function popForUndo(state: UndoStackState): {
  command: UndoableCommand | null;
  nextState: UndoStackState;
} {
  if (state.undoStack.length === 0) {
    return { command: null, nextState: state };
  }
  const [top, ...rest] = state.undoStack;
  return {
    command: top ?? null,
    nextState: {
      ...state,
      undoStack: rest,
    },
  };
}

export function commitUndo(
  state: UndoStackState,
  command: UndoableCommand,
  maxDepth = MAX_UNDO_STACK_SIZE,
): UndoStackState {
  const nextRedo = [command, ...state.redoStack].slice(0, maxDepth);
  return {
    ...state,
    redoStack: nextRedo,
  };
}

export function popForRedo(state: UndoStackState): {
  command: UndoableCommand | null;
  nextState: UndoStackState;
} {
  if (state.redoStack.length === 0) {
    return { command: null, nextState: state };
  }
  const [top, ...rest] = state.redoStack;
  return {
    command: top ?? null,
    nextState: {
      ...state,
      redoStack: rest,
    },
  };
}

export function commitRedo(
  state: UndoStackState,
  command: UndoableCommand,
  maxDepth = MAX_UNDO_STACK_SIZE,
): UndoStackState {
  const nextUndo = [command, ...state.undoStack].slice(0, maxDepth);
  return {
    ...state,
    undoStack: nextUndo,
  };
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) {
    return false;
  }

  const tagName = target.tagName.toUpperCase();
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true;
  }

  if (
    target.isContentEditable ||
    target.contentEditable === "true" ||
    target.getAttribute("contenteditable") === "true" ||
    target.getAttribute("contenteditable") === ""
  ) {
    return true;
  }

  if (
    target.closest(
      '[contenteditable="true"], .bn-editor, .wx-cell-editor, .ant-modal-wrap, .ant-select-open',
    ) !== null
  ) {
    return true;
  }

  return false;
}
