import { resolve } from "node:path";
import type { PutObjectCommand } from "@aws-sdk/client-s3";
import { describe, expect, it } from "vitest";
import {
  buildLegacyMediaObjectKey,
  createPgDbExecutor,
  type DbExecutor,
  type DbQueryResult,
  DEFAULT_ETL_NAMESPACE,
  generateUuidV5,
  NoopMediaTransferAdapter,
  normalizeRecords,
  normalizeTimestamp,
  parseCsv,
  parseStructuredInput,
  R2MediaTransferAdapter,
  resolveCodeCollisions,
  runEtlImport,
} from "./etl-import.ts";

// ---------------------------------------------------------------------------
// In-Memory Stateful PostgreSQL Simulator for Idempotency & SQL Order Tests
// ---------------------------------------------------------------------------

class InMemoryEtlDbExecutor implements DbExecutor {
  readonly executedSql: string[] = [];
  readonly entities = new Map<string, Record<string, unknown>>();
  readonly contexts = new Map<string, Record<string, unknown>>();
  readonly participants = new Map<string, Record<string, unknown>>();
  readonly assets = new Map<string, Record<string, unknown>>();
  readonly tasks = new Map<string, Record<string, unknown>>();
  readonly distributionChannels = new Map<string, Record<string, unknown>>();
  readonly relationships = new Map<string, Record<string, unknown>>();
  readonly provActivities: Array<Record<string, unknown>> = [];

  inTransaction = false;
  localRole: string | null = null;
  jwtSub: string | null = null;

