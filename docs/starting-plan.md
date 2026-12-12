以下为面向长期演进的 **7 阶段（Phase 0 – Phase 6）标准开发路线图**。每个阶段均按“前置门槛 → 核心目标 → 执行动作 → 工具与架构落点 → 你需要补习/把关的工程知识 → 硬性交付物”拆解，确保每一步都可验证、可回滚。

## **全局阶段总览**

| 阶段 | 核心主题 | 关键技术栈 | 你的核心角色 | 阶段放行硬门禁（Exit Gate） |
| :---- | :---- | :---- | :---- | :---- |
| **Phase 0** | 仓库基线与 Agent 治理 | Forgejo, pnpm, Turborepo, Biome, Antigravity | 制定仓库铁律与架构边界 | pnpm verify 骨架流水线全绿 |
| **Phase 1** | OMC 裁剪扩展与本体 SSOT | VocBench 3, MovieLabs OMC/OMD, W3C OWL/SKOS/SHACL/PROV-O, ROBOT, pySHACL, SHACL Play! CLI | 主导本体建模与词表映射 | ROBOT + pySHACL 零报错且 omc:Task 最小闭环通过整行校验实测 |
| **Phase 2** | 双 Schema 内核与数据库测试 | PostgreSQL, pg\_jsonschema, Atlas, pgTAP | 审阅表继承、RLS 与状态机 RPC | pgTAP 越权与事务测试 100% 通过 |
| **Phase 3** | API 引擎、SSO 鉴权与薄边车 | PostGraphile v5, Hono, Authentik, jose, R2 | 配置 Authentik OIDC 与权限角色映射 | 带 JWT 验签与 RLS 隔离的 /graphql 可调通 |
| **Phase 4** | 强类型前端基座与核心工作台 | React 19, Ant Design v6, graphql-codegen, TanStack | 验收交互流、动态表单与持久化视图 | 多维列表 \+ 侧边检查器 \+ 乐观更新闭环可用 |
| **Phase 5** | 本体关系图谱与历史数据 ETL | React Flow, 幂等 ETL 脚本, Cloudflare R2 | 核对历史数据清洗规则与图谱交互 | 历史数据幂等导入且核心汇总零误差 |
| **Phase 6** | K3s GitOps 发布与灾备演练 | Forgejo Actions, Argo CD, CNPG, Infisical/ESO | 审批生产发布与执行恢复演练 | 线上零停机自动发布且完成一次备份恢复验证 |

## **Phase 0：仓库基线、Agent 治理围栏与本地工程骨架**

> * **前置需求：** Forgejo（git.lynmio.com）具备新建仓库权限；本地 macOS 已安装 Docker/OrbStack 与 Node.js LTS；现有 studio-lynmio/k8s-gitops 仓库可正常访问。  
> * **目标：** 实现**应用源码仓**与**集群声明仓**的物理隔离，确立 Agent IDE（Antigravity）的强制代码规范与目录所有权，搭建零污染的本地开发沙箱。  
> * **做什么：**  
  1. 在 Forgejo 新建 realm 仓库，初始化 pnpm \+ Turborepo Monorepo 目录骨架（ontology/、db/、apps/api/、apps/web/、docs/adr/）。  
  2. 编写本地 docker-compose.yml，仅在本地 localhost:5432 启动独立 PostgreSQL 开发库与测试库（严禁开发期直连线上 CloudNativePG）。  
  3. 配置 Biome（代码格式化与 Lint）与 TypeScript 严格模式，建立统一质量门禁脚本 pnpm verify。  
  4. 编写仓库根目录 AGENTS.md 与 .agent/rules/，锁死 Spec-First 工作流、禁止手改自动生成目录、禁止读取或写入任何明文密钥。  
> * **工具与架构落点：** Forgejo、pnpm、Turborepo、Biome、Docker Compose、Antigravity IDE。  
> * **你需要补习/把关的知识：**  
  * **Monorepo Workspace 与 Lockfile 机制：** 理解 pnpm-workspace.yaml 如何让跨目录包直接引用类型，以及 pnpm-lock.yaml 如何保证本地与 CI 依赖完全一致。  
  * **ADR（架构决策记录）：** 学习用简短的 Markdown 文档记录“为什么选 X 不选 Y”，防止后续 Agent 迭代时反复推翻早期架构设计。  
> * **交付物：** realm 初始仓库、AGENTS.md 治理规范、docs/adr/001-architecture-baseline.md、本地一键启动数据库脚本及可运行的 pnpm verify 命令。

