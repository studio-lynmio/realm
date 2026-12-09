import { useQueryClient } from "@tanstack/react-query";
import { App as AntdApp } from "antd";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type ActionToastItem,
  commitRedo,
  commitUndo,
  createEmptyUndoStack,
  popForRedo,
  popForUndo,
  pushUndoCommand,
  type UndoableCommand,
  type UndoStackState,
} from "../../domain/undoStack";
import { useUndoShortcuts } from "./useUndoShortcuts";

export interface PushUndoOptions {
  showToast?: boolean | undefined;
  toastTitle?: string | undefined;
  toastDurationMs?: number | undefined;
}

export interface UndoContextValue {
  undoStack: readonly UndoableCommand[];
  redoStack: readonly UndoableCommand[];
  revision: number;
  latestUndo: UndoableCommand | null;
  latestRedo: UndoableCommand | null;
  isApplying: boolean;
  toasts: readonly ActionToastItem[];
  pushUndo: (
    cmd: Omit<UndoableCommand, "id" | "createdAt">,
    options?: PushUndoOptions,
  ) => string;
  showActionToast: (toast: Omit<ActionToastItem, "id" | "createdAt">) => string;
  dismissToast: (id: string) => void;
  undoLatest: () => Promise<void>;
  redoLatest: () => Promise<void>;
  undoCommandById: (id: string) => Promise<void>;
}

const UndoContext = createContext<UndoContextValue | null>(null);

