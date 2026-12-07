# REF — 异常问题（abnormalIssue）

页面：`views/tool/abnormalIssue/{index.vue,components/IssueAnnotateDialog.vue,components/IssueExpandPanel.vue}`
接口：`api/tool/abnormalIssue.js`（**零共享**，copy 自 execPageSimple，不跨文件 import）
菜单 2005；字典 `abnormal_issue_status`（value 就是中文值本身）；mock 开关 `_mockFlagAbnormalIssue.js`。

## 命名两套并存（别统一）
- 列表 `planExecIssues` 返回**下划线**：`aai_instance_atom_id` / `aai_instance_node_id` / `aai_function_name` / `aait_issue_id` / `aait_issue_type` / `aait_issue_confirm_status`。
- `queryAotmOfNode` 返回**驼峰**：`aaiInstanceAtomId` / `functions[].funcName` / `funcChName`（Ch，不是 Cn）。
- 展开匹配就是在两套之间映射；统一任何一边都会静默取不到值。
- 文档地址 `http://10.2.64.36:8121/api/executeIndex/...`，前端按网关约定写 `/python/api/executeIndex/...`（常量 `ISSUE_API_BASE`）。

## 页面结构（刻意极简）
只有「查询条件 + 表格 + 分页」，**别再加页头/卡片/刷新按钮**。

列表列顺序（2026-12-04 用户要求）：原子名称 → **节点名称** → 函数名称 → **异常现象** → **分析状态** → 问题说明 → 操作。
- 「原子id」「节点id」两列**已删**（数据仍用于展开匹配，只是不展示）。
- 「函数状态」列**改名为「异常现象」**并挪到函数名称后面，字段仍是 `aait_issue_type`。
- 「问题状态」列标题**改为「分析状态」**，字段仍是 `aait_issue_confirm_status`。
- 「节点名称」取 `ani_instance_node_name`，**字段缺失/为空展示「—」**（`nodeNameOf()`）。
- 操作列 = **查看执行 + 标注**（`width=150`）。
  - 「查看执行」`window.open` 新 tab：`EXEC_VIEW_URL`（`http://10.8.64.107/execute?aripExecPlanId=`）+ `row.arip_exec_plan_id`。换环境只改这个常量。id 缺失时 `$message.warning` 不跳转。
  - mock 的 `NODES` 里加了 `nodeName` / `planId`，`getIssueList` 映射成 `ani_instance_node_name` / `arip_exec_plan_id`（现 98858 / 98859）。

## 展开行
- 只放匹配到的那**一个**函数（`functions[].funcName === row.aai_function_name`），去掉「执行」按钮。
- 内层表格不加 border；操作列：历史结果 / 日志 / 结果确认 / 原子配置。
- 展开区头部**只有**「所属函数列表」标签 + 状态提示，**没有「刷新」按钮**（2026-12-04 用户要求删除，`&__btn` 样式一并清掉）；失败/未匹配到时仍保留「重试」（`reload()` 还被它用着，别一起删）。
- **【新】标记与整行红底已取消**（2026-12-04 用户要求）：`instanceList` / `isNewResult` / `fnRowClassName` / `.is-new-result td` / `.aip-fn__new` 全部删除，别加回来。
- 「原子配置」= `el-popover` + `vue-json-viewer`，内容取 `atom.aaiAtomConfig`（字符串化 JSON）：
  - **必须 `:append-to-body="true"`** —— el-table 的 `.cell` 是 `overflow:hidden`，不挂 body 会被裁掉。
  - `append-to-body` 不在 el-popover 文档里，但 2.15.14 由 Popper mixin 提供，**可用**。
  - 解析结果只认**对象/数组**；解析失败退回 `<pre>` 原文，空串显示「暂无原子配置」（别把「解析失败」装成「没有配置」）。
  - **限高 + 内部滚动**：`.aip-cfg { max-height: 60vh; overflow: auto; overscroll-behavior: contain }` + 细滚动条；字段可能非常多，别让它撑出屏幕。
    - json-viewer 的 `.jv-code` 在 `expand-depth` 全开时是 `overflow: visible`（`.jv-code.open`），**滚动由外层 `.aip-cfg` 承担**；它的默认 padding 30px/20px 要在弹层里收掉。
  - 内容元素仍是本组件渲染、带 scoped 属性 ⇒ `.aip-cfg` 样式写在 scoped 里生效；只有 popper 根节点（`.aip-cfg-popper`）要写非 scoped 块。
  - 操作列 `min-width` 从 200 调到 260 容纳 4 个按钮。

## 最新结果弹窗（2026-12-04 按用户给的参考代码**重写**，别再退回旧实现）
- 数据结构（`JSON.parse(res.data.aelAtomExecuteResult)`）：
  `{ timestamp, pre: { timestamp, content }, post: { timestamp, content } }`
  - ⚠️ 是 `pre` / `post` 两个**对象**，**不是** `pre_content` / `post_content` 平铺字段（旧实现是错的，mock 也跟着错了，现已全改）。
  - 判定「这段有没有」用 `Object.keys(pre).length` ⇒ 缺字段必须补 `{}`（`normalizeExecResult()`），否则模板直接抛错。
- 四种形态（模板 v-if 链，顺序别动）：
  1. `pre && post` → 变化比对（CodeDiff `oldString=pre.content` / `newString=post.content`，`:trim="true"`）+ 左右两栏日志（预采集取**第一条**、执行取**最后一条**）
  2. 只有 `post` → 执行结果（`post.content.execResultFlag === 'Y'` 走按 cmd 分 tab 的表格，否则整段 JSON + 时间）+ 执行日志
  3. 只有 `pre` → 「执行结果为空，请联系管理员」
  4. 都没有 → 「预采集-执行结果为空，执行结果为空，请联系管理员」
- 弹窗宽度：**有 post 就 95%**，否则 50%（参考实现的冗长条件化简后就是这个）。
- `aelMessage` = `{ pre: [{timestamp, content}], post: [...] }`（content 是 HTML，`v-html`）；`aelAtomExecuteHisResult` = `{ post: [...] }`（历史结果弹窗逐条渲染）。
- 三个字段都有 `normalize*()` 兜底（`normalizeMessage` / `normalizeExecResult` / `normalizeHisResult`），解析失败也返回**结构完整**的对象。
- 变量名跟参考实现对齐：`tabList`（不是 tableList）、`activeName`、`handleClick`、`colProp`、`aggregateByCmd`。
- mock（`getUniqueInfo`）按函数名造两种形态：`/diff/` → 只有 post + 表格；`/sql/` → 只有 post + JSON；其余 → pre+post 配置对象（走分支①）。已用 node 跑通四分支判定。

## 重查列表不能清 expandMap
- `_rowKey` = `aait_issue_id`（稳定），配合 `expand-row-keys` 自己维护 + `restoreExpand(快照)` 恢复展开态。
- 标注成功后重查列表，若清空 `expandMap`，已展开行会瞬间变「未匹配到该函数」。
- `expandOf()` 的空态对象必须是**模块级常量**（`EMPTY_EXPAND`），否则模板每帧拿到新对象、props 一直变。

## 校验
`node` 编译校验：vue-template-compiler + @babel/parser 编译两个 SFC 的 template/script（脚本要放在 ruoyi-ui 目录内才能解析到 node_modules）。
