import type { Relationship, Task } from "./types";

export type TaskAvailability =
  | "available"
  | "deferred"
  | "blocked"
  | "paused"
  | "closed";

export type TaskVisibilityFilter = "available" | "remaining" | "all";

export function getTaskAvailability(
  task: Task,
  allTasks: readonly Task[],
  relationships: readonly Relationship[],
  now: Date = new Date(),
): TaskAvailability {
  if (task.status === "done" || task.status === "cancelled") {
    return "closed";
  }

  const taskById = new Map<string, Task>();
  for (const t of allTasks) {
    taskById.set(t.id, t);
  }

  if (task.status === "blocked") {
    return "blocked";
  }
  for (const rel of relationships) {
    if (rel.sourceId === task.id && rel.relationshipType === "DEPENDS_ON") {
      const target = taskById.get(rel.targetId);
      if (target && target.status !== "done") {
        return "blocked";
      }
    }
  }

  if (task.status === "paused") {
    return "paused";
  }

  const nowMs = now.getTime();
  if (task.deferUntil) {
    const deferMs = new Date(task.deferUntil).getTime();
    if (Number.isFinite(deferMs) && deferMs > nowMs) {
      return "deferred";
    }
  }

  // Inherit deferUntil from any PART_OF ancestor (with cycle protection)
  const parentByChild = new Map<string, string>();
  for (const rel of relationships) {
    if (
      rel.relationshipType === "PART_OF" &&
      !parentByChild.has(rel.sourceId)
    ) {
      parentByChild.set(rel.sourceId, rel.targetId);
    }
  }

  const visited = new Set<string>([task.id]);
  let cursor = parentByChild.get(task.id);
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const ancestor = taskById.get(cursor);
    if (ancestor?.deferUntil) {
      const ancDeferMs = new Date(ancestor.deferUntil).getTime();
      if (Number.isFinite(ancDeferMs) && ancDeferMs > nowMs) {
        return "deferred";
      }
    }
    cursor = parentByChild.get(cursor);
  }

  return "available";
}

export interface TaskDependencySummary {
  waitingOn: string[];
  blocking: string[];
}

export function getTaskDependencySummary(
  task: Task,
  allTasks: readonly Task[],
  relationships: readonly Relationship[],
): TaskDependencySummary {
  const taskById = new Map<string, Task>();
  for (const t of allTasks) {
    taskById.set(t.id, t);
  }

  const waitingOn: string[] = [];
  const blocking: string[] = [];

  for (const rel of relationships) {
    if (rel.relationshipType !== "DEPENDS_ON") {
      continue;
    }
    if (rel.sourceId === task.id) {
      const upstream = taskById.get(rel.targetId);
      if (upstream && upstream.status !== "done") {
        waitingOn.push(upstream.name);
      }
    }
    if (task.status !== "done" && rel.targetId === task.id) {
      const downstream = taskById.get(rel.sourceId);
      if (
        downstream &&
        downstream.status !== "done" &&
        downstream.status !== "cancelled"
      ) {
        blocking.push(downstream.name);
      }
    }
  }

  return { waitingOn, blocking };
}

export function filterTasksByVisibility(
  tasks: readonly Task[],
  relationships: readonly Relationship[],
  filter: TaskVisibilityFilter,
  now: Date = new Date(),
): Task[] {
  if (filter === "all") {
    return [...tasks];
  }
  return tasks.filter((task) => {
    const availability = getTaskAvailability(task, tasks, relationships, now);
    if (filter === "available") {
      return availability === "available";
    }
    return availability !== "closed";
  });
}
