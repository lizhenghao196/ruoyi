import request from "@/utils/request";
// import { USE_MOCK } from "./_mockFlagAbnormalIssue";
let USE_MOCK = true; // 默认 true，方便看效果。改成 false 就走真实接口。

/**
 * 异常问题（系统工具 > 异常问题）接口
 * ==========================================================================
 * ⚠️ 本文件是**独立的一份**，页面里用到的每一个接口都抄在这里，
 *    **不从 execPageSimple.js / execPlan.js 里 import 任何东西** ——
 *    用户明确要求「接口、组件都不要跨文件引用，用到就 copy 一份过来」，
 *    所以这里出现的 queryAotmOfNode / getUniqueInfo / updateFunctionStatus
 *    是执行页面简版的**副本**，两边各自演化，改一边不要顺手同步另一边。
 *
 * 两类接口的来源不同，前缀也不同，别混：
 *
 *   ① 异常问题自己的接口（python 服务）
 *      文档里的地址是 http://10.2.64.36:8121/api/executeIndex/...
 *      前端按项目网关约定写成 /python/api/executeIndex/...（与
 *      execPageSimple.js 的 /python/api/func/* 同一套规则：网关把 /python 前缀
 *      转发到 python 服务，并去掉这一段）。
 *      ⚠️ 换环境时只改下面这一个常量 ISSUE_API_BASE，别散落到各个函数里。
 *
 *   ② 执行页面简版那批接口（java 服务，/release/*）
 *      原样复制，路径与方法都没动。
 *
 * 成功码：python 那批接口成功时 `code` 是 **0**（不是若依的 200）。
 *   现在能过 axios 拦截器是因为 utils/request.js 写的是 `res.data.code || 200`
 *   （0 是 falsy，回落成 200）。**所以调用处别判 `code === 200`**，
 *   判成功只看有没有载荷 / 有没有抛错。
 *
 * 演示 / 真实接口的切换：
 *   每个函数开头都是同一个套路 ——
 *     if (USE_MOCK) { return mockApi('xxx', 参数) }   // 走 ./_mockAbnormalIssue.js
 *     return request({ ... })                        // 走真实接口
 *   开关在 ./_mockFlagAbnormalIssue.js 的 USE_MOCK（**默认 true**），改一处整页生效。
 * ==========================================================================
 */

/** python 服务（异常问题）接口前缀，换网关/换环境只改这里 */
const ISSUE_API_BASE = "/python/api/executeIndex";

/**
 * 按需加载 mock 实现并调用。
 *
 * 开关在 ./_mockFlagAbnormalIssue.js 的 USE_MOCK（**默认 true**，方便看效果）。
 * 用动态 import：USE_MOCK 为 false 时这一支根本不会执行，
 * _mockAbnormalIssue.js 也就不会被加载（webpack 会切成独立 chunk）。
 *
 * 接真实接口 = 把 USE_MOCK 改成 false，然后这三行 mock 分支可以留着
 * （编译期常量下会被消掉），也可以连同 _mockAbnormalIssue.js 一起删。
 */
function mockApi(name, ...args) {
  return import("./_mockAbnormalIssue").then((mod) => mod[name](...args));
}

/**
 * 从接口返回里取出「有效载荷」—— 后端这一批接口的返回不统一：
 * 有的把数据放在 `data`（python 那批），有的放在 `rows`（若依分页那批）。
 * 所以页面上取值**一律走这里**，不要再直接写 `res.data` / `res.rows`。
 *
 * 规则（顺序是刻意的，别改成「哪个有值用哪个」的模糊判断）：
 *   1. `data` 不是 undefined / null → 用 `data`（**空数组 `[]` 也算有值**）
 *   2. 否则 `rows` 不是 undefined / null → 用 `rows`
 *   3. 都没有 → null
 *
 * ⚠️ 判「有没有值」必须用 `!== undefined && !== null`，**不能用 `||`**：
 *    空数组 / `0` / `''` 都是合法载荷，用 `||` 会被判成 falsy 而错误回落。
 *
 * @param {Object} res 接口原始返回
 * @returns {*} 载荷（可能是对象 / 数组 / 字符串），取不到时 null
 */
export function pickPayload(res) {
  if (!res || typeof res !== "object") {
    return null;
  }
  if (res.data !== undefined && res.data !== null) {
    return res.data;
  }
  if (res.rows !== undefined && res.rows !== null) {
    return res.rows;
  }
  return null;
}

/* ------------------------------ 异常问题列表 ------------------------------ */

