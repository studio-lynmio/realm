import { Dropdown } from "antd";
import { useEffect } from "react";
import { IconChevronDown } from "../icons";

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
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          height: 28,
          boxSizing: "border-box",
          borderRadius: 6,
          border: "1px solid rgba(255, 239, 117, 0.32)",
          backgroundColor: "rgba(255, 239, 117, 0.08)",
          overflow: "hidden",
        }}
      >
        <button
          type="button"
          onClick={onSaveView}
          style={{
            border: "none",
            background: "transparent",
            color: "var(--accent-yellow)",
            fontSize: "var(--fs-pill)",
            fontWeight: 500,
            height: "100%",
            lineHeight: "26px",
            padding: "0 8px",
            cursor: "pointer",
          }}
        >
          Save view
        </button>
        <Dropdown
          trigger={["click"]}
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
        >
          <button
            type="button"
            aria-label="Save view options"
            style={{
              border: "none",
              borderLeft: "1px solid rgba(255, 239, 117, 0.22)",
              background: "transparent",
              color: "var(--accent-yellow)",
              height: "100%",
              width: 24,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              padding: 0,
            }}
          >
            <IconChevronDown size={11} />
          </button>
        </Dropdown>
      </div>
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
