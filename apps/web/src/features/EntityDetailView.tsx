import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Breadcrumb,
  Button,
  Descriptions,
  Divider,
  Drawer,
  Input,
  Modal,
  Select,
  Space,
  Tag,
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
import { KindBadge, PriorityTag, StatusTag } from "../ui/StatusTag";
import { TaskOutlinerTable } from "../ui/TaskOutlinerTable";
import { STATUS_LABELS } from "../ui/theme";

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
  onCopyCode?: (entity: RealmEntity) => void;
  onOpenInNewTab?: (entity: RealmEntity) => void;
  onOpenInDrawer?: (task: Task) => void;
  onToggleArchive?: (entity: RealmEntity) => Promise<void> | void;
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
  onCopyCode,
  onOpenInNewTab,
  onOpenInDrawer,
  onToggleArchive,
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
  const closeTarget =
    nextStatuses.find((s) => s === "cancelled" || s === "archived") ?? null;

  const groupedNextStatuses = STATUS_CATEGORY_ORDER.map((category) => ({
    category,
    label: STATUS_CATEGORY_LABELS[category],
    statuses: nextStatuses.filter(
      (s) => getStatusCategory(entity.entityKind, s) === category,
    ),
  })).filter((g) => g.statuses.length > 0);

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          name: name.trim() || entity.name,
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
        <Space>
          <span>{entity.code}</span>
          <KindBadge kind={entity.entityKind} />
          <StatusTag status={entity.status} />
          {entity.archivedAt && <Tag color="default">Archived</Tag>}
        </Space>
        <Space size={6}>
          {onCopyLink && (
            <Button size="small" onClick={() => onCopyLink(entity)}>
              复制链接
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
          {closeTarget && (
            <Button
              size="small"
              danger
              loading={saving}
              onClick={() => void handleTransition(closeTarget)}
            >
              {closeTarget === "cancelled" ? "取消任务" : "封板归档"}
            </Button>
          )}
          <Button size="small" onClick={toggleContainerMode}>
            {containerMode === "modal" ? "Modal ⇄ Drawer" : "Drawer ⇄ Modal"}
          </Button>
        </Space>
      </div>
    </div>
  );

  const subtaskGroups =
    taskSubtree?.subRows && taskSubtree.subRows.length > 0
      ? [
          {
            key: entity.id,
            label: "Subtasks",
            nodes: taskSubtree.subRows,
          },
        ]
      : [];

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
              ? "minmax(0, 1.6fr) minmax(0, 1fr)"
              : "1fr",
          gap: 20,
        }}
      >
        <div>
          <Space orientation="vertical" style={{ width: "100%" }} size="middle">
            <div>
              <Typography.Text strong>名称</Typography.Text>
              <Input
                aria-label="实体名称"
                value={name}
                disabled={!editable || saving}
                onChange={(e) => setName(e.target.value)}
                style={{ marginTop: 4 }}
              />
            </div>

            <div>
              <Typography.Text strong>描述</Typography.Text>
              <Input.TextArea
                aria-label="实体描述"
                rows={3}
                value={description}
                disabled={!editable || saving}
                onChange={(e) => setDescription(e.target.value)}
                style={{ marginTop: 4 }}
              />
            </div>

            <Button
              type="primary"
              disabled={!editable}
              loading={saving}
              onClick={() => void handleSave()}
            >
              保存基础字段
            </Button>
          </Space>

          {entity.entityKind === "task" && (
            <>
              <Divider />
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <Typography.Text strong>
                  Subtasks ({taskSubtree?.doneDescendants ?? 0}/
                  {taskSubtree?.totalDescendants ?? 0})
                </Typography.Text>
                <Space size={4}>
                  {onFocusTask && (
                    <Button
                      size="small"
                      onClick={() => {
                        onFocusTask(entity.id);
                        onClose();
                      }}
                    >
                      聚焦
                    </Button>
                  )}
                  {onCreateSubtask && (
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => {
                        setAddingRootSubtask(true);
                        setRootSubtaskTitle("");
                      }}
                    >
                      + Subtask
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
                    placeholder={`在 ${entity.code} 下新建子任务（Enter 创建，Esc 取消）`}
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
                {...(onCopyCode ? { onCopyCode } : {})}
                {...(onOpenInNewTab ? { onOpenInNewTab } : {})}
                {...(onOpenInDrawer ? { onOpenInDrawer } : {})}
                {...(onToggleArchive ? { onToggleArchive } : {})}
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
            </>
          )}
        </div>

        <div>
          <Typography.Text strong>状态流转</Typography.Text>
          <div style={{ marginTop: 8 }}>
            {groupedNextStatuses.length === 0 ? (
              <Typography.Text type="secondary">
                当前角色无可用状态流转
              </Typography.Text>
            ) : (
              <Space orientation="vertical" size={8} style={{ width: "100%" }}>
                {groupedNextStatuses.map((group) => (
                  <div key={group.category}>
                    <Typography.Text
                      type="secondary"
                      style={{
                        fontSize: 11,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      {group.label}
                    </Typography.Text>
                    <Space wrap>
                      {group.statuses.map((status) => (
                        <Button
                          key={status}
                          size="small"
                          loading={saving}
                          onClick={() => void handleTransition(status)}
                        >
                          → {STATUS_LABELS[status] ?? status}
                        </Button>
                      ))}
                    </Space>
                  </div>
                ))}
              </Space>
            )}
          </div>

          {entity.entityKind === "task" && (
            <>
              <Divider />
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Typography.Text strong>优先级</Typography.Text>
                {editable ? (
                  <Select<TaskPriority>
                    size="small"
                    value={entity.priority}
                    disabled={saving}
                    options={TASK_PRIORITIES.map((p) => ({
                      label: p.toUpperCase(),
                      value: p,
                    }))}
                    onChange={(val) => void handlePriorityChange(val)}
                    style={{ width: 120 }}
                  />
                ) : (
                  <PriorityTag priority={entity.priority} />
                )}
              </div>
            </>
          )}

          <Divider />

          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="ID">{entity.id}</Descriptions.Item>
            <Descriptions.Item label="Subtype">
              {getEntitySubtype(entity)}
            </Descriptions.Item>
            <Descriptions.Item label="Created By">
              {entity.createdBy}
            </Descriptions.Item>
            <Descriptions.Item label="Updated At">
              {entity.updatedAt}
            </Descriptions.Item>
          </Descriptions>

          <Divider />

          <Typography.Text strong>PROV-O 活动记录</Typography.Text>
          <div
            style={{
              marginTop: 8,
              maxHeight: 180,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {provActivities.length === 0 ? (
              <Typography.Text type="secondary">暂无审计记录</Typography.Text>
            ) : (
              provActivities.slice(0, 10).map((act) => (
                <div
                  key={act.id}
                  style={{
                    fontSize: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <Space size={4}>
                    <Tag style={{ margin: 0 }}>{act.activityType}</Tag>
                    <Typography.Text type="secondary">
                      {act.actorSub}
                    </Typography.Text>
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    {act.startedAt.slice(0, 19).replace("T", " ")}
                  </Typography.Text>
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
      width={1020}
      footer={null}
      onCancel={onClose}
      title={headerTitle}
      data-testid="entity-detail-modal"
    >
      {detailContent}
    </Modal>
  );
}