/**
 * 查询异常状态函数列表
 *
 * GET /api/executeIndex/planExecIssues?date=&page=&per_page=&confirm_status=
 * （前端路径见文件头说明，实际发的是 /python/api/executeIndex/planExecIssues）
 *
 * 入参：
 *   date            String  必传，执行日期 'YYYY-MM-DD'
 *                           （不传后端默认查前一天，但页面始终显式传）
 *   page            Number  页码，默认 1
 *   per_page        Number  每页条数，默认 20
 *   confirm_status  String  问题状态，取值：已确认 / 待确认 / 非问题 / 已解决
 *                           （传的是**中文值本身**，不是编码；空串表示不按状态过滤）
 *
 * 返回：
 * {
 *   code: 0,
 *   msg: '查询成功',
 *   data: {
 *     has_next: false, has_prev: false,
 *     items: [{
 *       aai_atom_name, aai_function_name,
 *       aai_instance_atom_id,        // 原子 id —— 展开行匹配用（数字）
 *       aai_instance_node_id,        // 节点 id —— 展开时调 queryAotmOfNode 用（数字）
 *       aai_workflow_instance_id,
 *       aait_issue_id,               // 问题 id —— 标注接口的路径参数
 *       aait_issue_confirm_status,   // 问题状态（中文值）
 *       aait_issue_root_cause,       // 问题说明（标注弹窗的「原因说明」回填值）
 *       aait_issue_type,             // 函数状态，如「状态非成功」
 *       aait_issue_related_order, arip_exec_date, arip_exec_plan_name,
 *       create_by, create_time, update_by, update_time, remark
 *     }],
 *     page: 1, page_size: 30, total: 1, total_pages: 1
 *   }
 * }
 *
 * ⚠️ 这一层返回的字段是**下划线命名**（aai_instance_atom_id / aai_function_name），
 *    而 queryAotmOfNode 返回的是**驼峰命名**（aaiInstanceAtomId / functions[].funcName）。
 *    两套命名都要用，别「顺手统一」—— 统一了其中一边就取不到值，且不会报错。
 *
 * @param {Object} p
 * @param {String} p.date
 * @param {Number} [p.page]
 * @param {Number} [p.per_page]
 * @param {String} [p.confirm_status]
 * @returns {Promise<{code, msg, data}>}
 */
export function getIssueList({ date, page, per_page, confirm_status } = {}) {
  if (USE_MOCK) {
    return mockApi("getIssueList", { date, page, per_page, confirm_status });
  }
  const params = { date, page, per_page };
  // 状态是「可选过滤」：空串表示不过滤，此时**不传这个参数**
  // （传空串后端会按「状态 = ''」去匹配，一条都查不出来）
  if (
    confirm_status !== undefined &&
    confirm_status !== null &&
    confirm_status !== ""
  ) {
    params.confirm_status = confirm_status;
  }
  return request({
    url: `${ISSUE_API_BASE}/planExecIssues`,
    method: "get",
    params,
  });
}

/* ------------------------------ 异常问题标注 ------------------------------ */

/**
 * 异常状态函数 —— 标注
 *
 * PUT /api/executeIndex/issues/{issueId}/annotate
 * （前端路径见文件头说明，实际发的是 /python/api/executeIndex/issues/{issueId}/annotate）
 *
 * 入参：
 *   issueId         Number  问题 id —— **走路径**，取列表行的 `aait_issue_id`
 *   confirm_status  String  必传，问题状态（中文值：已确认 / 待确认 / 非问题 / 已解决）
 *   root_cause      String  必传，原因说明（对应「问题说明」字段 aait_issue_root_cause）
 *
 * 返回：{ code: 0, data: {}, msg: '标注成功' }
 *   `data` 是个空对象，没有回填值 —— 成功后**重新查一次列表**才能看到新状态，
 *   不要在本地改那一行假装已生效。
 *
 * ⚠️ issueId 只放路径里，**不要**再塞进请求体：接口文档里它是路径变量
 *    （参数说明写的是「在上下文里填写」）。
 *
 * @param {Object} p
 * @param {Number|String} p.issueId
 * @param {String} p.confirmStatus
 * @param {String} p.rootCause
 * @returns {Promise<{code, msg, data}>}
 */
export function annotateIssue({ issueId, confirmStatus, rootCause }) {
  if (USE_MOCK) {
    return mockApi("annotateIssue", { issueId, confirmStatus, rootCause });
  }
  return request({
    url: `${ISSUE_API_BASE}/issues/${issueId}/annotate`,
    method: "put",
    data: {
      confirm_status: confirmStatus,
      root_cause: rootCause,
    },
  });
}

/* --------------------- 以下三个接口抄自「执行页面简版」 --------------------- */

