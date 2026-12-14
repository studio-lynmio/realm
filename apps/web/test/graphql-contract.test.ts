import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildSchema,
  isInputObjectType,
  isObjectType,
  parse,
  validate,
} from "graphql";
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
              taskActivate: { result: {} },
              taskNominate: { result: {} },
              taskClaim: { result: {} },
              taskStart: { result: {} },
              taskStop: { result: {} },
              taskRelease: { result: {} },
              taskSuspend: { result: {} },
              taskResume: { result: {} },
              taskComplete: { result: {} },
              taskFail: { result: {} },
              taskSkip: { result: {} },
              taskDelegate: { result: {} },
              taskForward: { result: {} },
              taskProtocolExit: { result: {} },
              taskProtocolError: { result: {} },
              taskCompleteAndRequestReview: { result: {} },
              taskCompleteReview: { result: {} },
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
        hasTaskFunctionalClass: "https://lynmio.com/ontology/create_set",
        parentTaskId: dummyId,
        deferUntil: "2026-12-10T09:00:00.000Z",
        plannedAt: "2026-12-12T09:00:00.000Z",
        hasTaskType: "https://lynmio.com/ontology/milestone",
      },
      TEST_AUTH,
    );
    await client.createTask(
      {
        code: "TSK-SVC-1",
        name: "Service Task 1",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/conform_finish",
        hasTaskType: "https://lynmio.com/ontology/service_task",
        hasServiceTaskImplementation: "https://lynmio.com/ontology/http",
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
        hasTaskFunctionalClass: "https://lynmio.com/ontology/perform_scene",
        deferUntil: "2026-12-10T09:00:00.000Z",
        plannedAt: "2026-12-12T09:00:00.000Z",
        hasTaskType: "https://lynmio.com/ontology/service_task",
        hasServiceTaskImplementation: "https://lynmio.com/ontology/mail",
        clearHasServiceTaskImplementation: false,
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
    await client.listTaskTransitionRules(TEST_AUTH);
    await client.listSkosConcepts();
    await client.listValidationSchemas();
    await client.getTaskAvailableOperations(dummyId, TEST_AUTH);

    // WS-HumanTask 1.1 operations
    await client.executeTaskOperation(
      dummyId,
      { operation: "activate" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "nominate", potentialOwnerIds: [dummyId] },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "claim" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "start" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "stop" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "release" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "suspend" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "suspend_until", until: "2026-12-10T12:00:00Z" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "resume" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "complete", outputData: { ok: true } },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      {
        operation: "fail",
        faultName: "RenderCrash",
        faultData: { exitCode: 1 },
      },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "skip", reason: "redundant" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "delegate", actualOwnerId: dummyId },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "forward", potentialOwnerIds: [dummyId] },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "exit", reason: "cancelled by orchestrator" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      {
        operation: "complete_and_request_review",
        outputData: {},
        reviewerId: dummyId,
        excludeMaker: false,
      },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "approve_review", comment: "LGTM" },
      TEST_AUTH,
    );
    await client.executeTaskOperation(
      dummyId,
      { operation: "reject_review", comment: "Fix lighting" },
      TEST_AUTH,
    );

    expect(capturedDocs.length).toBeGreaterThanOrEqual(20);

    for (const doc of capturedDocs) {
      const errors = validate(schema, parse(doc.query));
      expect(
        errors,
        `GraphQL validation failed for ${doc.name}: ${errors.map((e) => e.message).join("; ")}`,
      ).toEqual([]);
    }
  });

  it("exposes all 17 WS-HumanTask 1.1 mutations, input types, and V1Task fields in schema.graphql", () => {
    const schemaSdl = readFileSync(SCHEMA_PATH, "utf8");
    const schema = buildSchema(schemaSdl);

    // Verify V1Task fields (5 WS-HT fields)
    const v1Task = schema.getType("V1Task");
    expect(v1Task).toBeDefined();
    if (isObjectType(v1Task)) {
      const taskFields = v1Task.getFields();
      expect(taskFields.isSkipable).toBeDefined();
      expect(taskFields.suspendUntil).toBeDefined();
      expect(taskFields.outputData).toBeDefined();
      expect(taskFields.faultName).toBeDefined();
      expect(taskFields.faultData).toBeDefined();
      expect(taskFields.hasTaskFunctionalClass).toBeDefined();
      expect(taskFields.hasTaskType).toBeDefined();
      expect(taskFields.hasServiceTaskImplementation).toBeDefined();
      expect(taskFields.taskFunctionalClass).toBeUndefined();
      expect(taskFields.taskStructuralClass).toBeUndefined();
      expect(taskFields.serviceConnectorType).toBeUndefined();
    }

    // Verify canonical WS-HumanTask mutations (and absence of dropped legacy protocol RPCs)
    const mutationType = schema.getMutationType();
    expect(mutationType).toBeDefined();
    if (isObjectType(mutationType)) {
      const mutFields = mutationType.getFields();
      const requiredMutations = [
        "taskActivate",
        "taskNominate",
        "taskClaim",
        "taskStart",
        "taskStop",
        "taskRelease",
        "taskSuspend",
        "taskResume",
        "taskComplete",
        "taskFail",
        "taskSkip",
        "taskDelegate",
        "taskForward",
        "taskExit",
        "taskError",
        "taskCompleteAndRequestReview",
        "taskCompleteReview",
        "taskExecuteOperation",
      ];
      for (const m of requiredMutations) {
        expect(mutFields[m], `Missing mutation: ${m}`).toBeDefined();
      }
      expect(mutFields.taskProtocolExit).toBeUndefined();
      expect(mutFields.taskProtocolError).toBeUndefined();
    }

    // Verify key input types and fields
    const reviewReqInput = schema.getType("TaskCompleteAndRequestReviewInput");
    expect(reviewReqInput).toBeDefined();
    if (isInputObjectType(reviewReqInput)) {
      const inFields = reviewReqInput.getFields();
      expect(inFields.pTaskId).toBeDefined();
      expect(inFields.pReviewerId).toBeDefined();
      expect(inFields.pExcludeMaker).toBeDefined();
      expect(inFields.pOutputData).toBeDefined();
    }

    const reviewCompleteInput = schema.getType("TaskCompleteReviewInput");
    expect(reviewCompleteInput).toBeDefined();
    if (isInputObjectType(reviewCompleteInput)) {
      const inFields = reviewCompleteInput.getFields();
      expect(inFields.pReviewTaskId).toBeDefined();
      expect(inFields.pDecision).toBeDefined();
      expect(inFields.pComment).toBeDefined();
    }

    const delegateInput = schema.getType("TaskDelegateInput");
    expect(delegateInput).toBeDefined();
    if (isInputObjectType(delegateInput)) {
      const inFields = delegateInput.getFields();
      expect(inFields.pTaskId).toBeDefined();
      expect(inFields.pTargetParticipantId).toBeDefined();
    }

    const forwardInput = schema.getType("TaskForwardInput");
    expect(forwardInput).toBeDefined();
    if (isInputObjectType(forwardInput)) {
      const inFields = forwardInput.getFields();
      expect(inFields.pTaskId).toBeDefined();
      expect(inFields.pTargetParticipantIds).toBeDefined();
    }
  });

  it("executes getMyPreferences and upsertMyPreferences with proper query shapes", async () => {
    const captured: Array<{ query: string; variables: unknown }> = [];

    const mockFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          query?: string;
          variables?: unknown;
        };
        captured.push({
          query: body.query ?? "",
          variables: body.variables,
        });

        if (body.query?.includes("GetMyPreferences")) {
          return new Response(
            JSON.stringify({
              data: {
                getMyPreferences: {
                  preferences: {
                    accentColor: "blue",
                    showTaskOperationTooltips: false,
                  },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        if (body.query?.includes("UpsertMyPreferences")) {
          return new Response(
            JSON.stringify({
              data: {
                upsertMyPreferences: {
                  preferences: { accentColor: "emerald" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        return new Response(JSON.stringify({ data: {} }), { status: 200 });
      },
    );

    vi.stubGlobal("fetch", mockFetch);

    const client = new GraphqlRealmClient("http://localhost:4100");
    const prefs = await client.getMyPreferences(TEST_AUTH);
    expect(prefs).toEqual({
      accentColor: "blue",
      showTaskOperationTooltips: false,
    });
    expect(captured[0]?.query).toContain("query GetMyPreferences");

    const updated = await client.upsertMyPreferences(
      { accentColor: "emerald" },
      TEST_AUTH,
    );
    expect(updated).toEqual({ accentColor: "emerald" });
    expect(captured[1]?.query).toContain("mutation UpsertMyPreferences");
    expect(captured[1]?.variables).toEqual({
      input: { pPrefs: { accentColor: "emerald" } },
    });
  });
});
