import request from "@/utils/request";

/**
 * 演示 / 真实接口开关 —— **就放在本文件，不另建 _mockFlag*.js**
 * ==========================================================================
 *   true  → 全部走 ./_mockVacationApproval.js 的假数据
 *   false → 全部走真实接口
 *
 * ⚠️ 当前后端**没有** /proxy/utils_base/valication/* 这两个路由
 *    （2026-12-03 实测 404 NoResourceFoundException），所以 false 会让整页报错。
 * ⚠️ 本文件已登记到 vue.config.js 的 ForceRebuildMockFlagPlugin 白名单，
 *    改完 1~2s 必定重编译（否则只差 1 字节的改动会被 webpack 读缓存吃掉）。
 * ==========================================================================
 */
let USE_MOCK = false;

/**
 * 休假审批（常用工具 > 休假审批）接口
 * ==========================================================================
 * 全部复用同一个地址 POST /proxy/utils_base/valication/execute，
 * 靠 body 里的 executeType 区分动作：
 *
 *   待审批列表  { executeType: "select", status: "0" }        只请求一次
 *   通过/驳回   { executeType: "update", where: {...}, status: "1" | "2" }
 *   历史记录    { executeType: "select", status: "1" } 和 { status: "2" }
 *               两次 Promise.all 并发，再按 status 聚合成两个 tab
 *
 * ⚠️ `where` 统一传**对象**（`{ applicant, date }`），**不要 `JSON.stringify`**。
 *    休假报备页（vacationReport.js）也已统一成对象，两页保持一致。
 * ==========================================================================
 */

/** 休假审批接口前缀，换网关/换环境只改这里 */
const VACATION_API_BASE = "/proxy/utils_base/valication";

/**
 * 本页所有请求的 baseURL —— 直接打**根路径**，不套 `/dev-api` 前缀。
 * 最终地址 = /proxy/utils_base/valication/execute
 * ⚠️ 本地 dev server 只代理 /dev-api，所以本地会打不到后端，需要网关/nginx 转发。
 */
const REQUEST_BASE_URL = "/";

/** 统一带上本页 baseURL 的请求（mock 分支不经过这里） */
function apiRequest(config) {
  return request(Object.assign({ baseURL: REQUEST_BASE_URL }, config));
}

/** 审批结果：后端约定的编码 */
export const APPROVE_STATUS = {
  PENDING: "0",
  PASSED: "1",
  REJECTED: "2",
};

/**
 * 按需加载 mock 实现并调用。
 * USE_MOCK 为 false 时这一支不会执行，_mockVacationApproval.js 也就不会被加载。
 */
function mockApi(name, ...args) {
  return import("./_mockVacationApproval").then((mod) => mod[name](...args));
}

/**
 * 从接口返回里取出「有效载荷」。
 * 规则：`data` 不是 undefined/null 就用 `data`（空数组也算有值），否则退 `rows`。
 * ⚠️ 判空必须写 `!== undefined && !== null`，不能用 `||`。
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

/** 载荷转数组（后端异常返回对象时兜底成空数组，别让页面白屏） */
export function toArray(payload) {
  return Array.isArray(payload) ? payload : [];
}

/** 按休假日期倒序，同一天按创建时间倒序 */
export function sortByDateDesc(list) {
  return list.slice().sort((a, b) => {
    const byDate = String(b.date || "").localeCompare(String(a.date || ""));
    if (byDate !== 0) {
      return byDate;
    }
    return String(b.create_time || "").localeCompare(
      String(a.create_time || "")
    );
  });
}

/**
 * 把两次查询的结果聚合成「通过 / 驳回」两组。
 *
 * 按每行的 `status` 分组，而不是「第一次的结果就当通过」—— 这样即使后端
 * 忽略 status 参数、两次返回同一批数据，页面也不会串位。
 * 去重键优先 `id`，没有 id 用 applicant + date。
 *
 * @param {Array} rows 两次查询合并后的原始行
 * @returns {{ passed: Array, rejected: Array }}
 */
