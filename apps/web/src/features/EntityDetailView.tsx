import {
  ArrowSquareOut,
  ArrowsLeftRight,
  CaretDoubleLeft,
  CaretDoubleRight,
  Check,
  CopySimple,
  CrosshairSimple,
  DotsThree,
  Flag,
  Pulse,
  SidebarSimple,
  SignOut,
  X,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  App as AntdApp,
  Button,
  DatePicker,
  Drawer,
  Dropdown,
  Input,
  InputNumber,
  type MenuProps,
  Modal,
  Popover,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import dayjs from "dayjs";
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
  TASK_TYPES,
  type Task,
  type TaskKind,
  type TaskPriority,
  type TaskType,
} from "../domain/types";
import {
  InlineTaskComposer,
  type InlineTaskDraft,
} from "../ui/InlineTaskComposer";
import {
  FIELD_ICONS,
  IconAdd,
  IconArchive,
  IconBlocking,
  IconChevronDown,
  IconCopyId,
  IconCopyLink,
  IconFocus,
  IconMarkdown,
  IconMilestone,
  IconPopOut,
  IconServiceTask,
  IconSubtasks,
  IconTrash,
  IconWaitingOn,
  KIND_ICONS,
} from "../ui/icons";
import { KindBadge, PriorityTag, StatusIcon, StatusTag } from "../ui/StatusTag";
import { StatusGlyph } from "../ui/status-glyph";
import { TaskOutlinerTable } from "../ui/TaskOutlinerTable";
import {
  ESTIMATE_DAY_PRESETS,
  formatHoursAsDays,
  formatPriorityLabel,
  HOURS_PER_WORKDAY,
  hoursToDays,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_LABELS,
} from "../ui/theme";

export type DetailContainerMode = "modal" | "drawer";
type RightPanelTab = "activity" | "relationships";

const DETAIL_MODE_STORAGE_KEY = "realm.detailViewMode";
const RIGHT_COLLAPSED_STORAGE_KEY = "realm.detailRightCollapsed";

