/**
 * 「查看图表」弹窗的数据层（纯函数模块）。
 *
 * ⚠️ 不 import Vue / Element / echarts / api —— 可以在 node 里直接跑断言
 *    （见技能 ruoyi-ui-node-verify），日期归一化和双轴取值都靠这一层保证。
 *
 * 三件事：
 *   1. `normalizeDate()`  把后端的 `"Mon, 23 Nov 2026 00:00:00 GMT"` 归一成 `"2026-11-23"`；
 *   2. `buildChartModel()` 载荷 → { categories, series }（按日期升序，缺值给 null 而不是 0）；
 *   3. `buildOption()`    模型 → echarts option（左轴数量 / 右轴百分比）。
 *
 * ⚠️ **百分比是字符串**（`"56.53"`），必须转成数字才能画到右轴，否则 echarts 当类目处理。
 * ⚠️ 缺值给 `null`（不是 0）：0 会让曲线掉到地板上，看起来像「那天真的一条都没关」。
 */

const pad = (n) => String(n).padStart(2, '0')

/** 英文月份 → 数字（RFC 1123 用） */
const MONTH_MAP = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
}

/**
 * 统计日期归一化 → 'yyyy-MM-dd'
 *
 * 后端给的是 RFC 1123（`Mon, 23 Nov 2026 00:00:00 GMT`）。这里**直接抽 日/月/年**，
 * 不走 `new Date()` —— 否则 GMT 零点在中国时区会变成当天 08:00，虽然这天还是同一天，
 * 但只要后端哪天改成 `GMT-0500`，按本地时区取就会整体前移一天。
 *
 * 兼容三种输入：
 *   ① `2026-11-23` / `2026-11-23 00:00:00` / `2026-11-23T00:00:00.000Z` → 取前 10 位
 *   ② `Mon, 23 Nov 2026 00:00:00 GMT`（RFC 1123）→ 抽 日 月 年
 *   ③ 其它（`2026/11/23`、`Nov 23, 2026`、毫秒时间戳）→ 交给 Date 兜底
 *
 * @param {*} raw
 * @returns {String} 'yyyy-MM-dd'，无法识别时返回空串
 */
export function normalizeDate(raw) {
  if (raw === undefined || raw === null) return ''
  if (typeof raw === 'number') {
    const d = new Date(raw)
    return isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }

  const text = String(raw).trim()
  if (!text) return ''

  // ① 已经是 yyyy-MM-dd 开头
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (iso) return `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`

  // ② RFC 1123：Mon, 23 Nov 2026 00:00:00 GMT
  const rfc = text.match(/(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})/)
  if (rfc) {
    const month = MONTH_MAP[rfc[2].toLowerCase()]
    if (month) return `${rfc[3]}-${pad(month)}-${pad(rfc[1])}`
  }

  // ③ 兜底：纯数字时间戳 / 其它可被 Date 解析的格式
  if (/^\d{13}$/.test(text)) return normalizeDate(Number(text))
  const d = new Date(text)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * 数值取值：`"56.53"` / `"56.53%"` / `56.53` → 56.53；空值 → null（不是 0）
 */
export function toNumber(value) {
  if (value === undefined || value === null) return null
  if (typeof value === 'number') return isFinite(value) ? value : null
  const text = String(value).replace('%', '').trim()
  if (!text) return null
  const num = Number(text)
  return isFinite(num) ? num : null
}

/**
 * 曲线定义 —— **唯一来源**（名字、字段、挂哪根 y 轴、颜色、线型）。
 *
 * axis: 'count' → 左轴（数值，实线）；'rate' → 右轴（百分比，虚线）
 * 虚线是刻意加的：两条率曲线和三条量曲线混在一张图里，只靠颜色分不清谁读哪根轴。
 */
export const SERIES_DEFS = [
  { key: 'total_alerts', name: '告警总量', axis: 'count', color: '#909399' },
  { key: 'ai_dealt_count', name: 'AI处置量', axis: 'count', color: '#409EFF' },
  { key: 'ai_closed_count', name: 'AI关闭量', axis: 'count', color: '#13C2C2' },
  { key: 'ai_dealt_rate', name: 'AI处置率', axis: 'rate', color: '#E6A23C' },
  { key: 'ai_closed_rate', name: 'AI关单率', axis: 'rate', color: '#722ED1' }
]

/**
 * 接口载荷 → 图表模型
 *
 * @param {Array} payload `pickPayload(res)` 的结果（行数组）
 * @returns {{ categories: String[], series: Array }}
 *   categories 按日期**升序**（后端顺序不保证）；同一日期重复出现时只保留第一条
 */
export function buildChartModel(payload) {
  const rows = Array.isArray(payload) ? payload.filter((row) => row && typeof row === 'object') : []

  // 归一化 + 去掉没日期的行
  const entries = rows
    .map((row) => ({ row: row, date: normalizeDate(row.statistics_date) }))
    .filter((entry) => entry.date !== '')

  // 按日期升序（'yyyy-MM-dd' 字符串比较就是时间顺序）；同一天重复的只留第一条
  entries.sort((a, b) => a.date.localeCompare(b.date))
  const unique = []
  entries.forEach((entry) => {
    if (unique.length === 0 || unique[unique.length - 1].date !== entry.date) unique.push(entry)
  })

  return {
    categories: unique.map((entry) => entry.date),
    series: SERIES_DEFS.map((def) => ({
      key: def.key,
      name: def.name,
      axis: def.axis,
      color: def.color,
      dashed: def.axis === 'rate',
      data: unique.map((entry) => toNumber(entry.row[def.key]))
    }))
  }
}

