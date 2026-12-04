# MEMORY.md — RuoYi-Vue 工作台长期备忘

> 只留「不知道就会做错」的。**动手前读对应 REF**：`REF-alarm-analysis.md`、`REF-exec-page.md`、`REF-exec-detail.md`、`REF-exec-simple.md`、`REF-order-gantt.md`、`REF-systemProfile.md`。历史见 `2026-09-*.md` ~ `2026-12-*.md`。

## 项目约定
- 新页面 = `views/tool/<n>/index.vue` + `api/tool/<n>.js` + `sql/<n>_menu.sql`；菜单走数据库动态路由，**不写** `router/index.js`。
- **mock/真实开关**：函数体 = 真实接口 + `if(USE_MOCK) return mockApi('x',参数)`，mock 在 `_mock*.js`（动态 `import()`）。
  - **新写法（2026-12-03 用户明确要求）**：`let USE_MOCK` **直接写在接口 js 顶部**（如 `vacationReport.js`），**不要再建 `_mockFlag*.js`**。⚠️ 必须同时把该文件绝对路径加进 `vue.config.js` 的 `INLINE_FLAG_FILES` 白名单（否则 1 字节的改动会被 webpack 读缓存吃掉，见「启动/运行」那条）。
  - 老写法 `_mockFlag*.js` 仍存在于 `_mockFlag.js`(execPage) / `_mockFlagSimple.js` / `_mockFlagAbnormalIssue.js`，**改 `execPlan.js` 必跑 `test_mock_switch.mjs`**。
- ⚠️ **失败原因在 `data` 里，不在 `msg`**（2026-12-03）：utils_base 失败返回 `{code:"0001", data:"插入失败: (1062, Duplicate entry ...)", msg:""}`。`utils/request.js` 已改造：① 非成功码的提示 `msg` 优先取**字符串 data**（原来只显示「系统未知错误」）；② 非成功码/500 分支 reject 的 Error 上挂了 `err.payload`（整个信封）和 `err.code`，调用处用 `err.payload.data` 取原始原因。**别只写 `catch(err => err.message)` 就当拿到原因了**（原实现 reject 的是字符串 `'error'`，连 message 都没有）。
- ⚠️ **`code: 0` 能过拦截器是巧合**（`utils/request.js` 用 `res.data.code || 200`）；配置中心成功码是字符串 `'0000'`（`SUCCESS_CODES = [200,'200','0000']`）⇒ **别写 `code === 200`**。
- ⚠️ **取载荷一律走 `pickPayload(res)`**：`data` 非 undefined/null 就用它（`[]`/`''`/`0`/`false` 都算有值，别用 `||`），否则退 `rows`；页面里**不许出现裸 `res.data`/`res.rows`**。
- ⚠️ **`mapState(["nickName"])` 取不到值**（2026-12-02）：store 模块**没开 namespaced**，user state 挂在 `state.user` 下 ⇒ 必须写 `...mapState({ nickName: state => state.user.nickName })`。写成数组形式是 `undefined`，零报错、列表按空名查。

## 启动 / 运行（2026-11-13 复核有效）
- 顺序 Redis → 后端 → 前端；MySQL 3306 常驻。
- Redis：`C:/Users/lenovo/.codex/tools/ruoyi-vue/redis-5.0.14.1` 下 `./redis-server.exe redis.windows.conf`。
- 后端：`unset SERVER__PORT` + `.../jdk17/jdk-17.0.19+10/bin/java.exe -jar ruoyi-admin/target/ruoyi-admin.jar --server.port=8080`（约 18s）。
- 前端：`ruoyi-ui` 下 `npm run dev`，端口 80，proxy → 8080，日志 `ruoyi-ui/npm-dev.log`（根目录 `frontend.log` 是旧的）。
- ⚠️ **后台启动绝不能加 `&`**（包装 shell 退出会连带回收进程；症状是日志停在 druid profile、`tasklist` 里没 java）。
- ⚠️ **必须显式 `--server.port=8080`**：shell 注入的 `SERVER__PORT=60044` 被宽松绑定成 `server.port`。
- ⚠️ **改 mock 开关后页面没变，先怀疑 dev server 增量编译缓存**（已复发两次，2026-12-01 / 12-02）：源码 `USE_MOCK=false`、页面照旧走 mock，**硬刷新/无痕都救不了**（bundle 本身就是旧的）。修法：**重启 `npm run dev`**（再不行删 `node_modules/.cache/babel-loader`）。
  - 取证：dev 下所有模块都打在一个 `/static/js/2.js`（约 57MB，未压缩），按 `"./src/api/tool/_mockFlagXxx.js":` 定位，紧跟的 `var USE_MOCK = exports.USE_MOCK = true/false` 才是**实际生效值**；`/static/js/<页面名>.js` 是 history fallback 返回的 index.html，抓它没意义。
    - **内联开关**（写在接口 js 里、不导出）在产物里是 `var USE_MOCK = true;`（**没有** `exports.` 段），要按模块名定位后单独抓。`vue.config.js` 的 afterSeal 诊断会打印 `[diag] _mockFlag* = ... | 内联 USE_MOCK = ...`，先看这一行。
  - 根因多半是**长跑的 webpack watcher 丢了事件**（本例 server 跑了 24h+，日志最后一次编译停在上午）。`touch src/api/tool/_mockFlagXxx.js` 后看 `npm-dev.log` mtime 变不变 → 不变就是 watcher 死了，只能重启。
