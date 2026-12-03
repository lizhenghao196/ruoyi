import request from "@/utils/request";

/**
 * 演示 / 真实接口开关 —— **就放在本文件，不另建 _mockFlag*.js**
 * ==========================================================================
 *   true  → 全部走 ./_mockVacationReport.js 的假数据
 *   false → 全部走真实接口（后台文档给的两个地址）
 *
 * ⚠️ 当前后端**没有** /proxy/utils_base/valication/* 这两个路由
 *    （实测 404 NoResourceFoundException），所以 false 会让整页报错，
 *    等后端部署后再改这里。
 * ⚠️ 本文件已登记到 vue.config.js 的 ForceRebuildMockFlagPlugin 白名单，
 *    改完 1~2s 必定重编译（否则只差 1 字节的改动会被 webpack 读缓存吃掉）。
 * ==========================================================================
 */
let USE_MOCK = false;

/**
 * 休假报备（常用工具 > 休假报备）接口
 * ==========================================================================
 *   USE_MOCK = true  → 全部走 ./_mockVacationReport.js 的假数据
 *   USE_MOCK = false → 全部走真实接口，路径就是后台文档给的两个：
 *                      POST /proxy/utils_base/valication/execute
 *                      POST /proxy/utils_base/valication/getData
 *   开关在本文件顶部，改一处整页生效。
 *
 * 两个接口都是 **POST + JSON body**，且都是「一个地址干多件事」，靠 body 里的
 * 字段区分动作，别按 REST 习惯给它们拆路径：
 *
 *   execute  : executeType = select → 查列表；insert → 新增报备
 *   getData  : dataType = applicant / timeList / typeList / substitute → 四个下拉
 *
 * 成功码是字符串 '0000'（不是若依的 200）。utils/request.js 的 SUCCESS_CODES
 * 已经包含 '0000'，所以拦截器不会误报错；调用处**别判 `code === 200`**。
 * ==========================================================================
 */

/** 休假报备接口前缀，换网关/换环境只改这里 */
const VACATION_API_BASE = "/proxy/utils_base/valication";

/**
 * 本页所有请求的 baseURL —— 直接打**根路径**，不套 `/dev-api` 前缀。
 * 最终地址 = /proxy/utils_base/valication/xxx
 * ⚠️ 本地 dev server 只代理 /dev-api，所以本地会打不到后端，需要网关/nginx 转发。
 */
const REQUEST_BASE_URL = "/";

/** 统一带上本页 baseURL 的请求（mock 分支不经过这里） */
function apiRequest(config) {
  return request(Object.assign({ baseURL: REQUEST_BASE_URL }, config));
}

/**
 * 按需加载 mock 实现并调用。
 * USE_MOCK 为 false 时这一支不会执行，_mockVacationReport.js 也就不会被加载。
 */
