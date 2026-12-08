# SDD 005: Context-Scoped View Settings (`View Options` × `Columns`) & Lightroom-Style Sync

- **Status**: Approved Design (Ready for Implementation)
- **Date**: 2026-12-09
- **Scope**: `apps/web/src/domain/`, `apps/web/src/ui/`, `apps/web/src/features/workbench/`, `apps/web/src/pages/`

## 1. 核心模型：每 Context 独立配置 + 模块化参数块

不引入复杂的“命名 View Instance 后台管理”概念；回归最直观的 **每个 Context 拥有自己独立配置**，并将视图参数解耦为正交、可独立勾选同步的参数块：

- **全局 View Type（Master Layout）**：顶部 `Outliner | Grid | Kanban | Calendar | Pages` 保持全局切换，切换左侧 Context 时保留当前 View Type。
- **存储作用域键（零 DB 迁移，复用 `omc_core.view_configs`）**：
  - `scope_key = "context:<contextId>:<viewType>"`（或 `"<domain>:<perspectiveId>:<viewType>"`）。
  - 兼容读取旧版无 `:<viewType>` 后缀的扁平记录。
- **解耦为 2 个独立参数块（后续可无痛扩展 `sort`、`kanbanFields` 等）**：
  1. **`viewOptions`**：`groupBy`、`subtasksDisplayMode`、`visibility`（`available | remaining | all`）、`showArchived`、`dimUnavailable`、`showNotes`。
  2. **`columns`**：可见列集合与顺序（如 `status`、`priority`、`dates`、`source` 等）。

## 2. Lightroom 风格高级同步功能

收在视图右上角控制栏的 **View Settings (`⋯` / 齿轮或 `Save view ▾`)** 下拉菜单中，提供 4 个显式、所见即所得的同步动作：

1. **`Copy view settings`** / **`Paste view settings`**
   - 将当前 Context 的 `{ viewOptions, columns }` 复制到剪贴板状态（同步存 `localStorage`，支持跨标签页粘贴）。
   - 点 **`Paste view settings`** 弹出极简勾选弹窗（可单选或全选 `View Options`、`Columns`），预览差异后一键应用到当前 Context。
2. **`Push to children`**（父 → 子批量推送）
   - 仅当当前 Context 存在子 Context 时可用。
   - 弹窗提供两项核心控制：
     - **目标筛选**：`Diff only`（默认，仅显示与当前父级存在差异的子 Context） / `All`（全部后代 Context），支持勾选单个或多个子级；
     - **推送模块**：勾选 `View Options` 和/或 `Columns`。
   - 确认后批量写入选中子 Context 对应的 `omc_core.view_configs`，并即时刷新缓存。
3. **`Pull from parent`**（子 ← 父精准拉取）
   - 仅当当前 Context 存在祖先父级时可用。
   - 列出祖先链（由近到远，如 `厨房三步曲` → `把大象放进冰箱`），选择来源父级并勾选要拉取的模块（`View Options` / `Columns`），展示将变化的字段摘要后一键应用。