## **Phase 1：纯 W3C 本体 SSOT（VocBench 3 + SHACL）与确定性编译管道**

> * **前置需求：** Phase 0 完成；VocBench 3（`lynmio-ontology`）已导入官方 MovieLabs OMC v2.8；盘点完现有 Notion（如 DB \- Application Distribution Channels）及 Studio Lynmio 资产/任务管理的核心实体与状态流转规则。  
> * **目标：** 遵循 [ADR 002](./adr/002-pure-w3c-ontology-ssot.md)，建立纯 W3C OWL/SKOS/SHACL 双文件单一事实来源（SSOT），完成原生 OMC/OMD 类复用与 `lynmio:` 语义扩展，打通“VocBench 3 增量维护 + SHACL 约束 → 容器化编译下游契约”的确定性流水线，并通过 `omc:Task` 最小闭环实测。  
> * **做什么：**  
  1. **拆壳并直接复用原生 OMC/OMD 类：** 删除冗余的 `lynmio:Entity` 与 6 个包装子类，直接复用原生类（`omc:Task`、`omc:Asset`、`omc:Participant`、`omc:MediaCreationContext`、`omc:DigitalDocument`、`omd:DistributionChannel`、`prov:Activity`）；移除不存在的 `omc:Entity`，通用关系属性改用多值 `schema:domainIncludes` / `schema:rangeIncludes`；修复 `omd:` 与 `schema:` 前缀冲突，以 `rdfs:subPropertyOf` 对齐 `prov:`，`htd:` 仅作 provenance 注解（`rdfs:seeAlso`）；将 `SavedView`、`WorkflowDefinition`、`WorkflowInstance` 与 `omc_core.entities` 下沉至 Phase 2 PostgreSQL 迁移层。  
  2. **维护纯 W3C 双文件 SSOT：**  
     * `ontology/lynmio-profile.ttl`：由 VocBench 3 作为唯一写入真理源，单向增量导出（`includeInferred=false`），仅保留 `lynmio:*` OWL 扩展属性（含 `lynmio:realmRelation` 下 13 个 `owl:ObjectProperty`）与 7 套纯英文（`@en`）SKOS `ConceptScheme`。  
     * `ontology/lynmio-shapes.shacl.ttl`：前移至 Phase 1 并由 Git 托管（可在 VocBench 加载），通过 `sh:NodeShape` + `sh:targetClass omc:*` 声明数据约束、必填项、基数（如 `sh:maxCount 1`）与受控词表绑定。  
  3. **容器化校验与编译链：** 将容器化 **ROBOT**（`robot reason` + `robot report`）与 **pySHACL**（`pyshacl -m` 元校验及测试实例校验）接入 `pnpm verify`；通过 `pnpm generate:ontology` 调用容器化 **SHACL Play! CLI** 将 `lynmio-shapes.shacl.ttl` 直接编译为 `ontology/generated/context.jsonld`（JSON-LD `@context`）与 `ontology/generated/entity-validation.schema.json`（或按类拆分的 `*.validation.schema.json`，Draft 2020-12），并用 `robot query`（SPARQL）从 7 套 SKOS `ConceptScheme` 导出受控词表清单供 Phase 2 字典表（`omc_meta.skos_concepts`）初始化。  
  4. **执行最小闭环门禁实测：** 在全量铺开前，先以 `omc:Task` + 1 个 SKOS `ConceptScheme`（如 `TaskStatusScheme`）跑通最小闭环：验证 SHACL Play! CLI 输出质量，并在目标 PostgreSQL 实例实测 `pg_jsonschema` 对 Draft 2020-12 的支持及整行 JSON-LD 触发器校验效果。  
> * **工具与架构落点：** VocBench 3、MovieLabs OMC/OMD、W3C OWL/SKOS/SHACL/PROV-O、ROBOT（容器化）、pySHACL、SHACL Play! CLI（容器化）。  
> * **你需要补习/把关的知识：**  
  * **OWL 与 SHACL 职责分离：** 理解为何用 OWL/SKOS 描述开放世界概念与词表、用 SHACL（`sh:NodeShape`）声明封闭世界数据校验约束，而非把校验规则硬塞进 OWL 父类限制。  
  * **JSON Schema Draft 2020-12 与整行校验：** 理解如何由 SHACL Play! CLI 直接生成完整实体 JSON Schema，为 Phase 2 数据库整行合体 JSON-LD 校验提供零手写切片的契约基础。  
