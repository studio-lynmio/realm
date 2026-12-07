# SDD 001: Flexible Inline Task Creation & OmniFocus-Style Calendar Projection

- **Status**: Revised v2 (Post-Architecture Audit)
- **Date**: 2026-12-07
- **Scope**: `ontology/`, `db/`, `apps/api/`, `apps/web/`

---

## 1. 背景与设计目标

1. **ClickUp 风格灵活行内新建条（Configurable Inline Add Task Bar）**
   - 列表与子任务就地新建时，提供紧凑的横向快捷字段条（`StatusGlyph | Title Input | [可配置快捷字段槽] | Cancel | Save ↵`）。
   - **禁止硬编码字段**：快捷字段集合由声明式配置驱动（用户可自由勾选/排序，持久化到 `localStorage`，后续同步 `saved_views`）。
2. **OmniFocus 语义排期模型（替代传统 `start_at` + `due_at`）**
   - 放弃“从开始到截止拉一条失真长横杠”的做法，采用 **OmniFocus 三时间锚点 + 预估工时**：
     - `defer_until`（推迟至）：在此时间之前任务不可执行（在“可执行/Available”视角中可自动隐藏或弱化）。
     - `planned_at`（计划时间）：计划动手的时间锚点。
     - `due_at`（硬截止时间）：必须完成的最后期限（Deadline）。
     - `estimated_hours`（预估工时）：用于按工作室工作日历推算预测日程块。
3. **基于 PROV-O 状态流转的真实日历事件投影（Calendar Projection Engine）**
   - **未开始前**：根据 `planned_at` / `defer_until` + `estimated_hours` + 工作室工作日历（结合 `workDays` 与自定义 `overrides` 休息/加班区间）生成预测块（`forecast_planned`）。
   - **开始执行后**：直接消费 `omc_core.prov_activities` 的 `status_transition` 流水，按真实执行区间切分出多段独立日历事件（如 1 号 `in_progress` → 3 号暂停产生 `[1号, 3号]`；6 号恢复 → 8 号 `done` 再产生 `[6号, 8号]`）。

---

## 2. 数据库与契约演进（`db/migrations/0008_omnifocus_task_dates.sql`）

### 2.1 表结构与索引变更

1. **`omc_core.tasks` 增量字段**（保留 `start_at` 向后兼容，标为 legacy/deprecated）：
   - `defer_until timestamptz NULL`
   - `planned_at timestamptz NULL`
   - `task_kind text NOT NULL DEFAULT 'task'`（BPMN 执行形态：`CHECK (task_kind IN ('task', 'milestone', 'service_task'))`，与 OMC 工序字段 `task_type` 正交）
   - 已有：`due_at timestamptz NULL`、`estimated_hours numeric(8,2) NULL`、`actual_hours numeric(8,2) NULL`。
   - 约束：`CHECK (defer_until IS NULL OR due_at IS NULL OR defer_until <= due_at)`（允许 `planned_at` 自由提前或顺延）。
   - 列级授权：为 `studio_anon, studio_artist, studio_director, studio_admin` 补充 `GRANT SELECT (defer_until, planned_at, task_kind) ON omc_core.tasks`。
   - 视图更新：`CREATE OR REPLACE VIEW api.v1_tasks WITH (security_invoker = true)` 暴露 `t.defer_until, t.planned_at, t.task_kind`。
2. **`omc_core.prov_activities` 批量查询索引（消除 N+1）**：
   - 新增复合索引 `idx_prov_activities_type_started ON omc_core.prov_activities (activity_type, started_at)`，支持日历视图**单次批量查询**所有 `status_transition` 流水，绝不按任务循环发 N 个请求。
