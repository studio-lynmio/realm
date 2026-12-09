import {
  getTaskLifecyclePhase,
  TASK_LIFECYCLE_PHASE_LABELS,
  TASK_LIFECYCLE_PHASE_ORDER_ASC,
  TASK_LIFECYCLE_PHASE_ORDER_DESC,
  type TaskLifecyclePhase,
} from "./stateMachine";
import {
  type Context,
  type Relationship,
  type SortDirection,
  TASK_PRIORITIES,
  type Task,
  type TaskPriority,
  type TaskSortBy,
} from "./types";

export type TaskGroupBy =
  | "status"
  | "lifecyclePhase"
  | "stage"
  | "priority"
  | "context"
  | "none";

export interface TaskTreeNode {
  task: Task;
  depth: number;
  totalDescendants: number;
  doneDescendants: number;
  subRows?: TaskTreeNode[];
}

export interface TaskTreeGroup {
  key: string;
  label: string;
  nodes: TaskTreeNode[];
}

interface TaskGraph {
  taskById: Map<string, Task>;
  parentByChildId: Map<string, string>;
  childrenByParentId: Map<string, string[]>;
}

const PRIORITY_ORDER: readonly TaskPriority[] = TASK_PRIORITIES;

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 5,
  high: 4,
  medium: 3,
  low: 2,
  none: 1,
};

function compareTasks(a: Task, b: Task): number {
  const orderDiff = a.sortOrder - b.sortOrder;
  if (orderDiff !== 0) {
    return orderDiff;
  }
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }
  return a.code.localeCompare(b.code);
}

export function createTaskComparator(
  sortBy: TaskSortBy = "manual",
  sortDir: SortDirection = "desc",
): (a: Task, b: Task) => number {
  return (a: Task, b: Task): number => {
    if (sortBy === "priority") {
      const weightA = PRIORITY_WEIGHT[a.priority] ?? 0;
      const weightB = PRIORITY_WEIGHT[b.priority] ?? 0;
      const diff = sortDir === "asc" ? weightA - weightB : weightB - weightA;
      if (diff !== 0) {
        return diff;
      }
      return compareTasks(a, b);
    }

    if (sortBy === "completed_at") {
      const timeA = Date.parse(a.completedAt ?? a.updatedAt ?? a.createdAt);
      const timeB = Date.parse(b.completedAt ?? b.updatedAt ?? b.createdAt);
      const validA = !Number.isNaN(timeA);
      const validB = !Number.isNaN(timeB);
      if (validA && validB && timeA !== timeB) {
        return sortDir === "asc" ? timeA - timeB : timeB - timeA;
      }
      if (validA && !validB) return -1;
      if (!validA && validB) return 1;
      return compareTasks(a, b);
    }

    // "manual"
    return compareTasks(a, b);
  };
}

function buildTaskGraph(
  tasks: readonly Task[],
  relationships: readonly Relationship[],
  comparator: (a: Task, b: Task) => number = compareTasks,
): TaskGraph {
  const taskById = new Map<string, Task>();
  for (const task of tasks) {
    taskById.set(task.id, task);
  }

  const parentByChildId = new Map<string, string>();
  const childrenByParentId = new Map<string, string[]>();

  for (const rel of relationships) {
    if (rel.relationshipType !== "PART_OF") {
      continue;
    }
    if (!taskById.has(rel.sourceId) || !taskById.has(rel.targetId)) {
      continue;
    }
    if (rel.sourceId === rel.targetId) {
      continue;
    }
    if (parentByChildId.has(rel.sourceId)) {
      continue;
    }
    parentByChildId.set(rel.sourceId, rel.targetId);
    const siblings = childrenByParentId.get(rel.targetId) ?? [];
    siblings.push(rel.sourceId);
    childrenByParentId.set(rel.targetId, siblings);
  }

  for (const [parentId, childIds] of childrenByParentId.entries()) {
    childIds.sort((idA, idB) => {
      const taskA = taskById.get(idA);
      const taskB = taskById.get(idB);
      if (!taskA || !taskB) {
        return 0;
      }
      return comparator(taskA, taskB);
    });
    childrenByParentId.set(parentId, childIds);
  }

  return { taskById, parentByChildId, childrenByParentId };
}

