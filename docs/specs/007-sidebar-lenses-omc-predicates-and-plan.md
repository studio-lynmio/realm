# 007 — Sidebar Lenses: Pure OMC v2.8 Entity Predicates & Phased Implementation Plan

- **Status**: Draft (Ready for Phase 1 Implementation)
- **Date**: 2026-12-09
- **Normative References**:
  - MovieLabs Ontology for Media Creation (OMC) v2.8 (`https://movielabs.com/omc/rdf/schema/v2.8`, local reference: `asset-management/references/OMC/OMC-RDF/OntologyMediaCreation-OMC/omc.ttl`)
  - W3C SKOS Simple Knowledge Organization System (`skos:broader` controlled vocabularies)
  - W3C PROV-O (`prov:wasGeneratedBy`, `prov:used`, `prov:wasDerivedFrom`)
  - W3C SHACL Design Pattern (Target Selector vs. PropertyShape Gate, implemented via LinkML JSON Schema + PostgreSQL RPCs without requiring an RDF triple store)
- **Extends / Supersedes**: Finalizes [SDD 002](./002-ontology-lenses-and-stage-decoupling.md) §2.1 & §4; sequences after [SDD 006](./006-ws-humantask-lifecycle-and-review-loop.md) (`0018_ws_humantask_lifecycle.sql`).
- **Scope**: Entity routing predicates (Lens membership), SKOS functional taxonomy, staged SHACL-style validation gates, and phased implementation plan across `ontology/`, `db/`, `apps/api/`, and `apps/web/`. _(Internal UI layouts for each module are intentionally out of scope.)_

---

## 1. 核心设计原则（Pure Ontology, Zero `domain` Hack）

1. **拒绝人造 `domain` 字段**：
   - 不在 `omc_core.entities` 或 `omc_core.contexts` 上添加 `lynmio:domain = 'film' | 'web' | 'infra'` 这类 SaaS 风格硬编码列。
   - 实体归属哪个侧边栏模块（Lens），完全由 **OMC v2.8 原生顶层本体类（OWL Class Hierarchy） + Context 语境树 + SKOS 职能词表（`skos:broader`） + 图谱关系边（`IN_CONTEXT`、`OUTPUT_OF`、`DERIVED_FROM`、`DOCUMENTS`）** 共同推导。
2. **用工程化方式落地 SHACL 的两层思想（零 RDF 引擎负担）**：
   - **Layer A — Target Selector（入模谓词 / Lens Routing）**：等价于 SHACL 的 `sh:targetClass` / `sh:targetNode`，决定某个 Entity 出现在哪些侧边栏模块中。在 PostgreSQL 中通过纯函数 `omc_core.compute_entity_lenses(entity_id)` 派生为 `lens_keys text[]`。
   - **Layer B — PropertyShape Gate（阶段质量关卡）**：等价于 SHACL 的 `sh:property`，在实体状态流转（如 `draft → approved → published`）或任务完成交接时，复用 `0003_custom_attr_schemas_and_triggers.sql` 中的 `omc_core.custom_attr_schemas` + `public.jsonb_matches_schema` 与 RPC 拓扑校验，强制拦截不合规的实体。
3. **OWL 多重归属（Multi-Membership）**：
   - 模块不是互斥文件夹。一个实体可以合法地同时命中多个 Lens（`cardinality(lens_keys) >= 1`）。例如：为镜头灯光编写的 Houdini HDA 资产归属 `rnd`，同时通过 `INPUT_TO` 参与 `shot_creation`；同一个角色概念在 `creative_development` 中以 `ConceptArt` 存在，在 `asset_creation` 中以 `CGModel`（`omc:Depiction`）存在，两者通过 `DERIVED_FROM` 关联。
4. **Creative Development 并行解耦**：
   - 电影/动画前期开发（类 Disney Filmmaking Process 前期件套：Story/Script、Concept Art、Storyboard、Animatic/Previs、Look/Style Guide）**不强行串联为线性单阶段**。同一 `NarrativeContext` 下的多个前期资产与任务并行创建，各自运行独立状态机（资产走 `AssetStatus`，任务走 SDD 006 WS-HumanTask 1.1 状态机）。

