import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  getStatusCategory,
  STATUS_OPTIONS_BY_KIND,
} from "../../domain/stateMachine";
import {
  filterTasksByVisibility,
  type TaskVisibilityFilter,
} from "../../domain/taskAvailability";
import {
  buildTaskTree,
  getTaskBreadcrumbs,
  groupTaskTreeNodes,
  type TaskGroupBy,
} from "../../domain/taskTree";
import {
  getEntitySubtype,
  type ProvActivity,
  type RealmEntity,
  type Relationship,
  type Task,
} from "../../domain/types";
import type { PerspectiveSpec } from "../../domain/workbenchLenses";
import type { KanbanCardItem, KanbanColumnDef } from "../../ui/KanbanView";
import { STATUS_LABELS } from "../../ui/theme";
import type { CoreKind } from "../CreateEntityModal";
import type { ViewMode } from "./useWorkbenchUrlState";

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

export function useWorkbenchData(params: {
  client: RealmDataClient;
  auth: AuthSessionContext;
  activeKind: CoreKind;
  activePerspective: PerspectiveSpec | undefined;
  viewMode: ViewMode;
  focusedTaskId: string | null;
  groupBy: TaskGroupBy;
  visibility: TaskVisibilityFilter;
  showClosed: boolean;
  showArchived: boolean;
  selectedEntityId: string | null;
}) {
  const {
    client,
    auth,
    activeKind,
    activePerspective,
    viewMode,
    focusedTaskId,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    selectedEntityId,
  } = params;

  const queryKey = useMemo(
    () => ["entities", activeKind, auth.role, auth.sub] as const,
    [activeKind, auth.role, auth.sub],
  );

  const relationshipsQueryKey = useMemo(
    () => ["relationships", auth.role, auth.sub] as const,
    [auth.role, auth.sub],
  );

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
    const target =
      activePerspective?.status === "ready"
        ? activePerspective.target
        : undefined;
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
      if (target?.taskTypes && entity.entityKind === "task") {
        if (!target.taskTypes.includes(entity.taskType)) {
          return false;
        }
      }
      if (target?.taskKinds && entity.entityKind === "task") {
        if (!target.taskKinds.includes(entity.taskKind)) {
          return false;
        }
      }
      if (target?.contextTypes && entity.entityKind === "context") {
        if (!target.contextTypes.includes(entity.contextType)) {
          return false;
        }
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
    activePerspective,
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

  return {
    queryKey,
    relationshipsQueryKey,
    entities,
    isPending,
    isFetching,
    queryError,
    relationships,
    isFetchingRels,
    statusTransitions,
    visibleEntities,
    entityById,
    selectedEntity,
    taskEntities,
    allTaskEntities,
    taskTreeGroups,
    taskBreadcrumbs,
    gridRows,
    kanbanColumns,
    kanbanCards,
  };
}
