# 01 — VocBench 3 多命名空间架构、部署与 OMC v2.8 引入方案（待审批）

- **状态**：待审批草案（所有选项均为待定，未默认采纳）
- **对应决策**：`00-README-and-decisions.md` 中的 **决策 1、决策 3、决策 4**

---

## 一、工具链角色分工：VocBench 3 vs ROBOT vs LinkML

这三者不是互斥替代关系，而是分别负责本体工程的不同环节：

| 工具           | 核心定位                        | 负责做什么                                                                                                                         | 不擅长/不负责什么                                    |
| :------------- | :------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------- |
| **VocBench 3** | 给人用的 Web 可视化编辑器       | 多命名空间管理（Namespaces & Imports）、只读挂载外部标准本体、可视化维护 OWL 类继承与 SKOS 词表树、中英文 `prefLabel`、导出 `.ttl` | 不直接生成 PostgreSQL SQL 或前端 TypeScript 枚举代码 |
| **ROBOT**      | 给机器跑的命令行构建器（无 UI） | 超大本体模块裁剪（`extract`）、多文件合并（`merge`）、OWL 推理机查逻辑冲突（`reason`）、SPARQL 质量门禁（`verify`）                | 没有图形界面，不能替代人手编辑                       |
| **LinkML**     | 面向软件工程的 Schema 中间层    | 把本体/数据模型编译成工程代码：JSON Schema、SQL DDL、TypeScript/Python 类型、ER 图与静态文档                                       | 缺少原生的多命名空间图形化本体编辑台                 |

### 决策 4 参考：现阶段要不要配 ROBOT？

- **如果选“初期不上 ROBOT”**：你们的官方 OMC v2.8 文件只有 250 KB，不需要做大型本体切片；基础校验用 `rdflib` + `linkml-lint` + 本地 `omc.ttl` 白名单就能覆盖绝大多数风险，省去维护 JVM/CI 规则的负担。
- **如果选“直接上 ROBOT”**：适合希望从第一天就用 OWL 推理机（如 ELK/HermiT）自动检查类定义是否自相矛盾、或计划做复杂 OWL 公理推理的场景。

---

## 二、多命名空间架构设计草案

在 VocBench 3 中新建项目时，建议规划以下 6 个命名空间（具体 URI 请对照现有 `ontology/omc-profile.yaml` 与本地 OMC v2.8 `omc.ttl` 头部声明，最终以你的审批为准）：

| 前缀      | 来源标准                                    | 角色与编辑权限           | 说明                                                                                                              |
| :-------- | :------------------------------------------ | :----------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `lynmio:` | Studio Lynmio 自有本体（Base URI）          | **可写**                 | 工作室自有概念、虚拟制片细分工种、状态机扩展、业务属性                                                            |
| `omc:`    | MovieLabs OMC **v2.8**（带 `schema/v2.8#`） | **只读（外部参考本体）** | 替换原 YAML 的 OMC v1.2 旧前缀                                                                                    |
| `skos:`   | W3C SKOS Core                               | **只读（外部标准）**     | 受控词表层级（`broader`/`narrower`）、多语言标签（`prefLabel@zh`/`@en`）、跨标准对齐（`exactMatch`/`broadMatch`） |
| `prov:`   | W3C PROV-O                                  | **只读（外部标准）**     | 审计溯源（`Activity`、`Entity`、`Agent`、`wasDerivedFrom` 等）                                                    |
| `bpmn:`   | OMG BPMN 2.0 Model                          | **只读（外部标准）**     | BPMN 2.0 任务结构类型（`UserTask`、`ServiceTask` 等）                                                             |
| `schema:` | Schema 通用词汇                             | **只读（外部标准）**     | 文档与基础元数据（`DigitalDocument`、`name`、`description`）                                                      |

---

## 三、官方 OMC v2.8 引入策略对比（对应决策 3）

已核查本地官方参考文件 `asset-management/references/OMC/OMC-RDF/OntologyMediaCreation-OMC/omc.ttl`，总大小仅 **250 KB（7,295 行）**。

### 选项 A：本体层全量只读引入 + 应用层按 Profile 激活

- **做法**：
  1. 在 VocBench 3 里通过 Ontology Mirror / Imports 全量挂载官方 `omc.ttl`（不做删减）；
  2. 工作室实际用到的细分概念全部建在 `lynmio:` 下，用 `rdfs:subClassOf` / `skos:exactMatch` / `skos:broadMatch` 挂到 OMC 官方类或个体上；
  3. 用一个显式标签或 SKOS ConceptScheme（例如 `lynmio:ActiveRealmProfile`）标记哪些概念需要暴露给 `lynmio-realm` 前端和数据库。
