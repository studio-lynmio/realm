# ADR 002: Pure W3C Ontology SSOT & Whole-Row JSON-LD Validation

- **Status**: Accepted (Supersedes ADR 001 Section 3: Ontology SSOT)
- **Date**: 2026-12-13

## Context

`ADR 001` originally specified `LinkML` (`ontology/omc-profile.yaml`) as the ontology single source of truth (SSOT). After deploying **VocBench 3** (`[https://ontology.lynmio.com/vocbench3/](https://ontology.lynmio.com/vocbench3/)`) with official MovieLabs OMC v2.8 imported as our authoritative RDF editor, maintaining both LinkML (YAML-first) and VocBench 3 (RDF-first) creates dual-SSOT drift, while a custom `generate.py` script introduces fragile translation debt and diverges from standard W3C Semantic Web tooling.

Additionally, `realm` accepts writes from multiple entry points (**PostGraphile v5**, **SpiffWorkflow**, and **Windmill**), requiring database-layer semantic validation that preserves clean relational indexing without duplicating `@context` inside raw JSONB payloads or hand-slicing generated JSON Schemas.

## Decision

We lock the Phase 1 ontology architecture and its Phase 2 storage/validation contract as follows:

### 1. Pure W3C Dual-File SSOT (Remove LinkML & Custom `generate.py`)

LinkML and custom `ontology/scripts/generate.py` are permanently retired in favor of two pure W3C RDF files:

- **`ontology/lynmio-profile.ttl` (VocBench 3 SSOT, one-way incremental export)**
  - Maintained exclusively inside VocBench 3 via incremental transactions (preserving `History`; `clearData` / `loadRDF` overwrites are forbidden).
  - Contains **only** Studio Lynmio OWL extension properties (`lynmio:*`, including the 13 `owl:ObjectProperty` predicates under `lynmio:realmRelation`) and the **7 English-only (`@en`) SKOS `ConceptScheme`s**.
- **`ontology/lynmio-shapes.shacl.ttl` (Brought forward to Phase 1, Git-managed & loadable in VocBench)**
  - Declares Studio Lynmio data constraints, required fields, cardinalities (`sh:maxCount 1`, etc.), and controlled vocabulary bindings using W3C SHACL (`sh:NodeShape` + `sh:targetClass omc:*`), rather than encoding validation rules as OWL superclass restrictions.

### 2. Native Class Reuse, Unwrapping & Layer Separation

- **Direct reuse of native upstream classes**: Delete `lynmio:Entity` and all 6 redundant `lynmio:*` wrapper subclasses (`Asset`, `Task`, `Participant`, `Context`, `ProvActivity`, `Document`). Reuse native classes directly:
  - `omc:Task`, `omc:Asset`, `omc:Participant`, `omc:MediaCreationContext`
  - `omc:DigitalDocument` (verified in local `omc.ttl:745`, `rdfs:subClassOf omc:DocumentAsset`; never downgrade to `schema:DigitalDocument`)
  - `omd:DistributionChannel` (verified in local `omd.ttl:167`)
  - `prov:Activity`
- **Remove non-existent `omc:Entity`**: Verified absent from `omc.ttl`. Generic relation properties use multi-valued `schema:domainIncludes` / `schema:rangeIncludes` listing concrete OMC classes (or `owl:Thing`), eliminating abusive `rdfs:domain` / `rdfs:range` inferences.
- **Two-layer `TaskType` specialization (no `bpmn` prefix, no equivalence with `TaskAsStructure`)**:
  - Model `lynmio:TaskType rdfs:subClassOf omc:TaskAsStructure .` and `lynmio:hasTaskType rdfs:subPropertyOf omc:hasTaskStructuralCharacteristic .` using `schema:domainIncludes omc:Task` and `schema:rangeIncludes lynmio:TaskType` (never `rdfs:domain`/`rdfs:range`; real types and vocabulary constraints live in SHACL, while BPMN 2.0 correspondences use `skos:exactMatch` / `rdfs:seeAlso`).
  - Retire `service_connector` across the stack in favor of VocBench property `lynmio:hasServiceTaskImplementation` (SHACL `sh:name` may override narrow UI columns to `"Implementation"`).
- **Prefix & external standard alignment**:
  - Fix prefix collision: bind `omd:` to MovieLabs OMD and restore `schema:` to `[https://schema.org/](https://schema.org/)`.
  - Align `prov:` predicates using `rdfs:subPropertyOf`.
  - Annotate OASIS WS-HumanTask 1.1 (`htd:`) references strictly as provenance metadata (`rdfs:seeAlso`, etc.) because WS-HumanTask publishes XSD only and no official OWL ontology; never fabricate `htd:` property IRIs.
  - Handle future OMC upgrades (e.g., v2.8 → v3.0) via centralized `@prefix` / `@context` configuration rather than private wrapper classes.
- **Sink application/engine tables out of the ontology**: `SavedView`, `WorkflowDefinition`, `WorkflowInstance`, and the relational primary-key table `omc_core.entities` belong to the application/storage layer and are maintained solely in Phase 2 PostgreSQL migrations (`app` and `workflow` schemas for views/workflows).

