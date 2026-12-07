import { Flag } from "@phosphor-icons/react";
import { App as AntdApp, Button, Dropdown, Typography } from "antd";
import { STATUS_OPTIONS_BY_KIND } from "../../domain/stateMachine";
import {
  type RealmEntity,
  TASK_PRIORITIES,
  type TaskPriority,
} from "../../domain/types";
import { FIELD_ICONS } from "../../ui/icons";
import { StatusIcon } from "../../ui/StatusTag";
import {
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  STATUS_LABELS,
} from "../../ui/theme";

export interface WorkbenchBulkBarProps {
  selectedTaskIds: ReadonlySet<string>;
  entityById: ReadonlyMap<string, RealmEntity>;
  onTransitionStatus: (entity: RealmEntity, toStatus: string) => void;
  onChangePriority: (entity: RealmEntity, priority: TaskPriority) => void;
  onArchive: (entity: RealmEntity) => void;
  onDelete: (entity: RealmEntity) => void;
  onClearSelection: () => void;
}

export function WorkbenchBulkBar({
  selectedTaskIds,
  entityById,
  onTransitionStatus,
  onChangePriority,
  onArchive,
  onDelete,
  onClearSelection,
}: WorkbenchBulkBarProps) {
  const { modal } = AntdApp.useApp();

  return (
    <div
      data-testid="bulk-action-bar"
      style={{
        position: "fixed",
        bottom: 24,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 50,
        backgroundColor: "#1b1b1b",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        borderRadius: 6,
        padding: "6px 12px",
        boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
        display: "flex",
        alignItems: "center",
        gap: 8,
      }}
    >
      <Typography.Text
        strong
        style={{ fontSize: "var(--fs-pill)", color: "var(--text-1)" }}
      >
        {selectedTaskIds.size} selected
      </Typography.Text>

      <Dropdown
        trigger={["click"]}
        menu={{
          items: STATUS_OPTIONS_BY_KIND.task.map((status) => ({
            key: status,
            label: (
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
            ),
          })),
          onClick: ({ key }) => {
            for (const id of selectedTaskIds) {
              const target = entityById.get(id);
              if (target && target.status !== key) {
                onTransitionStatus(target, key);
              }
            }
            onClearSelection();
          },
        }}
      >
        <Button size="small">Status</Button>
      </Dropdown>

      <Dropdown
        trigger={["click"]}
        menu={{
          items: TASK_PRIORITIES.map((p) => ({
            key: p,
            label: (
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
            ),
          })),
          onClick: ({ key }) => {
            for (const id of selectedTaskIds) {
              const target = entityById.get(id);
              if (target?.entityKind === "task") {
                onChangePriority(target, key as TaskPriority);
              }
            }
            onClearSelection();
          },
        }}
      >
        <Button size="small">Priority</Button>
      </Dropdown>

      <Button
        size="small"
        onClick={() => {
          for (const id of selectedTaskIds) {
            const target = entityById.get(id);
            if (target) {
              onArchive(target);
            }
          }
          onClearSelection();
        }}
      >
        Archive
      </Button>

      <Button
        size="small"
        danger
        onClick={() => {
          const count = selectedTaskIds.size;
          modal.confirm({
            title: `Delete ${count} selected item${count > 1 ? "s" : ""}?`,
            content: "Selected items and nested subtasks will be removed.",
            okText: "Delete",
            okButtonProps: { danger: true },
            cancelText: "Cancel",
            onOk: () => {
              for (const id of selectedTaskIds) {
                const target = entityById.get(id);
                if (target) {
                  onDelete(target);
                }
              }
              onClearSelection();
            },
          });
        }}
      >
        Delete
      </Button>

      <Button size="small" type="text" onClick={onClearSelection}>
        Clear
      </Button>
    </div>
  );
}