function buildNodeRecursive(
  taskId: string,
  depth: number,
  graph: TaskGraph,
  ancestors: Set<string>,
): TaskTreeNode | null {
  const task = graph.taskById.get(taskId);
  if (!task || ancestors.has(taskId)) {
    return null;
  }

  const nextAncestors = new Set(ancestors);
  nextAncestors.add(taskId);

  const childIds = graph.childrenByParentId.get(taskId) ?? [];
  const childNodes: TaskTreeNode[] = [];
  let totalDescendants = 0;
  let doneDescendants = 0;

  for (const childId of childIds) {
    const childNode = buildNodeRecursive(
      childId,
      depth + 1,
      graph,
      nextAncestors,
    );
    if (!childNode) {
      continue;
    }
    childNodes.push(childNode);
    totalDescendants += 1 + childNode.totalDescendants;
    doneDescendants +=
      (childNode.task.status === "completed" ? 1 : 0) +
      childNode.doneDescendants;
  }

  const node: TaskTreeNode = {
    task,
    depth,
    totalDescendants,
    doneDescendants,
  };

  if (childNodes.length > 0) {
    node.subRows = childNodes;
  }

  return node;
}

export function buildTaskTree(
  tasks: readonly Task[],
  relationships: readonly Relationship[],
  focusedTaskId?: string | null,
  sortBy: TaskSortBy = "manual",
  sortDir: SortDirection = "desc",
): TaskTreeNode[] {
  const comparator = createTaskComparator(sortBy, sortDir);
  const graph = buildTaskGraph(tasks, relationships, comparator);

  let rootIds: string[];
  let initialAncestors: Set<string>;

  if (focusedTaskId && graph.taskById.has(focusedTaskId)) {
    rootIds = graph.childrenByParentId.get(focusedTaskId) ?? [];
    initialAncestors = new Set([focusedTaskId]);
  } else {
    rootIds = tasks
      .filter((t) => !graph.parentByChildId.has(t.id))
      .sort(comparator)
      .map((t) => t.id);
    initialAncestors = new Set();
  }

  const nodes: TaskTreeNode[] = [];
  for (const rootId of rootIds) {
    const node = buildNodeRecursive(rootId, 0, graph, initialAncestors);
    if (node) {
      nodes.push(node);
    }
  }
  return nodes;
}

export function getTaskBreadcrumbs(
  focusedTaskId: string | null | undefined,
  tasks: readonly Task[],
  relationships: readonly Relationship[],
): Task[] {
  if (!focusedTaskId) {
    return [];
  }
  const graph = buildTaskGraph(tasks, relationships);
  if (!graph.taskById.has(focusedTaskId)) {
    return [];
  }

  const chain: Task[] = [];
  const visited = new Set<string>();
  let currentId: string | undefined = focusedTaskId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const task = graph.taskById.get(currentId);
    if (!task) {
      break;
    }
    chain.push(task);
    currentId = graph.parentByChildId.get(currentId);
  }

  chain.reverse();
  return chain;
}

export function getSubtreeForTask(
  taskId: string,
  tasks: readonly Task[],
  relationships: readonly Relationship[],
): TaskTreeNode | null {
  const graph = buildTaskGraph(tasks, relationships);
  return buildNodeRecursive(taskId, 0, graph, new Set());
}

export const TASK_STATUS_ORDER_ASC = [
  "created",
  "ready",
  "suspended_ready",
  "reserved",
  "suspended_reserved",
  "in_progress",
  "suspended_in_progress",
  "completed",
  "failed",
  "error",
  "obsolete",
  "exited",
] as const;

export const TASK_STATUS_ORDER_DESC = [
  "completed",
  "failed",
  "error",
  "in_progress",
  "suspended_in_progress",
  "reserved",
  "suspended_reserved",
  "ready",
  "suspended_ready",
  "created",
  "obsolete",
  "exited",
] as const;

export const TASK_STATUS_COMBINED_ORDER_ASC = [
  "created",
  "ready",
  "reserved",
  "in_progress",
  "suspended",
  "completed",
  "failed",
  "error",
  "obsolete",
  "exited",
] as const;

