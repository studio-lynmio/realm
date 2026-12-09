import { ArrowUUpLeft, ArrowUUpRight, Trash } from "@phosphor-icons/react";
import { Dropdown, type MenuProps } from "antd";
import { type ReactNode, useCallback, useMemo } from "react";

export interface CanvasContextExtraItem {
  key: string;
  label: ReactNode;
  icon?: ReactNode | undefined;
  disabled?: boolean | undefined;
  onClick?: (() => void) | undefined;
}

export interface CanvasContextMenuProps {
  children: ReactNode;
  canUndo?: boolean | undefined;
  canRedo?: boolean | undefined;
  onUndo?: (() => void) | undefined;
  onRedo?: (() => void) | undefined;
  onOpenTrash?: (() => void) | undefined;
  extraMenuItems?: readonly CanvasContextExtraItem[] | undefined;
  disabled?: boolean | undefined;
}

export function CanvasContextMenu({
  children,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onOpenTrash,
  extraMenuItems,
  disabled = false,
}: CanvasContextMenuProps) {
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPod|iPhone|iPad/.test(navigator.platform);
  const undoShortcut = isMac ? "⌘Z" : "Ctrl+Z";
  const redoShortcut = isMac ? "⇧⌘Z" : "Ctrl+Y";

  const handleContextMenuCapture = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // Escape if inside rich text editor, inputs, modals, cell editors, etc.
    if (
      target.closest(
        ".bn-editor, [contenteditable='true'], input, textarea, select, .wx-cell-editor, .ant-modal-wrap",
      )
    ) {
      e.stopPropagation();
    }
  }, []);

  const menuItems = useMemo<NonNullable<MenuProps["items"]>>(() => {
    const items: NonNullable<MenuProps["items"]> = [];

    items.push({
      key: "undo",
      icon: <ArrowUUpLeft size={14} weight="bold" />,
      label: (
        <span
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            minWidth: 140,
          }}
        >
          <span>Undo</span>
          <span
            style={{
              color: "var(--text-4)",
              marginLeft: 16,
              fontSize: 11,
              fontFamily: "var(--font-mono)",
            }}
          >
            {undoShortcut}
          </span>
        </span>
      ),
      disabled: !canUndo,
      ...(onUndo ? { onClick: onUndo } : {}),
    });

    items.push({
      key: "redo",
      icon: <ArrowUUpRight size={14} weight="bold" />,
      label: (
        <span
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            minWidth: 140,
          }}
        >
          <span>Redo</span>
          <span
            style={{
              color: "var(--text-4)",
              marginLeft: 16,
              fontSize: 11,
              fontFamily: "var(--font-mono)",
            }}
          >
            {redoShortcut}
          </span>
        </span>
      ),
      disabled: !canRedo,
      ...(onRedo ? { onClick: onRedo } : {}),
    });

    if (extraMenuItems && extraMenuItems.length > 0) {
      items.push({ type: "divider" });
      for (const extra of extraMenuItems) {
        items.push({
          key: extra.key,
          ...(extra.icon !== undefined ? { icon: extra.icon } : {}),
          label: extra.label,
          ...(extra.disabled !== undefined ? { disabled: extra.disabled } : {}),
          ...(extra.onClick ? { onClick: extra.onClick } : {}),
        });
      }
    }

    if (onOpenTrash) {
      items.push({ type: "divider" });
      items.push({
        key: "trash",
        icon: <Trash size={14} weight="bold" />,
        label: "Open Trash",
        onClick: onOpenTrash,
      });
    }

    return items;
  }, [
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    onOpenTrash,
    extraMenuItems,
    undoShortcut,
    redoShortcut,
  ]);

  return (
    <div
      onContextMenuCapture={handleContextMenuCapture}
      style={{
        width: "100%",
        minHeight: "100%",
        flex: 1,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Dropdown
        trigger={["contextMenu"]}
        disabled={disabled}
        menu={{ items: menuItems }}
      >
        <div
          style={{
            width: "100%",
            minHeight: "100%",
            flex: 1,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {children}
        </div>
      </Dropdown>
    </div>
  );
}