---

## 2. OMC v2.8 原生顶层锚点与 Context 层级

MovieLabs OMC v2.8 在顶层已区分三类根本不同的实体支柱，天然解决“影视制片 vs 研发工具 vs 网站/服务器运维”的边界问题：

| 顶层本体支柱（OMC v2.8）                                                                                         | 核心语义定义（`omc.ttl`）                                                               | 承接的侧边栏模块                                                                | `lynmio:` 子类拓展策略                                                                                                                                                  |
| :--------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`omc:CreativeWork`**                                                                                           | 影视/动画创意作品主体，按 `omc:MediaCreationContext` 细分语境                           | `Creative Development` / `Asset Creation` / `Shot Creation` / `Post Production` | 复用原生 `NarrativeContext`、`ProductionContext`、`ProductionSceneContext`、`EditorialSequenceContext`                                                                  |
| **`omc:Software`** / **`omc:ProceduralAsset`** / **`omc:ConfigurationFile`** / **`omc:ColorSpaceConfiguration`** | 用于媒体生产的软件、插件（`hasPlugin`）、程序化资产（HDA/节点图）与管线/色彩配置文件    | **`R&D`**                                                                       | 作为 `Asset` 职能子类映射到 `rd_tool_asset` 词表子树                                                                                                                    |
| **`omc:Infrastructure`**                                                                                         | _"The underlying systems and framework required for the production of a Creative Work"_ | **`...`（可拓展非影视模块）**                                                   | 定义 `lynmio:WebProperty ⊑ omc:Infrastructure`、`lynmio:ComputeCluster ⊑ omc:Infrastructure`、`lynmio:StudioOpsSystem ⊑ omc:Infrastructure` 等，每个子类可注册独立 Lens |

### Context 语境树映射（`ContextType`）

- **`omc:MediaCreationContext`（制片语境）**：
  - `project`（`omc:CreativeWork` / 顶层项目容器）
  - `narrative_arc` / `narrative_scene`（`omc:NarrativeContext` / `omc:NarrativeSceneContext` → 锚定 **Creative Development**）
  - `episode`、`sequence`、`shot`、`virtual_stage`（`omc:ProductionContext` / `omc:ProductionSceneContext` → 锚定 **Shot Creation**）
  - `editorial_sequence`、`reel`（`omc:EditorialSequenceContext` → 锚定 **Post Production**）
- **`omc:Infrastructure` Context（基础设施语境）**：
  - `web_property`（`lynmio:WebProperty`，如 `lynmio-www`）
  - `compute_cluster`（`lynmio:ComputeCluster`，如 `micho-vps` k3s 集群）
  - `studio_ops_system`（`lynmio:StudioOpsSystem`，通用工作室运营/IT 基础设施）

---

## 3. SKOS 受控词表层（`skos:broader`）

`omc.ttl` 明确采用 `skos:broader` 组织演进中的 `AssetAsFunction` 与 `TaskAsFunction` 分类，避免在查询层写死脆弱的深层 `IN (...)` 列表。`lynmio-realm` 在 PostgreSQL 中通过 `omc_core.skos_concepts` 表承载这两棵受控词表树：

### 3.1 `lynmio:AssetFunctionScheme`（资产职能树）

