import { afterEach, describe, expect, it, vi } from "vitest";
import {
  archiveWorkflowDefinition,
  cancelWorkflowInstance,
  createWorkflowDefinition,
  getWorkflowTaskBindingByRealmTaskId,
  listWorkflowDefinitions,
  listWorkflowInstances,
  publishWorkflowDefinition,
  signalWorkflowInstance,
  startWorkflowInstance,
  validateWorkflowDefinition,
  WorkflowClient,
} from "../src/domain/bpmn/workflowClient";
import type { AuthSessionContext } from "../src/domain/clients/clientTypes";

describe("WorkflowClient & domain/bpmn/workflowClient", () => {
  const originalFetch = globalThis.fetch;

  const sampleAuth: AuthSessionContext = {
    role: "studio_director",
    sub: "usr_dir_1",
    actorId: "usr_dir_1",
    accessToken: "test_token_123",
  };

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe("GraphQL Operations", () => {
    it("listWorkflowDefinitions queries definitions and normalizes fields", async () => {
      const mockDefinitions = [
        {
          rowId: "def-1111",
          key: "avatar_autofit",
          version: 1,
          name: "Avatar Auto-Fit",
          description: "MD custom avatar workflow",
          bpmnXml: "<bpmn:definitions />",
          status: "published",
          createdBy: "usr_admin",
          createdAt: "2026-12-10T00:00:00Z",
          updatedAt: "2026-12-10T01:00:00Z",
        },
      ];

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            v1WorkflowDefinitionsList: mockDefinitions,
          },
        }),
      });

      const result = await listWorkflowDefinitions(sampleAuth);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: "def-1111",
        key: "avatar_autofit",
        bpmnProcessId: "avatar_autofit",
        version: 1,
        name: "Avatar Auto-Fit",
        description: "MD custom avatar workflow",
        bpmnXml: "<bpmn:definitions />",
        status: "published",
        createdBy: "usr_admin",
        createdAt: "2026-12-10T00:00:00Z",
        updatedAt: "2026-12-10T01:00:00Z",
      });

      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/graphql",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer test_token_123",
            "Content-Type": "application/json",
          }),
        }),
      );
    });

    it("createWorkflowDefinition invokes mutation with input", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            createWorkflowDefinition: {
              result: {
                rowId: "def-2222",
                key: "asset_ingest",
                version: 1,
                name: "Asset Ingest",
                description: null,
                bpmnXml: "<xml />",
                status: "draft",
                createdBy: "usr_dir_1",
                createdAt: "2026-12-10T00:00:00Z",
                updatedAt: "2026-12-10T00:00:00Z",
              },
            },
          },
        }),
      });

      const result = await createWorkflowDefinition(
        {
          key: "asset_ingest",
          name: "Asset Ingest",
          bpmnXml: "<xml />",
        },
        sampleAuth,
      );

      expect(result.id).toBe("def-2222");
      expect(result.status).toBe("draft");

      const calledBody = JSON.parse(
        (globalThis.fetch as any).mock.calls[0][1].body,
      );
      expect(calledBody.variables.input).toEqual({
        pKey: "asset_ingest",
        pName: "Asset Ingest",
        pDescription: null,
        pBpmnXml: "<xml />",
      });
    });

    it("publishWorkflowDefinition and archiveWorkflowDefinition execute RPC mutations", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            publishWorkflowDefinition: {
              result: {
                rowId: "def-3333",
                key: "k",
                version: 1,
                name: "N",
                bpmnXml: "<xml />",
                status: "published",
                createdAt: "2026-12-10T00:00:00Z",
                updatedAt: "2026-12-10T00:00:00Z",
              },
            },
          },
        }),
      });

      const published = await publishWorkflowDefinition("def-3333", sampleAuth);
      expect(published.status).toBe("published");

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            archiveWorkflowDefinition: {
              result: {
                rowId: "def-3333",
                key: "k",
                version: 1,
                name: "N",
                bpmnXml: "<xml />",
                status: "archived",
                createdAt: "2026-12-10T00:00:00Z",
                updatedAt: "2026-12-10T00:00:00Z",
              },
            },
          },
        }),
      });

      const archived = await archiveWorkflowDefinition("def-3333", sampleAuth);
      expect(archived.status).toBe("archived");
    });

    it("listWorkflowInstances queries instances with executionSummary and errorDetail", async () => {
      const mockInstances = [
        {
          rowId: "inst-111",
          definitionId: "def-1111",
          contextId: null,
          subjectEntityId: null,
          status: "running",
          executionSummary: {
            completedElementIds: ["Start_1"],
            activeElementIds: ["User_1"],
            waitingElementIds: [],
            erroredElementIds: [],
            loopCounts: { geometry: 1 },
          },
          errorDetail: null,
          lockVersion: 2,
          startedBy: "usr_dir_1",
          startedAt: "2026-12-10T02:00:00Z",
          completedAt: null,
        },
      ];

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            v1WorkflowInstancesList: mockInstances,
          },
        }),
      });

      const instances = await listWorkflowInstances(sampleAuth, {
        status: "running",
      });
      expect(instances).toHaveLength(1);
      expect(instances[0]?.id).toBe("inst-111");
      expect(instances[0]?.executionSummary?.loopCounts.geometry).toBe(1);

      const calledBody = JSON.parse(
        (globalThis.fetch as any).mock.calls[0][1].body,
      );
      expect(calledBody.variables.condition).toEqual({
        definitionId: undefined,
        contextId: undefined,
        subjectEntityId: undefined,
        status: "running",
      });
    });

    it("getWorkflowTaskBindingByRealmTaskId queries binding by realmTaskId", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            v1WorkflowTaskBindingsList: [
              {
                rowId: "bind-111",
                instanceId: "inst-111",
                spiffTaskId: "spiff-task-1",
                bpmnElementId: "User_CleanUpAndSimplify",
                realmTaskId: "realm-task-999",
                formSchema: {
                  type: "object",
                  properties: { working_now: { type: "boolean" } },
                },
                bindingStatus: "active",
              },
            ],
          },
        }),
      });

      const binding = await getWorkflowTaskBindingByRealmTaskId(
        "realm-task-999",
        sampleAuth,
      );
      expect(binding).toBeDefined();
      expect(binding?.id).toBe("bind-111");
      expect(binding?.bpmnElementId).toBe("User_CleanUpAndSimplify");
      expect(binding?.formSchema).toEqual({
        type: "object",
        properties: { working_now: { type: "boolean" } },
      });
    });
  });

  describe("Hono /ext/workflows/* Proxy Operations", () => {
    it("validateWorkflowDefinition calls POST /ext/workflows/definitions/:id/validate", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          valid: true,
        }),
      });

      const res = await validateWorkflowDefinition(
        "def-1111",
        "<bpmn:definitions />",
        sampleAuth,
      );
      expect(res.valid).toBe(true);

      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/ext/workflows/definitions/def-1111/validate",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ bpmn_xml: "<bpmn:definitions />" }),
        }),
      );
    });

    it("startWorkflowInstance calls POST /ext/workflows/instances with snake_case mapping", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          instanceId: "inst-created-123",
          status: "running",
        }),
      });

      const res = await startWorkflowInstance(
        {
          definitionId: "def-1111",
          contextId: "ctx-1",
          subjectEntityId: "subj-1",
          initialData: { custom_param: 42 },
        },
        sampleAuth,
      );

      expect(res.instanceId).toBe("inst-created-123");
      expect(res.status).toBe("running");

      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/ext/workflows/instances",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            definition_id: "def-1111",
            context_id: "ctx-1",
            subject_entity_id: "subj-1",
            initial_data: { custom_param: 42 },
          }),
        }),
      );
    });

    it("cancelWorkflowInstance calls POST /ext/workflows/instances/:id/cancel", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          instanceId: "inst-111",
          status: "cancelled",
        }),
      });

      const res = await cancelWorkflowInstance("inst-111", sampleAuth);
      expect(res.status).toBe("cancelled");

      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/ext/workflows/instances/inst-111/cancel",
        expect.objectContaining({
          method: "POST",
          body: "{}",
        }),
      );
    });

    it("signalWorkflowInstance calls POST /ext/workflows/instances/:id/signal", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          instanceId: "inst-111",
          status: "running",
        }),
      });

      const res = await signalWorkflowInstance(
        "inst-111",
        "review_approved",
        { score: 10 },
        sampleAuth,
      );
      expect(res.status).toBe("running");

      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/ext/workflows/instances/inst-111/signal",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            signal_name: "review_approved",
            payload: { score: 10 },
          }),
        }),
      );
    });

    it("WorkflowClient class wraps operations and passes custom baseUrl", async () => {
      const client = new WorkflowClient("https://api.realm.local");

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          instanceId: "inst-class-1",
          status: "cancelled",
        }),
      });

      const res = await client.cancelWorkflowInstance(
        "inst-class-1",
        sampleAuth,
      );
      expect(res.instanceId).toBe("inst-class-1");
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "https://api.realm.local/ext/workflows/instances/inst-class-1/cancel",
        expect.anything(),
      );
    });
  });
});