function mockApi(name, ...args) {
  return import("./_mockVacationReport").then((mod) => mod[name](...args));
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

/**
 * 把 getData 返回的载荷统一成「字符串数组」。
 *
 * 文档里返回的是 `data: ["唐文君", "付鑫"]`（纯字符串数组），但为了后端万一
 * 改成 `[{ label, value }]` 也不至于白屏，这里两种都吃：
 *   字符串            → 原样
 *   { label } / { name } / { value } → 取第一个有值的当文案
 */
export function toOptionList(payload) {
  if (!Array.isArray(payload)) {
    return [];
  }
  return payload
    .map((item) => {
      if (item === null || item === undefined) {
        return "";
      }
      if (typeof item !== "object") {
        return String(item);
      }
      const text = item.label || item.name || item.value || item.text;
      return text === undefined || text === null ? "" : String(text);
    })
    .filter((text) => text !== "");
}

/* ------------------------------ 表格：我的报备记录 ------------------------------ */

/**
 * 查询「我」的报备记录
 *
 * 同一个接口调两次，用 Promise.all 并发，再合并去重：
 *   ① { executeType: "select", applicant: nickName }  我作为申请者的记录
 *   ② { executeType: "select", filler: nickName }     我作为填写者的记录
 * 同一条记录可能两边都命中（自己给自己报备），所以必须按 id 去重。
 *
 * @param {String} nickName 当前登录用户的中文名（store 的 nickName，页面用 mapState 取）
 * @returns {Promise<Array>} 合并、去重、按休假日期倒序的**数组**（调用处不用再 pickPayload）
 */
export function getMyRequestList(nickName) {
  if (USE_MOCK) {
    return mockApi("getMyRequestList", nickName);
  }
  const url = `${VACATION_API_BASE}/execute`;
  return Promise.all([
    apiRequest({
      url,
      method: "post",
      data: { executeType: "select", applicant: nickName },
    }),
    apiRequest({
      url,
      method: "post",
      data: { executeType: "select", filler: nickName },
    }),
  ]).then(([asApplicant, asFiller]) => mergeRequestList(asApplicant, asFiller));
}

/**
 * 合并两次查询的结果并去重。
 *
 * 去重键优先用后端主键 `id`；没有 id 的兜底用「申请者 + 日期 + 时长 + 类型」，
 * 不用整行 JSON 比较 —— 两次查询的 create_time 格式可能不完全一致。
 *
 * @param {Object} asApplicant 第一次查询的原始返回
 * @param {Object} asFiller 第二次查询的原始返回
 * @returns {Array}
 */
export function mergeRequestList(asApplicant, asFiller) {
  const merged = [];
  const seen = Object.create(null);

  [asApplicant, asFiller].forEach((res) => {
    const list = pickPayload(res);
    if (!Array.isArray(list)) {
      return;
    }
    list.forEach((row) => {
      if (!row || typeof row !== "object") {
        return;
      }
      const key =
        row.id !== undefined && row.id !== null && row.id !== ""
          ? `id:${row.id}`
          : ["applicant", "date", "timeList", "typeList"]
              .map((k) => row[k] || "")
              .join("|");
      if (seen[key]) {
        return;
      }
      seen[key] = true;
      merged.push(row);
    });
  });

  return sortRequestList(merged);
}

/** 按休假日期倒序，同一天按创建时间倒序 */
export function sortRequestList(list) {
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

/* ------------------------------ 新增报备 ------------------------------ */

/**
 * 提交报备
 *
 * POST /proxy/utils_base/valication/execute
 * body: {
 *   executeType: "insert",
 *   applicant, date, timeList, typeList, substitute, phone,
 *   filler,    // 填写者 = 当前登录用户中文名（弹窗里不展示，提交时带上）
 *   status: "0",
 *   approver: ""   // 新建时审批者为空
 * }
 *
 * `status` 固定传字符串 "0"（待审批）、`approver` 固定传空串 —— 这两个值
 * 由后端约定，**不要**从表单里取，弹窗里也没有这两个字段。
 *
 * @param {Object} p
 * @param {String} p.applicant
 * @param {String} p.date        'YYYY-MM-DD'
 * @param {String} p.timeList    休假时长
 * @param {String} p.typeList    休假类型
 * @param {String} p.substitute  代班同事
 * @param {String} p.phone       申请者手机号
 * @param {String} p.filler      填写者（当前登录用户 nickName）
 * @returns {Promise<{code, data, msg}>}
 */
export function submitVacationRequest({
  applicant,
  date,
  timeList,
  typeList,
  substitute,
  phone,
  filler,
}) {
  const data = {
    executeType: "insert",
    applicant,
    date,
    timeList,
    typeList,
    substitute,
    phone,
    filler,
    status: "0",
    approver: "",
  };
  if (USE_MOCK) {
    return mockApi("submitVacationRequest", data);
  }
  return apiRequest({
    url: `${VACATION_API_BASE}/execute`,
    method: "post",
    data,
  });
}

/* ------------------------------ 修改 / 删除 ------------------------------ */

/**
 * 拼 where —— 修改/删除共用的筛选条件
 *
 * ⚠️ `where` 传**对象**（`{ applicant, date }`），**不要 `JSON.stringify`**。
 *    以前按文档示例写成序列化字符串，后端解析不到筛选条件，已纠正。
 *    单拎出来是为了「只此一处」，改格式只动这里。
 *
 * @param {Object} p { applicant, date }
 * @returns {Object}
 */
export function buildWhere({ applicant, date }) {
  return { applicant, date };
}

/**
 * 修改报备
 *
 * POST /proxy/utils_base/valication/execute
 * body: {
 *   executeType: "update",
 *   where: { applicant: "张三", date: "2026-12-01" },   // 筛选条件（对象）
 *   ...所有修改后的表单字段（applicant / date / timeList / typeList / substitute / phone）
 * }
 *
 * ⚠️ `where` 是**对象**，不是 JSON 字符串（与 vacationApproval.js 保持一致）。
 *
 * ⚠️ `where` 用**这一行的原始值**（origin），不是改完的新值：
 *    where 负责「找到哪一行」，其余字段才是「改成什么」。
 *    如果用户把日期改了，where 仍然指向旧日期那一行，这是对的。
 *
 * @param {Object} p
 * @param {Object} p.origin 该行原始的 { applicant, date }
 * @param {Object} p.form   弹窗里修改后的 6 个字段
 * @returns {Promise<{code, data, msg}>}
 */
export function updateVacationRequest({ origin, form }) {
  const data = {
    executeType: "update",
    where: buildWhere(origin),
    applicant: form.applicant,
    date: form.date,
    timeList: form.timeList,
    typeList: form.typeList,
    substitute: form.substitute,
    phone: form.phone,
  };
  if (USE_MOCK) {
    return mockApi("updateVacationRequest", data);
  }
  return apiRequest({
    url: `${VACATION_API_BASE}/execute`,
    method: "post",
    data,
  });
}

/**
 * 删除报备
 *
 * POST /proxy/utils_base/valication/execute
 * body: { executeType: "delete", where: { applicant: "张三", date: "2026-12-01" } }
 *
 * `where` 同样是**对象**，取这一行的 applicant + date。
 *
 * @param {Object} p
 * @param {String} p.applicant 该行申请者
 * @param {String} p.date      该行休假日期
 * @returns {Promise<{code, data, msg}>}
 */
export function deleteVacationRequest({ applicant, date }) {
  const data = {
    executeType: "delete",
    where: buildWhere({ applicant, date }),
  };
  if (USE_MOCK) {
    return mockApi("deleteVacationRequest", data);
  }
  return apiRequest({
    url: `${VACATION_API_BASE}/execute`,
    method: "post",
    data,
  });
}

/* ------------------------------ 下拉数据 ------------------------------ */

/**
 * 申请者 / 休假时长 / 休假类型（三个下拉共用这一个接口，靠 dataType 区分）
 *
 * POST /proxy/utils_base/valication/getData
 * body: { dataType: "applicant" | "timeList" | "typeList" }
 * 返回: { code: "0000", data: ["唐文君", ...], msg: "" }
 *
 * @param {String} dataType
 * @returns {Promise<{code, data, msg}>}
 */
export function getVacationOptions(dataType) {
  if (USE_MOCK) {
    return mockApi("getVacationOptions", dataType);
  }
  return apiRequest({
    url: `${VACATION_API_BASE}/getData`,
    method: "post",
    data: { dataType },
  });
}

/**
 * 代班同事（**必须**多传 executeDate，取休假日期组件的值）
 *
 * POST /proxy/utils_base/valication/getData
 * body: {
 *   dataType: "substitute",
 *   executeDate: "2026-12-01",   // 休假日期，必填
 *   applicant: "张三"             // 当前登录用户 nickName，必填
 * }
 * 返回: { code: "0000", data: ["苏琼沛", ...], msg: "" }
 *
 * ⚠️ executeDate 是必填 —— 候选人是「那一天谁有空」，所以**休假日期一改就要
 *    重新调用一次**，并且要把已选的代班同事清空（见弹窗 handleDateChange）。
 * ⚠️ applicant 也是必填 —— 传当前登录用户的 nickName（store 的 nickName，
 *    不是账号 name），后端据此排除申请人本人。
 *
 * @param {String} executeDate 'YYYY-MM-DD'
 * @param {String} applicant   当前登录用户 nickName
 * @returns {Promise<{code, data, msg}>}
 */
export function getSubstituteOptions(executeDate, applicant) {
  if (USE_MOCK) {
    return mockApi("getSubstituteOptions", executeDate, applicant);
  }
  return apiRequest({
    url: `${VACATION_API_BASE}/getData`,
    method: "post",
    data: { dataType: "substitute", executeDate, applicant },
  });
}

export default {
  pickPayload,
  toOptionList,
  buildWhere,
  getMyRequestList,
  mergeRequestList,
  sortRequestList,
  submitVacationRequest,
  updateVacationRequest,
  deleteVacationRequest,
  getVacationOptions,
  getSubstituteOptions,
};