```text
asset_function (root)
├── creative_dev_asset       (lens: creative_development)
│   ├── script               (omc:Script)
│   ├── concept_art          (omc:ConceptArt)
│   ├── storyboard           (omc:Storyboard)
│   ├── animatic             (omc:AnimatedStoryboard)
│   ├── reference_pack       (omc:CreativeReferenceMaterial)
│   └── narrative_element    (omc:NarrativeContextComponent: Character/Location/Prop)
├── production_asset         (lens: asset_creation)
│   ├── character            (omc:Depiction / omc:CGAssembly)
│   ├── prop                 (omc:ProductionProp)
│   ├── environment          (omc:ProductionLocation / omc:CGAssembly)
│   ├── rig                  (omc:CG_Rig)
│   ├── lookdev              (omc:Material)
│   ├── texture              (omc:Map)
│   └── groom                (lynmio:GroomAsset ⊑ omc:CGAssembly)
├── shot_output_asset        (lens: shot_creation)
│   ├── animation_clip       (omc:AnimationShot / omc:Capture)
│   ├── camera_rig           (omc:Camera)
│   ├── fx_cache             (omc:VFX_Shot / omc:SimulationCache)
│   └── render_output        (omc:ImageSequence)
├── post_deliverable_asset   (lens: post_production)
│   ├── editorial_cut        (omc:EditorialSequence / omc:EditorialShot)
│   ├── audio_stem           (omc:AudioComposition / omc:STEM)
│   ├── printmaster          (omc:Printmaster / omc:FinalAudioDeliverable)
│   └── distribution_package (omc:Deliverable / omc:DistributionPackage)
├── rd_tool_asset            (lens: rnd)
│   ├── pipeline_tool        (omc:Software)
│   ├── procedural_asset     (omc:ProceduralAsset — Houdini HDA / GeoNodes)
│   ├── shader_library       (omc:Software / omc:MaterialLibrary)
│   └── pipeline_config      (omc:ConfigurationFile / omc:ColorSpaceConfiguration)
└── infra_asset              (lens: resolved by parent Infrastructure Context / subclass)
    ├── web_asset            (lynmio:WebAsset ⊑ omc:Infrastructure)
    ├── cluster_manifest     (lynmio:ClusterManifest ⊑ omc:ConfigurationFile)
    └── infra_runbook_asset  (lynmio:InfraAsset ⊑ omc:Infrastructure)
```

### 3.2 `lynmio:TaskFunctionScheme`（任务职能树）

```text
task_function (root)
├── creative_dev_task        (lens: creative_development)
│   ├── writing              (omc:WriteScript)
│   ├── concept_design       (omc:DevelopCreativeStyle)
│   ├── storyboarding        (omc:Previsualize)
│   └── previs               (omc:Previsualize)
├── asset_creation_task      (lens: asset_creation)
│   ├── modeling             (omc:CreateCGModel)
│   ├── rigging              (omc:Rig)
│   └── lookdev              (omc:DevelopLook)
├── shot_creation_task       (lens: shot_creation)
│   ├── layout               (omc:Layout)
│   ├── animation            (omc:Animate)
│   ├── mocap_cleanup        (omc:ProcessCapture)
│   ├── lighting             (omc:Light)
│   ├── fx                   (omc:CreateVisualEffects)
│   └── rendering            (omc:Render)
├── post_production_task     (lens: post_production)
│   ├── editorial            (omc:Edit)
│   ├── conform_finish       (omc:ConformFinish)
│   ├── titles_graphics      (omc:CreateTitles)
│   ├── audio_post           (omc:MixAudio)
│   ├── dailies_packaging    (omc:CreateEditorialDalies)
│   └── distribution         (omc:Distribute)
├── rd_engineering_task      (lens: rnd)
│   ├── tool_dev             (lynmio:DevelopPipelineTool)
│   ├── pipeline_td          (lynmio:PipelineEngineering)
│   ├── shader_rd            (lynmio:ShaderResearch)
│   └── ci_automation        (lynmio:BuildAutomation)
├── infra_ops_task           (lens: resolved by parent Infrastructure Context)
│   ├── web_maintenance      (lynmio:MaintainWebProperty)
│   ├── server_ops           (lynmio:OperateComputeCluster)
│   └── backup_security      (lynmio:AuditInfrastructure)
└── cross_cutting_task       (lens: inherited from Context / Graph — see §4.2)
    ├── compositing          (shot Context → shot_creation; editorial Context → post_production)
    └── review               (inherits from DERIVED_FROM upstream task or PART_OF parent)
```

