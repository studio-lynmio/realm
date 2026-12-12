# omc:Task 最小闭环实测清单（方式 B + 整行触发器校验）

> **适用架构**：VocBench（SSOT） → SHACL Play! → PostgreSQL（方式 B 分列存储 + 整行触发器校验）→ PostGraphile v5 / SpiffWorkflow / Windmill  
> **命名遵循**：[跨层命名规范](../standards/naming-conventions.md)（全栈原样照抄本体并保留 `has_` 前缀；使用 `extra_properties`、`custom_data`、`jsonld_context_iri`、`api.*`、`omc_core.*`、`omc_meta.*`）  
> **测试范围**：仅锁定 1 个核心类（`omc:Task`）+ 1 个 SKOS 词表（`TaskStatusScheme` / `hasTaskFunctionalCharacteristic` 映射规范）  
> **归档来源**：由外部实测清单归档并同步至 `docs/specs/016-omc-task-closed-loop-verification.md`；**最终判定：GO（2026-12-13）**

---

## 一、环境与最小模型准备

- [x] **1.1 确认 PostgreSQL `pg_jsonschema` 扩展版本与能力**
  - 执行 `CREATE EXTENSION IF NOT EXISTS pg_jsonschema;`
  - 执行 `SELECT extversion FROM pg_extension WHERE extname = 'pg_jsonschema';`，记录实际版本（建议 `v0.3.3` 或 `v0.3.4`）。
  - 确认当前版本包含 `jsonschema_validation_errors(schema, instance)` 函数（用于评估能否直接吐出字段级报错）。
  - **实测记录**：在隔离测试库 `realm_test_closed_loop`（`PostgreSQL 17.12`）实测确认 `pg_jsonschema 0.3.4`，同时具备 `public.jsonschema_is_valid(json)` 与 `public.jsonschema_validation_errors(json, json)`。

- [x] **1.2 准备最小测试集（1 个 NodeShape + 1 个 SKOS 词表）**
  - 为 `omc:Task` 定义典型属性，覆盖**固定列**与**扩展属性列**两类场景：
    - 固定列属性：如 `label`（必填）、`hasTaskStatus`（关联 SKOS 词表）、`hasTaskType`（默认 `'abstract_task'`）、`hasTaskFunctionalCharacteristic` / `hasServiceTaskImplementation`。
    - `extra_properties` 属性：如 `isSkipable`（单值布尔，**务必显式声明 `sh:maxCount 1`**，防止被包装成数组）。
  - **实测记录**：使用独立最小测试 fixture（`omc:Task` + `lynmio:TaskStatusScheme`，采用显式 `lynmio:` 前缀，未触碰生产 VocBench 图谱与 `ontology/lynmio-profile.ttl`）通过 `ROBOT`（`reason` / `report`）与 `pyshacl 0.40.2`（`pyshacl -m`）正反样例校验。

---

## 二、SHACL Play! 导出完整 JSON Schema 与 `@context`

- [x] **2.1 使用 SHACL Play! 同步生成 JSON-LD `@context` 与完整 JSON Schema**
  - 导出带版本号的 `@context` 文件（例如目标引用地址 `https://lynmio.com/contexts/v0.1/task.jsonld`）。
  - 基于同一份 SHACL 与 `@context` 生成**完整 `omc:Task` JSON Schema**（**不再剥离 `@context` 壳子，不再截取 `#/$defs` 子树**）。
  - **实测记录**：容器化 `SHACL Play! CLI 0.12.7`（`eclipse-temurin:17-jre`）执行 `generatecontext` 与 `jsonschema -c` 成功生成 Draft 2020-12 完整 Schema。实测锁定规则：**形状文件必须使用显式 `lynmio:` 前缀（禁止空前缀 `""`），且向 `jsonschema -c` 传入解包后的 `@context` 内层对象**，可彻底避免 `KEYWORD_REDEFINITION` 报错。

- [x] **2.2 核查生成物关键细节**
  - 确认单值属性未被意外包装成 `array`（核对 `sh:maxCount 1` 是否生效）。
  - 确认 JSON 键名（`camelCase`）与方式 B 拼装时的映射键名 100% 一致，且 `sh:path` 直接绑定具体子属性（不依赖 `rdfs:subPropertyOf` 运行时推理）。
  - 确认 SKOS 词表在 JSON Schema 中的表现：检查是展开为 `enum`（若使用了 `sh:in`），还是仅校验 IRI 格式（若仅指向 `skos:ConceptScheme`，则确认改由 `omc_meta.skos_concepts` 外键兜底）。
  - **实测记录**：`sh:maxCount 1` 正确输出单值标量类型；`hasTaskStatus` 展开为 CURIE `enum`（`lynmio:status_created` 等）；`sh:name "Implementation"` 仅生成 Schema `"title"` 不改写机器键名；顶层包装结构固定为 `{"@context": ..., "data": [{ "id": ..., ... }]}`（`@id` 映射为 `"id"`）。

