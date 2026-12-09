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
    status: "ready",
    taskFunctionalClass: "animation",
    taskStructuralClass: "abstract_task",
    serviceConnectorType: null,
    taskType: "animation",
    priority: "medium",
    assigneeId: null,
    contextId: null,
    startAt: null,
    deferUntil: null,
    plannedAt: null,
    dueAt: null,
    completedAt: null,
    estimatedHours: 4,
    actualHours: null,
    frameRange: null,
    sortOrder: 1000,
    taskKind: "abstract_task",
    isSkipable: false,
    suspendUntil: null,
    outputData: null,
    faultName: null,
    faultData: null,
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
    const doneTask = makeTask("done", {
      status: "completed",
      completedAt: "2026-12-07T00:00:00Z",
    });
    const cancelledTask = makeTask("cancelled", { status: "exited" });
    const pausedTask = makeTask("suspended", {
      status: "suspended_in_progress",
    });
    const depBlockedTask = makeTask("dep-blocked", { status: "ready" });
    const depUnblockedTask = makeTask("dep-unblocked", { status: "ready" });
    const prereqTodo = makeTask("prereq-todo", { status: "in_progress" });
    const prereqDone = makeTask("prereq-done", { status: "completed" });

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
    expect(getTaskAvailability(pausedTask, allTasks, rels, now)).toBe(
      "suspended",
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

  it("treats obsolete upstream tasks as satisfied dependencies (unblocked)", () => {
    const depTask = makeTask("dep-obsolete", { status: "ready" });
    const prereqObsolete = makeTask("prereq-obs", { status: "obsolete" });
    const allTasks = [depTask, prereqObsolete];
    const rels = [makeRel(depTask.id, prereqObsolete.id, "DEPENDS_ON")];

    expect(getTaskAvailability(depTask, allTasks, rels, now)).toBe("available");
  });

  it("filters tasks by available, remaining, and all visibility modes", () => {
    const avail = makeTask("a", { status: "ready" });
    const deferred = makeTask("d", { deferUntil: "2026-12-20T00:00:00Z" });
    const paused = makeTask("p", { status: "suspended_in_progress" });
    const done = makeTask("x", { status: "completed" });
    const cancelled = makeTask("c", { status: "exited" });

    const tasks = [avail, deferred, paused, done, cancelled];

    expect(
      filterTasksByVisibility(tasks, [], "available", now).map((t) => t.id),
    ).toEqual(["a"]);
    expect(
      filterTasksByVisibility(tasks, [], "remaining", now).map((t) => t.id),
    ).toEqual(["a", "d", "p"]);
    expect(
      filterTasksByVisibility(tasks, [], "completed", now, false).map(
        (t) => t.id,
      ),
    ).toEqual(["x"]);
    expect(
      filterTasksByVisibility(tasks, [], "completed", now, true).map(
        (t) => t.id,
      ),
    ).toEqual(["x", "c"]);
    expect(
      filterTasksByVisibility(tasks, [], "all", now, false).map((t) => t.id),
    ).toEqual(["a", "d", "p", "x"]);
    expect(
      filterTasksByVisibility(tasks, [], "all", now, true).map((t) => t.id),
    ).toEqual(["a", "d", "p", "x", "c"]);
  });
});