export function splitByStatus(rows) {
  const passed = [];
  const rejected = [];
  const seen = Object.create(null);

  toArray(rows).forEach((row) => {
    if (!row || typeof row !== "object") {
      return;
    }
    const key =
      row.id !== undefined && row.id !== null && row.id !== ""
        ? `id:${row.id}`
        : `${row.applicant || ""}|${row.date || ""}`;
    if (seen[key]) {
      return;
    }
    seen[key] = true;

    const status = String(row.status);
    if (status === APPROVE_STATUS.PASSED) {
      passed.push(row);
    } else if (status === APPROVE_STATUS.REJECTED) {
      rejected.push(row);
    }
  });

  return {
    passed: sortByDateDesc(passed),
    rejected: sortByDateDesc(rejected),
  };
}

/* ------------------------------ 待审批列表 ------------------------------ */

/**
 * 查询待审批列表（**只请求一次**，不像休假报备那样查两次再合并）
 *
 * POST /proxy/utils_base/valication/execute
 * body: { executeType: "select", status: "0" }
 *
 * @returns {Promise<Array>} 数组（调用处不用再 pickPayload）
 */
export function getPendingList() {
  if (USE_MOCK) {
    return mockApi("getPendingList");
  }
  return apiRequest({
    url: `${VACATION_API_BASE}/execute`,
    method: "post",
    data: { executeType: "select", status: APPROVE_STATUS.PENDING },
  }).then((res) => toArray(pickPayload(res)));
}

/* ------------------------------ 通过 / 驳回 ------------------------------ */

/**
 * 审批一条报备（通过 / 驳回共用）
 *
 * POST /proxy/utils_base/valication/execute
 * body: {
 *   executeType: "update",
 *   where: { applicant: "张三", date: "2026-12-01" },   // ⚠️ 对象，不是字符串
 *   status: "1" | "2",                                  // 1=通过 2=驳回
 *   approver: "李正皓"                                  // 当前登录用户 nickName
 * }
 *
 * `where` 用**这一行的原始值**定位记录；`status` 是结果；`approver` 是审批人。
 *
 * @param {Object} p
 * @param {String} p.applicant 该行申请者
 * @param {String} p.date      该行休假日期
 * @param {String} p.status    APPROVE_STATUS.PASSED | REJECTED
 * @param {String} p.approver  当前登录用户 nickName（审批人）
 * @returns {Promise<Object>}
 */
export function approveRequest({ applicant, date, status, approver }) {
  if (
    String(status) !== APPROVE_STATUS.PASSED &&
    String(status) !== APPROVE_STATUS.REJECTED
  ) {
    return Promise.reject(new Error("审批结果只能是 1（通过）或 2（驳回）"));
  }
  const data = {
    executeType: "update",
    where: { applicant, date },
    status: String(status),
    approver: approver || "",
  };
  if (USE_MOCK) {
    return mockApi("approveRequest", data);
  }
  return apiRequest({
    url: `${VACATION_API_BASE}/execute`,
    method: "post",
    data,
  });
}

/* ------------------------------ 历史记录 ------------------------------ */

/**
 * 查询历史记录（通过 + 驳回）
 *
 * 两个请求用 Promise.all 并发，**不是串行**：
 *   ① { executeType: "select", status: "1" }  已通过
 *   ② { executeType: "select", status: "2" }  已驳回
 * 拿到后合并、按 status 分组、各自按日期倒序。
 *
 * @returns {Promise<{passed: Array, rejected: Array}>}
 */
export function getHistoryLists() {
  if (USE_MOCK) {
    return mockApi("getHistoryLists");
  }
  const url = `${VACATION_API_BASE}/execute`;
  const query = (status) =>
    apiRequest({
      url,
      method: "post",
      data: { executeType: "select", status },
    });

  return Promise.all([
    query(APPROVE_STATUS.PASSED),
    query(APPROVE_STATUS.REJECTED),
  ]).then(([passedRes, rejectedRes]) =>
    splitByStatus([
      ...toArray(pickPayload(passedRes)),
      ...toArray(pickPayload(rejectedRes)),
    ])
  );
}

export default {
  APPROVE_STATUS,
  pickPayload,
  toArray,
  sortByDateDesc,
  splitByStatus,
  getPendingList,
  approveRequest,
  getHistoryLists,
};
