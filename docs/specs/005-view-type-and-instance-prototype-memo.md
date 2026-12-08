# SDD 005: Progressive-Disclosure ViewTopBar, Pinned Custom & Canvas Context Menu

- **Status**: Approved Final Design
- **Date**: 2026-12-09
- **Scope**: `apps/web/src/domain/`, `apps/web/src/ui/`, `apps/web/src/features/workbench/`, `apps/web/src/pages/`

## 1. Tier 2 渐进式披露布局（按需显示，零噪音）

### 1.1 选中内置认知预设（`Engage / Triage / Organize / Reflect`）时

隐藏所有 `Custom` 局部微调按钮，界面极度纯净：

```text
[ Triage ▾ ]                                                                [ 🔍 ]  [ ▥ Columns ]  [ Add Task ]
```

### 1.2 选中 `Custom` 时

在左侧就近展开该 Context 专属的自定义控制组（避免左选 Custom、右找设置）：

```text
[ Custom ▾ ] [ 📌 ] [ Group: Status ] [ Filter: Remaining ] [ ⋯ ] [ ⚙ ]   [ Save view ▾ ] | [ 🔍 ] [ ▥ Columns ] [ Add Task ]
```

- **`📌` Pin（Drafts 同款钉子）**：
  - 存入当前 Context 的 `omc_core.view_configs`（`pinCustom: boolean`，默认 `false`）。
  - 开启后，即使全局处于 `Engage / Triage / Organize / Reflect` 模式，每次切回这个被 Pin 住的 Context 都会自动保持为它的 **`Custom`** 配置（不被全局心智模型覆盖）；切去其他未 Pin 的 Context 时自动恢复全局心智模型。
- **`Group` / `Filter` / `⋯`（Display 开关）**：仅在 `Custom` 态下显示于左侧。
- **`⚙` Custom 齿轮（位于 `⋯` 右侧）**：仅收口与 `Custom` 相关的设置与同步工具：
  - `Autosave view`
  - `Copy view options` / `Paste view options`
  - `Push to children…` / `Pull from parent…`
- **右侧常驻区（大幅瘦身）**：
  - `Save view ▾`（仅 `Custom` 变脏且未开 Autosave 时在右侧最左弹出，零位移）
  - `🔍` Search（占位）
  - **`▥ Columns`**：由原右侧齿轮独立拆出，专管全局共享的 `Columns Preset`（切换模板、编辑列、`+ New column preset`）
  - `Add Task`

## 2. 大纲 `Expand all` / `Collapse all` 归位

- 从顶部栏彻底移除 `Expand all` / `Collapse all`。
- 移至 **Outliner 空白画布右键菜单（Canvas Context Menu）**：在 Outliner 空白区域右键即可 `Expand all` / `Collapse all`（单条 Task 右键继续保留局部 `Expand subtasks` / `Collapse subtasks`，状态按 `个人 × Context` 存于 `localStorage`）。

## 3. 四个内置认知模式（保持不变）

- **`Engage`**（`Priority · Available`）
- **`Triage`**（`Status · Remaining`）
- **`Organize`**（`Outline · Remaining`）
- **`Reflect`**（`Context · All · Compact`）
- **`Custom`**（当前 Context 独立保存的配置）