- bash 里 `java` 不在 PATH，必须绝对路径。

## Element 弹窗 / CSS 通用坑
- ⚠️ `append-to-body` 的弹窗里，页面根节点的 CSS 变量继承不到 ⇒ 在弹窗内容自己的包裹层再声明一份（或干脆用字面色值）。
- ⚠️ `el-dialog` 里的 `el-date-picker`，Esc 会连弹窗一起关 ⇒ 弹窗加 `:close-on-press-escape="false"` + `:close-on-click-modal="false"`。
- ⚠️ 全局元素选择器会漏进 scoped：`assets/styles/index.scss:99` 的 `aside { padding/margin-bottom/line-height/font-size }`；特异性只对「双方都声明过的属性」生效 ⇒ 这四个属性要在 scoped 里一起显式重置。
- ⚠️ 表格底线靠 `.el-table::before`（`--border` 变体自身 `border-bottom:none`），**绝不能 `display:none`**。
- ⚠️ 组件的 `size` 不写 = 跟 `main.js` 的全局 `Vue.use(Element,{size})`（导航栏「布局大小」cookie 控制），**不写 ≠ 默认大小**。

## 告警分析（alarmAnalysis）
- **页面不认 P1/P2/P3，只认「形态」**：唯一判定 `alarmAnalysis/shape.js`（纯函数）；顺序唯一来源 `METRIC_ORDER`。
- ⚠️ **接口/mock 数据不要擅自改**：用户要「页面不这么分」只改展示层；**用户点名要改的**才改。
- 列 `alertKey / summary / misinfoReason / alertReasonDesc / AgentTrace / output / more`；⚠️ `misinfoReason` 的 i 是小写；`alertSource`/`closedBy` 不展示。**按钮文字 2026-10-15 对调过**：output=「查看简报」、more=「告警详情」（只换文字，弹窗标题仍叫「告警详情」，刻意不一致）。
- 两个外链（新 tab，常量在 `AlarmTable.vue` 顶部）：`alertKey` → `http://alt.eprod-kzx1.cncb/#/jiraAlertInfo?alertKey=<值>`；more → `http://10.2.64.23/gdb_screen/#/agentInfo?activeRunId=<runId>`。判空别用 `||`（`runId: 0`）。
- 组别下拉走字典 `dict_system_group`，`form.teamName` 默认**「全量」**且**始终进参数**；日期默认当天-当天。**同一层级一律按条数降序**（`sortByCountDesc`；二级「告警源」chip 没排）。
- ⚠️ 表格高度：AI处置 传 `fixed-height`（固定 420）；P3/人工关单/自动化关单 不传（`max-height=420`），高度值**必须写成模板字面量**。概览区「告警总量」已删，只剩「重复性分析」（`v-if="duplicateGroupCount > 0"`）。
- 细节（`levelTone`、`flattenLevel`、窄屏降级、校验脚本、字典 SQL）→ `REF-alarm-analysis.md`。