export function UndoProvider({ children }: { children: ReactNode }) {
  const { message } = AntdApp.useApp();
  const queryClient = useQueryClient();
  const [stackState, setStackState] =
    useState<UndoStackState>(createEmptyUndoStack);
  const stackRef = useRef(stackState);
  stackRef.current = stackState;

  const [toasts, setToasts] = useState<readonly ActionToastItem[]>([]);
  const toastsRef = useRef(toasts);
  toastsRef.current = toasts;

  const [revision, setRevision] = useState(0);

  const undoLatestRef = useRef<() => Promise<void>>(async () => {});
  const redoLatestRef = useRef<() => Promise<void>>(async () => {});

  const [isApplying, setIsApplying] = useState(false);
  const isApplyingRef = useRef(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showActionToast = useCallback(
    (toast: Omit<ActionToastItem, "id" | "createdAt">): string => {
      const id = `toast_${Math.random().toString(36).slice(2, 9)}_${Date.now()}`;
      const item: ActionToastItem = {
        ...toast,
        id,
        createdAt: Date.now(),
      };
      setToasts((prev) => [item, ...prev].slice(0, 3));
      return id;
    },
    [],
  );

  const invalidateEntities = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["entities"] }),
      queryClient.invalidateQueries({ queryKey: ["relationships"] }),
      queryClient.invalidateQueries({ queryKey: ["documents"] }),
      queryClient.invalidateQueries({ queryKey: ["allEntities"] }),
      queryClient.invalidateQueries({ queryKey: ["trash"] }),
    ]);
  }, [queryClient]);

  const undoLatest = useCallback(async () => {
    if (isApplyingRef.current) return;
    const { command, nextState } = popForUndo(stackRef.current);
    if (!command) return;

    isApplyingRef.current = true;
    setIsApplying(true);
    stackRef.current = nextState;
    setStackState(nextState);

    try {
      await command.undo();
      const committed = commitUndo(stackRef.current, command);
      stackRef.current = committed;
      setStackState(committed);
      setRevision((r) => r + 1);
      await invalidateEntities();
      showActionToast({
        title: `已撤销：${command.label}`,
        tone: "undo",
        durationMs: 5000,
        actions: [
          {
            key: "redo",
            label: "重做",
            shortcutHint: "Z",
            onClick: () => {
              void redoLatestRef.current();
            },
          },
        ],
      });
    } catch (err) {
      // Revert stack on failure
      const reverted = {
        ...stackRef.current,
        undoStack: [command, ...stackRef.current.undoStack],
      };
      stackRef.current = reverted;
      setStackState(reverted);
      message.error(
        err instanceof Error ? err.message : "Failed to undo action",
      );
    } finally {
      isApplyingRef.current = false;
      setIsApplying(false);
    }
  }, [invalidateEntities, showActionToast, message]);

  const redoLatest = useCallback(async () => {
    if (isApplyingRef.current) return;
    const { command, nextState } = popForRedo(stackRef.current);
    if (!command) return;

    isApplyingRef.current = true;
    setIsApplying(true);
    stackRef.current = nextState;
    setStackState(nextState);

    try {
      await command.redo();
      const committed = commitRedo(stackRef.current, command);
      stackRef.current = committed;
      setStackState(committed);
      setRevision((r) => r + 1);
      await invalidateEntities();
      showActionToast({
        title: `已重做：${command.label}`,
        tone: "success",
        durationMs: 5000,
        actions: [
          {
            key: "undo",
            label: "撤销",
            shortcutHint: "Z",
            onClick: () => {
              void undoLatestRef.current();
            },
          },
        ],
      });
    } catch (err) {
      // Revert stack on failure
      const reverted = {
        ...stackRef.current,
        redoStack: [command, ...stackRef.current.redoStack],
      };
      stackRef.current = reverted;
      setStackState(reverted);
      message.error(
        err instanceof Error ? err.message : "Failed to redo action",
      );
    } finally {
      isApplyingRef.current = false;
      setIsApplying(false);
    }
  }, [invalidateEntities, showActionToast, message]);

  undoLatestRef.current = undoLatest;
  redoLatestRef.current = redoLatest;

  const undoCommandById = useCallback(
    async (id: string) => {
      if (isApplyingRef.current) return;
      const targetIndex = stackRef.current.undoStack.findIndex(
        (c) => c.id === id,
      );
      if (targetIndex === -1) {
        // Fallback to undoLatest
        return undoLatestRef.current();
      }
      const command = stackRef.current.undoStack[targetIndex];
      if (!command) return;
      const remainingUndo = stackRef.current.undoStack.filter(
        (c) => c.id !== id,
      );

      isApplyingRef.current = true;
      setIsApplying(true);
      const nextState = { ...stackRef.current, undoStack: remainingUndo };
      stackRef.current = nextState;
      setStackState(nextState);

      try {
        await command.undo();
        const committed = commitUndo(stackRef.current, command);
        stackRef.current = committed;
        setStackState(committed);
        setRevision((r) => r + 1);
        await invalidateEntities();
        showActionToast({
          title: `已撤销：${command.label}`,
          tone: "undo",
          durationMs: 5000,
          actions: [
            {
              key: "redo",
              label: "重做",
              shortcutHint: "Z",
              onClick: () => {
                void redoLatestRef.current();
              },
            },
          ],
        });
      } catch (err) {
        // Revert stack on failure
        const reverted = {
          ...stackRef.current,
          undoStack: [command, ...stackRef.current.undoStack],
        };
        stackRef.current = reverted;
        setStackState(reverted);
        message.error(
          err instanceof Error ? err.message : "Failed to undo action",
        );
      } finally {
        isApplyingRef.current = false;
        setIsApplying(false);
      }
    },
    [invalidateEntities, showActionToast, message],
  );

  const pushUndo = useCallback(
    (
      cmd: Omit<UndoableCommand, "id" | "createdAt">,
      options?: PushUndoOptions,
    ): string => {
      const id = `cmd_${Math.random().toString(36).slice(2, 9)}_${Date.now()}`;
      const fullCmd: UndoableCommand = {
        ...cmd,
        id,
        createdAt: Date.now(),
      };
      const nextState = pushUndoCommand(stackRef.current, fullCmd);
      stackRef.current = nextState;
      setStackState(nextState);

      const shouldShowToast = options?.showToast ?? true;
      if (shouldShowToast) {
        const title = options?.toastTitle ?? fullCmd.label;
        const resolvedActions =
          typeof fullCmd.toastActions === "function"
            ? fullCmd.toastActions(id)
            : fullCmd.toastActions;
        const actions = resolvedActions ?? [
          {
            key: "undo",
            label: "Undo",
            shortcutHint: "Z",
            primary: false,
            onClick: () => {
              void undoCommandById(id);
            },
          },
        ];

        showActionToast({
          title,
          ...(fullCmd.subtitle !== undefined
            ? { subtitle: fullCmd.subtitle }
            : {}),
          tone: fullCmd.category === "delete" ? "delete" : "success",
          durationMs: options?.toastDurationMs ?? 7000,
          actions,
        });
      }

      return id;
    },
    [showActionToast, undoCommandById],
  );

  useUndoShortcuts({
    undoLatest,
    redoLatest,
    toasts,
    dismissToast,
  });

  const latestUndo = stackState.undoStack[0] ?? null;
  const latestRedo = stackState.redoStack[0] ?? null;

  const value = useMemo<UndoContextValue>(
    () => ({
      undoStack: stackState.undoStack,
      redoStack: stackState.redoStack,
      revision,
      latestUndo,
      latestRedo,
      isApplying,
      toasts,
      pushUndo,
      showActionToast,
      dismissToast,
      undoLatest,
      redoLatest,
      undoCommandById,
    }),
    [
      stackState.undoStack,
      stackState.redoStack,
      latestUndo,
      latestRedo,
      isApplying,
      toasts,
      pushUndo,
      showActionToast,
      dismissToast,
      undoLatest,
      redoLatest,
      undoCommandById,
      revision,
    ],
  );

  return <UndoContext.Provider value={value}>{children}</UndoContext.Provider>;
}

export function useUndo(): UndoContextValue {
  const ctx = useContext(UndoContext);
  if (!ctx) {
    throw new Error("useUndo must be used within an UndoProvider");
  }
  return ctx;
}

export function useUndoOptional(): UndoContextValue | null {
  return useContext(UndoContext);
}
