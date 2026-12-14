# 跨层命名规范（VocBench ↔ PostgreSQL ↔ PostGraphile v5）

> 状态：生效中（Living Standard）
> 关联决策：`docs/adr/002-pure-w3c-ontology-ssot.md`
> 适用范围：VocBench 本体与 SHACL 导出、PostgreSQL DDL/View/触发器、PostGraphile v5 GraphQL API 与 JSON-LD 输出

---

## 1. 三层格式总则

| 层级                                | 命名风格                                                      | 复数/单数                           | 职责边界                           |
| :---------------------------------- | :------------------------------------------------------------ | :---------------------------------- | :--------------------------------- |
| **VocBench（OWL / SKOS / SHACL）**  | 类 `UpperCamelCase`；属性 `camelCase`                         | 类用单数                            | 领域语义唯一事实来源（SSOT）       |
| **PostgreSQL（SQL DDL）**           | 全小写 `snake_case`（禁止双引号大小写混排）                   | 表名用复数；列名用单数              | 物理存储、索引检索、触发器整行校验 |
| **PostGraphile v5（GraphQL）**      | 类型 `UpperCamelCase`；字段 `camelCase`                       | 类型用单数（由 Inflector 自动转换） | 自动反射 `api` Schema 对外提供 API |
| **JSON-LD 输出（View / 计算字段）** | 严格对齐 VocBench `@context` 键名（`camelCase` + `@` 关键字） | 同本体定义                          | 完整语义对象交换与整行校验输入     |

---

## 2. PostgreSQL Schema 分区规范

| Schema 名  | 职责                                                           | 命名来源                               | 示例表 / 对象                                           |
| :--------- | :------------------------------------------------------------- | :------------------------------------- | :------------------------------------------------------ |
| `api`      | **唯一对外接口层**：版本化 View、受控 `VOLATILE` RPC、RLS 入口 | 平台契约约定（`v1_*`）                 | `api.v1_tasks`, `api.v1_digital_documents`              |
| `omc_core` | 领域实体与关系私有存储（**绝不直接暴露给 PostGraphile v5**）   | VocBench / OMC 类名转复数 `snake_case` | `omc_core.tasks`, `omc_core.digital_documents`          |
| `omc_meta` | JSON Schema 版本注册表、SKOS 只读词表查找表                    | 平台元数据约定                         | `omc_meta.validation_schemas`, `omc_meta.skos_concepts` |
| `app`      | 前端视图、用户偏好等应用运行态表                               | Phase 2 SQL 迁移脚本（不进本体）       | `app.saved_views`                                       |
| `workflow` | 流程模板与运行实例表                                           | Phase 2 SQL 迁移脚本（不进本体）       | `workflow.definitions`, `workflow.instances`            |

> **对外边界铁律（遵循 ADR 001）**：PostGraphile v5 **仅反射 `api` Schema**（版本化 View + `VOLATILE` RPC + RLS），绝不直接暴露 `omc_core` 底层表。
> **保留字禁区**：禁止将表名或函数名命名为 `query`、`mutation`、`subscription`、`node`（与 GraphQL 根类型及全局节点接口冲突）。

---

## 3. 领域表三类列名规范（方式 B）

### 3.1 提拔为固定 SQL 列的领域属性（全栈原样照抄本体，保留 `has_` 前缀）

- **机械无损转换铁律**：所有机器/程序员侧标识符（PostgreSQL 列名、GraphQL 字段名、JSON-LD 键名）一律原样照抄 VocBench / OMC 本体原生本地名，**仅做 `camelCase` ↔ `snake_case` 机械转换**，禁止人为缩写或剥离 `has_` 前缀，确保数据库行反向拼装 JSON-LD 100% 机械无损。
- **标准示例**：
  - `omc:hasTaskFunctionalCharacteristic` → PG `has_task_functional_characteristic` → GraphQL / JSON-LD `hasTaskFunctionalCharacteristic`
  - `omc:hasTaskStructuralCharacteristic` → PG `has_task_structural_characteristic` → GraphQL / JSON-LD `hasTaskStructuralCharacteristic`
  - `lynmio:hasTaskType` → PG `has_task_type` → GraphQL / JSON-LD `hasTaskType`
  - `lynmio:hasServiceTaskImplementation` → PG `has_service_task_implementation` → GraphQL / JSON-LD `hasServiceTaskImplementation`（全栈废弃旧别名 `service_connector`）
