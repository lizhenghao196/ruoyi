# MEMORY.md — RuoYi-Vue 工作台长期备忘

> 只留「不知道就会做错」的。**动手前读对应 REF**：`REF-alarm-analysis.md`、`REF-exec-page.md`、`REF-exec-detail.md`、`REF-exec-simple.md`、`REF-order-gantt.md`、`REF-systemProfile.md`、`REF-abnormalIssue.md`、`REF-vacation.md`。历史见 `2026-09-*.md` ~ `2026-12-*.md`。

## 项目约定
- 新页面 = `views/tool/<n>/index.vue` + `api/tool/<n>.js` + `sql/<n>_menu.sql`；菜单走数据库动态路由，**不写** `router/index.js`。
- **mock/真实开关**：函数体 = 真实接口 + `if(USE_MOCK) return mockApi('x',参数)`，mock 在 `_mock*.js`（动态 `import()`）。
  - **新写法（2026-12-03 起）**：`let USE_MOCK` 直接写在接口 js 顶部，**不要再建 `_mockFlag*.js`**。⚠️ 必须把该文件绝对路径加进 `vue.config.js` 的 `INLINE_FLAG_FILES` 白名单（否则 1 字节改动被 webpack 读缓存吃掉）。
  - 老写法 `_mockFlag*.js` 仍在：`_mockFlag.js`(execPage) / `_mockFlagSimple.js` / `_mockFlagAbnormalIssue.js`；**改 `execPlan.js` 必跑 `test_mock_switch.mjs`**。
- ⚠️ **失败原因在 `data` 里，不在 `msg`**：`{code:"0001", data:"插入失败: ...", msg:""}`。`utils/request.js` 已改造：非成功码的提示 `msg` 优先取**字符串 data**；reject 的 Error 上挂了 `err.payload`（整个信封）和 `err.code` ⇒ 用 `err.payload.data` 取原始原因。**别只 `catch(err => err.message)`**。
- ⚠️ **`code: 0` 能过拦截器是巧合**（`res.data.code || 200`）；配置中心成功码是字符串 `'0000'`（`SUCCESS_CODES = [200,'200','0000']`）⇒ **别写 `code === 200`**。
- ⚠️ **取载荷一律走 `pickPayload(res)`**：`data` 非 undefined/null 就用（`[]`/`''`/`0`/`false` 都算有值，别用 `||`），否则退 `rows`；页面里**不许出现裸 `res.data`/`res.rows`**。
- ⚠️ **`mapState(["nickName"])` 取不到值**：store 模块**没开 namespaced**，user state 挂在 `state.user` 下 ⇒ 必须 `...mapState({ nickName: s => s.user.nickName })`。写成数组是 `undefined`，零报错。

## 启动 / 运行
- 顺序 Redis → 后端 → 前端；MySQL 3306 常驻。
- Redis：`C:/Users/lenovo/.codex/tools/ruoyi-vue/redis-5.0.14.1` 下 `./redis-server.exe redis.windows.conf`。
- 后端：`unset SERVER__PORT` + `.../jdk17/jdk-17.0.19+10/bin/java.exe -jar ruoyi-admin/target/ruoyi-admin.jar --server.port=8080`（约 18s）。bash 里 `java` 不在 PATH。
- 前端：`ruoyi-ui` 下 `npm run dev`，端口 80，proxy → 8080，日志 `ruoyi-ui/npm-dev.log`。
- ⚠️ **后台启动绝不能加 `&`**（包装 shell 退出会连带回收进程；症状：日志停在 druid profile、`tasklist` 里没 java）。
- ⚠️ **必须显式 `--server.port=8080`**：shell 注入的 `SERVER__PORT=60044` 会被宽松绑定成 `server.port`。
- ⚠️ **改 mock 开关后页面没变，先怀疑 dev server 增量编译缓存**（已复发三次）：源码 `USE_MOCK=false`、页面照旧走 mock，**硬刷新/无痕都救不了**（bundle 本身就是旧的）。修法：**重启 `npm run dev`**（再不行删 `node_modules/.cache/babel-loader`）。
  - 取证：dev 下所有模块打在一个 `/static/js/2.js`（约 57MB），按模块名定位后看紧跟的 `var USE_MOCK = ...`；内联开关在产物里是 `var USE_MOCK = true;`（**没有** `exports.` 段）。`/static/js/<页面名>.js` 是 history fallback 返回的 index.html，抓它没意义。`vue.config.js` afterSeal 会打印 `[diag] ...` 先看那一行。
  - 根因多半是**长跑 webpack watcher 丢事件**：`touch` 源文件后看 `npm-dev.log` mtime 变不变 → 不变就是 watcher 死了，只能重启。

