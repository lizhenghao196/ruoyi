# REF — 休假报备 / 休假审批（vacationReport / vacationApproval）

两个页面**代码零共享**，各自一套。

## 公共前提
- 后端**没有** `/proxy/utils_base/valication/*`（2026-12-03 实测 `NoResourceFoundException`，全后端源码无此 Controller）。
- ⚠️ 接口前缀是 **`valication`**（不是 validation），后端拼写如此，**别"纠正"**。
- 两个接口都是 **POST + JSON body**、一个地址干多件事：
  - `/proxy/utils_base/valication/execute`：`executeType: select | insert | update`
  - `/proxy/utils_base/valication/getData`：`dataType: applicant | timeList | typeList | substitute`
- 成功码是字符串 **`'0000'`**（不是 200/0）。
- ⚠️ 直接 curl 这两个路径会返回 **401**（JWT 过滤器在路由匹配前先拦）⇒ **别把 401 当成「接口存在」**。
- ⚠️ 两页的请求 baseURL 都是 **`/`**（用户要求）：文件内 `const REQUEST_BASE_URL = "/"` + `apiRequest(config)` 包装，所有调用点走 `apiRequest`，**不套 `/dev-api`** ⇒ 最终地址 `http://<host>/proxy/utils_base/valication/execute`。
  - 本地 dev server **只代理 `/dev-api`**，所以本地打 `/proxy/...` 会落到 history fallback（拿回 index.html）；要本地通必须加 `devServer.proxy` 或部署到网关后面。
- mock 开关写在各接口 js **顶部**的 `let USE_MOCK`，已登记 `vue.config.js` 的 `INLINE_FLAG_FILES` 白名单。

## 休假报备（vacationReport，2026-12-02）
- 文件：`views/tool/vacationReport/{index.vue,components/RequestFormDialog.vue}` + `api/tool/vacationReport.js` + `_mockVacationReport.js`；菜单 `sql/vacationReport_menu.sql`（2010 常用工具 / 2011 休假报备），路由 `/commonTool/vacationReport`。
- 开关现为 `false`（用户 2026-12-03 09:43 自行改回），后端无接口 ⇒ 该页会报错，**不是 bug**。`_mockFlagVacationReport.js` 已删除，**别再建回来**。
- 列表 = **同一接口调两次**（`{applicant:nickName}` / `{filler:nickName}`）`Promise.all` 合并，按 id 去重（无 id 用 applicant+date+timeList+typeList 兜底），按日期倒序。
- 提交固定 `status:"0"`、`approver:""`、`filler = nickName`（弹窗不展示）。
- `getMyRequestList` 真实分支**返回数组** ⇒ mock 也必须返回数组（别包 `{code,data}`，否则页面空表）。
- ⚠️ **提交失败的原始原因展示在弹窗底部**：`submitError` + `describeError(err)`，优先 `err.payload.data`（后端把原因放 data、msg 为空），其次 `err.message`。失败时**弹窗不关闭**、不再弹 toast（拦截器已弹）。
- ⚠️ **代班同事必传两个字段**：`executeDate`（休假日期）+ `applicant`（**申请者下拉的值**，不是登录人 nickName）。日期或申请者任一变化都要 `resetSubstitutes()`（清空已选 + 清校验 + 重调），用 `substituteSeq` 丢弃乱序返回。mock 按周末/工作日给不同候选，且不按 applicant 过滤。
- 校验脚本 `Temp/vr_verify.mjs`（98 条）+ 浏览器 `vr_shot.mjs` / `vr_flow.mjs`。

## 休假审批（vacationApproval，2026-12-03）
- 文件：`views/tool/vacationApproval/{index.vue,components/HistoryDialog.vue}` + `api/tool/vacationApproval.js` + `_mockVacationApproval.js`；菜单 `sql/vacationApproval_menu.sql`（2012，parent 2010），路由 `/commonTool/vacationApproval`。
- 接口全部复用 `execute`：待审批 `{executeType:"select",status:"0"}`（**只请求一次**）；审批 `{executeType:"update",where:{applicant,date},status:"1"|"2",approver:nickName}`；历史 `Promise.all` 查 status=1/2 再聚合。
- ⚠️ **`where` 两页统一传对象**（`{applicant, date}`），**绝不 `JSON.stringify`**（2026-12-03 用户纠正：文档示例写成序列化字符串是错的）。
- 历史弹窗 = `el-tabs`（通过/驳回，默认 `passed`），表格**无操作列**；列定义抽成 `COLUMNS` 数组，两个 pane 共用 `v-for`。
- ⚠️ Element 只给非激活 pane 设 `aria-hidden="true"`，激活的那个属性是 `null` ⇒ 选择器用 `.el-tab-pane:not([aria-hidden="true"])`，写 `[aria-hidden="false"]` 零命中。
- 开关现为 `false`；校验脚本 `Temp/va_verify.mjs` + 浏览器 `va_flow_check.mjs`。
