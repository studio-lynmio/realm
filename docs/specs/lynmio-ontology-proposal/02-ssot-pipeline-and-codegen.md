# 02 — SSOT 真源流向与前后端/数据库代码生成设计（待审批）

- **状态**：待审批草案（所有选项均为待定，未默认采纳）
- **对应决策**：`00-README-and-decisions.md` 中的 **决策 2、决策 5、决策 6**

---

## 一、现状审计：为什么现在的 `generate.py` 不算真 SSOT

检查当前 `lynmio-realm/ontology/scripts/generate.py` 与下游消费情况，现状如下：

| 现有生成产物                              | 生成方式                          | 下游实际使用情况                                 | 存在的问题                                                                               |
| :---------------------------------------- | :-------------------------------- | :----------------------------------------------- | :--------------------------------------------------------------------------------------- |
| `ontology/generated/schema.sql`           | `gen-sqlddl --dialect postgresql` | **无人使用**（`db/migrations/` 完全独立手写）    | 本体改了表结构，数据库毫无感知                                                           |
| `omc-profile.schema.json` / `schema.json` | `gen-json-schema`                 | 仅作静态参考                                     | 未与前端表单/筛选器字段绑定                                                              |
| `omc-profile.context.jsonld`              | `gen-jsonld-context`              | 仅作静态参考                                     | 前缀仍指向 OMC v1.2                                                                      |
| `ontology/generated/skos_concepts.json`   | 自定义 Python 提取器              | 前端 `taskTaxonomy.ts` **仅读取了 `pref_label`** | 枚举数组、筛选器字段（`taskFilterFields.ts`）、DB `0022` 的 `INSERT VALUES` 全部手抄重复 |

**核心结论**：只要“枚举列表 + 标签 + 筛选元数据 + DB 约束/词表”不是从同一个真源自动生成的，命名规范无论定得多细，后续开发都会再次漂移。

---

## 二、SSOT 真源流向的 3 种模式对比（对应决策 2）

### 选项 A：以 VocBench 3 导出的 `.ttl` 为唯一真源（单向编译）

- **流向**：`VocBench 3 编辑` → 导出 `lynmio-profile.ttl`（进 Git）→ 脚本转成 `omc-profile.yaml`（只读中间物）→ `generate.py` 生成 DB SQL & 前端 TS。
- **优点**：彻底杜绝双向同步冲突，人只认 VocBench 这一处入口，多命名空间语义最纯正。
- **难点**：VocBench 偏语义建模（OWL/SKOS），PostgreSQL 的工程细节（比如 `Uuid` 正则、`JsonObject`、`minimum_value: 0`、复合唯一键 `unique_keys`）在 OWL 里表达起来比较啰嗦，需要约定注解规范。

### 选项 B：以 LinkML YAML 为唯一真源（VocBench 只做浏览/参考）

- **流向**：按命名空间拆多份 LinkML YAML（手写或用官方 Schemasheets 表格编辑）→ `gen-owl` 导出 `.ttl` 给 VocBench 浏览 + `generate.py` 生成 DB SQL & 前端 TS。
- **优点**：LinkML 对数据库类型、正则、唯一键、枚举约束的表达天然贴合软件工程，零转换损耗。
- **缺点**：VocBench 变成只读浏览器，不能直接在 VocBench 里可视化改词条并回写。

### 选项 C：分层双真源（词表归 VocBench，表结构归 LinkML）

- **流向**：
  - **受控词表层（SKOS 概念、层级树、中英文 `prefLabel`、OMC/BPMN/PROV 语义映射）**：在 **VocBench 3** 维护，导出 `lynmio-vocab.ttl`；
  - **数据模型层（Entity/Task/Asset 表结构、字段类型、必填/范围/唯一键）**：保留在 **LinkML**（`omc-schema.yaml`）；
  - **编译脚本合并**：读取 `lynmio-vocab.ttl` 自动注入/校验 LinkML `enums`，再统一编译出 DB SQL 和前端 TS。
- **优点**：各干各最擅长的活——VocBench 管你最常审的“命名、分类树、多语言标签、OMC 对齐”；LinkML 管不常变的表字段和数据库约束；两者职责边界清晰，**互不覆盖**。
- **缺点**：需要维护两个输入文件（`lynmio-vocab.ttl` + `omc-schema.yaml`），脚本比单输入稍多一步合并逻辑。