/** tooltip 里带单位的数值（率加 %，量不加） */
function tipValue(series, value) {
  if (value === null || value === undefined) return '—'
  return series.axis === 'rate' ? `${value}%` : String(value)
}

/**
 * 图表模型 → echarts option
 *
 * 左轴：告警总量 / AI处置量 / AI关闭量（条数）
 * 右轴：AI处置率 / AI关单率（0~100%，固定刻度，避免每天波动把轴拉得忽大忽小）
 *
 * @param {{categories: String[], series: Array}} model
 * @returns {Object} echarts option
 */
export function buildOption(model) {
  const categories = (model && model.categories) || []
  const series = (model && model.series) || []
  // 点多了横轴标签会挤在一起，转个角度
  const rotate = categories.length > 10 ? 35 : 0
  const axisNameStyle = { color: '#909399', fontSize: 11, padding: [0, 0, 0, 6] }

  return {
    color: series.map((item) => item.color),
    grid: {
      left: 56,
      right: 62,
      top: 62,
      bottom: rotate ? 66 : 42
    },
    legend: {
      top: 6,
      itemWidth: 14,
      itemHeight: 8,
      itemGap: 16,
      icon: 'roundRect',
      textStyle: { color: '#606266', fontSize: 12 }
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(255,255,255,0.98)',
      borderColor: '#EBEEF5',
      borderWidth: 1,
      padding: [10, 12],
      textStyle: { color: '#303133', fontSize: 12 },
      extraCssText: 'box-shadow: 0 4px 16px rgba(0,0,0,0.08); border-radius: 6px;',
      axisPointer: { type: 'line', lineStyle: { color: '#DCDFE6', type: 'dashed' } },
      formatter(params) {
        const list = Array.isArray(params) ? params : [params]
        if (list.length === 0) return ''
        const head = `<div style="margin-bottom:6px;font-weight:600;">${list[0].axisValue}</div>`
        const lines = list.map((item) => {
          const def = series[item.seriesIndex] || {}
          const dot = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${item.color};margin-right:6px;"></span>`
          const label = `<span style="display:inline-block;min-width:72px;color:#606266;">${item.seriesName}</span>`
          return `${dot}${label}<b style="float:right;margin-left:12px;">${tipValue(def, item.value)}</b>`
        })
        return head + lines.join('<br/>')
      }
    },
    xAxis: {
      type: 'category',
      data: categories,
      boundaryGap: false,
      axisLine: { lineStyle: { color: '#DCDFE6' } },
      axisTick: { show: false },
      axisLabel: { color: '#909399', fontSize: 11, rotate, margin: 12 }
    },
    yAxis: [
      {
        type: 'value',
        name: '数量',
        nameTextStyle: axisNameStyle,
        minInterval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#909399', fontSize: 11 },
        splitLine: { lineStyle: { color: '#F2F3F5', type: 'dashed' } }
      },
      {
        type: 'value',
        name: '百分比',
        nameTextStyle: axisNameStyle,
        min: 0,
        max: 100,
        interval: 25,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#909399', fontSize: 11, formatter: '{value}%' },
        splitLine: { show: false }
      }
    ],
    series: series.map((item) => ({
      name: item.name,
      type: 'line',
      yAxisIndex: item.axis === 'rate' ? 1 : 0,
      smooth: true,
      symbol: 'circle',
      symbolSize: 6,
      showSymbol: categories.length <= 31,
      data: item.data,
      // 缺值不要连成一条直线穿过那天（看起来像真有数据）
      connectNulls: false,
      lineStyle: {
        width: 2,
        color: item.color,
        type: item.dashed ? 'dashed' : 'solid'
      },
      itemStyle: { color: item.color }
    }))
  }
}

/* ------------------------------ 查询条件 ------------------------------ */

/** 今天 + offset 天的 'yyyy-MM-dd' */
function shiftDay(offset) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 默认区间：**前七天**（含今天）= 今天-6 天 ~ 今天 */
export function defaultRange() {
  return [shiftDay(-6), shiftDay(0)]
}

/**
 * 组别下拉值 → 接口的 `team_name`
 *
 * 「全量」「不限定组别」本身不构成过滤条件，按接口示例传**空串**
 * （实测请求就是 `team_name: ''`）；其余组别直接传字典标签。
 *
 * ⚠️ 只有这一处做映射 —— 后端如果要求「全量」原样传中文，改这里就行。
 *
 * @param {String} label 字典 dict_system_group 的标签
 * @returns {String}
 */
export function toTeamName(label) {
  const text = String(label === undefined || label === null ? '' : label).trim()
  if (text === '' || text === '全量' || text === '不限定组别') return ''
  return text
}

/**
 * 弹窗表单 → 接口参数
 *
 * @param {{dateRange: String[], teamName: String}} form
 * @returns {{start_date: String, end_date: String, team_name: String}}
 */
export function buildReportParams(form) {
  const src = form || {}
  const range = Array.isArray(src.dateRange) ? src.dateRange : []
  return {
    start_date: range[0] || '',
    end_date: range[1] || '',
    team_name: toTeamName(src.teamName)
  }
}

export default {
  SERIES_DEFS,
  normalizeDate,
  toNumber,
  buildChartModel,
  buildOption,
  defaultRange,
  toTeamName,
  buildReportParams
}