---

## 三、PostgreSQL 方式 B 建表与元数据表实测

- [x] **3.1 建立元数据表 `omc_meta.validation_schemas`（与 `omc_meta.skos_concepts`）**
  - 在 `omc_meta.validation_schemas` 中设计按 `(entity_type, jsonld_context_iri)` 索引的 Schema 注册表，将第 2 步生成的完整 `omc:Task` JSON Schema（Draft 2020-12）写入一条 `v1` 记录。
  - 建立只读词表 `omc_meta.skos_concepts` 并导入 `robot query` 导出的测试词条。
  - **实测记录**：`jsonschema_is_valid(schema_doc::json)` 返回 `t`；4 条 `TaskStatusScheme` 词条已通过 `robot query` 导出并写入 `omc_meta.skos_concepts`。

- [x] **3.2 建立方式 B 测试表 `omc_core.tasks`**
  - 固定列：`id` (`uuid`)、`entity_iri` (`text`)、`entity_type` (`text`, 默认 `'omc:Task'`)、`label` (`text`)、`has_task_type` (`text`, 默认 `'abstract_task'`)、`has_task_status` (`text`)、`has_task_functional_characteristic` (`text`)、`has_service_task_implementation` (`text`)、`is_skipable` (`boolean`)、`jsonld_context_iri` (`text`, 默认 `'https://lynmio.com/contexts/v0.1/task.jsonld'`)、`created_at` / `updated_at`。
  - 扩展属性列：`extra_properties` (`jsonb`, 默认 `'{}'::jsonb`)，**不含 `@context`、不重复存储固定列字段**；可选自由扩展列 `custom_data` (`jsonb`, 对齐 OMC-JSON `customData`，不受 SHACL 校验)。
  - **实测记录**：已在 `realm_test_closed_loop.omc_core.tasks` 建表验证。

- [x] **3.3 实现 JSON-LD 合体函数与 `api` View / PostGraphile v5 计算字段**
  - 编写可复用的 `STABLE` SQL 函数 `omc_core.task_row_to_jsonld(t omc_core.tasks)`，显式将 `snake_case` 固定列映射回 VocBench `camelCase` 键名及顶层 `{"@context": ..., "data": [{ "id": ..., ... }]}` 包装，再通过 `|| t.extra_properties` 合并输出 100% 完整的 JSON-LD。
  - 在 `api.v1_tasks` 视图中暴露 `as_jsonld`（遵循 ADR 001：PostGraphile v5 仅反射 `api` Schema）。
  - **实测记录**：`api.v1_tasks.as_jsonld` 正常合体输出，与 SHACL Play! 生成的 Schema 100% 对齐。

---

## 四、整行触发器校验与开发期迭代演练

- [x] **4.1 挂载 `BEFORE INSERT OR UPDATE` 整行校验触发器**
  - 触发器逻辑：
    1. 在入库前调用 `omc_core.task_row_to_jsonld(NEW)` 拼装成完整 JSON-LD。
    2. 按 `(NEW.entity_type, NEW.jsonld_context_iri)` 从 `omc_meta.validation_schemas` 查出对应版本的 JSON Schema。
    3. 调用 `public.jsonschema_validation_errors(v_schema::json, v_payload::json)` 执行校验；不通过则 `RAISE EXCEPTION ... USING ERRCODE = '23514'` 拦截写入并把错误详情拼进异常信息。
  - **实测记录**：触发器 `trg_validate_task_jsonld` 已挂载并实测通过。

- [x] **4.2 执行正反单元测试**
  - **用例 1（合规数据，含 `custom_data`）**：固定列与 `extra_properties` 均符合规则 → 实测 `INSERT 0 1` 成功，自由字段 `custom_data` 不受 SHACL 干扰。
  - **用例 2（缺少必填字段）**：`label = NULL` → 实测拦截并返回 `"label" is a required property`。
  - **用例 3（类型或枚举不符）**：`has_task_type = 'task'` / `extra_properties.isSkipable = "yes"` → 实测分别拦截并返回 `"task" is not one of "abstract_task", "user_task" or "service_task"` 与 `"yes" is not of type "boolean"`。
  - **用例 4（非法词表值）**：`has_task_status = ':status_unknown'` → 实测拦截并返回 `":status_unknown" is not one of ":status_in_progress", ":status_created" or 2 other candidates`。
  - **用例 5（多字段同时违规 `UPDATE`）**：一次返回全部字段级错误明细（`|` 拼接）。

