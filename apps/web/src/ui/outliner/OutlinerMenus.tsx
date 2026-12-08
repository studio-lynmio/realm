import { Check, Flag } from "@phosphor-icons/react";
import type { Row } from "@tanstack/react-table";
import type { App as AntdApp, MenuProps } from "antd";
import type { ReactNode } from "react";
import {
  FIELD_ICONS,
  IconArchive,
  IconFocus,
  IconMarkdown,
  IconMove,
  IconRename,
  IconSidebar,
  IconSubtasks,
  IconTrash,
  KIND_ICONS,
} from "../icons";
import { StatusIcon } from "../StatusTag";
import {
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_LABELS,
} from "../theme";
import {
  type OutlinerTaskItem,
  type OutlinerTreeNode,
  PRIORITY_OPTIONS,
} from "./outlinerTypes";

export function buildStatusMenuItems(
  currentStatus: string,
  nextStatuses: readonly string[],
  getStatusStage?: (status: string) => { key: string; label: string },
): NonNullable<MenuProps["items"]> {
  const allStatuses = Array.from(new Set([currentStatus, ...nextStatuses]));
  const renderStatusLabel = (status: string) => (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        width: "100%",
      }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <StatusIcon status={status} size={16} />
        <span>{STATUS_LABELS[status] ?? status}</span>
      </span>
      {status === currentStatus && (
        <Check size={12} weight="bold" color={REALM_PALETTE.textTertiary} />
      )}
    </span>
  );

  if (!getStatusStage) {
    return allStatuses.map((status) => ({
      key: status,
      disabled: status === currentStatus,
      label: renderStatusLabel(status),
    }));
  }
  const grouped = new Map<
    string,
    {
      label: string;
      children: Array<{
        key: string;
        disabled: boolean;
        label: ReactNode;
      }>;
    }
  >();
  for (const status of allStatuses) {
    const stage = getStatusStage(status);
    const existing = grouped.get(stage.key) ?? {
      label: stage.label,
      children: [],
    };
    existing.children.push({
      key: status,
      disabled: status === currentStatus,
      label: renderStatusLabel(status),
    });
    grouped.set(stage.key, existing);
  }
  return Array.from(grouped.entries()).map(([stageKey, val]) => ({
    type: "group" as const,
    key: stageKey,
    label: val.label,
    children: val.children,
  }));
}