3. **新增 Task `'paused'` 状态（与 `'blocked'` 分离）**：
   - 在 `0008` 迁移中更新 `omc_core.entities` 的 `chk_entities_status_by_kind`，为 Task 增加 `'paused'`（`todo / in_progress / paused / blocked / in_review / done / cancelled`），明确区分**主动暂停（`paused`）**与**外部卡死（`blocked`）**。
   - 同步更新 `api.transition_entity_status` 允许 `in_progress ↔ paused`、`paused → todo / cancelled` 等流转，并在前端 `stateMachine.ts`（归属 `active` 阶段、但非 `workingStates`）与 `status-glyph/registry.ts`（`paused` 使用 `solid` 圆环 + `pause` 内芯，`blocked` 使用 `solid` 圆环 + `exclamation` 内芯）对齐。

### 2.2 RPC 签名演进与 `NULL` 清空问题（`db/functions/0001_api_rpcs.sql`）

- **防 PostgreSQL 重载冲突**：修改 `api.create_task` 与 `api.update_task` 参数列表前，必须先显式 `DROP FUNCTION IF EXISTS` 旧参数签名，并同步更新底部 `REVOKE`/`GRANT EXECUTE`。
- **解决 `COALESCE` 无法清空日期的陷阱**：
  - 现有 `api.update_task` 使用 `COALESCE(p_due_at, due_at)`，传入 `NULL` 会被视为“未修改”，导致前端无法实现 **Clear Date**。
  - 在 `api.update_task` 中新增显式清除参数：
    - `p_defer_until timestamptz DEFAULT NULL` + `p_clear_defer_until boolean DEFAULT false`
    - `p_planned_at timestamptz DEFAULT NULL` + `p_clear_planned_at boolean DEFAULT false`
    - `p_clear_due_at boolean DEFAULT false`
    - `p_clear_estimated_hours boolean DEFAULT false`
  - 更新写法：`planned_at = CASE WHEN p_clear_planned_at THEN NULL ELSE COALESCE(p_planned_at, planned_at) END`。

---

## 3. 工作室工作日历配置（Work Schedule Config + 自定义休息/加班区间）

不写死任何国家/地区节假日库，采用**常规作息 + 任意精确时间段覆写（`overrides`）**，同时支持半天休假、长假以及周末调休/赶片（初期存 `localStorage`，后续迁移至工作区配置）：

```ts
export interface ScheduleOverride {
  id: string;
  start: string; // ISO timestamptz，精确到分钟，如 "2026-12-24T14:00:00+08:00"
  end: string; // ISO timestamptz，如 "2026-12-26T23:59:59+08:00"
  kind: "off" | "work"; // "off"=该段休息（跳过）；"work"=该段强制工作（如周末调休）
  label?: string; // 可选备注，如 "圣诞休假" / "周六赶片"
}

export interface WorkCalendarConfig {
  timezone: string; // e.g. "Asia/Shanghai"
  workDays: number[]; // [1, 2, 3, 4, 5] (1=Mon .. 7=Sun)
  workStartHour: number; // e.g. 10 (10:00)
  workEndHour: number; // e.g. 19 (19:00)
  dailyCapacityHours: number; // e.g. 8
  overrides: ScheduleOverride[]; // 任意时间段休息/加班覆写（优先级高于 workDays）
  workingStates: string[]; // 默认 ["in_progress"]（paused/blocked 均不计入执行）
  minIntervalMinutes: number; // 防抖阈值，默认 15 分钟（过滤手滑误触）
  mergeGapMinutes: number; // 同日短暂停合并阈值，默认 30 分钟
  defaultEstimateHours: number; // 未填估时时的预测兜底工时，默认 2
}
```

---

## 4. 核心算法：日历投影引擎（纯函数 `apps/web/src/domain/calendarProjection.ts`）

### 4.1 复合事件结构（解决一任务多事件 ID 冲突）