  async query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params: ReadonlyArray<unknown> = [],
  ): Promise<DbQueryResult<Row>> {
    const trimmed = sql.trim();
    this.executedSql.push(trimmed);

    if (trimmed === "BEGIN") {
      this.inTransaction = true;
      return { rows: [], rowCount: 0 };
    }
    if (trimmed === "COMMIT" || trimmed === "ROLLBACK") {
      this.inTransaction = false;
      this.localRole = null;
      this.jwtSub = null;
      return { rows: [], rowCount: 0 };
    }
    if (trimmed === "SET LOCAL ROLE studio_admin") {
      if (!this.inTransaction) {
        throw new Error("SET LOCAL ROLE outside transaction");
      }
      this.localRole = "studio_admin";
      return { rows: [], rowCount: 0 };
    }
    if (trimmed.includes("set_config('jwt.claims.sub', 'system:etl', true)")) {
      if (!this.inTransaction) {
        throw new Error("set_config local outside transaction");
      }
      this.jwtSub = "system:etl";
      return { rows: [], rowCount: 0 };
    }

    if (
      trimmed.startsWith(
        "SELECT id::text AS id, code FROM omc_core.entities WHERE code = ANY",
      )
    ) {
      const codes = new Set(params[0] as string[]);
      const matches: Array<{ id: string; code: string }> = [];
      for (const row of this.entities.values()) {
        const code = row.code as string;
        if (codes.has(code)) {
          matches.push({ id: row.id as string, code });
        }
      }
      return {
        rows: matches as unknown as Row[],
        rowCount: matches.length,
      };
    }

    if (trimmed.startsWith("SELECT id::text AS id FROM omc_core.entities")) {
      const ids = new Set(params[0] as string[]);
      const matches = Array.from(this.entities.keys())
        .filter((id) => ids.has(id))
        .map((id) => ({ id }));
      return {
        rows: matches as unknown as Row[],
        rowCount: matches.length,
      };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.entities")) {
      const id = params[0] as string;
      const code = params[2] as string;
      for (const [existingId, existingRow] of this.entities.entries()) {
        if (existingRow.code === code && existingId !== id) {
          throw new Error(
            `duplicate key value violates unique constraint "entities_code_key" (${code})`,
          );
        }
      }
      this.entities.set(id, {
        id,
        entity_kind: params[1],
        code,
        name: params[3],
        description: params[4],
        status: params[5],
        custom_data: JSON.parse(params[6] as string),
        created_by: params[7],
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.contexts")) {
      const id = params[0] as string;
      this.contexts.set(id, {
        entity_id: id,
        context_type: params[1],
        parent_context_id: params[2],
        frame_start: params[3],
        frame_end: params[4],
        fps: params[5],
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.participants")) {
      const id = params[0] as string;
      this.participants.set(id, {
        entity_id: id,
        participant_type: params[1],
        oidc_sub: params[2],
        role_tier: params[3],
        email: params[4],
        department: params[5],
        is_active: params[6],
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.assets")) {
      const id = params[0] as string;
      this.assets.set(id, {
        entity_id: id,
        asset_type: params[1],
        version_label: params[2],
        dcc_software: params[3],
        usd_path: params[4],
        r2_object_key: params[5],
        mime_type: params[6],
        byte_size: params[7],
        checksum_sha256: params[8],
        context_id: params[9],
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.tasks")) {
      const id = params[0] as string;
      this.tasks.set(id, {
        entity_id: id,
        has_task_functional_class: params[1],
        has_task_type: params[2],
        has_service_task_implementation: params[3],
        task_type: params[1],
        priority: params[4],
        assignee_id: params[5],
        context_id: params[6],
        start_at: params[7],
        due_at: params[8],
        estimated_hours: params[9],
        actual_hours: params[10],
        frame_range: params[11],
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.distribution_channels")) {
      const id = params[0] as string;
      this.distributionChannels.set(id, {
        entity_id: id,
        channel_type: params[1],
        platform: params[2],
        channel_url: params[3],
        target_region: params[4],
        owner_id: params[5],
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.relationships")) {
      const compositeKey = `${String(params[1])}:${String(params[2])}:${String(params[3])}`;
      this.relationships.set(compositeKey, {
        id: params[0],
        source_id: params[1],
        target_id: params[2],
        relationship_type: params[3],
        metadata: JSON.parse(params[4] as string),
        created_by: params[5],
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.startsWith("INSERT INTO omc_core.prov_activities")) {
      this.provActivities.push({
        id: params[0],
        activity_type: "legacy_import",
        entity_id: null,
        actor_id: null,
        actor_sub: "system:etl",
        generated_entity_ids: params[1],
        payload: JSON.parse(params[2] as string),
        started_at: params[3],
      });
      return { rows: [], rowCount: 1 };
    }

    throw new Error(`Unexpected SQL in InMemoryEtlDbExecutor: ${trimmed}`);
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

const FIXTURES_DIR = resolve(import.meta.dirname, "fixtures");

describe("ETL Importer (Track E)", () => {
  it("generates RFC 4122 deterministic UUIDv5 identifiers", () => {
    const dnsNs = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
    const id1 = generateUuidV5(dnsNs, "www.widgets.com");
    const id2 = generateUuidV5(dnsNs, "www.widgets.com");

    // Python uuid.uuid5(uuid.NAMESPACE_DNS, "www.widgets.com") == "21f7f8de-8051-5b89-8680-0195ef798b6a"
    expect(id1).toBe("21f7f8de-8051-5b89-8680-0195ef798b6a");
    expect(id2).toBe(id1);

    // Version 5 & RFC 4122 variant bits
    expect(id1[14]).toBe("5");
    expect(["8", "9", "a", "b"]).toContain(id1[19]);

    const entityA = generateUuidV5(
      DEFAULT_ETL_NAMESPACE,
      "asset:ast-chr-kai-v1",
    );
    const entityB = generateUuidV5(
      DEFAULT_ETL_NAMESPACE,
      "distribution_channel:ast-chr-kai-v1",
    );
    expect(entityA).not.toBe(entityB);
  });

  it("parses CSV with quoted commas and normalizes dates, enums, and Notion exports", () => {
    const csv = [
      "source_id,entity_kind,code,name,description,status,channel_type,platform,created_at,release_cadence,is_public_listing",
      'n-1,channel,CHAN-1,"Test, Quoted Name","Desc with ""quotes"" and, comma",Published,streaming,YouTube,2026/12/01,continuous,true',
    ].join("\n");

    const rows = parseCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("Test, Quoted Name");
    expect(rows[0]?.description).toBe('Desc with "quotes" and, comma');

    const normalized = normalizeRecords({ records: rows, relationships: [] });
    expect(normalized.records).toHaveLength(1);
    const rec = normalized.records[0];
    expect(rec?.entityKind).toBe("distribution_channel");
    expect(rec?.status).toBe("live");
    expect(rec?.createdAt).toBe("2026-12-01T00:00:00.000Z");
    if (rec?.entityKind === "distribution_channel") {
      expect(rec.channelType).toBe("streaming_platform");
      expect(rec.customAttrs).toEqual({
        release_cadence: "continuous",
        is_public_listing: true,
      });
    }

    expect(normalizeTimestamp("2026-12-01T18:00:00+08:00")).toBe(
      "2026-12-01T10:00:00.000Z",
    );
    expect(normalizeTimestamp("Dec 01 2026 12:00:00 UTC")).toBe(
      "2026-12-01T12:00:00.000Z",
    );
  });

  it("parses Notion API JSON page objects and rejects forbidden live-action OMC concepts", () => {
    const notionExport = JSON.stringify({
      results: [
        {
          id: "notion-page-999",
          created_time: "2026-11-01T00:00:00.000Z",
          last_edited_time: "2026-11-02T00:00:00.000Z",
          properties: {
            Name: { type: "title", title: [{ plain_text: "Vimeo 4K Hub" }] },
            Code: {
              type: "rich_text",
              rich_text: [{ plain_text: "CHAN-VIMEO" }],
            },
            "Channel Type": { type: "select", select: { name: "streaming" } },
            Status: { type: "status", status: { name: "Active" } },
            Platform: {
              type: "rich_text",
              rich_text: [{ plain_text: "Vimeo" }],
            },
            "Channel URL": { type: "url", url: "https://vimeo.com/lynmio" },
          },
        },
      ],
    });

    const dataset = parseStructuredInput("notion", notionExport);
    const normalized = normalizeRecords(dataset);
    expect(normalized.records).toHaveLength(1);
    expect(normalized.records[0]?.entityKind).toBe("distribution_channel");
    expect(normalized.records[0]?.status).toBe("live");
    expect(normalized.records[0]?.customAttrs).toEqual({
      legacy_notion_id: "notion-page-999",
    });

    expect(() =>
      normalizeRecords({
        records: [
          {
            source_id: "bad-live-action",
            entity_kind: "asset",
            code: "SLATE-01",
            name: "Physical Clapperboard",
            asset_type: "slate",
          },
        ],
        relationships: [],
      }),
    ).toThrow(/Forbidden live-action OMC concept/);
  });

  it("deterministically suffixes colliding entities.code values (intra-batch & existing DB)", () => {
    const dataset = normalizeRecords({
      records: [
        {
          source_id: "a1",
          entity_kind: "asset",
          code: "CHR-HERO",
          name: "Hero 1",
          asset_type: "character",
        },
        {
          source_id: "a2",
          entity_kind: "asset",
          code: "CHR-HERO",
          name: "Hero 2",
          asset_type: "character",
        },
        {
          source_id: "a3",
          entity_kind: "asset",
          code: "PROP-CRATE",
          name: "Crate",
          asset_type: "prop",
        },
      ],
      relationships: [],
    });

    const otherUuid = "11111111-2222-5333-8444-555555555555";
    const { records, collisions } = resolveCodeCollisions(dataset.records, [
      { id: otherUuid, code: "PROP-CRATE" },
    ]);

    expect(collisions).toHaveLength(2);

    const a2 = records.find((r) => r.sourceId === "a2");
    const a2Hex = a2?.id.replace(/-/g, "").slice(0, 8);
    expect(a2?.code).toBe(`CHR-HERO__${a2Hex}`);

    const a3 = records.find((r) => r.sourceId === "a3");
    const a3Hex = a3?.id.replace(/-/g, "").slice(0, 8);
    expect(a3?.code).toBe(`PROP-CRATE__${a3Hex}`);

    expect(collisions.map((c) => c.reason)).toEqual([
      "intra_batch",
      "existing_db",
    ]);
  });

  it("rewrites media URLs cleanly in noop mode and uploads via PutObjectCommand in r2 mode", async () => {
    const noop = new NoopMediaTransferAdapter();
    const entityId = "aaaaaaaa-bbbb-5ccc-8ddd-eeeeeeeeeeee";
    const noopResult = await noop.transfer({
      entityId,
      sourceUrl: "https://cdn.example.invalid/legacy/kai_turntable.png?token=1",
    });
    expect(noopResult.objectKey).toBe(
      `assets/legacy/${entityId}/kai_turntable.png`,
    );
    expect(noopResult.mode).toBe("noop");
    expect(noopResult.status).toBe("rewritten");
    expect(buildLegacyMediaObjectKey(entityId, "https://example.com/")).toBe(
      `assets/legacy/${entityId}/media.bin`,
    );

    const sentCommands: PutObjectCommand[] = [];
    const r2 = new R2MediaTransferAdapter({
      endpoint: "https://example.r2.cloudflarestorage.com",
      bucket: "realm-test-bucket",
      accessKeyId: "test-key",
      secretAccessKey: "test-secret",
      fetcher: async () =>
        new Response(Buffer.from("png-binary-payload"), {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
      client: {
        send: async (command) => {
          sentCommands.push(command);
          return {};
        },
      },
    });

    const r2Result = await r2.transfer({
      entityId,
      sourceUrl: "https://cdn.example.invalid/legacy/kai_turntable.png",
    });
    expect(r2Result.status).toBe("uploaded");
    expect(r2Result.objectKey).toBe(
      `assets/legacy/${entityId}/kai_turntable.png`,
    );
    expect(r2Result.byteSize).toBe(18);
    expect(r2Result.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(sentCommands).toHaveLength(1);
    expect(sentCommands[0]?.input.Bucket).toBe("realm-test-bucket");
    expect(sentCommands[0]?.input.Key).toBe(
      `assets/legacy/${entityId}/kai_turntable.png`,
    );
  });

  it("executes double-run idempotent import with transaction audit sub and PROV-O legacy_import", async () => {
    const db = new InMemoryEtlDbExecutor();
    const studioFixture = resolve(FIXTURES_DIR, "studio-production.json");

    const run1 = await runEtlImport(
      {
        source: "json",
        inputPath: studioFixture,
        mediaMode: "noop",
      },
      { dbExecutor: db },
    );

    expect(run1.status).toBe("committed");
    expect(run1.fkIntegrity.danglingRefs).toBe(0);
    expect(run1.codeCollisionsCount).toBe(1);
    expect(run1.codeCollisions[0]?.originalCode).toBe("CHR-KAI");
    expect(run1.codeCollisions[0]?.resolvedCode).toMatch(
      /^CHR-KAI__[0-9a-f]{8}$/,
    );
    expect(run1.countsByKind).toEqual({
      context: 4,
      participant: 3,
      asset: 7,
      task: 2,
      distribution_channel: 1,
    });
    expect(run1.totalEntities).toBe(17);
    expect(run1.relationshipsCount).toBe(5);
    expect(run1.mediaTransfersCount).toBe(3);

    // Verify transaction-scoped privilege elevation was executed before upserts
    expect(db.executedSql[0]).toBe("BEGIN");
    expect(db.executedSql[1]).toContain(
      "set_config('jwt.claims.sub', 'system:etl', true)",
    );

    // Second identical run MUST produce 0 duplicate rows and identical entity state
    const run2 = await runEtlImport(
      {
        source: "json",
        inputPath: studioFixture,
        mediaMode: "noop",
      },
      { dbExecutor: db },
    );

    expect(run2.totalEntities).toBe(17);
    expect(run2.codeCollisionsCount).toBe(1);
    expect(db.entities.size).toBe(17);
    expect(db.contexts.size).toBe(4);
    expect(db.participants.size).toBe(3);
    expect(db.assets.size).toBe(7);
    expect(db.tasks.size).toBe(2);
    expect(db.distributionChannels.size).toBe(1);
    expect(db.relationships.size).toBe(5);

    // 2 legacy_import PROV-O activities recorded with entity_id = null
    expect(db.provActivities).toHaveLength(2);
    for (const act of db.provActivities) {
      expect(act.activity_type).toBe("legacy_import");
      expect(act.entity_id).toBeNull();
      expect(act.actor_sub).toBe("system:etl");
      expect(act.generated_entity_ids as string[]).toHaveLength(17);
    }
  });

  it("imports Notion distribution channels CSV fixture cleanly in dry-run and idempotent commit", async () => {
    const db = new InMemoryEtlDbExecutor();
    const csvFixture = resolve(
      FIXTURES_DIR,
      "notion-distribution-channels.csv",
    );

    const dryReport = await runEtlImport({
      source: "csv",
      inputPath: csvFixture,
      dryRun: true,
      mediaMode: "noop",
    });

    expect(dryReport.status).toBe("dry_run");
    expect(dryReport.countsByKind.distribution_channel).toBe(6);
    expect(dryReport.mediaTransfersCount).toBe(6);
    expect(dryReport.mediaTransfers[0]?.status).toBe("dry_run_planned");
    expect(dryReport.provActivityId).toBeNull();

    await runEtlImport(
      { source: "csv", inputPath: csvFixture, mediaMode: "noop" },
      { dbExecutor: db },
    );
    await runEtlImport(
      { source: "csv", inputPath: csvFixture, mediaMode: "noop" },
      { dbExecutor: db },
    );

    expect(db.entities.size).toBe(6);
    expect(db.distributionChannels.size).toBe(6);
    expect(db.provActivities).toHaveLength(2);
  });

  it.skipIf(!process.env.TEST_DATABASE_URL)(
    "executes live idempotent ETL round-trip when TEST_DATABASE_URL is available",
    async () => {
      const dbUrl = process.env.TEST_DATABASE_URL;
      if (!dbUrl) {
        return;
      }
      let db: DbExecutor | undefined;
      try {
        db = await createPgDbExecutor(dbUrl);
        const probe = await db.query<{ exists: boolean }>(
          "SELECT to_regclass('omc_core.entities') IS NOT NULL AS exists",
        );
        if (!probe.rows[0]?.exists) {
          return;
        }
      } catch {
        return;
      } finally {
        if (db?.close) {
          await db.close();
        }
      }

      const studioFixture = resolve(FIXTURES_DIR, "studio-production.json");
      const first = await runEtlImport({
        source: "json",
        inputPath: studioFixture,
        mediaMode: "noop",
        databaseUrl: dbUrl,
      });
      const second = await runEtlImport({
        source: "json",
        inputPath: studioFixture,
        mediaMode: "noop",
        databaseUrl: dbUrl,
      });

      expect(first.status).toBe("committed");
      expect(second.status).toBe("committed");
      expect(second.totalEntities).toBe(first.totalEntities);
      expect(second.fkIntegrity.danglingRefs).toBe(0);
    },
  );
});
