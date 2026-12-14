import { Flag } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { App as AntdApp, Button, Dropdown, Typography } from "antd";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import { STATUS_OPTIONS_BY_KIND } from "../../domain/stateMachine";
import {
  type RealmEntity,
  TASK_PRIORITIES,
  type Task,
  type TaskPriority,
} from "../../domain/types";
import { FIELD_ICONS } from "../../ui/icons";
import { StatusIcon } from "../../ui/StatusTag";
import {
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  STATUS_LABELS,
} from "../../ui/theme";
import { useUndoOptional } from "../undo/UndoContext";

export interface WorkbenchBulkBarProps {
  selectedTaskIds: ReadonlySet<string>;
  entityById: ReadonlyMap<string, RealmEntity>;
  client?: RealmDataClient;
  auth?: AuthSessionContext;
  onTransitionStatus: (entity: RealmEntity, toStatus: string) => void;
  onChangePriority: (entity: RealmEntity, priority: TaskPriority) => void;
  onArchive: (entity: RealmEntity) => void;
  onDelete: (entity: RealmEntity) => void;
  onClearSelection: () => void;
}

export function WorkbenchBulkBar({
  selectedTaskIds,
  entityById,
  client,
  auth,
  onTransitionStatus,
  onChangePriority,
  onArchive,
  onDelete,
  onClearSelection,
}: WorkbenchBulkBarProps) {
  const { modal } = AntdApp.useApp();
  const queryClient = useQueryClient();
  const undo = useUndoOptional();

  const handleBatchStatus = async (key: string) => {
    const targets: RealmEntity[] = [];
    for (const id of selectedTaskIds) {
      const target = entityById.get(id);
      if (target && target.status !== key) {
        targets.push(target);
      }
    }
    if (targets.length === 0) {
      onClearSelection();
      return;
    }
    if (!client || !auth) {
      for (const target of targets) {
        onTransitionStatus(target, key);
      }
      onClearSelection();
      return;
    }
    const prevMap = targets.map((t) => ({ id: t.id, status: t.status }));
    await Promise.all(
      targets.map((t) =>
        client.transitionEntityStatus(
          t.id,
          key,
          `Batch transition to ${key}`,
          auth,
        ),
      ),
    );
    onClearSelection();
    await queryClient.invalidateQueries({ queryKey: ["entities"] });
    if (undo && !undo.isApplying) {
      undo.pushUndo(
        {
          category: "batch",
          label: `Move ${targets.length} tasks to ${STATUS_LABELS[key] ?? key}`,
          undo: async () => {
            await Promise.all(
              prevMap.map((p) =>
                client.transitionEntityStatus(
                  p.id,
                  p.status,
                  "Revert batch status",
                  auth,
                ),
              ),
            );
            await queryClient.invalidateQueries({ queryKey: ["entities"] });
          },
          redo: async () => {
            await Promise.all(
              targets.map((t) =>
                client.transitionEntityStatus(
                  t.id,
                  key,
                  `Redo batch transition to ${key}`,
                  auth,
                ),
              ),
            );
            await queryClient.invalidateQueries({ queryKey: ["entities"] });
          },
        },
        {
          showToast: true,
          toastTitle: `Status of ${targets.length} tasks set to ${STATUS_LABELS[key] ?? key}`,
        },
      );
    }
  };

  const handleBatchPriority = async (key: TaskPriority) => {
    const targets: Task[] = [];
    for (const id of selectedTaskIds) {
      const target = entityById.get(id);
      if (target?.entityKind === "task" && (target as Task).priority !== key) {
        targets.push(target as Task);
      }
    }
    if (targets.length === 0) {
      onClearSelection();
      return;
    }
    if (!client || !auth) {
      for (const target of targets) {
        onChangePriority(target, key);
      }
      onClearSelection();
      return;
    }
    const prevMap = targets.map((t) => ({ id: t.id, priority: t.priority }));
    await Promise.all(
      targets.map((t) =>
        client.updateEntity(
          { id: t.id, entityKind: "task", priority: key },
          auth,
        ),
      ),
    );
    onClearSelection();
    await queryClient.invalidateQueries({ queryKey: ["entities"] });
    if (undo && !undo.isApplying) {
      undo.pushUndo(
        {
          category: "batch",
          label: `Set priority of ${targets.length} tasks to ${formatPriorityLabel(key)}`,
          undo: async () => {
            await Promise.all(
              prevMap.map((p) =>
                client.updateEntity(
                  { id: p.id, entityKind: "task", priority: p.priority },
                  auth,
                ),
              ),
            );
            await queryClient.invalidateQueries({ queryKey: ["entities"] });
          },
          redo: async () => {
            await Promise.all(
              targets.map((t) =>
                client.updateEntity(
                  { id: t.id, entityKind: "task", priority: key },
                  auth,
                ),
              ),
            );
            await queryClient.invalidateQueries({ queryKey: ["entities"] });
          },
        },
        {
          showToast: true,
          toastTitle: `Priority of ${targets.length} tasks set to ${formatPriorityLabel(key)}`,
        },
      );
    }
  };

  const handleBatchArchive = async () => {
    const targets: RealmEntity[] = [];
    for (const id of selectedTaskIds) {
      const target = entityById.get(id);
      if (target && !target.archivedAt) {
        targets.push(target);
      }
    }
    if (targets.length === 0) {
      onClearSelection();
      return;
    }
    if (!client || !auth) {
      for (const target of targets) {
        onArchive(target);
      }
      onClearSelection();
      return;
    }
    await Promise.all(
      targets.map((t) => client.setEntityArchived(t.id, true, auth)),
    );
    onClearSelection();
    await queryClient.invalidateQueries({ queryKey: ["entities"] });
    if (undo && !undo.isApplying) {
      undo.pushUndo(
        {
          category: "batch",
          label: `Archive ${targets.length} tasks`,
          undo: async () => {
            await Promise.all(
              targets.map((t) => client.setEntityArchived(t.id, false, auth)),
            );
            await queryClient.invalidateQueries({ queryKey: ["entities"] });
          },
          redo: async () => {
            await Promise.all(
              targets.map((t) => client.setEntityArchived(t.id, true, auth)),
            );
            await queryClient.invalidateQueries({ queryKey: ["entities"] });
          },
        },
        {
          showToast: true,
          toastTitle: `Archived ${targets.length} tasks`,
        },
      );
    }
  };

  const handleBatchDelete = async () => {
    const ids = Array.from(selectedTaskIds);
    const count = ids.length;
    if (count === 0) return;

    const performDelete = async () => {
      if (!client || !auth) {
        for (const id of ids) {
          const target = entityById.get(id);
          if (target) {
            onDelete(target);
          }
        }
        onClearSelection();
        return;
      }
      await client.softDeleteEntities(ids, auth);
      onClearSelection();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["entities"] }),
        queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        queryClient.invalidateQueries({ queryKey: ["trash"] }),
      ]);
      if (undo && !undo.isApplying) {
        undo.pushUndo(
          {
            category: "batch",
            label: `Delete ${count} tasks`,
            undo: async () => {
              await client.restoreEntities(ids, false, auth);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["entities"] }),
                queryClient.invalidateQueries({ queryKey: ["relationships"] }),
              ]);
            },
            redo: async () => {
              await client.softDeleteEntities(ids, auth);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["entities"] }),
                queryClient.invalidateQueries({ queryKey: ["relationships"] }),
              ]);
            },
          },
          {
            showToast: true,
            toastTitle: `Deleted ${count} tasks`,
          },
        );
      }
    };

    if (count < 5) {
      await performDelete();
    } else {
      modal.confirm({
        title: `Delete ${count} selected item${count > 1 ? "s" : ""}?`,
        content: "Selected items and nested subtasks will be removed.",
        okText: "Delete",
        okButtonProps: { danger: true },
        cancelText: "Cancel",
        onOk: performDelete,
      });
    }
  };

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
            void handleBatchStatus(key);
          },
        }}
      >
        <Button size="small">Status</Button>
      </Dropdown>

      <Dropdown
        trigger={["click"]}
        menu={{
          items: TASK_PRIORITIES.map((p) => ({
            key: p === null ? "none" : String(p),
            label: (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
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
            ),
          })),
          onClick: ({ key }) => {
            void handleBatchPriority(key === "none" ? null : Number(key));
          },
        }}
      >
        <Button size="small">Priority</Button>
      </Dropdown>

      <Button size="small" onClick={() => void handleBatchArchive()}>
        Archive
      </Button>

      <Button size="small" danger onClick={() => void handleBatchDelete()}>
        Delete
      </Button>

      <Button size="small" type="text" onClick={onClearSelection}>
        Clear
      </Button>
    </div>
  );
}
