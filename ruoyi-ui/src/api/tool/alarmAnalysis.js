import request from "@/utils/request";
import { analyzeRes } from "../../../mockData/res";

/**
 * 演示 / 真实接口开关 —— **就放在本文件，不另建 _mockFlag*.js**
 * ==========================================================================
 *   true  → 「查看图表」走 ./_mockAlarmChart.js 的假数据
 *   false → 走真实接口 GET /proxy/event_ai_repot/api/ai/report
 *
 * ⚠️ 当前后端**还没有**这个路由（用户 2026-12-07：接口先 mock），
 *    所以先置 true；后端上线后改这一行即可，页面不用动。
 * ⚠️ 本文件已登记到 vue.config.js 的 ForceRebuildMockFlagPlugin 白名单
 *    （INLINE_FLAG_FILES），否则 true/false 只差 1 个字节的改动会被 webpack 读缓存吃掉。
 *
 * 注意：本开关**只管「查看图表」**。上面的 getAlarmAnalysis（主列表）本来就是
 * 写死的 mock（真实地址还没定，注释里留着占位），不受这里影响。
 * ==========================================================================
 */
let USE_MOCK = true;

/**
 * 主列表（点击「查询」）的开关 —— **与上面的图表开关互不影响**
 * ==========================================================================
 *   false → 真实接口 GET /monthly-report-api/osenv/cap/event/analyze
 *   true  → 走 mockData/res.js 的 analyzeRes（本地离线演示用）
 *
 * ⚠️ 2026-12-08 按需求把主查询切到真实接口，所以这里是 false。
 *    本地 dev server 只代理 /dev-api，这个路径要在 vue.config.js 里单独代理
 *    （已加 `^/monthly-report-api` 规则），线上由 nginx / 网关转发。
 * ⚠️ 本文件同样在 vue.config.js 的 INLINE_FLAG_FILES 白名单里。
 * ==========================================================================
 */
let USE_MOCK_ANALYZE = true;

/**
 * 主列表接口地址 —— **原样用，不许拼 /dev-api 或 /prod-api**（用户 2026-12-08 明确要求）。
 * 网关按这个前缀路由，多套一层前缀就会 404。
 */
const ANALYZE_API_URL = "/monthly-report-api/osenv/cap/event/analyze";

/** 主列表 baseURL：直接打根路径，前缀由后端路径自己带 */
const ANALYZE_BASE_URL = "/";

/** 图表接口地址（后端拼写就是 repot，别「顺手修正」成 report） */
const REPORT_API_URL = "/proxy/event_ai_repot/api/ai/report";

/**
 * 图表接口的 baseURL —— 直接打**根路径**，不套 `/dev-api` 前缀。
 * 最终地址 = /proxy/event_ai_repot/api/ai/report
 * ⚠️ 本地 dev server 只代理 /dev-api，所以 USE_MOCK=false 时本地会打不到后端，
 *    需要网关 / nginx 转发（与休假报备两页同一个坑）。
 */
const REPORT_BASE_URL = "/";

/** 按需加载 mock 实现（USE_MOCK=false 时这一支不会执行，mock 文件也就不会被加载） */
function mockApi(name, ...args) {
  return import("./_mockAlarmChart").then((mod) => mod[name](...args));
}

