/**
 * 休假报备页面 —— 演示数据（USE_MOCK = true 时生效）
 * ==========================================================================
 * 只在 vacationReport.js 顶部的 USE_MOCK 为 true 时被动态加载。
 *
 * 数据是**自洽**的：提交一条新报备后，重新查列表就能看到它（因为写的是
 * 模块级 RECORDS，不是每次现造的副本）。所以「新增 → 关弹窗 → 列表里出现」
 * 这条链路在 mock 下也是完整的。
 *
 * ⚠️ 登录人姓名用占位符 `__ME__`，第一次查询时替换成传进来的 nickName，
 *    这样页面上的「申请者 / 填写者」就是真实登录人，不是写死的张三。
 *
 * ⚠️ 代班同事**故意随日期变化**（周末值班人少），用来验证
 *    「改休假日期 → 重新调接口 → 已选同事被清空」这条逻辑。
 * ==========================================================================
 */

/* ------------------------------ 字典数据 ------------------------------ */

/** 休假时长（对应 getData dataType=timeList） */
const TIME_LIST = ["上午调休半天", "下午调休半天", "调休一天"];

/** 休假类型（对应 getData dataType=typeList） */
const TYPE_LIST = ["因私", "因陪护家人", "因值晚班", "因变更支持"];

/** 申请者（对应 getData dataType=applicant） */
const APPLICANT_LIST = ["唐文君", "付鑫", "曾雨祥", "苏琼沛", "谢华娇"];

/** 代班同事池（对应 getData dataType=substitute） */
const SUBSTITUTE_POOL = ["苏琼沛", "谢华娇", "龚庆雄", "邓承泽"];

/** 当前登录人占位符 */
const ME = "__ME__";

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

/* ------------------------------ 数据源 ------------------------------ */

/** AUTO_INCREMENT 起始值是 14（见建表语句），新记录从 15 开始 */
let nextId = 14;

/** 模块级 store，null 表示还没播种 */
let RECORDS = null;

/**
 * 初始演示数据。
 * 三条覆盖三种场景：
 *   ① 我申请、我填写（status 0，待审批）
 *   ② 别人申请、我代填（status 1，已通过）
 *   ③ 我申请、我填写（status 2，已驳回，带审批人）
 */
function seed() {
  return [
    {
      id: 14,
      applicant: ME,
      date: dateStr(1),
      timeList: "调休一天",
      typeList: "因私",
      substitute: "苏琼沛",
      phone: "15017590000",
      filler: ME,
      status: "0",
      approver: "",
      create_time: dateTimeStr(0, 9, 12),
    },
    {
      id: 13,
      applicant: "唐文君",
      date: dateStr(2),
      timeList: "上午调休半天",
      typeList: "因陪护家人",
      substitute: "谢华娇",
      phone: "13800112233",
      filler: ME,
      status: "1",
      approver: "李正皓",
      create_time: dateTimeStr(-1, 16, 40),
    },
    {
      id: 12,
      applicant: ME,
      date: dateStr(-3),
      timeList: "下午调休半天",
      typeList: "因值晚班",
      substitute: "龚庆雄",
      phone: "15017590000",
      filler: ME,
      status: "2",
      approver: "李正皓",
      create_time: dateTimeStr(-4, 10, 5),
    },
  ];
}

function ensureStore() {
  if (!RECORDS) {
    RECORDS = seed();
  }
  return RECORDS;
}

/** 把占位符换成真实登录人 */
function materialize(row, me) {
  const out = Object.assign({}, row);
  if (out.applicant === ME) {
    out.applicant = me;
  }
  if (out.filler === ME) {
    out.filler = me;
  }
  return out;
}

/* ------------------------------ 对外接口 ------------------------------ */

/**
 * 我的报备记录
 *
 * 真实接口是「同一地址查两次（applicant / filler）再合并」，mock 直接返回
 * 过滤后的结果 —— 页面拿到的东西和真实环境一致（**一个数组**，不是接口信封）。
 * ⚠️ 这里刻意不包 `{ code, data }`：vacationReport.js 里真实分支的
 *    `getMyRequestList` 已经把两次结果合并成数组了，两边返回类型必须一致，
 *    否则页面在 mock 下会拿到空表（`Array.isArray` 判不过）。
 *
 * @param {String} nickName
 * @returns {Promise<Array>}
 */