---

## 4. 5 + 1 模块的 Entity 筛选谓词矩阵（Normative Predicates）

### 4.1 确定性入模规则表

设 `broader_of(scheme, concept_id, ancestor_id)` 表示 `ancestor_id = ANY(skos_concepts.ancestor_ids)`（含自身）：

| Lens Key（侧边栏模块）                                                                      | `Context` 入模条件                                                                                                              | `Asset` 入模条件                                                                                            | `Task` 入模条件                                                                                                                                           | 其他实体（`Document` / `DistributionChannel`）                                                                          |
| :------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| **`creative_development`**<br>Creative Development                                          | `context_type IN ('narrative_arc', 'narrative_scene')`<br>OR 存在归属其下的 `creative_dev_*` 实体（仅做分组容器时）             | `broader_of('asset', asset_type, 'creative_dev_asset')`                                                     | `broader_of('task', task_type, 'creative_dev_task')`<br>OR 所属 Context 为 `narrative_arc`/`narrative_scene` 且未显式命中其他非跨切词表                   | `Document`：通过 `DOCUMENTS` 指向任一 `creative_development` 实体                                                       |
| **`asset_creation`**<br>Asset Creation                                                      | 包含 `production_asset` 的项目/容器 Context（作为分组视图上下文）                                                               | `broader_of('asset', asset_type, 'production_asset')`                                                       | `broader_of('task', task_type, 'asset_creation_task')`<br>OR `OUTPUT_OF` 边指向 `production_asset`                                                        | `Document`：通过 `DOCUMENTS` 指向任一 `asset_creation` 实体                                                             |
| **`shot_creation`**<br>Shot Creation                                                        | `context_type IN ('sequence', 'shot', 'virtual_stage')`                                                                         | `broader_of('asset', asset_type, 'shot_output_asset')`                                                      | `broader_of('task', task_type, 'shot_creation_task')`<br>OR (`task_type = 'compositing'` AND 所属 Context 为 `shot` / `sequence` / `virtual_stage`)       | `Document`：通过 `DOCUMENTS` 指向任一 `shot_creation` 实体                                                              |
| **`post_production`**<br>Post Production                                                    | `context_type IN ('editorial_sequence', 'reel')`<br>OR (`context_type = 'episode'` AND 关联了后期剪辑/交付资产)                 | `broader_of('asset', asset_type, 'post_deliverable_asset')`                                                 | `broader_of('task', task_type, 'post_production_task')`<br>OR (`task_type = 'compositing'` AND 所属 Context 为 `editorial_sequence` / `reel` / `episode`) | `DistributionChannel`：默认全部进入 `post_production`；<br>`Document`：通过 `DOCUMENTS` 指向任一 `post_production` 实体 |
| **`rnd`**<br>R&D                                                                            | 不限（R&D 实体可归属独立工具项目，也可挂载在具体影视 `project` 下）                                                             | `broader_of('asset', asset_type, 'rd_tool_asset')`                                                          | `broader_of('task', task_type, 'rd_engineering_task')`<br>OR `task_kind = 'service_task'`<br>OR 存在 `OUTPUT_OF` / `INPUT_TO` 指向 `rd_tool_asset`        | `Document`：通过 `DOCUMENTS` 指向任一 `rnd` 实体（如技术架构 Spec）                                                     |
| **`infra:<slug>`**<br>`...` 可拓展非影视模块<br>_(如 `infra:web_ops`、`infra:cluster_ops`)_ | `context_type` 映射为 `omc:Infrastructure` 子类（如 `web_property` → `infra:web_ops`；`compute_cluster` → `infra:cluster_ops`） | `broader_of('asset', asset_type, 'infra_asset')` 且其归属 Context（含 `PART_OF` 祖先）命中该 `infra:<slug>` | `broader_of('task', task_type, 'infra_ops_task')` 且其归属 Context 命中该 `infra:<slug>`<br>OR 任意挂在 `omc:Infrastructure` Context 树下的非 R&D 任务    | `Document`：通过 `DOCUMENTS` 指向该 `infra:<slug>` 实体                                                                 |