- [x] **4.3 演练“开发期高频改规则”（无需 `NOT VALID`）**
  - 保留按 `v1` 规则写入的存量测试数据（`https://lynmio.com/tasks/0001`）。
  - 在 `omc_meta.validation_schemas` 中新增 `v2` 版本 Schema（新增必填扩展属性 `estimatedHours`），并将表的 `jsonld_context_iri` 默认值切换为 `https://lynmio.com/contexts/v0.2/task.jsonld`。
  - **实测记录**：① 存量 `v1` 数据查询与保留不受阻断；② 新插入 `v2` 行缺 `estimatedHours` 被拦截（`"estimatedHours" is a required property`），补齐 `{"estimatedHours": 4.5}` 后写入成功；③ 更新旧 `v1` 行仍按其绑定的 `v1` 规则校验通过（`UPDATE 1`）。

---

## 五、三端写入验证与 Go / No-Go 判定

- [x] **5.1 模拟多端写入（SpiffWorkflow / Windmill Python 写入端已实测；PostGraphile v5 延后至 Phase 2 API 联调）**
  - **Python 写入端（模拟 SpiffWorkflow / Windmill）**：通过 `psycopg` 直接写入非法数据，实测捕获 `SQLSTATE: 23514` 与完整的 `jsonschema_validation_errors` 字段级报错明细（5 项违规全部精确吐出）。
  - **PostGraphile v5 写入端**：本地尚未搭建/启动 PostGraphile v5 运行实例，非法 Mutation 报错透传与 `asJsonld` 联调**延后至 Phase 2 API 联调**，不阻塞本轮闭环判定。

### Go / No-Go 判定标准与最终结论：**GO**

| 评估维度                      | 保留 `pg_jsonschema`（Go）                                                                 | 替换校验执行器（No-Go）                                          | 实测结论                               |
| :---------------------------- | :----------------------------------------------------------------------------------------- | :--------------------------------------------------------------- | :------------------------------------- |
| **1. 扩展部署成本**           | 目标 PG 镜像可直接启用 `pg_jsonschema`（`>= v0.3.3`），无需频繁自编译维护。                | 镜像未内置，维护自定义 Rust `pgrx` 编译镜像成本过高。            | **GO**（`pg_jsonschema 0.3.4` 已内置） |
| **2. Draft 2020-12 兼容性**   | 直接吞下 SHACL Play! 生成的完整 Draft 2020-12 Schema（含 `#/$defs`），正反用例 100% 准确。 | 报元 Schema 语法错误或 `$ref` 解析失败，需手工魔改降级才能跑通。 | **GO**（`jsonschema_is_valid = t`）    |
| **3. 整行拼装与元数据表维护** | 触发器按 `(entity_type, jsonld_context_iri)` 查表校验顺畅，迭代 `v1 → v2` 零阻塞。         | 触发器拼装或每次重新编译 Schema 带来明显写入延迟瓶颈。           | **GO**（`v1 → v2` 演练全通过）         |
| **4. 报错粒度**               | 支持 `jsonschema_validation_errors`，直接返回字段级报错明细。                              | 强依赖字段级报错且当前扩展版本无法返回明细。                     | **GO**（返回完整字段级报错数组）       |

---

## 六、测不通时的平滑替代路径（备忘保留，当前无需启用）

若未来线上环境因扩展限制落入 **No-Go**，**无需推翻方式 B 表结构（固定列 + `jsonld_context_iri` + `extra_properties` + `custom_data` + `task_row_to_jsonld` 合体函数）**，仅替换安检执行器：

1. **方案 A（统一入口 + 应用层 JSON Schema）**：移除 PG 触发器中的 `pg_jsonschema` 调用；在 PostGraphile v5 中通过 `wrapPlans` + `Ajv` 校验，并要求 SpiffWorkflow / Windmill 统一走 GraphQL Mutation 或共享 Python `jsonschema` 校验层。
2. **方案 B（跳过 JSON Schema 翻译，原生 `pyshacl` 校验）**：在 Python 写入服务或流程节点中直接读取合体 JSON-LD，用 `pyshacl`（显式锁定 `inference="none"`）对着 VocBench 原始 `.ttl` 执行 100% 无损校验。
3. **方案 C（保留 PG 门禁但换扩展）**：评估替换为支持完整 Draft 2020-12 的 `pg-jsonschema-boon`。
