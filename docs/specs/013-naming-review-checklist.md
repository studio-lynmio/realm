# Task 分类 & 任务流转命名审批表

> **怎么审**：每条只看「现在有什么问题 → 建议改成什么」，直接勾选 `[x]` 就行。想改别的词直接在「备注」里写。
> 代码文件路径统一收在最底部的附录里，正文不塞路径噪音。

---

## 第一部分：Task 分类（结构类 SC / 功能类 FC）

背景：数据库已经规范成 **结构类**（`task_structural_class`，管它是人工任务/自动服务/里程碑）和 **功能类**（`task_functional_class`，管它是动画/绑定/特效/审核）。
现在乱的地方是：**前端很多页面没改完，新旧名字混着显示；本体配置里还混进了假 OMC 词。**

### 1. 高级筛选器下拉框里出现重复选项

- **现在的问题**：任务筛选器的字段下拉框里，同时出现了新旧 4 个重复项（`Task Structural Class` 和旧的 `Task Kind`、`Task Functional Class` 和旧的 `Discipline / Type`），而且筛选器默认列表里甚至还没换上新名字。
- **建议**：下拉框只留规范的 3 个（**Task Structural Class / Task Functional Class / Service Connector**）；旧名字只留在后台兼容老视图，不再给用户看到。
- **审批**：
  - [x] 同意，只保留规范字段
  - [ ] 保留现状
  - 备注：Service Connetor叫什么好 感觉像是随便命名的。Service Task 什么什么（这其实是拓展出来的servuce tasks细分类型不在BPMN官方标准里）
  - **最终决议（已锁定）**：全栈废弃 `service_connector`，统一照抄 VocBench 原生属性 `lynmio:hasServiceTaskImplementation`（PG `has_service_task_implementation` / GraphQL & JSON-LD `hasServiceTaskImplementation`）；窄列 UI 可通过 SHACL `sh:name "Implementation"` 局部覆盖。

### 2. 列表（Outliner）列选项缺「功能类」

- **现在的问题**：大纲视图可选列里同时有 `Task Type`、`Task Kind`、`Structural Class`，唯独少了 `Functional Class`。
- **建议**：统一成 **Structural Class（结构类）** + **Functional Class（功能类）** 两个列，去掉旧列名。
- **审批**：
  - [x] 同意统一（按最终决议落盘）
  - [ ] 保留现状
  - 备注：显示名字和真名字不需要一样。显示名字短一点吧。对了我们用的就是 omc:Task Strutral Class里面自建的 bpmn:xxxx lynmio:xxxx 这个可以直接display name叫 Task Type 没问题，底层走 OMC，只有显示名字允许用 Task Type，给人类看的！！机器代码统一用struacal class, FUnctional Class 我还没想好帮我想一下。
  - 停停停不要把这些高模糊到一起 把 bpmn:tasktype 算到task strucral class的一种，别让这俩互相代替。
  - 我们只有 SC FC class，没有 SC FC propreties吗。
  - **最终决议（已锁定）**：
    1. 机器标识符全栈原样照抄本体并保留 `has_` 前缀：`has_task_functional_characteristic` / `has_task_structural_characteristic` / `has_task_type`（GraphQL/JSON-LD 为 `camelCase`）。
    2. `TaskType` 双层特化（不带 `bpmn` 前缀，不与 `TaskAsStructure` 画等号）：`lynmio:TaskType rdfs:subClassOf omc:TaskAsStructure .`、`lynmio:hasTaskType rdfs:subPropertyOf omc:hasTaskStructuralCharacteristic .`。
    3. UI 显示名默认读取 `skos:prefLabel` → `rdfs:label`；窄列局部覆盖通过 SHACL `sh:name` 实现（如 `sh:name "Task Type"`）。

### 3. 新建任务 / 批量导入还在写入已废弃的 `"task"`

