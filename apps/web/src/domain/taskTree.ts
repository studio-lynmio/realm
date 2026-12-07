import type { Relationship, Task } from "./types";

export interface TaskTreeNode {
  task: Task;
  depth: number;
  totalDescendants: number;
  doneDescendants: number;
  children?: TaskTreeNode[];
}

interface TaskGraph {
  taskById: Map<string, Task>;
  parentByChildId: Map<string, string>;
  childrenByParentId: Map<string, string[]>;
}

function buildTaskGraph(
  tasks: readonly Task[],
  relationships: readonly Relationship[],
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
    // Keep first valid parent edge to preserve tree invariants
    if (parentByChildId.has(rel.sourceId)) {
      continue;
    }
    parentByChildId.set(rel.sourceId, rel.targetId);
    const siblings = childrenByParentId.get(rel.targetId) ?? [];
    siblings.push(rel.sourceId);
    childrenByParentId.set(rel.targetId, siblings);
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
      (childNode.task.status === "done" ? 1 : 0) + childNode.doneDescendants;
  }

  const node: TaskTreeNode = {
    task,
    depth,
    totalDescendants,
    doneDescendants,
  };

  if (childNodes.length > 0) {
    node.children = childNodes;
  }

  return node;
}

export function buildTaskTree(
  tasks: readonly Task[],
  relationships: readonly Relationship[],
  focusedTaskId?: string | null,
): TaskTreeNode[] {
  const graph = buildTaskGraph(tasks, relationships);

  let rootIds: string[];
  let initialAncestors: Set<string>;

  if (focusedTaskId && graph.taskById.has(focusedTaskId)) {
    rootIds = graph.childrenByParentId.get(focusedTaskId) ?? [];
    initialAncestors = new Set([focusedTaskId]);
  } else {
    rootIds = tasks
      .filter((t) => !graph.parentByChildId.has(t.id))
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
