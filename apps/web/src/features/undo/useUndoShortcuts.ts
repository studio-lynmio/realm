import { useEffect } from "react";
import { type ActionToastItem, isEditableTarget } from "../../domain/undoStack";

export interface UseUndoShortcutsOptions {
  undoLatest: () => Promise<void>;
  redoLatest: () => Promise<void>;
  toasts: readonly ActionToastItem[];
  dismissToast: (id: string) => void;
}

export function useUndoShortcuts({
  undoLatest,
  redoLatest,
  toasts,
  dismissToast,
}: UseUndoShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) {
        return;
      }

      const keyLower = e.key.toLowerCase();

      // Undo / Redo via Cmd/Ctrl + Z / Shift+Z
      if ((e.metaKey || e.ctrlKey) && !e.altKey && keyLower === "z") {
        if (e.shiftKey) {
          e.preventDefault();
          void redoLatest();
        } else {
          e.preventDefault();
          void undoLatest();
        }
        return;
      }

      // Redo via Ctrl + Y (common Windows convention)
      if (e.ctrlKey && !e.metaKey && !e.shiftKey && keyLower === "y") {
        e.preventDefault();
        void redoLatest();
        return;
      }

      // Single-key shortcuts for active Action Toasts (e.g. 'Z', '1', '2')
      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        toasts.length > 0
      ) {
        const latestToast = toasts[0];
        if (!latestToast) return;
        const keyUpper = e.key.toUpperCase();
        const matchedAction = latestToast.actions.find(
          (act) =>
            act.shortcutHint && act.shortcutHint.toUpperCase() === keyUpper,
        );

        if (matchedAction) {
          e.preventDefault();
          dismissToast(latestToast.id);
          void matchedAction.onClick();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [undoLatest, redoLatest, toasts, dismissToast]);
}
