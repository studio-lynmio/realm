# SDD 005 (Memo): View Type × View Instance 产品原型思考

- **Status**: Open Product Prototype Questions（先想清楚原型，暂不写代码）
- **Date**: 2026-12-09
- **Scope**: Workbench Topbar、View Controls Bar、自动规则切换与视图预设管理

## 1. 核心心智模型（UE5 类比 → 行业标准术语）

| UE5 类比                                | 行业标准术语                        | 在 `realm` 中的对应                                                                           |
| :-------------------------------------- | :---------------------------------- | :-------------------------------------------------------------------------------------------- |
| **Master Material**（固定渲染管线）     | **View Type** / **Layout Mode**     | 顶部全局固定的 5 个视角：`Outliner` / `Grid` / `Kanban` / `Calendar` / `Pages`                |
| **Material Instance**（派生的参数实例） | **View Instance** / **View Config** | 某个具体 `(Scope × View Type)` 下的参数配置（`groupBy`、`subtasks`、`filters`、`columns` 等） |
| **默认继承与覆盖链**                    | **View Resolution Cascade**         | 没手动保存过时，按 `contextType` / `activeKind` 自动算出最合理的默认样式                      |

### 已确立的基础交互原则

- **顶部 View Type 是全局的**：在左侧切换不同 Context 时，保持当前选中的 `Outliner / Grid / Kanban / Calendar / Pages`，不强行踢回 `Outliner`。
- **`viewMode` 不算脏状态**：自由切换顶部 View Type 不触发 `Save view`；只有真正修改了 `Group / Subtasks / Filter / Columns` 等参数时才亮 `Save view`。

## 2. 候选布局（Row 3 View Controls Bar）

如果未来需要显式展示/切换命名 View Instance，Row 3 的黄金排布如下：

```text
[ ⊞ Default ▾ ]                     [ Save view ▾ ] | [ Group: Status ] [ Subtasks ] [ Remaining ] [ Add Task ]
```

- **最左 = 身份**：View Instance 选择器与上方选中的 View Type Tab 垂直对齐。
- **最右 = 全部控制参数 + 主动作**：`Save view` 永远从右侧整组的最左侧弹出，出现/消失时 `Group`、`Subtasks`、`Remaining`、`Add Task` **零位移、不抖动**。

## 3. 待拍板的 3 个产品原型问题

1. **自动规则具体有哪些？**
   - 例如：`All Tasks` / `Project` 级 Context 下的 `Outliner` 默认 `Group: Context`；钻进 `Shot` 级 Context 时自动切换为 `Group: Status`。
   - 其余 `Asset` / `Grid` / `Kanban` / `Calendar` 是否也需要按 `contextType` 自动切默认列或分组？
2. **需要「极简原型」还是「多命名 Instance 原型」？**
   - **极简原型**：每个 `(Scope × View Type)` 只有 1 个隐式默认实例（规则自动生成 + 手动调完点 `Save view` 覆盖），界面上**不出现 Instance 名字和管理菜单**，零心智负担。
   - **完整原型**：同一 `View Type` 下支持多个命名实例（如「默认」「紧急阻塞」「仅看我负责」），管理操作（重命名 / 设为默认 / 复制 / 删除 / 另存为新视图）全部收进左侧 `[ ⊞ Default ▾ ]` 下拉菜单，不另开后台管理页。
3. **如果做命名实例，作用域是「绑定单个 Context」还是「全局可复用 Preset」？**
   - 绑定单个 Context（类似 ClickUp 视图）：更贴合特定项目的定制看板。
   - 全局可复用 Filter Preset（类似 Linear / ShotGrid）：在任意项目/镜头下都能一键套用「紧急阻塞」「仅看我负责」。
