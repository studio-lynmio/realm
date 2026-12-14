import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  getStatusCategory,
  isTerminalTaskStatus,
  STATUS_OPTIONS_BY_KIND,
} from "../../domain/stateMachine";
import {
  filterTasksByVisibility,
  type TaskVisibilityFilter,
} from "../../domain/taskAvailability";
import {
  filterTasksByQuery,
  legacyVisibilityToRuleGroup,
  type RuleGroupType,
} from "../../domain/taskFilterEngine";
import {
  buildContextTree,
  buildMultiContextBreadcrumb,
  buildTaskTree,
  type ContextTreeNode,
  getEntityContextIds,
  getTaskBreadcrumbs,
  groupTaskTreeNodes,
  type MultiContextBreadcrumb,
  type TaskGroupBy,
  type TaskTreeNode,
} from "../../domain/taskTree";
import {
  type Context,
  getEntitySubtype,
  type Participant,
  type ProvActivity,
  type RealmEntity,
  type Relationship,
  type SortDirection,
  type SuspendedGroupMode,
  type Task,
  type TaskSortBy,
} from "../../domain/types";
import {
  LEGACY_DOMAIN_MAP,
  type PerspectiveSpec,
  type WorkDomainId,
} from "../../domain/workbenchLenses";
import type { SidebarTreeNode } from "../../ui/AppSidebar";
import type {
  ContextDisciplineSlot,
  ContextDisciplineSlotStatus,
  ContextTaskCount,
} from "../../ui/ContextOutlinerTable";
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
  remainingCountsByContextId: ReadonlyMap<string, number>,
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
      count: remainingCountsByContextId.get(ctx.id) ?? 0,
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
  sortBy?: TaskSortBy;
  sortDir?: SortDirection;
  statusGroupOrder?: SortDirection;
  filter?: RuleGroupType;
  suspendedGroupMode?: SuspendedGroupMode;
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
    sortBy,
    sortDir,
    statusGroupOrder = "desc",
    filter,
    suspendedGroupMode = "combined",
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
      activeKind === "context" ||
      activeDomain !== "ontology",
  });

  const { data: taskEntitiesForCountsRaw = [] } = useQuery<RealmEntity[]>({
    queryKey: ["entities", "task", auth.role, auth.sub],
    queryFn: () => client.listEntities("task", auth),
    enabled: activeKind === "context" || activeDomain !== "ontology",
  });

  const { data: contextEntitiesRaw = [] } = useQuery<RealmEntity[]>({
    queryKey: ["entities", "context", auth.role, auth.sub],
    queryFn: () => client.listEntities("context", auth),
    enabled: activeDomain !== "ontology" || selectedContextId !== null,
  });

  const { data: statusTransitions = [] } = useQuery<ProvActivity[]>({
    queryKey: ["status-transitions", auth.role, auth.sub],
    queryFn: () => client.listStatusTransitions(auth),
    enabled: activeKind === "task" && viewMode === "calendar",
  });

  const { data: participantEntitiesRaw = [] } = useQuery<RealmEntity[]>({
    queryKey: ["entities", "participant", auth.role, auth.sub],
    queryFn: () => client.listEntities("participant", auth),
  });

  const participants = useMemo<Participant[]>(
    () =>
      participantEntitiesRaw.filter(
        (e): e is Participant => e.entityKind === "participant" && !e.deletedAt,
      ),
    [participantEntitiesRaw],
  );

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
    const normalizedDomain = LEGACY_DOMAIN_MAP[activeDomain] ?? activeDomain;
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
      if (
        normalizedDomain !== "opm" &&
        normalizedDomain !== "ontology" &&
        entity.lensKeys !== undefined &&
        entity.lensKeys !== null
      ) {
        if (!entity.lensKeys.includes(normalizedDomain)) {
          return false;
        }
      }
      if (target?.taskTypes && entity.entityKind === "task") {
        const fc = (entity.hasTaskFunctionalClass ?? "").replace(
          "https://lynmio.com/ontology/",
          "",
        );
        if (!target.taskTypes.includes(fc)) {
          return false;
        }
      }
      if (target?.hasTaskTypes && entity.entityKind === "task") {
        const tt = (entity.hasTaskType ?? "").replace(
          "https://lynmio.com/ontology/",
          "",
        );
        if (!target.hasTaskTypes.includes(tt)) {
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
      const tasks = base.filter((e): e is Task => e.entityKind === "task");
      const effectiveFilter =
        filter ??
        legacyVisibilityToRuleGroup(visibility ?? "remaining", showClosed);
      return filterTasksByQuery(tasks, effectiveFilter, {
        relationships,
        now: new Date(),
        currentActorId: auth.actorId ?? null,
      });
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
    activeDomain,
    filter,
    auth.actorId,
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

  const contextNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const ctx of contextEntities) {
      map.set(ctx.id, ctx.name);
    }
    return map;
  }, [contextEntities]);

  const taskTreeGroups = useMemo(() => {
    if (activeKind !== "task") {
      return [];
    }
    const tree = buildTaskTree(
      taskEntities,
      relationships,
      focusedTaskId,
      sortBy,
      sortDir,
    );
    return groupTaskTreeNodes(
      tree,
      groupBy,
      contextNameById,
      relationships,
      statusGroupOrder,
      suspendedGroupMode,
    );
  }, [
    activeKind,
    taskEntities,
    relationships,
    focusedTaskId,
    groupBy,
    contextNameById,
    sortBy,
    sortDir,
    statusGroupOrder,
    suspendedGroupMode,
  ]);

  const taskBreadcrumbs = useMemo<Task[]>(() => {
    if (activeKind !== "task" || !focusedTaskId) {
      return [];
    }
    return getTaskBreadcrumbs(focusedTaskId, allTaskEntities, relationships);
  }, [activeKind, focusedTaskId, allTaskEntities, relationships]);

  const selectedContextBreadcrumb = useMemo<MultiContextBreadcrumb>(() => {
    if (selectedContextId) {
      return buildMultiContextBreadcrumb(
        [selectedContextId],
        contextEntities,
        relationships,
      );
    }
    if (focusedTaskId) {
      const focusedTask = allTaskEntities.find((t) => t.id === focusedTaskId);
      let cids: string[] = [];
      if (focusedTask) {
        cids = getEntityContextIds(focusedTask, relationships);
        if (cids.length === 0 && taskBreadcrumbs.length > 0) {
          for (let i = taskBreadcrumbs.length - 1; i >= 0; i--) {
            const ancestor = taskBreadcrumbs[i];
            if (ancestor) {
              const ancestorCids = getEntityContextIds(ancestor, relationships);
              if (ancestorCids.length > 0) {
                cids = ancestorCids;
                break;
              }
            }
          }
        }
      }
      if (cids.length > 0) {
        return buildMultiContextBreadcrumb(
          cids,
          contextEntities,
          relationships,
        );
      }
    }
    return {
      singleChain: [],
      lca: null,
      hasHiddenIntermediate: false,
      peers: [],
    };
  }, [
    selectedContextId,
    focusedTaskId,
    allTaskEntities,
    relationships,
    taskBreadcrumbs,
    contextEntities,
  ]);

  const selectedContextBreadcrumbs = useMemo<Context[]>(() => {
    if (selectedContextBreadcrumb.singleChain.length > 0) {
      return selectedContextBreadcrumb.singleChain;
    }
    if (selectedContextBreadcrumb.peers.length > 0) {
      return selectedContextBreadcrumb.peers[0]?.fullChain ?? [];
    }
    return [];
  }, [selectedContextBreadcrumb]);

  const gridRows = useMemo(
    () =>
      visibleEntities.map((entity) => {
        const base = {
          id: entity.id,
          code: entity.code,
          name: entity.name,
          subtype: getEntitySubtype(entity),
          status: entity.status,
          createdBy: entity.createdBy,
          entityKind: entity.entityKind,
          archivedAt: entity.archivedAt ?? null,
          updatedAt: entity.updatedAt,
        };

        if (entity.entityKind === "task") {
          return {
            ...base,
            priority: entity.priority,
            contextName: entity.contextId
              ? (contextNameById.get(entity.contextId) ?? "")
              : "",
            dueAt: entity.dueAt ? entity.dueAt.slice(0, 10) : "",
            estimatedHours: entity.estimatedHours ?? null,
          };
        }

        if (entity.entityKind === "asset") {
          return {
            ...base,
            dccSoftware: entity.dccSoftware ?? "",
            versionLabel: entity.versionLabel ?? "",
            contextName: entity.contextId
              ? (contextNameById.get(entity.contextId) ?? "")
              : "",
          };
        }

        if (entity.entityKind === "context") {
          const frameRange =
            entity.frameStart != null && entity.frameEnd != null
              ? `${entity.frameStart}–${entity.frameEnd}`
              : entity.frameStart != null
                ? `${entity.frameStart}–`
                : entity.frameEnd != null
                  ? `–${entity.frameEnd}`
                  : "";
          return {
            ...base,
            frameRange,
            fps: entity.fps ?? null,
          };
        }

        return base;
      }),
    [visibleEntities, contextNameById],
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

  const { taskCountsByContextId, remainingCountsByContextId } = useMemo(() => {
    const counts = new Map<string, ContextTaskCount>();
    const rawCounts = new Map<
      string,
      {
        total: number;
        done: number;
        byType: Map<
          string,
          { total: number; done: number; statuses: Set<string> }
        >;
      }
    >();
    const remaining = new Map<string, number>();
    const parentByContext = new Map<string, string>();
    for (const ctx of contextEntities) {
      if (ctx.parentContextId) {
        parentByContext.set(ctx.id, ctx.parentContextId);
      }
    }
    for (const rel of relationships) {
      if (
        rel.relationshipType === "PART_OF" &&
        !parentByContext.has(rel.sourceId)
      ) {
        parentByContext.set(rel.sourceId, rel.targetId);
      }
    }
    const extraContextsByTask = new Map<string, string[]>();
    for (const rel of relationships) {
      if (rel.relationshipType === "IN_CONTEXT") {
        const list = extraContextsByTask.get(rel.sourceId) ?? [];
        list.push(rel.targetId);
        extraContextsByTask.set(rel.sourceId, list);
      }
    }
    const tasksList = taskEntitiesForCountsRaw.filter(
      (e): e is Task =>
        e.entityKind === "task" && !e.deletedAt && !e.archivedAt,
    );
    for (const task of tasksList) {
      const isDone = task.status === "completed";
      const isFinished = isTerminalTaskStatus(task.status);
      const directIds = new Set<string>();
      if (task.contextId) directIds.add(task.contextId);
      for (const cid of extraContextsByTask.get(task.id) ?? []) {
        directIds.add(cid);
      }
      const ancestorIds = new Set<string>();
      for (const cid of directIds) {
        let cursor: string | undefined = cid;
        const visited = new Set<string>();
        while (cursor && !visited.has(cursor)) {
          visited.add(cursor);
          ancestorIds.add(cursor);
          cursor = parentByContext.get(cursor);
        }
      }
      for (const cid of ancestorIds) {
        const cur = rawCounts.get(cid) ?? {
          total: 0,
          done: 0,
          byType: new Map(),
        };
        cur.total += 1;
        if (isDone) cur.done += 1;
        const tType =
          (task.hasTaskFunctionalClass ?? "").replace(
            "https://lynmio.com/ontology/",
            "",
          ) || "general";
        const typeEntry = cur.byType.get(tType) ?? {
          total: 0,
          done: 0,
          statuses: new Set<string>(),
        };
        typeEntry.total += 1;
        if (isDone) typeEntry.done += 1;
        if (!isFinished) {
          typeEntry.statuses.add(task.status);
        }
        cur.byType.set(tType, typeEntry);
        rawCounts.set(cid, cur);
        if (!isFinished) {
          remaining.set(cid, (remaining.get(cid) ?? 0) + 1);
        }
      }
    }

    const resolveSlotStatus = (
      total: number,
      done: number,
      statuses: Set<string>,
    ): ContextDisciplineSlotStatus => {
      if (total > 0 && done === total && statuses.size === 0) {
        return "completed";
      }
      if (statuses.has("in_progress")) return "in_progress";
      if (statuses.has("suspended_in_progress")) return "suspended_in_progress";
      if (statuses.has("suspended_reserved")) return "suspended_reserved";
      if (statuses.has("suspended_ready")) return "suspended_ready";
      if (statuses.has("reserved")) return "reserved";
      if (statuses.has("ready")) return "ready";
      return "created";
    };

    for (const [cid, entry] of rawCounts.entries()) {
      const disciplines: ContextDisciplineSlot[] = Array.from(
        entry.byType.entries(),
      )
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([taskType, info]) => ({
          taskType,
          total: info.total,
          done: info.done,
          status: resolveSlotStatus(info.total, info.done, info.statuses),
        }));
      counts.set(cid, {
        total: entry.total,
        done: entry.done,
        disciplines,
      });
    }

    return {
      taskCountsByContextId: counts,
      remainingCountsByContextId: remaining,
    };
  }, [contextEntities, relationships, taskEntitiesForCountsRaw]);

  const contextTreeNodes = useMemo<ContextTreeNode[]>(() => {
    if (activeKind !== "context") {
      return [];
    }
    const visibleContexts = visibleEntities.filter(
      (e): e is Context => e.entityKind === "context",
    );
    return buildContextTree(visibleContexts, relationships);
  }, [activeKind, visibleEntities, relationships]);

  const sidebarContextTree = useMemo<SidebarTreeNode[]>(() => {
    const normalizedDomain = LEGACY_DOMAIN_MAP[activeDomain] ?? activeDomain;
    const relevantContexts =
      normalizedDomain === "opm" || normalizedDomain === "ontology"
        ? contextEntities
        : contextEntities.filter(
            (c) => !c.lensKeys || c.lensKeys.includes(normalizedDomain),
          );
    if (relevantContexts.length === 0 && normalizedDomain === "ontology") {
      return [];
    }
    return buildSidebarContextTree(
      relevantContexts,
      relationships,
      showArchived,
      remainingCountsByContextId,
    );
  }, [
    activeDomain,
    contextEntities,
    relationships,
    showArchived,
    remainingCountsByContextId,
  ]);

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
    selectedContextBreadcrumb,
    selectedContextBreadcrumbs,
    contextTreeNodes,
    taskCountsByContextId,
    sidebarTaskTree,
    sidebarContextTree,
    participants,
    gridRows,
    kanbanColumns,
    kanbanCards,
  };
}
