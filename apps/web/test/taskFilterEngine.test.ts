import { describe, expect, it } from "vitest";
import {
  TASK_LIFECYCLE_PHASE_ORDER_ASC,
  TASK_LIFECYCLE_PHASE_ORDER_DESC,
  TASK_STATUSES_BY_PHASE,
} from "../src/domain/stateMachine";
import {
  areRuleGroupsEqual,
  evaluateTaskFilterGroup,
  evaluateTaskFilterRule,
  filterTasksByQuery,
  isTaskAvailable,
  legacyVisibilityToRuleGroup,
  type RuleGroupType,
  type TaskFilterEvalContext,
} from "../src/domain/taskFilterEngine";
import { buildTaskTree, groupTaskTreeNodes } from "../src/domain/taskTree";
import type { Relationship, Task } from "../src/domain/types";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    entityKind: "task",
    code: "TSK-01",
    name: "Task 01",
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
    estimatedHours: null,
    actualHours: null,
    frameRange: null,
    sortOrder: 1000,
    taskKind: "abstract_task",
    customAttrs: {},
    isSkipable: false,
    suspendUntil: null,
    outputData: null,
    faultName: null,
    faultData: null,
    createdBy: "usr-admin",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    deletedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

const NOW = new Date("2026-12-09T12:00:00Z");

function createEvalContext(
  tasks: readonly Task[] = [],
  relationships: readonly Relationship[] = [],
  currentActorId: string | null = "usr-me",
): TaskFilterEvalContext {
  return {
    allTasks: tasks,
    relationships,
    now: NOW,
    currentActorId,
  };
}