### 3. Pure W3C Verification & Compilation Toolchain

- **CI Gate (`pnpm verify`)**:
  - Replaces `linkml-lint` with **ROBOT** (`robot reason` + `robot report` for OWL consistency and quality checks) and **pySHACL** (`pyshacl -m` for SHACL meta-validation and fixture instance validation).
- **Artifact Generation (`pnpm generate:ontology`)**:
  - Containerized **SHACL Play! CLI** compiles `ontology/lynmio-shapes.shacl.ttl` directly into:
    - `ontology/generated/context.jsonld` (JSON-LD `@context`)
    - `ontology/generated/entity-validation.schema.json` (or per-class schemas such as `omc-task.validation.schema.json`, Draft 2020-12)
  - **`robot query` (SPARQL)** exports controlled vocabulary lists from the 7 SKOS `ConceptScheme`s for Phase 2 PostgreSQL dictionary table (`omc_meta.skos_concepts`) seeding.

### 4. PostgreSQL Storage & Whole-Row JSON-LD Validation Contract (Method B)

Phase 2–6 architecture from `starting-plan.md` remains intact (`omc_core` / `api` dual-schema migrations, where PostGraphile v5 introspects **only** the `api` schema), with all cross-layer identifier rules governed by [Cross-Layer Naming Conventions](../standards/naming-conventions.md):

- **Table Layout (Method B)**:
  - High-frequency queryable **fixed columns** (verbatim `camelCase` → `snake_case` from ontology, preserving `has_` prefix) + versioned **`jsonld_context_iri`** column + clean **`extra_properties` `JSONB`** column (for modeled properties not yet promoted to fixed columns) + optional **`custom_data` `JSONB`** column (strictly aligned with OMC-JSON `customData` for unmodeled free-form data, unvalidated by SHACL).
  - `@context` and fixed-column fields are **never** duplicated inside `extra_properties`.
  - Full semantic JSON-LD reads are assembled dynamically via `api` schema Views and PostGraphile v5 `STABLE` computed fields, reusing the single per-table helper defined in [Cross-Layer Naming Conventions](../standards/naming-conventions.md).
- **Whole-Row Trigger Validation (No Unwrapping)**:
  - Because **PostGraphile v5**, **SpiffWorkflow**, and **Windmill** all write to PostgreSQL, validation stays at the PostgreSQL layer.
  - Instead of single-column `CHECK` constraints or stripping `@context` / slicing `#/$defs`, a `BEFORE INSERT OR UPDATE` trigger assembles `fixed columns + jsonld_context_iri + extra_properties` into a complete JSON-LD object and validates it directly against the full SHACL Play!-generated JSON Schema stored in `omc_meta.validation_schemas` (keyed by `entity_type` + `jsonld_context_iri`).

#### 推理与校验执行边界（OWL 与 SHACL 协同条款）

1. **CI 阶段独立执行模型级检查（OWL 一致性与 Meta-SHACL）**
   - VocBench 导出的本体、SKOS 词表与 SHACL 形状（`.ttl`）提交至 Git 时，CI 流水线必须独立执行两项静态门禁：① 使用 OWL 推理机校验本体逻辑一致性与类可满足性；② 使用官方 Meta-SHACL（`shacl-shacl`）校验 SHACL 形状图自身的语法与结构合法性。
   - 本阶段仅校验“概念模型与规则定义”，不混入业务实例数据；任一项未通过即阻断合并与下游 Schema 生成。

2. **运行态关闭 OWL 推理，离线分析严格按“先验后推”解耦**
   - **写入运行态**：PostgreSQL 全路径写入（PostGraphile v5 / SpiffWorkflow / Windmill）彻底关闭 OWL 推理，仅通过方式 B 入库前触发器调用 `pg_jsonschema`（或替代执行器 `pyshacl` 且显式锁定 `inference="none"`）执行封闭世界校验，严禁在校验前运行开放世界推理，防止推理机自动补全类型或关系而掩盖脏数据。
   - **离线图谱分析态**：当需将 PostgreSQL 导出的 JSON-LD 用于跨项目知识图谱或语义推理时，必须严格按**“SHACL 入口校验（关推理）→ OWL/RDFS 推理补全 →（按需）SHACL 结果复核”**的顺序分阶段执行。

3. **SHACL 规则直接约束具体子属性，不依赖属性继承推理**
   - 鉴于 W3C SHACL Core 仅原生识别类继承（`rdfs:subClassOf`）、不原生执行属性继承推理（`rdfs:subPropertyOf`），所有面向业务实体的 `sh:PropertyShape` 必须通过 `sh:path` 直接绑定具体落库子属性（如 `lynmio:hasTaskType`、`lynmio:hasServiceTaskImplementation`）。
   - 禁止仅对抽象父属性（如 `omc:hasTaskStructuralCharacteristic`）声明必填或值域约束并指望运行时推理向上归并，以确保在无推理运行态下校验行为 100% 确定，并与 PostgreSQL 方式 B 映射保持严格一致。

#### SKOS 词表标识与双门禁分工（#5 决议）

