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
    entityKind: "context" | "asset" | "task";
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
      "SELECT id FROM omc_core.entities WHERE code = $1 LIMIT 1",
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
  PART_OF: "https://movielabs.com/omc/rdf/schema/v2.8#isTaskComponentOf",
  HAS_CONTEXT_COMPONENT:
    "https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent",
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

const CONTEXT_TYPE_IRIS: Record<
  "project" | "episode" | "sequence" | "shot",
  string
> = {
  project: "https://movielabs.com/omc/rdf/schema/v2.8#ProductionContext",
  episode: "https://movielabs.com/omc/rdf/schema/v2.8#EpisodeContext",
  sequence: "https://movielabs.com/omc/rdf/schema/v2.8#SequenceContext",
  shot: "https://movielabs.com/omc/rdf/schema/v2.8#ShotContext",
};

async function ensureContext(
  client: Client,
  params: {
    code: string;
    name: string;
    description: string;
    contextType: "project" | "episode" | "sequence" | "shot";
    status: "planned" | "active" | "locked" | "completed" | "archived";
    parentContextId: string | null;
    sortOrder: number;
    createdBy: string;
  },
): Promise<{ id: string; inserted: boolean }> {
  const res = await ensureEntity(client, {
    entityKind: "context",
    entityType: CONTEXT_TYPE_IRIS[params.contextType],
    code: params.code,
    name: params.name,
    description: params.description,
    createdBy: params.createdBy,
  });

  await client.query(
    `
      INSERT INTO omc_core.contexts (
        entity_id, entity_kind
      )
      VALUES ($1, 'context')
      ON CONFLICT (entity_id) DO NOTHING
    `,
    [res.id],
  );
  await client.query(
    `
      INSERT INTO app.entity_ui_state (entity_id, sort_order)
      VALUES ($1, $2)
      ON CONFLICT (entity_id) DO UPDATE SET sort_order = EXCLUDED.sort_order
    `,
    [res.id, params.sortOrder],
  );

  if (params.parentContextId) {
    await ensureRelationship(
      client,
      params.parentContextId,
      res.id,
      "HAS_CONTEXT_COMPONENT",
      params.createdBy,
    );
  }

  return res;
}

async function ensureAsset(
  client: Client,
  params: {
    code: string;
    name: string;
    description: string;
    assetType: string;
    status: string;
    dccSoftware: string;
    contextId: string;
    createdBy: string;
  },
): Promise<{ id: string; inserted: boolean }> {
  const res = await ensureEntity(client, {
    entityKind: "asset",
    entityType: "https://movielabs.com/omc/rdf/schema/v2.8#DigitalAsset",
    code: params.code,
    name: params.name,
    description: params.description,
    createdBy: params.createdBy,
  });

  await client.query(
    `
      INSERT INTO omc_core.assets (
        entity_id, entity_kind
      )
      VALUES ($1, 'asset')
      ON CONFLICT (entity_id) DO NOTHING
    `,
    [res.id],
  );

  await ensureRelationship(
    client,
    res.id,
    params.contextId,
    "IN_CONTEXT",
    params.createdBy,
  );

  return res;
}