export const TASK_STATUS_COMBINED_ORDER_DESC = [
  "completed",
  "failed",
  "error",
  "in_progress",
  "reserved",
  "ready",
  "suspended",
  "created",
  "obsolete",
  "exited",
] as const;

export type SuspendedGroupMode = "combined" | "with_source";

export function groupTaskTreeNodes(
  nodes: readonly TaskTreeNode[],
  groupBy: TaskGroupBy,
  contextNameById?: ReadonlyMap<string, string>,
  relationships?: readonly Relationship[],
  statusGroupOrder: SortDirection = "desc",
  suspendedGroupMode: SuspendedGroupMode = "combined",
): TaskTreeGroup[] {
  if (groupBy === "none") {
    return [{ key: "all", label: "All Tasks", nodes: [...nodes] }];
  }

  if (groupBy === "context") {
    const buckets = new Map<string, TaskTreeNode[]>();
    for (const node of nodes) {
      const cids = getEntityContextIds(node.task, relationships ?? []);
      if (cids.length === 0) {
        const list = buckets.get("__no_context__") ?? [];
        list.push(node);
        buckets.set("__no_context__", list);
      } else {
        for (const cid of cids) {
          const list = buckets.get(cid) ?? [];
          list.push(node);
          buckets.set(cid, list);
        }
      }
    }
    return Array.from(buckets.entries())
      .map(([key, groupNodes]) => ({
        key,
        label:
          key === "__no_context__"
            ? "No Context"
            : (contextNameById?.get(key) ?? "Context"),
        nodes: groupNodes,
      }))
      .sort((a, b) => {
        if (a.key === "__no_context__") return 1;
        if (b.key === "__no_context__") return -1;
        return a.label.localeCompare(b.label);
      });
  }

  if (groupBy === "status") {
    const buckets = new Map<string, TaskTreeNode[]>();
    for (const node of nodes) {
      let key: string = node.task.status;
      if (suspendedGroupMode === "with_source") {
        if (key === "suspended_ready") key = "ready";
        else if (key === "suspended_reserved") key = "reserved";
        else if (key === "suspended_in_progress") key = "in_progress";
      } else {
        if (
          key === "suspended_ready" ||
          key === "suspended_reserved" ||
          key === "suspended_in_progress"
        ) {
          key = "suspended";
        }
      }
      const list = buckets.get(key) ?? [];
      list.push(node);
      buckets.set(key, list);
    }
    const order =
      statusGroupOrder === "desc"
        ? TASK_STATUS_COMBINED_ORDER_DESC
        : TASK_STATUS_COMBINED_ORDER_ASC;
    return order
      .map((status) => ({
        key: status,
        label: status === "suspended" ? "Suspended" : status,
        nodes: buckets.get(status) ?? [],
      }))
      .filter((group) => group.nodes.length > 0);
  }

  if (groupBy === "lifecyclePhase" || groupBy === "stage") {
    const buckets = new Map<TaskLifecyclePhase, TaskTreeNode[]>();
    for (const node of nodes) {
      const stage = getTaskLifecyclePhase(node.task.status);
      const list = buckets.get(stage) ?? [];
      list.push(node);
      buckets.set(stage, list);
    }
    const order =
      statusGroupOrder === "asc"
        ? TASK_LIFECYCLE_PHASE_ORDER_ASC
        : TASK_LIFECYCLE_PHASE_ORDER_DESC;
    return order
      .map((stage) => ({
        key: stage,
        label: TASK_LIFECYCLE_PHASE_LABELS[stage],
        nodes: buckets.get(stage) ?? [],
      }))
      .filter((group) => group.nodes.length > 0);
  }

  const buckets = new Map<string, TaskTreeNode[]>();
  for (const node of nodes) {
    const list = buckets.get(node.task.priority) ?? [];
    list.push(node);
    buckets.set(node.task.priority, list);
  }
  return PRIORITY_ORDER.map((priority) => ({
    key: priority,
    label: priority === "none" ? "No Priority" : priority.toUpperCase(),
    nodes: buckets.get(priority) ?? [],
  })).filter((group) => group.nodes.length > 0);
}