> * **交付物：** `ontology/lynmio-profile.ttl`、`ontology/lynmio-shapes.shacl.ttl`、`ontology/generated/context.jsonld`、`ontology/generated/entity-validation.schema.json`、SKOS 词表导出清单、`ROBOT + pySHACL` 零报错输出及 `omc:Task` 最小闭环实测报告。

## **Phase 2：PostgreSQL 双 Schema 内核、RLS 权限与数据库单元测试**

> * **前置需求：** Phase 1 输出的 JSON-LD `@context`、完整 JSON Schema 与 SKOS 词表导出清单就绪。  
> * **目标：** 建立物理存储与对外契约彻底解耦的 PostgreSQL 数据库内核，落地类表继承、行级安全（RLS）、事务型业务 RPC 及数据库级自动化单元测试。  
> * **做什么：**  
  1. 选定版本化迁移工具（**Atlas** 或 **dbmate**），编写 db/migrations/ 初始迁移脚本：  
     * **omc\_core Schema（私有存储）：** 采用 **方式 B 表结构**（高频可索引固定列 + 版本化 `jsonld_context_iri` 列 + 纯净 `extra_properties` `JSONB` 列 + 可选自由扩展 `custom_data` `JSONB` 列，不在 `extra_properties` 内冗余固定列或 `@context`），建立全局基表 `entities`、各类具体实体子表（类表继承，共享 `entity_id` 主键）、通用关联边表 `relationships`、`prov_activities` 审计表，以及 `app.saved_views` / `workflow.*` 与按实体类型和 `jsonld_context_iri` 版本存储 JSON Schema 的 `omc_meta.validation_schemas` 表；通过 **`BEFORE INSERT OR UPDATE` 整行合体 JSON-LD 触发器** 将 `固定列 + jsonld_context_iri + extra_properties` 组装为完整 JSON-LD 对象后调用 `pg_jsonschema` 校验（若目标库 `pg_jsonschema` 出现 Draft 2020-12 等兼容卡壳，则保持方式 B 表结构不变，仅替换校验执行器为应用层校验器或 `pyshacl`）。  
     * **api Schema（对外契约）：** 编写版本化视图（api.v1\_\*）封装多表连接逻辑，编写 VOLATILE PL/pgSQL 函数（如状态流转、资产子树克隆）并自动写入 PROV-O 审计记录。  
  2. 定义数据库角色层级（studio\_anon、studio\_artist、studio\_director、studio\_admin），配置精确的列级 GRANT 与行级 RLS 策略。  
  3. 编写 db/tests/\*.sql（基于 **pgTAP**），覆盖所有角色的越权读写拦截、非法状态跳转拒绝及事务原子性回滚测试，并将 pg\_prove 接入 pnpm verify。  
> * **工具与架构落点：** PostgreSQL 17+、pg\_jsonschema、Atlas / dbmate、pgTAP \+ pg\_prove。  
> * **你需要补习/把关的知识：**  
  * **事务级角色切换原理：** 理解 SET LOCAL ROLE 与 current\_setting('jwt.claims.sub', true) 如何在单次事务生命周期内实现零污染权限隔离。  
  * **SECURITY INVOKER vs SECURITY DEFINER：** 掌握函数权限边界，避免在 SECURITY DEFINER 函数中漏检 JWT 声明导致提权漏洞。  
  * **Expand-and-Contract 迁移纪律：** 理解线上数据库变更必须“先增新列 → 切换代码 → 再删旧列”，防止发布瞬间旧版前端崩溃。  
> * **交付物：** db/migrations/ 完整迁移集、db/functions/ 核心状态机 RPC、全绿通过的 pgTAP 测试套件。

## **Phase 3：PostGraphile v5 引擎、Authentik 鉴权与薄边车胶水层**

> * **前置需求：** Phase 2 数据库迁移与 pgTAP 测试在本地跑通；Authentik 实例中新建专属 OIDC Application 与用户组（对应数据库角色）。  
> * **目标：** 交付轻量级 Node.js 后端服务（apps/api），实现数据库结构的自动 GraphQL 化、Authentik JWT 验签透传，以及 Cloudflare R2 附件预签名直传边车。  
> * **做什么：**  
  1. 初始化 apps/api，安装 Hono 与 PostGraphile v5（Grafserv / Grafast），配置 postgraphile.config.ts 仅内省 api Schema，生产环境关闭 GraphQL Introspection。  
  2. 在 pgSettings 钩子中集成 jose 库，拉取并缓存 Authentik 的 JWKS 公钥验证前端传来的 JWT，提取 sub 与 groups 映射为 PostgreSQL 事务角色与变量。  
  3. 在同一 Hono 实例中挂载极薄边车路由 /ext/\*：实现 POST /ext/presign-upload（调用 S3 SDK 为 Cloudflare R2 生成短期预签名上传链接）、/healthz（进程存活探针）与 /readyz（含数据库 SELECT 1 的就绪探针）。  
  4. 编写后端多阶段精简 Dockerfile 及核心鉴权/边车接口集成测试（Vitest）。  
