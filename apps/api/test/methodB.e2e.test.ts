import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type CreatedApp, createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

interface GraphQLResponse<T = Record<string, unknown>> {
  data?: T;
  errors?: Array<{
    message: string;
    extensions?: { code?: string };
  }>;
}

describe.runIf(Boolean(testDatabaseUrl))(
  "Method B & PostGraphile v5 /graphql E2E",
  () => {
    const issuer = "https://auth.studio.lynmio.local/application/o/realm/";
    const audience = "realm";

    let pool: Pool;
    let createdApp: CreatedApp;
    let privateKey: CryptoKey;
    let adminToken: string;
    let e2eParticipantId: string | null = null;
    const e2eSub = `method-b-e2e-admin-${Date.now()}`;
    const createdTaskIds: string[] = [];

    async function graphqlRequest<T = Record<string, unknown>>(
      query: string,
      variables?: Record<string, unknown>,
    ): Promise<GraphQLResponse<T>> {
      const res = await createdApp.app.request("/graphql", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ query, variables }),
      });
      expect(res.status).toBe(200);
      return (await res.json()) as GraphQLResponse<T>;
    }

    beforeAll(async () => {
      const pair = await generateKeyPair("RS256");
      privateKey = pair.privateKey;
      const publicJwk = await exportJWK(pair.publicKey);
      publicJwk.kid = "method-b-e2e-key";
      publicJwk.use = "sig";
      publicJwk.alg = "RS256";

      const config = loadConfig({
        NODE_ENV: "test",
        AUTH_MODE: "oidc",
        DATABASE_URL: testDatabaseUrl,
        OIDC_ISSUER: issuer,
        OIDC_AUDIENCE: audience,
      });

      pool = new Pool({ connectionString: testDatabaseUrl });
      createdApp = await createApp({
        config,
        pool,
        jwks: createLocalJWKSet({ keys: [publicJwk] }),
      });

      adminToken = await new SignJWT({ groups: ["studio_admin"] })
        .setProtectedHeader({ alg: "RS256", kid: "method-b-e2e-key" })
        .setSubject(e2eSub)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);

      const participantInsert = await pool.query<{ id: string }>(
        `
        INSERT INTO omc_core.entities (entity_kind, code, name, status, created_by)
        VALUES ('participant', $1, 'Method B E2E Admin', 'active', $2)
        RETURNING id
        `,
        [`PRT-E2E-${Date.now()}`, e2eSub],
      );
      e2eParticipantId = participantInsert.rows[0]?.id ?? null;
      await pool.query(
        `
        INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, role_tier, oidc_sub, is_active)
        VALUES ($1, 'participant', 'artist', 'studio_admin', $2, true)
        `,
        [e2eParticipantId, e2eSub],
      );
    });

    afterAll(async () => {
      if (pool && createdTaskIds.length > 0) {
        await pool.query(
          "DELETE FROM omc_core.prov_activities WHERE entity_id = ANY($1::uuid[])",
          [createdTaskIds],
        );
        await pool.query(
          "DELETE FROM omc_core.webhook_outbox WHERE entity_id = ANY($1::uuid[])",
          [createdTaskIds],
        );
        await pool.query(
          "DELETE FROM omc_core.tasks WHERE entity_id = ANY($1::uuid[])",
          [createdTaskIds],
        );
        await pool.query(
          "DELETE FROM omc_core.entities WHERE id = ANY($1::uuid[])",
          [createdTaskIds],
        );
      }
      if (pool && e2eParticipantId) {
        await pool.query(
          "DELETE FROM omc_core.participants WHERE entity_id = $1",
          [e2eParticipantId],
        );
        await pool.query("DELETE FROM omc_core.entities WHERE id = $1", [
          e2eParticipantId,
        ]);
      }
      await createdApp?.release();
      await pool?.end();
    });

    it("1. keeps hasTaskType, hasTaskStatus, and asJsonld synchronized with DB across createTask -> taskStart -> v1Tasks", async () => {
      const code = `TSK-E2E-${Date.now()}`;
      const createRes = await graphqlRequest<{
        createTask: {
          result: {
            rowId: string;
            status: string;
            hasTaskType: string;
            hasTaskStatus: string;
            asJsonld: Record<string, unknown>;
          };
        };
      }>(
        `
        mutation CreateMethodBTask($input: CreateTaskInput!) {
          createTask(input: $input) {
            result {
              rowId
              status
              hasTaskType
              hasTaskStatus
              asJsonld
            }
          }
        }
        `,
        {
          input: {
            pCode: code,
            pName: "Method B E2E Task",
            pHasTaskFunctionalClass:
              "https://lynmio.com/ontology/conform_finish",
            pHasTaskType: "https://lynmio.com/ontology/user_task",
          },
        },
      );

      expect(createRes.errors).toBeUndefined();
      const created = createRes.data?.createTask.result;
      expect(created).toBeDefined();
      if (!created) return;
      createdTaskIds.push(created.rowId);

      expect(created.status).toBe("ready");
      expect(created.hasTaskType).toBe("https://lynmio.com/ontology/user_task");
      expect(created.hasTaskStatus).toBe(
        "https://lynmio.com/ontology/task_status_ready",
      );

      const startRes = await graphqlRequest<{
        taskStart: {
          result: {
            rowId: string;
            status: string;
            hasTaskStatus: string;
          };
        };
      }>(
        `
        mutation StartTask($input: TaskStartInput!) {
          taskStart(input: $input) {
            result {
              rowId
              status
              hasTaskStatus
            }
          }
        }
        `,
        {
          input: { pTaskId: created.rowId },
        },
      );

      expect(startRes.errors).toBeUndefined();
      expect(startRes.data?.taskStart.result.status).toBe("in_progress");
      expect(startRes.data?.taskStart.result.hasTaskStatus).toBe(
        "https://lynmio.com/ontology/task_status_in_progress",
      );

      const queryRes = await graphqlRequest<{
        v1Tasks: {
          nodes: Array<{
            rowId: string;
            status: string;
            hasTaskType: string;
            hasTaskStatus: string;
            hasTaskFunctionalClass: string | null;
            asJsonld: Record<string, unknown>;
          }>;
        };
      }>(
        `
        query GetV1Task($id: UUID!) {
          v1Tasks(condition: { rowId: $id }) {
            nodes {
              rowId
              status
              hasTaskType
              hasTaskStatus
              hasTaskFunctionalClass
              asJsonld
            }
          }
        }
        `,
        { id: created.rowId },
      );

      expect(queryRes.errors).toBeUndefined();
      const gqlTask = queryRes.data?.v1Tasks.nodes[0];
      expect(gqlTask).toBeDefined();
      expect(gqlTask?.hasTaskType).toBe(
        "https://lynmio.com/ontology/user_task",
      );
      expect(gqlTask?.hasTaskStatus).toBe(
        "https://lynmio.com/ontology/task_status_in_progress",
      );
      expect(gqlTask?.hasTaskFunctionalClass).toBe(
        "https://lynmio.com/ontology/conform_finish",
      );

      const dbRes = await pool.query<{
        has_task_type: string;
        has_task_status: string;
        as_jsonld: Record<string, unknown>;
      }>(
        `
        SELECT t.has_task_type, t.has_task_status, omc_core.task_to_jsonld(t) AS as_jsonld
        FROM omc_core.tasks t
        WHERE t.entity_id = $1
        `,
        [created.rowId],
      );
      expect(dbRes.rows).toHaveLength(1);
      expect(gqlTask?.hasTaskType).toBe(dbRes.rows[0]?.has_task_type);
      expect(gqlTask?.hasTaskStatus).toBe(dbRes.rows[0]?.has_task_status);
      expect(gqlTask?.asJsonld).toEqual(dbRes.rows[0]?.as_jsonld);
    });

    it("2. rejects invalid extraProperties (schema violation & duplicate fixed-column key) with 23514", async () => {
      const schemaFailRes = await graphqlRequest(
        `
        mutation CreateBadExtraProps($input: CreateTaskInput!) {
          createTask(input: $input) {
            result { id }
          }
        }
        `,
        {
          input: {
            pCode: `TSK-BAD-EP1-${Date.now()}`,
            pName: "Bad Extra Props Type",
            pHasTaskFunctionalClass:
              "https://lynmio.com/ontology/conform_finish",
            pExtraProperties: { used: "not-an-array" },
          },
        },
      );

      expect(schemaFailRes.errors).toHaveLength(1);
      expect(schemaFailRes.errors?.[0]?.extensions?.code).toBe("23514");
      expect(schemaFailRes.errors?.[0]?.message).toContain(
        'is not of type "array"',
      );

      const dupFixedKeyRes = await graphqlRequest(
        `
        mutation CreateDupFixedKey($input: CreateTaskInput!) {
          createTask(input: $input) {
            result { id }
          }
        }
        `,
        {
          input: {
            pCode: `TSK-BAD-EP2-${Date.now()}`,
            pName: "Duplicate Fixed Key",
            pHasTaskFunctionalClass:
              "https://lynmio.com/ontology/conform_finish",
            pExtraProperties: { isSkipable: true },
          },
        },
      );

      expect(dupFixedKeyRes.errors).toHaveLength(1);
      expect(dupFixedKeyRes.errors?.[0]?.extensions?.code).toBe("23514");
      expect(dupFixedKeyRes.errors?.[0]?.message).toContain(
        "chk_entities_extra_props_clean",
      );
    });

    it("3. rejects cross-scheme SKOS IRI in hasTaskType with 23503", async () => {
      const fkFailRes = await graphqlRequest(
        `
        mutation CreateCrossSchemeTask($input: CreateTaskInput!) {
          createTask(input: $input) {
            result { id }
          }
        }
        `,
        {
          input: {
            pCode: `TSK-BAD-FK-${Date.now()}`,
            pName: "Cross Scheme FK Task",
            pHasTaskFunctionalClass:
              "https://lynmio.com/ontology/conform_finish",
            pHasTaskType: "https://lynmio.com/ontology/task_status_ready",
          },
        },
      );

      expect(fkFailRes.errors).toHaveLength(1);
      expect(fkFailRes.errors?.[0]?.extensions?.code).toBe("23503");
      expect(fkFailRes.errors?.[0]?.message).toContain(
        "fk_tasks_has_task_type",
      );
    });

    it("4. executes canonical taskExit and taskError mutations and synchronizes hasTaskStatus", async () => {
      const create1 = await graphqlRequest<{
        createTask: { result: { rowId: string } };
      }>(
        `
        mutation CreateForExit($input: CreateTaskInput!) {
          createTask(input: $input) { result { rowId } }
        }
        `,
        {
          input: {
            pCode: `TSK-EXIT-${Date.now()}`,
            pName: "Task For Canonical Exit",
            pHasTaskFunctionalClass:
              "https://lynmio.com/ontology/conform_finish",
          },
        },
      );
      const task1Id = create1.data?.createTask.result.rowId;
      expect(task1Id).toBeDefined();
      if (task1Id) createdTaskIds.push(task1Id);

      const exitRes = await graphqlRequest<{
        taskExit: {
          result: {
            rowId: string;
            status: string;
            hasTaskStatus: string;
          };
        };
      }>(
        `
        mutation ExitTask($input: TaskExitInput!) {
          taskExit(input: $input) {
            result {
              rowId
              status
              hasTaskStatus
            }
          }
        }
        `,
        {
          input: {
            pTaskId: task1Id,
            pReason: "E2E canonical exit",
          },
        },
      );

      expect(exitRes.errors).toBeUndefined();
      expect(exitRes.data?.taskExit.result.status).toBe("exited");
      expect(exitRes.data?.taskExit.result.hasTaskStatus).toBe(
        "https://lynmio.com/ontology/task_status_exited",
      );

      const create2 = await graphqlRequest<{
        createTask: { result: { rowId: string } };
      }>(
        `
        mutation CreateForError($input: CreateTaskInput!) {
          createTask(input: $input) { result { rowId } }
        }
        `,
        {
          input: {
            pCode: `TSK-ERR-${Date.now()}`,
            pName: "Task For Canonical Error",
            pHasTaskFunctionalClass:
              "https://lynmio.com/ontology/conform_finish",
          },
        },
      );
      const task2Id = create2.data?.createTask.result.rowId;
      expect(task2Id).toBeDefined();
      if (task2Id) createdTaskIds.push(task2Id);

      const errorRes = await graphqlRequest<{
        taskError: {
          result: {
            rowId: string;
            status: string;
            hasTaskStatus: string;
            faultName: string | null;
          };
        };
      }>(
        `
        mutation ErrorTask($input: TaskErrorInput!) {
          taskError(input: $input) {
            result {
              rowId
              status
              hasTaskStatus
              faultName
            }
          }
        }
        `,
        {
          input: {
            pTaskId: task2Id,
            pFaultName: "E2E_FAULT",
            pFaultData: { detail: "simulated fault" },
          },
        },
      );

      expect(errorRes.errors).toBeUndefined();
      expect(errorRes.data?.taskError.result.status).toBe("error");
      expect(errorRes.data?.taskError.result.hasTaskStatus).toBe(
        "https://lynmio.com/ontology/task_status_error",
      );
      expect(errorRes.data?.taskError.result.faultName).toBe("E2E_FAULT");
    });
  },
);