export function isDescendantTask(
  ancestorId: string,
  candidateId: string,
  relationships: readonly Relationship[],
): boolean {
  if (ancestorId === candidateId) {
    return true;
  }
  const parentByChild = new Map<string, string>();
  for (const rel of relationships) {
    if (
      rel.relationshipType === "PART_OF" &&
      !parentByChild.has(rel.sourceId)
    ) {
      parentByChild.set(rel.sourceId, rel.targetId);
    }
  }

  let cursor: string | undefined = candidateId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const parent = parentByChild.get(cursor);
    if (!parent) {
      return false;
    }
    if (parent === ancestorId) {
      return true;
    }
    cursor = parent;
  }
  return false;
}

const FINAL_PHASE_STATUSES = new Set([
  "completed",
  "failed",
  "error",
  "exited",
  "obsolete",
]);

export function countNonFinalDescendants(
  taskId: string,
  tasks: readonly Task[],
  relationships: readonly Relationship[],
): number {
  const taskById = new Map<string, Task>();
  for (const t of tasks) {
    if (!t.deletedAt) {
      taskById.set(t.id, t);
    }
  }

  const childrenByParent = new Map<string, string[]>();
  for (const rel of relationships) {
    if (rel.relationshipType === "PART_OF") {
      const list = childrenByParent.get(rel.targetId) ?? [];
      list.push(rel.sourceId);
      childrenByParent.set(rel.targetId, list);
    }
  }

  let count = 0;
  const queue = [...(childrenByParent.get(taskId) ?? [])];
  const visited = new Set<string>([taskId]);

  while (queue.length > 0) {
    const childId = queue.shift()!;
    if (visited.has(childId)) {
      continue;
    }
    visited.add(childId);

    const childTask = taskById.get(childId);
    if (childTask) {
      if (!FINAL_PHASE_STATUSES.has(childTask.status)) {
        count++;
      }
    }

    const nextChildren = childrenByParent.get(childId);
    if (nextChildren) {
      for (const nextId of nextChildren) {
        if (!visited.has(nextId)) {
          queue.push(nextId);
        }
      }
    }
  }

  return count;
}

export function computeFractionalSortOrder(
  prevOrder: number | null,
  nextOrder: number | null,
): number {
  if (prevOrder !== null && nextOrder !== null) {
    return (prevOrder + nextOrder) / 2;
  }
  if (prevOrder !== null) {
    return prevOrder + 1000;
  }
  if (nextOrder !== null) {
    return nextOrder - 1000;
  }
  return 1000;
}

export function getContextBreadcrumbs(
  contextId: string | null | undefined,
  contexts: readonly Context[],
  relationships: readonly Relationship[],
): Context[] {
  if (!contextId) {
    return [];
  }
  const byId = new Map<string, Context>();
  for (const ctx of contexts) {
    if (!ctx.deletedAt) {
      byId.set(ctx.id, ctx);
    }
  }
  const relParentByChild = new Map<string, string>();
  for (const rel of relationships) {
    if (
      rel.relationshipType === "PART_OF" &&
      !relParentByChild.has(rel.sourceId)
    ) {
      relParentByChild.set(rel.sourceId, rel.targetId);
    }
  }

  const chain: Context[] = [];
  const visited = new Set<string>();
  let cursor: string | null | undefined = contextId;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const current = byId.get(cursor);
    if (!current) {
      break;
    }
    chain.push(current);
    cursor = current.parentContextId ?? relParentByChild.get(current.id);
  }
  chain.reverse();
  return chain;
}

export function getEntityContextIds(
  entity: { id: string; contextId?: string | null },
  relationships: readonly Relationship[],
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  if (entity.contextId) {
    result.push(entity.contextId);
    seen.add(entity.contextId);
  }

  for (const rel of relationships) {
    if (
      rel.relationshipType === "IN_CONTEXT" &&
      rel.sourceId === entity.id &&
      rel.targetId &&
      !seen.has(rel.targetId)
    ) {
      result.push(rel.targetId);
      seen.add(rel.targetId);
    }
  }

  return result;
}

export interface MultiContextPeer {
  context: Context;
  fullChain: Context[];
}