/**
 * 告警分析接口
 *
 * ⚠️ 返回结构**不再是固定的 P1/P2/P3**：后端按顶层 key 分块返回，每块的形态可能不同，
 * 页面按形态动态渲染（形态判定与区块构建见 `views/tool/alarmAnalysis/shape.js`）。
 *
 * 当前 mockData/res.js 里的 analyzeRes 覆盖了这几种形态：
 *   P1: { 指标名: 值 }                              指标型 ┐ 后端仍按 P1/P2 拆 key 返回，
 *   P2: { 指标名: 值 }                              指标型 ┘ 但页面把它们**合并成一条**指标条展示
 *   P3 / 人工关单 / 自动化关单:
 *        { 分类名: [ 告警行 ] }                      表格型 → 单分类直接出表，多分类用 tab
 *   AI处置:
 *        { 处置结果: { 告警源: [ 告警行 ] } }          两级型 → 一级 tab + 二级（告警源）切换 + 表格
 *   重复性分析: [ { data: [ { alertKey, 内容, 原因 } ], 重复性说明 } ]
 *                                                  重复型 → 分组纵向合并单元格
 *
 * ⚠️ **数据层不动**：接口照旧返回 P1 / P2；「不区分 P1/P2」只发生在展示层 ——
 * 所有「指标型」key 会被合并成同一条，顺序由 `views/tool/alarmAnalysis/shape.js` 的
 * `METRIC_ORDER` 决定（AI处置量 → AI处置率 → … → 告警总量），
 * 因此后端把指标拆成几个 key、按什么顺序返回，都不影响页面展示。
 *
 * 「重复性分析」这类 key 后端**可能不返回** —— 页面按 key 存在与否决定是否渲染，
 * 因此不返回就是不渲染，不需要页面做特判。
 *
 * 告警行字段：表格直接展示 alertKey / summary / misinfoReason（⚠️ i 是小写）/ alertReasonDesc；
 * alertSource / closedBy **不展示**；AgentTrace 通过「使用到的智能体」弹窗查看，
 * output 通过「查看简报」弹窗查看（按 markdown 渲染）。
 * alertKey 的值可点击、新开 tab 跳到外部告警详情页；more 列「告警详情」按钮用 runId 跳外部页。
 *
 * ⚠️ 同一层级内一律**按条数降序**（表格分类 / 两级型的一级），见 shape.js。
 *
 * 查询条件（页面上的 systemId / teamName / startDate / endDate）只做透传，Mock 数据不做任何筛选，
 * 无论传什么条件都返回全量示例数据；真实接口由后端按这些条件过滤。
 * ⚠️ `systemId` 选填（不填时参数里压根没有这个 key）；`teamName` 有默认值「全量」（字典
 * `dict_system_group` 的选项之一，页面默认选中），始终带上。
 */

/**
 * 取接口载荷。
 *
 * 与 `api/tool/execPlan.js` 的 `pickPayload` 同一条规则：载荷**可能在 `data`、也可能在 `rows`**。
 * `data` 非 undefined/null 就用它（`[]` / `''` / `0` / `false` 都算有值，别用 `||` 判），
 * 否则用 `rows`，都没有才 null。
 *
 * @param {Object} res 接口原始响应
 * @returns {*} 载荷
 */
export function pickPayload(res) {
  if (!res || typeof res !== "object") return null;
  if (res.data !== undefined && res.data !== null) return res.data;
  if (res.rows !== undefined && res.rows !== null) return res.rows;
  return null;
}

/**
 * 获取告警分析数据
 *
 * @param {Object} params - { systemId?, startDate, endDate }
 *   ⚠️ `systemId` 是**选填**的：用户没填时调用方不会带这个 key（见 shape.js 的 buildQueryParams）
 */
export function getAlarmAnalysis(params) {
  // 离线演示：示例数据不过滤，直接全量返回
  if (USE_MOCK_ANALYZE) {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve({
          code: 200,
          msg: "success",
          data: JSON.parse(JSON.stringify(analyzeRes)),
        });
      }, 300);
    });
  }

  // 真实接口（⚠️ 地址里不许再加 /dev-api / /prod-api 前缀）
  return request({
    baseURL: ANALYZE_BASE_URL,
    url: ANALYZE_API_URL,
    method: "get",
    params,
  });
}

/**
 * 获取「查看图表」弹窗的按天统计数据
 *
 * GET /proxy/event_ai_repot/api/ai/report
 * 参数：start_date / end_date（'yyyy-MM-dd'）、team_name（**原样传字典标签**，
 *       「全量」「不限定组别」也照传中文，见 chart.js 的 toTeamName）
 *
 * 返回（实测响应）：
 *   {
 *     code: 0,                       // ⚠️ 数字 0，不是 200 / '0000'
 *     message: 'success',
 *     data: [ {
 *       statistics_date: 'Mon, 23 Nov 2026 00:00:00 GMT',   // RFC 1123，页面上要转成 2026-11-23
 *       team_name: '科室（汇总）',
 *       total_alerts: 336,
 *       ai_dealt_count: 329,  ai_dealt_rate: '97.92',       // ⚠️ 百分比是字符串
 *       ai_closed_count: 186, ai_closed_rate: '56.53',
 *       unmanned_dealt_count: 273, unmanned_dealt_rate: '82.87'  // 智能（无人化）处置量 / 率
 *     } ],
 *     start_date, end_date, team_name, total
 *   }
 *
 * @param {Object} params { start_date, end_date, team_name }
 * @returns {Promise<{code, data, msg, message}>}
 */
export function getAlarmReport(params) {
  if (USE_MOCK) {
    return mockApi("getAlarmReport", params);
  }
  return request({
    baseURL: REPORT_BASE_URL,
    url: REPORT_API_URL,
    method: "get",
    params,
  });
}

export default { getAlarmAnalysis, getAlarmReport, pickPayload };
