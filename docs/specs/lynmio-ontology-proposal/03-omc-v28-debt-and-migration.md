# 03 — OMC v2.8 历史旧账核查与迁移清单（待审批）

- **状态**：待审批草案（逐项列出已查实事实与候选修正方案，未做任何修改）
- **依据来源**：本地 MovieLabs 官方 OMC v2.8 参考库
  - `asset-management/references/OMC/OMC-RDF/OntologyMediaCreation-OMC/omc.ttl`
  - `asset-management/references/OMC/OMC-RDF/releaseNotes.txt`
  - `asset-management/references/OMC/OMC-JSON/Docs/Schema/Task/Task.md` & `TaskSC.md`

---

## 一、旧账 1：OMC 版本与核心类名升级（v1.2 → v2.8）

| 检查项               | 当前 `omc-profile.yaml` 写法                      | 官方 OMC v2.8 规范                                                            | 建议动作                                                                                                |
| :------------------- | :------------------------------------------------ | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `omc:` 前缀版本      | OMC v1.2 旧前缀（末尾 `/omc/rdf/`）               | OMC v2.8 官方前缀（末尾 `/omc/rdf/schema/v2.8#`，见 `omc.ttl` 第 1 行）       | [ ] 升级至 v2.8 前缀                                                                                    |
| Task 功能分类（RDF） | `omc:TaskFunctionalClass`                         | `omc:TaskAsFunction`（label: `"Task functional class"@en`）                   | [ ] 更新 RDF 映射为 `omc:TaskAsFunction`                                                                |
| Task 结构分类（RDF） | `omc:TaskStructuralClass`                         | `omc:TaskAsStructure`（label: `"Task structural class"@en`）                  | [ ] 更新 RDF 映射为 `omc:TaskAsStructure`                                                               |
| 关联属性（RDF）      | 未显式映射                                        | `omc:hasTaskFunctionalCharacteristic` / `omc:hasTaskStructuralCharacteristic` | [ ] 补齐官方属性映射                                                                                    |
| JSON 侧参考命名      | `task_functional_class` / `task_structural_class` | OMC-JSON v2.8：`taskFC`（`functionalType`）与 `TaskSC`（`structuralType`）    | [ ] 保持 DB `snake_case`，仅在文档/映射层对齐（详细命名留待 `013-naming-review-checklist.md` 最终拍板） |

---

## 二、参考基准：官方 OMC v2.8 全部 14 个 `omc:TaskAsFunction` 个体

官方 `omc.ttl` 中实际定义并合法的 `omc:TaskAsFunction` 个体**仅有以下 14 个**（注意拼写 `CreateEditorialDalies` 为官方原文）：

1. `omc:CaptureTechnicalReferenceMaterial`
2. `omc:ConformFinish`
3. `omc:CreateEditorialDalies`
4. `omc:CreateSet`
5. `omc:CreateTitles`
6. `omc:CreateVisualEffects`
7. `omc:DevelopCreativeStyle`
8. `omc:Distribute`
9. `omc:Edit`
10. `omc:MaintainContinuity`
11. `omc:PerformScene`
12. `omc:Previsualize`
13. `omc:Shoot`
14. `omc:WriteScript`

---

## 三、旧账 2：11 个非官方 `omc:` 词条逐项审批表

以下 11 个词条目前在 `ontology/omc-profile.yaml` 的 `TaskFunctionalClass` 中被标为 `omc:` 前缀，但**全部不存在于官方 OMC v2.8 `omc.ttl` 中**（注：官方里虽有 `omc:Rendering`，但它是 `omc:Purpose` 而非 `omc:TaskAsFunction`）。

逐项候选处理方式（将主体 IRI 迁回 `lynmio:`，并可选用 `skos:broadMatch` 对齐到官方 OMC 概念）：

|  #  | 枚举值 (`code`) | 当前错误 IRI         | 候选 `lynmio:` IRI      | 可选 `skos:broadMatch` 对齐参考                           | 审批                   |
| :-: | :-------------- | :------------------- | :---------------------- | :-------------------------------------------------------- | :--------------------- |
|  1  | `modeling`      | `omc:CreateCGModel`  | `lynmio:CreateCGModel`  | `omc:CreateVisualEffects` 或 `omc:CreateSet`              | [ ] 同意迁回 `lynmio:` |
|  2  | `rigging`       | `omc:Rig`            | `lynmio:Rig`            | `omc:CreateVisualEffects`                                 | [ ] 同意迁回 `lynmio:` |
|  3  | `lookdev`       | `omc:DevelopLook`    | `lynmio:DevelopLook`    | `omc:DevelopCreativeStyle` / `omc:CreateVisualEffects`    | [ ] 同意迁回 `lynmio:` |
|  4  | `layout`        | `omc:Layout`         | `lynmio:Layout`         | `omc:Previsualize` / `omc:CreateSet`                      | [ ] 同意迁回 `lynmio:` |
|  5  | `animation`     | `omc:Animate`        | `lynmio:Animate`        | `omc:PerformScene` / `omc:CreateVisualEffects`            | [ ] 同意迁回 `lynmio:` |
|  6  | `mocap_cleanup` | `omc:ProcessCapture` | `lynmio:ProcessCapture` | `omc:PerformScene` / `omc:Shoot`                          | [ ] 同意迁回 `lynmio:` |
|  7  | `lighting`      | `omc:Light`          | `lynmio:Light`          | `omc:CreateVisualEffects` / `omc:Shoot`                   | [ ] 同意迁回 `lynmio:` |
|  8  | `rendering`     | `omc:Render`         | `lynmio:Render`         | `omc:CreateVisualEffects`（另可关联目的 `omc:Rendering`） | [ ] 同意迁回 `lynmio:` |
|  9  | `audio_post`    | `omc:MixAudio`       | `lynmio:MixAudio`       | `omc:ConformFinish`                                       | [ ] 同意迁回 `lynmio:` |
| 10  | `compositing`   | `omc:Composite`      | `lynmio:Composite`      | `omc:CreateVisualEffects` / `omc:ConformFinish`           | [ ] 同意迁回 `lynmio:` |
| 11  | `review`        | `omc:Review`         | `lynmio:Review`         | `omc:Task`（跨阶段评审，无单一 TaskAsFunction 对应）      | [ ] 同意迁回 `lynmio:` |

> 注：除 `TaskFunctionalClass` 外，**`AssetType`、`ContextType` 等其他枚举里也可能存在类似的旧版或非官方 `omc:` IRI**；一旦 Phase 2 跑通 OMC v2.8 自动白名单校验，编译器会把全文件所有不合法的 `omc:` 一次性扫描并列出完整清单，不会靠肉眼漏查。

---

## 四、清理时机与后续任务衔接审批

### 1. 这两笔旧账什么时候清？

- [ ] **选项 A：导入 VocBench 3 后第一时间清干净**（和 OMC v2.8 校验器一起落地，保证新管线第一版就 100% 干净）
- [ ] **选项 B：先原样导入 VocBench 3 跑通链路，等 `013-naming-review-checklist.md` 一起批完再清**

### 2. 解阻后的后续衔接顺序（供确认）

1. 完成本体重整闭环（本提案 Phase 1–2）
2. 回到 `lynmio-realm/docs/specs/013-naming-review-checklist.md` 完成 12 项 Task SC / Task FC / 状态流转命名审批
3. 把审批结果直接改在本体真源中，一键生成最新 DB SQL 与前端 `taxonomy.generated.ts`
4. 正式落地 `012`（筛选器与术语对齐）和 `013`（WS-HumanTask 1.1 状态流转）