## Element 弹窗 / CSS 通用坑
- ⚠️ `append-to-body` 的弹窗里，页面根节点的 CSS 变量继承不到 ⇒ 在弹窗内容自己的包裹层再声明一份（或直接字面色值）。**但 scoped 样式仍生效**（元素自带 data-v 属性），只有 popper 根节点要写非 scoped 块。
- ⚠️ `el-dialog` 里的 `el-date-picker`，Esc 会连弹窗一起关 ⇒ 加 `:close-on-press-escape="false"` + `:close-on-click-modal="false"`。
- ⚠️ 全局元素选择器会漏进 scoped：`assets/styles/index.scss:99` 的 `aside { padding/margin-bottom/line-height/font-size }`；特异性只对「双方都声明过的属性」生效 ⇒ 这四个属性要在 scoped 里一起显式重置。
- ⚠️ 表格底线靠 `.el-table::before`（`--border` 变体自身 `border-bottom:none`），**绝不能 `display:none`**。
- ⚠️ 组件的 `size` 不写 = 跟 `main.js` 的全局 `Vue.use(Element,{size})`（导航栏「布局大小」cookie 控制），**不写 ≠ 默认大小**。
- ⚠️ el-table 的 `.cell` 是 `overflow:hidden` ⇒ 单元格里的 `el-popover` 必须 `:append-to-body="true"`（2.15.14 由 Popper mixin 提供，文档没写但可用）。

## 告警分析（alarmAnalysis）
- **页面不认 P1/P2/P3，只认「形态」**：唯一判定 `alarmAnalysis/shape.js`（纯函数）；顺序唯一来源 `METRIC_ORDER`。
- ⚠️ **接口/mock 数据不要擅自改**：用户要「页面不这么分」只改展示层；**用户点名要改的**才改。
- 列 `alertKey / summary / misinfoReason / alertReasonDesc / AgentTrace / output / more`；⚠️ `misinfoReason` 的 i 是小写。**按钮文字 2026-10-15 对调过**：output=「查看简报」、more=「告警详情」（只换文字，弹窗标题仍叫「告警详情」，刻意不一致）。
- 两个外链（新 tab，常量在 `AlarmTable.vue` 顶部）：`alertKey` → `http://alt.eprod-kzx1.cncb/#/jiraAlertInfo?alertKey=<值>`；more → `http://10.2.64.23/gdb_screen/#/agentInfo?activeRunId=<runId>`。判空别用 `||`（`runId: 0`）。
- 组别下拉走字典 `dict_system_group`，`form.teamName` 默认**「全量」**且**始终进参数**；日期默认当天-当天。**同一层级一律按条数降序**（二级「告警源」chip 没排）。
- **主列表查询**（2026-12-08）：`/monthly-report-api/osenv/cap/event/analyze`，`baseURL:'/'`，**绝不许加 `/dev-api`、`/prod-api`**；开关 `USE_MOCK_ANALYZE`（**与图表 `USE_MOCK` 独立**）；devServer 已加代理 `^/monthly-report-api`，否则本地无报错地「查不到」。
- **图表结构**（2026-12-08 改版）：**上下两块 grid** —— 上=数量折线+渐变面积，下=占比**柱状**（0~100% 固定刻度）。⚠️ 两块 `boundaryGap` 必须都 `true`，否则折线点对不上柱子中心；概览卡走 `chart.js: buildSummary()`（均值只算有值的天）。
- **「查看图表」弹窗**（2026-12-07）：`components/ChartDialog.vue` + 纯函数 `chart.js`；接口 `/proxy/event_ai_repot/api/ai/report` 用**下划线**参数 `start_date/end_date/team_name`，开关 `USE_MOCK` 在 `alarmAnalysis.js`。⚠️ 成功码是数字 **0**；`statistics_date` 是 RFC1123 要抽日月年；率是**字符串**、缺值给 `null`；`team_name` **原样传中文**（「全量」也传「全量」，不许转空串）。
- ⚠️ 表格高度：AI处置 传 `fixed-height`（固定 420）；P3/人工关单/自动化关单 不传（`max-height=420`），高度值**必须写成模板字面量**。概览区「告警总量」已删，只剩「重复性分析」（`v-if="duplicateGroupCount > 0"`）。
- 细节 → `REF-alarm-analysis.md`。

