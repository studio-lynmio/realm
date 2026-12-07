# SDD 002 (Draft / Memo): Ontology Lenses, Dual Sidebar & Stage/Status Decoupling

- **Status**: Draft Memo (Ontology & Naming TBD — Placeholder-First)
- **Date**: 2026-12-07
- **Scope**: `ontology/`, `db/`, `apps/web/`

## 1. 核心原则（反文件夹树、反提前写死）

1. **图谱优先，不做 ClickUp 式 `Space → Folder → List` 硬层级树**：
   - 同一个实体（例如一个 3D 角色资产或宣发视频）在底层只有一份 OMC 记录，通过关系边（`PART_OF`、`INPUT_TO`、`OUTPUT_OF`、`IN_CONTEXT`、`DELIVERED_TO`、`DEPENDS_ON`）同时参与战略、立项、资产、镜头、宣发与工程视角。
2. **未定型部分先用显式占位符，绝不提前乱加枚举**：
   - 在本体分类与命名正式拍板前，尚未定型的工作域与阶段字段统一使用清晰、诚实的占位符（如 `Placeholder / Pending Ontology`），避免后续大规模数据迁移与命名返工。

## 2. 双层侧边栏蓝图（Sidebar 1 + Sidebar 2）

### 2.1 Sidebar 1（最左 56px 一级工作域，职能视角 / Lenses）

| 序号 | 工作域（暂定名）         | 定位与职责                                                          | 当前本体就绪度                                                                  |
| ---- | ------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1    | **Portfolio**            | 战略组合、跨项目盘子、里程碑与全局日历                              | 部分就绪（`Context (project)` + `Milestone` + `Calendar`），其余占位            |
| 2    | **Discovery**            | 类 Jira Product Discovery：创意/立项探索（3D 资产或社媒宣传片均可） | 待定型（先放明显占位符）                                                        |
| 3    | **Assets**               | 经典 3D 美术资产管线细分                                            | 已就绪（`Asset` + 资产类 `Task`）                                               |
| 4    | **Shots**                | 经典镜头管线（集/场/镜）                                            | 已就绪（`Context (episode/sequence/shot)` + 镜头类 `Task`）                     |
| 5    | **GTM & Ops**            | 发行上架、社媒宣传与工作室运营杂事                                  | 部分就绪（`DistributionChannel`），任务分类待定型（先占位）                     |
| 6    | **Engineering**          | TD / TA / Pipeline Engineer 工具与自动化                            | 部分就绪（`task_kind = 'service_task'`、`pipeline_tool`），分类待定型（先占位） |
| —    | **Ontology**（底部独立） | 原始全量实体入口（`All Tasks / Assets / Contexts / Channels`）      | 已就绪                                                                          |

### 2.2 Sidebar 2（200px 可折叠二级视角面板）

- 随 Sidebar 1 切换，渲染当前工作域下的 **声明式视角切片（`PerspectiveSpec`）** 与未来的 `Saved Views`，100% 复用现有 `Outliner / Grid / Kanban / Calendar` 组件。
- 未定型工作域在 Sidebar 2 与主区只展示明确的占位说明，不堆砌假菜单项。

## 3. 复合状态解耦：`Stage / Phase` × `Execution Status`

### 3.1 问题背景

真实研发/制片是非线性的，例如：**某个对象的原型已经做好了，但战略立项还没研究清楚**。如果把业务阶段（Discovery / Prototype / Production / GTM）与执行状态（Todo / In Progress / Done）硬揉进单一线性 `status` 列，就无法表达跨阶段并行或退回重评。

### 3.2 正交解耦方案（具体命名与枚举待定）

1. **`status`（纯执行态，保持稳定）**：
   - Task：`todo / in_progress / paused / blocked / in_review / done / cancelled`。
   - 职责单一：只回答“此刻手头是否在推进”，稳定驱动 PROV-O 日历投影与 OmniFocus `Available / Remaining / All`，不受业务阶段演进影响。
2. **`stage` / `phase`（业务/成熟度阶段，待定名，先占位）**：
   - 与 `status` 正交独立，互不锁死（切换阶段不强行重置执行态，变更执行态不强行限制阶段）。
   - 具体字段命名（如 `lifecycle_stage` / `phase` / `maturity`）与枚举集合待本体论定稿后确立，当前阶段如需挂接 UI/字段仅用占位符。
3. **图谱级并行解耦**：
   - 当同一资产/项目同时存在“原型已完成”与“战略立项仍在研究”时，通过挂在同一主体上的独立 `Task` 分别运行状态机（Prototype Task = `done`，Discovery Task = `in_progress`），实现天然并行、互不覆盖。

## 4. `task_type` 现状盘点与待决策命名

