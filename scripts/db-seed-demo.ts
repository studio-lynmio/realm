import { Client } from "pg";

const DEFAULT_DEV_URL =
  "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_dev";

const ALLOWED_LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

function assertLocalRealmDevUrl(databaseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error(`Invalid DATABASE_URL: ${databaseUrl}`);
  }

  if (!ALLOWED_LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `Refusing to seed non-local host "${parsed.hostname}". Only localhost / 127.0.0.1 is allowed.`,
    );
  }

  const dbName = parsed.pathname.replace(/^\//, "");
  if (dbName !== "realm_dev") {
    throw new Error(
      `Refusing to seed database "${dbName}". Only "realm_dev" is allowed.`,
    );
  }
}

async function ensureEntity(
  client: Client,
  params: {
    entityKind: "participant" | "context" | "asset" | "task";
    entityType: string;
    code: string;
    name: string;
    description: string;
    customAttrs?: Record<string, unknown>;
    createdBy: string;
  },
): Promise<{ id: string; inserted: boolean }> {
  const inserted = await client.query<{ id: string }>(
    `
      INSERT INTO omc_core.entities (
        entity_kind, entity_type, code, name, description, custom_data, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
      ON CONFLICT (code) DO NOTHING
      RETURNING id
    `,
    [
      params.entityKind,
      params.entityType,
      params.code,
      params.name,
      params.description,
      JSON.stringify(params.customAttrs ?? {}),
      params.createdBy,
    ],
  );

  const insertedRow = inserted.rows[0];
  let entityId: string;
  let wasInserted = false;
  if (insertedRow) {
    entityId = insertedRow.id;
    wasInserted = true;
  } else {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM omc_core.entities WHERE code = $1 LIMIT 1`,
      [params.code],
    );
    const existingRow = existing.rows[0];
    if (!existingRow) {
      throw new Error(`Failed to resolve entity id for code=${params.code}`);
    }
    entityId = existingRow.id;
  }

  await client.query(
    `
      INSERT INTO app.prov_activities (
        activity_type, entity_id, actor_sub, generated_entity_ids, payload
      )
      SELECT
        'create',
        $1::uuid,
        $2::text,
        ARRAY[$1::uuid],
        jsonb_build_object('entity_kind', $3::text, 'code', $4::text, 'seeded', true)
      WHERE NOT EXISTS (
        SELECT 1
        FROM app.prov_activities
        WHERE entity_id = $1::uuid AND activity_type = 'create'
      )
    `,
    [entityId, params.createdBy, params.entityKind, params.code],
  );

  return { id: entityId, inserted: wasInserted };
}

const PREDICATE_IRIS = {
  DEPENDS_ON: "https://lynmio.com/ontology/dependsOn",
  PART_OF: "https://movielabs.com/omc/rdf/schema/v2.8#isTaskComponentOf",
  HAS_CONTEXT_COMPONENT:
    "https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent",
  INPUT_TO: "http://www.w3.org/ns/prov#used",
  OUTPUT_OF: "http://www.w3.org/ns/prov#wasGeneratedBy",
  ASSIGNED_TO: "https://lynmio.com/ontology/assignedTo",
  IN_CONTEXT: "https://movielabs.com/omc/rdf/schema/v2.8#hasContext",
} as const;

async function ensureRelationship(
  client: Client,
  sourceId: string,
  targetId: string,
  relationshipType: keyof typeof PREDICATE_IRIS,
  createdBy: string,
): Promise<boolean> {
  const predicateIri = PREDICATE_IRIS[relationshipType];
  const res = await client.query<{ id: string }>(
    `
      INSERT INTO omc_core.relationships (
        source_id, target_id, predicate_iri, metadata, created_by
      )
      VALUES ($1, $2, $3, '{}'::jsonb, $4)
      ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING
      RETURNING id
    `,
    [sourceId, targetId, predicateIri, createdBy],
  );
  return (res.rowCount ?? 0) > 0;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DEV_URL;
  assertLocalRealmDevUrl(databaseUrl);

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  let insertedEntities = 0;
  let insertedRelationships = 0;

  try {
    await client.query("BEGIN");

    // 1. Participants
    const participants = [
      {
        code: "PRT-DIRECTOR",
        name: "导演（大象项目）",
        description: "负责把大象放进冰箱短片统筹",
        participantType: "director",
        oidcSub: "dev-director",
        roleTier: "studio_director",
        department: "Direction",
      },
      {
        code: "PRT-ARTIST-1",
        name: "动画师一号",
        description: "负责开门与塞大象步骤",
        participantType: "artist",
        oidcSub: "dev-artist-1",
        roleTier: "studio_artist",
        department: "Animation",
      },
      {
        code: "PRT-ARTIST-2",
        name: "动画师二号",
        description: "负责关门与收尾镜头",
        participantType: "artist",
        oidcSub: "dev-artist-2",
        roleTier: "studio_artist",
        department: "Animation",
      },
      {
        code: "PRT-ADMIN",
        name: "制片管线管理员",
        description: "系统与权限管理员",
        participantType: "admin",
        oidcSub: "dev-admin",
        roleTier: "studio_admin",
        department: "Pipeline",
      },
    ] as const;

    const participantIds = new Map<string, string>();
    for (const p of participants) {
      const entity = await ensureEntity(client, {
        entityKind: "participant",
        entityType: "https://movielabs.com/omc/rdf/schema/v2.8#Person",
        code: p.code,
        name: p.name,
        description: p.description,
        createdBy: "dev-admin",
      });
      if (entity.inserted) {
        insertedEntities += 1;
      }
      participantIds.set(p.oidcSub, entity.id);

      await client.query(
        `
          INSERT INTO omc_core.participants (
            entity_id, entity_kind, oidc_sub, role_tier, is_active
          )
          VALUES ($1, 'participant', $2, $3, true)
          ON CONFLICT (entity_id) DO NOTHING
        `,
        [entity.id, p.oidcSub, p.roleTier],
      );
    }

    // 2. Contexts
    const prj = await ensureEntity(client, {
      entityKind: "context",
      entityType: "https://movielabs.com/omc/rdf/schema/v2.8#ProductionContext",
      code: "PRJ-ELEPHANT",
      name: "把大象放进冰箱",
      description: "Studio Lynmio 经典三步曲 3D 动画测试短片",
      createdBy: "dev-director",
    });
    if (prj.inserted) insertedEntities += 1;
    await client.query(
      `
        INSERT INTO omc_core.contexts (entity_id, entity_kind)
        VALUES ($1, 'context')
        ON CONFLICT (entity_id) DO NOTHING
      `,
      [prj.id],
    );

    const seq = await ensureEntity(client, {
      entityKind: "context",
      entityType: "https://movielabs.com/omc/rdf/schema/v2.8#SequenceContext",
      code: "SEQ-010",
      name: "厨房三步曲",
      description: "主序列：开门 -> 塞大象 -> 关门",
      createdBy: "dev-director",
    });
    if (seq.inserted) insertedEntities += 1;
    await client.query(
      `
        INSERT INTO omc_core.contexts (entity_id, entity_kind)
        VALUES ($1, 'context')
        ON CONFLICT (entity_id) DO NOTHING
      `,
      [seq.id],
    );
    if (
      await ensureRelationship(
        client,
        prj.id,
        seq.id,
        "HAS_CONTEXT_COMPONENT",
        "dev-director",
      )
    ) {
      insertedRelationships += 1;
    }

    const shots = [
      {
        code: "SH-010",
        name: "开门镜头",
        description: "特写：双开门冰箱门缓缓打开",
        status: "active",
        frameStart: 101,
        frameEnd: 200,
      },
      {
        code: "SH-020",
        name: "塞大象镜头",
        description: "中景：把大象塞进冷藏室",
        status: "active",
        frameStart: 201,
        frameEnd: 360,
      },
      {
        code: "SH-030",
        name: "关门镜头",
        description: "全景：用力关上冰箱门并贴上封条",
        status: "planned",
        frameStart: 361,
        frameEnd: 460,
      },
    ] as const;

    const shotIds = new Map<string, string>();
    for (const s of shots) {
      const shot = await ensureEntity(client, {
        entityKind: "context",
        entityType: "https://movielabs.com/omc/rdf/schema/v2.8#ShotContext",
        code: s.code,
        name: s.name,
        description: s.description,
        createdBy: "dev-director",
      });
      if (shot.inserted) insertedEntities += 1;
      shotIds.set(s.code, shot.id);

      await client.query(
        `
          INSERT INTO omc_core.contexts (entity_id, entity_kind)
          VALUES ($1, 'context')
          ON CONFLICT (entity_id) DO NOTHING
        `,
        [shot.id],
      );
      if (
        await ensureRelationship(
          client,
          seq.id,
          shot.id,
          "HAS_CONTEXT_COMPONENT",
          "dev-director",
        )
      ) {
        insertedRelationships += 1;
      }
    }

    // 3. Assets
    const assets = [
      {
        code: "CHR-ELEPHANT",
        name: "大象角色模型",
        description: "主角非洲象，含完整骨骼绑定与压缩变形器",
        status: "approved",
        assetType: "character",
        dccSoftware: "blender",
        usdPath: "/assets/characters/chr_elephant/v003/chr_elephant.usd",
        contextId: prj.id,
        createdBy: "dev-artist-1",
        customAttrs: {
          poly_budget: 48000,
          lod_count: 3,
          rig_ready: true,
          usd_prim_path: "/World/Characters/Elephant",
        },
      },
      {
        code: "PRP-FRIDGE",
        name: "双开门冰箱道具",
        description: "带可动门铰链与内部搁板的超大容积双开门冰箱",
        status: "in_review",
        assetType: "prop",
        dccSoftware: "maya",
        usdPath: "/assets/props/prp_fridge/v002/prp_fridge.usd",
        contextId: seq.id,
        createdBy: "dev-artist-2",
        customAttrs: {
          poly_budget: 12000,
          lod_count: 2,
          rig_ready: true,
          usd_prim_path: "/World/Props/Fridge",
        },
      },
      {
        code: "ENV-KITCHEN",
        name: "深夜厨房环境",
        description: "暖色调深夜厨房场景，含冰箱摆放区域与顶灯照明",
        status: "in_progress",
        assetType: "environment",
        dccSoftware: "unreal",
        usdPath: "/assets/environments/env_kitchen/v001/env_kitchen.usd",
        contextId: seq.id,
        createdBy: "dev-director",
        customAttrs: {
          poly_budget: 95000,
          lod_count: 2,
          usd_prim_path: "/World/Environments/Kitchen",
        },
      },
    ] as const;

    const assetIds = new Map<string, string>();
    for (const a of assets) {
      const entity = await ensureEntity(client, {
        entityKind: "asset",
        entityType: "https://movielabs.com/omc/rdf/schema/v2.8#DigitalAsset",
        code: a.code,
        name: a.name,
        description: a.description,
        customAttrs: a.customAttrs,
        createdBy: a.createdBy,
      });
      if (entity.inserted) insertedEntities += 1;
      assetIds.set(a.code, entity.id);

      await client.query(
        `
          INSERT INTO omc_core.assets (
            entity_id, entity_kind
          )
          VALUES ($1, 'asset')
          ON CONFLICT (entity_id) DO NOTHING
        `,
        [entity.id],
      );
      if (a.contextId) {
        if (
          await ensureRelationship(
            client,
            entity.id,
            a.contextId,
            "IN_CONTEXT",
            a.createdBy,
          )
        ) {
          insertedRelationships += 1;
        }
      }
    }

    // 4. Tasks
    const artist1Id = participantIds.get("dev-artist-1") ?? null;
    const artist2Id = participantIds.get("dev-artist-2") ?? null;

    const tasks = [
      {
        code: "TSK-OPEN",
        name: "步骤一：打开冰箱门",
        description: "制作冰箱门开启的阻尼动画与门框光影变化",
        status: "done",
        taskType: "animation",
        priority: 1,
        assigneeId: artist1Id,
        contextId: shotIds.get("SH-010") ?? null,
        frameRange: "101-200",
        estimatedHours: 4.0,
        sortOrder: 100,
        createdBy: "dev-director",
      },
      {
        code: "TSK-STUFF",
        name: "步骤二：把大象放进去",
        description: "将大象绑定体塞入冰箱冷藏室，处理碰撞与挤压变形",
        status: "in_progress",
        taskType: "animation",
        priority: 0,
        assigneeId: artist1Id,
        contextId: shotIds.get("SH-020") ?? null,
        frameRange: "201-360",
        estimatedHours: 8.5,
        sortOrder: 200,
        createdBy: "dev-director",
      },
      {
        code: "TSK-STUFF-1",
        name: "测量冰箱门宽",
        description: "核对双开门开启角度与大象肩宽空间余量",
        status: "done",
        taskType: "layout",
        priority: 1,
        assigneeId: artist1Id,
        contextId: shotIds.get("SH-020") ?? null,
        frameRange: "201-240",
        estimatedHours: 1.5,
        sortOrder: 100,
        createdBy: "dev-artist-1",
      },
      {
        code: "TSK-STUFF-1A",
        name: "调整大象进门姿势",
        description: "收拢象鼻与前肢动作以通过冰箱门框",
        status: "in_progress",
        taskType: "animation",
        priority: 2,
        assigneeId: artist1Id,
        contextId: shotIds.get("SH-020") ?? null,
        frameRange: "241-300",
        estimatedHours: 2.5,
        sortOrder: 100,
        createdBy: "dev-artist-1",
      },
      {
        code: "TSK-CLOSE",
        name: "步骤三：关上冰箱门",
        description: "完成冰箱门闭合动作与镜头收尾卡点",
        status: "todo",
        taskType: "animation",
        priority: 2,
        assigneeId: artist2Id,
        contextId: shotIds.get("SH-030") ?? null,
        frameRange: "361-460",
        estimatedHours: 3.5,
        sortOrder: 300,
        createdBy: "dev-director",
      },
    ] as const;

    const taskIds = new Map<string, string>();
    for (const t of tasks) {
      const entity = await ensureEntity(client, {
        entityKind: "task",
        entityType: "https://movielabs.com/omc/rdf/schema/v2.8#Task",
        code: t.code,
        name: t.name,
        description: t.description,
        createdBy: t.createdBy,
      });
      if (entity.inserted) insertedEntities += 1;
      taskIds.set(t.code, entity.id);

      await client.query(
        `
          INSERT INTO omc_core.tasks (
            entity_id, entity_kind, has_task_functional_class, has_task_type, has_task_status, priority, actual_owner_id, estimated_hours, frame_range
          )
          VALUES ($1, 'task', omc_core.task_functional_class_to_iri($2), 'https://lynmio.com/ontology/abstract_task', omc_core.task_status_to_iri($7), $3, $4, $5, $6)
          ON CONFLICT (entity_id) DO NOTHING
        `,
        [
          entity.id,
          t.taskType,
          t.priority,
          t.assigneeId,
          t.estimatedHours,
          t.frameRange,
          t.status,
        ],
      );
      await client.query(
        `
          INSERT INTO app.entity_ui_state (entity_id, sort_order)
          VALUES ($1, $2)
          ON CONFLICT (entity_id) DO UPDATE SET sort_order = EXCLUDED.sort_order
        `,
        [entity.id, t.sortOrder],
      );
    }

    // 5. Relationships
    const elephantId = assetIds.get("CHR-ELEPHANT");
    const fridgeId = assetIds.get("PRP-FRIDGE");
    const kitchenId = assetIds.get("ENV-KITCHEN");
    const tskOpenId = taskIds.get("TSK-OPEN");
    const tskStuffId = taskIds.get("TSK-STUFF");
    const tskStuff1Id = taskIds.get("TSK-STUFF-1");
    const tskStuff1AId = taskIds.get("TSK-STUFF-1A");
    const tskCloseId = taskIds.get("TSK-CLOSE");
    const sh010Id = shotIds.get("SH-010");
    const sh020Id = shotIds.get("SH-020");
    const sh030Id = shotIds.get("SH-030");

    const edges: Array<
      [
        string | undefined | null,
        string | undefined | null,
        (
          | "DEPENDS_ON"
          | "PART_OF"
          | "INPUT_TO"
          | "OUTPUT_OF"
          | "ASSIGNED_TO"
          | "IN_CONTEXT"
        ),
      ]
    > = [
      [fridgeId, tskOpenId, "INPUT_TO"],
      [kitchenId, tskOpenId, "INPUT_TO"],
      [elephantId, tskStuffId, "INPUT_TO"],
      [fridgeId, tskStuffId, "INPUT_TO"],
      [fridgeId, tskCloseId, "INPUT_TO"],
      [tskStuffId, tskOpenId, "DEPENDS_ON"],
      [tskCloseId, tskStuffId, "DEPENDS_ON"],
      [tskOpenId, sh010Id, "IN_CONTEXT"],
      [tskStuffId, sh020Id, "IN_CONTEXT"],
      [tskCloseId, sh030Id, "IN_CONTEXT"],
      [tskOpenId, artist1Id, "ASSIGNED_TO"],
      [tskStuffId, artist1Id, "ASSIGNED_TO"],
      [tskCloseId, artist2Id, "ASSIGNED_TO"],
      [tskStuff1Id, tskStuffId, "PART_OF"],
      [tskStuff1AId, tskStuff1Id, "PART_OF"],
    ];

    for (const [src, tgt, relType] of edges) {
      if (src && tgt) {
        const added = await ensureRelationship(
          client,
          src,
          tgt,
          relType,
          "dev-director",
        );
        if (added) {
          insertedRelationships += 1;
        }
      }
    }

    await client.query("COMMIT");
    console.log(
      `[db-seed-demo] seeded realm_dev ("把大象放进冰箱"): +${insertedEntities} entities, +${insertedRelationships} relationships.`,
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error("[db-seed-demo] error:", error);
  process.exitCode = 1;
});