- **现在的问题**：数据库已经把默认结构类从 `"task"` 升级为 BPMN 标准的 `"abstract_task"`，但前端新建任务和 CSV 批量导入兜底还在写 `"task"`（批量导入甚至误把 `"task"` 填进了功能类里）。
- **建议**：新建和导入统一默认结构类为 `abstract_task`，功能类单独填专业工种（如 `modeling` / `animation`）。
- **审批**：
  - [x] 同意修正
  - [ ] 保留现状
  - 备注：**最终决议（已锁定）**：新建和导入默认写入 `has_task_type = 'abstract_task'`（禁止再写 `"task"`，禁止写入功能类）。

### 4. 代码里残留的旧别名清理（`taskType` / `taskKind` / `InlineTaskKind`）

- **现在的问题**：前端状态机判断审核任务、快捷建任务栏、本地 Mock 审计日志里，还在混用旧名 `taskType` 和 `taskKind`。
- **建议**：统一全部改读 `taskFunctionalClass` 和 `taskStructuralClass`，清理旧别名。
- **审批**：
  - [x] 同意一并清干净
  - [ ] 暂时不动
  - 备注：**最终决议（已锁定）**：清除 `taskKind` / `InlineTaskKind` 及误用 `taskType` 的旧别名，全栈统一用 `hasTaskType` / `hasTaskStructuralCharacteristic` / `hasTaskFunctionalCharacteristic`。

### 5. 词表（SKOS）里有一列名字和内容对不上

- **现在的问题**：数据库词表里存标准 IRI 的列叫 `omc_iri`，但实际往里面塞了 `bpmn:UserTask`、`lynmio:Milestone` 等非 OMC 词；另外分类名 `task_function`（名词）和 `task_structural`（形容词）词性不对称。
- **审批**：
  - [ ] 先不动数据库表结构，记下来以后统一改（推荐，少折腾一次迁移）
  - [x] 趁这次迁移顺手把 `omc_iri` 改名 `concept_iri`（按最终决议落盘）
  - 备注：**最终决议（已锁定）**：`omc_meta.skos_concepts` 以完整绝对 IRI 作为 `concept_iri`（PK）与 `scheme_iri`（配 `UNIQUE (scheme_iri, concept_iri)` 防串词），废除旧 `omc_iri` 与 `scheme` 缩写，可选 `exact_match_iri`（`skos:exactMatch`），`notation` / `curie` 仅作非主键辅助列；业务表 SKOS 字段走 PostgreSQL 外键，SHACL Play! 开启 `Ignore constant values (sh:in / sh:hasValue)` 正交分工。

### 6. 对齐最新 OMC v2.8，清掉 11 个编造的假 `omc:` 词

- **现在的问题**（已核对本地官方 `references/OMC` v2.8）：
  1. 本体配置文件 `omc-profile.yaml` 的前缀漏了版本号（官方是 `.../schema/v2.8#`）。
  2. 父类映射写了 OMC v1.2 已废弃的 `omc:TaskFunctionalClass`（v2.8 已改名为 `omc:TaskAsFunction` 和 `omc:TaskAsStructure`）。
  3. 之前往 `omc:` 下硬编了 **11 个官方根本不存在的类**：`CreateCGModel`、`Rig`、`DevelopLook`、`Layout`、`Animate`、`ProcessCapture`、`Light`、`Render`、`MixAudio`、`Composite`、`Review`（官方 v2.8 的 `TaskAsFunction` 总共只有 14 个，我们命中了其中 9 个）。
- **建议**：不动数据库列名（官方 v2.8 的标签本来也叫 `Task functional class` / `Task structural class`），只修正 `omc-profile.yaml`：升级 v2.8 前缀、改映射到 `omc:TaskAsFunction`，并把那 11 个工作室自建工种迁回 `lynmio:` 命名空间。
- **审批**：
  - [x] 同意，严格对齐 OMC v2.8 + 假 `omc:` 全迁回 `lynmio:`
  - [ ] 暂缓处理
  - 备注：**最终决议（已锁定）**：VocBench 已清理定型为官方 OMC v2.8 词表，旧 `ontology/omc-profile.yaml`（含 11 个假 `omc:` 词）随 ADR 002 在 Phase 1 直接删除。

---

## 第二部分：任务流转（WS-HumanTask 1.1 & 012 / 013 规格）