- **PostgreSQL 63 字节标识符上限兜底**：列名本身绝不缩短；仅当“表名 + 列名 + 后缀”拼出的组合索引名或约束名超过 63 字节（`NAMEDATALEN - 1`）时，允许显式指定缩短的索引名或约束名（如 `idx_tasks_func_char`）。
- **PostGraphile v5 外键字段防冲突**：当同一张表存在多个外键指向同一目标表，或自动推导的关联字段名与标量列冲突时，使用 PostgreSQL Smart Tags（`@foreignFieldName`）显式消歧，并同步登记在本文件。

### 3.2 数据库基础设施列（VocBench 中不存在）

以下列名在所有 `omc_core.*` 实体表中保持全局统一：

| SQL 列名                    | 类型          | 含义与命名约束                                                                                                           |
| :-------------------------- | :------------ | :----------------------------------------------------------------------------------------------------------------------- |
| `id`                        | `uuid`        | 数据库内部主键（注意 PostGraphile v5 `amber` 预设默认映射为 GraphQL `rowId`，除非显式覆盖 Inflector）                    |
| `entity_iri`                | `text`        | 实体全局唯一 RDF 标识符，合体 JSON-LD 时映射为 `@id`                                                                     |
| `entity_type`               | `text`        | 实体所属 OMC/本地类标识，合体 JSON-LD 时映射为 `@type`                                                                   |
| `jsonld_context_iri`        | `text`        | 带版本号的 JSON-LD `@context` IRI 引用（禁止简写为 `context_url` / `context_uri`，避免与 OMC Part 2 `Context` 概念撞词） |
| `extra_properties`          | `jsonb`       | **已在 VocBench 建模、但暂未提拔为固定列的领域属性**；键名直接保持 VocBench/JSON-LD `camelCase`，受整行校验约束          |
| `custom_data`               | `jsonb`       | （可选）**未被本体建模的自由扩展数据**，严格对齐 MovieLabs OMC-JSON `customData` 语义，不强加 SHACL 约束                 |
| `created_at` / `updated_at` | `timestamptz` | 审计时间戳                                                                                                               |

---

## 4. 方式 B 拼装与 PostGraphile v5 对齐规则

1. **禁止在 `extra_properties` 中重复存储固定列字段或 `@context`**。
2. **唯一拼装函数命名与签名**：每张 `omc_core` 实体表必须在 `omc_core` Schema 下定义**唯一**的 `STABLE` 拼装函数，命名统一为 `omc_core.<entity_singular>_to_jsonld(row omc_core.<table_name>) RETURNS jsonb`，直接接收表同名的行复合类型（Composite Type），负责将固定列按本体原名（保留 `has_`）映射后与 `extra_properties` 合并；固定列对象必须用 `jsonb_strip_nulls(...)` 剥离 `NULL` 可选列，并配合 `COALESCE(t.extra_properties, '{}'::jsonb)` 防止空值导致 `pg_jsonschema` 报类型错误。
3. **双入口强制复用（严禁双写公式）**：
   - `BEFORE INSERT OR UPDATE` 整行校验触发器必须直接调用 `omc_core.<entity_singular>_to_jsonld(NEW)` 获取待校验 JSON-LD；
   - `api` Schema 的对外版本化视图必须直接调用 `omc_core.<entity_singular>_to_jsonld(t) AS as_jsonld`（若以 PostGraphile v5 独立计算字段暴露，在 `api` Schema 内建极简 `STABLE` 包装函数透传调用它）。
   - 严禁在触发器与 `api` 视图中各自重复手写 `jsonb_build_object(...) || extra_properties`。
