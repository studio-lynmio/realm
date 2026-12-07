import { Flag } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App as AntdApp,
  Button,
  Dropdown,
  Space,
  Spin,
  Tooltip,
  Typography,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  loadWorkCalendarConfig,
  parseProjectedEventId,
  projectScheduleOverridesToEvents,
  projectTasksToCalendarEvents,
  saveWorkCalendarConfig,
  type WorkCalendarConfig,
} from "../domain/calendarProjection";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import {
  loadExternalLinkRules,
  resolveExternalLink,
  saveExternalLinkRules,
} from "../domain/externalLinks";
import {
  getAllowedNextStatuses,
  getStatusCategory,
  STATUS_CATEGORY_LABELS,
  STATUS_OPTIONS_BY_KIND,
} from "../domain/stateMachine";
import {
  filterTasksByVisibility,
  getTaskAvailability,
  getTaskDependencySummary,
  type TaskVisibilityFilter,
} from "../domain/taskAvailability";
import {
  loadQuickTaskFields,
  QUICK_TASK_FIELD_REGISTRY,
  type QuickTaskFieldKey,
  saveQuickTaskFields,
} from "../domain/taskFieldConfig";
import {
  buildTaskTree,
  getTaskBreadcrumbs,
  groupTaskTreeNodes,
  isDescendantTask,
  type TaskGroupBy,
} from "../domain/taskTree";
import {
  getEntitySubtype,
  type ProvActivity,
  type RealmEntity,
  type Relationship,
  type RoleTier,
  TASK_PRIORITIES,
  TASK_TYPES,
  type Task,
  type TaskPriority,
} from "../domain/types";
import {
  type CoreKind,
  CreateEntityModal,
  type ParentTaskRef,
} from "../features/CreateEntityModal";
import {
  type DetailContainerMode,
  EntityDetailView,
  readStoredDetailMode,
} from "../features/EntityDetailView";
import { AppSidebar, type SidebarRoleOption } from "../ui/AppSidebar";
import { type CalendarScheduleItem, CalendarView } from "../ui/CalendarView";
import { type GridColumnDef, GridView } from "../ui/GridView";
import type { InlineTaskDraft } from "../ui/InlineTaskComposer";
import { FIELD_ICONS, IconPopOut, KIND_ICONS } from "../ui/icons";
import {
  type KanbanCardItem,
  type KanbanColumnDef,
  KanbanView,
} from "../ui/KanbanView";
import type { SchedulePatch } from "../ui/SchedulePopover";
import { StatusIcon } from "../ui/StatusTag";
import { StatusGlyph } from "../ui/status-glyph";
import { TaskOutlinerTable } from "../ui/TaskOutlinerTable";
import {
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  STATUS_LABELS,
} from "../ui/theme";
import { type SubtasksDisplayMode, ViewTopBar } from "../ui/ViewTopBar";

type ViewMode = "outliner" | "grid" | "kanban" | "calendar";

const ROLE_OPTIONS: readonly SidebarRoleOption[] = [
  { value: "studio_admin", shortLabel: "Admin", initial: "A" },
  { value: "studio_director", shortLabel: "Director", initial: "D" },
  { value: "studio_artist", shortLabel: "Artist", initial: "S" },
  { value: "studio_anon", shortLabel: "Anon", initial: "?" },
];

const GROUP_BY_OPTIONS: Array<{ label: string; value: TaskGroupBy }> = [
  { label: "Status", value: "status" },
  { label: "Stage", value: "stage" },
  { label: "Priority", value: "priority" },
  { label: "None", value: "none" },
];

const GRID_COLUMNS: readonly GridColumnDef[] = [
  { id: "code", header: "Code", width: 150 },
  { id: "name", header: "Name", flexgrow: 1, editable: true },
  { id: "subtype", header: "Subtype", width: 140 },
  { id: "status", header: "Status", width: 130 },
  { id: "createdBy", header: "Created By", width: 150 },
];

function priorityToKanbanRank(priority: string): number {
  switch (priority) {
    case "urgent":
      return 1;
    case "high":
      return 2;
    case "medium":
      return 3;
    case "low":
      return 4;
    default:
      return 5;
  }
}

