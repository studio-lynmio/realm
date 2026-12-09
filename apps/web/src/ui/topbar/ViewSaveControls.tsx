import { useEffect } from "react";
import { SplitButton } from "../SplitButton";

export interface ViewSaveControlsProps {
  isViewDirty?: boolean | undefined;
  autosaveView?: boolean | undefined;
  onSaveView?: (() => void) | undefined;
  onToggleAutosaveView?: (() => void) | undefined;
  onRevertView?: (() => void) | undefined;
}

export function ViewSaveControls({
  isViewDirty = false,
  autosaveView = false,
  onSaveView,
  onToggleAutosaveView,
  onRevertView,
}: ViewSaveControlsProps) {
  useEffect(() => {
    if (!isViewDirty || autosaveView || !onSaveView) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        const active = document.activeElement;
        if (
          active &&
          (active.tagName === "INPUT" ||
            active.tagName === "TEXTAREA" ||
            active.getAttribute("contenteditable") === "true")
        ) {
          return;
        }
        e.preventDefault();
        onSaveView();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [autosaveView, isViewDirty, onSaveView]);

  if (!isViewDirty || autosaveView || !onSaveView) {
    return null;
  }

  return (
    <>
      <SplitButton
        variant="accent-subtle"
        label="Save view"
        onClick={onSaveView}
        menuAriaLabel="Save view options"
        menu={{
          items: [
            {
              key: "save",
              label: (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 16,
                    width: "100%",
                  }}
                >
                  <span>Save view</span>
                  <span
                    style={{
                      fontSize: "var(--fs-meta)",
                      color: "var(--text-4)",
                    }}
                  >
                    ⌘↵
                  </span>
                </span>
              ),
            },
            ...(onToggleAutosaveView
              ? [
                  {
                    key: "autosave",
                    label: autosaveView
                      ? "Disable Autosave"
                      : "Enable Autosave",
                  },
                ]
              : []),
            ...(onRevertView
              ? [
                  { type: "divider" as const },
                  {
                    key: "revert",
                    label: "Revert changes",
                  },
                ]
              : []),
          ],
          onClick: ({ key }) => {
            if (key === "save") {
              onSaveView();
            } else if (key === "autosave") {
              onToggleAutosaveView?.();
            } else if (key === "revert") {
              onRevertView?.();
            }
          },
        }}
      />
      <span
        aria-hidden="true"
        style={{
          width: 1,
          height: 16,
          backgroundColor: "rgba(255, 255, 255, 0.12)",
        }}
      />
    </>
  );
}
