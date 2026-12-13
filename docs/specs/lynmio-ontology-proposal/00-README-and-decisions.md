# Studio Lynmio 本体论重整与 SSOT 工程闭环提案（总览与审批总表）

- **文档状态**：草案（未定案 — **本文及所有子文档中的选项均待审批，未默认采纳任何建议**）
- **起草日期**：2026-12-10
- **适用范围**：Studio Lynmio 本体管理工作流（VocBench 3 / LinkML）、OMC v2.8 对齐、以及 `lynmio-realm` 数据库与前端代码生成闭环
- **关联阻塞**：本提案定案并跑通最小闭环后，再恢复推进 `012`（标准命名与筛选器）、`013`（WS-HumanTask 1.1 任务流转）及 `013-naming-review-checklist.md` 的命名审批。

---

## 一、文档目录（共 4 份，按主题拆分）

1. **`00-README-and-decisions.md`（本文件）**：现状痛点、全景链路图、6 项核心决策审批总表、分阶段推进路线。
2. **`01-vocbench-and-namespaces.md`**：VocBench 3 / ROBOT / LinkML 分工、多命名空间设计、官方 OMC v2.8 全量引入 vs 裁剪对比、服务器部署与本机运行评估。
3. **`02-ssot-pipeline-and-codegen.md`**：SSOT 真源流向 3 种模式对比、`generate.py` 现状差距与升级规格（OMC v2.8 强校验、前端 TS 生成、数据库增量 SQL 生成、只读图谱）。
4. **`03-omc-v28-debt-and-migration.md`**：已查实的 OMC v1.2 旧前缀与 11 个非官方 `omc:` 词条逐项核查表、迁回 `lynmio:` 候选方案及解阻衔接顺序。

---

## 二、为什么要先停下来重整（当前已查实的 3 个痛点）

1. **上下游断裂（名义上是 SSOT，实际各写各的）**
   - 仓库里的 `ontology/omc-profile.yaml` 是纯手写的 LinkML 文件，没有经过可视化本体工具管理；
   - `ontology/scripts/generate.py` 虽然生成了 `schema.sql`，但 `db/migrations/` 并没有消费它；
   - 前端只在 `apps/web/src/domain/taskTaxonomy.ts` 里借用了生成物 `skos_concepts.json` 的 `pref_label`，而枚举数组、筛选器字段定义（`taskFilterFields.ts`）和数据库 `0022` 迁移里的 `INSERT VALUES` 全是手抄的，改一个名字要人工改四五处。
2. **标准版本与官方 IRI 发生漂移**
   - `ontology/omc-profile.yaml` 使用的仍是 OMC v1.2 旧前缀，而非本地官方参考库的 **OMC v2.8**（带 `schema/v2.8#` 的命名空间）；
   - `TaskFunctionalClass` 中混入了 **11 个官方 OMC v2.8 `omc.ttl` 中根本不存在的 `omc:` 词条**（详见 `03-omc-v28-debt-and-migration.md`），因为缺少编译期 IRI 校验，手写和 AI 补全时极易编造标准名。
3. **缺少多命名空间可视化视角**
   - 纯看 57 KB 的 YAML 很难直观审视类继承、跨命名空间对齐（`omc:`、`prov:`、`skos:`、`bpmn:`、`lynmio:`）和 SKOS 词表层级树，导致命名评审和后续任务流转开发全部卡住。

---

## 三、端到端链路全景（草案示意，具体走向由下方决策决定）

```mermaid
flowchart LR
    subgraph Upstream["上游：多命名空间可视化本体管理"]
        VB["VocBench 3 (Web UI)<br/>挂载 OMC v2.8 / PROV / SKOS / BPMN<br/>维护 lynmio: 扩展与中英文标签"]
    end

    subgraph SSOT["中游：工程真源与质量门禁"]
        TTL["lynmio-profile.ttl<br/>(版本化纯文本)"]
        SYNC["同步/转换脚本<br/>(rdflib / LinkML)"]
        YAML["ontology/omc-profile.yaml<br/>(LinkML 工程中间层)"]
        VAL["OMC v2.8 强校验<br/>比对官方 omc.ttl 白名单"]
    end

    subgraph Downstream["下游：自动生成物（前后端只读消费）"]
        DB["增量 SQL Migration<br/>SKOS 词表 + CHECK 约束"]
        FE["taxonomy.generated.ts<br/>TS 类型 / 枚举数组 / prefLabel / 筛选元数据"]
        DOC["只读可视化文档<br/>ER 图 + 词表字典 (外部或内置只读页)"]
    end

    VB -->|"导出"| TTL
    TTL --> SYNC --> YAML --> VAL
    VAL --> DB
    VAL --> FE
    VAL --> DOC
```

---

## 四、核心待审批决策总表（6 项，均未定案，请逐项打勾）

> 每一项的详细利弊分析、资源估算和技术细节分别写在 `01`、`02`、`03` 号文档中。

### 决策 1：本体编辑器的位置与部署边界（详见 `01`）