export function getMyRequestList(nickName) {
  const me = nickName || "当前用户";
  const list = ensureStore()
    .map((row) => materialize(row, me))
    .filter((row) => row.applicant === me || row.filler === me)
    .sort((a, b) => {
      const byDate = String(b.date || "").localeCompare(String(a.date || ""));
      if (byDate !== 0) {
        return byDate;
      }
      return String(b.create_time || "").localeCompare(
        String(a.create_time || "")
      );
    });
  return Promise.resolve(list);
}

/**
 * 新增报备
 * @param {Object} data 已经拼好的请求体（含 executeType / status / approver）
 */
export function submitVacationRequest(data) {
  const store = ensureStore();
  nextId += 1;
  store.push({
    id: nextId,
    applicant: data.applicant || "",
    date: data.date || "",
    timeList: data.timeList || "",
    typeList: data.typeList || "",
    substitute: data.substitute || "",
    phone: data.phone || "",
    filler: data.filler || "",
    status: data.status || "0",
    approver: data.approver || "",
    create_time: nowStr(),
  });
  return ok({});
}

/**
 * 申请者 / 休假时长 / 休假类型
 * @param {String} dataType applicant | timeList | typeList
 */
export function getVacationOptions(dataType) {
  switch (dataType) {
    case "applicant":
      return ok(APPLICANT_LIST.slice());
    case "timeList":
      return ok(TIME_LIST.slice());
    case "typeList":
      return ok(TYPE_LIST.slice());
    default:
      return ok([]);
  }
}

/**
 * 代班同事（executeDate 必填，applicant = 当前登录人 nickName）
 *
 * 周末值班人少 —— 故意让候选随日期变化，方便肉眼验证
 * 「改休假日期 → 接口重调 → 已选同事被清空」。
 *
 * ⚠️ mock 不按 applicant 过滤（保持原候选集），真实接口由后端排除申请人本人。
 *
 * @param {String} executeDate 'YYYY-MM-DD'
 * @param {String} applicant   当前登录用户 nickName（mock 不使用）
 */
export function getSubstituteOptions(executeDate, applicant) {
  const parts = String(executeDate || "").split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) {
    return ok([]);
  }
  const weekday = new Date(year, month - 1, day).getDay();
  const isWeekend = weekday === 0 || weekday === 6;
  return ok((isWeekend ? SUBSTITUTE_POOL.slice(0, 2) : SUBSTITUTE_POOL).slice());
}

/* ------------------------------ 修改 / 删除 ------------------------------ */

/**
 * 解析接口里的 `where`。
 * 文档里它是**序列化后的 JSON 字符串**，这里两种形态都吃（万一后端改成对象）。
 */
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

/**
 * 按 where（applicant + date）找行。
 *
 * ⚠️ 演示数据里「我」的 applicant 存的是占位符 ME，而页面传进来的是真实
 *    nickName，所以 `row.applicant === ME` 也要算命中，否则页面上点修改/删除
 *    会提示「记录不存在」。
 */
function findRow(store, where) {
  return store.find(
    (row) =>
      (row.applicant === where.applicant || row.applicant === ME) &&
      String(row.date) === String(where.date)
  );
}

/**
 * 修改报备（where 定位，其余字段覆盖）
 * @param {Object} data 已拼好的请求体
 */
export function updateVacationRequest(data) {
  const store = ensureStore();
  const where = parseWhere(data.where);
  const row = findRow(store, where);
  if (!row) {
    return Promise.reject(new Error("记录不存在或已被删除"));
  }
  ["applicant", "date", "timeList", "typeList", "substitute", "phone"].forEach(
    (key) => {
      if (data[key] !== undefined && data[key] !== null && data[key] !== "") {
        row[key] = data[key];
      }
    }
  );
  row.update_time = nowStr();
  return ok({});
}

/**
 * 删除报备（where 定位）
 * @param {Object} data { executeType, where }
 */
export function deleteVacationRequest(data) {
  const store = ensureStore();
  const where = parseWhere(data.where);
  const row = findRow(store, where);
  if (!row) {
    return Promise.reject(new Error("记录不存在或已被删除"));
  }
  store.splice(store.indexOf(row), 1);
  return ok({});
}