## 执行页面 / 明细弹窗 / 简版
- 简版环境 chip **0 流不展示**：`visibleEnvList`（`!e.responded || e.flowCount > 0`）——判据是 `responded` 不是 `loaded`。节点卡片右下角 = 计划开始时分的时分秒（`planStartClock`）。
- ⚠️ **mock 不全**：`planRes` 31 个计划、`executeResMap` 只有 11 个 key ⇒ BPC/DPS/PAY/DSI/LMP/DNET/CIS 取不到详情。
- 简版画布自动滚动**只认输入事件**（wheel/touchmove/滚动键/mousedown），**刻意不监听 `scroll`**；用户滚动后 20s 让位；新弹窗要加进 `anyDialogOpen`。
- 简版右栏「文档信息」**默认不展示**，查看明细里**双击工单**才展出（6:4）。地址 = `DOC_VIEW_BASE + file_name`，**不是**接口的 `url`；⚠️ `el-table-column` 的 `class-name` 会同时落到表头 `th`（选择器要限定 `td.xxx`）。
- ⚠️ **文档 iframe 跨源**（`10.2.64.36:8121`）⇒ 横滚只能把 iframe 撑宽让父容器出横条：`.esp-doc__frame { overflow: auto }`（不能改回 hidden）+ `iframe { min-width: 1440px }`。
- 动手前必读 `REF-exec-page.md` / `REF-exec-detail.md` / `REF-exec-simple.md`（轮询静默、页头进度、哑组件契约、`type="expand"` **不能加 `fixed`**；execPlanList / execPageSimple 与 execPage **代码零共享**）。

## 工单甘特图（orderGantt）
- ⚠️ **横坐标固定「当天 18:00 → 次日 06:00」**：唯一判定 `ganttLayout.js` 的 `buildDayWindow(date)`（`WINDOW_START_HOUR=18`/`END=30`）；窗口外 width 裁 0（仍计入 `stats.total`）。改横坐标必跑 `og_window_check.mjs` + `og_probe_window_live.mjs`。
- 气泡右侧三枚胶囊 = 总耗时 → 节点耗时 → **实际耗时**（取 `hover.raw.actualCostTime`，原样展示，空 → 「暂无」，**始终渲染**）。
- ⚠️ 柱体文字「统一显示 + 省略号截断」：唯一实现 `truncateLabel()`（二分找最长前缀+…）；CSS ellipsis 只是兜底。
- ⚠️ **矩形宽度按 mode 拆**（唯一判定 `resolveSpan()`）：**MANUAL** 结束 = `beginTime + total_cost`（`endTime` 不参与）；**AUTO** = `max(beginTime+total_cost, node_detail 末位节点真正结束)`。
- 配色：**AUTO 绿 / MANUAL 蓝**（2026-09-24 对调，变量名不变只换值；气泡 `.og-tip__mode` 徽标硬编码要手动跟）。`BAR_PALETTE` **不许有红/玫红/粉**（现 6 色绿蓝黄橙青紫）。
- **AUTO 暂停区域**：`node_detail` 按 `plan_start_time` 升序串行执行，纯函数 `computeNodeTimeline` 挂 `bar.timeline`。
- **人数两条逻辑**：逻辑一 = 五段总分最大值**先四舍五入**成 D，`D>2` 才 `D-2`（2.5→1，**不是 ceil**）；逻辑二 = 只看后四段，连续 N 段 >1 → N-1。改动要同改 `calcExtraStaff`、`explainStaffResult`、`py/order_workload.py`（py 用 `js_round`）。说明只解读 par、不重算；0 人不渲染；tooltip 挂 body ⇒ 样式非 scoped、判可见别用 `offsetParent`。⚠️ mock 0211/0212/0213 现算 2 人（故意的）。
- 详见 `REF-order-gantt.md`。

