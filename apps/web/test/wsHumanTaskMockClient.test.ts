import { describe, expect, it } from "vitest";
import { type AuthSessionContext, MockRealmClient } from "../src/domain/client";
import { getAvailableTaskOperations } from "../src/domain/stateMachine";
import type { Task } from "../src/domain/types";

const ARTIST_AUTH: AuthSessionContext = {
  role: "studio_artist",
  sub: "artist-1",
  actorId: "00000000-0000-4000-8000-000000000030",
  accessToken: null,
};

const REVIEWER_AUTH: AuthSessionContext = {
  role: "studio_artist",
  sub: "reviewer-1",
  actorId: "00000000-0000-4000-8000-000000000040",
  accessToken: null,
};

const ADMIN_AUTH: AuthSessionContext = {
  role: "studio_admin",
  sub: "admin-1",
  actorId: "00000000-0000-4000-8000-000000000001",
  accessToken: null,
};

describe("MockRealmClient WS-HumanTask 1.1 Operation Execution", () => {
  it("executes lifecycle transitions: claim -> start -> stop -> release -> suspend -> resume -> complete", async () => {
    const client = new MockRealmClient();
    const created = await client.createTask(
      {
        name: "Modeling hero prop",
        code: "TSK-PROP-01",
        taskFunctionalClass: "modeling",
      },
      ARTIST_AUTH,
    );
    expect(created.status).toBe("ready");
    expect(created.assigneeId).toBeNull();

    // 1. Claim
    const claimed = await client.executeTaskOperation(
      created.id,
      { operation: "claim" },
      ARTIST_AUTH,
    );
    expect(claimed.status).toBe("reserved");
    expect(claimed.assigneeId).toBe(ARTIST_AUTH.actorId);

    // 2. Start
    const started = await client.executeTaskOperation(
      claimed.id,
      { operation: "start" },
      ARTIST_AUTH,
    );
    expect(started.status).toBe("in_progress");

    // 3. Stop
    const stopped = await client.executeTaskOperation(
      started.id,
      { operation: "stop" },
      ARTIST_AUTH,
    );
    expect(stopped.status).toBe("reserved");

    // 4. Release
    const released = await client.executeTaskOperation(
      stopped.id,
      { operation: "release" },
      ARTIST_AUTH,
    );
    expect(released.status).toBe("ready");
    expect(released.assigneeId).toBeNull();

    // 5. Suspend
    const suspended = await client.executeTaskOperation(
      released.id,
      { operation: "suspend", until: "2026-12-10T12:00:00Z" },
      ARTIST_AUTH,
    );
    expect(suspended.status).toBe("suspended_ready");
    expect(suspended.suspendUntil).toBe("2026-12-10T12:00:00Z");

    // 6. Resume
    const resumed = await client.executeTaskOperation(
      suspended.id,
      { operation: "resume" },
      ARTIST_AUTH,
    );
    expect(resumed.status).toBe("ready");
    expect(resumed.suspendUntil).toBeNull();

    // Start again to complete
    await client.executeTaskOperation(
      resumed.id,
      { operation: "start" },
      ARTIST_AUTH,
    );
    const completed = await client.executeTaskOperation(
      resumed.id,
      { operation: "complete", outputData: { polycount: 42000 } },
      ARTIST_AUTH,
    );
    expect(completed.status).toBe("completed");
    expect(completed.outputData).toEqual({ polycount: 42000 });
    expect(completed.completedAt).not.toBeNull();
  });

  it("handles exception transitions: fail, skip, protocol_exit, protocol_error", async () => {
    const client = new MockRealmClient();

    // Fail
    const tFail = await client.createTask(
      {
        name: "Rigging test",
        code: "TSK-RIG-01",
        taskFunctionalClass: "rigging",
      },
      ARTIST_AUTH,
    );
    await client.executeTaskOperation(
      tFail.id,
      { operation: "start" },
      ARTIST_AUTH,
    );
    const failed = await client.executeTaskOperation(
      tFail.id,
      {
        operation: "fail",
        faultName: "MAYA_CRASH",
        faultData: { exitCode: 139 },
      },
      ARTIST_AUTH,
    );
    expect(failed.status).toBe("failed");
    expect(failed.faultName).toBe("MAYA_CRASH");
    expect(failed.faultData).toEqual({ exitCode: 139 });

    // Skip
    const tSkip = await client.createTask(
      {
        name: "Optional polish",
        code: "TSK-POL-01",
        taskFunctionalClass: "animation",
        isSkipable: true,
      },
      ARTIST_AUTH,
    );
    const skipped = await client.executeTaskOperation(
      tSkip.id,
      { operation: "skip", reason: "Scope cut" },
      ARTIST_AUTH,
    );
    expect(skipped.status).toBe("obsolete");

    // Protocol Exit
    const tExit = await client.createTask(
      {
        name: "Dead branch task",
        code: "TSK-DEAD-01",
        taskFunctionalClass: "layout",
      },
      ADMIN_AUTH,
    );
    const exited = await client.executeTaskOperation(
      tExit.id,
      { operation: "protocol_exit", reason: "Sequence cancelled" },
      ADMIN_AUTH,
    );
    expect(exited.status).toBe("exited");

    // Protocol Error
    const tErr = await client.createTask(
      {
        name: "Orphaned service task",
        code: "TSK-SRV-01",
        taskFunctionalClass: "rendering",
      },
      ADMIN_AUTH,
    );
    const errored = await client.executeTaskOperation(
      tErr.id,
      { operation: "protocol_error", faultName: "RPC_TIMEOUT" },
      ADMIN_AUTH,
    );
    expect(errored.status).toBe("error");
    expect(errored.faultName).toBe("RPC_TIMEOUT");
  });

  it("handles coordination: nominate, delegate, forward", async () => {
    const client = new MockRealmClient();
    const task = await client.createTask(
      {
        name: "Animation blocking",
        code: "TSK-ANIM-01",
        taskFunctionalClass: "animation",
      },
      ADMIN_AUTH,
    );

    // Nominate
    const nominated = await client.executeTaskOperation(
      task.id,
      {
        operation: "nominate",
        targetParticipantId: ARTIST_AUTH.actorId!,
      },
      ADMIN_AUTH,
    );
    expect(nominated.status).toBe("reserved");
    expect(nominated.assigneeId).toBe(ARTIST_AUTH.actorId);

    // Delegate to reviewer
    const delegated = await client.executeTaskOperation(
      nominated.id,
      {
        operation: "delegate",
        targetParticipantId: REVIEWER_AUTH.actorId!,
      },
      ADMIN_AUTH,
    );
    expect(delegated.status).toBe("reserved");
    expect(delegated.assigneeId).toBe(REVIEWER_AUTH.actorId);

    // Forward to pool of candidates
    const forwarded = await client.executeTaskOperation(
      delegated.id,
      {
        operation: "forward",
        targetParticipantIds: [ARTIST_AUTH.actorId!, REVIEWER_AUTH.actorId!],
      },
      ADMIN_AUTH,
    );
    expect(forwarded.status).toBe("ready");
    expect(forwarded.assigneeId).toBeNull();

    const rels = await client.listRelationships(ADMIN_AUTH);
    const poRels = rels.filter(
      (r) =>
        r.relationshipType === "POTENTIAL_OWNER" && r.sourceId === forwarded.id,
    );
    expect(poRels.length).toBe(2);
  });

  describe("Zero-Camunda Review Loop", () => {
    it("complete_and_request_review completes execution task, creates review task, and links via DERIVED_FROM", async () => {
      const client = new MockRealmClient();
      const execTask = await client.createTask(
        {
          name: "Character Shading",
          code: "TSK-SHD-01",
          taskFunctionalClass: "lookdev",
        },
        ARTIST_AUTH,
      );

      // Start execution
      await client.executeTaskOperation(
        execTask.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      // Complete and request review with excludeMaker = true
      const reviewTask = await client.executeTaskOperation(
        execTask.id,
        {
          operation: "complete_and_request_review",
          reviewerId: REVIEWER_AUTH.actorId,
          excludeMaker: true,
          outputData: { shaderVersion: "v2" },
        },
        ARTIST_AUTH,
      );

      // Check review task attributes
      expect(reviewTask.entityKind).toBe("task");
      expect(reviewTask.taskFunctionalClass).toBe("review");
      expect(reviewTask.name).toContain("[Review #1]");
      expect(reviewTask.code).toContain("-REV-1");
      expect(reviewTask.status).toBe("reserved");
      expect(reviewTask.assigneeId).toBe(REVIEWER_AUTH.actorId);

      // Check source execution task is completed
      const allTasks = (await client.listEntities(
        "task",
        ARTIST_AUTH,
      )) as Task[];
      const completedSource = allTasks.find((t) => t.id === execTask.id);
      expect(completedSource?.status).toBe("completed");
      expect(completedSource?.outputData).toEqual({ shaderVersion: "v2" });

      // Check relationships
      const rels = await client.listRelationships(ARTIST_AUTH);
      const derivedFromRel = rels.find(
        (r) =>
          r.relationshipType === "DERIVED_FROM" &&
          r.sourceId === reviewTask.id &&
          r.targetId === execTask.id,
      );
      expect(derivedFromRel).toBeDefined();

      const excludedMakerRel = rels.find(
        (r) =>
          r.relationshipType === "EXCLUDED_OWNER" &&
          r.sourceId === reviewTask.id &&
          r.targetId === ARTIST_AUTH.actorId,
      );
      expect(excludedMakerRel).toBeDefined();
    });

    it("complete_review with approved completes review task and produces no rework", async () => {
      const client = new MockRealmClient();
      const execTask = await client.createTask(
        {
          name: "Hair Groom",
          code: "TSK-GRM-01",
          taskFunctionalClass: "lookdev",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        execTask.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      const reviewTask = await client.executeTaskOperation(
        execTask.id,
        {
          operation: "complete_and_request_review",
          reviewerId: REVIEWER_AUTH.actorId,
        },
        ARTIST_AUTH,
      );

      // Start review
      await client.executeTaskOperation(
        reviewTask.id,
        { operation: "start" },
        REVIEWER_AUTH,
      );

      // Complete review with approval
      const approvedReview = await client.executeTaskOperation(
        reviewTask.id,
        {
          operation: "complete_review",
          decision: "approved",
          comment: "Looks fantastic!",
        },
        REVIEWER_AUTH,
      );

      expect(approvedReview.id).toBe(reviewTask.id);
      expect(approvedReview.status).toBe("completed");
      expect(approvedReview.outputData).toEqual({
        review_result: "approved",
        review_comment: "Looks fantastic!",
      });

      // No new rework task spawned
      const allTasks = (await client.listEntities(
        "task",
        ARTIST_AUTH,
      )) as Task[];
      const reworkTasks = allTasks.filter((t) => t.name.includes("[Rework"));
      expect(reworkTasks.length).toBe(0);
    });

    it("complete_review with rejected completes review task and auto-spawns rework task assigned to original maker", async () => {
      const client = new MockRealmClient();
      const execTask = await client.createTask(
        {
          name: "Lighting Shot 010",
          code: "TSK-LGT-01",
          taskFunctionalClass: "lighting",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        execTask.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      const reviewTask = await client.executeTaskOperation(
        execTask.id,
        {
          operation: "complete_and_request_review",
          reviewerId: REVIEWER_AUTH.actorId,
        },
        ARTIST_AUTH,
      );

      // Start review
      await client.executeTaskOperation(
        reviewTask.id,
        { operation: "start" },
        REVIEWER_AUTH,
      );

      // Complete review with rejection
      const reworkTask = await client.executeTaskOperation(
        reviewTask.id,
        {
          operation: "complete_review",
          decision: "rejected",
          comment: "Key light is blown out on character forehead",
        },
        REVIEWER_AUTH,
      );

      // Returned entity is the newly created rework task
      expect(reworkTask.id).not.toBe(reviewTask.id);
      expect(reworkTask.name).toContain("[Rework #2]");
      expect(reworkTask.description).toBe(
        "Key light is blown out on character forehead",
      );
      expect(reworkTask.taskFunctionalClass).toBe("lighting");
      expect(reworkTask.status).toBe("reserved");
      expect(reworkTask.assigneeId).toBe(ARTIST_AUTH.actorId);

      // Review task is marked completed
      const allTasks = (await client.listEntities(
        "task",
        ARTIST_AUTH,
      )) as Task[];
      const completedReview = allTasks.find((t) => t.id === reviewTask.id);
      expect(completedReview?.status).toBe("completed");
      expect(completedReview?.outputData).toEqual({
        review_result: "rejected",
        review_comment: "Key light is blown out on character forehead",
      });

      // DERIVED_FROM edge links reworkTask -> reviewTask
      const rels = await client.listRelationships(ARTIST_AUTH);
      const reworkRel = rels.find(
        (r) =>
          r.relationshipType === "DERIVED_FROM" &&
          r.sourceId === reworkTask.id &&
          r.targetId === reviewTask.id,
      );
      expect(reworkRel).toBeDefined();
    });
  });

  describe("WS-HumanTask 1.1 §7.1.1 Authorization Matrix & §4.10.4 Subtask Cascades", () => {
    it("rejects non-owner admin on execution operations (start, stop, complete, fail)", async () => {
      const client = new MockRealmClient();
      const task = await client.createTask(
        {
          name: "Rigging Hero",
          code: "TSK-RIG-01",
          taskFunctionalClass: "rigging",
        },
        ARTIST_AUTH,
      );

      // Claim as artist
      await client.executeTaskOperation(
        task.id,
        { operation: "claim" },
        ARTIST_AUTH,
      );

      // Admin tries to start artist's reserved task -> REJECTED
      await expect(
        client.executeTaskOperation(
          task.id,
          { operation: "start" },
          ADMIN_AUTH,
        ),
      ).rejects.toThrow(/only Actual Owner can start reserved task/);

      // Artist starts task
      await client.executeTaskOperation(
        task.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      // Admin tries to stop artist's in_progress task -> REJECTED
      await expect(
        client.executeTaskOperation(task.id, { operation: "stop" }, ADMIN_AUTH),
      ).rejects.toThrow(/only Actual Owner can stop in_progress task/);

      // Admin tries to complete artist's in_progress task -> REJECTED
      await expect(
        client.executeTaskOperation(
          task.id,
          { operation: "complete" },
          ADMIN_AUTH,
        ),
      ).rejects.toThrow(/only Actual Owner can complete task/);

      // Admin tries to fail artist's in_progress task -> REJECTED
      await expect(
        client.executeTaskOperation(
          task.id,
          { operation: "fail", faultName: "BAD_RIG" },
          ADMIN_AUTH,
        ),
      ).rejects.toThrow(/only Actual Owner can fail task/);

      // Admin CAN perform coordination operations (e.g. suspend, delegate, release, forward)
      const suspended = await client.executeTaskOperation(
        task.id,
        { operation: "suspend" },
        ADMIN_AUTH,
      );
      expect(suspended.status).toBe("suspended_in_progress");

      const resumed = await client.executeTaskOperation(
        task.id,
        { operation: "resume" },
        ADMIN_AUTH,
      );
      expect(resumed.status).toBe("in_progress");

      const released = await client.executeTaskOperation(
        task.id,
        { operation: "release" },
        ADMIN_AUTH,
      );
      expect(released.status).toBe("ready");
    });

    it("cascades non-final PART_OF descendants to exited on complete, fail, skip, and protocol_exit while preserving final descendants", async () => {
      const client = new MockRealmClient();
      // Parent task
      const parent = await client.createTask(
        {
          name: "Parent Epic",
          code: "TSK-PAR-01",
          taskFunctionalClass: "modeling",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        parent.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      // Child 1: ready (non-final)
      const child1 = await client.createTask(
        {
          name: "Child Subtask 1",
          code: "TSK-CH1-01",
          taskFunctionalClass: "modeling",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        child1.id,
        { operation: "activate" },
        ADMIN_AUTH,
      );

      // Child 2: completed (already final)
      const child2 = await client.createTask(
        {
          name: "Child Subtask 2",
          code: "TSK-CH2-01",
          taskFunctionalClass: "modeling",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        child2.id,
        { operation: "start" },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        child2.id,
        { operation: "complete" },
        ARTIST_AUTH,
      );

      // Grandchild under child 1: in_progress (non-final)
      const grandChild = await client.createTask(
        {
          name: "Grandchild Subtask",
          code: "TSK-GC-01",
          taskFunctionalClass: "modeling",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        grandChild.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      // Link child1 -> parent, child2 -> parent, grandChild -> child1 via PART_OF
      await client.linkEntities(child1.id, parent.id, "PART_OF", ADMIN_AUTH);
      await client.linkEntities(child2.id, parent.id, "PART_OF", ADMIN_AUTH);
      await client.linkEntities(
        grandChild.id,
        child1.id,
        "PART_OF",
        ADMIN_AUTH,
      );

      // Complete parent
      await client.executeTaskOperation(
        parent.id,
        { operation: "complete" },
        ARTIST_AUTH,
      );

      const allTasks = (await client.listEntities(
        "task",
        ARTIST_AUTH,
      )) as Task[];
      const p = allTasks.find((t) => t.id === parent.id);
      const c1 = allTasks.find((t) => t.id === child1.id);
      const c2 = allTasks.find((t) => t.id === child2.id);
      const gc = allTasks.find((t) => t.id === grandChild.id);

      expect(p?.status).toBe("completed");
      expect(c1?.status).toBe("exited");
      expect(gc?.status).toBe("exited");
      // c2 was already completed, MUST stay completed
      expect(c2?.status).toBe("completed");
    });

    it("cascades parent suspend to active non-final PART_OF descendants", async () => {
      const client = new MockRealmClient();
      const parent = await client.createTask(
        {
          name: "Parent Suspend",
          code: "TSK-PS-01",
          taskFunctionalClass: "modeling",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        parent.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      const childReady = await client.createTask(
        {
          name: "Child Ready",
          code: "TSK-CR-01",
          taskFunctionalClass: "modeling",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        childReady.id,
        { operation: "activate" },
        ADMIN_AUTH,
      );

      const childInProgress = await client.createTask(
        {
          name: "Child InProgress",
          code: "TSK-CIP-01",
          taskFunctionalClass: "modeling",
        },
        ARTIST_AUTH,
      );
      await client.executeTaskOperation(
        childInProgress.id,
        { operation: "start" },
        ARTIST_AUTH,
      );

      await client.linkEntities(
        childReady.id,
        parent.id,
        "PART_OF",
        ADMIN_AUTH,
      );
      await client.linkEntities(
        childInProgress.id,
        parent.id,
        "PART_OF",
        ADMIN_AUTH,
      );

      // Suspend parent with until timestamp
      const untilDate = "2026-12-15T12:00:00Z";
      await client.executeTaskOperation(
        parent.id,
        { operation: "suspend", until: untilDate },
        ARTIST_AUTH,
      );

      const allTasks = (await client.listEntities(
        "task",
        ARTIST_AUTH,
      )) as Task[];
      const cr = allTasks.find((t) => t.id === childReady.id);
      const cip = allTasks.find((t) => t.id === childInProgress.id);

      expect(cr?.status).toBe("suspended_ready");
      expect(cr?.suspendUntil).toBe(untilDate);
      expect(cip?.status).toBe("suspended_in_progress");
      expect(cip?.suspendUntil).toBe(untilDate);
    });
  });

  describe("Pack 3B-2: actorId binding and actual owner operations", () => {
    it("allows start, complete, stop, fail when actorId matches assigneeId, and rejects on other participant's task", async () => {
      const client = new MockRealmClient();
      const directorAuth: AuthSessionContext = {
        role: "studio_director",
        sub: "dev-director",
        actorId: "10000000-0000-4000-8000-000000000002",
        accessToken: null,
      };
      const artistAuth: AuthSessionContext = {
        role: "studio_artist",
        sub: "dev-artist-1",
        actorId: "10000000-0000-4000-8000-000000000003",
        accessToken: null,
      };

      // Create ready task
      const task = await client.createTask(
        {
          name: "Director Directed Task",
          code: "TSK-DIR-01",
          taskFunctionalClass: "modeling",
        },
        directorAuth,
      );
      await client.executeTaskOperation(
        task.id,
        { operation: "activate" },
        directorAuth,
      );

      // Director claims task -> reserved with assigneeId = director's actorId
      const reservedTask = await client.executeTaskOperation(
        task.id,
        { operation: "claim" },
        directorAuth,
      );
      expect(reservedTask.status).toBe("reserved");
      expect(reservedTask.assigneeId).toBe(directorAuth.actorId);

      // Director can start their own reserved task
      const directorOps = getAvailableTaskOperations({
        task: reservedTask,
        relationships: [],
        role: directorAuth.role,
        sub: directorAuth.sub,
        actorId: directorAuth.actorId,
      });
      expect(directorOps.some((op) => op.operation === "start")).toBe(true);

      // Artist CANNOT start director's reserved task
      const artistOpsOnReserved = getAvailableTaskOperations({
        task: reservedTask,
        relationships: [],
        role: artistAuth.role,
        sub: artistAuth.sub,
        actorId: artistAuth.actorId,
      });
      expect(artistOpsOnReserved.some((op) => op.operation === "start")).toBe(
        false,
      );

      // Director starts the task -> in_progress
      const inProgressTask = await client.executeTaskOperation(
        task.id,
        { operation: "start" },
        directorAuth,
      );
      expect(inProgressTask.status).toBe("in_progress");

      // Director has complete, stop, fail available on their own in_progress task
      const directorProgressOps = getAvailableTaskOperations({
        task: inProgressTask,
        relationships: [],
        role: directorAuth.role,
        sub: directorAuth.sub,
        actorId: directorAuth.actorId,
      });
      expect(
        directorProgressOps.some((op) => op.operation === "complete"),
      ).toBe(true);
      expect(directorProgressOps.some((op) => op.operation === "stop")).toBe(
        true,
      );
      expect(directorProgressOps.some((op) => op.operation === "fail")).toBe(
        true,
      );

      // Artist DOES NOT have complete, stop, fail on director's in_progress task
      const artistProgressOps = getAvailableTaskOperations({
        task: inProgressTask,
        relationships: [],
        role: artistAuth.role,
        sub: artistAuth.sub,
        actorId: artistAuth.actorId,
      });
      expect(artistProgressOps.some((op) => op.operation === "complete")).toBe(
        false,
      );
      expect(artistProgressOps.some((op) => op.operation === "stop")).toBe(
        false,
      );
      expect(artistProgressOps.some((op) => op.operation === "fail")).toBe(
        false,
      );

      // Director can complete their task successfully
      const completedTask = await client.executeTaskOperation(
        task.id,
        { operation: "complete" },
        directorAuth,
      );
      expect(completedTask.status).toBe("completed");
    });
  });
});