function readInitialUrlState(): {
  kind: CoreKind;
  view: ViewMode;
  focus: string | null;
  groupBy: TaskGroupBy;
  visibility: TaskVisibilityFilter;
  showClosed: boolean;
  showArchived: boolean;
  detail: string | null;
} {
  if (typeof window === "undefined") {
    return {
      kind: "asset",
      view: "grid",
      focus: null,
      groupBy: "status",
      visibility: "remaining",
      showClosed: false,
      showArchived: false,
      detail: null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawKind = params.get("kind");
  const rawView = params.get("view");
  const rawFocus = params.get("focus");
  const rawGroupBy = params.get("groupBy");
  const rawVisibility = params.get("visibility");
  const rawShowClosed = params.get("showClosed");
  const rawShowArchived = params.get("showArchived");
  const rawDetail = params.get("detail");

  const kind: CoreKind =
    rawKind === "asset" || rawKind === "task" || rawKind === "context"
      ? rawKind
      : "asset";
  let view: ViewMode = "grid";
  if (kind === "task") {
    view =
      rawView === "grid" ||
      rawView === "kanban" ||
      rawView === "outliner" ||
      rawView === "calendar"
        ? rawView
        : "outliner";
  } else {
    view = rawView === "kanban" || rawView === "grid" ? rawView : "grid";
  }
  const focus = kind === "task" && rawFocus ? rawFocus : null;
  const groupBy: TaskGroupBy =
    rawGroupBy === "status" ||
    rawGroupBy === "stage" ||
    rawGroupBy === "priority" ||
    rawGroupBy === "none"
      ? rawGroupBy
      : "status";
  const visibility: TaskVisibilityFilter =
    rawVisibility === "available" || rawVisibility === "all"
      ? rawVisibility
      : "remaining";
  const showClosed = rawShowClosed === "1" || rawShowClosed === "true";
  const showArchived = rawShowArchived === "1" || rawShowArchived === "true";
  const detail = rawDetail || null;
  return {
    kind,
    view,
    focus,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    detail,
  };
}

export interface WorkbenchPageProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  onChangeRole?: ((role: RoleTier) => void) | undefined;
}

export function WorkbenchPage({
  client,
  auth,
  onChangeRole,
}: WorkbenchPageProps) {
  const { modal, message } = AntdApp.useApp();
  const initialUrlState = useMemo(() => readInitialUrlState(), []);
  const [activeKind, setActiveKind] = useState<CoreKind>(initialUrlState.kind);
  const [viewMode, setViewMode] = useState<ViewMode>(initialUrlState.view);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(
    initialUrlState.focus,
  );
  const [groupBy, setGroupBy] = useState<TaskGroupBy>(initialUrlState.groupBy);
  const [visibility, setVisibility] = useState<TaskVisibilityFilter>(
    initialUrlState.visibility,
  );
  const [showClosed, setShowClosed] = useState<boolean>(
    initialUrlState.showClosed,
  );
  const [showArchived, setShowArchived] = useState<boolean>(
    initialUrlState.showArchived,
  );
  const [dimUnavailable, setDimUnavailable] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return true;
    }
    try {
      const saved = window.localStorage.getItem("realm.dimUnavailable");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [subtasksDisplayMode, setSubtasksDisplayMode] =
    useState<SubtasksDisplayMode>("expanded");
  const [composerFields, setComposerFields] = useState<QuickTaskFieldKey[]>(
    () => loadQuickTaskFields(),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(
    initialUrlState.detail,
  );
  const [detailMode, setDetailMode] = useState<DetailContainerMode>(() =>
    readStoredDetailMode(),
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [createParentTask, setCreateParentTask] =
    useState<ParentTaskRef | null>(null);
  const [boardRevision, setBoardRevision] = useState(0);
  const [calendarRevision, setCalendarRevision] = useState(0);
  const [workCalendarConfig, setWorkCalendarConfig] =
    useState<WorkCalendarConfig>(() => loadWorkCalendarConfig());
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    () => new Set(),
  );

  const handleToggleSelectTask = useCallback((task: Task) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(task.id)) {
        next.delete(task.id);
      } else {
        next.add(task.id);
      }
      return next;
    });
  }, []);

  const queryClient = useQueryClient();

  const queryKey = useMemo(
    () => ["entities", activeKind, auth.role, auth.sub] as const,
    [activeKind, auth.role, auth.sub],
  );

  const relationshipsQueryKey = useMemo(
    () => ["relationships", auth.role, auth.sub] as const,
    [auth.role, auth.sub],
  );

  // Sync URL query params
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("kind", activeKind);
    url.searchParams.set("view", viewMode);
    if (activeKind === "task" && focusedTaskId) {
      url.searchParams.set("focus", focusedTaskId);
    } else {
      url.searchParams.delete("focus");
    }
    if (activeKind === "task" && groupBy !== "status") {
      url.searchParams.set("groupBy", groupBy);
    } else {
      url.searchParams.delete("groupBy");
    }
    if (activeKind === "task" && visibility !== "remaining") {
      url.searchParams.set("visibility", visibility);
    } else {
      url.searchParams.delete("visibility");
    }
    if (activeKind !== "task" && showClosed) {
      url.searchParams.set("showClosed", "1");
    } else {
      url.searchParams.delete("showClosed");
    }
    if (showArchived) {
      url.searchParams.set("showArchived", "1");
    } else {
      url.searchParams.delete("showArchived");
    }
    if (selectedEntityId) {
      url.searchParams.set("detail", selectedEntityId);
    } else {
      url.searchParams.delete("detail");
    }
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [
    activeKind,
    viewMode,
    focusedTaskId,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    selectedEntityId,
  ]);

  const {
    data: entities = [],
    isPending,
    isFetching,
    error: queryError,
  } = useQuery<RealmEntity[]>({
    queryKey,
    queryFn: () => client.listEntities(activeKind, auth),
  });

  const { data: relationships = [], isFetching: isFetchingRels } = useQuery<
    Relationship[]
  >({
    queryKey: relationshipsQueryKey,
    queryFn: () => client.listRelationships(auth),
    enabled: activeKind === "task",
  });

  const { data: statusTransitions = [] } = useQuery<ProvActivity[]>({
    queryKey: ["status-transitions", auth.role, auth.sub],
    queryFn: () => client.listStatusTransitions(auth),
    enabled: activeKind === "task" && viewMode === "calendar",
  });

  const visibleEntities = useMemo(() => {
    const base = entities.filter((entity) => {
      if (entity.deletedAt) {
        return false;
      }
      if (!showArchived && entity.archivedAt) {
        return false;
      }
      if (
        activeKind !== "task" &&
        !showClosed &&
        getStatusCategory(entity.entityKind, entity.status) === "closed"
      ) {
        return false;
      }
      return true;
    });
    if (activeKind === "task") {
      return filterTasksByVisibility(
        base.filter((e): e is Task => e.entityKind === "task"),
        relationships,
        visibility,
      );
    }
    return base;
  }, [
    entities,
    activeKind,
    relationships,
    visibility,
    showClosed,
    showArchived,
  ]);

  const entityById = useMemo(() => {
    const map = new Map<string, RealmEntity>();
    for (const item of entities) {
      map.set(item.id, item);
    }
    return map;
  }, [entities]);

  const selectedEntity = useMemo(
    () =>
      selectedEntityId ? (entityById.get(selectedEntityId) ?? null) : null,
    [selectedEntityId, entityById],
  );

  const taskEntities = useMemo<Task[]>(
    () => visibleEntities.filter((e): e is Task => e.entityKind === "task"),
    [visibleEntities],
  );

  const allTaskEntities = useMemo<Task[]>(
    () =>
      entities.filter(
        (e): e is Task => e.entityKind === "task" && !e.deletedAt,
      ),
    [entities],
  );

  const calendarItems = useMemo<CalendarScheduleItem[]>(() => {
    if (activeKind !== "task" || viewMode !== "calendar") {
      return [];
    }
    const projected = [
      ...projectTasksToCalendarEvents(
        taskEntities,
        statusTransitions,
        workCalendarConfig,
      ),
      ...projectScheduleOverridesToEvents(workCalendarConfig),
    ];
    return projected.map((ev) => {
      const end =
        (ev.kind === "due_marker" || ev.kind === "defer_marker") &&
        ev.end.getTime() <= ev.start.getTime()
          ? new Date(ev.start.getTime() + 3_600_000)
          : ev.end;
      return {
        id: ev.id,
        text: ev.title,
        start: ev.start,
        end,
        type: ev.kind,
        ...(ev.allDay !== undefined ? { allDay: ev.allDay } : {}),
        ...(ev.overdue ? { overdue: ev.overdue } : {}),
      };
    });
  }, [
    activeKind,
    viewMode,
    taskEntities,
    statusTransitions,
    workCalendarConfig,
  ]);

  const handleSelectCalendarItem = useCallback((eventId: string) => {
    const parsed = parseProjectedEventId(eventId);
    if (parsed && parsed.taskId !== "schedule") {
      setSelectedEntityId(parsed.taskId);
    }
  }, []);

  const handleRescheduleCalendarItem = useCallback(
    async (eventId: string, nextStart: Date, nextEnd: Date) => {
      const parsed = parseProjectedEventId(eventId);
      if (!parsed) {
        return;
      }
      if (
        parsed.kind === "actual_interval" ||
        parsed.kind === "active_ongoing" ||
        parsed.kind === "time_off"
      ) {
        void message.info("Actual execution history is read-only");
        setCalendarRevision((r) => r + 1);
        return;
      }

      const target = entityById.get(parsed.taskId);
      if (!target || target.entityKind !== "task") {
        setCalendarRevision((r) => r + 1);
        return;
      }

      setErrorMsg(null);
      try {
        if (parsed.kind === "forecast_planned") {
          const origItem = calendarItems.find((it) => it.id === eventId);
          let nextHoursUpdate: number | undefined;
          if (origItem?.allDay) {
            const origSpanMs = Math.max(
              0,
              origItem.end.getTime() - origItem.start.getTime(),
            );
            const nextSpanMs = Math.max(
              0,
              nextEnd.getTime() - nextStart.getTime(),
            );
            if (Math.abs(nextSpanMs - origSpanMs) >= 60_000) {
              const rawDays = nextSpanMs / 86_400_000;
              const snappedDays = Math.max(0.5, Math.round(rawDays * 2) / 2);
              const computedHours =
                snappedDays * workCalendarConfig.dailyCapacityHours;
              if (target.estimatedHours !== computedHours) {
                nextHoursUpdate = computedHours;
              }
            }
          } else {
            const computedHours = Math.max(
              0.5,
              Math.round(
                ((nextEnd.getTime() - nextStart.getTime()) / 3_600_000) * 2,
              ) / 2,
            );
            if (target.estimatedHours !== computedHours) {
              nextHoursUpdate = computedHours;
            }
          }
          await client.updateEntity(
            {
              id: target.id,
              entityKind: "task",
              plannedAt: nextStart.toISOString(),
              ...(nextHoursUpdate !== undefined
                ? { estimatedHours: nextHoursUpdate }
                : {}),
            },
            auth,
          );
        } else if (parsed.kind === "due_marker") {
          await client.updateEntity(
            {
              id: target.id,
              entityKind: "task",
              dueAt: nextStart.toISOString(),
            },
            auth,
          );
        } else if (parsed.kind === "defer_marker") {
          await client.updateEntity(
            {
              id: target.id,
              entityKind: "task",
              deferUntil: nextStart.toISOString(),
            },
            auth,
          );
        }
        await queryClient.invalidateQueries({ queryKey: ["entities"] });
      } catch (err) {
        setErrorMsg(
          `Reschedule failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        setCalendarRevision((r) => r + 1);
      }
    },
    [
      auth,
      calendarItems,
      client,
      entityById,
      message,
      queryClient,
      workCalendarConfig.dailyCapacityHours,
    ],
  );

  const taskTreeGroups = useMemo(() => {
    if (activeKind !== "task") {
      return [];
    }
    const tree = buildTaskTree(taskEntities, relationships, focusedTaskId);
    return groupTaskTreeNodes(tree, groupBy);
  }, [activeKind, taskEntities, relationships, focusedTaskId, groupBy]);

  const taskBreadcrumbs = useMemo<Task[]>(() => {
    if (activeKind !== "task" || !focusedTaskId) {
      return [];
    }
    return getTaskBreadcrumbs(focusedTaskId, allTaskEntities, relationships);
  }, [activeKind, focusedTaskId, allTaskEntities, relationships]);

  const updateEntityMutation = useMutation({
    mutationFn: (vars: {
      entity: RealmEntity;
      name?: string;
      priority?: TaskPriority;
      schedulePatch?: SchedulePatch;
    }) => {
      const sp = vars.schedulePatch;
      return client.updateEntity(
        {
          id: vars.entity.id,
          entityKind: vars.entity.entityKind,
          ...(vars.name !== undefined ? { name: vars.name } : {}),
          ...(vars.priority !== undefined ? { priority: vars.priority } : {}),
          ...(sp?.deferUntil !== undefined
            ? sp.deferUntil === null
              ? { clearDeferUntil: true }
              : { deferUntil: sp.deferUntil }
            : {}),
          ...(sp?.plannedAt !== undefined
            ? sp.plannedAt === null
              ? { clearPlannedAt: true }
              : { plannedAt: sp.plannedAt }
            : {}),
          ...(sp?.dueAt !== undefined
            ? sp.dueAt === null
              ? { clearDueAt: true }
              : { dueAt: sp.dueAt }
            : {}),
          ...(sp?.estimatedHours !== undefined
            ? sp.estimatedHours === null
              ? { clearEstimatedHours: true }
              : { estimatedHours: sp.estimatedHours }
            : {}),
        },
        auth,
      );
    },
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) => {
          if (item.id !== vars.entity.id) {
            return item;
          }
          const sp = vars.schedulePatch;
          return {
            ...item,
            ...(vars.name !== undefined ? { name: vars.name } : {}),
            ...(vars.priority !== undefined && item.entityKind === "task"
              ? { priority: vars.priority }
              : {}),
            ...(sp && item.entityKind === "task"
              ? {
                  ...(sp.deferUntil !== undefined
                    ? { deferUntil: sp.deferUntil }
                    : {}),
                  ...(sp.plannedAt !== undefined
                    ? { plannedAt: sp.plannedAt }
                    : {}),
                  ...(sp.dueAt !== undefined ? { dueAt: sp.dueAt } : {}),
                  ...(sp.estimatedHours !== undefined
                    ? { estimatedHours: sp.estimatedHours }
                    : {}),
                }
              : {}),
          } as RealmEntity;
        }),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setErrorMsg(
        `Update failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
  });

  const transitionMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity; toStatus: string }) =>
      client.transitionEntityStatus(
        vars.entity.id,
        vars.toStatus,
        `Transition to ${vars.toStatus}`,
        auth,
      ),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.entity.id
            ? ({ ...item, status: vars.toStatus } as RealmEntity)
            : item,
        ),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setBoardRevision((r) => r + 1);
      setErrorMsg(
        `Status transition failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: (vars: {
      taskId: string;
      newParentTaskId: string | null;
      sortOrder: number;
    }) =>
      client.moveTask(vars.taskId, vars.newParentTaskId, vars.sortOrder, auth),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await Promise.all([
        queryClient.cancelQueries({ queryKey }),
        queryClient.cancelQueries({ queryKey: relationshipsQueryKey }),
      ]);
      const previousEntities =
        queryClient.getQueryData<RealmEntity[]>(queryKey);
      const previousRels = queryClient.getQueryData<Relationship[]>(
        relationshipsQueryKey,
      );

      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.taskId && item.entityKind === "task"
            ? ({ ...item, sortOrder: vars.sortOrder } as RealmEntity)
            : item,
        ),
      );

      queryClient.setQueryData<Relationship[]>(
        relationshipsQueryKey,
        (old = []) => {
          const filtered = old.filter(
            (r) =>
              !(r.sourceId === vars.taskId && r.relationshipType === "PART_OF"),
          );
          if (!vars.newParentTaskId) {
            return filtered;
          }
          return [
            ...filtered,
            {
              id: `optimistic-${vars.taskId}`,
              sourceId: vars.taskId,
              targetId: vars.newParentTaskId,
              relationshipType: "PART_OF",
              metadata: {},
              createdBy: auth.sub ?? `dev:${auth.role}`,
              createdAt: new Date().toISOString(),
            },
          ];
        },
      );

      return { previousEntities, previousRels };
    },
    onError: (err, _vars, context) => {
      if (context?.previousEntities) {
        queryClient.setQueryData(queryKey, context.previousEntities);
      }
      if (context?.previousRels) {
        queryClient.setQueryData(relationshipsQueryKey, context.previousRels);
      }
      setErrorMsg(
        `Move failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
  });

  const gridRows = useMemo(
    () =>
      visibleEntities.map((entity) => ({
        id: entity.id,
        code: entity.code,
        name: entity.name,
        subtype: getEntitySubtype(entity),
        status: entity.status,
        createdBy: entity.createdBy,
      })),
    [visibleEntities],
  );

  const kanbanColumns = useMemo<KanbanColumnDef[]>(
    () =>
      STATUS_OPTIONS_BY_KIND[activeKind]
        .filter(
          (status) =>
            showClosed || getStatusCategory(activeKind, status) !== "closed",
        )
        .map((status) => ({
          id: status,
          label: STATUS_LABELS[status] ?? status,
        })),
    [activeKind, showClosed],
  );

  const kanbanCards = useMemo<KanbanCardItem[]>(
    () =>
      visibleEntities.map((entity) => ({
        id: entity.id,
        label: `${entity.code} · ${entity.name}`,
        column: entity.status,
        description: `${getEntitySubtype(entity)} · ${entity.createdBy}`,
        priority:
          entity.entityKind === "task"
            ? priorityToKanbanRank(entity.priority)
            : 3,
      })),
    [visibleEntities],
  );

  const handleCellUpdate = useCallback(
    (rowId: string, columnId: string, value: unknown) => {
      if (columnId !== "name") {
        return;
      }
      const target = entityById.get(rowId);
      if (!target) {
        return;
      }
      const nextName =
        typeof value === "string" ? value.trim() : String(value ?? "").trim();
      if (!nextName || nextName === target.name) {
        return;
      }
      updateEntityMutation.mutate({ entity: target, name: nextName });
    },
    [entityById, updateEntityMutation],
  );

  const handleMoveCard = useCallback(
    (cardId: string, toColumn: string) => {
      const target = entityById.get(cardId);
      if (!target || target.status === toColumn) {
        return;
      }
      transitionMutation.mutate({ entity: target, toStatus: toColumn });
    },
    [entityById, transitionMutation],
  );

  const handleDrawerUpdated = useCallback(
    (updated: RealmEntity) => {
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) => (item.id === updated.id ? updated : item)),
      );
      setBoardRevision((r) => r + 1);
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
    [queryClient, queryKey],
  );

  const handleMoveTask = useCallback(
    (taskId: string, newParentTaskId: string | null, sortOrder: number) => {
      moveTaskMutation.mutate({ taskId, newParentTaskId, sortOrder });
    },
    [moveTaskMutation],
  );

  const handleQuickCreateSubtask = useCallback(
    async (parentTask: Task, title: string, draft?: InlineTaskDraft) => {
      setErrorMsg(null);
      const suffix = Date.now().toString(36).toUpperCase().slice(-4);
      try {
        await client.createTask(
          {
            code: `${parentTask.code}-${suffix}`,
            name: title,
            taskType:
              (draft?.taskType as Task["taskType"]) ?? parentTask.taskType,
            priority: (draft?.priority as TaskPriority) ?? parentTask.priority,
            contextId: parentTask.contextId,
            parentTaskId: parentTask.id,
            deferUntil: draft?.deferUntil ?? null,
            plannedAt: draft?.plannedAt ?? null,
            dueAt: draft?.dueAt ?? null,
            estimatedHours: draft?.estimatedHours ?? null,
            taskKind: draft?.taskKind ?? "task",
          },
          auth,
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["entities"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        ]);
      } catch (err) {
        setErrorMsg(
          `Failed to create subtask: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [client, auth, queryClient],
  );

  const handleFocusTask = useCallback((taskId: string) => {
    setActiveKind("task");
    setViewMode("outliner");
    setFocusedTaskId(taskId);
  }, []);

  const buildEntityUrl = useCallback(
    (entity: { id: string; entityKind: string }) => {
      const url = new URL(window.location.href);
      url.searchParams.set("kind", entity.entityKind);
      url.searchParams.set("detail", entity.id);
      return url.toString();
    },
    [],
  );

  const handleCopyEntityLink = useCallback(
    (entity: { id: string; entityKind: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      const targetUrl = buildEntityUrl(entity);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(targetUrl);
      }
      void message.success("Link copied");
    },
    [buildEntityUrl, message],
  );

  const handleCopyMarkdownLink = useCallback(
    (entity: { id: string; entityKind: string; name: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      const targetUrl = buildEntityUrl(entity);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(`[${entity.name}](${targetUrl})`);
      }
      void message.success("Markdown link copied");
    },
    [buildEntityUrl, message],
  );

  const handleQuickCreateTaskInGroup = useCallback(
    async (groupKey: string, title: string, draft?: InlineTaskDraft) => {
      setErrorMsg(null);
      const suffix = Date.now().toString(36).toUpperCase().slice(-5);
      try {
        const created = await client.createTask(
          {
            code: `TSK-${suffix}`,
            name: title,
            taskType: (draft?.taskType as Task["taskType"]) ?? "animation",
            priority:
              groupBy === "priority"
                ? (groupKey as TaskPriority)
                : ((draft?.priority as TaskPriority) ?? "none"),
            deferUntil: draft?.deferUntil ?? null,
            plannedAt: draft?.plannedAt ?? null,
            dueAt: draft?.dueAt ?? null,
            estimatedHours: draft?.estimatedHours ?? null,
            taskKind: draft?.taskKind ?? "task",
          },
          auth,
        );
        if (groupBy === "status" && groupKey !== "todo") {
          try {
            await client.transitionEntityStatus(
              created.id,
              groupKey,
              `Quick create in ${groupKey}`,
              auth,
            );
          } catch {
            void message.info(
              "Task created in Todo (direct transition to this status is disallowed)",
            );
          }
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["entities"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        ]);
      } catch (err) {
        setErrorMsg(
          `Failed to create task: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [auth, client, groupBy, message, queryClient],
  );

  const handleCopyEntityCode = useCallback(
    (entity: { code: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(entity.code);
      }
      void message.success("ID copied");
    },
    [message],
  );

  const handleOpenInNewTab = useCallback(
    (entity: { id: string; entityKind: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      window.open(buildEntityUrl(entity), "_blank", "noopener,noreferrer");
    },
    [buildEntityUrl],
  );

  const handleOpenInDrawer = useCallback((task: Task) => {
    setDetailMode("drawer");
    setSelectedEntityId(task.id);
  }, []);

  const archiveMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity; archived: boolean }) =>
      client.setEntityArchived(vars.entity.id, vars.archived, auth),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      const nextArchivedAt = vars.archived ? new Date().toISOString() : null;
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.entity.id
            ? ({ ...item, archivedAt: nextArchivedAt } as RealmEntity)
            : item,
        ),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setErrorMsg(
        `Archive failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
  });

  const handleToggleArchive = useCallback(
    (entity: RealmEntity) => {
      archiveMutation.mutate({
        entity,
        archived: !entity.archivedAt,
      });
    },
    [archiveMutation],
  );

  const deleteEntityMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity }) =>
      client.deleteEntity(vars.entity.id, auth),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      const toRemove = new Set<string>([vars.entity.id]);
      if (vars.entity.entityKind === "task") {
        const queue = [vars.entity.id];
        while (queue.length > 0) {
          const current = queue.shift();
          if (!current) {
            continue;
          }
          for (const rel of relationships) {
            if (
              rel.relationshipType === "PART_OF" &&
              rel.targetId === current
            ) {
              if (!toRemove.has(rel.sourceId)) {
                toRemove.add(rel.sourceId);
                queue.push(rel.sourceId);
              }
            }
          }
        }
      }
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.filter((item) => !toRemove.has(item.id)),
      );
      if (selectedEntityId && toRemove.has(selectedEntityId)) {
        setSelectedEntityId(null);
      }
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setErrorMsg(
        `Delete failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
  });

  const handleDeleteEntity = useCallback(
    (entity: RealmEntity) => {
      deleteEntityMutation.mutate({ entity });
    },
    [deleteEntityMutation],
  );

  const viewOptions =
    activeKind === "task"
      ? [
          { label: "Outliner", value: "outliner" as const },
          { label: "Grid", value: "grid" as const },
          { label: "Kanban", value: "kanban" as const },
          { label: "Calendar", value: "calendar" as const },
        ]
      : [
          { label: "Grid", value: "grid" as const },
          { label: "Kanban", value: "kanban" as const },
        ];

  const displayError =
    errorMsg ??
    (queryError
      ? queryError instanceof Error
        ? queryError.message
        : String(queryError)
      : null);

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        backgroundColor: "#0c0c0c",
      }}
    >
      <AppSidebar
        activeKind={activeKind}
        onSelectKind={(val) => {
          setSelectedEntityId(null);
          setErrorMsg(null);
          setFocusedTaskId(null);
          setActiveKind(val);
          if (val === "task") {
            setViewMode("outliner");
          } else if (viewMode === "outliner") {
            setViewMode("grid");
          }
        }}
        role={auth.role}
        roleOptions={ROLE_OPTIONS}
        onChangeRole={
          onChangeRole
            ? (role) => {
                setErrorMsg(null);
                onChangeRole(role as RoleTier);
              }
            : undefined
        }
      />

      <main
        style={{
          flex: 1,
          minWidth: 0,
          padding: "0 24px 24px",
          backgroundColor: "#0c0c0c",
        }}
      >
        <ViewTopBar
          viewMode={viewMode}
          viewOptions={viewOptions}
          onChangeViewMode={setViewMode}
          showTaskControls={activeKind === "task"}
          showOutlinerControls={
            activeKind === "task" && viewMode === "outliner"
          }
          groupBy={groupBy}
          groupByOptions={GROUP_BY_OPTIONS}
          onChangeGroupBy={(next) => setGroupBy(next as TaskGroupBy)}
          subtasksDisplayMode={subtasksDisplayMode}
          onChangeSubtasksDisplayMode={setSubtasksDisplayMode}
          visibility={visibility}
          visibilityOptions={[
            { label: "Available", value: "available" },
            { label: "Remaining", value: "remaining" },
            { label: "All", value: "all" },
          ]}
          onChangeVisibility={(next) =>
            setVisibility(next as TaskVisibilityFilter)
          }
          showClosed={showClosed}
          onToggleShowClosed={() => setShowClosed((prev) => !prev)}
          showArchived={showArchived}
          onToggleShowArchived={() => setShowArchived((prev) => !prev)}
          dimUnavailable={dimUnavailable}
          onToggleDimUnavailable={() => {
            setDimUnavailable((prev) => {
              const next = !prev;
              try {
                window.localStorage.setItem(
                  "realm.dimUnavailable",
                  String(next),
                );
              } catch {
                // ignore storage quota errors
              }
              return next;
            });
          }}
          newLabel={
            activeKind === "task"
              ? "Add Task"
              : activeKind === "asset"
                ? "Add Asset"
                : "Add Context"
          }
          onClickNew={() => {
            setCreateParentTask(null);
            setCreateOpen(true);
          }}
        />

        {activeKind === "task" && viewMode === "outliner" && focusedTaskId && (
          <nav
            aria-label="Breadcrumb"
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 4,
              padding: "6px 0 10px",
              marginBottom: 14,
              borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
            }}
          >
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{ fontSize: "var(--fs-body)" }}
              onClick={() => setFocusedTaskId(null)}
            >
              <KIND_ICONS.task size={16} />
              <span>All Tasks</span>
            </button>
            {taskBreadcrumbs.map((crumb, idx) => {
              const isLast = idx === taskBreadcrumbs.length - 1;
              return (
                <span
                  key={crumb.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      color: "var(--text-5)",
                      opacity: 0.6,
                      fontSize: "var(--fs-body)",
                      padding: "0 2px",
                    }}
                  >
                    /
                  </span>
                  <button
                    type="button"
                    className="realm-breadcrumb-item"
                    style={{
                      fontSize: "var(--fs-body)",
                      ...(isLast
                        ? { color: "var(--text-1)", fontWeight: 600 }
                        : {}),
                    }}
                    onClick={() => setFocusedTaskId(crumb.id)}
                  >
                    <StatusGlyph status={crumb.status} size={15} />
                    <span>{crumb.name}</span>
                  </button>
                </span>
              );
            })}
            <Tooltip title="Open details" placement="top">
              <button
                type="button"
                aria-label="Open details"
                className="realm-icon-btn"
                onClick={() => setSelectedEntityId(focusedTaskId)}
              >
                <IconPopOut size={15} />
              </button>
            </Tooltip>
          </nav>
        )}

        {displayError && (
          <Alert
            type="error"
            showIcon
            closable
            onClose={() => setErrorMsg(null)}
            title={displayError}
            style={{ marginBottom: 16 }}
          />
        )}

        <Spin
          spinning={
            isPending || isFetching || (activeKind === "task" && isFetchingRels)
          }
        >
          {activeKind === "task" && viewMode === "outliner" ? (
            <TaskOutlinerTable<Task>
              groups={taskTreeGroups}
              showGroupHeaders={groupBy !== "none"}
              groupByMode={groupBy}
              subtasksDisplayMode={subtasksDisplayMode}
              dimUnavailable={dimUnavailable}
              rootTaskId={focusedTaskId}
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
              getTaskAvailability={(task) =>
                getTaskAvailability(task, allTaskEntities, relationships)
              }
              getTaskDependencies={(task) =>
                getTaskDependencySummary(task, allTaskEntities, relationships)
              }
              composerVisibleFields={composerFields}
              composerFieldOptions={QUICK_TASK_FIELD_REGISTRY}
              onChangeComposerFields={(keys) => {
                const typed = keys as QuickTaskFieldKey[];
                setComposerFields(typed);
                saveQuickTaskFields(typed);
              }}
              taskTypeOptions={TASK_TYPES}
              isDescendant={(ancestorId, candidateId) =>
                isDescendantTask(ancestorId, candidateId, relationships)
              }
              onOpenDetail={(task) => setSelectedEntityId(task.id)}
              onFocusTask={(task) => handleFocusTask(task.id)}
              onCopyLink={handleCopyEntityLink}
              onCopyMarkdownLink={handleCopyMarkdownLink}
              onCopyCode={handleCopyEntityCode}
              onOpenInNewTab={handleOpenInNewTab}
              onOpenInDrawer={handleOpenInDrawer}
              onToggleArchive={handleToggleArchive}
              onDeleteTask={handleDeleteEntity}
              selectedTaskIds={selectedTaskIds}
              onToggleSelectTask={handleToggleSelectTask}
              onRenameTask={(task, nextName) => {
                updateEntityMutation.mutate({ entity: task, name: nextName });
              }}
              onCreateSubtask={handleQuickCreateSubtask}
              onCreateTaskInGroup={handleQuickCreateTaskInGroup}
              onTransitionStatus={(task, toStatus) => {
                transitionMutation.mutate({ entity: task, toStatus });
              }}
              onChangePriority={(task, priority) => {
                updateEntityMutation.mutate({
                  entity: task,
                  priority: priority as TaskPriority,
                });
              }}
              onUpdateSchedule={(task, patch) => {
                updateEntityMutation.mutate({
                  entity: task,
                  schedulePatch: patch,
                });
              }}
              onMoveTask={handleMoveTask}
              externalLinkRules={loadExternalLinkRules()}
              onSaveExternalLinkRules={(nextRules) =>
                saveExternalLinkRules(nextRules)
              }
              resolveTaskExternalLinks={(task) => {
                const rules = loadExternalLinkRules();
                return (task.externalLinks ?? [])
                  .map((l) => resolveExternalLink(l, rules))
                  .filter((r): r is NonNullable<typeof r> => r !== null);
              }}
              resolveCandidateExternalLink={(url) =>
                resolveExternalLink(
                  { id: "preview", url },
                  loadExternalLinkRules(),
                )
              }
              onSaveTaskExternalLinks={async (task, nextLinks) => {
                await client.setEntityExternalLinks(task.id, nextLinks, auth);
                await queryClient.invalidateQueries({ queryKey: ["entities"] });
              }}
            />
          ) : viewMode === "grid" ? (
            <GridView
              rows={gridRows}
              columns={GRID_COLUMNS}
              onRowClick={(row) => {
                setSelectedEntityId(String(row.id));
              }}
              onCellUpdate={handleCellUpdate}
            />
          ) : viewMode === "calendar" && activeKind === "task" ? (
            <CalendarView
              items={calendarItems}
              resetKey={`${calendarRevision}-${workCalendarConfig.overrides.length}`}
              overrides={workCalendarConfig.overrides}
              onAddOverride={(ov) => {
                const nextConfig: WorkCalendarConfig = {
                  ...workCalendarConfig,
                  overrides: [
                    ...workCalendarConfig.overrides,
                    { id: `ov-${Date.now()}`, ...ov },
                  ],
                };
                setWorkCalendarConfig(nextConfig);
                saveWorkCalendarConfig(nextConfig);
              }}
              onRemoveOverride={(id) => {
                const nextConfig: WorkCalendarConfig = {
                  ...workCalendarConfig,
                  overrides: workCalendarConfig.overrides.filter(
                    (o) => o.id !== id,
                  ),
                };
                setWorkCalendarConfig(nextConfig);
                saveWorkCalendarConfig(nextConfig);
              }}
              onSelectItem={handleSelectCalendarItem}
              onRescheduleItem={(id, start, end) =>
                void handleRescheduleCalendarItem(id, start, end)
              }
            />
          ) : (
            <KanbanView
              key={`${activeKind}-${boardRevision}-${showClosed}`}
              columns={kanbanColumns}
              cards={kanbanCards}
              resetKey={`${activeKind}-${boardRevision}-${showClosed}`}
              onMoveCard={handleMoveCard}
              onSelectCard={(cardId) => {
                setSelectedEntityId(cardId);
              }}
            />
          )}
        </Spin>
      </main>

      <EntityDetailView
        entity={selectedEntity}
        client={client}
        auth={auth}
        allTasks={allTaskEntities}
        relationships={relationships}
        containerMode={detailMode}
        onContainerModeChange={setDetailMode}
        onClose={() => setSelectedEntityId(null)}
        onUpdated={handleDrawerUpdated}
        onSelectEntityId={setSelectedEntityId}
        onFocusTask={handleFocusTask}
        onCopyLink={handleCopyEntityLink}
        onCopyMarkdownLink={handleCopyMarkdownLink}
        onCopyCode={handleCopyEntityCode}
        onOpenInNewTab={handleOpenInNewTab}
        onOpenInDrawer={handleOpenInDrawer}
        onToggleArchive={handleToggleArchive}
        onDeleteEntity={handleDeleteEntity}
        onRenameTask={(task, nextName) => {
          updateEntityMutation.mutate({ entity: task, name: nextName });
        }}
        onCreateSubtask={handleQuickCreateSubtask}
        onTransitionTaskStatus={(task, toStatus) => {
          transitionMutation.mutate({ entity: task, toStatus });
        }}
        onChangeTaskPriority={(task, priority) => {
          updateEntityMutation.mutate({
            entity: task,
            priority: priority as TaskPriority,
          });
        }}
        onMoveTask={handleMoveTask}
        onRelationshipsChanged={() => {
          void queryClient.invalidateQueries({ queryKey: ["relationships"] });
          void queryClient.invalidateQueries({ queryKey: ["entities"] });
        }}
        composerVisibleFields={composerFields}
        composerFieldOptions={QUICK_TASK_FIELD_REGISTRY}
        onChangeComposerFields={(keys) => {
          const typed = keys as QuickTaskFieldKey[];
          setComposerFields(typed);
          saveQuickTaskFields(typed);
        }}
        taskTypeOptions={TASK_TYPES}
      />

      <CreateEntityModal
        open={createOpen}
        kind={activeKind}
        parentTask={createParentTask}
        client={client}
        auth={auth}
        onCancel={() => {
          setCreateOpen(false);
          setCreateParentTask(null);
        }}
        onCreated={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["entities"] }),
            queryClient.invalidateQueries({ queryKey: ["relationships"] }),
          ]);
        }}
      />

      {activeKind === "task" &&
        viewMode === "outliner" &&
        selectedTaskIds.size > 0 && (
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
                      transitionMutation.mutate({
                        entity: target,
                        toStatus: key,
                      });
                    }
                  }
                  setSelectedTaskIds(new Set());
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
                      updateEntityMutation.mutate({
                        entity: target,
                        priority: key as TaskPriority,
                      });
                    }
                  }
                  setSelectedTaskIds(new Set());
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
                    archiveMutation.mutate({ entity: target, archived: true });
                  }
                }
                setSelectedTaskIds(new Set());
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
                  content:
                    "Selected items and nested subtasks will be removed.",
                  okText: "Delete",
                  okButtonProps: { danger: true },
                  cancelText: "Cancel",
                  onOk: () => {
                    for (const id of selectedTaskIds) {
                      const target = entityById.get(id);
                      if (target) {
                        deleteEntityMutation.mutate({ entity: target });
                      }
                    }
                    setSelectedTaskIds(new Set());
                  },
                });
              }}
            >
              Delete
            </Button>

            <Button
              size="small"
              type="text"
              onClick={() => setSelectedTaskIds(new Set())}
            >
              Clear
            </Button>
          </div>
        )}
    </div>
  );
}