## 系统画像（systemProfile）
- ⚠️ **右侧链路图 = 选中组件的 key + 它下游整条链**（向下闭包）：`filterLinksByClusters` 只认 fnode、全等，不看终点。**根只认 `expandedClusters`**；`集群关系[组件].nodes` **绝不能并进根集合**，只在「全展开却零命中」兜底；闭包后剔掉「已收起集群」起点的边。
- ⚠️ **主机列表折叠态与链路图共用 `openClusters`**：根集合 = `linkRootNames`；**默认只展开第一个集群**（唯一入口 `defaultOpenClusters()`）；写一律走 `setOpenClusters()`；`toggleAllClusters` 是切换语义。
- ⚠️ **echarts 4.9 `lines` 不渲染 label** ⇒ desc 用 scatter 挂锚点，且 `symbol:'none'` 元素根本不创建（用 `circle`+透明）。「空间合适」= 节点≤14 且线段≤12 且每条带 desc 线段 ≥60px，一条不满足就**全部**退回悬浮卡片。
- ⚠️ **几百个集群卡顿主因不是 echarts**（实测 310 集群 echarts 仅 3.4%）：根因 `el-collapse` 用 `v-show`（首屏建 310 个 el-table）。CSS 禁用 transition 无效。
- ⚠️ **主机列表三层懒加载，别退回 v-show**：① 只有 `openClusters` 里的才建表；② 展开但屏外渲染占位块（`IntersectionObserver`，root = `.profile-hosts__panel`，rootMargin 400px）；③ `.el-collapse-item__wrap` 加 `content-visibility: auto`（占位高度必须与 `placeholderStyle` 的 41+37×行数 口径一致）。
- ⚠️ **观察器必须校验 root 身份**：`_clusterObserverRoot === this.$refs.hostsPanel` 才复用。`doSearch` 里 `loading=true` 会重建 `hostsPanel`，旧 root 脱离文档 ⇒ 占位块永久停在「滚动到此加载」（症状：只有「切系统 + 收起再展开」才坏）。
- ⚠️ **组件配套操作三按钮**只在 `CONFIG_ACTION_COMPONENTS`（NGINX/HAPROXY/微服务/JAVA微服务）的折叠头中间；折叠头是三列 grid；**按钮容器和按钮都必须 `@click.stop`**；loading 用 `cfgLoading` 对象 key=`集群名|动作`（`$set`/`$delete`）。
- **读取文件 content 两种形态**：`cfgJsonOfContent()` —— 对象直接认，字符串看首字符 `{`/`[` 再 try parse，**失败必须退回文本**。
- ⚠️ **集群关系右侧刷新必须 silent + 遮罩式 loading**：`doSearch(q,{silent:true})` 只置 `refreshing`（一旦 `loading=true` 刷新按钮自己就消失）。
- 细节（`refreshTopo`/`applyComponentLinks`、`topoLabelOf` 不许削两段式名字、悬浮卡片单击固定+复制、像素断言要 A/B 不要 hex）→ `REF-systemProfile.md`。

## 异常问题（abnormalIssue，2026-12-01 新建）
- 文件：`views/tool/abnormalIssue/{index.vue,components/IssueAnnotateDialog.vue,components/IssueExpandPanel.vue}` + `api/tool/abnormalIssue.js`（**零共享**，copy 自 execPageSimple）。
- ⚠️ **两套命名并存**：列表 `planExecIssues` 返回**下划线**（`aai_instance_atom_id`），`queryAotmOfNode` 返回**驼峰**（`aaiInstanceAtomId`/`functions[].funcName`），别统一。
- 文档给 `http://10.2.64.36:8121/api/executeIndex/...`，前端按网关约定写 `/python/api/executeIndex/...`。
- 展开行只放匹配到的那一个函数，**去掉「执行」按钮**；字典 `abnormal_issue_status`（value 就是中文值）、菜单 2005；入库后 `del sys_dict:abnormal_issue_status`。
- **页面刻意极简**：只有「查询条件 + 表格 + 分页」，别再加页头/卡片/刷新按钮。mock 开关 `_mockFlagAbnormalIssue.js`（**现为 false**）。
- ⚠️ **重查列表不能清 `expandMap`**：`_rowKey` 用 `aait_issue_id` + `expand-row-keys` 自己维护，`restoreExpand(快照)` 恢复。

## 休假报备（vacationReport，2026-12-02 新建）
- 文件：`views/tool/vacationReport/{index.vue,components/RequestFormDialog.vue}` + `api/tool/vacationReport.js` + `_mockVacationReport.js`；菜单 `sql/vacationReport_menu.sql`（2010 常用工具 / 2011 休假报备，已入库），路由 `/commonTool/vacationReport`。
- **开关在 `vacationReport.js` 顶部 `let USE_MOCK`**（⚠️ 2026-12-03 09:43 **用户自行改回 `false`**，后端无接口 ⇒ 该页会报错，不是 bug），`_mockFlagVacationReport.js` 已于 2026-12-03 删除，**别再建回来**；该文件已登记 `INLINE_FLAG_FILES` 白名单。
- ⚠️ **后端没有 `/proxy/utils_base/valication/*`**（2026-12-03 实测 `NoResourceFoundException`，全后端源码无此 Controller）⇒ `USE_MOCK = false` 会让列表/下拉/新增/删除全部失败。⚠️ 直接 curl 这个路径会返回 **401**（JWT 过滤器在路由匹配前先拦），**别把 401 当成「接口存在」**。
- ⚠️ 接口前缀是 **`/proxy/utils_base/valication`** —— 就是 **valication**（不是 validation），后端拼写如此，**别"纠正"回去**。
- 两个接口都是 **POST + JSON body**、一个地址干多件事：`/proxy/utils_base/valication/execute`（`executeType: select|insert`）、`/getData`（`dataType: applicant|timeList|typeList|substitute`）。成功码 `'0000'`。
- 列表 = **同一接口调两次**（`{applicant:nickName}` / `{filler:nickName}`）`Promise.all` 合并，**按 id 去重**（无 id 用 applicant+date+timeList+typeList 兜底），按日期倒序。
- 提交固定 `status:"0"`、`approver:""`、`filler = nickName`（弹窗不展示）。**`getMyRequestList` 真实分支返回数组** ⇒ mock 也必须返回数组（别再包 `{code,data}`，否则页面空表）。
- ⚠️ **提交失败的原始原因展示在弹窗底部**（2026-12-03）：`RequestFormDialog` 的 `submitError` + `describeError(err)`，优先 `err.payload.data`（后端把原因放 data，msg 为空），其次 `err.message`。失败时**弹窗不关闭**、不再弹 toast（拦截器已弹）。
- ⚠️ **代班同事必传两个字段**：`executeDate`（休假日期）+ `applicant`（**申请者下拉的值**，2026-12-03 二次修正：不是登录人 nickName）。**日期或申请者任一变化**都要走 `resetSubstitutes()`（清空已选 + 清校验 + 重调），用 `substituteSeq` 丢弃乱序返回。mock 按周末/工作日给不同候选；mock 不按 applicant 过滤。
- 校验脚本 `Temp/vr_verify.mjs`（98 条）+ 浏览器 `vr_shot.mjs` / `vr_flow.mjs`。

