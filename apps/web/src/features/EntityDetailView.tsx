import { CopySimple, Flag, Plus } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Breadcrumb,
  Button,
  Drawer,
  Dropdown,
  Input,
  type MenuProps,
  Modal,
  message,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import {
  canEditEntity,
  getAllowedNextStatuses,
  getStatusCategory,
  STATUS_CATEGORY_LABELS,
  STATUS_CATEGORY_ORDER,
} from "../domain/stateMachine";
import {
  getSubtreeForTask,
  getTaskBreadcrumbs,
  isDescendantTask,
} from "../domain/taskTree";
import {
  getEntitySubtype,
  type ProvActivity,
  type RealmEntity,
  type Relationship,
  TASK_PRIORITIES,
  type Task,
  type TaskPriority,
} from "../domain/types";
import { KindBadge, PriorityTag, StatusIcon, StatusTag } from "../ui/StatusTag";
import { TaskOutlinerTable } from "../ui/TaskOutlinerTable";
import {
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_LABELS,
} from "../ui/theme";

export type DetailContainerMode = "modal" | "drawer";

const DETAIL_MODE_STORAGE_KEY = "realm.detailViewMode";

export function readStoredDetailMode(): DetailContainerMode {
  if (typeof window === "undefined") {
    return "modal";
  }
  try {
    const val = window.localStorage.getItem(DETAIL_MODE_STORAGE_KEY);
    return val === "drawer" ? "drawer" : "modal";
  } catch {
    return "modal";
  }
}

function formatProvActivity(act: ProvActivity): string {
  const actor = act.actorSub || "system";
  const payload = act.payload;
  const fromStatus =
    typeof payload.from_status === "string"
      ? payload.from_status
      : typeof payload.fromStatus === "string"
        ? payload.fromStatus
        : null;
  const toStatus =
    typeof payload.to_status === "string"
      ? payload.to_status
      : typeof payload.toStatus === "string"
        ? payload.toStatus
        : null;

  switch (act.activityType) {
    case "create":
      return `${actor} created this item`;
    case "status_transition":
      if (fromStatus && toStatus) {
        const fromLabel = STATUS_LABELS[fromStatus] ?? fromStatus;
        const toLabel = STATUS_LABELS[toStatus] ?? toStatus;
        return `${actor} changed status from ${fromLabel} to ${toLabel}`;
      }
      if (toStatus) {
        const toLabel = STATUS_LABELS[toStatus] ?? toStatus;
        return `${actor} changed status to ${toLabel}`;
      }
      return `${actor} updated status`;
    case "archive":
      if (payload.action === "soft_delete") {
        return `${actor} deleted this item`;
      }
      return payload.archived === false
        ? `${actor} unarchived this item`
        : `${actor} archived this item`;
    case "update":
      if (payload.archived === true) {
        return `${actor} archived this item`;
      }
      if (payload.archived === false) {
        return `${actor} unarchived this item`;
      }
      if (
        payload.action === "move_task" ||
        "parent_task_id" in payload ||
        "sort_order" in payload
      ) {
        return `${actor} moved this task`;
      }
      return `${actor} updated details`;
    default:
      return `${actor} performed ${act.activityType}`;
  }
}

export interface EntityDetailViewProps {
  entity: RealmEntity | null;
  client: RealmDataClient;
  auth: AuthSessionContext;
  allTasks?: readonly Task[];
  relationships?: readonly Relationship[];
  containerMode?: DetailContainerMode;
  onContainerModeChange?: (mode: DetailContainerMode) => void;
  onClose: () => void;
  onUpdated: (updated: RealmEntity) => void;
  onSelectEntityId?: (id: string) => void;
  onFocusTask?: (taskId: string) => void;
  onCopyLink?: (entity: RealmEntity) => void;
  onCopyMarkdownLink?: (entity: RealmEntity) => void;
  onCopyCode?: (entity: RealmEntity) => void;
  onOpenInNewTab?: (entity: RealmEntity) => void;
  onOpenInDrawer?: (task: Task) => void;
  onToggleArchive?: (entity: RealmEntity) => Promise<void> | void;
  onDeleteEntity?: (entity: RealmEntity) => Promise<void> | void;
  onRenameTask?: (task: Task, nextName: string) => Promise<void> | void;
  onCreateSubtask?: (parentTask: Task, title: string) => Promise<void> | void;
  onTransitionTaskStatus?: (
    task: Task,
    toStatus: string,
  ) => Promise<void> | void;
  onChangeTaskPriority?: (task: Task, priority: string) => Promise<void> | void;
  onMoveTask?: (
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number,
  ) => Promise<void> | void;
}