> * **工具与架构落点：** Node.js、Hono、PostGraphile v5（Grafast）、jose、AWS SDK S3 Client（Cloudflare R2）、Vitest。  
> * **你需要补习/把关的知识：**  
  * **OIDC 与 JWKS 非对称验签：** 理解前端拿 Token 后，后端无需每次去问 Authentik“Token 是不是真的”，而是直接用本地缓存的 JWKS 公钥进行密码学验签。  
  * **预签名 URL（Presigned URL）架构：** 理解大文件（贴图、高模渲染图）不经过后端容器内存，而是由浏览器拿临时签名直传 Cloudflare R2 的流量卸载机制。  
> * **交付物：** apps/api/ 完整服务代码、生产级多阶段 Dockerfile、通过鉴权与上传签名测试的本地 /graphql 与 /ext/\* 服务。

## **Phase 4：强类型前端基座、状态分层与核心工作台交互**

> * **前置需求：** Phase 3 后端服务本地运行正常并能导出 GraphQL Schema。  
> * **目标：** 搭建四层单向依赖前端架构，建立端到端类型自动生成闭环，交付支持自定义视图、侧边检查器与动态本体表单的核心管理台（可投入内部试用的 V1 里程碑）。  
> * **做什么：**  
  1. 初始化 apps/web（React 19 \+ Vite \+ Ant Design v6），确立 src/ui/ → src/domain/ → src/features/ → src/pages/ 严格单向依赖目录结构。  
  2. 配置 graphql-codegen，自动根据实时 GraphQL Schema 生成 TypeScript 类型与强类型请求 Hooks 至 src/gql/。  
  3. 接入 Authentik OIDC 前端登录流程（oidc-client-ts）与全局 Ant Design v6 ConfigProvider（暗色主题、紧凑排版 compactAlgorithm、中文包）。  
  4. 实现超越 Coda 的核心工作台功能：  
     * **多维数据列表：** 基于 TanStack Table 虚拟滚动 \+ TanStack Query 乐观更新（行内秒改状态、失败无感回滚）。  
     * **持久化自定义视图：** URL Query 参数与数据库 saved\_views 表双向同步，支持保存筛选条件、排序、列显隐与团队共享视图。  
     * **侧边详情检查器（Inspector Drawer）：** 点击行滑出右侧 Drawer，基础字段使用受控表单，扩展 `extra_properties` 根据 SHACL（SHACL Play! CLI）生成的 JSON Schema 动态渲染对应控件，底部挂载 PROV-O 修改溯源时间线；集成 R2 附件拖拽直传。  
     * **全局命令面板：** 基于 cmdk 实现 Cmd+K 全局检索实体与快捷动作。  
> * **工具与架构落点：** React 19、Vite、Ant Design v6、graphql-codegen、TanStack Query、TanStack Table、cmdk、oidc-client-ts。  
> * **你需要补习/把关的知识：**  
  * **前端三层状态分离：** 明确区分 URL 视图状态（筛选/页码）、服务端缓存状态（TanStack Query 托管的远程数据副本）与本地草稿状态（Drawer 表单未保存输入），避免状态同步错乱。  
  * **乐观更新四步闭环：** 理解 cancelQueries → getQueryData 快照 → setQueryData 立即更新 → onError 回滚与 invalidateQueries 对齐真值的完整防竞态逻辑。  
> * **交付物：** apps/web/ 完整前端代码、src/gql/ 生成类型、具备完整增删改查、权限隔离、附件上传与自定义视图的核心工作台。

## **Phase 5：高阶本体关系图谱与历史数据幂等 ETL 迁移**