/**
 * 查询节点下的原子明细（异常问题「展开行」用）
 *
 * POST /release/executeIndex/queryAotmOfNode
 * 入参：{ aniInstanceNodeId }
 *   aniInstanceNodeId  节点的 aniInstanceNodeId
 *                      —— 页面传的是 **row.aai_instance_node_id**（下划线那个字段）
 *   （接口名里的 Aotm 是后端原本的拼写，别顺手改成 Atom）
 *
 * 返回：{ msg, code, data: [atom, ...] }
 *   data 是**数组** —— 一个节点下可能有多个原子（合批场景），所以页面要按
 *   `aaiInstanceAtomId` 去里面找目标原子，不能直接取 data[0]。
 *
 *   atom 上这几个字段是**字符串化 JSON**，用之前必须解析：
 *     aaiAtomConfig            原子部署配置（idc / beginTime / module ...）
 *     aaiAtomFuncStatus        每个函数的执行情况 { funcName: { desc, next } }
 *     aaiRetryTimes            每个函数的重试次数 { funcName: n }
 *   functions[] 是后端展开好的函数列表，带 funcName / funcChName / status /
 *   confirm / manual / funcType / maxRetryNum 等。
 *   ⚠️ 中文名字段是 **`funcChName`**（Ch = Chinese），**不是 `funcCnName`** ——
 *      展开行「函数」列取的就是它，写成 Cn 那一列会静默变空（没有任何报错）。
 *
 * @param {Object} p
 * @param {Number|String} p.aniInstanceNodeId
 * @returns {Promise<{code, msg, data}>}
 */
export function queryAotmOfNode({ aniInstanceNodeId }) {
  if (USE_MOCK) {
    return mockApi("queryAotmOfNode", { aniInstanceNodeId });
  }
  return request({
    url: "/release/executeIndex/queryAotmOfNode",
    method: "post",
    data: { aniInstanceNodeId },
  });
}

/**
 * 最新结果 / 历史结果 / 日志（三个弹窗共用这一个接口，靠前端 flag 区分怎么展示）
 *
 * POST /release/executeLog/getUniqueInfo
 * 入参：{ aelInstanceAtomId, aelFunctionName }
 *   aelInstanceAtomId  原子 id（**键名是 `ael*` 不是 `aai*`**，
 *                      值取自原子的 `aaiInstanceAtomId`）
 *   aelFunctionName    函数名（= 函数行的 `funcName`）
 *
 * 返回：{ code, msg, data: { aelMessage, aelAtomExecuteResult, aelAtomExecuteHisResult } }
 *   ⚠️ 三个字段都是**字符串化 JSON**，前端拿到后要 JSON.parse 再给模板用。
 *   data 为空 / 缺失时，前端按 flag 提示「暂无最新结果 / 暂无历史结果 / 暂无日志」。
 *
 *   aelAtomExecuteResult 解析后是对象：
 *     { timestamp, pre: { timestamp, content }, post: { timestamp, content } }
 *     ⚠️ 是 `pre` / `post` 两个**对象**，**不是** pre_content / post_content 那种平铺字段；
 *        页面靠 Object.keys(pre/post) 判断「这段有没有」，所以缺字段必须补 {}。
 *     post.content.execResultFlag === 'Y' 时 post.content.getresult 是执行结果原始数据
 *     （数组，每项 { cmd, getresult:{rowList,total}, idc, ... }），交给 aggregateByCmd 按 cmd 分组；
 *     否则整段 post.content 直接 JSON 预览。
 *   aelMessage 解析后是 { pre: [{timestamp, content}], post: [...] }，content 是 HTML 片段。
 */
export function getUniqueInfo(data) {
  if (USE_MOCK) {
    return mockApi("getUniqueInfo", data);
  }
  return request({
    url: "/release/executeLog/getUniqueInfo",
    method: "post",
    data: data,
  });
}

/**
 * 函数跳过 / 结果确认（展开行操作列用）
 *
 * POST /release/executeIndex/updateFunctionStatus
 * 入参：{ aaiInstanceAtomId, operation: 'SKIP' | 'CONFIRM', functionName, functionType }
 *
 * ⚠️ 这个接口**被两个操作共用**，靠 `operation` 区分：
 *       跳过       operation = 'SKIP'
 *       结果确认   operation = 'CONFIRM'
 * ⚠️ 与「原子跳过」是两个接口，别搞混：
 *     原子跳过  POST /release/executeIndex/updateAtomStatus + { aaiInstanceAtomId, operation }
 */
export function updateFunctionStatus(data) {
  if (USE_MOCK) {
    return mockApi("updateFunctionStatus", data);
  }
  return request({
    url: "/release/executeIndex/updateFunctionStatus",
    method: "post",
    data: data,
  });
}

export default {
  pickPayload,
  getIssueList,
  annotateIssue,
  queryAotmOfNode,
  getUniqueInfo,
  updateFunctionStatus,
};