4. **提拔固定列同步规则**：后续将属性从 `extra_properties` 提拔为固定 SQL 列时，仅需同步修改底表 DDL 与该唯一拼装函数，确保入库校验结构与对外输出结构零漂移。

   ```sql
   -- 全库唯一的 JSON-LD 拼装函数（剥离 NULL 可选固定列，避免触发 JSON Schema 非 null 类型报错）
   CREATE OR REPLACE FUNCTION omc_core.task_to_jsonld(t omc_core.tasks)
   RETURNS jsonb LANGUAGE sql STABLE AS $$
     SELECT jsonb_strip_nulls(
       jsonb_build_object(
         '@context', t.jsonld_context_iri,
         '@id', t.entity_iri,
         '@type', t.entity_type,
         'hasTaskType', t.has_task_type,
         'hasTaskFunctionalCharacteristic', t.has_task_functional_characteristic,
         'hasTaskStructuralCharacteristic', t.has_task_structural_characteristic,
         'hasServiceTaskImplementation', t.has_service_task_implementation
       )
     ) || COALESCE(t.extra_properties, '{}'::jsonb);
   $$;

   -- 触发器内复用：omc_core.task_to_jsonld(NEW)
   -- api 视图内复用：SELECT ..., omc_core.task_to_jsonld(t) AS as_jsonld FROM omc_core.tasks t;
   ```
5. **PostGraphile v5 词形精简**：默认启用 `@graphile/simplify-inflection` 精简关联与查询命名；个别需覆盖的字段优先通过 PostgreSQL Smart Tags（`@name` / `@foreignFieldName`）声明，并同步登记在本文件中。

---

## 5. UI 人类显示名 vs 机器标识符分层规范

1. **默认显示名规则**：UI 人类可读标签默认按 **`skos:prefLabel` → `rdfs:label`** 优先级从本体读取，不额外自造 `displayName` 字段。
2. **SHACL `sh:name` 窄列局部覆盖**：仅在极少数窄列（如大纲表格或紧凑筛选器）确实无法容纳完整标签时，允许在 SHACL `sh:PropertyShape` 上通过 `sh:name` 声明局部视图显示名覆盖（例如 `lynmio:hasServiceTaskImplementation` 在窄列标 `sh:name "Implementation"`），绝不污染本体 `skos:prefLabel` 与底层机器字段名。
3. **关键概念跨层映射对照表**：

| 语义概念 / 本体定义                        | VocBench / SHACL 形态                                                                                                                                        | PostgreSQL 列名                      | GraphQL / JSON-LD 键名            | 默认 UI 标签 / SHACL 窄列覆盖                       |
| :----------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------- | :-------------------------------- | :-------------------------------------------------- |
| 任务功能分类                               | `omc:hasTaskFunctionalCharacteristic`                                                                                                                        | `has_task_functional_characteristic` | `hasTaskFunctionalCharacteristic` | `skos:prefLabel`（可按视图标 `Functional Class`）   |
| 任务结构分类                               | `omc:hasTaskStructuralCharacteristic`                                                                                                                        | `has_task_structural_characteristic` | `hasTaskStructuralCharacteristic` | `skos:prefLabel`（可按视图标 `Structural Class`）   |
| 任务执行类型（双层特化）                   | `lynmio:hasTaskType`（`rdfs:subPropertyOf omc:hasTaskStructuralCharacteristic`；值域 `lynmio:TaskType rdfs:subClassOf omc:TaskAsStructure`；非 `bpmn` 前缀） | `has_task_type`                      | `hasTaskType`                     | `skos:prefLabel`（`sh:name "Task Type"`）           |
| 服务任务执行器（废弃 `service_connector`） | `lynmio:hasServiceTaskImplementation`                                                                                                                        | `has_service_task_implementation`    | `hasServiceTaskImplementation`    | `skos:prefLabel`（窄列 `sh:name "Implementation"`） |
| 数字文档                                   | `omc:DigitalDocument`（原生复用，禁止降级 `schema:DigitalDocument`）                                                                                         | 表 `omc_core.digital_documents`      | 类型 `DigitalDocument`            | `skos:prefLabel`                                    |
| 分发渠道                                   | `omd:DistributionChannel`（保留 `omd:`）                                                                                                                     | 表 `omc_core.distribution_channels`  | 类型 `DistributionChannel`        | `skos:prefLabel`                                    |

---

## 6. WS-HumanTask 1.1 流转与元数据辅助表规范（`013` 全量结项）

