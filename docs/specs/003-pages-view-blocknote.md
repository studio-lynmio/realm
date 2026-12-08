# SDD 003: `Pages` View (BlockNote) — Nested Rich Documents, Entity Relations & Progressive Collaboration

- **Status**: Approved Architecture Spec (Ready for Milestone 1 Implementation)
- **Date**: 2026-12-09
- **Scope**: `ontology/`, `db/migrations/`, `apps/api/`, `apps/web/`

## 1. 背景与边界定位

Studio Lynmio 的文本沉淀体系明确拆分为三层，各司其职、互不越界：

| 层级                          | 承载形态                                             | 核心职责                                                                                   | 存储与发布                                        |
| :---------------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------------- | :------------------------------------------------ |
| **1. 实体速记 (`Notes`)**     | `omc_core.entities.notes`（已有，`0012`）            | 贴在单条 Task / Asset / Context 下的轻量 Markdown 速记，支持 Outliner `showNotes` 就地展开 | `omc_core.entities.notes` (`text`)                |
| **2. 工作区协作页 (`Pages`)** | **本文设计**：`realm` 内置 `Pages` View（BlockNote） | 项目 Brief、会议纪要、镜号/资产长文说明、可嵌套页面树，支持多对多关联任务与资产            | `omc_core.documents` (`jsonb` + `text` + `bytea`) |
| **3. 正式知识库 (`Docs`)**    | **Zensical**（规划中，原 MkDocs）                    | 跨项目长期沉淀的正式 SOP、管线规范、架构手册                                               | Git Docs-as-Code 静态发布                         |

### 核心设计决策

1. **命名与入口**：作为与 `Outliner | Grid | Kanban | Calendar` 并列的共享基础 `ViewMode`，UI 标签命名为 **`Pages`**（内部枚举 `pages`），在 `task` / `context` / `asset` 任意 `activeKind` 下均可见，并根据当前 `selectedContextId` 与实体类型自适应过滤左侧页面树及呈现样式。
2. **与 `entities.notes` 分离 + 一键升级**：保留现有 `entities.notes` 速记体验，不强制合并；在 `EntityNotesSection` 提供 **「Promote to Page」** 一键升级入口，将长速记转为独立 `document` 实体并自动建立 `DOCUMENTS` 关系边。
3. **仅使用 BlockNote MPL-2.0 开源核心**：只引入 `@blocknote/core`、`@blocknote/react`、`@blocknote/mantine`，**不引入任何 `@blocknote/xl-*` 收费/GPL 扩展包**（不需要多栏、官方 AI 包及 PDF/DOCX/ODT 导出器）。
4. **范围裁剪**：
   - **V1 必做**：左侧 `Pages` 嵌套树（拖拽排序/嵌套）、`Link Task or Doc`（`DOCUMENTS` 强关联）、正文 `@` 行内引用实体（自动同步 `REFERENCES` 边）、防抖自动保存 + 乐观锁、与 `entities.notes` 的一键升级。
   - **V1 不做**：Wiki 标记（`is_wiki`）、正文内嵌实时 Kanban/List 动态视图块。
   - **渐进扩展**：Phase 2 接入 **Yjs + Hocuspocus** 多人实时协同（表结构在 V1 预留 `yjs_state`）；Phase 3 复用 `/ext/presign-upload` 接入 R2 图片/附件上传。

## 2. Track A：LinkML 本体扩展（`ontology/omc-profile.yaml`）

1. **`EntityKind` 新增**：
   - `document`（`close_mappings: [schema:DigitalDocument]`）
2. **新增枚举**：
   - `DocumentType`：`page` | `brief` | `meeting_note` | `spec`
   - `DocumentStatus`：`draft` | `active` | `archived`
3. **`RelationshipType` 新增**：
   - `DOCUMENTS`：文档顶部 `Link Task or Doc` 手动建立的强关联（`Document -> Task / Asset / Context / Document`）。
   - `REFERENCES`：正文 `@` 行内提及实体时自动差量同步的弱引用边，供 Task/Asset 详情页反向查看“被哪些 Page 提及”。