## 休假审批（vacationApproval，2026-12-03 新建）
- 文件：`views/tool/vacationApproval/{index.vue,components/HistoryDialog.vue}` + `api/tool/vacationApproval.js` + `_mockVacationApproval.js`；菜单 `sql/vacationApproval_menu.sql`（2012，parent 2010 常用工具，已入库），路由 `/commonTool/vacationApproval`。**与 vacationReport 代码零共享**。
- 接口全部复用 `/proxy/utils_base/valication/execute`：待审批 `{executeType:"select",status:"0"}`（**只请求一次**）；审批 `{executeType:"update",where:{applicant,date},status:"1"|"2",approver:nickName}`（2026-12-03 新增 approver）；历史 `Promise.all` 查 status=1 / 2 再聚合。
- ⚠️ **`where` 两页统一传对象**（`{applicant, date}`），**绝不 `JSON.stringify`**（2026-12-03 用户纠正：之前 vacationReport 按文档示例写成序列化字符串是错的）。`buildWhere()` 仍保留但返回对象。
- 历史弹窗 = `el-tabs`（通过/驳回，默认 `passed`），表格**无操作列**；列定义抽成 `COLUMNS` 数组，两个 pane 共用 `v-for` 渲染。
- ⚠️ **Element 只给非激活 pane 设 `aria-hidden="true"`**，激活的那个属性是 `null` ⇒ 测试/选择器要用 `.el-tab-pane:not([aria-hidden="true"])`，写 `[aria-hidden="false"]` 会零命中。
- 开关 `vacationApproval.js` 顶部 `let USE_MOCK`（⚠️ 2026-12-03 10:12 用户改成 `false`），已登记 `INLINE_FLAG_FILES`。校验脚本 `Temp/va_verify.mjs` + 浏览器 `va_flow_check.mjs`（4 条待审批 → 通过 1 条 → 3 条；历史通过 4 / 驳回 2）。
- ⚠️ **休假报备 + 休假审批两页的请求 baseURL 都是 `/`**（2026-12-03 用户要求）：文件内 `const REQUEST_BASE_URL = "/"` + `apiRequest(config)` 包装（`request(Object.assign({baseURL}, config))`），所有调用点一律走 `apiRequest`，**不套 `/dev-api`** ⇒ 最终地址 `http://<host>/proxy/utils_base/valication/execute`。
  - 本地 dev server **只代理 `/dev-api`**，所以本地打 `/proxy/...` 会落到 history fallback（拿回 index.html）；要本地通必须再加 `devServer.proxy` 或部署到网关后面。

## 校验 / 协作
- node 校验：`cd C:/Users/lenovo/AppData/Local/Temp && node --experimental-loader ./vr_loader.mjs ./vr_verify.mjs`；浏览器像素校验见技能 `ruoyi-ui-node-verify`（playwright + `C:/Program Files/Google/Chrome/Application/chrome.exe`，必须显式 `executablePath`）。
- 不自动跑构建；纯前端改动无需构建。后端 `java -jar` 改动需重构建+重启，**须先说明并等用户明确要求**。工具链 `C:\Users\lenovo\.codex\tools\ruoyi-vue`。
- 已知无害告警：`systemProfile/systemProfile.zip` 被 `require.context` 扫到 → `Compiled with 1 warning`。