export interface MultiContextBreadcrumb {
  singleChain: Context[];
  lca: Context | null;
  hasHiddenIntermediate: boolean;
  peers: MultiContextPeer[];
}

export function buildMultiContextBreadcrumb(
  contextIds: readonly string[],
  contexts: readonly Context[],
  relationships: readonly Relationship[],
): MultiContextBreadcrumb {
  const uniqueCids = Array.from(
    new Set(contextIds.filter((id): id is string => Boolean(id))),
  );
  const byId = new Map<string, Context>();
  for (const ctx of contexts) {
    if (!ctx.deletedAt) {
      byId.set(ctx.id, ctx);
    }
  }

  const peers: MultiContextPeer[] = [];
  for (const cid of uniqueCids) {
    const fullChain = getContextBreadcrumbs(cid, contexts, relationships);
    const context = byId.get(cid) ?? fullChain[fullChain.length - 1];
    if (fullChain.length > 0 && context) {
      peers.push({ context, fullChain });
    }
  }

  if (peers.length === 0) {
    return {
      singleChain: [],
      lca: null,
      hasHiddenIntermediate: false,
      peers: [],
    };
  }

  if (peers.length === 1 && peers[0]) {
    return {
      singleChain: peers[0].fullChain,
      lca: null,
      hasHiddenIntermediate: false,
      peers,
    };
  }

  const firstPeer = peers[0];
  if (!firstPeer) {
    return {
      singleChain: [],
      lca: null,
      hasHiddenIntermediate: false,
      peers: [],
    };
  }

  const minLen = Math.min(...peers.map((p) => p.fullChain.length));
  let lcaIndex = -1;
  for (let i = 0; i < minLen; i++) {
    const candidateId = firstPeer.fullChain[i]?.id;
    if (candidateId && peers.every((p) => p.fullChain[i]?.id === candidateId)) {
      lcaIndex = i;
    } else {
      break;
    }
  }

  const lca = (lcaIndex >= 0 ? firstPeer.fullChain[lcaIndex] : null) ?? null;
  const hasHiddenIntermediate =
    lcaIndex >= 0 && peers.some((p) => p.fullChain.length - 1 > lcaIndex + 1);

  return {
    singleChain: [],
    lca,
    hasHiddenIntermediate,
    peers,
  };
}

export interface ContextTreeNode {
  context: Context;
  depth: number;
  totalDescendants: number;
  subRows?: ContextTreeNode[];
}

export function buildContextTree(
  contexts: readonly Context[],
  relationships: readonly Relationship[],
): ContextTreeNode[] {
  const byId = new Map<string, Context>();
  for (const ctx of contexts) {
    if (!ctx.deletedAt) {
      byId.set(ctx.id, ctx);
    }
  }

  const parentByChild = new Map<string, string>();
  const childrenByParent = new Map<string, Context[]>();
  const linkParent = (childId: string, parentId: string) => {
    if (!byId.has(childId) || !byId.has(parentId) || childId === parentId) {
      return;
    }
    if (parentByChild.has(childId)) {
      return;
    }
    const childCtx = byId.get(childId);
    if (!childCtx) {
      return;
    }
    parentByChild.set(childId, parentId);
    const list = childrenByParent.get(parentId) ?? [];
    list.push(childCtx);
    childrenByParent.set(parentId, list);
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

  const buildNode = (
    ctx: Context,
    depth: number,
    visited: Set<string>,
  ): ContextTreeNode => {
    const nextVisited = new Set(visited);
    nextVisited.add(ctx.id);
    const childContexts = (childrenByParent.get(ctx.id) ?? [])
      .filter((child) => !nextVisited.has(child.id))
      .sort(compareContexts);
    const subRows = childContexts.map((child) =>
      buildNode(child, depth + 1, nextVisited),
    );
    const totalDescendants = subRows.reduce(
      (sum, row) => sum + 1 + row.totalDescendants,
      0,
    );
    return {
      context: ctx,
      depth,
      totalDescendants,
      ...(subRows.length > 0 ? { subRows } : {}),
    };
  };

  return roots.map((root) => buildNode(root, 0, new Set()));
}