---

## 三、`ontology/scripts/generate.py` 升级规格草案（对应决策 6）

如果审批通过，升级后的 `npm run generate:ontology`（或 `uvx ... python ontology/scripts/generate.py`）将按以下 4 个阶段串行执行，**任何校验失败直接非零退出阻断提交**：

### 1. 标准合规强校验（Hard Gate）

- 读取本地官方 OMC v2.8 `omc.ttl`（路径可通过环境变量配置，默认指向本地参考库，后续也可在仓库内缓存官方发布版只读副本供 CI 使用）。
- 扫描整个本体中所有 `omc:` 前缀的 `class_uri`、`slot_uri`、`meaning`、`exact_mappings`、`close_mappings`、`broad_mappings` 和 `omc_class` 注解。
- **硬规则**：只要出现官方 `omc.ttl` 中不存在的 `omc:` IRI，立即打印具体位置并报错退出，彻底堵死“随手编造 `omc:` 标准词”的口子。
- 同时校验 `skos_broader` 指针是否存在悬空引用、枚举 key 是否符合 `snake_case` 规范。

### 2. 前端只读产物生成（`apps/web/src/domain/taxonomy.generated.ts`）

- 文件顶部带 `/* AUTO-GENERATED — DO NOT EDIT */` 标记，由编译器全量覆写。
- 计划生成内容：
  - **TS 联合类型与只读常量数组**：如 `TaskFunctionalClass` / `TASK_FUNCTIONAL_CLASSES`、`TaskStructuralClass` / `TASK_STRUCTURAL_CLASSES`、`TaskStatus` / `TASK_STATUSES`、`AssetType`、`ServiceConnectorType` 等；
  - **标签与层级映射表**：每个枚举值的 `prefLabel`（支持中/英）、`broader`（所属大类）、`defaultLensKey`、`omcIri`；
  - **筛选器字段选项元数据**：供 `TaskFilterBuilder.tsx` 和 `taskFilterFields.ts` 直接引用，彻底删掉手抄的选项列表。

### 3. 数据库增量同步 SQL 生成（严守不可变迁移红线）

- **绝对红线**：绝不修改任何已执行的历史迁移文件（如 `0018`、`0022`）。
- 产出两类产物：
  1. `ontology/generated/skos_seed.sql`：幂等的 `INSERT ... ON CONFLICT (scheme, code) DO UPDATE` 词表同步脚本，随时可比对 diff；
  2. 提供辅助命令（如 `--emit-migration`）：当枚举集合或 SKOS 词表相对上次基线发生变化时，自动生成带时间戳/序号的新增 `db/migrations/00XX_sync_ontology_vocab.sql` 草案（包含 SKOS upsert 与必要的 `ALTER TABLE ... DROP/ADD CONSTRAINT`），经人工 review 后再执行。

### 4. 只读可视化产物（对应决策 5）

- 顺带调用 LinkML `gen-erdiagram` 和 `gen-doc` 生成最新 ER 图与数据字典页面。
- **关于是否内置到 `lynmio-realm`（决策 5）**：
  - **若选“内置只读页”**：在 `apps/web` 的系统设置/文档区挂一个只读路由，直接渲染构建期生成的 JSON/Mermaid 数据字典，制片和开发不用切工具就能查字段定义，且不会引入运行时写回 Git 的风险。
  - **若选“完全放外部”**：只输出到独立静态文档或本地预览 HTML，`apps/web` 零额外体积。

---

## 四、验收标准（跑通闭环的判定条件）

当以下端到端测试一次通过时，即视为本体论重整闭环完成：

1. 在选定的上游工具中新增或修改一个测试词条的标签/映射；
2. 跑一次编译命令：
   - 故意写错一个不存在的 `omc:FakeTask` 时，编译器必须**报错拦截**；
   - 改成合法 `lynmio:` 或真实 OMC v2.8 IRI 后，编译器**一键通过**并自动更新前端 `taxonomy.generated.ts` 和 `skos_seed.sql`；
3. `apps/web` 执行 `npm run typecheck` 和 `npm test` 全绿，且没有任何手抄的枚举数组残留。
