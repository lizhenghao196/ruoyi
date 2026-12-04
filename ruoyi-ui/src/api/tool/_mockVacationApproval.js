/**
 * 休假审批页面 —— 演示数据（vacationApproval.js 的 USE_MOCK = true 时生效）
 * ==========================================================================
 * 数据是**自洽**的：在待审批列表点「通过 / 驳回」后，那条记录会从待审批里消失，
 * 并出现在「查看历史记录」弹窗对应的 tab 里（因为写的是模块级 RECORDS）。
 *
 * 初始数据分三档：待审批 4 条、已通过 3 条、已驳回 2 条 —— 两个 tab 都有内容，
 * 方便直接看效果。
 * ==========================================================================
 */

const STATUS_PENDING = "0";
const STATUS_PASSED = "1";
const STATUS_REJECTED = "2";

/* ------------------------------ 工具函数 ------------------------------ */

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

/** 今天 + offset 天的 'YYYY-MM-DD' */
function dateStr(offset) {
  const d = new Date();
  d.setDate(d.getDate() + (offset || 0));
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 'YYYY-MM-DD HH:mm:ss' */
function dateTimeStr(offset, hour, minute) {
  return `${dateStr(offset)} ${pad2(hour)}:${pad2(minute)}:00`;
}

function nowStr() {
  const d = new Date();
  return `${dateStr(0)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(
    d.getSeconds()
  )}`;
}

function ok(data) {
  return Promise.resolve({ code: "0000", data, msg: "" });
}

/** where 可能是对象，也可能是 JSON 字符串（后端两种都给过），都吃 */
function parseWhere(where) {
  if (!where) {
    return {};
  }
  if (typeof where === "string") {
    try {
      return JSON.parse(where);
    } catch (e) {
      return {};
    }
  }
  return where;
}

/* ------------------------------ 数据源 ------------------------------ */

let nextId = 100;
let RECORDS = null;

function seed() {
  return [
    // ---- 待审批 ----
    {
      id: 101,
      applicant: "唐文君",
      date: dateStr(1),
      timeList: "调休一天",
      typeList: "因私",
      substitute: "苏琼沛",
      phone: "13800112233",
      filler: "唐文君",
      status: STATUS_PENDING,
      approver: "",
      create_time: dateTimeStr(0, 8, 42),
    },
    {
      id: 102,
      applicant: "付鑫",
      date: dateStr(2),
      timeList: "上午调休半天",
      typeList: "因陪护家人",
      substitute: "谢华娇",
      phone: "13911223344",
      filler: "付鑫",
      status: STATUS_PENDING,
      approver: "",
      create_time: dateTimeStr(0, 9, 5),
    },
    {
      id: 103,
      applicant: "曾雨祥",
      date: dateStr(3),
      timeList: "下午调休半天",
      typeList: "因值晚班",
      substitute: "龚庆雄",
      phone: "13722334455",
      filler: "曾雨祥",
      status: STATUS_PENDING,
      approver: "",
      create_time: dateTimeStr(-1, 17, 30),
    },
    {
      id: 104,
      applicant: "谢华娇",
      date: dateStr(4),
      timeList: "调休一天",
      typeList: "因变更支持",
      substitute: "邓承泽",
      phone: "13633445566",
      filler: "谢华娇",
      status: STATUS_PENDING,
      approver: "",
      create_time: dateTimeStr(-1, 18, 12),
    },

    // ---- 已通过 ----
    {
      id: 91,
      applicant: "苏琼沛",
      date: dateStr(-2),
      timeList: "上午调休半天",
      typeList: "因私",
      substitute: "唐文君",
      phone: "13544556677",
      filler: "苏琼沛",
      status: STATUS_PASSED,
      approver: "李正皓",
      create_time: dateTimeStr(-5, 10, 20),
    },
    {
      id: 92,
      applicant: "龚庆雄",
      date: dateStr(-4),
      timeList: "调休一天",
      typeList: "因陪护家人",
      substitute: "付鑫",
      phone: "13455667788",
      filler: "龚庆雄",
      status: STATUS_PASSED,
      approver: "李正皓",
      create_time: dateTimeStr(-7, 14, 3),
    },
    {
      id: 93,
      applicant: "邓承泽",
      date: dateStr(-6),
      timeList: "下午调休半天",
      typeList: "因值晚班",
      substitute: "曾雨祥",
      phone: "13366778899",
      filler: "邓承泽",
      status: STATUS_PASSED,
      approver: "王雪松",
      create_time: dateTimeStr(-9, 9, 48),
    },

    // ---- 已驳回 ----
    {
      id: 81,
      applicant: "唐文君",
      date: dateStr(-8),
      timeList: "调休一天",
      typeList: "因变更支持",
      substitute: "苏琼沛",
      phone: "13800112233",
      filler: "唐文君",
      status: STATUS_REJECTED,
      approver: "李正皓",
      create_time: dateTimeStr(-11, 11, 15),
    },
    {
      id: 82,
      applicant: "付鑫",
      date: dateStr(-10),
      timeList: "上午调休半天",
      typeList: "因私",
      substitute: "谢华娇",
      phone: "13911223344",
      filler: "付鑫",
      status: STATUS_REJECTED,
      approver: "王雪松",
      create_time: dateTimeStr(-13, 16, 27),
    },
  ];
}

function ensureStore() {
  if (!RECORDS) {
    RECORDS = seed();
  }
  return RECORDS;
}

/** 复制一份再返回，避免页面直接改到 store */
function clone(row) {
  return Object.assign({}, row);
}

/** 按 where（applicant + date）定位行 */
function findRow(store, where) {
  return store.find(
    (row) =>
      String(row.applicant) === String(where.applicant) &&
      String(row.date) === String(where.date)
  );
}

/* ------------------------------ 对外接口 ------------------------------ */

/**
 * 待审批列表（status = "0"）
 * ⚠️ 返回**数组**，和 vacationApproval.js 真实分支一致（页面直接 Array.isArray 判）。
 */
export function getPendingList() {
  const list = ensureStore()
    .filter((row) => String(row.status) === STATUS_PENDING)
    .map(clone)
    .sort((a, b) => {
      const byDate = String(b.date || "").localeCompare(String(a.date || ""));
      if (byDate !== 0) {
        return byDate;
      }
      return String(b.create_time || "").localeCompare(String(a.create_time || ""));
    });
  return Promise.resolve(list);
}

/**
 * 审批（通过 / 驳回）
 * @param {Object} data { executeType, where: { applicant, date }, status }
 */
export function approveRequest(data) {
  const store = ensureStore();
  const where = parseWhere(data.where);
  const row = findRow(store, where);
  if (!row) {
    return Promise.reject(new Error("记录不存在或已被处理"));
  }
  if (String(row.status) !== STATUS_PENDING) {
    return Promise.reject(new Error("该记录已审批过，请刷新列表"));
  }
  row.status = String(data.status);
  // 审批人 = 前端传的当前登录人 nickName（真实接口也是这个字段）
  row.approver = data.approver || "";
  row.update_time = nowStr();
  return ok({});
}

/**
 * 历史记录：已通过 + 已驳回
 * 真实接口是 Promise.all 查两次再聚合，mock 直接按 status 分组返回同样结构。
 * @returns {Promise<{passed: Array, rejected: Array}>}
 */
export function getHistoryLists() {
  const store = ensureStore();
  const pick = (status) =>
    store
      .filter((row) => String(row.status) === status)
      .map(clone)
      .sort((a, b) => {
        const byDate = String(b.date || "").localeCompare(String(a.date || ""));
        if (byDate !== 0) {
          return byDate;
        }
        return String(b.create_time || "").localeCompare(String(a.create_time || ""));
      });
  return Promise.resolve({
    passed: pick(STATUS_PASSED),
    rejected: pick(STATUS_REJECTED),
  });
}