- [x] **选项 A：独立部署在自托管 k3s 集群** — 单 Pod + 内置嵌入式 RDF4J（约 1–2 GB 内存、2 Gi PVC），对接现有 Authentik OIDC，不改本体时可缩容至 `0`（可顺便下掉不再使用的 Camunda 8 释放资源）。
- [ ] **选项 B：仅在 macOS 本机独立目录运行** — 新建与 `lynmio-realm` 平级的本体工作区，需要时本地启动，不占服务器资源。
- [ ] **选项 C：其他方案 / 暂缓决定**（备注：）

### 决策 2：谁是唯一真源（SSOT）？（详见 `02`）

- [x] **选项 A：VocBench 3 导出的 `.ttl` 为唯一真源** — 人只在 VocBench 维护；脚本把 `.ttl` 同步成 `omc-profile.yaml`（LinkML 仅作工程中间层，不再手改 YAML）。
- [ ] **选项 B：LinkML YAML 为唯一真源** — 按命名空间拆多文件 YAML；需要可视化看或批量改时，用 `gen-owl` 导出给 VocBench 或用 Schemasheets 表格同步。
- [ ] **选项 C：分层双真源** — **SKOS 词表、层级与多语言标签**归 VocBench（`.ttl`）；**DB 表字段、类型、约束**归 LinkML YAML，编译脚本合并产出下游产物。
- [ ] **选项 D：其他方案**（备注：）

### 决策 3：官方 OMC v2.8 的引入边界（详见 `01`）

- [x] **选项 A：本体层全量只读引入 OMC v2.8（250 KB）+ 应用层按 Profile 激活** — VocBench 全量挂载完整 `omc.ttl`（不硬切实拍部分），工作室词条建在 `lynmio:` 下并做语义映射；下游编译只把激活词条吐给前端下拉框和数据库。
- [ ] **选项 B：先裁剪再引入** — 用 ROBOT `extract` 等工具提前切掉实拍分支，只保留 3D/虚拟制片子集。
- [ ] **选项 C：不导入完整 `omc.ttl`** — 仅在自有本体里引用 `omc:` CURIE，由编译脚本对照本地 `omc.ttl` 做白名单校验。

### 决策 4：是否引入 ROBOT 做 CI 推理与门禁？（详见 `01`）

- [ ] **选项 A：初期不上 ROBOT** — 用 Python `rdflib` + `linkml-lint` + 本地 OMC v2.8 白名单校验即可，减少工具链维护成本；日后公理变复杂再挂入 CI。
- [x] **选项 B：直接接入 ROBOT 到 CI** — 构建阶段自动执行 OWL 推理一致性检查与 SPARQL 质量门禁。

### 决策 5：`lynmio-realm` 主应用里是否内置本体页面？（详见 `02`）

- [x] **选项 A：仅内置“只读”数据字典 / ER 关系图** — 编辑留在外部 VocBench；主应用只挂构建期生成的只读视图供制片和开发查阅。
- [ ] **选项 B：主应用里完全不放** — 浏览和编辑全在外部完成，`lynmio-realm` 只消费生成的代码和 SQL。
- [ ] **选项 C：未来考虑把编辑器直接嵌入 `lynmio-realm`**（备注：）

### 决策 6：`ontology/scripts/generate.py` 升级范围（可多选，详见 `02`）

- [x] **OMC v2.8 官方 IRI 强校验**：编译时比对本地官方 `omc.ttl`，遇到不存在的 `omc:` 词条立即报错阻断。
- [x] **前端只读产物生成**：自动输出 `taxonomy.generated.ts`（TS 类型、枚举数组、中英文 `prefLabel`、筛选器字段元数据），消灭手抄。
- [x] **数据库增量同步 SQL 生成**：自动生成 SKOS 概念表与枚举约束的增量 SQL（只生成新 migration，严禁改动 `0018`/`0022` 等已执行历史迁移）。
- [x] **只读可视化预览生成**：每次编译同步产出最新 ER 图与静态文档页。

---

## 五、分阶段推进路线（等上述决策审批后按序启动，绝不抢跑）

| 阶段                      | 目标                                                  | 前置依赖     | 交付结果                                                         |
| :------------------------ | :---------------------------------------------------- | :----------- | :--------------------------------------------------------------- |
| **Phase 0（当前）**       | 你在另一边跑通 VocBench 3，并审批本提案               | 无           | 敲定 6 项核心决策 + 旧账处理时机                                 |
| **Phase 1（上游迁入）**   | 建立多命名空间项目、挂载 OMC v2.8、迁入现有结构       | 决策 1、3    | VocBench 中可直观浏览/编辑完整 `lynmio:` 本体与 OMC 映射         |
| **Phase 2（编译器闭环）** | 打通 `.ttl` ↔ LinkML 与 `generate.py` 强校验/代码生成 | 决策 2、4、6 | 一键命令同时产出通过校验的 DB SQL + 前端 `taxonomy.generated.ts` |
| **Phase 3（清债与解阻）** | 前后端切换为只读生成物，清理 OMC v1.2 旧账            | Phase 2 完成 | 彻底消除手抄漂移，正式恢复 `012` / `013` 命名审核与任务流转开发  |
