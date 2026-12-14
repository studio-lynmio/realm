import { describe, expect, it } from "vitest";
import {
  canTransitionStatus,
  getAvailableTaskOperations,
  getTaskLifecyclePhase,
  isTerminalTaskStatus,
  TASK_LIFECYCLE_PHASE_LABELS,
} from "../src/domain/stateMachine";
import type { Relationship, Task } from "../src/domain/types";

function createMockTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    entityKind: "task",
    code: "TSK-001",
    name: "Test Task",
    description: "",
    status: "ready",
    hasTaskFunctionalClass: "https://lynmio.com/ontology/animation",
    hasTaskType: "https://lynmio.com/ontology/abstract_task",
    hasServiceTaskImplementation: null,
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
    customData: {},
    isSkipable: false,
    suspendUntil: null,
    outputData: null,
    faultName: null,
    faultData: null,
    createdBy: "usr-creator",
    createdAt: "2026-12-07T00:00:00Z",
    updatedAt: "2026-12-07T00:00:00Z",
    deletedAt: null,
    ...overrides,
  };
}

describe("WS-HumanTask 1.1 State Machine & Capabilities", () => {
  describe("canTransitionStatus", () => {
    it("locks direct status transitions for task entities", () => {
      const task = createMockTask({ status: "ready" });
      const result = canTransitionStatus(
        {
          role: "studio_admin",
          sub: "usr-admin",
          actorId: "act-admin",
          entity: task,
        },
        "in_progress",
      );

      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("WS-HumanTask");
    });

    it("still allows valid status transitions for asset entities", () => {
      const asset: import("../src/domain/types").Asset = {
        id: "ast-1",
        entityKind: "asset",
        code: "AST-001",
        name: "Hero Model",
        description: "",
        status: "draft",
        assetType: "character",
        versionLabel: "v001",
        dccSoftware: null,
        usdPath: null,
        r2ObjectKey: null,
        mimeType: null,
        byteSize: null,
        checksumSha256: null,
        contextId: null,
        customData: {},
        createdBy: "usr-artist",
        createdAt: "2026-12-07T00:00:00Z",
        updatedAt: "2026-12-07T00:00:00Z",
        deletedAt: null,
      };

      const result = canTransitionStatus(
        {
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          entity: asset,
        },
        "in_progress",
      );

      expect(result.allowed).toBe(true);
    });
  });

  describe("isTerminalTaskStatus", () => {
    it("correctly identifies all 5 terminal states", () => {
      expect(isTerminalTaskStatus("completed")).toBe(true);
      expect(isTerminalTaskStatus("failed")).toBe(true);
      expect(isTerminalTaskStatus("error")).toBe(true);
      expect(isTerminalTaskStatus("exited")).toBe(true);
      expect(isTerminalTaskStatus("obsolete")).toBe(true);
    });

    it("returns false for non-terminal states", () => {
      expect(isTerminalTaskStatus("created")).toBe(false);
      expect(isTerminalTaskStatus("ready")).toBe(false);
      expect(isTerminalTaskStatus("reserved")).toBe(false);
      expect(isTerminalTaskStatus("in_progress")).toBe(false);
      expect(isTerminalTaskStatus("suspended_ready")).toBe(false);
      expect(isTerminalTaskStatus("suspended_reserved")).toBe(false);
      expect(isTerminalTaskStatus("suspended_in_progress")).toBe(false);
    });
  });

  describe("getAvailableTaskOperations", () => {
    it("returns empty array for studio_anon role", () => {
      const task = createMockTask({ status: "ready" });
      const ops = getAvailableTaskOperations({
        role: "studio_anon",
        sub: null,
        actorId: null,
        task,
        relationships: [],
      });
      expect(ops).toEqual([]);
    });

    it("returns empty array for terminal task states", () => {
      for (const terminal of [
        "completed",
        "failed",
        "error",
        "exited",
        "obsolete",
      ] as const) {
        const task = createMockTask({ status: terminal });
        const ops = getAvailableTaskOperations({
          role: "studio_admin",
          sub: "usr-admin",
          actorId: "act-admin",
          task,
          relationships: [],
        });
        expect(ops).toEqual([]);
      }
    });

    it("decorates operations with correct actionScope and targetStatus", () => {
      const inProgTask = createMockTask({
        status: "in_progress",
        assigneeId: "usr-artist",
      });
      const ops = getAvailableTaskOperations({
        role: "studio_artist",
        sub: "usr-artist",
        actorId: "usr-artist",
        task: inProgTask,
        relationships: [],
      });

      const completeOp = ops.find((o) => o.operation === "complete");
      expect(completeOp).toBeDefined();
      expect(completeOp?.actionScope).toBe("status");
      expect(completeOp?.targetStatus).toBe("completed");

      const suspendOp = ops.find((o) => o.key === "suspend");
      expect(suspendOp).toBeDefined();
      expect(suspendOp?.actionScope).toBe("status");
      expect(suspendOp?.targetStatus).toBe("suspended_in_progress");
      expect(suspendOp?.requiresInput).toBe(false);

      const suspendUntilOp = ops.find((o) => o.key === "suspend_until");
      expect(suspendUntilOp).toBeDefined();
      expect(suspendUntilOp?.operation).toBe("suspend_until");
      expect(suspendUntilOp?.actionScope).toBe("status");
      expect(suspendUntilOp?.targetStatus).toBe("suspended_in_progress");
      expect(suspendUntilOp?.requiresInput).toBe(true);
      expect(suspendUntilOp?.iconName).toBe("Clock");

      const releaseOp = ops.find((o) => o.operation === "release");
      expect(releaseOp).toBeDefined();
      expect(releaseOp?.actionScope).toBe("owner");
      expect(releaseOp?.targetStatus).toBe("ready");

      const failOp = ops.find((o) => o.operation === "fail");
      expect(failOp).toBeDefined();
      expect(failOp?.actionScope).toBe("status");
      expect(failOp?.targetStatus).toBe("failed");
    });

    describe("Created state", () => {
      it("allows admin to activate and nominate, but not regular artist", () => {
        const task = createMockTask({ status: "created" });

        const artistOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task,
          relationships: [],
        });
        expect(artistOps).toEqual([]);

        const adminOps = getAvailableTaskOperations({
          role: "studio_director",
          sub: "usr-dir",
          actorId: "act-dir",
          task,
          relationships: [],
        });
        const opNames = adminOps.map((o) => o.operation);
        expect(opNames).toContain("activate");
        expect(opNames).toContain("nominate");
      });

      it("exposes skip only if isSkipable is true and caller is initiator or admin", () => {
        const taskNonSkipable = createMockTask({
          status: "created",
          isSkipable: false,
          createdBy: "usr-artist",
        });
        const ops1 = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task: taskNonSkipable,
          relationships: [],
        });
        expect(ops1.some((o) => o.operation === "skip")).toBe(false);

        const taskViaInitiatorEdge = createMockTask({
          id: "tsk-init-edge",
          status: "created",
          isSkipable: true,
          createdBy: "someone-else",
        });
        const opsEdge = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task: taskViaInitiatorEdge,
          relationships: [
            {
              id: "rel-init-1",
              sourceId: "tsk-init-edge",
              targetId: "act-artist",
              relationshipType: "INITIATOR" as never,
              metadata: {},
              createdBy: "usr-dir",
              createdAt: "2026-12-10T00:00:00Z",
            },
          ],
        });
        expect(opsEdge.some((o) => o.operation === "skip")).toBe(true);

        const taskSkipable = createMockTask({
          status: "created",
          isSkipable: true,
          createdBy: "usr-artist",
        });
        const ops2 = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task: taskSkipable,
          relationships: [],
        });
        expect(ops2.some((o) => o.operation === "skip")).toBe(true);
      });
    });

    describe("Ready state & potential/excluded owners", () => {
      it("falls back to open pool when no POTENTIAL_OWNER edge exists", () => {
        const task = createMockTask({ status: "ready" });
        const ops = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task,
          relationships: [],
        });
        const opNames = ops.map((o) => o.operation);
        expect(opNames).toContain("claim");
        expect(opNames).toContain("start");
      });

      it("restricts claim and start to explicit POTENTIAL_OWNER when edge exists", () => {
        const task = createMockTask({ id: "task-10", status: "ready" });
        const rel: Relationship = {
          id: "rel-1",
          sourceId: "task-10",
          targetId: "act-eligible",
          relationshipType: "POTENTIAL_OWNER",
          metadata: {},
          createdBy: "usr-creator",
          createdAt: "2026-12-07T00:00:00Z",
        };

        const eligibleOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-eligible",
          actorId: "act-eligible",
          task,
          relationships: [rel],
        });
        expect(eligibleOps.some((o) => o.operation === "claim")).toBe(true);
        expect(eligibleOps.some((o) => o.operation === "start")).toBe(true);

        const otherOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-other",
          actorId: "act-other",
          task,
          relationships: [rel],
        });
        expect(otherOps.some((o) => o.operation === "claim")).toBe(false);
        expect(otherOps.some((o) => o.operation === "start")).toBe(false);
      });

      it("suppresses claim and start if actor has an EXCLUDED_OWNER edge even in open pool", () => {
        const task = createMockTask({ id: "task-20", status: "ready" });
        const rel: Relationship = {
          id: "rel-2",
          sourceId: "task-20",
          targetId: "act-maker",
          relationshipType: "EXCLUDED_OWNER",
          metadata: {},
          createdBy: "usr-creator",
          createdAt: "2026-12-07T00:00:00Z",
        };

        const excludedOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-maker",
          actorId: "act-maker",
          task,
          relationships: [rel],
        });
        expect(excludedOps.some((o) => o.operation === "claim")).toBe(false);
        expect(excludedOps.some((o) => o.operation === "start")).toBe(false);
      });
    });

    describe("Reserved state", () => {
      it("allows actual owner to start, release, suspend, delegate, forward", () => {
        const task = createMockTask({
          status: "reserved",
          assigneeId: "act-owner",
        });

        const ownerOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-owner",
          actorId: "act-owner",
          task,
          relationships: [],
        });
        const opNames = ownerOps.map((o) => o.operation);
        expect(opNames).toContain("start");
        expect(opNames).toContain("release");
        expect(opNames).toContain("suspend");
        expect(opNames).toContain("delegate");
        expect(opNames).toContain("forward");

        const bystanderOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-other",
          actorId: "act-other",
          task,
          relationships: [],
        });
        expect(bystanderOps).toEqual([]);

        // studio_director sees admin/coordination actions on another artist's reserved task,
        // but per strict WS-HumanTask 1.1 §7.1.1, execution operations like 'start' are restricted to Actual Owner
        const directorOps = getAvailableTaskOperations({
          role: "studio_director",
          sub: "usr-director",
          actorId: "act-director",
          task,
          relationships: [],
        });
        const directorOpNames = directorOps.map((o) => o.operation);
        expect(directorOpNames).not.toContain("start");
        expect(directorOpNames).toContain("release");
        expect(directorOpNames).toContain("suspend");
        expect(directorOpNames).toContain("delegate");
        expect(directorOpNames).toContain("forward");
        expect(directorOpNames).toContain("exit");
        expect(directorOpNames).not.toContain("error");
      });
    });

    describe("In Progress state & review loop branching", () => {
      it("restricts in_progress execution operations to Actual Owner, while allowing studio_director coordination operations", () => {
        const task = createMockTask({
          status: "in_progress",
          assigneeId: "act-worker",
          hasTaskFunctionalClass: "https://lynmio.com/ontology/animation",
        });

        const bystanderOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-other",
          actorId: "act-other",
          task,
          relationships: [],
        });
        expect(bystanderOps).toEqual([]);

        const directorOps = getAvailableTaskOperations({
          role: "studio_director",
          sub: "usr-director",
          actorId: "act-director",
          task,
          relationships: [],
        });
        const directorOpNames = directorOps.map((o) => o.operation);
        // Execution operations restricted to Actual Owner per §7.1.1
        expect(directorOpNames).not.toContain("complete");
        expect(directorOpNames).not.toContain("complete_and_request_review");
        expect(directorOpNames).not.toContain("stop");
        expect(directorOpNames).not.toContain("fail");
        // Coordination operations allowed for Business Administrator
        expect(directorOpNames).toContain("release");
        expect(directorOpNames).toContain("suspend");
        expect(directorOpNames).toContain("delegate");
        expect(directorOpNames).toContain("forward");
        expect(directorOpNames).toContain("exit");
        expect(directorOpNames).not.toContain("error");
      });

      it("standard execution task exposes complete and complete_and_request_review", () => {
        const task = createMockTask({
          status: "in_progress",
          assigneeId: "act-worker",
          hasTaskFunctionalClass: "https://lynmio.com/ontology/animation",
        });

        const ops = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-worker",
          actorId: "act-worker",
          task,
          relationships: [],
        });
        const opNames = ops.map((o) => o.operation);
        expect(opNames).toContain("complete");
        expect(opNames).toContain("complete_and_request_review");
        expect(opNames).toContain("stop");
        expect(opNames).toContain("fail");
        expect(opNames).not.toContain("approve_review");
        expect(opNames).not.toContain("reject_review");
      });

      it("review task (taskType === 'review') exposes approve and reject_and_rework, NEVER standard complete", () => {
        const reviewTask = createMockTask({
          status: "in_progress",
          assigneeId: "act-reviewer",
          hasTaskFunctionalClass: "https://lynmio.com/ontology/review",
        });

        const ops = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-reviewer",
          actorId: "act-reviewer",
          task: reviewTask,
          relationships: [],
        });

        const opKeys = ops.map((o) => o.key);
        expect(opKeys).toContain("approve_review");
        expect(opKeys).toContain("reject_review");
        // Must NOT contain standard complete or complete_and_request_review
        expect(opKeys).not.toContain("complete");
        expect(opKeys).not.toContain("complete_and_request_review");

        const approveOp = ops.find((o) => o.key === "approve_review");
        expect(approveOp?.requiresInput).toBe(false);

        const rejectOp = ops.find((o) => o.key === "reject_review");
        expect(rejectOp?.requiresInput).toBe(true);
      });

      it("restricts review approval/rejection to Actual Owner, while allowing studio_director coordination", () => {
        const reviewTask = createMockTask({
          status: "in_progress",
          assigneeId: "act-reviewer",
          hasTaskFunctionalClass: "https://lynmio.com/ontology/review",
        });

        const directorOps = getAvailableTaskOperations({
          role: "studio_director",
          sub: "usr-director",
          actorId: "act-director",
          task: reviewTask,
          relationships: [],
        });

        const opKeys = directorOps.map((o) => o.key);
        // Execution operations restricted to Actual Owner per §7.1.1
        expect(opKeys).not.toContain("approve_review");
        expect(opKeys).not.toContain("reject_review");
        expect(opKeys).not.toContain("complete");
        expect(opKeys).not.toContain("complete_and_request_review");

        // Business Administrator has coordination ops
        expect(opKeys).toContain("release");
        expect(opKeys).toContain("suspend");
        expect(opKeys).toContain("delegate");
        expect(opKeys).toContain("forward");
        expect(opKeys).toContain("exit");
        expect(opKeys).not.toContain("error");

        // Actual Owner on the other hand DOES have approve and reject
        const ownerOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-reviewer",
          actorId: "act-reviewer",
          task: reviewTask,
          relationships: [],
        });
        const rejectOp = ownerOps.find((o) => o.key === "reject_review");
        expect(rejectOp?.color).toBe("red");
        expect(rejectOp?.iconName).toBe("ArrowCounterClockwise");
      });
    });

    describe("WS-HumanTask 1.1 Spec Metadata & Phosphor Icons", () => {
      it("populates non-empty specSection, specDescription, iconName, and targetStatusLabel across all non-terminal states", () => {
        const nonTerminalStatuses = [
          "created",
          "ready",
          "reserved",
          "in_progress",
          "suspended_ready",
          "suspended_reserved",
          "suspended_in_progress",
        ] as const;

        for (const status of nonTerminalStatuses) {
          const task = createMockTask({
            status,
            assigneeId: "act-admin",
            isSkipable: true,
          });
          const ops = getAvailableTaskOperations({
            role: "studio_director",
            sub: "usr-admin",
            actorId: "act-admin",
            task,
            relationships: [],
          });

          expect(ops.length).toBeGreaterThan(0);
          for (const op of ops) {
            expect(op.specSection).toBeTruthy();
            expect(op.specDescription).toBeTruthy();
            expect(op.iconName).toBeTruthy();
            expect(op.targetStatusLabel).toBeTruthy();
          }
        }
      });

      it("assigns canonical deduplicated Phosphor icons and studio colors to all operations", () => {
        // Test in_progress regular task
        const taskInProgress = createMockTask({
          status: "in_progress",
          assigneeId: "act-admin",
          isSkipable: true,
        });
        const ops = getAvailableTaskOperations({
          role: "studio_director",
          sub: "usr-admin",
          actorId: "act-admin",
          task: taskInProgress,
          relationships: [],
        });

        const opMap = new Map(ops.map((o) => [o.key, o]));
        expect(opMap.get("complete")?.iconName).toBe("CheckCircle");
        expect(opMap.get("complete")?.color).toBe("green");
        expect(opMap.get("complete_and_request_review")?.iconName).toBe(
          "PaperPlaneTilt",
        );
        expect(opMap.get("complete_and_request_review")?.color).toBe("cyan");
        expect(opMap.get("stop")?.iconName).toBe("Stop");
        expect(opMap.get("stop")?.color).toBe("orange");
        expect(opMap.get("release")?.iconName).toBe("UserMinus");
        expect(opMap.get("release")?.color).toBe("magenta");
        expect(opMap.get("suspend")?.iconName).toBe("Pause");
        expect(opMap.get("suspend")?.color).toBe("brown");
        expect(opMap.get("suspend")?.requiresInput).toBe(false);
        expect(opMap.get("suspend_until")?.iconName).toBe("Clock");
        expect(opMap.get("suspend_until")?.color).toBe("brown");
        expect(opMap.get("suspend_until")?.operation).toBe("suspend_until");
        expect(opMap.get("suspend_until")?.requiresInput).toBe(true);
        expect(opMap.get("fail")?.iconName).toBe("WarningCircle");
        expect(opMap.get("fail")?.color).toBe("red");
        expect(opMap.get("delegate")?.iconName).toBe("UserSwitch");
        expect(opMap.get("delegate")?.color).toBe("orange");
        expect(opMap.get("forward")?.iconName).toBe("ShareFat");
        expect(opMap.get("forward")?.color).toBe("magenta");
        expect(opMap.get("skip")?.iconName).toBe("SkipForward");
        expect(opMap.get("skip")?.color).toBe("default");
        expect(opMap.get("exit")?.iconName).toBe("Prohibit");
        expect(opMap.get("exit")?.color).toBe("red");
        expect(opMap.has("error")).toBe(false);

        // Test created state
        const taskCreated = createMockTask({ status: "created" });
        const createdOps = getAvailableTaskOperations({
          role: "studio_director",
          sub: "usr-admin",
          actorId: "act-admin",
          task: taskCreated,
          relationships: [],
        });
        const createdMap = new Map(createdOps.map((o) => [o.key, o]));
        expect(createdMap.get("activate")?.iconName).toBe("Lightning");
        expect(createdMap.get("activate")?.color).toBe("magenta");
        expect(createdMap.get("nominate")?.iconName).toBe("UserPlus");
        expect(createdMap.get("nominate")?.color).toBe("orange");

        // Test ready state
        const taskReady = createMockTask({ status: "ready" });
        const readyOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task: taskReady,
          relationships: [],
        });
        const readyMap = new Map(readyOps.map((o) => [o.key, o]));
        expect(readyMap.get("claim")?.iconName).toBe("HandGrabbing");
        expect(readyMap.get("claim")?.color).toBe("orange");
        expect(readyMap.get("start")?.iconName).toBe("Play");
        expect(readyMap.get("start")?.color).toBe("yellow");

        // Test resume dynamic targets across suspended states
        const suspReadyOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task: createMockTask({ status: "suspended_ready" }),
          relationships: [],
        });
        expect(suspReadyOps[0]?.iconName).toBe("PlayCircle");
        expect(suspReadyOps[0]?.targetStatusLabel).toBe("Ready");

        const suspResOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-owner",
          actorId: "act-owner",
          task: createMockTask({
            status: "suspended_reserved",
            assigneeId: "act-owner",
          }),
          relationships: [],
        });
        expect(suspResOps[0]?.targetStatusLabel).toBe("Reserved");

        const suspInProgOps = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-owner",
          actorId: "act-owner",
          task: createMockTask({
            status: "suspended_in_progress",
            assigneeId: "act-owner",
          }),
          relationships: [],
        });
        expect(suspInProgOps[0]?.targetStatusLabel).toBe("In Progress");
      });
    });

    describe("Suspended states", () => {
      it("allows resume from suspended_ready, suspended_reserved, and suspended_in_progress", () => {
        const taskSuspReady = createMockTask({ status: "suspended_ready" });
        const opsReady = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task: taskSuspReady,
          relationships: [],
        });
        expect(opsReady.map((o) => o.operation)).toEqual(["resume"]);

        const taskSuspRes = createMockTask({
          status: "suspended_reserved",
          assigneeId: "act-owner",
        });
        const opsRes = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-owner",
          actorId: "act-owner",
          task: taskSuspRes,
          relationships: [],
        });
        expect(opsRes.map((o) => o.operation)).toEqual(["resume"]);

        const taskSuspInProg = createMockTask({
          status: "suspended_in_progress",
          assigneeId: "act-owner",
        });
        const opsInProg = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-owner",
          actorId: "act-owner",
          task: taskSuspInProg,
          relationships: [],
        });
        expect(opsInProg.map((o) => o.operation)).toEqual(["resume"]);
      });
    });

    describe("TaskLifecyclePhase (OASIS WS-HumanTask 1.1 §4.10)", () => {
      it("maps all 12 WS-HumanTask statuses strictly to the 4 lifecycle phases", () => {
        // Initial
        expect(getTaskLifecyclePhase("created")).toBe("initial");

        // Active
        expect(getTaskLifecyclePhase("ready")).toBe("active");
        expect(getTaskLifecyclePhase("reserved")).toBe("active");
        expect(getTaskLifecyclePhase("in_progress")).toBe("active");

        // Suspended
        expect(getTaskLifecyclePhase("suspended_ready")).toBe("suspended");
        expect(getTaskLifecyclePhase("suspended_reserved")).toBe("suspended");
        expect(getTaskLifecyclePhase("suspended_in_progress")).toBe(
          "suspended",
        );

        // Final
        expect(getTaskLifecyclePhase("completed")).toBe("final");
        expect(getTaskLifecyclePhase("failed")).toBe("final");
        expect(getTaskLifecyclePhase("error")).toBe("final");
        expect(getTaskLifecyclePhase("exited")).toBe("final");
        expect(getTaskLifecyclePhase("obsolete")).toBe("final");
      });

      it("provides human-readable labels for all 4 lifecycle phases", () => {
        expect(TASK_LIFECYCLE_PHASE_LABELS.initial).toBe("Initial");
        expect(TASK_LIFECYCLE_PHASE_LABELS.active).toBe("Active");
        expect(TASK_LIFECYCLE_PHASE_LABELS.suspended).toBe("Suspended");
        expect(TASK_LIFECYCLE_PHASE_LABELS.final).toBe("Final");
      });
    });

    describe("TaskOperationDescriptor.authorizedBy attribution", () => {
      it("attributes Potential Owner (Open Pool) when ready task has no explicit potential owners", () => {
        const task = createMockTask({ status: "ready", assigneeId: null });
        const ops = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-artist",
          actorId: "act-artist",
          task,
          relationships: [],
        });
        const claimOp = ops.find((o) => o.operation === "claim");
        const startOp = ops.find((o) => o.operation === "start");
        expect(claimOp?.authorizedBy).toBe("potential_owner");
        expect(startOp?.authorizedBy).toBe("potential_owner");
      });

      it("attributes Actual Owner for assigned in_progress tasks", () => {
        const task = createMockTask({
          status: "in_progress",
          assigneeId: "act-owner",
        });
        const ops = getAvailableTaskOperations({
          role: "studio_artist",
          sub: "usr-owner",
          actorId: "act-owner",
          task,
          relationships: [],
        });
        const completeOp = ops.find((o) => o.key === "complete");
        const stopOp = ops.find((o) => o.operation === "stop");
        expect(completeOp?.authorizedBy).toBe("actual_owner");
        expect(stopOp?.authorizedBy).toBe("actual_owner");
      });

      it("attributes Business Administrator for studio_admin and studio_director on coordination operations", () => {
        const task = createMockTask({
          status: "in_progress",
          assigneeId: "act-someone-else",
        });
        const ops = getAvailableTaskOperations({
          role: "studio_admin",
          sub: "usr-admin",
          actorId: "act-admin",
          task,
          relationships: [],
        });
        const suspendOp = ops.find((o) => o.operation === "suspend");
        expect(suspendOp?.authorizedBy).toContain("business_admin");
      });
    });
  });
});