async function ensureTask(
  client: Client,
  params: {
    code: string;
    name: string;
    description: string;
    taskType: string;
    status: string;
    priority: number | null;
    contextId: string;
    estimatedHours: number;
    sortOrder: number;
    createdBy: string;
  },
): Promise<{ id: string; inserted: boolean }> {
  const res = await ensureEntity(client, {
    entityKind: "task",
    entityType: "https://movielabs.com/omc/rdf/schema/v2.8#Task",
    code: params.code,
    name: params.name,
    description: params.description,
    createdBy: params.createdBy,
  });

  await client.query(
    `
      INSERT INTO omc_core.tasks (
        entity_id, entity_kind, has_task_functional_class, has_task_type, has_task_status, priority, estimated_hours
      )
      VALUES ($1, 'task', omc_core.task_functional_class_to_iri($2), 'https://lynmio.com/ontology/abstract_task', omc_core.task_status_to_iri($5), $3, $4)
      ON CONFLICT (entity_id) DO NOTHING
    `,
    [
      res.id,
      params.taskType,
      params.priority,
      params.estimatedHours,
      params.status,
    ],
  );
  await client.query(
    `
      INSERT INTO app.entity_ui_state (entity_id, sort_order)
      VALUES ($1, $2)
      ON CONFLICT (entity_id) DO UPDATE SET sort_order = EXCLUDED.sort_order
    `,
    [res.id, params.sortOrder],
  );

  await ensureRelationship(
    client,
    res.id,
    params.contextId,
    "IN_CONTEXT",
    params.createdBy,
  );

  return res;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DEV_URL;
  assertLocalRealmDevUrl(databaseUrl);

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  let insertedCount = 0;

  try {
    await client.query("BEGIN");

    // 1. Studio Lynmio WWW Project + Child Page Contexts + Tasks
    const prjWww = await ensureContext(client, {
      code: "PRJ-WWW",
      name: "studio-lynmio/www",
      description: "Studio Lynmio 官网与作品集站点工程",
      contextType: "project",
      status: "active",
      parentContextId: null,
      sortOrder: 2000,
      createdBy: "dev-director",
    });
    if (prjWww.inserted) insertedCount += 1;

    const ctxWwwAvatar = await ensureContext(client, {
      code: "WWW-AVATAR",
      name: "Avatar 页面",
      description: "Avatar 展示页与 3D 预览模块",
      contextType: "sequence",
      status: "active",
      parentContextId: prjWww.id,
      sortOrder: 1000,
      createdBy: "dev-director",
    });
    if (ctxWwwAvatar.inserted) insertedCount += 1;

    const ctxWwwJournal = await ensureContext(client, {
      code: "WWW-JOURNAL",
      name: "Journal 页面",
      description: "Journal 文章列表与 Markdown 排版模块",
      contextType: "sequence",
      status: "active",
      parentContextId: prjWww.id,
      sortOrder: 2000,
      createdBy: "dev-director",
    });
    if (ctxWwwJournal.inserted) insertedCount += 1;

    const ctxWwwWorld = await ensureContext(client, {
      code: "WWW-WORLD",
      name: "World 页面",
      description: "World 场景卡片与 R2 资源加载模块",
      contextType: "sequence",
      status: "active",
      parentContextId: prjWww.id,
      sortOrder: 3000,
      createdBy: "dev-director",
    });
    if (ctxWwwWorld.inserted) insertedCount += 1;

    const wwwTasks = [
      {
        code: "WWW-RESP",
        name: "移动端自适应",
        description: "统一全站移动端断点、导航抽屉与触控热区",
        taskType: "layout",
        status: "in_progress",
        priority: 1,
        contextId: prjWww.id,
        estimatedHours: 8,
        sortOrder: 1000,
      },
      {
        code: "WWW-ANIM",
        name: "转场和交互动画",
        description: "统一页面转场、卡片悬停微交互与降帧兼容",
        taskType: "animation",
        status: "todo",
        priority: 2,
        contextId: prjWww.id,
        estimatedHours: 12,
        sortOrder: 2000,
      },
      {
        code: "WWW-AVT-01",
        name: "Avatar 展示页布局与 3D 预览",
        description: "实现角色展示页三栏布局与交互式模型预览容器",
        taskType: "layout",
        status: "todo",
        priority: 2,
        contextId: ctxWwwAvatar.id,
        estimatedHours: 8,
        sortOrder: 3000,
      },
      {
        code: "WWW-JRN-01",
        name: "Journal 文章列表与 Markdown 排版",
        description: "完成 Journal 目录检索与正文暗色排版样式",
        taskType: "layout",
        status: "done",
        priority: 2,
        contextId: ctxWwwJournal.id,
        estimatedHours: 8,
        sortOrder: 4000,
      },
      {
        code: "WWW-WLD-01",
        name: "World 场景卡片与 R2 加载优化",
        description: "优化 World 预览图懒加载与 R2 CDN 缓存策略",
        taskType: "lookdev",
        status: "todo",
        priority: 2,
        contextId: ctxWwwWorld.id,
        estimatedHours: 8,
        sortOrder: 5000,
      },
    ];

    for (const t of wwwTasks) {
      const res = await ensureTask(client, { ...t, createdBy: "dev-director" });
      if (res.inserted) insertedCount += 1;
    }

    // 2. VRChat Avatar Project + 120cm-6H-Shota Context + Assembly Assets + Tasks
    const prjVrc = await ensureContext(client, {
      code: "PRJ-VRC",
      name: "VRChat Avatar",
      description: "VRChat 原创角色商品化研发管线",
      contextType: "project",
      status: "active",
      parentContextId: null,
      sortOrder: 3000,
      createdBy: "dev-director",
    });
    if (prjVrc.inserted) insertedCount += 1;

    const ctxShota = await ensureContext(client, {
      code: "VRC-SHOTA",
      name: "120cm-6H-Shota",
      description: "120cm 六头身少年基础素体与王子服装套件",
      contextType: "episode",
      status: "active",
      parentContextId: prjVrc.id,
      sortOrder: 1000,
      createdBy: "dev-director",
    });
    if (ctxShota.inserted) insertedCount += 1;

    const astShota = await ensureAsset(client, {
      code: "AST-SHOTA",
      name: "120cm-6H-Shota Assembly",
      description: "VRChat 角色总装资产（OMC Assembly Root）",
      assetType: "character",
      status: "in_progress",
      dccSoftware: "blender",
      contextId: ctxShota.id,
      createdBy: "dev-director",
    });
    if (astShota.inserted) insertedCount += 1;

    const astBody = await ensureAsset(client, {
      code: "AST-BODY",
      name: "Body Base",
      description: "六头身少年素体基础网格与标准绑定骨架",
      assetType: "character",
      status: "approved",
      dccSoftware: "blender",
      contextId: ctxShota.id,
      createdBy: "dev-director",
    });
    if (astBody.inserted) insertedCount += 1;

    const astHair = await ensureAsset(client, {
      code: "AST-HAIR",
      name: "Hair",
      description: "分层发片与 PhysBone 物理发束资产",
      assetType: "groom",
      status: "in_progress",
      dccSoftware: "blender",
      contextId: ctxShota.id,
      createdBy: "dev-director",
    });
    if (astHair.inserted) insertedCount += 1;

    const astOutfit = await ensureAsset(client, {
      code: "AST-OUTFIT",
      name: "Costume · Prince Outfit",
      description: "王子礼服套装与披风布料资产",
      assetType: "prop",
      status: "draft",
      dccSoftware: "blender",
      contextId: ctxShota.id,
      createdBy: "dev-director",
    });
    if (astOutfit.inserted) insertedCount += 1;

    await ensureRelationship(
      client,
      astBody.id,
      astShota.id,
      "PART_OF",
      "dev-director",
    );
    await ensureRelationship(
      client,
      astHair.id,
      astShota.id,
      "PART_OF",
      "dev-director",
    );
    await ensureRelationship(
      client,
      astOutfit.id,
      astShota.id,
      "PART_OF",
      "dev-director",
    );

    const vrcTasks = [
      {
        code: "VRC-DISC",
        name: "商业立项与风格定位调研",
        description: "确定 Booth 受众定位、六头身比例基准与服装拆件卖点",
        taskType: "review",
        status: "in_progress",
        priority: 1,
        contextId: ctxShota.id,
        estimatedHours: 8,
        sortOrder: 1000,
      },
      {
        code: "VRC-PROTO",
        name: "基础体型与比例原型验证",
        description: "在 VRChat 本地测试 120cm 身高视点与手脚比例协调性",
        taskType: "modeling",
        status: "done",
        priority: 1,
        contextId: ctxShota.id,
        estimatedHours: 16,
        sortOrder: 2000,
      },
      {
        code: "VRC-BODY",
        name: "Body Base 拓扑与 UV 细化",
        description: "优化关节布线、面部 BlendShape 拓扑与对称 UV 排布",
        taskType: "modeling",
        status: "todo",
        priority: 2,
        contextId: ctxShota.id,
        estimatedHours: 12,
        sortOrder: 3000,
      },
      {
        code: "VRC-RIG",
        name: "Outfit 绑定与动态骨骼权重",
        description: "完成礼服下摆与披风 PhysBone 权重传递与穿模测试",
        taskType: "rigging",
        status: "todo",
        priority: 2,
        contextId: ctxShota.id,
        estimatedHours: 16,
        sortOrder: 4000,
      },
    ];

    for (const t of vrcTasks) {
      const res = await ensureTask(client, { ...t, createdBy: "dev-director" });
      if (res.inserted) insertedCount += 1;
    }

    await client.query("COMMIT");
    console.log(
      `[seed-studio-demo] completed idempotently (newly inserted entities: ${insertedCount})`,
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}

void main().catch((err) => {
  console.error("[seed-studio-demo] failed:", err);
  process.exit(1);
});