export function EntityDetailView({
  entity,
  client,
  auth,
  allTasks = [],
  relationships = [],
  containerMode: controlledContainerMode,
  onContainerModeChange,
  onClose,
  onUpdated,
  onSelectEntityId,
  onFocusTask,
  onCopyLink,
  onCopyMarkdownLink,
  onCopyCode,
  onOpenInNewTab,
  onOpenInDrawer,
  onToggleArchive,
  onDeleteEntity,
  onRenameTask,
  onCreateSubtask,
  onTransitionTaskStatus,
  onChangeTaskPriority,
  onMoveTask,
}: EntityDetailViewProps) {
  const [internalContainerMode, setInternalContainerMode] =
    useState<DetailContainerMode>(() => readStoredDetailMode());
  const containerMode = controlledContainerMode ?? internalContainerMode;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addingRootSubtask, setAddingRootSubtask] = useState(false);
  const [rootSubtaskTitle, setRootSubtaskTitle] = useState("");
  const [submittingRootSubtask, setSubmittingRootSubtask] = useState(false);

  useEffect(() => {
    if (entity) {
      setName(entity.name);
      setDescription(entity.description);
      setErrorMsg(null);
      setAddingRootSubtask(false);
      setRootSubtaskTitle("");
    }
  }, [entity]);

  const toggleContainerMode = () => {
    const next: DetailContainerMode =
      containerMode === "modal" ? "drawer" : "modal";
    try {
      window.localStorage.setItem(DETAIL_MODE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (onContainerModeChange) {
      onContainerModeChange(next);
    } else {
      setInternalContainerMode(next);
    }
  };

  const taskSubtree = useMemo(() => {
    if (entity?.entityKind !== "task") {
      return null;
    }
    return getSubtreeForTask(entity.id, allTasks, relationships);
  }, [entity, allTasks, relationships]);

  const parentBreadcrumbs = useMemo(() => {
    if (entity?.entityKind !== "task") {
      return [];
    }
    const chain = getTaskBreadcrumbs(entity.id, allTasks, relationships);
    return chain.length > 1 ? chain.slice(0, -1) : [];
  }, [entity, allTasks, relationships]);

  const { data: provActivities = [] } = useQuery<ProvActivity[]>({
    queryKey: ["prov", entity?.id ?? "none", auth.role, auth.sub],
    queryFn: () =>
      entity ? client.listProvActivities(entity.id, auth) : Promise.resolve([]),
    enabled: Boolean(entity),
  });

  if (!entity) {
    return null;
  }

  const transitionCtx = {
    role: auth.role,
    sub: auth.sub,
    actorId: auth.actorId,
    entity,
  };
  const editable = canEditEntity(transitionCtx);
  const nextStatuses = getAllowedNextStatuses(transitionCtx);

  const groupedNextStatuses = STATUS_CATEGORY_ORDER.map((category) => ({
    category,
    label: STATUS_CATEGORY_LABELS[category],
    statuses: nextStatuses.filter(
      (s) => getStatusCategory(entity.entityKind, s) === category,
    ),
  })).filter((g) => g.statuses.length > 0);

  const handleAutoSaveName = async () => {
    const trimmed = name.trim();
    if (!editable || !trimmed || trimmed === entity.name) {
      setName(entity.name);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          name: trimmed,
        },
        auth,
      );
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAutoSaveDescription = async () => {
    if (!editable || description === entity.description) {
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          description,
        },
        auth,
      );
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (toStatus: string) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.transitionEntityStatus(
        entity.id,
        toStatus,
        `UI transition to ${toStatus}`,
        auth,
      );
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePriorityChange = async (priority: TaskPriority) => {
    if (entity.entityKind !== "task") {
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: "task",
          priority,
        },
        auth,
      );
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchived = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.setEntityArchived(
        entity.id,
        !entity.archivedAt,
        auth,
      );
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = () => {
    if (!onDeleteEntity) {
      return;
    }
    Modal.confirm({
      title: "Delete this item?",
      content: `"${entity.name}" and any nested subtasks will be removed.`,
      okText: "Delete",
      okButtonProps: { danger: true },
      cancelText: "Cancel",
      onOk: () => onDeleteEntity(entity),
    });
  };

  const handleCopyId = () => {
    if (onCopyCode) {
      onCopyCode(entity);
      return;
    }
    if (typeof window !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(entity.code);
    }
    void message.success("ID copied");
  };

  const submitRootSubtask = async () => {
    if (entity.entityKind !== "task" || !onCreateSubtask) {
      return;
    }
    const trimmed = rootSubtaskTitle.trim();
    if (!trimmed || submittingRootSubtask) {
      setAddingRootSubtask(false);
      return;
    }
    setSubmittingRootSubtask(true);
    try {
      await onCreateSubtask(entity, trimmed);
      setAddingRootSubtask(false);
      setRootSubtaskTitle("");
    } finally {
      setSubmittingRootSubtask(false);
    }
  };

  const statusMenuItems: NonNullable<MenuProps["items"]> =
    groupedNextStatuses.map((group) => ({
      type: "group" as const,
      key: group.category,
      label: group.label,
      children: group.statuses.map((status) => ({
        key: status,
        icon: <StatusIcon status={status} size={12} />,
        label: STATUS_LABELS[status] ?? status,
        onClick: () => void handleTransition(status),
      })),
    }));

  const priorityMenuItems: NonNullable<MenuProps["items"]> =
    TASK_PRIORITIES.map((p) => ({
      key: p,
      icon: (
        <Flag
          size={13}
          weight="fill"
          color={PRIORITY_FLAG_COLORS[p] ?? "#71717a"}
        />
      ),
      label: formatPriorityLabel(p),
      disabled: entity.entityKind === "task" && p === entity.priority,
      onClick: () => void handlePriorityChange(p),
    }));

  const subtaskGroups =
    entity.entityKind === "task" && taskSubtree?.subRows
      ? [
          {
            key: "subtasks",
            label: "Subtasks",
            nodes: taskSubtree.subRows,
          },
        ]
      : [];

  const headerTitle = (
    <div style={{ paddingRight: 28 }}>
      {parentBreadcrumbs.length > 0 && (
        <div style={{ marginBottom: 4 }}>
          <Breadcrumb
            items={parentBreadcrumbs.map((crumb) => ({
              title: (
                <Button
                  type="link"
                  size="small"
                  style={{ padding: 0, height: "auto", fontSize: 12 }}
                  onClick={() => onSelectEntityId?.(crumb.id)}
                >
                  {crumb.code} · {crumb.name}
                </Button>
              ),
            }))}
          />
        </div>
      )}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <Space size={8}>
          <KindBadge kind={entity.entityKind} />
          <Tooltip title={`Copy ID: ${entity.code}`}>
            <button
              type="button"
              aria-label={`Copy ID ${entity.code}`}
              onClick={handleCopyId}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 7px",
                borderRadius: 4,
                border: `1px solid ${REALM_PALETTE.border}`,
                backgroundColor: "transparent",
                color: REALM_PALETTE.textTertiary,
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                cursor: "pointer",
              }}
            >
              <CopySimple size={12} weight="fill" />
              <span>ID</span>
            </button>
          </Tooltip>
          {entity.archivedAt && (
            <Tag color="default" style={{ borderRadius: 4 }}>
              Archived
            </Tag>
          )}
        </Space>
        <Space size={6}>
          {onCopyLink && (
            <Button size="small" onClick={() => onCopyLink(entity)}>
              Copy link
            </Button>
          )}
          {onCopyMarkdownLink && (
            <Button size="small" onClick={() => onCopyMarkdownLink(entity)}>
              Copy Markdown
            </Button>
          )}
          {editable && (
            <Button
              size="small"
              loading={saving}
              onClick={() => void handleToggleArchived()}
            >
              {entity.archivedAt ? "Unarchive" : "Archive"}
            </Button>
          )}
          {editable && onDeleteEntity && (
            <Button
              size="small"
              danger
              loading={saving}
              onClick={handleDeleteConfirm}
            >
              Delete
            </Button>
          )}
          <Button size="small" onClick={toggleContainerMode}>
            {containerMode === "modal" ? "Modal ⇄ Drawer" : "Drawer ⇄ Modal"}
          </Button>
        </Space>
      </div>
    </div>
  );

  const detailContent = (
    <div>
      {errorMsg && (
        <Alert
          type="error"
          showIcon
          title={errorMsg}
          style={{ marginBottom: 16 }}
        />
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            containerMode === "modal"
              ? "minmax(0, 1.55fr) minmax(260px, 0.9fr)"
              : "1fr",
          gap: 24,
          alignItems: "start",
        }}
      >
        {/* Left Workspace */}
        <div style={{ minWidth: 0 }}>
          <Input
            aria-label="Entity name"
            variant="borderless"
            value={name}
            disabled={!editable || saving}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void handleAutoSaveName()}
            onPressEnter={() => void handleAutoSaveName()}
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: REALM_PALETTE.textPrimary,
              padding: "2px 0",
              marginBottom: 14,
            }}
          />

          {/* Compact 2-column property grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "84px minmax(0, 1fr) 84px minmax(0, 1fr)",
              gap: "10px 14px",
              alignItems: "center",
              padding: "10px 0",
              borderTop: `1px solid ${REALM_PALETTE.border}`,
              borderBottom: `1px solid ${REALM_PALETTE.border}`,
              marginBottom: 16,
              fontSize: 12,
            }}
          >
            <span style={{ color: REALM_PALETTE.textTertiary }}>Status</span>
            <div>
              {statusMenuItems.length > 0 ? (
                <Dropdown
                  trigger={["click"]}
                  menu={{ items: statusMenuItems }}
                  disabled={saving}
                >
                  <button
                    type="button"
                    aria-label="Change status"
                    className="realm-cell-trigger"
                    style={{ width: "auto" }}
                  >
                    <StatusTag status={entity.status} />
                  </button>
                </Dropdown>
              ) : (
                <StatusTag status={entity.status} />
              )}
            </div>

            <span style={{ color: REALM_PALETTE.textTertiary }}>Priority</span>
            <div>
              {entity.entityKind === "task" ? (
                editable ? (
                  <Dropdown
                    trigger={["click"]}
                    menu={{ items: priorityMenuItems }}
                    disabled={saving}
                  >
                    <button
                      type="button"
                      aria-label="Change priority"
                      className="realm-cell-trigger"
                      style={{ width: "auto" }}
                    >
                      <PriorityTag priority={entity.priority} />
                    </button>
                  </Dropdown>
                ) : (
                  <PriorityTag priority={entity.priority} />
                )
              ) : (
                <Typography.Text type="secondary">—</Typography.Text>
              )}
            </div>

            <span style={{ color: REALM_PALETTE.textTertiary }}>Subtype</span>
            <Typography.Text style={{ fontSize: 12 }}>
              {getEntitySubtype(entity)}
            </Typography.Text>

            <span style={{ color: REALM_PALETTE.textTertiary }}>
              Created By
            </span>
            <Typography.Text style={{ fontSize: 12 }}>
              {entity.createdBy}
            </Typography.Text>
          </div>

          {/* Description */}
          <div style={{ marginBottom: 16 }}>
            <Input.TextArea
              aria-label="Entity description"
              variant="borderless"
              autoSize={{ minRows: 2, maxRows: 8 }}
              placeholder="Add description..."
              value={description}
              disabled={!editable || saving}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => void handleAutoSaveDescription()}
              style={{
                padding: "4px 0",
                color: REALM_PALETTE.textBody,
                fontSize: 13,
              }}
            />
          </div>

          {entity.entityKind === "task" && (
            <div
              style={{
                borderTop: `1px solid ${REALM_PALETTE.border}`,
                paddingTop: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <Typography.Text strong style={{ fontSize: 13 }}>
                  Subtasks ({taskSubtree?.doneDescendants ?? 0}/
                  {taskSubtree?.totalDescendants ?? 0})
                </Typography.Text>
                <Space size={6}>
                  {onFocusTask && (
                    <Button
                      size="small"
                      onClick={() => {
                        onFocusTask(entity.id);
                        onClose();
                      }}
                    >
                      Focus
                    </Button>
                  )}
                  {onCreateSubtask && (
                    <Button
                      size="small"
                      type="primary"
                      icon={<Plus size={12} weight="fill" />}
                      onClick={() => {
                        setAddingRootSubtask(true);
                        setRootSubtaskTitle("");
                      }}
                    >
                      Subtask
                    </Button>
                  )}
                </Space>
              </div>

              {addingRootSubtask && (
                <div style={{ marginBottom: 8 }}>
                  <Input
                    size="small"
                    autoFocus
                    disabled={submittingRootSubtask}
                    placeholder={`Add subtask under ${entity.code} (Enter to create, Esc to cancel)`}
                    value={rootSubtaskTitle}
                    onChange={(e) => setRootSubtaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        void submitRootSubtask();
                      } else if (e.key === "Escape") {
                        setAddingRootSubtask(false);
                        setRootSubtaskTitle("");
                      }
                    }}
                  />
                </div>
              )}

              <TaskOutlinerTable<Task>
                compact
                showGroupHeaders={false}
                rootTaskId={entity.id}
                groups={subtaskGroups}
                getAllowedNextStatuses={(task) =>
                  getAllowedNextStatuses({
                    role: auth.role,
                    sub: auth.sub,
                    actorId: auth.actorId,
                    entity: task,
                  })
                }
                getStatusStage={(status) => {
                  const cat = getStatusCategory("task", status);
                  return { key: cat, label: STATUS_CATEGORY_LABELS[cat] };
                }}
                isDescendant={(ancestorId, candidateId) =>
                  isDescendantTask(ancestorId, candidateId, relationships)
                }
                onOpenDetail={(task) => onSelectEntityId?.(task.id)}
                onFocusTask={(task) => {
                  onFocusTask?.(task.id);
                  onClose();
                }}
                {...(onCopyLink ? { onCopyLink } : {})}
                {...(onCopyMarkdownLink ? { onCopyMarkdownLink } : {})}
                {...(onCopyCode ? { onCopyCode } : {})}
                {...(onOpenInNewTab ? { onOpenInNewTab } : {})}
                {...(onOpenInDrawer ? { onOpenInDrawer } : {})}
                {...(onToggleArchive ? { onToggleArchive } : {})}
                {...(onDeleteEntity ? { onDeleteTask: onDeleteEntity } : {})}
                onRenameTask={(task, nextName) => {
                  if (onRenameTask) {
                    return onRenameTask(task, nextName);
                  }
                }}
                onCreateSubtask={(parentTask, title) => {
                  if (onCreateSubtask) {
                    return onCreateSubtask(parentTask, title);
                  }
                }}
                onTransitionStatus={(task, toStatus) => {
                  if (onTransitionTaskStatus) {
                    return onTransitionTaskStatus(task, toStatus);
                  }
                }}
                onChangePriority={(task, priority) => {
                  if (onChangeTaskPriority) {
                    return onChangeTaskPriority(task, priority);
                  }
                }}
                {...(onMoveTask ? { onMoveTask } : {})}
              />
            </div>
          )}
        </div>

        {/* Right Activity Rail */}
        <div
          data-testid="entity-activity-rail"
          style={
            containerMode === "modal"
              ? {
                  borderLeft: `1px solid ${REALM_PALETTE.border}`,
                  paddingLeft: 20,
                  minHeight: 320,
                }
              : {
                  borderTop: `1px solid ${REALM_PALETTE.border}`,
                  paddingTop: 16,
                }
          }
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 14,
            }}
          >
            <Typography.Text strong style={{ fontSize: 13 }}>
              Activity
            </Typography.Text>
            <Typography.Text
              style={{ fontSize: 11, color: REALM_PALETTE.textTertiary }}
            >
              Created {entity.createdAt.slice(0, 10)}
            </Typography.Text>
          </div>

          <div
            style={{
              maxHeight: 420,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            {provActivities.length === 0 ? (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                No activity yet
              </Typography.Text>
            ) : (
              provActivities.slice(0, 20).map((act) => (
                <div
                  key={act.id}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      backgroundColor: REALM_PALETTE.accent,
                      marginTop: 6,
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        color: REALM_PALETTE.textBody,
                        lineHeight: 1.45,
                        wordBreak: "break-word",
                      }}
                    >
                      {formatProvActivity(act)}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: REALM_PALETTE.textMuted,
                        marginTop: 2,
                      }}
                    >
                      {act.startedAt.slice(0, 19).replace("T", " ")}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (containerMode === "drawer") {
    return (
      <Drawer
        open
        size={680}
        onClose={onClose}
        title={headerTitle}
        data-testid="entity-detail-drawer"
      >
        {detailContent}
      </Drawer>
    );
  }

  return (
    <Modal
      open
      width={1060}
      footer={null}
      onCancel={onClose}
      title={headerTitle}
      data-testid="entity-detail-modal"
    >
      {detailContent}
    </Modal>
  );
}