### 4.2 关键边界条件与防泄漏不变量

1. **`omc:Infrastructure` 硬隔离规则（防止运维任务泄漏到 Post Production）**：
   - 凡是挂在 `omc:Infrastructure` 语境树（`web_property`、`compute_cluster`、`studio_ops_system`）下的实体，**绝对不会**落入 `creative_development` / `asset_creation` / `shot_creation` / `post_production`。
   - 例外仅当显式建立跨语境图谱边（例如某个 `distribution_package` 通过 `DELIVERED_TO` 发布到官网）时，按边语义引用，而非归类错误。
2. **`compositing` 双栖分流**：
   - 挂在 `shot` / `sequence` / `virtual_stage` Context 下 → `shot_creation`（镜头级单镜合成）；
   - 挂在 `editorial_sequence` / `reel` / `episode` Context 下 → `post_production`（剪辑精剪/成片级合成）。
3. **`review` 任务继承（兼容 SDD 006 WS-HumanTask Review Loop）**：
   - `task_type = 'review'` 本身不硬绑定到单一模块，按优先级沿图谱继承：`DERIVED_FROM` 上游执行任务的 `lens_keys` → 若无则取 `PART_OF` 父任务 → 若无则取所属 `context_id` 的 `lens_keys`。
4. **`Document` 零冗余传播**：
   - `Document` 不新增任何模块字段；其 `lens_keys` 由 `DOCUMENTS` 边指向的所有目标实体 `lens_keys` 的并集计算得出（若文档未关联任何目标实体但挂在 `context_id` 下，则回退继承该 Context 的 `lens_keys`）。
5. **Creative Development → Asset Creation 的非破坏式交接**：
   - 前期 `ConceptArt` / `NarrativeElement` 不通过“改 `asset_type`”变成制作资产，而是由新建的 `CGModel` / `Depiction` 通过 `DERIVED_FROM` 指向前期资产；两边的状态机和版本历史完全独立保留。

---

## 5. `ontology/omc-profile.yaml` 增量变更清单

遵循 `AGENTS.md` Spec-First 原则，所有新增枚举必须先写入 `ontology/omc-profile.yaml`（严格向后兼容现有 v1.0.0 枚举值，只增不删）：

1. **`ContextType` 新增**：
   - 制片语境：`narrative_arc` (`omc:NarrativeContext`)、`narrative_scene` (`omc:NarrativeSceneContext`)、`editorial_sequence` (`omc:EditorialSequenceContext`)、`reel` (`omc:Reel`)
   - 基础设施语境：`web_property` (`lynmio:WebProperty`)、`compute_cluster` (`lynmio:ComputeCluster`)、`studio_ops_system` (`lynmio:StudioOpsSystem`)
2. **`AssetType` 新增**：
   - Creative Dev：`script`、`concept_art`、`storyboard`、`animatic`、`reference_pack`、`narrative_element`
   - Post：`editorial_cut`、`printmaster`
   - R&D：`pipeline_tool`、`procedural_asset`、`shader_library`、`pipeline_config`
   - Infrastructure：`web_asset`、`cluster_manifest`、`infra_runbook_asset`
3. **`TaskType` 新增**：
   - Creative Dev：`writing`、`concept_design`、`storyboarding`、`previs`
   - Post：`editorial`、`conform_finish`、`titles_graphics`、`audio_post`、`dailies_packaging`
   - R&D：`tool_dev`、`pipeline_td`、`shader_rd`、`ci_automation`
   - Infrastructure：`web_maintenance`、`server_ops`、`backup_security`
