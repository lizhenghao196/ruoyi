/**
 * 「查看图表」弹窗的数据层（纯函数模块）。
 *
 * ⚠️ 不 import Vue / Element / echarts / api —— 可以在 node 里直接跑断言
 *    （见技能 ruoyi-ui-node-verify），日期归一化和取值都靠这一层保证。
 *
 * 四件事：
 *   1. `normalizeDate()`  把后端的 `"Mon, 23 Nov 2026 00:00:00 GMT"` 归一成 `"2026-11-23"`；
 *   2. `buildChartModel()` 载荷 → { categories, series }（按日期升序，缺值给 null 而不是 0）；
 *   3. `buildOption()`    模型 → echarts option（**上下两块 grid**：上=数量折线，下=百分比柱状）；
 *   4. `buildSummary()`   模型 → 弹窗顶部四个统计卡片用的数字。
 *
 * ⚠️ **百分比是字符串**（`"56.53"`），必须转成数字才能画到轴上，否则 echarts 当类目处理。
 * ⚠️ 缺值给 `null`（不是 0）：0 会让柱子贴地，看起来像「那天真的一条都没关」。
 *
 * 2026-12-08 改版：原来百分比是右轴虚线折线，和三条数量折线混在一张图里，
 * 双轴 + 五条线糊成一团（同事反馈「有点丑」）。现在拆成上下两块 grid：
 *   上块 = 数量（三条平滑折线 + 淡渐变面积），下块 = 占比（两组渐变柱状，0~100% 固定刻度）。
 * 两块共用一条横轴，tooltip 联动，一眼能对上「哪天量高、哪天率低」。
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
 * 曲线定义 —— **唯一来源**（名字、字段、挂哪块图、颜色）。
 *
 * axis: 'count' → 上块（数量，折线）；'rate' → 下块（占比，柱状）
 * 配色刻意拉开色相：数量走「灰蓝 → 蓝 → 青绿」，占比走「琥珀 → 紫」，
 * 一眼就能分清「哪些在讲条数、哪些在讲比例」。
 */