背景：任务流转严格对照 **OASIS WS-HumanTask 1.1** 标准。`012` 已经把 4 阶段（`Initial / Active / Suspended / Final`）和 `Actual Owner` 理顺了，但还有 6 处“随手起名/前后打架”需要拍板。

### 7. 系统退出 / 协议错误的操作名要不要带 `protocol_` 前缀？

- **现在的问题**：WS-HumanTask 1.1 §8 原文叫 `exit` 和 `error`（不带前缀）；当前代码写成了 `protocol_exit` / `protocol_error`；`013` 规格里混写了 `exit` 和 `protocol_error`。
- **审批**：
  - [x] 对齐标准原文，直接叫 `exit`、`error`（推荐；其中 `error` 不在人类 UI 显示）
  - [ ] 统一保留前缀，叫 `protocol_exit`、`protocol_error`
  - 备注：**最终决议（已锁定）**：去前缀直接使用 `exit`、`error`（`error` 对人类 UI 不可见）。

### 8. 挂起定时（Until）和审核通过/驳回，怎么命名最干净？

- **现在的问题**：后端只有 `suspend` 和 `complete_review` 两个接口，但前端硬拆出 `suspend_until`、`complete_review_approve`、`complete_review_reject` 塞在另一个 `key` 字段里，导致一套操作有两套名字。
- **审批**：
  - [x] 直接拆成独立、清晰的操作名进规则表（`suspend` / `suspend_until`、`approve_review` / `reject_review`），彻底取消双键（推荐）
  - [ ] 后端保持 2 个接口，前端显式写成「主操作 + 变体」
  - 备注：**最终决议（已锁定）**：取消复合操作双键，拆为独立操作名 `suspend` / `suspend_until`、`approve_review` / `reject_review`。

### 9. 操作分类字段打架（`group` / `actionScope` / `scope`）

- **现在的问题**：现在同时存在三套重叠的分组词——代码里有 `group`（lifecycle/coordination/exception/review）和 `actionScope`（status/owner/protocol），`013` 又新写了 `scope`（status/assignment/review/protocol）。结果 `claim` 既算 lifecycle 又算 owner，非常混乱。
- **建议**：只留两个互不打架的字段：
  - **语义分类（`category`）**：`lifecycle`（状态流转）/ `assignment`（指派交接）/ `review`（审核）/ `protocol`（系统协议）
  - **显示位置（`ui_placement`）**：`status_popover`（状态弹窗）/ `owner_popover`（负责人弹窗）/ `hidden`（仅系统调用，不在界面显示）
- **审批**：
  - [x] 同意，按分层边界最终决议落盘（不将 `ui_placement` 写入本体或 `workflow`）
  - [ ] 沿用现有的 `group` + `actionScope`
  - 备注：**最终决议（已锁定）**：状态进本体（VocBench + `omc_core`），流转规则进 `workflow.task_transition_rules`（`from_status_iri`、`to_status_iri`、`operation_code`、`actor_kind IN ('human', 'system')`，由 `api` 视图与 `VOLATILE` RPC 强隔离），`status_popover`/`owner_popover` 等 UI 排布留前端配置（或下沉 `app` Schema）；明文废除 `group`、`actionScope`、`scope`、`is_human_ui_visible` 且禁止在 `workflow` 表中出现 `ui_placement`。

### 10. 「负责人 / 候选人」传参名字四分裂

- **现在的问题**：同一个人，数据库叫 `assignee_id`，筛选器叫 `actualOwner`，流转传参叫 `targetParticipantId` / `targetParticipantIds`，界面开关叫 `includeOwnerOps`（容易和 `includeHumanTaskOps` 混淆）。
- **建议**：
  - 数据库 `assignee_id` 暂不动（避免无关大迁移）。
  - 新流转接口传参按 WS-HumanTask 角色名统一：`actualOwnerId`（委派）、`potentialOwnerIds`（提名/转发）、`reviewerId`（审核人）。
  - 界面开关 `includeOwnerOps` 改叫 `includeAssignmentOps`（指派类操作）。