- **默认任务类型（`#3` / `#4`）**：新建与批量导入默认写入 `has_task_type = 'abstract_task'`（禁止再写 `"task"`，禁止写入功能类）；全栈清除 `taskKind`、`InlineTaskKind` 及误用 `taskType` 的旧别名，统一使用 `hasTaskType` / `hasTaskStructuralCharacteristic` / `hasTaskFunctionalCharacteristic`。
- **协议操作名去前缀（`#7`）**：WS-HumanTask 1.1 系统协议操作名直接采用 `exit`、`error`（取消 `protocol_` 前缀；`error` 对人类 UI 不可见）。
- **独立操作名拆解（`#8`）**：取消复合操作双键，拆分为独立操作名 `suspend` / `suspend_until`、`approve_review` / `reject_review`。
- **流转角色传参（`#10`）**：新流转接口与前端统一按 WS-HumanTask 角色名传参：`actualOwnerId`、`potentialOwnerIds`、`reviewerId`；界面开关改名为 `includeAssignmentOps`（新 Phase 2 表不再沿用非标 `assignee_id`）。
- **`isSkipable` 拼写（`#11`）**：全栈统一单 `p`（`isSkipable` / `is_skipable` / `requires_skipable`），严格对齐 OASIS WS-HumanTask 1.1 官方 XSD。
- **Task 终态可用性（`#12`）**：`TaskAvailability` 终态统一使用 `"final"`，与非 Task 实体的 `"closed"` 严格隔离。

### 6.1 `omc_meta.skos_concepts` 列名规范（`#5` 决议）

| SQL 列名             | 约束 / 类型        | 语义来源与命名铁律                                                                                           |
| :------------------- | :----------------- | :----------------------------------------------------------------------------------------------------------- |
| `concept_iri`        | `text PRIMARY KEY` | 完整绝对 IRI（严禁使用 CURIE 作为主键或外键）                                                                |
| `scheme_iri`         | `text NOT NULL`    | 对应 `skos:inScheme`，完整绝对 IRI；建 `UNIQUE (scheme_iri, concept_iri)` 防串词（废除旧 `scheme` 手编缩写） |
| `exact_match_iri`    | `text`（可选）     | 对应 `skos:exactMatch`，完整绝对 IRI（废除旧 `omc_iri`）                                                     |
| `notation` / `curie` | `text`（可选）     | 非主键辅助列，仅用于人类易读短码的日志与调试展示                                                             |
| `pref_label`         | `text NOT NULL`    | 对应 `skos:prefLabel`                                                                                        |

### 6.2 `workflow.task_transition_rules` 列名规范（`#9` 决议）

- **Schema 归属**：必须归属 `workflow` Schema（严禁放入 `omc_core`）。
- **核心列**：`from_status_iri`、`to_status_iri`、`operation_code`、`actor_kind`（`CHECK (actor_kind IN ('human', 'system'))`）。
- **废除与禁区**：明文废除旧的 `group`、`actionScope`、`scope`、`is_human_ui_visible`；严禁在该表中出现 `ui_placement`（纯 UI 弹窗位置与菜单分组留前端配置或下沉 `app` Schema）。

---

## 7. 重型本体边界与运行底座命名红线（路线 A 锁定）

### 7.1 路线 A 切分铁律

- **领域与业务语义全量入本体**：凡表达业务、领域、制片、协作与溯源语义的字段，一律进入 VocBench 严格按 MovieLabs OMC 原生类层级与中间节点细分（如 `omc:FileDetails`、`omc:VersionInfo` / `omc:RevisionInfo` / `omc:VariantInfo`、`omc:ParticipantAsFunction`、`omc:Shot`、`omc:CameraMetadata`、`omc:Slate`、`omc:DigitalDocument`），禁止以扁平游离列绕过本体。

### 7.2 冻结项（`PENDING_OMC_SUBDIVISION`）

- 存量尚未完成 OMC 细分的领域列统一标记为 `PENDING_OMC_SUBDIVISION` 并冻结，禁止扩枚举或新增游离业务列，待对应域在 VocBench 精修后逐域迁移替换：
  - `omc_core.assets` 技术列（除 `r2_object_key` 外）
  - `omc_core.contexts` 帧规格列（`frame_start`、`frame_end`、`fps`）
  - `omc_core.participants.department`
  - `omc_core.digital_documents` / `documents` 领域列（如 `doc_type`）
  - 非 Task `omc_core.entities.status`
  - `omc_core.distribution_channels` 表
  - `omc_core.tasks.assignee_id`（待收口对齐 WS-HumanTask `actual_owner_id`）

