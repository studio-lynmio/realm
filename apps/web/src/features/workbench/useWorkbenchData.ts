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
  type TaskTreeNode,
} from "../../domain/taskTree";
import {
  type Context,
  getEntitySubtype,
  type ProvActivity,
  type RealmEntity,
  type Relationship,
  type Task,
} from "../../domain/types";
import type {
  PerspectiveSpec,
  WorkDomainId,
} from "../../domain/workbenchLenses";
import type { SidebarTreeNode } from "../../ui/AppSidebar";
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

function mapTaskTreeToSidebarNodes(
  nodes: readonly TaskTreeNode[],
): SidebarTreeNode[] {
  return nodes.map((node) => ({
    id: node.task.id,
    label: node.task.name,
    status: node.task.status,
    kind: "task",
    children: mapTaskTreeToSidebarNodes(node.subRows ?? []),
  }));
}

function collectDescendantContextIds(
  rootContextId: string,
  contexts: readonly Context[],
  relationships: readonly Relationship[],
): Set<string> {
  const childrenByParent = new Map<string, Set<string>>();
  const linkChild = (parentId: string, childId: string) => {
    const set = childrenByParent.get(parentId) ?? new Set<string>();
    set.add(childId);
    childrenByParent.set(parentId, set);
  };
  for (const ctx of contexts) {
    if (!ctx.deletedAt && ctx.parentContextId) {
      linkChild(ctx.parentContextId, ctx.id);
    }
  }
  for (const rel of relationships) {
    if (rel.relationshipType === "PART_OF") {
      linkChild(rel.targetId, rel.sourceId);
    }
  }
  const result = new Set<string>([rootContextId]);
  const queue = [rootContextId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = childrenByParent.get(current);
    if (!children) {
      continue;
    }
    for (const childId of children) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

function buildSidebarContextTree(
  contexts: readonly Context[],
  relationships: readonly Relationship[],
  showArchived: boolean,
): SidebarTreeNode[] {
  const byId = new Map<string, Context>();
  for (const ctx of contexts) {
    if (!ctx.deletedAt && (showArchived || !ctx.archivedAt)) {
      byId.set(ctx.id, ctx);
    }
  }
  const parentByChild = new Map<string, string>();
  const childrenByParent = new Map<string, Context[]>();
  const linkParent = (childId: string, parentId: string) => {
    if (!byId.has(childId) || !byId.has(parentId) || childId === parentId) {
      return;
    }
    parentByChild.set(childId, parentId);
    const list = childrenByParent.get(parentId) ?? [];
    const child = byId.get(childId)!;
    if (!list.some((c) => c.id === child.id)) {
      list.push(child);
      childrenByParent.set(parentId, list);
    }
  };
  for (const ctx of byId.values()) {
    if (ctx.parentContextId) {
      linkParent(ctx.id, ctx.parentContextId);
    }
  }
  for (const rel of relationships) {
    if (rel.relationshipType === "PART_OF") {
      linkParent(rel.sourceId, rel.targetId);
    }
  }
  const compareContexts = (a: Context, b: Context) => {
    const orderDiff = (a.sortOrder ?? 1000) - (b.sortOrder ?? 1000);
    return orderDiff !== 0 ? orderDiff : a.name.localeCompare(b.name);
  };

  const roots = Array.from(byId.values())
    .filter((ctx) => !parentByChild.has(ctx.id))
    .sort(compareContexts);

  const buildNode = (ctx: Context, visited: Set<string>): SidebarTreeNode => {
    const nextVisited = new Set(visited);
    nextVisited.add(ctx.id);
    const children = (childrenByParent.get(ctx.id) ?? [])
      .filter((child) => !nextVisited.has(child.id))
      .sort(compareContexts)
      .map((child) => buildNode(child, nextVisited));
    return {
      id: ctx.id,
      label: ctx.name,
      kind: "context",
      sortOrder: ctx.sortOrder ?? 1000,
      children,
    };
  };

  return roots.map((root) => buildNode(root, new Set()));
}

export function useWorkbenchData(params: {
  client: RealmDataClient;
  auth: AuthSessionContext;
  activeDomain: WorkDomainId;
  activeKind: CoreKind;
  activePerspective: PerspectiveSpec | undefined;
  selectedContextId: string | null;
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
    activeDomain,
    activeKind,
    activePerspective,
    selectedContextId,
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
    enabled:
      activeKind === "task" ||
      activeDomain === "opm" ||
      activeDomain === "shots",
  });

  const { data: contextEntitiesRaw = [] } = useQuery<RealmEntity[]>({
    queryKey: ["entities", "context", auth.role, auth.sub],
    queryFn: () => client.listEntities("context", auth),
    enabled:
      activeDomain === "opm" ||
      activeDomain === "shots" ||
      selectedContextId !== null,
  });

  const { data: statusTransitions = [] } = useQuery<ProvActivity[]>({
    queryKey: ["status-transitions", auth.role, auth.sub],
    queryFn: () => client.listStatusTransitions(auth),
    enabled: activeKind === "task" && viewMode === "calendar",
  });

  const contextEntities = useMemo<Context[]>(
    () =>
      contextEntitiesRaw.filter(
        (e): e is Context => e.entityKind === "context" && !e.deletedAt,
      ),
    [contextEntitiesRaw],
  );

  const contextById = useMemo(() => {
    const map = new Map<string, Context>();
    for (const ctx of contextEntities) {
      map.set(ctx.id, ctx);
    }
    return map;
  }, [contextEntities]);

  const selectedContextIds = useMemo(() => {
    if (!selectedContextId) {
      return null;
    }
    return collectDescendantContextIds(
      selectedContextId,
      contextEntities,
      relationships,
    );
  }, [selectedContextId, contextEntities, relationships]);

  const inContextTaskIds = useMemo(() => {
    if (!selectedContextIds) {
      return null;
    }
    const ids = new Set<string>();
    for (const rel of relationships) {
      if (
        rel.relationshipType === "IN_CONTEXT" &&
        selectedContextIds.has(rel.targetId)
      ) {
        ids.add(rel.sourceId);
      }
    }
    return ids;
  }, [selectedContextIds, relationships]);

  const anyInContextTaskIds = useMemo(() => {
    const ids = new Set<string>();
    for (const rel of relationships) {
      if (rel.relationshipType === "IN_CONTEXT") {
        ids.add(rel.sourceId);
      }
    }
    return ids;
  }, [relationships]);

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
      if (
        selectedContextIds &&
        activeKind === "task" &&
        entity.entityKind === "task"
      ) {
        const matchesDirect =
          entity.contextId !== null &&
          entity.contextId !== undefined &&
          selectedContextIds.has(entity.contextId);
        const matchesRel = inContextTaskIds?.has(entity.id) ?? false;
        if (!matchesDirect && !matchesRel) {
          return false;
        }
      } else if (
        target?.unassignedOnly &&
        selectedContextId === null &&
        activeKind === "task" &&
        entity.entityKind === "task"
      ) {
        if (entity.contextId || anyInContextTaskIds.has(entity.id)) {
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
    selectedContextId,
    selectedContextIds,
    inContextTaskIds,
    anyInContextTaskIds,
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

  const sidebarTaskTree = useMemo<SidebarTreeNode[]>(() => {
    if (activeDomain !== "opm") {
      return [];
    }
    const roots = buildTaskTree(allTaskEntities, relationships, null);
    return mapTaskTreeToSidebarNodes(roots);
  }, [activeDomain, allTaskEntities, relationships]);

  const sidebarContextTree = useMemo<SidebarTreeNode[]>(() => {
    if (activeDomain !== "opm" && activeDomain !== "shots") {
      return [];
    }
    return buildSidebarContextTree(
      contextEntities,
      relationships,
      showArchived,
    );
  }, [activeDomain, contextEntities, relationships, showArchived]);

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
    contextById,
    selectedEntity,
    taskEntities,
    allTaskEntities,
    taskTreeGroups,
    taskBreadcrumbs,
    sidebarTaskTree,
    sidebarContextTree,
    gridRows,
    kanbanColumns,
    kanbanCards,
  };
}