4. **新增 `Document` 类（`is_a: Entity`）**：
   - `doc_type` (`DocumentType`, required)
   - `parent_doc_id` (`Document`, optional — 驱动无限嵌套树)
   - `context_id` (`Context`, optional — 为空表示 Workspace 级全局页)
   - `sort_order` (`decimal`, optional — 同级拖拽排序键，与 `0006` / `0011` 一致)
   - `icon` (`string`, optional — Emoji 或 Phosphor 图标名)
   - `content_json` (`JsonObject`, required — BlockNote 原生块数组，SSOT)
   - `content_md` (`string`, required — 同步生成的 Markdown，用于全文检索、AI 读取及导出 Zensical)

## 3. Track B：PostgreSQL Schema、RLS 与 RPC（`db/migrations/0015_documents.sql`）

### 3.1 表结构与约束

- 扩展 `omc_core.entities` 的 `entity_kind` 与 `chk_entities_status_by_kind` 约束，加入 `document`（`status IN ('draft', 'active', 'archived')`）。
- 扩展 `omc_core.relationships` 的 `relationship_type` 约束，加入 `'DOCUMENTS'` 与 `'REFERENCES'`。
- 更新 `entities_insert_policy` 与 `entities_update_policy`：允许 `studio_artist` 及以上角色创建和编辑 `document` 实体。
- 新建 `omc_core.documents` 子表：
  - `entity_id uuid PRIMARY KEY` + 复合外键 `(entity_id, entity_kind) REFERENCES omc_core.entities(id, entity_kind) ON DELETE CASCADE`
  - `doc_type text NOT NULL DEFAULT 'page'`
  - `parent_doc_id uuid REFERENCES omc_core.documents(entity_id) ON DELETE SET NULL`（带 `CHECK (parent_doc_id IS NULL OR parent_doc_id <> entity_id)`）
  - `context_id uuid REFERENCES omc_core.contexts(entity_id) ON DELETE SET NULL`
  - `sort_order double precision NOT NULL DEFAULT 0`
  - `icon text`
  - `content_json jsonb NOT NULL DEFAULT '[]'::jsonb`
  - `content_md text NOT NULL DEFAULT ''`
  - `yjs_state bytea`（不对外暴露到 `api.v1_documents` GraphQL 视图，仅供 Hocuspocus 服务端读写）
- 关键索引：
  - `idx_documents_tree (context_id, parent_doc_id, sort_order)`
  - `idx_documents_parent (parent_doc_id)`
  - `idx_documents_fts USING gin (to_tsvector('simple', content_md))`
- 暴露 `api.v1_documents`（`WITH (security_invoker = true)`），声明 `@primaryKey id` 及 `@foreignKey (parent_doc_id)` / `@foreignKey (context_id)` 供 PostGraphile v5 自动生成关联。

### 3.2 核心 PL/pgSQL RPC 契约