当前 `apps/web/src/domain/types.ts` 与 `ontology/omc-profile.yaml` 中的任务分类现状：

- **`TASK_TYPES`（12 个纯 3D/VFX 管线工序，对应 OMC `Task Functional Class`）**：
  - 资产段：`modeling`、`rigging`、`lookdev`
  - 镜头段：`layout`、`animation`、`mocap_cleanup`、`lighting`、`fx`、`rendering`、`compositing`
  - 评审与交付：`review`、`distribution`
- **`TASK_KINDS`（3 个正交的 BPMN 执行形态）**：
  - `task`（人工任务）、`milestone`（零工时里程碑）、`service_task`（自动化管线任务）

### 待决策事项（留作后续本体论评审）

1. `task_type` 是否需要重命名或拆分为更通用的职能域 + 细分子工序（以自然承接 Discovery、GTM/Ops、TA/Engineering 任务，而不破坏 3D/VFX OMC 映射）？
2. `stage / phase` 的最终字段命名、归属实体范围（仅 `Asset` / `Context`，还是全部 `Entity`），以及是否需要跨阶段的多维成熟度标记？
3. 何时把 `0006`–`0010` 迁移与新本体决策一并回写进 `ontology/omc-profile.yaml` 并解除 LinkML 生成器冻结？

## 5. 三层外链解析与继承模型（Own × Inherited × Class SOP Docs）

无需为外部链接单独建表；依托已有的 `omc_core.entities.external_links`（JSONB 数组）与本体图谱，将外链按语义来源拆为**三层正交解析**（零数据复制，前端纯函数合并投影）：

1. **Instance / Own（当前实例独有）**：
   - 存储在当前实体自身的 `external_links` 中，单条结构扩展可选字段 `inherit?: boolean`（**默认 `false`**）。
   - 通过 `Paste source` 粘贴进来的链接（如具体某条 Antigravity 对话、某个 GitHub PR、某张临时草图）默认 `inherit: false`，仅属于当前节点，绝不污染下级。
2. **Hierarchy / Inherited（图谱向上继承）**：
   - 当父任务、关联 `Asset` 或 `Context` 上某条链接显式开启 `inherit: true`（例如角色的 **Eagle 参考图文件夹**、项目的 Figma 规范）时，下级节点**不复制数据**；
   - 解析引擎沿 `PART_OF`（父任务链）及 `context_id` / `INPUT_TO`（关联 Context / Asset）向上收集 `inherit: true` 的链接，按 URL 去重并标注来源 `from: <ParentName>`（子级界面中只读防误删）。
   - _(若未来某个外部资料库需要跨无父子关系的 20+ 项目复用且单点维护，按 OMC 原生思路直接建一条 `Asset` 实体并用 `INPUT_TO` 关联即可。)_
3. **Class / SOP Docs（类级规范自动注入，`rdfs:seeAlso`）**：
   - 按实体类型或工序分类（例如 `taskType === "lookdev"`、`taskType === "rigging"`、`assetType === "character"`）自动挂载对应的 **`lynmio-docs` SOP / 管线指南链接**；
   - 初期可放轻量配置表，待 LinkML 本体解封后直接作为 `see_also` 注解挂在 `ontology/omc-profile.yaml` 的枚举定义上，改一次文档地址全工作室任务同步生效。

### UI 呈现约定

- 在实体详情页的 `Open…` 下拉菜单中按三层清晰分组展示：`Own`（可增删、可切 `Inherit`） / `Inherited`（标明来源、只读可跳父级） / `SOP Docs`（按工序自动注入、只读）。

### 3.1 Subject Stage × Kitsu Discipline Slots 呈现法则

- **Tasks Outliner 保持纯粹执行态**：Task 行仅展示 `Task.status`（`todo` / `in_progress` / `paused` / `blocked` / `in_review` / `done` / `cancelled`），不把 Subject Stage 混入任务状态；当任务按 Context 向上聚合时，通过 `Group: Context` 或行内弱化 `📁 ChildContext` 徽标保留直接归属语境。
- **Asset / Context / Shot 列表展示 Subject Stage + Per-Discipline Slots**：
  - 主体自身状态列展示宏观生命周期 Stage（如 Context 的 `planned` / `active` / `locked` / `completed` / `archived`）。
  - `Tasks` 汇总列在 `done/total` 旁渲染 **Kitsu 风格迷你工序槽位点阵（Discipline Slots）**，按子任务 `taskType` 聚合各工序的最严重/活跃状态（`blocked` > `paused` > `in_review` > `in_progress` > `todo` > `done`），悬停显示各工序精确计数（如 `Modeling · In Progress (1/2)`），一眼识别并行非线性进度。