## 执行页面 / 明细弹窗 / 简版
- 简版环境 chip **0 流不展示**：`visibleEnvList`（`!e.responded || e.flowCount > 0`），判据是 `responded` 不是 `loaded`。节点卡片右下角 = 计划开始时分的时分秒。
- ⚠️ **mock 不全**：`planRes` 31 个计划、`executeResMap` 只有 11 个 key ⇒ BPC/DPS/PAY/DSI/LMP/DNET/CIS 取不到详情。
- 简版画布自动滚动**只认输入事件**（wheel/touchmove/滚动键/mousedown），**刻意不监听 `scroll`**；用户滚动后 20s 让位；新弹窗要加进 `anyDialogOpen`。
- 简版右栏「文档信息」**默认不展示**，查看明细里**双击工单**才展出（6:4）。地址 = `DOC_VIEW_BASE + file_name`，**不是**接口的 `url`；⚠️ `el-table-column` 的 `class-name` 会同时落到表头 `th`（选择器要限定 `td.xxx`）。
- ⚠️ **文档 iframe 跨源**（`10.2.64.36:8121`）⇒ 横滚只能把 iframe 撑宽让父容器出横条：`.esp-doc__frame { overflow: auto }` + `iframe { min-width: 1440px }`。
- 动手前必读 `REF-exec-page.md` / `REF-exec-detail.md` / `REF-exec-simple.md`（轮询静默、页头进度、哑组件契约、`type="expand"` **不能加 `fixed`**；execPlanList / execPageSimple 与 execPage **代码零共享**）。

## 工单甘特图（orderGantt）
- ⚠️ **横坐标固定「当天 18:00 → 次日 06:00」**：唯一判定 `ganttLayout.js` 的 `buildDayWindow(date)`（`WINDOW_START_HOUR=18`/`END=30`）；窗口外 width 裁 0（仍计入 `stats.total`）。改横坐标必跑 `og_window_check.mjs` + `og_probe_window_live.mjs`。
- 气泡右侧三枚胶囊 = 总耗时 → 节点耗时 → **实际耗时**（`hover.raw.actualCostTime` 原样展示，空 → 「暂无」，**始终渲染**）。
- ⚠️ 柱体文字「统一显示 + 省略号截断」：唯一实现 `truncateLabel()`（二分找最长前缀+…）；CSS ellipsis 只是兜底。
- ⚠️ **矩形宽度按 mode 拆**（唯一判定 `resolveSpan()`）：**MANUAL** 结束 = `beginTime + total_cost`（`endTime` 不参与）；**AUTO** = `max(beginTime+total_cost, node_detail 末位节点真正结束)`。
- 配色：**AUTO 绿 / MANUAL 蓝**（2026-09-24 对调，变量名不变只换值；气泡 `.og-tip__mode` 徽标硬编码要手动跟）。`BAR_PALETTE` **不许有红/玫红/粉**。
- **AUTO 暂停区域**：`node_detail` 按 `plan_start_time` 升序串行执行，纯函数 `computeNodeTimeline` 挂 `bar.timeline`。
- **人数两条逻辑**：逻辑一 = 五段总分最大值**先四舍五入**成 D，`D>2` 才 `D-2`（2.5→1，**不是 ceil**）；逻辑二 = 只看后四段，连续 N 段 >1 → N-1。改动要同改 `calcExtraStaff`、`explainStaffResult`、`py/order_workload.py`（py 用 `js_round`）。0 人不渲染；tooltip 挂 body ⇒ 样式非 scoped、判可见别用 `offsetParent`。⚠️ mock 0211/0212/0213 现算 2 人（故意的）。
- 详见 `REF-order-gantt.md`。