| RPC                                                                                                                    | 职责与关键约束                                                                                                                                              |
| :--------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.create_document(p_name, p_code, p_doc_type, p_parent_doc_id, p_context_id, p_icon, p_content_json, p_content_md)` | 生成 `DOC-XXXXXXXX` 默认编码，按同级最大 `sort_order + 1000` 追加，写入 `entities` + `documents` + `prov_activities(create)`                                |
| `api.update_document_content(p_entity_id, p_name, p_content_json, p_content_md, p_icon, p_expected_updated_at)`        | `FOR UPDATE` 行锁 + 乐观锁校验（若 `updated_at > p_expected_updated_at` 抛 `40001` 冲突）；高频自动保存只更新 `updated_at`，不刷爆 `prov_activities`        |
| `api.move_document(p_entity_id, p_new_parent_doc_id, p_sort_order)`                                                    | `WITH RECURSIVE` 祖先环检测（禁止拖入自身或任意后代），更新 `parent_doc_id` 与 `sort_order`                                                                 |
| `api.sync_document_mentions(p_doc_id, p_target_ids uuid[])`                                                            | 差量删除不再提及的 `REFERENCES` 边并插入新增的有效实体边（忽略已软删实体与自引用）                                                                          |
| `api.promote_entity_notes_to_document(p_entity_id)`                                                                    | 读取实体 `name`、`notes` 及所属 `context_id`，调用 `create_document` 创建新 Page，并写入 `DOCUMENTS` 关系边（`metadata: {"promoted_from":"entity_notes"}`） |

## 4. Track C：协同引擎（A → B 渐进）与 R2 媒体扩展（`apps/api`）

### 4.1 Phase 1（A：防抖自动保存 + 乐观锁）

- 零新增服务，完全复用现有 PostGraphile v5 GraphQL 端点。
- 前端编辑器变更后 `1200ms` 防抖触发 `updateDocumentContent`，同时通过 BlockNote `blocksToMarkdownLossy()` 生成 `content_md` 一并持久化；并发编辑冲突时提示用户刷新或另存。
- 同步从 BlockNote JSON 抽取所有 `@mention` 实体 ID，变化时调用 `syncDocumentMentions`。

### 4.2 Phase 2（B：Yjs + Hocuspocus 实时协同）

- 在 `apps/api` 旁挂载轻量 Hocuspocus WebSocket 协同入口（或单副本 k3s worker）：
  - **`onAuthenticate`**：直接复用 `apps/api/src/auth/jwt.ts` 校验 OIDC JWT，注入 `role` / `sub`（`studio_anon` 仅允许 `readOnly = true`）。
  - **`onLoadDocument`**：优先加载 `omc_core.documents.yjs_state`；若为 `NULL`（首次从 Phase 1 升级），使用 `content_json` 初始化 `Y.Doc`。
  - **`onStoreDocument`**（防抖 3–5s）：写回 `yjs_state` 的同时，将 `Y.Doc` 投影回 `content_json` 与 `content_md`，确保 GraphQL 查询、全文搜索与 Zensical 导出始终与协同态一致。

### 4.3 Phase 3（图片/附件上传 — 后续接入）

- 复用 `apps/api/src/routes/ext.ts` 的 `POST /ext/presign-upload`，扩展可选字段 `scope?: "asset" | "doc"`（或新增 `/ext/presign-doc-upload`），生成 `docs/{docId}/{timestamp}-{safeFilename}` 的 R2 预签名 PUT URL。
- 在 BlockNote `uploadFile` 回调中直传 R2 并返回可访问 URL。

## 5. Track D：前端四层架构设计（`apps/web`）

严格遵循 `check:layers` 依赖方向（`ui -> domain -> features -> pages`，禁止跨层导入与直接引用未生成的 `src/gql`）：

### 5.1 URL 状态与 Topbar 集成

- `src/ui/ViewTopBar.tsx`：`TopBarViewMode` 扩展为 `"outliner" | "grid" | "kanban" | "calendar" | "pages"`，并列展示 **Pages** Tab；切到 `pages` 时隐藏任务专属的 `Group / Subtasks / Visibility` 控件，右侧主按钮切换为 `Add Page`。
- `src/features/workbench/useWorkbenchUrlState.ts`：
  - `ViewMode` 扩展为包含 `"pages"`，在 `task` / `context` / `asset` 下全部允许切换到 `pages`。
  - URL 查询参数新增 `doc=<uuid>`（选中页面时同步写入，支持浏览器前进/后退与直链分享）。

### 5.2 分层模块清单

| 层级         | 模块路径                                            | 职责                                                                                                                                                                                                                                                     |
| :----------- | :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **domain**   | `src/domain/types.ts`                               | 新增 `"document"`、`DocumentType`、`DocumentStatus`、`DocumentEntity`、`"DOCUMENTS"` / `"REFERENCES"`                                                                                                                                                    |
| **domain**   | `src/domain/docTree.ts`                             | 纯函数：扁平 `DocumentEntity[]` → 嵌套树、面包屑路径、拖拽环检测、提取 BlockNote JSON 中所有 `@mention` 实体 ID                                                                                                                                          |
| **domain**   | `src/domain/clients/*`                              | `RealmDataClient` 新增 6 个文档方法，并在 `graphqlClient.ts` 与 `mockClient.ts`（含 `fixtures.ts` 示例页面）双端实现                                                                                                                                     |
| **ui**       | `src/ui/doc/DocPageTree.tsx`                        | 左侧 `Pages` 嵌套树（Ant Design `Tree` + `draggable` 排序嵌套、`+ Add page`、右键/悬浮新建子页/重命名/删除）                                                                                                                                             |
| **ui**       | `src/ui/doc/DocHeaderBar.tsx`                       | 顶部 `↗ Link Task or Doc` 关联标签条 + 大标题内联编辑 + `CreatedBy · Last updated` 元信息                                                                                                                                                                |
| **ui**       | `src/ui/doc/BlockNoteCanvas.tsx`                    | 封装 `@blocknote/core` + `@blocknote/react` + `@blocknote/mantine`；注册自定义行内组件 **`EntityMention`**（`@` 触发搜索并渲染可点击实体胶囊）；独立 CSS 变量文件覆写 Mantine 壳以匹配 Ant Design v6 暗黑主题（`#0c0c0c` / `#141414`，无 Tailwind 依赖） |
| **features** | `src/features/docs/DocsView.tsx`                    | 拼装左树 + 右编辑区，管理选中页、防抖保存状态指示器、关联实体选择器，以及 Phase 2 的 Hocuspocus Provider 开关                                                                                                                                            |
| **features** | `src/features/entity-detail/EntityNotesSection.tsx` | 在 `Notes` 标题栏新增 **Promote to Page** 按钮，升级后自动跳转到新建的 `Pages` 视图并选中该页                                                                                                                                                            |
| **features** | `src/features/workbench/WorkbenchContent.tsx`       | `viewMode === "pages"` 时通过 `React.lazy` 懒加载 `DocsView`，不增加 Outliner/Kanban 首屏包体                                                                                                                                                            |

## 6. 实施里程碑与验证门禁

1. **Milestone 1（数据底座 + 基础 Pages 视图）**：
   - 更新 `ontology/omc-profile.yaml` 并通过 `pnpm lint:ontology`；
   - 落地 `db/migrations/0015_documents.sql` 及 `pgTAP` 权限/环检测测试；
   - 实现 `docTree.ts` + `mockClient` / `graphqlClient` + Topbar `Pages` Tab + 左侧嵌套树 + BlockNote 暗黑主题读写自动保存。
2. **Milestone 2（图谱打通 + 一键升级）**：
   - 接入顶部 `Link Task or Doc`（`DOCUMENTS` 边）；
   - 接入 BlockNote `@` 行内实体引用（自动调用 `syncDocumentMentions` 同步 `REFERENCES` 边，点击直接打开右侧 `EntityDetailView`）；
   - 接入 `EntityNotesSection` 的「Promote to Page」一键升级流。
3. **Milestone 3（实时协同 + R2 图片）**：
   - 在 `apps/api` 接入 Hocuspocus（读写 `yjs_state` 并同步投影 `content_json` / `content_md`）；
   - 扩展 `/ext/presign-upload` 并接入 BlockNote `uploadFile`。

### 强制验收标准（每个 Milestone 提交前）

- `pnpm --filter @realm/web run check:layers` 通过（零跨层违规）
- `pnpm verify` 通过（Biome + TypeScript 严格模式 + `lint:ontology` 零错误）
- `pnpm --filter @realm/web test` 通过（含 `docTree.test.ts` 单元测试）