export const SERIES_DEFS = [
  { key: 'total_alerts', name: '告警总量', axis: 'count', color: '#8C97AB' },
  { key: 'ai_dealt_count', name: 'AI处置量', axis: 'count', color: '#3B82F6' },
  { key: 'ai_closed_count', name: 'AI关闭量', axis: 'count', color: '#10B981' },
  { key: 'unmanned_dealt_count', name: '智能（无人化）处置量', axis: 'count', color: '#EC4899' },
  { key: 'ai_dealt_rate', name: 'AI处置率', axis: 'rate', color: '#F59E0B' },
  { key: 'ai_closed_rate', name: 'AI关单率', axis: 'rate', color: '#7C3AED' },
  { key: 'unmanned_dealt_rate', name: '智能（无人化）处置率', axis: 'rate', color: '#06B6D4' }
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

/* --------------------------- 样式小工具 --------------------------- */

const AXIS_TEXT = '#98A2B3'
const SPLIT_LINE = '#F0F3F8'

/** '#3B82F6' + 0.2 → 'rgba(59,130,246,0.2)'（echarts 4 只认 rgba 字符串） */
function rgba(hex, alpha) {
  const text = String(hex || '').replace('#', '')
  const full = text.length === 3 ? text.split('').map((c) => c + c).join('') : text
  const num = parseInt(full, 16)
  if (full.length !== 6 || !isFinite(num)) return hex
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`
}

/** 竖向渐变（折线面积 / 柱体都用它，从深到浅，避免大色块发闷） */
function gradient(hex, from, to) {
  return {
    type: 'linear',
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: rgba(hex, from) },
      { offset: 1, color: rgba(hex, to) }
    ]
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
 * 布局（上下两块 grid，共用横轴 + tooltip 联动）：
 *   ┌ 上块 grid[0]：告警总量 / AI处置量 / AI关闭量 / 智能（无人化）处置量（条数，平滑折线 + 淡渐变面积）
 *   └ 下块 grid[1]：AI处置率 / AI关单率 / 智能（无人化）处置率（0~100%，固定 25 一档，渐变柱状 + 数值标签）
 *
 * 为什么不用双 y 轴叠在一张图：五条线挤在同一个绘图区，两条虚线的百分比和三条实线的
 * 条数互相压着，既看不清也难看。拆成上下两块后，两块各自有独立的刻度基准。
 *
 * @param {{categories: String[], series: Array}} model
 * @returns {Object} echarts option
 */
export function buildOption(model) {
  const categories = (model && model.categories) || []
  const series = (model && model.series) || []
  // 点多了横轴标签会挤在一起，转个角度
  const rotate = categories.length > 10 ? 35 : 0
  const showBarLabel = categories.length <= 12
  const hasRate = series.some((item) => item.axis === 'rate')
  const nameStyle = { color: AXIS_TEXT, fontSize: 11, align: 'left' }

  const grids = hasRate
    ? [
        // 上块：数量。top 给 legend 让位
        { left: 58, right: 30, top: 58, height: '39%' },
        // 下块：占比。留 19% 高度，底部 17% 给横轴标签
        { left: 58, right: 30, top: '64%', height: '19%' }
      ]
    : [{ left: 58, right: 30, top: 58, bottom: rotate ? 64 : 42 }]

  const xAxis = [
    {
      type: 'category',
      gridIndex: 0,
      data: categories,
      // ⚠️ 必须和下面柱状那块一样是 true：两块 grid 若一个留边一个不留边，
      // 同一个日期在两块里的横坐标会差半个类目宽（实测首尾差 ~40px），
      // 折线的点对不上柱子的中心，指示线联动看着就是错位的。
      boundaryGap: true,
      axisLine: { lineStyle: { color: '#E8ECF2' } },
      axisTick: { show: false },
      axisLabel: hasRate
        ? { show: false }
        : { color: AXIS_TEXT, fontSize: 11, rotate, margin: 12 },
      axisPointer: { label: { show: !hasRate } }
    }
  ]
  if (hasRate) {
    xAxis.push({
      type: 'category',
      gridIndex: 1,
      data: categories,
      // 柱状图要留边，否则首尾柱会被切一半
      boundaryGap: true,
      axisLine: { lineStyle: { color: '#E8ECF2' } },
      axisTick: { show: false },
      axisLabel: { color: AXIS_TEXT, fontSize: 11, rotate, margin: 10 }
    })
  }

  const yAxis = [
    {
      type: 'value',
      gridIndex: 0,
      name: '数量',
      nameGap: 14,
      nameTextStyle: nameStyle,
      minInterval: 1,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: AXIS_TEXT, fontSize: 11 },
      splitLine: { lineStyle: { color: SPLIT_LINE, type: 'dashed' } }
    }
  ]
  if (hasRate) {
    yAxis.push({
      type: 'value',
      gridIndex: 1,
      name: '占比',
      nameGap: 14,
      nameTextStyle: nameStyle,
      // 固定 0~100，避免某天都在 60% 左右时柱子把轴拉满、看着像「都接近 100%」
      min: 0,
      max: 100,
      interval: 25,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: AXIS_TEXT, fontSize: 11, formatter: '{value}%' },
      splitLine: { lineStyle: { color: SPLIT_LINE, type: 'dashed' } }
    })
  }

  const optSeries = series.map((item) => {
    if (item.axis === 'rate') {
      return {
        name: item.name,
        type: 'bar',
        xAxisIndex: hasRate ? 1 : 0,
        yAxisIndex: hasRate ? 1 : 0,
        barWidth: '22%',
        barGap: '16%',
        data: item.data,
        itemStyle: {
          color: gradient(item.color, 0.95, 0.42),
          borderRadius: [5, 5, 0, 0]
        },
        // 天数不多时直接把百分比写在柱顶，不用非得悬停
        label: showBarLabel
          ? {
              show: true,
              position: 'top',
              distance: 4,
              color: '#7A8496',
              fontSize: 10,
              formatter: '{c}%'
            }
          : { show: false },
        emphasis: {
          itemStyle: { color: rgba(item.color, 1) }
        },
        z: 2
      }
    }
    return {
      name: item.name,
      type: 'line',
      xAxisIndex: 0,
      yAxisIndex: 0,
      smooth: 0.35,
      symbol: 'circle',
      symbolSize: 6,
      showSymbol: categories.length <= 31,
      data: item.data,
      // 缺值不要连成一条直线穿过那天（看起来像真有数据）
      connectNulls: false,
      lineStyle: {
        width: 2.2,
        color: item.color,
        type: 'solid',
        shadowColor: rgba(item.color, 0.28),
        shadowBlur: 10,
        shadowOffsetY: 5
      },
      itemStyle: { color: item.color, borderColor: '#fff', borderWidth: 2 },
      areaStyle: { color: gradient(item.color, 0.2, 0.01) },
      z: 3
    }
  })

  return {
    animationDuration: 520,
    animationEasing: 'cubicOut',
    color: series.map((item) => item.color),
    grid: grids,
    legend: {
      top: 8,
      itemWidth: 12,
      itemHeight: 8,
      itemGap: 18,
      icon: 'roundRect',
      textStyle: { color: '#5A6473', fontSize: 12 }
    },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: 'rgba(255,255,255,0.98)',
      borderColor: '#EBEEF5',
      borderWidth: 1,
      padding: [10, 12],
      textStyle: { color: '#303133', fontSize: 12 },
      extraCssText: 'box-shadow: 0 6px 20px rgba(15,23,42,0.10); border-radius: 8px;',
      axisPointer: { type: 'line', lineStyle: { color: '#D5DCE8', type: 'dashed' } },
      formatter(params) {
        const list = Array.isArray(params) ? params : [params]
        if (list.length === 0) return ''
        const head = `<div style="margin-bottom:6px;font-weight:600;color:#1d2129;">${list[0].axisValue}</div>`
        const row = (item) => {
          const def = series[item.seriesIndex] || {}
          const dot = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${item.color};margin-right:6px;"></span>`
          const label = `<span style="display:inline-block;min-width:72px;color:#606266;">${item.seriesName}</span>`
          return `${dot}${label}<b style="float:right;margin-left:14px;color:#1d2129;">${tipValue(def, item.value)}</b>`
        }
        const sorted = list.slice().sort((a, b) => a.seriesIndex - b.seriesIndex)
        const counts = sorted.filter((item) => (series[item.seriesIndex] || {}).axis !== 'rate')
        const rates = sorted.filter((item) => (series[item.seriesIndex] || {}).axis === 'rate')
        const parts = counts.map(row)
        // 数量和占比之间加一条细分割线，视觉上跟上下两块 grid 呼应
        if (counts.length && rates.length) {
          parts.push('<div style="height:1px;background:#EEF2F7;margin:6px 0;"></div>')
        }
        rates.forEach((item) => parts.push(row(item)))
        return head + parts.join('<br/>')
      }
    },
    // 两块 grid 的指示线联动：鼠标在上块，下块的同一日期也会亮
    axisPointer: {
      link: [{ xAxisIndex: 'all' }],
      lineStyle: { color: '#D5DCE8', type: 'dashed' }
    },
    xAxis,
    yAxis,
    series: optSeries
  }
}