export function buildPriorityMenuItems(currentPriority: string) {
  return PRIORITY_OPTIONS.map((p) => ({
    key: p,
    disabled: p === currentPriority,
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
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {p === "none" ? (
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
        {p === currentPriority && (
          <Check size={12} weight="bold" color={REALM_PALETTE.textTertiary} />
        )}
      </span>
    ),
  }));
}

export function buildTaskContextMenu<TTask extends OutlinerTaskItem>(params: {
  row: Row<OutlinerTreeNode<TTask>>;
  modal: ReturnType<typeof AntdApp.useApp>["modal"];
  getAllowedNextStatuses?: ((task: TTask) => readonly string[]) | undefined;
  onCopyMarkdownLink?: ((task: TTask) => void) | undefined;
  onStartRename: (task: TTask) => void;
  onStartAddSubtask: (row: Row<OutlinerTreeNode<TTask>>) => void;
  onFocusTask: (task: TTask) => void;
  onOpenInDrawer?: ((task: TTask) => void) | undefined;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onChangePriority: (task: TTask, priority: string) => Promise<void> | void;
  onMoveTask?:
    | ((
        taskId: string,
        newParentTaskId: string | null,
        sortOrder: number,
      ) => Promise<void> | void)
    | undefined;
  onToggleArchive?: ((task: TTask) => Promise<void> | void) | undefined;
  onDeleteTask?: ((task: TTask) => Promise<void> | void) | undefined;
  onConvertTaskToContext?:
    | ((task: TTask, contextType: string) => Promise<void> | void)
    | undefined;
  onExpandSubtasks?: ((task: TTask) => void) | undefined;
  onCollapseSubtasks?: ((task: TTask) => void) | undefined;
}): MenuProps {
  const {
    row,
    modal,
    getAllowedNextStatuses,
    onCopyMarkdownLink,
    onStartRename,
    onStartAddSubtask,
    onFocusTask,
    onOpenInDrawer,
    onTransitionStatus,
    onChangePriority,
    onMoveTask,
    onToggleArchive,
    onDeleteTask,
    onConvertTaskToContext,
    onExpandSubtasks,
    onCollapseSubtasks,
  } = params;
  const task = row.original.task;
  const nextStatuses = getAllowedNextStatuses
    ? getAllowedNextStatuses(task)
    : [];

  const topItems: NonNullable<MenuProps["items"]> = [];
  if (onCopyMarkdownLink) {
    topItems.push({
      key: "copy-md-link",
      icon: <IconMarkdown size={15} />,
      label: "Copy Markdown link",
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        onCopyMarkdownLink(task);
      },
    });
  }

  const editViewItems: NonNullable<MenuProps["items"]> = [
    {
      key: "rename",
      icon: <IconRename size={15} />,
      label: "Rename",
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        onStartRename(task);
      },
    },
    {
      key: "add-subtask",
      icon: <IconSubtasks size={15} />,
      label: "Add subtask",
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        onStartAddSubtask(row);
      },
    },
    {
      key: "zoom-in",
      icon: <IconFocus size={15} />,
      label: "Zoom into task",
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        onFocusTask(task);
      },
    },
  ];
  if (row.getCanExpand()) {
    if (onExpandSubtasks) {
      editViewItems.push({
        key: "expand-subtasks",
        icon: <IconSubtasks size={15} />,
        label: "Expand subtasks",
        onClick: ({ domEvent }) => {
          domEvent.stopPropagation();
          onExpandSubtasks(task);
        },
      });
    }
    if (onCollapseSubtasks) {
      editViewItems.push({
        key: "collapse-subtasks",
        icon: <IconSubtasks size={15} />,
        label: "Collapse subtasks",
        onClick: ({ domEvent }) => {
          domEvent.stopPropagation();
          onCollapseSubtasks(task);
        },
      });
    }
  }
  if (onOpenInDrawer) {
    editViewItems.push({
      key: "open-drawer",
      icon: <IconSidebar size={15} />,
      label: "Open to the side",
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        onOpenInDrawer(task);
      },
    });
  }

  const hierarchyItems: NonNullable<MenuProps["items"]> = [];
  if (nextStatuses.length > 0) {
    hierarchyItems.push({
      key: "status",
      icon: <FIELD_ICONS.status size={15} />,
      label: "Status",
      children: Array.from(new Set([task.status, ...nextStatuses])).map(
        (status) => ({
          key: `status:${status}`,
          disabled: status === task.status,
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
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <StatusIcon status={status} size={16} />
                <span>{STATUS_LABELS[status] ?? status}</span>
              </span>
              {status === task.status && (
                <Check
                  size={12}
                  weight="bold"
                  color={REALM_PALETTE.textTertiary}
                />
              )}
            </span>
          ),
          onClick: ({ domEvent }) => {
            domEvent.stopPropagation();
            if (status !== task.status) {
              void onTransitionStatus(task, status);
            }
          },
        }),
      ),
    });
  }
  hierarchyItems.push({
    key: "priority",
    icon: <FIELD_ICONS.priority size={15} />,
    label: "Priority",
    children: PRIORITY_OPTIONS.map((p) => ({
      key: `priority:${p}`,
      disabled: p === task.priority,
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
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            {p === "none" ? (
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
          {p === task.priority && (
            <Check size={12} weight="bold" color={REALM_PALETTE.textTertiary} />
          )}
        </span>
      ),
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        if (p !== task.priority) {
          void onChangePriority(task, p);
        }
      },
    })),
  });
  if (onConvertTaskToContext) {
    hierarchyItems.push({
      key: "convert-to-context",
      icon: <KIND_ICONS.context size={15} />,
      label: "Convert to Context",
      children: [
        { key: "convert:project", label: "Project" },
        { key: "convert:episode", label: "Episode" },
        { key: "convert:sequence", label: "Sequence" },
        { key: "convert:shot", label: "Shot" },
      ].map((opt) => ({
        key: opt.key,
        label: opt.label,
        onClick: ({ domEvent }) => {
          domEvent.stopPropagation();
          void onConvertTaskToContext(task, opt.key.slice("convert:".length));
        },
      })),
    });
  }
  if (row.depth > 0 && onMoveTask) {
    hierarchyItems.push({
      key: "move-top",
      icon: <IconMove size={15} />,
      label: "Move to top level",
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        void onMoveTask(task.id, null, task.sortOrder ?? 1000);
      },
    });
  }

  const items: NonNullable<MenuProps["items"]> = [
    ...(topItems.length > 0 ? [...topItems, { type: "divider" as const }] : []),
    ...editViewItems,
    { type: "divider" as const },
    ...hierarchyItems,
  ];
  if (onToggleArchive || onDeleteTask) {
    items.push({ type: "divider" as const });
  }
  if (onToggleArchive) {
    items.push({
      key: "toggle-archive",
      icon: <IconArchive size={15} />,
      label: task.archivedAt ? "Unarchive" : "Archive",
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        void onToggleArchive(task);
      },
    });
  }
  if (onDeleteTask) {
    items.push({
      key: "delete",
      icon: <IconTrash size={15} />,
      label: "Delete",
      danger: true,
      onClick: ({ domEvent }) => {
        domEvent.stopPropagation();
        modal.confirm({
          title: "Delete this item?",
          content: `"${task.name}" and any nested subtasks will be removed.`,
          okText: "Delete",
          okButtonProps: { danger: true },
          cancelText: "Cancel",
          onOk: () => onDeleteTask(task),
        });
      },
    });
  }

  return { items };
}