### 7.3 唯一合法的本体外“运行底座（Runtime Substrate）”4 组列

1. **物理路由与行级审计**：`id`、`entity_iri`、`entity_type`、`jsonld_context_iri`、`extra_properties`、`custom_data`、`created_by`、`created_at`、`updated_at`、`deleted_at`、`archived_at`
2. **鉴权与 RLS**：`oidc_sub`、`role_tier`、`is_active`、`email`
3. **底层存储与协同/编辑器载荷**：`r2_object_key`、`yjs_state`、`content_json`、`content_md`
4. **纯前端界面与快捷方式**：`sort_order`、`icon`、`planned_at`、`external_links`（及纯界面隐藏语义下的 `defer_until`）

### 7.4 非本体列 3 条硬规则

1. **物理隔离**：所有纯前端视图、个人排程、深链快捷方式（`app.entity_ui_state`、`app.task_personal_schedule`、`app.saved_views`、`app.view_configs`、`app.lens_definitions`、`app.user_preferences`、`app.prov_activities`）一律落入 `app` Schema，工作流引擎表一律落入 `workflow` Schema；历史 UI 列（`sort_order`、`external_links`、`defer_until`、`planned_at`）已通过 `0030` 迁移全量迁出 `omc_core`，`omc_core` 仅保留 8 张纯本体核心表。
2. **字面隔离黑名单**：非本体列严禁使用 `has_*`、`is_*_of`、`omc_*`、`omd_*`、`prov_*`、`dcat_*`、`lynmio_*` 前缀；严禁新增裸 `status`、`type`、`role`、`state`、`category`。
3. **4 种底座命名模板（PG 全小写 `snake_case`）**：
   - 外部技术/存储绑定：`<vendor/tech>_<noun>`（如 `oidc_sub`、`r2_object_key`、`yjs_state`）
   - 非语义序列化载荷：`<name>_<format>`（如 `content_json`、`content_md`）
   - DB 行生命周期与权限：`<verb_past>_at` / `<verb_past>_by`、`is_<adj>` / `<scope>_tier`（如 `deleted_at`、`archived_at`、`is_active`、`role_tier`）
   - 前端界面列（仅限 `app` Schema）：`sort_order`、`ui_<prop>`

### 7.5 新字段二选一准入卡口

- **路径 1 — 领域事实或业务状态**：必须先在 VocBench 建模，再通过机械落库（或入 `extra_properties`）同步至 PostgreSQL 与 GraphQL。
- **路径 2 — 运行底座技术列**：严格套用 7.4 第 3 条的 4 种模板，UI 类必须进 `app` Schema，并在迁移脚本注释中显式标注 `-- non-ontology: runtime substrate`。

### 7.6 `omc:CreativeWork` 与文档类资产（`omc:DigitalDocument` / `lynmio-docs`）语义区分红线

- **`omc:CreativeWork`**：仅表达要创作与发行的**抽象内容作品本身**（如动画短片、MV、番剧、原创 IP 作品），绝不用于存放具体文档文件或文档站点。
- **工作室管线规范、SOP、技术架构文档（如 `lynmio-docs` / Zensical / MkDocs 技术文档）**：属于 **`omc:Asset`**（结构为 `omc:DigitalDocument` / `omc:DigitalStructuredDocument`，功能角色挂 **`omc:TechnicalReferenceMaterial`**，必要时用 `omc:isTechnicalReferenceMaterialFor` 关联到对应管线实体或上下文）。
- **某部作品的世界观设定、美术 Bible、剧本大纲**：文档载体本身依然是 **`omc:DigitalDocument`**（属于 `omc:Asset`），功能角色挂 **`omc:CreativeReferenceMaterial`** 或 **`omc:Script`**，再通过原生关系（`omc:isCreativeReferenceMaterialFor` / `omc:hasContext`）连向那部作品对应的 **`omc:CreativeWork`**。
- **工程边界**：富文本编辑器载荷（`yjs_state`、`content_json`、`content_md`）属于运行底座，绝不改变文档在本体与 JSON-LD 中的 `omc:DigitalDocument`（`Asset` 子类）身份。
