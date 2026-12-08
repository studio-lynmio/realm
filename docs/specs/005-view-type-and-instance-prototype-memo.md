# SDD 005: Cognitive View Presets (`Engage / Triage / Organize / Reflect / Custom`) & Outliner Zoom-In

- **Status**: Approved Design (Ready for Implementation)
- **Date**: 2026-12-09
- **Scope**: `apps/web/src/domain/`, `apps/web/src/ui/`, `apps/web/src/features/workbench/`, `apps/web/src/pages/`

## 1. 核心架构：Maya / PS 式全局 Preset 下拉 + 局部 Custom 非破坏性覆盖

将视图配置收敛为 **「全局认知工作模式（View Presets）」+「每 Context 独立自定义（Custom）」+「全局列模板（Column Presets）」**，消除繁琐的手动批量复制/推送弹窗：

### 1.1 四个内置认知模式（基于认知负荷理论、GTD 与精益 TOC）

| Preset ID  | 展示名         | 理论依据                                    | 默认参数组合                                                                                                                                                                                            |
| :--------- | :------------- | :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `engage`   | **`Engage`**   | GTD _Engage_ + 认知负荷最小化（心流执行）   | `visibility: "available"`, `groupBy: "priority"`, `showDescriptions: true`, `dimUnavailable: true`, `showContextBadge: true`, `showDependencyBadges: false`, `showSubtaskBadge: true`                   |
| `triage`   | **`Triage`**   | Lean WIP + Goldratt TOC（例外管理与清卡点） | `visibility: "remaining"`, `groupBy: "status"`, `showDescriptions: true`, `dimUnavailable: true`, `showContextBadge: true`, `showDependencyBadges: true`, `showSubtaskBadge: true`                      |
| `organize` | **`Organize`** | GTD _Organize_ + 认知组块化（Chunking）     | `visibility: "remaining"`, `groupBy: "none"`, `showDescriptions: true`, `dimUnavailable: false`, `showContextBadge: true`, `showDependencyBadges: true`, `showSubtaskBadge: true`                       |
| `reflect`  | **`Reflect`**  | GTD _Reflect_ + 元认知全景监控              | `visibility: "all"`, `showArchived: false`, `groupBy: "context"`, `showDescriptions: false`, `dimUnavailable: false`, `showContextBadge: false`, `showDependencyBadges: true`, `showSubtaskBadge: true` |
| `custom`   | **`Custom`**   | 局部覆盖态                                  | 读取当前 `context:<id>:<viewType>`（或 `<domain>:<perspective>:<viewType>`）在 `omc_core.view_configs` 独立保存的配置                                                                                   |

### 1.2 非破坏性覆盖规则

- **选内置 Preset（`Engage / Triage / Organize / Reflect`）**：作为**全局激活态**（切左侧 Context 时保持当前 Preset，例如开 `Reflect` 一路扫遍所有项目），且**非破坏性覆盖**当前画面，不洗掉该 Context 原本存好的 `Custom` 配置。
- **在预设下临时改了 `Group / Filter / ⋯`**：
  - 胶囊状态变为 **`Engage •`**（Modified 标记），右上角出现轻量 `Save view ▾`：
    - `Save to this context (Custom)`：把当前参数存为该 Context 的 `Custom` 并切到 `Custom`；
    - `Reset to Engage`：一键还原干净的 `Engage` 预设；
    - `Save as new preset…`：把当前参数存为自定义全局 Preset（写入 `omc_core.view_configs` 的 `scope_key = "global:view_presets"`）。
- **选 `Custom`**：立刻切回当前 Context 自己保存的参数。

## 2. Tier 2 View Controls Bar 布局

```text
[ ⊞ Triage ▾ ]  [ Group: Status ]  [ Filter: Remaining ]  [ ⋯ ]        [ Save view ▾ ] | [ 🔍 ]  [ ⚙ ]  [ Add Task ]
```

- 最左侧新增紧凑的 **Preset 下拉胶囊**（类似 Maya Workspace 切换器），每项右侧用浅色副标题展示摘要（如 `Status · Remaining`）。
- 保留现有的 `Group`、`Filter`、`⋯`（Display 开关）及右侧 `🔍`、`⚙`（`Autosave`、`Expand/Collapse all`、`Columns Preset`）、`Add Task`。
- **个人 × Context 独立折叠态**：大纲节点折叠状态继续按 `localStorage` `realm.collapsedTasks.<sub|role>.<scopeKey>` 独立持久化，不污染团队配置。

## 3. 术语统一：`Focus` → `Zoom in`

- 将大纲任务行与详情页中“钻入单条任务子树”的操作文案从 `Focus` 统一改为大纲标准术语 **`Zoom in`**（如 `Zoom in` / `Zoom in to subtask`），避免与工作心智模式产生歧义。