/**
 * 模型 → 弹窗顶部四个统计卡片的数据（纯数字，格式化交给组件）
 *
 * @param {{categories: String[], series: Array}} model
 * @returns {{days: Number, totalAlerts: Number, dailyAvg: Number,
 *            dealtRate: Number|null, closedRate: Number|null}}
 */
export function buildSummary(model) {
  const categories = (model && model.categories) || []
  const series = (model && model.series) || []
  const find = (key) => series.find((item) => item.key === key)

  const sumOf = (item) => {
    if (!item) return 0
    return item.data.reduce((acc, value) => acc + (value === null || value === undefined ? 0 : value), 0)
  }
  // 均值只算有值的那些天：缺值（null）不能当 0 拉低平均值
  const avgOf = (item) => {
    if (!item) return null
    const nums = item.data.filter((value) => value !== null && value !== undefined)
    if (!nums.length) return null
    return nums.reduce((acc, value) => acc + value, 0) / nums.length
  }

  const days = categories.length
  const totalAlerts = sumOf(find('total_alerts'))
  return {
    days,
    totalAlerts,
    dailyAvg: days > 0 ? totalAlerts / days : 0,
    dealtRate: avgOf(find('ai_dealt_rate')),
    closedRate: avgOf(find('ai_closed_rate')),
    unmannedRate: avgOf(find('unmanned_dealt_rate'))
  }
}

/**
 * 图表接口载荷 → 「指标二」里的智能（无人化）两项：
 *   count = Σ unmanned_dealt_count（累加）
 *   rate  = avg(unmanned_dealt_rate)（只算有值的天，保留两位小数 + %）
 *
 * 没有可用行时两项都返回 null（页面显示 '-'），不要当成 0。
 *
 * @param {Array} payload `pickPayload(res)` 的结果（行数组）
 * @returns {{count: Number|null, rate: String|null}}
 */
export function buildUnmannedSummary(payload) {
  const rows = Array.isArray(payload) ? payload.filter((row) => row && typeof row === 'object') : []
  let countSum = 0
  let countHas = false
  let rateSum = 0
  let rateDays = 0
  rows.forEach((row) => {
    const count = toNumber(row.unmanned_dealt_count)
    if (count !== null) {
      countSum += count
      countHas = true
    }
    const rate = toNumber(row.unmanned_dealt_rate)
    if (rate !== null) {
      rateSum += rate
      rateDays += 1
    }
  })
  return {
    count: countHas ? countSum : null,
    rate: rateDays > 0 ? `${(rateSum / rateDays).toFixed(2)}%` : null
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
 * **原样传字典标签**（`全量` / `不限定组别` 也照传中文，不要转成空串）——
 * 后端靠这几个字面量区分「全量」「不限定组别」，传空串它就分不清了。
 * 只做 `trim`，不做任何映射。
 *
 * ⚠️ 用户 2026-12-07 明确纠正过一次：早先按接口示例把「全量」传成 `''`，是错的。
 *
 * @param {String} label 字典 dict_system_group 的标签
 * @returns {String}
 */
export function toTeamName(label) {
  if (label === undefined || label === null) return ''
  return String(label).trim()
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
  buildSummary,
  buildUnmannedSummary,
  defaultRange,
  toTeamName,
  buildReportParams
}
