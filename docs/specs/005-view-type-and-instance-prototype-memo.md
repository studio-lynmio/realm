# SDD 005: View Controls Overhaul, Local View Options Sync & Global Column Presets

- **Status**: Approved Design (Ready for Implementation)
- **Date**: 2026-12-09
- **Scope**: `apps/web/src/domain/`, `apps/web/src/ui/`, `apps/web/src/features/workbench/`, `apps/web/src/pages/`

## 1. Tier 2 View Controls Bar 布局与职责划分

彻底清理原来 `Subtasks` 孤立按钮与 `Remaining` 菜单职责混杂的问题，按「数据过滤 / 行内显示 / 视图治理」拆成清晰布局：

```text
[ Group: Status ]  [ Filter: Remaining ]  [ ⋯ ]          [ Save view ▾ ] | [ 🔍 ]  [ ⚙ ]  [ Add Task ]
```

- **左侧（高频视图控制）**：
  1. **`Group`**：仅控制分组维度（`Status / Stage / Priority / Context / None`）。
  2. **`Filter`**：统一收口“哪些条目进入视图”——包含 `Available / Remaining / All`、`Show Archived`、`Show Closed`（后续条件筛选器也自然长在这里）。
  3. **`⋯`（Display / 行内元素显示）**：统一收口“每条 Task 行内显示哪些信息与徽标”——`Show Descriptions`、`Show Context badge`、`Show Dependency badges`、`Show Subtask count`、`Dim Unavailable`。
- **右侧（视图治理与主动作，右对齐零抖动）**：
  1. **`Save view ▾`**（仅在当前 Context 局部配置变脏时，从右侧整组最左侧弹出）。
  2. **`🔍` Search Icon**：先占位（disabled + tooltip `Search (Coming soon)`）。
  3. **`⚙` Gear Icon（View Settings）**：集中收口视图级管理功能：
     - `Autosave view` 开关（从原 `Remaining` 菜单移入）
     - `Expand all` / `Collapse all`（全局大纲展开/折叠）
     - **Columns Preset**（选择/编辑全局共享列模板）
     - **Lightroom 局部同步**：`Copy view options`、`Paste view options`、`Push to children…`、`Pull from parent…`
  4. **`Add Task`**（主动作按钮）。

## 2. Subtasks 折叠/展开：按标准大纲编辑器交互改造

- **移除**顶部独立的 `Subtasks (Expanded / Collapsed)` 按钮。
- **局部操作（单节点子树）**：右键任意有子任务的 Task（Context Menu）提供 `Expand subtasks` / `Collapse subtasks`（仅作用于该节点及其后代）；同时支持 `Alt/Option + 点击` 展开箭头递归展开/折叠子树。
- **全局操作（全视图）**：收进右上角 **`⚙` 齿轮菜单**的 `Expand all` / `Collapse all`。
- **个人 × Context 独立持久化**：每个大纲节点（bullet point / task）的折叠/展开状态（`collapsedTaskIds`）按 **`(用户 × 当前 Context/Scope)`** 独立存于 `localStorage`（`realm.collapsedTasks.<sub|role>.<scopeKey>`），例如在父项目总览里折叠某任务、钻进子镜头里展开同一任务互不影响；不写入团队共享的 `omc_core.view_configs`，也不触发 `Save view` 脏状态。

## 3. 双轨配置架构：局部 `View Options` × 全局 `Column Presets`

两类配置的变更特征截然不同，采用最贴合使用习惯的双轨模型（零 DB 迁移，全部复用 `omc_core.view_configs`）：

### 3.1 `View Options`（局部独立 + Lightroom 同步）

- **包含**：`groupBy`、`visibility`、`showArchived`、`showClosed`、`showDescriptions`（原 `showNotes`）、`showContextBadge`、`showDependencyBadges`、`showSubtaskBadge`、`dimUnavailable`。
- **存储**：每个 Context 独立存一份，`scope_key = "context:<contextId>:<viewType>"`（兼容旧版无 `:<viewType>` 键）。
- **Lightroom 同步动作**（位于 `⚙` 菜单）：
  - `Copy view options` / `Paste view options`（跨 Context / 跨标签页）
  - `Push to children…`（弹窗支持 `Diff only` / `All` 筛选子级 + 勾选覆盖）
  - `Pull from parent…`（从祖先 Context 链选择拉取 + 差异预览）

### 3.2 `Columns`（Master Preset 一处修改、全局生效）

- **定位**：全工作室通常只需 2–4 套标准列组合（如 `Default`、`Scheduling`、`Compact`），需要**一处修改、所有绑定的 Context 同步生效**。
- **存储**：
  - 全局列模板字典存放在 `omc_core.view_configs` 的 `scope_key = "global:column_presets:<viewType>"`（包含多个命名 Preset：`{ id, name, visible: string[] }`）。
  - 每个 Context 的 `view_configs` 仅保存一个轻量引用字段 **`columnPresetId`**（默认 `"default"`）。
- **交互**：在 `⚙` 菜单的 **Columns** 子区域中：
  - 可一键切换当前 Context 绑定的列模板；
  - 勾选/取消勾选当前模板的列时，直接修改该 Master Preset 并**全局同步**到所有使用此模板的 Context（同时提供 `+ New column preset` 供特殊项目脱离默认模板）。