```ts
export type ProjectedEventKind =
  | "actual_interval" // 来自 PROV-O 真实活跃工作区间（实色块，只读）
  | "active_ongoing" // 当前正在进行中：最近一次进入 workingState 到 now（实色呼吸块，只读）
  | "forecast_planned" // 基于 planned_at / 剩余估时按工作日分配的预测块（半透/虚线，可拖拽）
  | "defer_marker" // Defer Until 可执行起点标记（可拖拽）
  | "due_marker"; // Due 截止标记（可拖拽，过期高亮）

export interface ProjectedCalendarEvent {
  /** 复合唯一键：`${taskId}::${kind}::${segmentIndex}` */
  id: string;
  taskId: string;
  kind: ProjectedEventKind;
  title: string;
  start: Date;
  end: Date;
  editable: boolean; // 仅 forecast_planned / defer_marker / due_marker 为 true
  inferred: boolean; // true 表示无 PROV-O 历史流转时的兜底推算
  overdue?: boolean;
}
```

### 4.2 三级投影规则与边界处理

1. **批量数据输入**：日历页通过单次 GraphQL 查询拉取所有 `activityType = "status_transition"` 记录（`v1ProvActivitiesList`），按 `entityId` 分组为 `Map<string, ProvActivity[]>`。
2. **有 `status_transition` 记录（事件溯源主路径）**：
   - 按 `startedAt` 升序扫描：
     - 从非 `workingStates` 切入 `workingStates`（$t_{\text{start}}$）开启区间；
     - 切出 `workingStates`（$t_{\text{end}}$）闭合区间；
   - **防抖与合并**：丢弃时长 `< minIntervalMinutes` 的误触碎块；同一工作日内间隔 `< mergeGapMinutes` 的相邻区间合并；
   - **有效工作时段工时计算**：计算已消耗工时 `elapsedWorkingHours` 时，**仅累加落在有效工作窗口（`workDays` × `[workStartHour, workEndHour]`，再扣除 `overrides[kind="off"]` 并并入 `overrides[kind="work"]`）内的工时**（绝不把跨周末或休假期间的 48 小时计入已消耗工时）；
   - **未闭合进行中区间**：生成 `active_ongoing` $[t_{\text{start}}, \text{now}]$；若 `remainingHours = estimated_hours - elapsedWorkingHours > 0`，从 `now`（对齐到下一个有效工作时段）向后按有效工作窗口切分剩余 `forecast_planned`。
3. **无 `status_transition` 的历史/种子数据兜底（避免静默丢失）**：
   - 若当前 `task.status` 属于 `workingStates`：以 `planned_at ?? createdAt` 为起点生成 1 条 `active_ongoing`（`inferred: true`）；
   - 若当前 `task.status` 属于 `done`：以 `[planned_at ?? createdAt, updatedAt]` 生成 1 条 `actual_interval`（`inferred: true`）；
   - 若当前 `task.status` 为 `todo` / Not Started：进入未开始预测路径。
4. **未开始任务预测路径**：
   - 取锚点 $t_0 = \max(\text{planned\_at}, \text{defer\_until})$（均为空时不生成占时块，仅输出 `due_marker`）；
   - 按 `WorkCalendarConfig` 将 `estimated_hours ?? defaultEstimateHours` 切分为跳过周末与 `overrides[kind="off"]`、纳入 `overrides[kind="work"]` 的连续有效工作窗口 `forecast_planned` 块。
5. **锚点标记**：
   - 有 `due_at` 输出 `due_marker`（`now > due_at` 且未完成时 `overdue: true`）；
   - `defer_until > now` 且未开始时输出 `defer_marker`。

### 4.3 日历视图反向拖拽契约（对接 `CalendarView.tsx`）

解析 `ProjectedCalendarEvent.id`（`${taskId}::${kind}::${segmentIndex}`）：

- `forecast_planned`：拖动起点 → 调用 `updateTask({ id: taskId, plannedAt: nextStart })`；拉伸时长 → 更新 `estimatedHours`。
- `due_marker`：拖动 → 调用 `updateTask({ id: taskId, dueAt: nextStart })`。
- `defer_marker`：拖动 → 调用 `updateTask({ id: taskId, deferUntil: nextStart })`。
- `actual_interval` / `active_ongoing`：**禁止直接拖改**（弹出轻提示 `"Actual execution history is read-only"` 并回滚视图，保护 PROV-O 审计不可篡改性）。