## 系统画像（systemProfile）
- ⚠️ 链路关系图 **2026-12-17 已换 G6 4.8**（`@antv/g6`，`vue.config.js` 需 transpile `@antv/g6*`）：自上而下不变、不分组、不折叠；默认只画点、放大才显示节点名（字号屏幕恒定 11px + 碰撞贪心，hub 优先）；悬浮节点入边琥珀/出边青绿、其余淡出；**全部用曲线（曾试过正交总线，用户明确否掉，别再上）**；`buildTopology` 排序=**原始两轮重心法**（2026-12-17 曾升级为多轮重心+相邻交换，生产效果不好看已按用户要求改回，别再上），大图再按连线横向聚拢（`minGap`，同簇更紧、簇间留白）；详情见 `2026-12-17.md` 与 REF 顶部提示（旧 echarts 段落已作废）。
- ⚠️ **右侧链路图 = 选中组件的 key + 它下游整条链**（向下闭包）：`filterLinksByClusters` 只认 fnode、全等，不看终点。**根只认 `expandedClusters`**；`集群关系[组件].nodes` **绝不能并进根集合**，只在「全展开却零命中」兜底；闭包后剔掉「已收起集群」起点的边。
- ⚠️ **主机列表折叠态与链路图共用 `openClusters`**：根集合 = `linkRootNames`；**默认只展开第一个集群**（唯一入口 `defaultOpenClusters()`）；写一律走 `setOpenClusters()`；`toggleAllClusters` 是切换语义。
- ⚠️ **echarts 4.9 `lines` 不渲染 label** ⇒ desc 用 scatter 挂锚点，且 `symbol:'none'` 元素根本不创建（用 `circle`+透明）。「空间合适」= 节点≤14 且线段≤12 且每条带 desc 线段 ≥60px，一条不满足就**全部**退回悬浮卡片。
- ⚠️ **几百个集群卡顿主因不是 echarts**（实测 310 集群 echarts 仅 3.4%）：根因 `el-collapse` 用 `v-show`（首屏建 310 个 el-table）。CSS 禁用 transition 无效。
- ⚠️ **主机列表三层懒加载，别退回 v-show**：① 只有 `openClusters` 里的才建表；② 展开但屏外渲染占位块（`IntersectionObserver`，root = `.profile-hosts__panel`，rootMargin 400px）；③ `.el-collapse-item__wrap` 加 `content-visibility: auto`（占位高度必须与 `placeholderStyle` 的 41+37×行数 口径一致）。
- ⚠️ **观察器必须校验 root 身份**：`_clusterObserverRoot === this.$refs.hostsPanel` 才复用。`doSearch` 里 `loading=true` 会重建 `hostsPanel`，旧 root 脱离文档 ⇒ 占位块永久停在「滚动到此加载」。
- ⚠️ **组件配套操作三按钮**只在 `CONFIG_ACTION_COMPONENTS`（NGINX/HAPROXY/微服务/JAVA微服务）的折叠头中间；折叠头是三列 grid；**按钮容器和按钮都必须 `@click.stop`**；loading 用 `cfgLoading` 对象 key=`集群名|动作`（`$set`/`$delete`）。
- **读取文件 content 两种形态**：`cfgJsonOfContent()` —— 对象直接认，字符串看首字符 `{`/`[` 再 try parse，**失败必须退回文本**。
- ⚠️ **集群关系右侧刷新必须 silent + 遮罩式 loading**：`doSearch(q,{silent:true})` 只置 `refreshing`（一旦 `loading=true` 刷新按钮自己就消失）。
- 细节 → `REF-systemProfile.md`。

## 异常问题（abnormalIssue）/ 休假报备 / 休假审批
- 三个页面的细节（字段命名、接口拼写、列顺序、popover 坑、where 传对象）全部在 `REF-abnormalIssue.md` 和 `REF-vacation.md`，改之前必读。
- 一句话版本：abnormalIssue 列表**下划线**、queryAotmOfNode **驼峰**，两套别统一；休假两页接口前缀是 **`valication`** 且 baseURL 是 `/`（后端没这个 Controller，mock 关了就报错）。

## 校验 / 协作
- node 校验：`cd C:/Users/lenovo/AppData/Local/Temp && node --experimental-loader ./vr_loader.mjs ./vr_verify.mjs`；SFC 语法校验脚本要放在 `ruoyi-ui` 目录内才能解析到 node_modules。浏览器像素校验见技能 `ruoyi-ui-node-verify`（playwright + `C:/Program Files/Google/Chrome/Application/chrome.exe`，必须显式 `executablePath`）。
- 不自动跑构建；纯前端改动无需构建。后端 `java -jar` 改动需重构建+重启，**须先说明并等用户明确要求**。工具链 `C:\Users\lenovo\.codex\tools\ruoyi-vue`。
- 已知无害告警：`systemProfile/systemProfile.zip` 被 `require.context` 扫到 → `Compiled with 1 warning`。
