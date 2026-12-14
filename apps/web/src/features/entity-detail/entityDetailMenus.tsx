import { Check, Flag } from "@phosphor-icons/react";
import type { MenuProps } from "antd";
import type { AuthSessionContext } from "../../domain/client";
import {
  getAllowedNextStatuses,
  getStatusCategory,
  STATUS_CATEGORY_LABELS,
  STATUS_CATEGORY_ORDER,
} from "../../domain/stateMachine";
import {
  type RealmEntity,
  TASK_PRIORITIES,
  type TaskPriority,
} from "../../domain/types";
import {
  FIELD_ICONS,
  IconArchive,
  IconCopyId,
  IconCopyLink,
  IconFocus,
  IconMarkdown,
  IconPopOut,
  IconTrash,
} from "../../ui/icons";
import { StatusIcon } from "../../ui/StatusTag";
import {
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_LABELS,
} from "../../ui/theme";

export function buildStatusMenuItems(params: {
  entity: RealmEntity;
  auth: AuthSessionContext;
  onTransition: (status: string) => void;
}): NonNullable<MenuProps["items"]> {
  const { entity, auth, onTransition } = params;
  const nextStatuses = getAllowedNextStatuses({
    role: auth.role,
    sub: auth.sub,
    actorId: auth.actorId,
    entity,
  });

  const groupedNextStatuses = STATUS_CATEGORY_ORDER.map((cat) => ({
    category: cat,
    label: STATUS_CATEGORY_LABELS[cat],
    statuses: Array.from(new Set([entity.status, ...nextStatuses])).filter(
      (s) => getStatusCategory(entity.entityKind, s) === cat,
    ),
  })).filter((group) => group.statuses.length > 0);

  return groupedNextStatuses.map((group) => ({
    type: "group" as const,
    key: group.category,
    label: group.label,
    children: group.statuses.map((status) => ({
      key: status,
      disabled: status === entity.status,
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
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            <StatusIcon status={status} size={16} />
            <span>{STATUS_LABELS[status] ?? status}</span>
          </span>
          {status === entity.status && (
            <Check size={12} weight="bold" color={REALM_PALETTE.textTertiary} />
          )}
        </span>
      ),
      onClick: () => {
        if (status !== entity.status) {
          onTransition(status);
        }
      },
    })),
  }));
}

export function buildPriorityMenuItems(params: {
  entity: RealmEntity;
  onPriorityChange: (priority: TaskPriority) => void;
}): NonNullable<MenuProps["items"]> {
  const { entity, onPriorityChange } = params;
  return TASK_PRIORITIES.map((p) => {
    const isCurrent = entity.entityKind === "task" && p === entity.priority;
    return {
      key: p === null ? "none" : String(p),
      disabled: isCurrent,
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
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            {p === null ? (
              <FIELD_ICONS.priority size={13} color="var(--text-5)" />
            ) : (
              <Flag
                size={13}
                weight="fill"
                color={PRIORITY_FLAG_COLORS[p] ?? "#71717a"}
              />
            )}
            <span>{formatPriorityLabel(p)}</span>
          </span>
          {isCurrent && (
            <Check size={12} weight="bold" color={REALM_PALETTE.textTertiary} />
          )}
        </span>
      ),
      onClick: () => {
        if (!isCurrent) {
          onPriorityChange(p);
        }
      },
    };
  });
}

export function buildMoreMenuItems(params: {
  entity: RealmEntity;
  editable: boolean;
  onCopyLink?: (entity: RealmEntity) => void;
  onCopyId: () => void;
  onPopOutNewTab: () => void;
  onCopyMarkdownLink?: (entity: RealmEntity) => void;
  onFocusTask?: (taskId: string) => void;
  onClose: () => void;
  onToggleArchive: () => void;
  onConfirmDelete?: () => void;
}): NonNullable<MenuProps["items"]> {
  const {
    entity,
    editable,
    onCopyLink,
    onCopyId,
    onPopOutNewTab,
    onCopyMarkdownLink,
    onFocusTask,
    onClose,
    onToggleArchive,
    onConfirmDelete,
  } = params;

  const items: NonNullable<MenuProps["items"]> = [];
  if (onCopyLink) {
    items.push({
      key: "copy-link",
      icon: <IconCopyLink size={15} />,
      label: "Copy link",
      onClick: () => onCopyLink(entity),
    });
  }
  items.push({
    key: "copy-id",
    icon: <IconCopyId size={15} />,
    label: "Copy ID",
    onClick: onCopyId,
  });
  items.push({
    key: "new-tab",
    icon: <IconPopOut size={15} />,
    label: "New tab",
    onClick: onPopOutNewTab,
  });
  if (onCopyMarkdownLink) {
    items.push({
      key: "copy-md",
      icon: <IconMarkdown size={15} />,
      label: "Copy Markdown",
      onClick: () => onCopyMarkdownLink(entity),
    });
  }
  if (entity.entityKind === "task" && onFocusTask) {
    items.push(
      { type: "divider" },
      {
        key: "focus",
        icon: <IconFocus size={15} />,
        label: "Zoom in",
        onClick: () => {
          onFocusTask(entity.id);
          onClose();
        },
      },
    );
  }
  if (editable) {
    items.push(
      { type: "divider" },
      {
        key: "archive",
        icon: <IconArchive size={15} />,
        label: entity.archivedAt ? "Unarchive" : "Archive",
        onClick: onToggleArchive,
      },
    );
    if (onConfirmDelete) {
      items.push({
        key: "delete",
        icon: <IconTrash size={15} />,
        label: "Delete",
        danger: true,
        onClick: onConfirmDelete,
      });
    }
  }
  return items;
}