> * **前置需求：** Phase 4 核心工作台功能与权限校验全部通过。  
> * **目标：** 补齐超越传统二维表格的多跳本体关系图谱交互，并将现有 Notion（如 DB \- Application Distribution Channels）及本地数据无损、幂等地迁移入库。  
> * **做什么：**  
  1. 基于 **React Flow** 开发交互式本体图谱页面：消费 GraphQL 多跳嵌套查询，可视化展示实体间的上下游血缘与 OMC 关联关系，支持点击节点动态展开邻接节点、按关系类型过滤边，以及双击节点直接唤起 Phase 4 的侧边详情检查器。  
  2. 编写一次性 **幂等 ETL 脚本**（scripts/etl-import.ts）：  
     * 从 Notion API 或导出的 CSV/JSON 读取存量数据。  
     * 清洗日期格式、归一化受控词表、基于旧记录 ID 用 **UUIDv5** 生成确定性主键（保证脚本可重复执行不产生重复行）。  
     * 自动下载旧平台外链图片与附件并上传至 Cloudflare R2 替换为内部 Object Key。  
     * 按拓扑顺序（先实体基表 → 再子类表 → 最后关系边表）执行 ON CONFLICT DO UPDATE 入库，并生成一条标记为 legacy\_import 的 PROV-O 溯源记录。  
> * **工具与架构落点：** React Flow（@xyflow/react）、ELKjs / Dagre（图自动布局）、Node.js ETL 脚本、Cloudflare R2。  
> * **你需要补习/把关的知识：**  
  * **ETL 幂等性与确定性主键（UUIDv5）：** 理解为什么导入脚本必须支持“跑到一半报错修复后重新执行 10 遍结果完全一致”。  
  * **大规模图渲染按需加载：** 避免一次性把几千个节点全塞进前端画布，采用“中心节点 \+ N 跳展开”控制单屏节点数。  
> * **交付物：** 交互式本体关系图谱视图、scripts/etl-import.ts 脚本、历史数据全量迁移核对清单（记录数、外键完整率、R2 附件可访问性 100% 校验）。

## **Phase 6：K3s GitOps 生产部署、自动化发布与灾备演练**

> * **前置需求：** Phase 5 完成且全量 pnpm verify 通过；在现有 CloudNativePG 集群中创建好专用数据库与角色凭证。  
> * **目标：** 打通 Forgejo Actions → studio-lynmio/k8s-gitops → Argo CD 的全自动声明式交付流水线，实现数据库迁移前置门禁与零停机滚动上线，并完成灾备恢复实测。  
> * **做什么：**  
  1. **密钥托管：** 将数据库连接串、Cloudflare R2 密钥、Authentik Client Secret 录入 **Infisical**，在 k8s-gitops 中编写 ExternalSecret 清单自动同步为 K8s Secret。  
  2. **CI 自动化（Forgejo Actions）：** 配置 realm 流水线——合并至 main 后自动执行全量 pnpm verify，构建多阶段精简 API 镜像并推送至镜像仓库，随后自动向 studio-lynmio/k8s-gitops 提交镜像 Tag 更新 Commit。  
  3. **CD 与迁移编排（Argo CD）：** 在 k8s-gitops 配置 Argo CD Application：  
     * 利用 PreSync Hook 运行一次性数据库迁移 Job（直连 CNPG 主库执行待定迁移，若迁移失败立即阻断后续发版）。  
     * 配置 API Deployment（挂载 /readyz 与 /healthz 探针，滚动更新零停机）与前端静态资源分发（Cloudflare Pages 或 Nginx Pod）及 Ingress / Cloudflare Zero Trust 访问策略。  
  4. **灾备实测与旧系统退役：** 确认该新数据库已纳入现有 CNPG WAL 归档与 R2/Storage Box 备份策略，并在测试库上真实执行一次时间点恢复（PITR）演练；双轨试运行 5–7 天后，将原 Notion 数据库设为只读归档。  
> * **工具与架构落点：** Forgejo Actions、Argo CD、K3s、CloudNativePG、Infisical \+ External Secrets Operator、Cloudflare Zero Trust / R2 / Pages。  
> * **你需要补习/把关的知识：**  
  * **CNPG 连接池（PgBouncer）事务模式兼容：** 留意 PostGraphile v5 在事务内执行 SET LOCAL 时，PgBouncer 必须处于 transaction 池化模式且开启 server\_reset\_query 安全隔离，防止跨请求变量残留。  
  * **Argo CD Sync Waves 与 Hook 机制：** 理解如何通过 argocd.argoproj.io/hook: PreSync 严格保证“先数据库迁移成功，再替换应用容器”。  
> * **交付物：** 线上生产环境（HTTPS 接入 Authentik SSO）、Forgejo CI/CD 流水线、k8s-gitops 声明式部署清单、CNPG 备份恢复演练记录及旧 Notion 只读归档确认。