- **优点**：
  - 实拍与虚拟制片/动捕/实景合成没有硬边界，以后需要 `Shoot`、`Camera`、`Location`、`Continuity` 等词条时零重构、直接激活；
  - 250 KB 全量挂载毫无性能负担；
  - 下游 UI 只读取激活 Profile，下拉框保持干净，不会被几百个物理剧组词条淹没。
- **注意点**：需要明确约定“只有带激活标记的 `lynmio:` / 映射概念才会进入前端枚举”。

### 选项 B：用 ROBOT 先裁剪掉实拍分支再引入

- **做法**：列出需要的种子词条清单，用 `robot extract` 抽出子集 `.ttl` 再导入 VocBench。
- **优点**：VocBench 左侧树更短，不会看到物理实拍器材类。
- **缺点**：一旦后期引入动捕棚拍摄或实景扫描，需要重新维护种子清单、重抽模块并回归测试。

### 选项 C：不导入完整 `omc.ttl`，仅做 CURIE 白名单校验

- **做法**：VocBench 里只放 `lynmio:`，手填 `omc:xxx` 字符串，由下游 Python 脚本核对本地 `omc.ttl`。
- **缺点**：失去在 VocBench 里直接点选、浏览官方 OMC 类继承和官方英文定义的最大优势。

---

## 四、部署方式对比（对应决策 1）

### 选项 A：独立部署在自托管 k3s 集群（GitOps 管理）

- **推荐存储模式**：使用 VocBench 3 内置的 **嵌入式 RDF4J Native Store**（不需额外起 GraphDB 或独立 PostgreSQL）。
- **资源需求评估**：
  - **内存**：Request `512Mi` / Limit `1.5Gi`–`2Gi`（JVM 设 `-Xmx1g` 到 `-Xmx1536m`，常驻约 600–800 MB）。
  - **CPU**：Request `100m` / Limit `1000m`（空载接近 0%，仅启动和导入/导出时短暂突发）。
  - **磁盘（PVC）**：`2Gi` 挂载到 `SemanticTurkeyData`（包含项目配置、用户和 RDF4J 数据）。
  - **端口**：单端口 `1979`（Web 路径 `/vocbench3`）。
  - **认证**：VocBench 3 原生支持 OAuth2/OIDC，可直接接入集群内现有的 **Authentik**（要求 token 包含 `email` claim）。
- **与 Camunda 8 的资源账**：Camunda 8（Zeebe）本身吃内存很重（通常 3–6 GB+），如果把不再需要的 Camunda 下掉换上 VocBench 3，服务器整体会净省一大块内存；且 VocBench 不常编辑，平时也可以像 Kitsu 一样按需缩容到 `0`。
- **备份**：把 `SemanticTurkeyData` PVC 纳入现有备份策略，同时**每次在 VocBench 改完本体后导出 `.ttl` 提交到 Git**（Git 里的 `.ttl` 本身就是最可靠的纯文本备份）。

### 选项 B：仅在 macOS 本机独立目录运行

- **做法**：在独立于 `lynmio-realm` 的本地目录（如 `lynmio-ontology/`）下用 Java 17 跑官方独立包（`bin/semanticturkey.sh`）或本地 Docker，浏览器访问本机 `1979` 端口的 `/vocbench3`。
- **优点**：零服务器运维负担，不走公网暴露，改完直接本地导出 `.ttl` 提交 Git。
- **缺点**：换机器或多人协作时需要各自启动，无法直接用 Authentik 统一分享给团队成员看。

---

## 五、首次迁入参考步骤（审批通过后再执行）

1. 在 VocBench 3 创建项目（Base URI 设为 `lynmio:` 命名空间，Model 选 `OWL` 或 `SKOS`，Lexicalization 选 `SKOS` 以支持中英文 `skos:prefLabel`）。
2. 在 Namespaces & Imports 中注册上述 6 个命名空间前缀，并按决策 3 挂载本地官方 OMC v2.8 `omc.ttl`。
3. 用 `linkml gen-owl`（或定制脚本）把现有 `lynmio-realm/ontology/omc-profile.yaml` 转成过渡 `.ttl` 导入 `lynmio:` 命名空间，让现有的 12 个类和 25 个枚举直接在界面里现形。
4. 在界面里直观检查继承树与映射关系，按 `03-omc-v28-debt-and-migration.md` 决议清理旧账，导出第一版规范 `lynmio-profile.ttl`。