describe("taskFilterEngine", () => {
  describe("WS-HumanTask State Groups (TaskLifecyclePhase)", () => {
    it("groups all 12 statuses strictly under the 4 lifecycle phases", () => {
      expect(TASK_STATUSES_BY_PHASE.initial).toEqual(["created"]);
      expect(TASK_STATUSES_BY_PHASE.active).toEqual([
        "ready",
        "reserved",
        "in_progress",
      ]);
      expect(TASK_STATUSES_BY_PHASE.suspended).toEqual([
        "suspended_ready",
        "suspended_reserved",
        "suspended_in_progress",
      ]);
      expect(TASK_STATUSES_BY_PHASE.final).toEqual([
        "completed",
        "failed",
        "error",
        "exited",
        "obsolete",
      ]);
    });

    it("filters tasks by lifecyclePhase and legacy stateGroup = initial, active, suspended, and final", () => {
      const tInitial = makeTask({ id: "t1", status: "created" });
      const tActive = makeTask({ id: "t2", status: "in_progress" });
      const tSuspended = makeTask({ id: "t3", status: "suspended_ready" });
      const tFinal = makeTask({ id: "t4", status: "completed" });
      const tasks = [tInitial, tActive, tSuspended, tFinal];
      const ctx = createEvalContext(tasks);

      const filterByPhase = (phase: string, field = "lifecyclePhase") =>
        filterTasksByQuery(
          tasks,
          {
            combinator: "and",
            rules: [{ field, operator: "=", value: phase }],
          },
          ctx,
        ).map((t) => t.id);

      expect(filterByPhase("initial")).toEqual(["t1"]);
      expect(filterByPhase("active")).toEqual(["t2"]);
      expect(filterByPhase("suspended")).toEqual(["t3"]);
      expect(filterByPhase("final")).toEqual(["t4"]);

      // Backwards-compatibility with legacy "stateGroup"
      expect(filterByPhase("initial", "stateGroup")).toEqual(["t1"]);
      expect(filterByPhase("active", "stateGroup")).toEqual(["t2"]);
      expect(filterByPhase("suspended", "stateGroup")).toEqual(["t3"]);
      expect(filterByPhase("final", "stateGroup")).toEqual(["t4"]);
    });

    it("supports stateGroup 'in' and 'notIn' operators", () => {
      const t1 = makeTask({ id: "t1", status: "ready" });
      const t2 = makeTask({ id: "t2", status: "suspended_in_progress" });
      const t3 = makeTask({ id: "t3", status: "completed" });
      const tasks = [t1, t2, t3];
      const ctx = createEvalContext(tasks);

      const inActiveSuspended = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [
            {
              field: "stateGroup",
              operator: "in",
              value: ["active", "suspended"],
            },
          ],
        },
        ctx,
      );
      expect(inActiveSuspended.map((t) => t.id)).toEqual(["t1", "t2"]);

      const notFinal = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "stateGroup", operator: "notIn", value: ["final"] }],
        },
        ctx,
      );
      expect(notFinal.map((t) => t.id)).toEqual(["t1", "t2"]);
    });
  });

  describe("availability (available vs remaining)", () => {
    it("matches active, unblocked, non-deferred tasks as 'available'", () => {
      const task = makeTask({ id: "t1", status: "ready" });
      const ctx = createEvalContext([task]);

      expect(
        isTaskAvailable(task, ctx.allTasks, ctx.relationships, ctx.now),
      ).toBe(true);

      const results = filterTasksByQuery(
        [task],
        {
          combinator: "and",
          rules: [{ field: "availability", operator: "=", value: "available" }],
        },
        ctx,
      );
      expect(results).toHaveLength(1);
    });

    it("excludes all 5 final statuses from 'available'", () => {
      const finalStatuses = TASK_STATUSES_BY_PHASE.final;
      for (const status of finalStatuses) {
        const task = makeTask({ id: `task-${status}`, status });
        const ctx = createEvalContext([task]);
        expect(
          isTaskAvailable(task, ctx.allTasks, ctx.relationships, ctx.now),
        ).toBe(false);
      }
    });

    it("excludes all 3 suspended statuses from 'available'", () => {
      const suspendedStatuses = TASK_STATUSES_BY_PHASE.suspended;
      for (const status of suspendedStatuses) {
        const task = makeTask({ id: `task-${status}`, status });
        const ctx = createEvalContext([task]);
        expect(
          isTaskAvailable(task, ctx.allTasks, ctx.relationships, ctx.now),
        ).toBe(false);

        const results = filterTasksByQuery(
          [task],
          {
            combinator: "and",
            rules: [
              { field: "availability", operator: "=", value: "available" },
            ],
          },
          ctx,
        );
        expect(results).toHaveLength(0);
      }
    });

    it("excludes task from 'available' when suspendUntil is in the future (> now)", () => {
      const futureSuspend = makeTask({
        id: "t1",
        status: "ready",
        suspendUntil: "2026-12-09T18:00:00Z", // future relative to NOW (12:00)
      });
      const ctx = createEvalContext([futureSuspend]);
      expect(
        isTaskAvailable(
          futureSuspend,
          ctx.allTasks,
          ctx.relationships,
          ctx.now,
        ),
      ).toBe(false);

      const pastSuspend = makeTask({
        id: "t2",
        status: "ready",
        suspendUntil: "2026-12-09T08:00:00Z", // past relative to NOW
      });
      const ctxPast = createEvalContext([pastSuspend]);
      expect(
        isTaskAvailable(
          pastSuspend,
          ctxPast.allTasks,
          ctxPast.relationships,
          ctxPast.now,
        ),
      ).toBe(true);
    });

    it("excludes task from 'available' when deferUntil is in the future (> now) directly or via PART_OF ancestor", () => {
      const futureDeferred = makeTask({
        id: "t1",
        status: "ready",
        deferUntil: "2026-12-10T00:00:00Z",
      });
      expect(isTaskAvailable(futureDeferred, [futureDeferred], [], NOW)).toBe(
        false,
      );

      // Ancestor inheritance
      const parentTask = makeTask({
        id: "p1",
        status: "in_progress",
        deferUntil: "2026-12-10T00:00:00Z",
      });
      const childTask = makeTask({
        id: "c1",
        status: "ready",
        deferUntil: null,
      });
      const partOfRel: Relationship = {
        id: "r1",
        sourceId: "c1",
        targetId: "p1",
        relationshipType: "PART_OF",
        metadata: {},
        createdBy: "usr",
        createdAt: "2026-12-01T00:00:00Z",
      };

      expect(
        isTaskAvailable(childTask, [parentTask, childTask], [partOfRel], NOW),
      ).toBe(false);
    });

    it("excludes task from 'available' when blocked by upstream DEPENDS_ON, unless completed or obsolete", () => {
      const upstream = makeTask({ id: "u1", status: "in_progress" });
      const downstream = makeTask({ id: "d1", status: "ready" });
      const depRel: Relationship = {
        id: "r-dep",
        sourceId: "d1",
        targetId: "u1",
        relationshipType: "DEPENDS_ON",
        metadata: {},
        createdBy: "usr",
        createdAt: "2026-12-01T00:00:00Z",
      };

      // Blocked when upstream is in_progress
      expect(
        isTaskAvailable(downstream, [upstream, downstream], [depRel], NOW),
      ).toBe(false);

      // Unblocked when upstream is completed
      const upstreamCompleted = { ...upstream, status: "completed" as const };
      expect(
        isTaskAvailable(
          downstream,
          [upstreamCompleted, downstream],
          [depRel],
          NOW,
        ),
      ).toBe(true);

      // Unblocked when upstream is obsolete
      const upstreamObsolete = { ...upstream, status: "obsolete" as const };
      expect(
        isTaskAvailable(
          downstream,
          [upstreamObsolete, downstream],
          [depRel],
          NOW,
        ),
      ).toBe(true);
    });

    it("matches all non-terminal tasks under availability = 'remaining' (including suspended, deferred, blocked)", () => {
      const activeTask = makeTask({ id: "t1", status: "ready" });
      const suspendedTask = makeTask({
        id: "t2",
        status: "suspended_ready",
      });
      const deferredTask = makeTask({
        id: "t3",
        status: "ready",
        deferUntil: "2026-12-15T00:00:00Z",
      });
      const completedTask = makeTask({ id: "t4", status: "completed" });
      const failedTask = makeTask({ id: "t5", status: "failed" });
      const tasks = [
        activeTask,
        suspendedTask,
        deferredTask,
        completedTask,
        failedTask,
      ];
      const ctx = createEvalContext(tasks);

      const remainingTasks = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "availability", operator: "=", value: "remaining" }],
        },
        ctx,
      );

      expect(remainingTasks.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
    });
  });

  describe("deferUntil vs suspendUntil separation", () => {
    it("filters deferUntil without checking suspendUntil", () => {
      const taskWithDefer = makeTask({
        id: "t1",
        deferUntil: "2026-12-10T00:00:00Z",
        suspendUntil: null,
      });
      const taskWithSuspend = makeTask({
        id: "t2",
        deferUntil: null,
        suspendUntil: "2026-12-10T00:00:00Z",
      });
      const tasks = [taskWithDefer, taskWithSuspend];
      const ctx = createEvalContext(tasks);

      const deferFilter = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "deferUntil", operator: "notNull" }],
        },
        ctx,
      );
      expect(deferFilter.map((t) => t.id)).toEqual(["t1"]);

      const suspendFilter = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "suspendUntil", operator: "notNull" }],
        },
        ctx,
      );
      expect(suspendFilter.map((t) => t.id)).toEqual(["t2"]);
    });

    it("evaluates date comparisons (<, <=, >, >=)", () => {
      const task = makeTask({
        id: "t1",
        dueAt: "2026-12-10T12:00:00Z",
      });
      const ctx = createEvalContext([task]);

      // Due before Dec 11
      expect(
        evaluateTaskFilterRule(
          task,
          { field: "dueAt", operator: "<", value: "2026-12-11T00:00:00Z" },
          ctx,
        ),
      ).toBe(true);

      // Due after Dec 11 -> false
      expect(
        evaluateTaskFilterRule(
          task,
          { field: "dueAt", operator: ">", value: "2026-12-11T00:00:00Z" },
          ctx,
        ),
      ).toBe(false);
    });

    it("evaluates relative time tokens including next_48h", () => {
      // NOW is 2026-12-09T12:00:00Z
      // next_48h is 2026-12-11T12:00:00Z
      const taskWithin48h = makeTask({
        id: "t1",
        dueAt: "2026-12-10T12:00:00Z", // +24h
      });
      const taskBeyond48h = makeTask({
        id: "t2",
        dueAt: "2026-12-12T12:00:00Z", // +72h
      });
      const ctx = createEvalContext([taskWithin48h, taskBeyond48h]);

      const filtered = filterTasksByQuery(
        [taskWithin48h, taskBeyond48h],
        {
          combinator: "and",
          rules: [{ field: "dueAt", operator: "<=", value: "next_48h" }],
        },
        ctx,
      );
      expect(filtered.map((t) => t.id)).toEqual(["t1"]);
    });
  });

  describe("dependency filter field (blocked, blocking, none)", () => {
    // Task A: ready (upstream)
    // Task B: ready, depends on A (blocked by A, blocks C)
    // Task C: ready, depends on B (blocked by B)
    // Task D: ready, independent (none)
    // Task E: completed (terminal)
    const taskA = makeTask({ id: "tA", status: "ready" });
    const taskB = makeTask({ id: "tB", status: "ready" });
    const taskC = makeTask({ id: "tC", status: "ready" });
    const taskD = makeTask({ id: "tD", status: "ready" });
    const taskE = makeTask({ id: "tE", status: "completed" });

    const relB_A: Relationship = {
      id: "r1",
      sourceId: "tB",
      targetId: "tA",
      relationshipType: "DEPENDS_ON",
      metadata: {},
      createdBy: "usr",
      createdAt: "2026-12-01T00:00:00Z",
    };
    const relC_B: Relationship = {
      id: "r2",
      sourceId: "tC",
      targetId: "tB",
      relationshipType: "DEPENDS_ON",
      metadata: {},
      createdBy: "usr",
      createdAt: "2026-12-01T00:00:00Z",
    };

    const allTasks = [taskA, taskB, taskC, taskD, taskE];
    const relationships = [relB_A, relC_B];
    const ctx = createEvalContext(allTasks, relationships);

    it("evaluates blocked tasks correctly", () => {
      // tB is blocked by tA (tA is ready)
      // tC is blocked by tB (tB is ready)
      const blocked = filterTasksByQuery(
        allTasks,
        {
          combinator: "and",
          rules: [{ field: "dependency", operator: "=", value: "blocked" }],
        },
        ctx,
      );
      expect(blocked.map((t) => t.id).sort()).toEqual(["tB", "tC"]);
    });

    it("evaluates blocking tasks correctly", () => {
      // tA is blocking tB (tB is non-terminal)
      // tB is blocking tC (tC is non-terminal)
      const blocking = filterTasksByQuery(
        allTasks,
        {
          combinator: "and",
          rules: [{ field: "dependency", operator: "=", value: "blocking" }],
        },
        ctx,
      );
      expect(blocking.map((t) => t.id).sort()).toEqual(["tA", "tB"]);
    });

    it("supports tasks that are simultaneously blocked and blocking", () => {
      // tB has upstream dependency on tA (blocked) AND downstream dependent tC (blocking)
      expect(
        evaluateTaskFilterRule(
          taskB,
          { field: "dependency", operator: "=", value: "blocked" },
          ctx,
        ),
      ).toBe(true);
      expect(
        evaluateTaskFilterRule(
          taskB,
          { field: "dependency", operator: "=", value: "blocking" },
          ctx,
        ),
      ).toBe(true);
      expect(
        evaluateTaskFilterRule(
          taskB,
          { field: "dependency", operator: "=", value: "none" },
          ctx,
        ),
      ).toBe(false);
      expect(
        evaluateTaskFilterRule(
          taskB,
          {
            field: "dependency",
            operator: "in",
            value: ["blocked", "blocking"],
          },
          ctx,
        ),
      ).toBe(true);
      expect(
        evaluateTaskFilterRule(
          taskB,
          { field: "dependency", operator: "!=", value: "none" },
          ctx,
        ),
      ).toBe(true);
    });

    it("evaluates none for tasks with no active dependencies", () => {
      // tD has no dependencies
      const noneTasks = filterTasksByQuery(
        [taskD],
        {
          combinator: "and",
          rules: [{ field: "dependency", operator: "=", value: "none" }],
        },
        ctx,
      );
      expect(noneTasks.map((t) => t.id)).toEqual(["tD"]);
    });

    it("does not consider completed or obsolete upstream tasks as blocking", () => {
      const completedUpstream = makeTask({ id: "tComp", status: "completed" });
      const obsoleteUpstream = makeTask({ id: "tObs", status: "obsolete" });
      const downstreamComp = makeTask({ id: "tDComp", status: "ready" });
      const downstreamObs = makeTask({ id: "tDObs", status: "ready" });

      const relComp: Relationship = {
        id: "rc",
        sourceId: "tDComp",
        targetId: "tComp",
        relationshipType: "DEPENDS_ON",
        metadata: {},
        createdBy: "usr",
        createdAt: "2026-12-01T00:00:00Z",
      };
      const relObs: Relationship = {
        id: "ro",
        sourceId: "tDObs",
        targetId: "tObs",
        relationshipType: "DEPENDS_ON",
        metadata: {},
        createdBy: "usr",
        createdAt: "2026-12-01T00:00:00Z",
      };

      const customCtx = createEvalContext(
        [completedUpstream, obsoleteUpstream, downstreamComp, downstreamObs],
        [relComp, relObs],
      );

      // Downstream tasks are NOT blocked
      expect(
        evaluateTaskFilterRule(
          downstreamComp,
          { field: "dependency", operator: "=", value: "blocked" },
          customCtx,
        ),
      ).toBe(false);
      expect(
        evaluateTaskFilterRule(
          downstreamObs,
          { field: "dependency", operator: "=", value: "blocked" },
          customCtx,
        ),
      ).toBe(false);

      // Completed/obsolete upstream tasks are NOT blocking
      expect(
        evaluateTaskFilterRule(
          completedUpstream,
          { field: "dependency", operator: "=", value: "blocking" },
          customCtx,
        ),
      ).toBe(false);
      expect(
        evaluateTaskFilterRule(
          obsoleteUpstream,
          { field: "dependency", operator: "=", value: "blocking" },
          customCtx,
        ),
      ).toBe(false);
    });

    it("evaluates in and notIn operators for dependency", () => {
      const inQuery = filterTasksByQuery(
        allTasks,
        {
          combinator: "and",
          rules: [
            {
              field: "dependency",
              operator: "in",
              value: ["blocked", "blocking"],
            },
          ],
        },
        ctx,
      );
      expect(inQuery.map((t) => t.id).sort()).toEqual(["tA", "tB", "tC"]);

      const notInQuery = filterTasksByQuery(
        allTasks,
        {
          combinator: "and",
          rules: [
            {
              field: "dependency",
              operator: "notIn",
              value: ["blocked", "blocking"],
            },
          ],
        },
        ctx,
      );
      expect(notInQuery.map((t) => t.id).sort()).toEqual(["tD", "tE"]);
    });
  });

  describe("actualOwner evaluation ($me, null, notNull)", () => {
    it("resolves $me against ctx.currentActorId", () => {
      const myTask = makeTask({ id: "t1", assigneeId: "usr-me" });
      const otherTask = makeTask({ id: "t2", assigneeId: "usr-other" });
      const unassignedTask = makeTask({ id: "t3", assigneeId: null });
      const tasks = [myTask, otherTask, unassignedTask];
      const ctx = createEvalContext(tasks, [], "usr-me");

      const myTasks = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "actualOwner", operator: "=", value: "$me" }],
        },
        ctx,
      );
      expect(myTasks.map((t) => t.id)).toEqual(["t1"]);

      const notMyTasks = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "actualOwner", operator: "!=", value: "$me" }],
        },
        ctx,
      );
      expect(notMyTasks.map((t) => t.id)).toEqual(["t2", "t3"]);
    });

    it("evaluates null and notNull for actualOwner", () => {
      const assigned = makeTask({ id: "t1", assigneeId: "usr-1" });
      const unassigned = makeTask({ id: "t2", assigneeId: null });
      const tasks = [assigned, unassigned];
      const ctx = createEvalContext(tasks);

      const unassignedFiltered = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "actualOwner", operator: "null" }],
        },
        ctx,
      );
      expect(unassignedFiltered.map((t) => t.id)).toEqual(["t2"]);

      const assignedFiltered = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "actualOwner", operator: "notNull" }],
        },
        ctx,
      );
      expect(assignedFiltered.map((t) => t.id)).toEqual(["t1"]);
    });

    it("does not match $me when ctx.currentActorId is null", () => {
      const unassigned = makeTask({ id: "t1", assigneeId: null });
      const assigned = makeTask({ id: "t2", assigneeId: "usr-1" });
      const ctx = createEvalContext([unassigned, assigned], [], null);

      const results = filterTasksByQuery(
        [unassigned, assigned],
        {
          combinator: "and",
          rules: [{ field: "actualOwner", operator: "=", value: "$me" }],
        },
        ctx,
      );
      expect(results).toHaveLength(0);
    });
  });

  describe("contextId (direct and IN_CONTEXT edge)", () => {
    it("matches task.contextId and IN_CONTEXT relationships", () => {
      const directCtxTask = makeTask({ id: "t1", contextId: "ctx-direct" });
      const edgeCtxTask = makeTask({ id: "t2", contextId: null });
      const inContextRel: Relationship = {
        id: "r-ctx",
        sourceId: "t2",
        targetId: "ctx-edge",
        relationshipType: "IN_CONTEXT",
        metadata: {},
        createdBy: "usr",
        createdAt: "2026-12-01T00:00:00Z",
      };
      const noCtxTask = makeTask({ id: "t3", contextId: null });
      const tasks = [directCtxTask, edgeCtxTask, noCtxTask];
      const ctx = createEvalContext(tasks, [inContextRel]);

      const directMatch = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "contextId", operator: "=", value: "ctx-direct" }],
        },
        ctx,
      );
      expect(directMatch.map((t) => t.id)).toEqual(["t1"]);

      const edgeMatch = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "contextId", operator: "=", value: "ctx-edge" }],
        },
        ctx,
      );
      expect(edgeMatch.map((t) => t.id)).toEqual(["t2"]);

      const hasContext = filterTasksByQuery(
        tasks,
        {
          combinator: "and",
          rules: [{ field: "contextId", operator: "notNull" }],
        },
        ctx,
      );
      expect(hasContext.map((t) => t.id)).toEqual(["t1", "t2"]);
    });
  });

  describe("Boolean & misc fields (isSkipable, archived, hasFault)", () => {
    it("evaluates boolean fields correctly", () => {
      const skipable = makeTask({ id: "t1", isSkipable: true });
      const archived = makeTask({
        id: "t2",
        archivedAt: "2026-12-08T00:00:00Z",
      });
      const faulted = makeTask({ id: "t3", faultName: "RenderCrash" });
      const normal = makeTask({ id: "t4" });
      const tasks = [skipable, archived, faulted, normal];
      const ctx = createEvalContext(tasks);

      expect(
        filterTasksByQuery(
          tasks,
          {
            combinator: "and",
            rules: [{ field: "isSkipable", operator: "=", value: true }],
          },
          ctx,
        ).map((t) => t.id),
      ).toEqual(["t1"]);

      expect(
        filterTasksByQuery(
          tasks,
          {
            combinator: "and",
            rules: [{ field: "archived", operator: "=", value: "true" }],
          },
          ctx,
        ).map((t) => t.id),
      ).toEqual(["t2"]);

      expect(
        filterTasksByQuery(
          tasks,
          {
            combinator: "and",
            rules: [{ field: "hasFault", operator: "=", value: true }],
          },
          ctx,
        ).map((t) => t.id),
      ).toEqual(["t3"]);
    });
  });

  describe("Nested AND/OR combinations and not: true", () => {
    it("supports complex nested logic with combinators and negation", () => {
      const t1 = makeTask({
        id: "t1",
        priority: "urgent",
        assigneeId: "usr-me",
      });
      const t2 = makeTask({ id: "t2", priority: "high", assigneeId: "usr-me" });
      const t3 = makeTask({ id: "t3", priority: "low", assigneeId: "usr-me" });
      const t4 = makeTask({
        id: "t4",
        priority: "urgent",
        assigneeId: "usr-other",
      });
      const tasks = [t1, t2, t3, t4];
      const ctx = createEvalContext(tasks);

      // (priority = urgent OR priority = high) AND actualOwner = $me
      const query: RuleGroupType = {
        combinator: "and",
        rules: [
          {
            combinator: "or",
            rules: [
              { field: "priority", operator: "=", value: "urgent" },
              { field: "priority", operator: "=", value: "high" },
            ],
          },
          { field: "actualOwner", operator: "=", value: "$me" },
        ],
      };

      const matched = filterTasksByQuery(tasks, query, ctx);
      expect(matched.map((t) => t.id)).toEqual(["t1", "t2"]);

      // Negated group: not: true
      const negatedQuery: RuleGroupType = {
        ...query,
        not: true,
      };
      const negatedMatch = filterTasksByQuery(tasks, negatedQuery, ctx);
      expect(negatedMatch.map((t) => t.id)).toEqual(["t3", "t4"]);
    });

    it("evaluates a rule group directly against a task using evaluateTaskFilterGroup", () => {
      const task = makeTask({ id: "t1", status: "ready", priority: "urgent" });
      const ctx = createEvalContext([task]);
      const group: RuleGroupType = {
        combinator: "and",
        rules: [
          { field: "status", operator: "=", value: "ready" },
          { field: "priority", operator: "=", value: "urgent" },
        ],
      };
      expect(evaluateTaskFilterGroup(task, group, ctx)).toBe(true);

      const nonMatchingGroup: RuleGroupType = {
        combinator: "and",
        rules: [{ field: "priority", operator: "=", value: "low" }],
      };
      expect(evaluateTaskFilterGroup(task, nonMatchingGroup, ctx)).toBe(false);
    });

    it("ignores disabled rules inside groups", () => {
      const t1 = makeTask({ id: "t1", priority: "urgent" });
      const t2 = makeTask({ id: "t2", priority: "low" });
      const ctx = createEvalContext([t1, t2]);

      const query: RuleGroupType = {
        combinator: "and",
        rules: [
          { field: "priority", operator: "=", value: "urgent", disabled: true },
        ],
      };
      const matched = filterTasksByQuery([t1, t2], query, ctx);
      expect(matched.map((t) => t.id)).toEqual(["t1", "t2"]);
    });
  });

  describe("areRuleGroupsEqual", () => {
    it("returns true for structurally identical groups ignoring id UUIDs", () => {
      const groupA: RuleGroupType = {
        id: "uuid-1",
        combinator: "and",
        rules: [
          {
            id: "rule-1",
            field: "availability",
            operator: "=",
            value: "available",
          },
          { id: "rule-2", field: "actualOwner", operator: "=", value: "$me" },
        ],
      };

      const groupB: RuleGroupType = {
        id: "uuid-999",
        combinator: "AND",
        rules: [
          {
            id: "rule-abc",
            field: "availability",
            operator: "=",
            value: "available",
          },
          { id: "rule-xyz", field: "actualOwner", operator: "=", value: "$me" },
        ],
      };

      expect(areRuleGroupsEqual(groupA, groupB)).toBe(true);
    });

    it("returns false when combinator, rule count, field, operator, or value differ", () => {
      const base: RuleGroupType = {
        combinator: "and",
        rules: [{ field: "status", operator: "=", value: "ready" }],
      };

      expect(areRuleGroupsEqual(base, { ...base, combinator: "or" })).toBe(
        false,
      );

      expect(areRuleGroupsEqual(base, { ...base, not: true })).toBe(false);

      expect(
        areRuleGroupsEqual(base, {
          combinator: "and",
          rules: [{ field: "status", operator: "=", value: "in_progress" }],
        }),
      ).toBe(false);

      expect(
        areRuleGroupsEqual(base, {
          combinator: "and",
          rules: [{ field: "priority", operator: "=", value: "ready" }],
        }),
      ).toBe(false);
    });
  });

  describe("legacyVisibilityToRuleGroup", () => {
    it("converts legacy visibility values according to Spec 008 §5.2", () => {
      expect(legacyVisibilityToRuleGroup("available")).toEqual({
        combinator: "and",
        rules: [{ field: "availability", operator: "=", value: "available" }],
      });

      expect(legacyVisibilityToRuleGroup("remaining")).toEqual({
        combinator: "and",
        rules: [{ field: "availability", operator: "=", value: "remaining" }],
      });

      expect(legacyVisibilityToRuleGroup("completed", false)).toEqual({
        combinator: "and",
        rules: [{ field: "status", operator: "=", value: "completed" }],
      });

      expect(legacyVisibilityToRuleGroup("completed", true)).toEqual({
        combinator: "and",
        rules: [{ field: "lifecyclePhase", operator: "=", value: "final" }],
      });

      expect(legacyVisibilityToRuleGroup("all")).toEqual({
        combinator: "and",
        rules: [],
      });
    });
  });

  describe("taskTree suspendedGroupMode ('combined' vs 'with_source')", () => {
    const tReady = makeTask({ id: "t1", code: "T1", status: "ready" });
    const tSuspReady = makeTask({
      id: "t2",
      code: "T2",
      status: "suspended_ready",
    });
    const tSuspReserved = makeTask({
      id: "t3",
      code: "T3",
      status: "suspended_reserved",
    });
    const tSuspProgress = makeTask({
      id: "t4",
      code: "T4",
      status: "suspended_in_progress",
    });
    const tasks = [tReady, tSuspReady, tSuspReserved, tSuspProgress];
    const treeNodes = buildTaskTree(tasks, []);

    it("groups all suspended substates under a single 'suspended' group in 'combined' mode", () => {
      const groups = groupTaskTreeNodes(
        treeNodes,
        "status",
        undefined,
        undefined,
        "desc",
        "combined",
      );
      const suspendedGroup = groups.find((g) => g.key === "suspended");
      expect(suspendedGroup).toBeDefined();
      expect(suspendedGroup?.label).toBe("Suspended");
      expect(suspendedGroup?.nodes.map((n) => n.task.id)).toEqual([
        "t2",
        "t3",
        "t4",
      ]);
    });

    it("buckets suspended tasks into their prior active status in 'with_source' mode", () => {
      const groups = groupTaskTreeNodes(
        treeNodes,
        "status",
        undefined,
        undefined,
        "desc",
        "with_source",
      );
      const readyGroup = groups.find((g) => g.key === "ready");
      const reservedGroup = groups.find((g) => g.key === "reserved");
      const inProgressGroup = groups.find((g) => g.key === "in_progress");

      expect(readyGroup?.nodes.map((n) => n.task.id)).toContain("t1");
      expect(readyGroup?.nodes.map((n) => n.task.id)).toContain("t2");
      expect(reservedGroup?.nodes.map((n) => n.task.id)).toContain("t3");
      expect(inProgressGroup?.nodes.map((n) => n.task.id)).toContain("t4");
    });

    it("groups by 'lifecyclePhase' and legacy 'stage' using normative TaskLifecyclePhase order", () => {
      const tCreated = makeTask({ id: "t0", status: "created" });
      const tActive = makeTask({ id: "t1", status: "ready" });
      const tSusp = makeTask({ id: "t2", status: "suspended_ready" });
      const tFinal = makeTask({ id: "t3", status: "completed" });
      const nodes = buildTaskTree([tCreated, tActive, tSusp, tFinal], []);

      for (const groupKey of ["lifecyclePhase", "stage"] as const) {
        const groupsDesc = groupTaskTreeNodes(
          nodes,
          groupKey,
          undefined,
          undefined,
          "desc",
        );
        expect(groupsDesc.map((g) => g.key)).toEqual(
          TASK_LIFECYCLE_PHASE_ORDER_DESC.filter((p) =>
            groupsDesc.some((g) => g.key === p),
          ),
        );

        const groupsAsc = groupTaskTreeNodes(
          nodes,
          groupKey,
          undefined,
          undefined,
          "asc",
        );
        expect(groupsAsc.map((g) => g.key)).toEqual(
          TASK_LIFECYCLE_PHASE_ORDER_ASC.filter((p) =>
            groupsAsc.some((g) => g.key === p),
          ),
        );
      }
    });
  });
});
