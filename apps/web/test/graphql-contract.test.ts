import { readFileSync } from "node:fs";
import path from "node:path";
import { buildSchema, parse, validate } from "graphql";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type AuthSessionContext,
  GraphqlRealmClient,
} from "../src/domain/client";

const SCHEMA_PATH = path.resolve(
  import.meta.dirname,
  "../../api/schema.graphql",
);

const TEST_AUTH: AuthSessionContext = {
  role: "studio_director",
  sub: "contract-test",
  actorId: null,
  accessToken: null,
};

describe("GraphqlRealmClient <-> PostGraphile schema.graphql contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("validates all core queries and mutations emitted by GraphqlRealmClient against schema.graphql", async () => {
    const schemaSdl = readFileSync(SCHEMA_PATH, "utf8");
    const schema = buildSchema(schemaSdl);

    const capturedDocs: Array<{ name: string; query: string }> = [];

    const mockFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          query?: string;
        };
        const query = body.query ?? "";
        const opMatch = /(?:query|mutation)\s+(\w+)/.exec(query);
        capturedDocs.push({
          name: opMatch?.[1] ?? "AnonymousOperation",
          query,
        });

        return new Response(
          JSON.stringify({
            data: {
              v1AssetsList: [{ id: "00000000-0000-4000-8000-000000000001" }],
              v1TasksList: [],
              v1ContextsList: [],
              v1ParticipantsList: [],
              v1DistributionChannelsList: [],
              v1DocumentsList: [],
              v1RelationshipsList: [],
              v1ProvActivitiesList: [],
              getEntityNeighborhoodList: [],
              createAsset: { result: {} },
              createTask: { result: {} },
              createContext: { result: {} },
              createDocument: { result: {} },
              updateAsset: { result: {} },
              updateTask: { result: {} },
              updateContext: { result: {} },
              updateDocumentContent: { result: {} },
              moveTask: { result: {} },
              moveDocument: { result: {} },
              syncDocumentMentions: { clientMutationId: "1" },
              promoteEntityNotesToDocument: { result: {} },
              setEntityArchived: { result: {} },
              setEntityExternalLinks: { result: {} },
              softDeleteEntity: { result: true },
              softDeleteEntities: {
                result: {
                  batch_id: "00000000-0000-4000-8000-000000000001",
                  requested_count: 1,
                  deleted_count: 1,
                  deleted_ids: ["00000000-0000-4000-8000-000000000001"],
                  root_ids: ["00000000-0000-4000-8000-000000000001"],
                },
              },
              restoreEntity: {
                result: {
                  restored_count: 1,
                  restored_ids: ["00000000-0000-4000-8000-000000000001"],
                  detached_from_deleted_parent: false,
                },
              },
              restoreEntities: {
                result: {
                  restored_count: 1,
                  restored_ids: ["00000000-0000-4000-8000-000000000001"],
                  detached_from_deleted_parent: false,
                },
              },
              listTrashEntitiesList: [],
              purgeEntity: {
                result: {
                  purged_ids: ["00000000-0000-4000-8000-000000000001"],
                  purged_count: 1,
                },
              },
              transitionEntityStatus: { result: {} },
              linkEntities: { result: {} },
              unlinkEntities: { result: true },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    );

    vi.stubGlobal("fetch", mockFetch);

    const client = new GraphqlRealmClient("http://localhost:4100");
    const dummyId = "00000000-0000-4000-8000-000000000001";

    await client.listEntities("asset", TEST_AUTH);
    await client.listEntities("task", TEST_AUTH);
    await client.listEntities("context", TEST_AUTH);
    await client.listEntities("participant", TEST_AUTH);
    await client.listEntities("distribution_channel", TEST_AUTH);
    await client.listEntities("document", TEST_AUTH);
    await client.listDocuments(null, TEST_AUTH);
    await client.createDocument({ name: "Doc 1", docType: "page" }, TEST_AUTH);
    await client.updateDocumentContent(
      dummyId,
      { name: "Doc 1b", contentMd: "Updated" },
      TEST_AUTH,
    );
    await client.moveDocument(dummyId, null, 10, TEST_AUTH);
    await client.syncDocumentMentions(dummyId, [dummyId], TEST_AUTH);
    await client.promoteEntityNotesToDocument(dummyId, TEST_AUTH);
    await client.createAsset(
      { code: "AST-1", name: "Asset 1", assetType: "character" },
      TEST_AUTH,
    );
    await client.createTask(
      {
        code: "TSK-1",
        name: "Task 1",
        taskType: "modeling",
        parentTaskId: dummyId,
        deferUntil: "2026-12-10T09:00:00.000Z",
        plannedAt: "2026-12-12T09:00:00.000Z",
        taskKind: "milestone",
      },
      TEST_AUTH,
    );
    await client.createContext(
      { code: "CTX-1", name: "Context 1", contextType: "project" },
      TEST_AUTH,
    );
    await client.updateEntity(
      { id: dummyId, entityKind: "asset", name: "Asset 1b" },
      TEST_AUTH,
    );
    await client.updateEntity(
      {
        id: dummyId,
        entityKind: "task",
        name: "Task 1b",
        taskType: "animation",
        deferUntil: "2026-12-10T09:00:00.000Z",
        plannedAt: "2026-12-12T09:00:00.000Z",
        taskKind: "service_task",
        clearDeferUntil: false,
        clearPlannedAt: false,
        clearDueAt: true,
        clearEstimatedHours: false,
      },
      TEST_AUTH,
    );
    await client.updateEntity(
      { id: dummyId, entityKind: "context", name: "Context 1b" },
      TEST_AUTH,
    );
    await client.moveTask(dummyId, dummyId, 500, TEST_AUTH);
    await client.setEntityArchived(dummyId, true, TEST_AUTH);
    await client.setEntityExternalLinks(
      dummyId,
      [{ id: "ext-1", url: "https://notion.so/test", label: "Notion" }],
      TEST_AUTH,
    );
    await client.deleteEntity(dummyId, TEST_AUTH);
    const delRes = await client.softDeleteEntities([dummyId], TEST_AUTH);
    expect(delRes.deletedEntityIds.length).toBeGreaterThan(0);
    expect(delRes.totalDeletedCount).toBe(1);

    const restoreSingleRes = await client.restoreEntity(
      dummyId,
      false,
      TEST_AUTH,
    );
    expect(restoreSingleRes.restoredEntityIds.length).toBeGreaterThan(0);
    expect(restoreSingleRes.restoredCount).toBe(1);

    const restoreBatchRes = await client.restoreEntities(
      [dummyId],
      true,
      TEST_AUTH,
    );
    expect(restoreBatchRes.restoredEntityIds.length).toBeGreaterThan(0);
    expect(restoreBatchRes.restoredCount).toBe(1);

    const trashList = await client.listTrashEntities(null, 50, 0, TEST_AUTH);
    expect(Array.isArray(trashList)).toBe(true);

    const purgeRes = await client.purgeEntity(dummyId, TEST_AUTH);
    expect(purgeRes.purgedCount).toBeGreaterThan(0);
    expect(purgeRes.purgedIds.length).toBeGreaterThan(0);
    await client.transitionEntityStatus(
      dummyId,
      "in_progress",
      "contract test",
      TEST_AUTH,
    );
    await client.listRelationships(TEST_AUTH);
    await client.linkEntities(dummyId, dummyId, "DEPENDS_ON", TEST_AUTH);
    await client.unlinkEntities(dummyId, TEST_AUTH);
    await client.getEntityNeighborhood(dummyId, 2, null, TEST_AUTH);
    await client.listProvActivities(dummyId, TEST_AUTH);
    await client.listStatusTransitions(TEST_AUTH);

    expect(capturedDocs.length).toBeGreaterThanOrEqual(18);

    for (const doc of capturedDocs) {
      const errors = validate(schema, parse(doc.query));
      expect(
        errors,
        `GraphQL validation failed for ${doc.name}: ${errors.map((e) => e.message).join("; ")}`,
      ).toEqual([]);
    }
  });
});