---

## 5. 灵活行内新建条架构（严格遵守 `ui -> domain -> features -> pages`）

为严格通过 `pnpm --filter @realm/web check:layers`，**元配置与 UI 渲染器彻底分离**：

1. **纯 TS 领域配置（`apps/web/src/domain/taskFieldConfig.ts`，零 React/UI 依赖）**：

   ```ts
   export type QuickTaskFieldKey =
     | "taskType"
     | "assignee"
     | "dates"
     | "priority"
     | "estimate"
     | "context";

   export interface QuickTaskFieldMeta {
     key: QuickTaskFieldKey;
     label: string;
     defaultVisible: boolean;
   }
   ```

   - 负责字段顺序、默认显隐、`localStorage` 读写（`realm.inlineComposerFields`）与草稿校验。
2. **UI 组件（`apps/web/src/ui/InlineTaskComposer.tsx`）**：
   - 仅接收 `visibleFields`、`draft`、可选数据源（`participants` / `contexts`）及回调；
   - 渲染 ClickUp 风格单行横向新建条：`StatusGlyph | Input (Task name...) | [按 visibleFields 动态渲染的快捷图标槽] | ⚙ Fields 显隐开关 | Cancel | Save ↵`；
   - `dates` 槽点击弹出三合一 OmniFocus 日期面板（`Defer until` / `Planned` / `Due` + 一键 `Clear`）；
   - 同时复用于分组底部 `+ Add Task` 与行内 `+ Subtask`。

---

## 6. 分阶段实施路径与验收标准

1. **Stage 1 — 数据库与契约（DB + API）**：
   - 新增 `0008_omnifocus_task_dates.sql`（`defer_until`、`planned_at`、Task `paused` 状态与 `prov_activities` 复合索引）；
   - 更新 `api.create_task`、`api.update_task`（支持 `p_clear_*`）与 `api.transition_entity_status`（支持 `paused`），补 pgTAP 测试并重导 `schema.graphql` + `codegen`；
   - `client.ts` 新增批量拉取 `listStatusTransitions()`，同步更新 `stateMachine.ts`、`status-glyph/registry.ts` 与 `graphql-contract.test.ts`。
2. **Stage 2 — 投影引擎 + OmniFocus 可用性引擎（纯函数 + 边界单测）**：
   - 新增 `apps/web/src/domain/taskAvailability.ts`（`getTaskAvailability` 返回 `"available" | "deferred" | "blocked" | "paused" | "closed"`），支撑列表/看板/日历统一的 **`Available` / `Remaining` / `All`** 视角（`Available` 隐藏不可用项，`Remaining` 将不可用项压暗到 `--text-5`，`All` 展示含已关闭项并替代独立 `Show Closed` 开关）。
   - 实现 `apps/web/src/domain/calendarProjection.ts` 与 `apps/web/test/calendarProjection.test.ts`，覆盖：
     - 「1号开始 → 3号暂停 → 6号继续 → 8号完成」多区间切分；
     - 跨周末工时不误扣、预测自动跳过 `overrides[kind="off"]`（含半天/跨天休假）并纳入 `overrides[kind="work"]`（如周末赶片）；
     - 2 分钟误触碎块自动过滤；
     - 无 `status_transition` 的历史/种子任务兜底推算；
     - 复合 ID 解析与只读/可拖拽区分。
3. **Stage 3 — 灵活行内新建条**：
   - 实现 `domain/taskFieldConfig.ts` + `ui/InlineTaskComposer.tsx`（通过 `check:layers`），替换分组底 `+ Add Task` 与行内 `+ Subtask` 的单输入框。
4. **Stage 4 — 日历视图集成**：
   - 升级 `CalendarView.tsx` 与 `WorkbenchPage.tsx`（Tasks 下新增 `Calendar` 视图模式），接入批量投影事件、不同视觉样式（实色实际块 vs 半透预测块 vs 截止标）及反向拖拽拦截/更新。
