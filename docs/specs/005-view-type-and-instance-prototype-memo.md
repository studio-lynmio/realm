# SDD 005: Progressive-Disclosure ViewTopBar, Per-Preset Quick Controls & 8-State Task Lifecycle

- **Status**: Approved Final Design (v2)
- **Date**: 2026-12-09
- **Scope**: `ontology/`, `db/`, `apps/web/src/domain/`, `apps/web/src/ui/`, `apps/web/src/features/workbench/`, `apps/web/src/pages/`

## 1. 8 态任务生命周期（OMC TaskStatus + `completed_at`）

取消 AI 初版僵化状态机与冗余手动 `blocked`，对齐真实 GTD + 小团队制作流，并明确拆清 **Done (`completed`)** 与 **Closed (`cancelled`)**：

| Lifecycle Phase | Status Key    | Label       | 视觉图标       | 语义与 Availability                                                          |
| :-------------- | :------------ | :---------- | :------------- | :--------------------------------------------------------------------------- |
| `not_started`   | `inbox`       | Inbox       | 灰虚线环       | 新捕获、未分拣（默认新建落点）                                               |
| `not_started`   | `planned`     | Planned     | 粉虚线环       | 已规划/排期；未设 `deferUntil` 且无未完成依赖时仍属 `available`              |
| `not_started`   | `next`        | Next        | 橙虚线环       | Next Action，立即可执行                                                      |
| `active`        | `in_progress` | In Progress | 黄扇形进度环   | 正在进行中                                                                   |
| `active`        | `paused`      | Paused      | 灰半圆环       | 临时挂起 / 等外部反馈（`availability = "paused"`）                           |
| `active`        | `in_review`   | In Review   | 青色大半进度环 | 待审核 / 确认                                                                |
| `done`          | `completed`   | Completed   | 蓝实心勾       | 已完成，计入完成率；进入时自动记录 `omc_core.tasks.completed_at`，重开时清空 |
| `closed`        | `cancelled`   | Cancelled   | 灰/红取消环    | 已作废/不做了，不计入完成率，默认隐藏                                        |

- **依赖阻塞**：完全由图关系 `DEPENDS_ON` 自动推导（上游 `status !== "completed"` 即标记 `blocked`），无需手动 `blocked` 状态。
- **状态流转**：允许任意合法 Task 状态自由流转（保留 RBAC 权限校验与 PROV-O 审计日志）。

---

## 2. Tier 2 顶栏：认知模式专属快捷栏（Per-Preset Quick Controls）

每个认知预设按需只暴露 **1–2 个与当前心智模式强相关的快捷按钮**；仅在 `Custom` 态展开完整自定义控制组；右侧常驻区保持极简。

### 2.1 五大内置认知模式 + `Custom`

| 模式           | 默认配置                                                                                                                                                                                                                                | 顶栏左侧布局                                                     |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------- |
| **`Focus`**    | `Group: Status` · `Sort: Priority` · `Filter: Available`（依赖 `deferUntil` / `DEPENDS_ON` 自动滤掉不可用项，不人工屏蔽 `planned`）                                                                                                     | `[ Focus ▾ ]`                                                    |
| **`Engage`**   | `Group: Status` · `Filter: Remaining` · 通用标准大纲模式                                                                                                                                                                                | `[ Engage ▾ ]`                                                   |
| **`Organize`** | `Group: Context` · `Filter: Remaining` · **默认开启 `monochromeBullets: true`**（左侧状态 bullet 统一灰度，避免色彩干扰结构拆解）                                                                                                       | `[ Organize ▾ ]`                                                 |
| **`Triage`**   | `Group: Status` · `Sort: Priority` · `Filter: Remaining AND (Initial OR Dependency: in [blocked, blocking] OR Due <= next_48h)` · `dimUnavailable: false` · **紧凑阻碍排查**（`showDescriptions: false`, `showDependencyBadges: true`） | `[ Triage ▾ ]`                                                   |
| **`Reflect`**  | `Group: Context` · `Filter: Completed` + **默认开启 `showClosed: true`**（含 Cancelled） · `Sort: completedAt DESC`（默认最新在最上） · 紧凑展示                                                                                        | `[ Reflect ▾ ]` `[ ↓ Newest / ↑ Oldest ]`                        |
| **`Custom`**   | 当前 Context 独立保存的 `omc_core.view_configs`                                                                                                                                                                                         | `[ Custom ▾ ]` `[ 📌 ]` `[ Group ]` `[ Filter ]` `[ ⋯ ]` `[ ⚙ ]` |

- **`📌` Pin（Drafts 同款钉子）**：
  - 存入当前 Context 的 `omc_core.view_configs`（`pinCustom: boolean`，默认 `false`）。
  - 开启后，每次切回该 Context 自动保持其 **`Custom`** 配置（不被全局心智模型覆盖）；切去未 Pin 的 Context 自动恢复全局心智模型。
- **`⋯`（Display 菜单）**：包含 `Show Descriptions`、`Show Context badge`、`Show Dependency badges`、`Show Subtask count`、`Dim Unavailable`、`Monochrome status icons`。
- **`⚙` Custom 齿轮（位于 `⋯` 右侧，仅 `Custom` 态显示）**：收口 `Autosave view` 与 Lightroom 同步（`Copy / Paste / Push to children… / Pull from parent…`）。
- **右侧常驻区**：
  `[ Save view ▾ ] | [ 🔍 ] [ ▥ Columns ] [ Add Task ]`
  - `Columns` 为独立按钮，直接展开全局共享的 `Columns Preset` 扁平菜单。

---

## 3. 大纲交互与对齐约定

- **`Expand all` / `Collapse all`**：从顶栏移除，移至 **Outliner 空白画布右键菜单**（单行右键仍保持任务菜单 + 局部 `Expand/Collapse subtasks`）。
- **主视图 Outliner vs 详情弹窗/抽屉对齐**：
  - 主视图（无 `alignGlyphToCss`）使用流内 `38px` gutter（`insetGutter = true`），表头与行 hover 从左侧 `16px` 贴边铺满；
  - 详情 Modal/Drawer（传入 `alignGlyphToCss="var(--detail-content-indent)"`）保持 `insetGutter = false` 原浮出 gutter，确保与 `Subtasks` / `Add subtask` 零像素回归。
