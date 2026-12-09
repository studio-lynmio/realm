import { describe, expect, it } from "vitest";
import type { AuthSessionContext, RealmDataClient } from "../src/domain/client";
import { MockRealmClient } from "../src/domain/clients/mockClient";
import { FIXTURE_PARTICIPANTS, FIXTURE_TASKS } from "../src/domain/fixtures";
import { getAvailableTaskOperations } from "../src/domain/stateMachine";
import type { Task } from "../src/domain/types";

describe("Current Participant & ActorId Alignment", () => {
  const client: RealmDataClient = new MockRealmClient();

  it("resolves current participant using getCurrentParticipant on MockRealmClient", async () => {
    // 1. studio_anon returns null
    const anonAuth: AuthSessionContext = {
      role: "studio_anon",
      sub: null,
      actorId: null,
      accessToken: null,
    };
    const anonParticipant = await client.getCurrentParticipant!(anonAuth);
    expect(anonParticipant).toBeNull();

    // 2. studio_artist with actorId = null resolves by role
    const artistDevAuth: AuthSessionContext = {
      role: "studio_artist",
      sub: "dev-artist-1",
      actorId: null,
      accessToken: null,
    };
    const artistParticipant =
      await client.getCurrentParticipant!(artistDevAuth);
    expect(artistParticipant).not.toBeNull();
    expect(artistParticipant?.roleTier).toBe("studio_artist");
    expect(artistParticipant?.id).toBe(FIXTURE_PARTICIPANTS[2]?.id);

    // 3. studio_director with actorId = null resolves by role
    const directorDevAuth: AuthSessionContext = {
      role: "studio_director",
      sub: "dev-director",
      actorId: null,
      accessToken: null,
    };
    const directorParticipant =
      await client.getCurrentParticipant!(directorDevAuth);
    expect(directorParticipant).not.toBeNull();
    expect(directorParticipant?.roleTier).toBe("studio_director");
    expect(directorParticipant?.id).toBe(FIXTURE_PARTICIPANTS[1]?.id);

    // 4. studio_admin with actorId = null resolves by role
    const adminDevAuth: AuthSessionContext = {
      role: "studio_admin",
      sub: "dev-admin",
      actorId: null,
      accessToken: null,
    };
    const adminParticipant = await client.getCurrentParticipant!(adminDevAuth);
    expect(adminParticipant).not.toBeNull();
    expect(adminParticipant?.roleTier).toBe("studio_admin");
    expect(adminParticipant?.id).toBe(FIXTURE_PARTICIPANTS[0]?.id);

    // 5. Explicit actorId lookup is respected
    const customAuth: AuthSessionContext = {
      role: "studio_artist",
      sub: "custom-user",
      actorId: FIXTURE_PARTICIPANTS[0]?.id ?? null,
      accessToken: null,
    };
    const resolvedCustom = await client.getCurrentParticipant!(customAuth);
    expect(resolvedCustom?.id).toBe(FIXTURE_PARTICIPANTS[0]?.id);
  });

  it("unlocks Actual Owner operations when currentParticipant.id === task.assigneeId", async () => {
    const artistAuth: AuthSessionContext = {
      role: "studio_artist",
      sub: "dev-artist-1",
      actorId: null,
      accessToken: null,
    };
    const participant = await client.getCurrentParticipant!(artistAuth);
    expect(participant).toBeDefined();
    const effectiveActorId = participant!.id;

    // Task owned by this participant in reserved state
    const baseTask = FIXTURE_TASKS[0]!;
    const ownedReservedTask: Task = {
      ...baseTask,
      id: "task-reserved-1",
      code: "TSK-RES-1",
      name: "Reserved Task",
      status: "reserved",
      assigneeId: effectiveActorId,
    };

    const ownerOps = getAvailableTaskOperations({
      task: ownedReservedTask,
      role: artistAuth.role,
      actorId: effectiveActorId,
      sub: artistAuth.sub,
      relationships: [],
    });
    // Actual owner can start, release
    const opNames = ownerOps.map((op) => op.operation);
    expect(opNames).toContain("start");
    expect(opNames).toContain("release");

    // Task in_progress owned by this participant
    const ownedInProgressTask: Task = {
      ...ownedReservedTask,
      status: "in_progress",
    };
    const inProgressOps = getAvailableTaskOperations({
      task: ownedInProgressTask,
      role: artistAuth.role,
      actorId: effectiveActorId,
      sub: artistAuth.sub,
      relationships: [],
    });
    const inProgressOpNames = inProgressOps.map((op) => op.operation);
    expect(inProgressOpNames).toContain("stop");
    expect(inProgressOpNames).toContain("complete");
    expect(inProgressOpNames).toContain("fail");

    // If actorId is null, Actual Owner operations are unavailable
    const unauthenticatedOps = getAvailableTaskOperations({
      task: ownedInProgressTask,
      role: artistAuth.role,
      actorId: null,
      sub: artistAuth.sub,
      relationships: [],
    });
    const unauthOpNames = unauthenticatedOps.map((op) => op.operation);
    expect(unauthOpNames).not.toContain("stop");
    expect(unauthOpNames).not.toContain("complete");
    expect(unauthOpNames).not.toContain("fail");
  });
});