4. **SKOS 注解（`annotations`）**：
   - 为每个 `AssetType` / `TaskType` / `ContextType` 枚举值补充 `skos_broader` 与 `omc_class` 注解，供 `ontology/scripts/generate.py` 自动生成 `skos_concepts` 种子数据，确保 LinkML YAML 是唯一真实来源（SSOT）。

---

## 6. 分阶段实施计划（Phased Implementation Plan）

> **前置依赖与编号约定**：本计划默认排在 SDD 006（`0018_ws_humantask_lifecycle.sql`、`0004_task_humantask_rpcs.sql`）之后；若独立先行落地，按当前 `db/migrations/` 最大序号顺延即可。所有验证均在本地 Docker PostgreSQL 沙盒（`127.0.0.1:5432`, `realm_dev` / `realm_test`）执行，绝不直连生产库。

### Phase 1 — 本体 SSOT 与 LinkML 代码生成（`ontology/`）

- **目标**：把 5 + 1 模块所需的 OMC v2.8 类映射与 SKOS 词表树纳入唯一真实来源，完成自动生成产物更新。
- **具体任务**：
  1. 编辑 `ontology/omc-profile.yaml`：按 §5 增量补齐 `ContextType`、`AssetType`、`TaskType` 及每个枚举项的 `exact_mappings` / `broad_mappings` / `annotations.skos_broader`。
  2. 扩展 `ontology/scripts/generate.py`：在现有 `gen-sqlddl`、`gen-json-schema`、`gen-jsonld-context` 之外，新增一个纯函数导出步骤，将 YAML 中的 SKOS 词表层级编译为 `ontology/generated/skos_concepts.json`（供 Phase 2 迁移或种子脚本消费）。
  3. 运行 `linkml-lint ontology/omc-profile.yaml` 与 `ontology/scripts/generate.py` 刷新 `ontology/generated/`（绝不手改生成目录）。
- **退出门槛（Verification Gate）**：
  - `linkml-lint` 0 errors；
  - 生成产物 diff 干净、幂等，现有 v1.0.0 枚举零破坏。

### Phase 2 — 数据库 SKOS 词表、Lens 谓词函数与 `pgTAP`（`db/`）

- **目标**：在 PostgreSQL 中实现零硬编码的 SKOS 词表表、可扩展 Lens 注册表与确定性实体路由函数，并用 `pgTAP` 锁死所有边界条件。
- **具体任务**：
  1. 新增迁移 `db/migrations/0019_skos_taxonomy_and_omc_lenses.sql`：
     - 更新 `omc_core.contexts`、`omc_core.assets`、`omc_core.tasks` 的 `CHECK` 约束以接纳 Phase 1 新增枚举；
     - 创建 `omc_core.skos_concepts (scheme text, concept_id text, broader_id text, omc_iri text, default_lens_key text, ancestor_ids text[] NOT NULL, PRIMARY KEY (scheme, concept_id))` 及自动维护 `ancestor_ids` 的触发器；
     - 创建 `omc_core.lens_definitions (lens_key text PRIMARY KEY, display_name text, group_kind text CHECK (group_kind IN ('core', 'extensible')), anchor_omc_class text, context_types text[], sort_order int, is_enabled bool DEFAULT true)`，预置 5 个核心模块及首批 `...` 可拓展示例（`infra:web_ops`、`infra:cluster_ops`）；
     - 灌入由 Phase 1 生成的 SKOS 词表种子数据。
  2. 新增函数文件 `db/functions/0005_lens_predicate_rpcs.sql`：
     - 实现 `omc_core.compute_entity_lenses(p_entity_id uuid) RETURNS text[]`（完整覆盖 §4.1 矩阵与 §4.2 边界：`omc:Infrastructure` 硬隔离、`compositing` 上下文分流、`review` 沿 `DERIVED_FROM` 继承、`Document` 沿 `DOCUMENTS` 传播、R&D 经 `OUTPUT_OF`/`INPUT_TO` 多重归属）；
     - 在 `api.v1_assets`、`api.v1_tasks`、`api.v1_contexts`、`api.v1_documents` 视图上暴露 `lens_keys text[]`（或提供 `api.v1_lens_entities(p_lens_key text)` 集合返回函数供 PostGraphile 高效筛选），并为高频路径补齐索引。
  3. 编写 `db/tests/06_omc_lens_predicates.sql`（`pgTAP`）：
     - 覆盖全部 5 + 1 模块正反用例；
     - 显式断言 `web_property` / `compute_cluster` 下的任务与资产**绝不**出现在 `post_production`；
     - 显式断言 `compositing`（shot vs editorial）、`review` 继承、`Document` 传播与 R&D 多重归属。