function formatSubtypeLabel(raw: string): string {
  return raw
    .split("_")
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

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

function readStoredRightCollapsed(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(RIGHT_COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    return false;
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
  onCreateSubtask?: (
    parentTask: Task,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void> | void;
  composerVisibleFields?: readonly string[];
  composerFieldOptions?: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: (keys: string[]) => void;
  taskTypeOptions?: readonly string[];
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
  composerVisibleFields = ["dates", "priority", "estimate"],
  composerFieldOptions = [
    { key: "dates", label: "Dates" },
    { key: "priority", label: "Priority" },
    { key: "estimate", label: "Estimate" },
    { key: "taskType", label: "Task Type" },
    { key: "taskKind", label: "Task Kind" },
  ],
  onChangeComposerFields,
  taskTypeOptions,
}: EntityDetailViewProps) {
  const { modal, message } = AntdApp.useApp();
  const [internalContainerMode, setInternalContainerMode] =
    useState<DetailContainerMode>(() => readStoredDetailMode());
  const containerMode = controlledContainerMode ?? internalContainerMode;
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(() =>
    readStoredRightCollapsed(),
  );
  const [rightTab, setRightTab] = useState<RightPanelTab>("activity");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addingRootSubtask, setAddingRootSubtask] = useState(false);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  useEffect(() => {
    if (entity) {
      setName(entity.name);
      setDescription(entity.description);
      setErrorMsg(null);
      setAddingRootSubtask(false);
      setMoveMenuOpen(false);
      setMoreMenuOpen(false);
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

  const toggleRightCollapsed = () => {
    setRightCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(RIGHT_COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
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

  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of allTasks) {
      map.set(t.id, t);
    }
    return map;
  }, [allTasks]);

  const { waitingOnTasks, blockingTasks } = useMemo(() => {
    if (entity?.entityKind !== "task") {
      return { waitingOnTasks: [] as Task[], blockingTasks: [] as Task[] };
    }
    const waitingOn: Task[] = [];
    const blocking: Task[] = [];
    for (const rel of relationships) {
      if (rel.relationshipType !== "DEPENDS_ON") {
        continue;
      }
      if (rel.sourceId === entity.id) {
        const target = taskById.get(rel.targetId);
        if (target && target.status !== "done") {
          waitingOn.push(target);
        }
      }
      if (entity.status !== "done" && rel.targetId === entity.id) {
        const source = taskById.get(rel.sourceId);
        if (
          source &&
          source.status !== "done" &&
          source.status !== "cancelled"
        ) {
          blocking.push(source);
        }
      }
    }
    return { waitingOnTasks: waitingOn, blockingTasks: blocking };
  }, [entity, relationships, taskById]);

  const entityRelationships = useMemo(() => {
    if (!entity) {
      return [];
    }
    return relationships.filter(
      (r) => r.sourceId === entity.id || r.targetId === entity.id,
    );
  }, [entity, relationships]);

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

  const allSelectableStatuses =
    nextStatuses.length > 0
      ? Array.from(new Set([entity.status, ...nextStatuses]))
      : [];

  const groupedNextStatuses = STATUS_CATEGORY_ORDER.map((category) => ({
    category,
    label: STATUS_CATEGORY_LABELS[category],
    statuses: allSelectableStatuses.filter(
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

  const handleTaskTypeChange = async (taskType: TaskType) => {
    if (entity.entityKind !== "task" || !editable) {
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: "task",
          taskType,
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

  const handleTaskKindChange = async (taskKind: TaskKind) => {
    if (entity.entityKind !== "task" || !editable) {
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: "task",
          taskKind,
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

  const handleEstimateChange = async (nextHours: number | null) => {
    if (entity.entityKind !== "task" || !editable) {
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        nextHours !== null
          ? {
              id: entity.id,
              entityKind: "task",
              estimatedHours: nextHours,
            }
          : {
              id: entity.id,
              entityKind: "task",
              clearEstimatedHours: true,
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
    modal.confirm({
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

  const handlePopOutNewTab = () => {
    if (onOpenInNewTab) {
      onOpenInNewTab(entity);
      return;
    }
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("kind", entity.entityKind);
      url.searchParams.set("detail", entity.id);
      window.open(url.toString(), "_blank", "noopener,noreferrer");
    }
  };

  const statusMenuItems: NonNullable<MenuProps["items"]> =
    groupedNextStatuses.map((group) => ({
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
              <Check
                size={12}
                weight="bold"
                color={REALM_PALETTE.textTertiary}
              />
            )}
          </span>
        ),
        onClick: () => {
          if (status !== entity.status) {
            void handleTransition(status);
          }
        },
      })),
    }));

  const priorityMenuItems: NonNullable<MenuProps["items"]> =
    TASK_PRIORITIES.map((p) => {
      const isCurrent = entity.entityKind === "task" && p === entity.priority;
      return {
        key: p,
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
            {isCurrent && (
              <Check
                size={12}
                weight="bold"
                color={REALM_PALETTE.textTertiary}
              />
            )}
          </span>
        ),
        onClick: () => {
          if (!isCurrent) {
            void handlePriorityChange(p);
          }
        },
      };
    });

  const moreMenuItems: NonNullable<MenuProps["items"]> = [];
  if (onCopyLink) {
    moreMenuItems.push({
      key: "copy-link",
      icon: <IconCopyLink size={15} />,
      label: "Copy link",
      onClick: () => onCopyLink(entity),
    });
  }
  moreMenuItems.push({
    key: "copy-id",
    icon: <IconCopyId size={15} />,
    label: "Copy ID",
    onClick: handleCopyId,
  });
  moreMenuItems.push({
    key: "new-tab",
    icon: <IconPopOut size={15} />,
    label: "New tab",
    onClick: handlePopOutNewTab,
  });
  if (onCopyMarkdownLink) {
    moreMenuItems.push({
      key: "copy-md",
      icon: <IconMarkdown size={15} />,
      label: "Copy Markdown",
      onClick: () => onCopyMarkdownLink(entity),
    });
  }
  if (entity.entityKind === "task" && onFocusTask) {
    moreMenuItems.push(
      { type: "divider" },
      {
        key: "focus",
        icon: <IconFocus size={15} />,
        label: "Focus",
        onClick: () => {
          onFocusTask(entity.id);
          onClose();
        },
      },
    );
  }
  if (editable) {
    moreMenuItems.push(
      { type: "divider" },
      {
        key: "archive",
        icon: <IconArchive size={15} />,
        label: entity.archivedAt ? "Unarchive" : "Archive",
        onClick: () => void handleToggleArchived(),
      },
    );
    if (onDeleteEntity) {
      moreMenuItems.push({
        key: "delete",
        icon: <IconTrash size={15} />,
        label: "Delete",
        danger: true,
        onClick: handleDeleteConfirm,
      });
    }
  }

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

  const hasSubtasks = (subtaskGroups[0]?.nodes.length ?? 0) > 0;
  const subtasksHeading = "Subtasks";

  const headerTitle = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
      }}
    >
      <Space size={8} wrap>
        {parentBreadcrumbs.length > 0 ? (
          <nav
            aria-label="Breadcrumb"
            style={{
              display: "inline-flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 2,
            }}
          >
            {parentBreadcrumbs.map((crumb, idx) => (
              <span
                key={crumb.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                {idx > 0 && (
                  <span
                    aria-hidden="true"
                    style={{
                      color: "var(--text-5)",
                      opacity: 0.6,
                      fontSize: "var(--fs-pill)",
                      padding: "0 2px",
                    }}
                  >
                    /
                  </span>
                )}
                <button
                  type="button"
                  className="realm-breadcrumb-item"
                  onClick={() => onSelectEntityId?.(crumb.id)}
                >
                  <StatusGlyph status={crumb.status} size={14} />
                  <span>{crumb.name}</span>
                </button>
              </span>
            ))}
          </nav>
        ) : (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: "var(--fs-control)",
              color: "var(--text-2)",
            }}
          >
            {entity.entityKind === "task" ? (
              <>
                <KIND_ICONS.task size={15} />
                <span>Tasks</span>
              </>
            ) : entity.entityKind === "asset" ? (
              <>
                <KIND_ICONS.asset size={15} />
                <span>Assets</span>
              </>
            ) : (
              <>
                <KIND_ICONS.context size={15} />
                <span>Contexts</span>
              </>
            )}
          </span>
        )}

        {entity.entityKind === "task" &&
          ((editable && onMoveTask) || onFocusTask) && (
            <span
              aria-hidden="true"
              style={{
                width: 1,
                height: 14,
                backgroundColor: "rgba(255, 255, 255, 0.10)",
                margin: "0 2px",
              }}
            />
          )}

        {entity.entityKind === "task" && editable && onMoveTask && (
          <Dropdown
            trigger={["click"]}
            open={moveMenuOpen}
            onOpenChange={setMoveMenuOpen}
            menu={{
              items: [
                {
                  key: "__top__",
                  label: "Top level (No parent)",
                  disabled: parentBreadcrumbs.length === 0,
                },
                ...allTasks
                  .filter(
                    (t) =>
                      t.id !== entity.id &&
                      !t.archivedAt &&
                      !isDescendantTask(entity.id, t.id, relationships),
                  )
                  .map((t) => ({
                    key: t.id,
                    label: t.name,
                    disabled: parentBreadcrumbs.at(-1)?.id === t.id,
                  })),
              ],
              onClick: ({ key }) => {
                const nextParentId = key === "__top__" ? null : key;
                void onMoveTask(entity.id, nextParentId, 0);
              },
            }}
          >
            <Tooltip
              title="Move task"
              placement="top"
              {...(moveMenuOpen ? { open: false } : {})}
            >
              <button
                type="button"
                aria-label="Move task"
                className="realm-icon-btn"
              >
                <SignOut size={14} weight="bold" />
              </button>
            </Tooltip>
          </Dropdown>
        )}

        {entity.entityKind === "task" && onFocusTask && (
          <Tooltip title="Focus" placement="top">
            <button
              type="button"
              aria-label="Focus"
              className="realm-icon-btn"
              onClick={() => {
                onFocusTask(entity.id);
                onClose();
              }}
            >
              <CrosshairSimple size={14} weight="bold" />
            </button>
          </Tooltip>
        )}

        {entity.archivedAt && (
          <Tag color="default" style={{ borderRadius: 4, margin: 0 }}>
            Archived
          </Tag>
        )}
      </Space>

      <Space size={4}>
        <Dropdown
          trigger={["click"]}
          open={moreMenuOpen}
          onOpenChange={setMoreMenuOpen}
          menu={{ items: moreMenuItems }}
        >
          <Tooltip
            title="More actions"
            placement="top"
            {...(moreMenuOpen ? { open: false } : {})}
          >
            <button
              type="button"
              aria-label="More actions"
              className="realm-icon-btn"
            >
              <DotsThree size={16} weight="bold" />
            </button>
          </Tooltip>
        </Dropdown>

        <Tooltip title="Pop out to new tab" placement="top">
          <button
            type="button"
            aria-label="Pop out to new tab"
            className="realm-icon-btn"
            onClick={handlePopOutNewTab}
          >
            <ArrowSquareOut size={16} weight="bold" />
          </button>
        </Tooltip>

        <Tooltip
          placement="top"
          title={
            containerMode === "modal" ? "Switch to Drawer" : "Switch to Modal"
          }
        >
          <button
            type="button"
            aria-label={
              containerMode === "modal" ? "Switch to Drawer" : "Switch to Modal"
            }
            className="realm-icon-btn"
            onClick={toggleContainerMode}
          >
            <SidebarSimple size={16} weight="bold" />
          </button>
        </Tooltip>

        <Tooltip title="Close" placement="top">
          <button
            type="button"
            aria-label="Close detail"
            className="realm-icon-btn"
            onClick={onClose}
          >
            <X size={16} weight="bold" />
          </button>
        </Tooltip>
      </Space>
    </div>
  );

  const floatingRail = (
    <div
      style={{
        position: "sticky",
        top: 0,
        alignSelf: "flex-start",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: 4,
        gap: 4,
        borderRadius: 6,
        backgroundColor: "rgba(255, 255, 255, 0.04)",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        flexShrink: 0,
      }}
    >
      <Tooltip title={rightCollapsed ? "Expand panel" : "Collapse panel"}>
        <button
          type="button"
          aria-label={rightCollapsed ? "Expand panel" : "Collapse panel"}
          className="realm-icon-btn"
          onClick={toggleRightCollapsed}
        >
          {rightCollapsed ? (
            <CaretDoubleLeft size={15} weight="bold" />
          ) : (
            <CaretDoubleRight size={15} weight="bold" />
          )}
        </button>
      </Tooltip>

      <div
        aria-hidden="true"
        style={{
          width: 18,
          height: 1,
          backgroundColor: "rgba(255, 255, 255, 0.08)",
          margin: "2px 0",
        }}
      />

      <Tooltip title="Activity">
        <button
          type="button"
          aria-label="Show Activity"
          className="realm-icon-btn"
          onClick={() => {
            setRightTab("activity");
            if (rightCollapsed) {
              toggleRightCollapsed();
            }
          }}
          style={
            !rightCollapsed && rightTab === "activity"
              ? {
                  color: REALM_PALETTE.accent,
                  backgroundColor: REALM_PALETTE.accentSubtle,
                }
              : undefined
          }
        >
          <Pulse size={15} weight="bold" />
        </button>
      </Tooltip>

      <Tooltip title="Relationships">
        <button
          type="button"
          aria-label="Show Relationships"
          className="realm-icon-btn"
          onClick={() => {
            setRightTab("relationships");
            if (rightCollapsed) {
              toggleRightCollapsed();
            }
          }}
          style={
            !rightCollapsed && rightTab === "relationships"
              ? {
                  color: REALM_PALETTE.accent,
                  backgroundColor: REALM_PALETTE.accentSubtle,
                }
              : undefined
          }
        >
          <ArrowsLeftRight size={15} weight="bold" />
        </button>
      </Tooltip>
    </div>
  );

  const leftWorkspace = (
    <div
      style={
        containerMode === "modal"
          ? {
              minWidth: 0,
              height: "100%",
              overflowY: "auto",
              padding: "16px 12px 16px 20px",
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
              backgroundColor: "#111111",
            }
          : { minWidth: 0 }
      }
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          maxWidth: 1020,
          width: "100%",
          margin: "0 auto",
          padding: "8px 32px 24px",
        }}
      >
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
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 10,
          }}
        >
          {entity.entityKind === "task" && editable ? (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: (
                  [
                    {
                      key: "task",
                      label: "Task",
                      icon: <KIND_ICONS.task size={15} />,
                    },
                    {
                      key: "milestone",
                      label: "Milestone",
                      icon: <IconMilestone size={15} />,
                    },
                    {
                      key: "service_task",
                      label: "Service Task",
                      icon: <IconServiceTask size={15} />,
                    },
                  ] as const
                ).map((opt) => {
                  const isCurrent = (entity.taskKind ?? "task") === opt.key;
                  return {
                    key: opt.key,
                    disabled: isCurrent,
                    icon: opt.icon,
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
                        <span>{opt.label}</span>
                        {isCurrent && (
                          <Check
                            size={12}
                            weight="bold"
                            color={REALM_PALETTE.textTertiary}
                          />
                        )}
                      </span>
                    ),
                    onClick: () => {
                      if (!isCurrent) {
                        void handleTaskKindChange(opt.key);
                      }
                    },
                  };
                }),
              }}
            >
              <button
                type="button"
                aria-label="Task kind"
                className="realm-id-btn"
                style={{
                  padding: "3px 9px",
                  height: 26,
                  fontSize: "var(--fs-pill)",
                  fontWeight: 500,
                  color: "var(--text-2)",
                  gap: 6,
                }}
              >
                {entity.taskKind === "milestone" ? (
                  <IconMilestone size={14} />
                ) : entity.taskKind === "service_task" ? (
                  <IconServiceTask size={14} />
                ) : (
                  <KIND_ICONS.task size={14} />
                )}
                <span>
                  {entity.taskKind === "milestone"
                    ? "Milestone"
                    : entity.taskKind === "service_task"
                      ? "Service Task"
                      : "Task"}
                </span>
                <IconChevronDown size={11} />
              </button>
            </Dropdown>
          ) : (
            <KindBadge kind={entity.entityKind} />
          )}

          {entity.entityKind === "task" && editable ? (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: TASK_TYPES.map((tt) => {
                  const isCurrent = entity.taskType === tt;
                  return {
                    key: tt,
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
                        <span>{formatSubtypeLabel(tt)}</span>
                        {isCurrent && (
                          <Check
                            size={12}
                            weight="bold"
                            color={REALM_PALETTE.textTertiary}
                          />
                        )}
                      </span>
                    ),
                    onClick: () => {
                      if (!isCurrent) {
                        void handleTaskTypeChange(tt);
                      }
                    },
                  };
                }),
              }}
            >
              <Tooltip title="Discipline" placement="top">
                <button
                  type="button"
                  aria-label="Discipline"
                  className="realm-id-btn"
                  style={{
                    padding: "3px 9px",
                    height: 26,
                    fontSize: "var(--fs-pill)",
                    fontWeight: 500,
                    color: "var(--text-2)",
                    gap: 6,
                  }}
                >
                  <FIELD_ICONS.subtype size={13} />
                  <span>{formatSubtypeLabel(getEntitySubtype(entity))}</span>
                  <IconChevronDown size={11} />
                </button>
              </Tooltip>
            </Dropdown>
          ) : (
            <Tooltip title="Discipline" placement="top">
              <span
                className="realm-id-btn"
                style={{
                  padding: "3px 9px",
                  height: 26,
                  fontSize: "var(--fs-pill)",
                  fontWeight: 500,
                  color: "var(--text-2)",
                  gap: 6,
                  cursor: "default",
                }}
              >
                <FIELD_ICONS.subtype size={13} />
                <span>{formatSubtypeLabel(getEntitySubtype(entity))}</span>
              </span>
            </Tooltip>
          )}

          <Tooltip title={`Copy ID: ${entity.code}`}>
            <button
              type="button"
              aria-label={`Copy ID ${entity.code}`}
              className="realm-id-btn"
              onClick={handleCopyId}
            >
              <CopySimple size={12} weight="bold" />
              <span>ID</span>
            </button>
          </Tooltip>
        </div>

        <Input
          aria-label="Entity name"
          variant="borderless"
          value={name}
          disabled={!editable || saving}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void handleAutoSaveName()}
          onPressEnter={() => void handleAutoSaveName()}
          style={{
            fontSize: "var(--fs-title)",
            fontWeight: 700,
            color: "var(--text-1)",
            padding: "2px 0",
            marginBottom: 10,
          }}
        />

        {/* Compact property grid: Status, Priority, Subtype */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "100px minmax(0, 1fr) 100px minmax(0, 1fr)",
            maxWidth: 720,
            rowGap: 10,
            columnGap: 24,
            alignItems: "center",
            padding: "8px 0",
            borderTop: `1px solid ${REALM_PALETTE.border}`,
            borderBottom: `1px solid ${REALM_PALETTE.border}`,
            marginBottom: 12,
            fontSize: "var(--fs-control)",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              color: "var(--text-3)",
            }}
          >
            <FIELD_ICONS.status size={15} />
            <span>Status</span>
          </span>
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
                >
                  <StatusTag status={entity.status} />
                </button>
              </Dropdown>
            ) : (
              <StatusTag status={entity.status} />
            )}
          </div>

          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              color: "var(--text-3)",
            }}
          >
            <FIELD_ICONS.priority size={15} />
            <span>Priority</span>
          </span>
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
                  >
                    <PriorityTag priority={entity.priority} />
                  </button>
                </Dropdown>
              ) : (
                <PriorityTag priority={entity.priority} />
              )
            ) : (
              <Typography.Text style={{ color: "var(--text-3)" }}>
                —
              </Typography.Text>
            )}
          </div>

          {entity.entityKind !== "task" && (
            <>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  color: "var(--text-3)",
                }}
              >
                <FIELD_ICONS.subtype size={15} />
                <span>Subtype</span>
              </span>
              <div
                style={{
                  minHeight: 32,
                  padding: "4px 8px",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <Typography.Text
                  style={{
                    fontSize: "var(--fs-control)",
                    color: "var(--text-2)",
                  }}
                >
                  {getEntitySubtype(entity)}
                </Typography.Text>
              </div>
            </>
          )}

          {entity.entityKind === "task" && (
            <>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  color: "var(--text-3)",
                }}
              >
                <FIELD_ICONS.dates size={15} />
                <span>Dates</span>
              </span>
              <div>
                {(() => {
                  const parts: string[] = [];
                  if (entity.deferUntil) {
                    parts.push(
                      `Defer · ${dayjs(entity.deferUntil).format("MMM D")}`,
                    );
                  }
                  if (entity.plannedAt) {
                    parts.push(
                      `Plan · ${dayjs(entity.plannedAt).format("MMM D")}`,
                    );
                  }
                  if (entity.dueAt) {
                    parts.push(`Due · ${dayjs(entity.dueAt).format("MMM D")}`);
                  }
                  const summary =
                    parts.length > 0 ? parts.join(" · ") : "Empty";
                  const updateTaskDates = async (patch: {
                    deferUntil?: string | null;
                    plannedAt?: string | null;
                    dueAt?: string | null;
                    clearDeferUntil?: boolean;
                    clearPlannedAt?: boolean;
                    clearDueAt?: boolean;
                  }) => {
                    setSaving(true);
                    setErrorMsg(null);
                    try {
                      const updated = await client.updateEntity(
                        {
                          id: entity.id,
                          entityKind: "task",
                          ...patch,
                        },
                        auth,
                      );
                      onUpdated(updated);
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setSaving(false);
                    }
                  };
                  return editable ? (
                    <Popover
                      trigger="click"
                      placement="bottomLeft"
                      content={
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                            minWidth: 280,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span
                              style={{
                                width: 74,
                                fontSize: "var(--fs-meta)",
                                color: "var(--text-3)",
                              }}
                            >
                              Defer until
                            </span>
                            <DatePicker
                              size="small"
                              showTime={{ format: "HH:mm" }}
                              needConfirm={false}
                              allowClear={false}
                              value={
                                entity.deferUntil
                                  ? dayjs(entity.deferUntil)
                                  : null
                              }
                              onChange={(d) =>
                                void updateTaskDates(
                                  d
                                    ? { deferUntil: d.toISOString() }
                                    : { clearDeferUntil: true },
                                )
                              }
                              style={{ flex: 1 }}
                            />
                            {entity.deferUntil && (
                              <Button
                                size="small"
                                type="text"
                                onClick={() =>
                                  void updateTaskDates({
                                    clearDeferUntil: true,
                                  })
                                }
                              >
                                Clear
                              </Button>
                            )}
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span
                              style={{
                                width: 74,
                                fontSize: "var(--fs-meta)",
                                color: "var(--text-3)",
                              }}
                            >
                              Planned
                            </span>
                            <DatePicker
                              size="small"
                              showTime={{ format: "HH:mm" }}
                              needConfirm={false}
                              allowClear={false}
                              value={
                                entity.plannedAt
                                  ? dayjs(entity.plannedAt)
                                  : null
                              }
                              onChange={(d) =>
                                void updateTaskDates(
                                  d
                                    ? { plannedAt: d.toISOString() }
                                    : { clearPlannedAt: true },
                                )
                              }
                              style={{ flex: 1 }}
                            />
                            {entity.plannedAt && (
                              <Button
                                size="small"
                                type="text"
                                onClick={() =>
                                  void updateTaskDates({
                                    clearPlannedAt: true,
                                  })
                                }
                              >
                                Clear
                              </Button>
                            )}
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span
                              style={{
                                width: 74,
                                fontSize: "var(--fs-meta)",
                                color: "var(--text-3)",
                              }}
                            >
                              Due
                            </span>
                            <DatePicker
                              size="small"
                              showTime={{ format: "HH:mm" }}
                              needConfirm={false}
                              allowClear={false}
                              value={entity.dueAt ? dayjs(entity.dueAt) : null}
                              onChange={(d) =>
                                void updateTaskDates(
                                  d
                                    ? { dueAt: d.toISOString() }
                                    : { clearDueAt: true },
                                )
                              }
                              style={{ flex: 1 }}
                            />
                            {entity.dueAt && (
                              <Button
                                size="small"
                                type="text"
                                onClick={() =>
                                  void updateTaskDates({ clearDueAt: true })
                                }
                              >
                                Clear
                              </Button>
                            )}
                          </div>
                        </div>
                      }
                    >
                      <button
                        type="button"
                        aria-label="Edit dates"
                        className="realm-cell-trigger"
                        style={{
                          color:
                            parts.length > 0
                              ? "var(--text-2)"
                              : "var(--text-5)",
                          fontSize: "var(--fs-control)",
                        }}
                      >
                        {summary}
                      </button>
                    </Popover>
                  ) : (
                    <span
                      style={{
                        padding: "4px 8px",
                        color:
                          parts.length > 0 ? "var(--text-2)" : "var(--text-5)",
                        fontSize: "var(--fs-control)",
                      }}
                    >
                      {summary}
                    </span>
                  );
                })()}
              </div>

              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  color: "var(--text-3)",
                }}
              >
                <FIELD_ICONS.estimate size={15} />
                <span>Estimate</span>
              </span>
              <div>
                {editable ? (
                  <Popover
                    trigger="click"
                    placement="bottomLeft"
                    content={
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          {ESTIMATE_DAY_PRESETS.map((days) => {
                            const isActive =
                              entity.estimatedHours !== null &&
                              hoursToDays(entity.estimatedHours) === days;
                            return (
                              <Button
                                key={days}
                                size="small"
                                type={isActive ? "primary" : "default"}
                                onClick={() =>
                                  void handleEstimateChange(
                                    days * HOURS_PER_WORKDAY,
                                  )
                                }
                              >
                                {`${days}d`}
                              </Button>
                            );
                          })}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <InputNumber
                            size="small"
                            min={0.5}
                            max={100}
                            step={0.5}
                            value={
                              entity.estimatedHours !== null
                                ? hoursToDays(entity.estimatedHours)
                                : null
                            }
                            onChange={(val) =>
                              void handleEstimateChange(
                                typeof val === "number"
                                  ? val * HOURS_PER_WORKDAY
                                  : null,
                              )
                            }
                            style={{ width: 92 }}
                          />
                          <span
                            style={{
                              fontSize: "var(--fs-meta)",
                              color: "var(--text-3)",
                            }}
                          >
                            days
                          </span>
                          {entity.estimatedHours !== null && (
                            <Button
                              size="small"
                              type="text"
                              onClick={() => void handleEstimateChange(null)}
                            >
                              Clear
                            </Button>
                          )}
                        </div>
                      </div>
                    }
                  >
                    <button
                      type="button"
                      aria-label="Edit estimate"
                      className="realm-cell-trigger"
                      style={{
                        color:
                          entity.estimatedHours !== null
                            ? "var(--text-2)"
                            : "var(--text-5)",
                        fontSize: "var(--fs-control)",
                      }}
                    >
                      {entity.estimatedHours !== null
                        ? formatHoursAsDays(entity.estimatedHours)
                        : "Empty"}
                    </button>
                  </Popover>
                ) : (
                  <span
                    style={{
                      padding: "4px 8px",
                      color:
                        entity.estimatedHours !== null
                          ? "var(--text-2)"
                          : "var(--text-5)",
                      fontSize: "var(--fs-control)",
                    }}
                  >
                    {entity.estimatedHours !== null
                      ? formatHoursAsDays(entity.estimatedHours)
                      : "Empty"}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {(waitingOnTasks.length > 0 || blockingTasks.length > 0) && (
          <div
            style={{
              borderTop: "1px solid rgba(255, 255, 255, 0.08)",
              borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              padding: "8px 0",
              marginBottom: 14,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {waitingOnTasks.length > 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span
                  style={{
                    width: 100,
                    flexShrink: 0,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    color: "var(--text-3)",
                    fontSize: "var(--fs-control)",
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      color: "rgba(245, 158, 11, 0.85)",
                    }}
                  >
                    <IconWaitingOn size={15} />
                  </span>
                  <span>Waiting on</span>
                </span>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  {waitingOnTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="realm-breadcrumb-item"
                      style={{
                        fontSize: "var(--fs-control)",
                        color: "var(--text-2)",
                      }}
                      onClick={() => onSelectEntityId?.(t.id)}
                    >
                      <StatusGlyph status={t.status} size={14} />
                      <span>{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {blockingTasks.length > 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span
                  style={{
                    width: 100,
                    flexShrink: 0,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    color: "var(--text-3)",
                    fontSize: "var(--fs-control)",
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      color: "rgba(239, 68, 68, 0.85)",
                    }}
                  >
                    <IconBlocking size={15} />
                  </span>
                  <span>Blocking</span>
                </span>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  {blockingTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="realm-breadcrumb-item"
                      style={{
                        fontSize: "var(--fs-control)",
                        color: "var(--text-2)",
                      }}
                      onClick={() => onSelectEntityId?.(t.id)}
                    >
                      <StatusGlyph status={t.status} size={14} />
                      <span>{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Description */}
        <div style={{ marginBottom: 14 }}>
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
              color: "var(--text-2)",
              fontSize: "var(--fs-body)",
              lineHeight: 1.65,
            }}
          />
        </div>

        {entity.entityKind === "task" &&
          (hasSubtasks || addingRootSubtask || onCreateSubtask) && (
            <div
              style={{
                borderTop: `1px solid ${REALM_PALETTE.border}`,
                paddingTop: 12,
              }}
            >
              {(hasSubtasks || addingRootSubtask) && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 8,
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "baseline",
                      gap: 8,
                    }}
                  >
                    <Typography.Text
                      strong
                      style={{
                        fontSize: "var(--fs-section)",
                        fontWeight: 600,
                        color: "var(--text-1)",
                      }}
                    >
                      {subtasksHeading}
                    </Typography.Text>
                    {taskSubtree && taskSubtree.totalDescendants > 0 && (
                      <span
                        style={{
                          fontSize: "var(--fs-meta)",
                          fontWeight: 500,
                          color: "var(--text-3)",
                        }}
                      >
                        {taskSubtree.totalDescendants}
                      </span>
                    )}
                  </span>
                  {hasSubtasks && onCreateSubtask && (
                    <Tooltip title="Add subtask" placement="top">
                      <button
                        type="button"
                        aria-label="Add subtask"
                        className="realm-subtle-icon-btn"
                        onClick={() => {
                          setAddingRootSubtask(true);
                        }}
                      >
                        <IconAdd size={14} />
                      </button>
                    </Tooltip>
                  )}
                </div>
              )}

              {!hasSubtasks && addingRootSubtask && onCreateSubtask && (
                <div style={{ marginBottom: 8 }}>
                  <InlineTaskComposer
                    keepOpenOnSubmit
                    visibleFields={composerVisibleFields}
                    fieldOptions={composerFieldOptions}
                    onChangeVisibleFields={onChangeComposerFields}
                    {...(taskTypeOptions ? { taskTypeOptions } : {})}
                    placeholder="Add subtask... (Enter to save, Esc to cancel)"
                    onSubmit={async (draft) => {
                      await onCreateSubtask(entity, draft.title, draft);
                    }}
                    onCancel={() => {
                      setAddingRootSubtask(false);
                    }}
                  />
                </div>
              )}

              {!hasSubtasks && !addingRootSubtask && onCreateSubtask && (
                <button
                  type="button"
                  className="realm-add-task-btn"
                  style={{
                    fontSize: "var(--fs-section)",
                    fontWeight: 500,
                    gap: 8,
                    padding: "6px 8px",
                  }}
                  onClick={() => {
                    setAddingRootSubtask(true);
                  }}
                >
                  <IconSubtasks size={16} />
                  <span>Add subtask</span>
                </button>
              )}

              {hasSubtasks &&
                (() => {
                  const compactOffset = 4 + (onMoveTask ? 44 : 0) + 22 + 6;
                  return (
                    <div
                      style={{
                        marginLeft: -compactOffset,
                        width: `calc(100% + ${compactOffset}px)`,
                      }}
                    >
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
                          return {
                            key: cat,
                            label: STATUS_CATEGORY_LABELS[cat],
                          };
                        }}
                        isDescendant={(ancestorId, candidateId) =>
                          isDescendantTask(
                            ancestorId,
                            candidateId,
                            relationships,
                          )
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
                        {...(onDeleteEntity
                          ? { onDeleteTask: onDeleteEntity }
                          : {})}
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
                  );
                })()}

              {hasSubtasks && onCreateSubtask && (
                <div style={{ marginTop: 4 }}>
                  {addingRootSubtask ? (
                    <InlineTaskComposer
                      keepOpenOnSubmit
                      visibleFields={composerVisibleFields}
                      fieldOptions={composerFieldOptions}
                      onChangeVisibleFields={onChangeComposerFields}
                      {...(taskTypeOptions ? { taskTypeOptions } : {})}
                      placeholder="Add subtask... (Enter to save, Esc to cancel)"
                      onSubmit={async (draft) => {
                        await onCreateSubtask(entity, draft.title, draft);
                      }}
                      onCancel={() => {
                        setAddingRootSubtask(false);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="realm-add-task-btn"
                      style={{ padding: "7px 0" }}
                      onClick={() => {
                        setAddingRootSubtask(true);
                      }}
                    >
                      <IconAdd size={13} />
                      <span>Add subtask</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
      </div>
      {containerMode === "modal" && floatingRail}
    </div>
  );

  const rightPanelContent =
    rightTab === "activity" ? (
      <div data-testid="entity-activity-rail">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
          }}
        >
          <Typography.Text
            strong
            style={{
              fontSize: "var(--fs-section)",
              fontWeight: 600,
              color: "var(--text-1)",
            }}
          >
            Activity
          </Typography.Text>
          <Typography.Text
            style={{
              fontSize: "var(--fs-meta)",
              color: REALM_PALETTE.textTertiary,
            }}
          >
            Created {entity.createdAt.slice(0, 10)}
          </Typography.Text>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {provActivities.length === 0 ? (
            <Typography.Text
              type="secondary"
              style={{ fontSize: "var(--fs-pill)" }}
            >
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
                  fontSize: "var(--fs-pill)",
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
                      fontSize: "var(--fs-meta)",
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
    ) : (
      <div data-testid="entity-relationships-rail">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
          }}
        >
          <Typography.Text
            strong
            style={{
              fontSize: "var(--fs-section)",
              fontWeight: 600,
              color: "var(--text-1)",
            }}
          >
            Relationships
          </Typography.Text>
          <Typography.Text
            style={{
              fontSize: "var(--fs-meta)",
              color: REALM_PALETTE.textTertiary,
            }}
          >
            {entityRelationships.length}
          </Typography.Text>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {entityRelationships.length === 0 ? (
            <Typography.Text
              type="secondary"
              style={{ fontSize: "var(--fs-pill)" }}
            >
              No relationships yet
            </Typography.Text>
          ) : (
            entityRelationships.map((rel) => {
              const isSource = rel.sourceId === entity.id;
              const otherId = isSource ? rel.targetId : rel.sourceId;
              const otherTask = taskById.get(otherId);
              const label = otherTask ? otherTask.name : otherId.slice(0, 8);
              return (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onSelectEntityId?.(otherId)}
                  className="realm-cell-trigger"
                  style={{
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "6px 8px",
                    border: `1px solid ${REALM_PALETTE.border}`,
                    textAlign: "left",
                  }}
                >
                  <span
                    style={{
                      color: REALM_PALETTE.textBody,
                      fontSize: "var(--fs-pill)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {isSource ? "→ " : "← "}
                    {label}
                  </span>
                  <Tag
                    style={{
                      margin: 0,
                      fontSize: "var(--fs-meta)",
                      borderRadius: 4,
                      fontFamily: "var(--font-mono)",
                      flexShrink: 0,
                    }}
                  >
                    {rel.relationshipType}
                  </Tag>
                </button>
              );
            })
          )}
        </div>
      </div>
    );

  if (containerMode === "drawer") {
    return (
      <Drawer
        open
        size={680}
        closable={false}
        onClose={onClose}
        title={headerTitle}
        data-testid="entity-detail-drawer"
        styles={{
          header: {
            padding: "12px 16px",
            borderBottom: `1px solid ${REALM_PALETTE.border}`,
          },
          body: {
            padding: "16px 20px",
          },
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {leftWorkspace}
          <div
            style={{
              borderTop: `1px solid ${REALM_PALETTE.border}`,
              paddingTop: 16,
            }}
          >
            <Space size={6} style={{ marginBottom: 12 }}>
              <Button
                size="small"
                type={rightTab === "activity" ? "primary" : "default"}
                onClick={() => setRightTab("activity")}
              >
                Activity
              </Button>
              <Button
                size="small"
                type={rightTab === "relationships" ? "primary" : "default"}
                onClick={() => setRightTab("relationships")}
              >
                Relationships
              </Button>
            </Space>
            {rightPanelContent}
          </div>
        </div>
      </Drawer>
    );
  }

  return (
    <Modal
      open
      centered
      transitionName=""
      maskTransitionName=""
      width="min(1560px, calc(100vw - 56px))"
      closable={false}
      footer={null}
      onCancel={onClose}
      title={headerTitle}
      data-testid="entity-detail-modal"
      styles={{
        container: {
          padding: 0,
          overflow: "hidden",
          backgroundColor: "#111111",
          border: "1px solid rgba(255, 255, 255, 0.09)",
          borderRadius: 8,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.78)",
        },
        header: {
          margin: 0,
          padding: "10px 16px",
          backgroundColor: "#141414",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
        },
        body: {
          padding: 0,
        },
      }}
    >
      <div
        style={{
          height: "calc(100vh - 110px)",
          display: "grid",
          gridTemplateColumns: rightCollapsed ? "1fr" : "minmax(0, 1fr) 360px",
          overflow: "hidden",
        }}
      >
        {leftWorkspace}

        {/* Right Panel */}
        {!rightCollapsed && (
          <div
            style={{
              height: "100%",
              overflowY: "auto",
              padding: "16px 20px",
              borderLeft: "1px solid rgba(255, 255, 255, 0.08)",
              backgroundColor: "#0e0e0e",
            }}
          >
            {rightPanelContent}
          </div>
        )}
      </div>
    </Modal>
  );
}