- **审批**：
  - [x] 同意按 WS-HumanTask 角色名统一
  - [ ] 传参维持现有的 `targetParticipantId`
  - 备注：**最终决议（已锁定）**：统一按 `actualOwnerId`、`potentialOwnerIds`、`reviewerId`，开关改 `includeAssignmentOps`；新 Phase 2 表不再沿用非标 `assignee_id`。

### 11. `isSkipable` 单 `p` 还是双 `p`？

- **现在的问题**：数据库和前端全是单 `p`（`is_skipable` / `isSkipable`），但 `013` 规格里写成了双 `p`（`requires_skippable`）。
- **事实核对**：单 `p` 不是错别字，**OASIS WS-HumanTask 1.1 官方 XSD 拼的就是 `isSkipable`**。
- **审批**：
  - [x] 全栈统一单 `p`（对齐官方 XSD，把 `013` 改为 `requires_skipable`）（推荐）
  - [ ] 全栈改英语双 `p`（需要迁数据库和 BPMN 配置，不推荐）
  - 备注：**最终决议（已锁定）**：全栈统一单 `p`：`isSkipable` / `is_skipable` / `requires_skipable`。

### 12. `012` 规格自己打架的一处：Task 终态叫 `final` 还是 `closed`？

- **现在的问题**：`012` 前面规定「Task 终态叫 `final`，非 Task 实体才叫 `closed`」，但后面写 `TaskAvailability` 时又留了个 `"closed"`。
- **建议**：`TaskAvailability` 统一改为 **`"final"`**（即 `available | deferred | blocked | suspended | final`），彻底和资产/上下文的 `closed` 划清界限。
- **审批**：
  - [x] 同意统一改为 `"final"`
  - [ ] 保留 `"closed"`
  - 备注：**最终决议（已锁定）**：`TaskAvailability` 终态统一改为 `"final"`，与非 Task 实体的 `"closed"` 隔离。

---

<details>
<summary>附录：给开发/AI 执行用的代码位置索引（审批时可忽略）</summary>

- **#1 筛选器字段**：`apps/web/src/domain/taskFilterFields.ts:170–225`、`apps/web/src/ui/filter/TaskFilterBuilder.tsx:89–106`
- **#2 Outliner 列**：`apps/web/src/ui/outliner/outlinerTypes.ts:27–29, 50–53`
- **#3 废弃 `"task"` 兜底**：`apps/web/src/features/workbench/useWorkbenchActions.ts:98, 193`、`apps/web/src/features/workbench/BatchImportModal.tsx:79`
- **#4 旧别名清理**：`apps/web/src/domain/stateMachine.ts:942`、`apps/web/src/domain/types.ts:624`、`apps/web/src/domain/clients/mockClient.ts:589, 600`、`apps/web/src/ui/InlineTaskComposer.tsx:21, 41–42, 80`
- **#5 SKOS 词表**：`db/migrations/0022_task_ontology_columns_and_bpmn_taxonomy.sql:212–235`
- **#6 OMC v2.8 IRI**：`ontology/omc-profile.yaml:13, 222–385`（对照 `references/OMC/OMC-RDF/OntologyMediaCreation-OMC/omc.ttl`）
- **#7 协议操作名**：`db/functions/0004_task_humantask_rpcs.sql:1754, 1869`、`apps/web/src/domain/types.ts:424–425`、`docs/specs/013-ws-humantask-transition-ssot.md` §3.2
- **#8 复合操作双键**：`apps/web/src/domain/stateMachine.ts:448–493, 666–670`
- **#9 分类字段**：`apps/web/src/domain/stateMachine.ts:346–347`、`docs/specs/013-ws-humantask-transition-ssot.md` §3.1
- **#10 Owner 传参**：`apps/web/src/domain/types.ts:432, 444–445, 456, 520–530`
- **#11 `isSkipable`**：`docs/specs/013-ws-humantask-transition-ssot.md` §3.1
- **#12 `TaskAvailability`**：`docs/specs/012-standards-aligned-terminology-and-triage-filter.md` §2.3、`apps/web/src/domain/taskAvailability.ts:8, 50`

</details>