1. **数据库主键与外键统一使用完整绝对 IRI（Full IRI）**
   - `omc_meta.skos_concepts` 以完整绝对 IRI 作为主键（`concept_iri`）及词表归属键（`scheme_iri`，并建 `UNIQUE (scheme_iri, concept_iri)` 以支持按词表防串词约束），可选同步 `skos:exactMatch` 至 `exact_match_iri`。
   - 严禁使用前缀缩写（CURIE，如 `lynmio:user_task`）作为数据库主键或外键；人类易读短码仅可作为非主键辅助列（`notation` / `curie`）供日志与调试展示。

2. **动态词表校验由 PostgreSQL 外键与 JSON Schema 正交分工**
   - 业务表中的 SKOS 词表字段通过 PostgreSQL 原生外键指向 `omc_meta.skos_concepts` 保证取值合法性（含词表归属防串词）。
   - 使用 SHACL Play! 生成校验用 JSON Schema 时，开启 `Ignore constant values (sh:in / sh:hasValue)` 选项：JSON Schema 仅校验字段符合合法 IRI 格式，不硬编码词表 `enum` 死名单，避免格式冲突并确保 VocBench 增删词条时无需重编 JSON Schema。

#### 工作流状态机与 UI 呈现分层边界（#9 决议）

1. **状态进本体，流转操作进 `workflow`，UI 排布留前端**
   - **领域与本体层（VocBench + `omc_core`）**：仅建模客观任务状态（同步至 `omc_meta.skos_concepts`）及实体当前状态列；严禁将前端操作分类、弹窗位置（`ui_placement`）或按钮可见性写入本体或 `omc_core`。
   - **流程规则与安全门层（`workflow` + `api`）**：WS-HumanTask 的流转操作及状态跳转规则统一落库于 `workflow.task_transition_rules`，并通过 `actor_kind`（`human` / `system`）做强权限隔离；由 `api` 层视图/计算字段仅向前端暴露 `actor_kind = 'human'` 的可用操作列表，并由 `api` 层 `VOLATILE` RPC 在写库事务内二次强校验。
   - **界面呈现层（前端配置 / `app`）**：`status_popover`、`owner_popover` 等纯 UI/UX 弹窗位置与菜单分组仅维护于前端配置代码（未来如需后台动态配置则下沉至 `app` Schema）。

2. **SpiffWorkflow 与 `workflow` Schema 的协作边界**
   - `workflow` Schema 为流程运行态专属持久化层：`workflow.definitions` / `workflow.instances` 承载 BPMN 引擎（SpiffWorkflow）的粗粒度流程模板与实例进度；`workflow.task_transition_rules` 承接人工任务内部精细的 WS-HumanTask 协作流转。人工任务完成后由应用层回调 SpiffWorkflow 推进至下一 BPMN 节点。

### 5. Mandatory Minimal Closed-Loop Gate Before Full Rollout

Before scaling to all classes and vocabularies, execute a minimal closed-loop verification using **`omc:Task` + 1 SKOS `ConceptScheme`** (e.g., `TaskStatusScheme`):

1. Verify **SHACL Play! CLI** generates both valid JSON-LD `@context` and complete JSON Schema, checking single-value `sh:maxCount 1` behavior and SKOS vocabulary representation (confirming `sh:in` vs. fixed-column foreign keys).
2. Test on the target PostgreSQL instance:
   - `pg_jsonschema` support for **JSON Schema Draft 2020-12**;
   - End-to-end `BEFORE INSERT OR UPDATE` whole-row JSON-LD assembly + validation trigger;
   - Whether `jsonschema_validation_errors` returns actionable field-level errors.
3. **Contingency Fallback**: If `pg_jsonschema` hits a Draft 2020-12 or extension limitation on the target PostgreSQL instance, **keep the Method B table layout unchanged** and swap only the validation executor to an application-layer validator or `pyshacl`.

- **Verification Result (2026-12-13): GO** — Tested on PostgreSQL 17.12 + `pg_jsonschema 0.3.4` in isolated `realm_test_closed_loop`: Draft 2020-12 schema natively passes `jsonschema_is_valid`, whole-row JSON-LD `BEFORE INSERT OR UPDATE` trigger validation enforces all constraints, and `jsonschema_validation_errors` returns actionable field-level errors.

## Consequences

- **Positive**:
  - Eliminates LinkML vs. VocBench 3 dual-SSOT conflict and removes custom Python ontology-parsing maintenance debt.
  - Keeps `lynmio-profile.ttl` strictly W3C-standard (OWL + SKOS) and interoperable with MovieLabs OMC/OMD and W3C PROV-O.
  - Method B + whole-row trigger validation guarantees consistent multi-writer enforcement (PostGraphile v5, SpiffWorkflow, Windmill) without polluting `extra_properties` or hand-patching SHACL Play! output.
- **Trade-offs**:
  - Requires containerized pinning of `ROBOT` and `SHACL Play! CLI` in local dev and CI to avoid host JVM/runtime drift.
  - Whole-row JSON-LD assembly inside a DB trigger adds minor write-path overhead and requires confirming `pg_jsonschema` Draft 2020-12 compatibility during the minimal closed-loop gate.
