import { describe, expect, it } from "vitest";
import {
  filterTasksByVisibility,
  getTaskAvailability,
} from "../src/domain/taskAvailability";
import type { Relationship, Task } from "../src/domain/types";

function makeTask(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    entityKind: "task",
    code: `TSK-${id}`,
    name: `Task ${id}`,
    description: "",
    status: "todo",
    taskType: "animation",
    priority: "medium",
    assigneeId: null,
    contextId: null,
    startAt: null,
    deferUntil: null,
    plannedAt: null,
    dueAt: null,
    estimatedHours: 4,
    actualHours: null,
    frameRange: null,
    sortOrder: 1000,
    taskKind: "task",
    customAttrs: {},
    createdBy: "dev:director",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    deletedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

function makeRel(
  sourceId: string,
  targetId: string,
  relationshipType: Relationship["relationshipType"],
): Relationship {
  return {
    id: `${sourceId}-${relationshipType}-${targetId}`,
    sourceId,
    targetId,
    relationshipType,
    metadata: {},
    createdBy: "dev:director",
    createdAt: "2026-12-01T00:00:00Z",
  };
}

describe("taskAvailability OmniFocus engine", () => {
  const now = new Date("2026-12-08T04:00:00Z");

  it("classifies closed, blocked, paused, deferred (own & inherited), and available tasks", () => {
    const doneTask = makeTask("done", { status: "done" });
    const cancelledTask = makeTask("cancelled", { status: "cancelled" });
    const pausedTask = makeTask("paused", { status: "paused" });
    const selfBlockedTask = makeTask("self-blocked", { status: "blocked" });
    const depBlockedTask = makeTask("dep-blocked", { status: "todo" });
    const depUnblockedTask = makeTask("dep-unblocked", { status: "todo" });
    const prereqTodo = makeTask("prereq-todo", { status: "in_progress" });
    const prereqDone = makeTask("prereq-done", { status: "done" });

    const deferredParent = makeTask("def-parent", {
      deferUntil: "2026-12-12T00:00:00Z",
    });
    const childUnderDeferred = makeTask("def-child", { deferUntil: null });
    const availableTask = makeTask("avail", {
      deferUntil: "2026-12-07T00:00:00Z", // in the past -> available
    });

    const allTasks = [
      doneTask,
      cancelledTask,
      pausedTask,
      selfBlockedTask,
      depBlockedTask,
      depUnblockedTask,
      prereqTodo,
      prereqDone,
      deferredParent,
      childUnderDeferred,
      availableTask,
    ];

    const rels = [
      makeRel(depBlockedTask.id, prereqTodo.id, "DEPENDS_ON"),
      makeRel(depUnblockedTask.id, prereqDone.id, "DEPENDS_ON"),
      makeRel(childUnderDeferred.id, deferredParent.id, "PART_OF"),
    ];

    expect(getTaskAvailability(doneTask, allTasks, rels, now)).toBe("closed");
    expect(getTaskAvailability(cancelledTask, allTasks, rels, now)).toBe(
      "closed",
    );
    expect(getTaskAvailability(pausedTask, allTasks, rels, now)).toBe("paused");
    expect(getTaskAvailability(selfBlockedTask, allTasks, rels, now)).toBe(
      "blocked",
    );
    expect(getTaskAvailability(depBlockedTask, allTasks, rels, now)).toBe(
      "blocked",
    );
    expect(getTaskAvailability(depUnblockedTask, allTasks, rels, now)).toBe(
      "available",
    );
    expect(getTaskAvailability(deferredParent, allTasks, rels, now)).toBe(
      "deferred",
    );
    expect(getTaskAvailability(childUnderDeferred, allTasks, rels, now)).toBe(
      "deferred",
    );
    expect(getTaskAvailability(availableTask, allTasks, rels, now)).toBe(
      "available",
    );
  });

  it("filters tasks by available, remaining, and all visibility modes", () => {
    const avail = makeTask("a", { status: "todo" });
    const deferred = makeTask("d", { deferUntil: "2026-12-20T00:00:00Z" });
    const paused = makeTask("p", { status: "paused" });
    const done = makeTask("x", { status: "done" });

    const tasks = [avail, deferred, paused, done];

    expect(
      filterTasksByVisibility(tasks, [], "available", now).map((t) => t.id),
    ).toEqual(["a"]);
    expect(
      filterTasksByVisibility(tasks, [], "remaining", now).map((t) => t.id),
    ).toEqual(["a", "d", "p"]);
    expect(
      filterTasksByVisibility(tasks, [], "all", now).map((t) => t.id),
    ).toEqual(["a", "d", "p", "x"]);
  });
});