- **退出门槛（Verification Gate）**：
  - 本地 `realm_test` 全量迁移 + `pg_prove db/tests/*.sql` 100% 通过。

### Phase 3 — 分阶段 SHACL 风格质量关卡（`db/migrations/`, `db/functions/`）

- **目标**：在不引入 RDF SHACL 引擎的前提下，利用现有 `custom_attr_schemas`（`0003`）与 RPC 校验，实现模块内及跨模块交接的质量关卡。
- **具体任务**：
  1. 新增迁移 `db/migrations/0020_staged_shacl_gates.sql`：
     - 扩展或复用 `omc_core.custom_attr_schemas`，按 `(entity_kind, subtype, target_status)` 注册首批关键关卡 JSON Schema（可由 LinkML 生成片段同步）：
       - `creative_development`：`concept_art` / `script` 进入 `approved` 时校验必填评审/版本元数据；
       - `asset_creation`：`character` / `rig` / `lookdev` 进入 `published` 时校验技术交付属性（如 USD/管线路径、拓扑/绑定清单）；
       - `post_production`：`distribution_package` 进入 `approved` 时校验母版规格与目标渠道。
  2. 在 `api.transition_entity_status`（Asset/Context）及任务完成 RPC 中挂载关卡校验：
     - 校验目标状态对应的 JSON Schema（`public.jsonb_matches_schema`）+ 图谱拓扑前置条件（如 `published` 资产需存在有效 `OUTPUT_OF` 或审核通过记录）；
     - 失败时返回结构化错误码与缺失字段列表，供前端精准提示。
  3. 补充 `pgTAP` 关卡正反用例。
- **退出门槛（Verification Gate）**：
  - 合法流转通过、缺字段/缺前置边的越级流转被数据库事务级拦截，`pg_prove` 100% 通过。

### Phase 4 — PostGraphile API 暴露与前端 Lens 接入（`apps/api/`, `apps/web/`）

- **目标**：打通 GraphQL Schema 到前端侧边栏的纯数据驱动链路，消除前端对 `task_type` / `asset_type` 枚举的硬编码分组。
- **具体任务**：
  1. 导出最新 PostGraphile v5 Schema，运行 `graphql-codegen` 刷新 `apps/web/src/gql/`（绝不手改生成代码）。
  2. 更新 `apps/web/src/domain/types.ts` 与侧边栏 Lens 注册表：
     - 将 Sidebar 1 切换为正式 5 + 1 命名：**Creative Development**、**Asset Creation**、**Shot Creation**、**Post Production**、**R&D**，以及底部的 **`...` 可拓展菜单**（动态读取 `api.v1_lens_definitions` 中 `group_kind = 'extensible'` 的已启用 Lens）；
     - 列表与视图切片统一按 `lens_keys` 过滤，移除分散在组件里的临时 `taskType` 硬编码数组。
  3. 补充 `apps/web` Vitest 单测（覆盖 Lens 列表渲染、`...` 动态拓展项挂载与过滤参数生成）。
- **退出门槛（Verification Gate）**：
  - `pnpm verify`（Biome + TypeScript strict）0 errors；
  - Vitest 全部通过；
  - 新增一个非影视 `omc:Infrastructure` 模块时，只需数据库注册一条 `lens_definitions` + 对应 `ContextType`/SKOS 概念，前端无需改业务筛选代码即可在 `...` 下出现。
