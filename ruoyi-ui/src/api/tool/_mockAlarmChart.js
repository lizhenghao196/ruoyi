/**
 * 告警分析「查看图表」—— 演示数据（alarmAnalysis.js 顶部 USE_MOCK = true 时生效）
 * ==========================================================================
 * 只在 alarmAnalysis.js 的 USE_MOCK 为 true 时被动态加载。
 *
 * 返回结构与真实接口**完全一致**（GET /proxy/event_ai_repot/api/ai/report）：
 *   { code: 0, data: [ 行 ], start_date, end_date, team_name, total, message }
 * ⚠️ 成功码是数字 **0**（不是若依的 200）。utils/request.js 里 `res.data.code || 200`
 *    会把 0 变成 200 放过去，所以拦截器不会误报；调用处别写 `code === 200`。
 *
 * ⚠️ `statistics_date` **故意用后端那种 RFC 1123 字符串**
 *    （`"Mon, 23 Nov 2026 00:00:00 GMT"`），而不是 `2026-11-23` ——
 *    这样图表里那段日期归一化逻辑（chart.js 的 normalizeDate）每次跑 mock 都在被验证，
 *    等真实接口接上时不至于才发现格式没处理。
 *
 * 数据是**按日期 + 组别做确定性散列**造出来的：同样的条件每次查结果都一样，
 * 换组别 / 换日期区间会变，方便肉眼确认「查询条件真的生效了」。
 * ==========================================================================
 */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const pad2 = (n) => (n < 10 ? `0${n}` : String(n))

/** 毫秒 -> 'yyyy-MM-dd'（按本地时区，和页面上的日期组件同口径） */
function fmtDate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 'yyyy-MM-dd' -> 当天 00:00 的 Date（解析失败返回 null） */
function parseDate(text) {
  const matched = String(text || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!matched) return null
  const d = new Date(Number(matched[1]), Number(matched[2]) - 1, Number(matched[3]))
  return isNaN(d.getTime()) ? null : d
}

/** 当天 -> 'Mon, 23 Nov 2026 00:00:00 GMT'（后端给的就是这种） */
function rfc1123(d) {
  const day = pad2(d.getDate())
  return `${WEEKDAYS[d.getDay()]}, ${day} ${MONTHS[d.getMonth()]} ${d.getFullYear()} 00:00:00 GMT`
}

/** 字符串 -> 稳定正整数（FNV-1a 变体，纯为了让同一天的数据每次一致） */
function hashSeed(text) {
  let hash = 2166136261
  const source = String(text)
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return Math.abs(hash)
}

/** [min, max] 内的整数 */
function pick(seed, min, max) {
  const span = max - min + 1
  return min + (seed % span)
}

/** 百分比：两位小数的**字符串**（后端 ai_closed_rate 就是 "56.53" 这种） */
function rate(part, whole) {
  if (!whole) return '0.00'
  return ((part / whole) * 100).toFixed(2)
}

/** 单天的一行数据 */
function makeRow(d, teamName) {
  const dateKey = fmtDate(d)
  const seed = hashSeed(`${dateKey}|${teamName}`)
  const total = pick(seed, 280, 760)
  // 处置率 62%~91%、关单率占已处置的 42%~66%，保证 rate 与 count 自洽
  const dealt = Math.min(total, Math.round(total * (62 + (seed % 30)) / 100))
  const closed = Math.round(dealt * (42 + ((seed >> 3) % 25)) / 100)
  // 智能（无人化）处置量：不超过 AI 处置量；处置率同样按「占告警总量」算
  const unmanned = Math.round(dealt * (50 + ((seed >> 5) % 45)) / 100)
  return {
    statistics_date: rfc1123(d),
    team_name: teamName,
    total_alerts: total,
    ai_dealt_count: dealt,
    ai_dealt_rate: rate(dealt, total),
    ai_closed_count: closed,
    ai_closed_rate: rate(closed, total),
    unmanned_dealt_count: unmanned,
    unmanned_dealt_rate: rate(unmanned, total)
  }
}

/**
 * 取图表数据
 *
 * @param {Object} params { start_date, end_date, team_name }
 * @returns {Promise<Object>} 与真实接口同结构的信封
 */
export function getAlarmReport(params) {
  const src = params || {}
  const end = parseDate(src.end_date) || new Date()
  const start = parseDate(src.start_date) || new Date(end.getTime() - 6 * 86400000)
  const teamName = src.team_name || '全量'

  const rows = []
  const cursor = new Date(start.getTime())
  // 最多造 92 天，避免手输一个超长区间把页面拖死
  while (cursor.getTime() <= end.getTime() && rows.length < 92) {
    rows.push(makeRow(cursor, teamName))
    cursor.setDate(cursor.getDate() + 1)
  }

  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        code: 0,
        message: 'success',
        data: rows,
        start_date: fmtDate(start),
        end_date: fmtDate(end),
        team_name: teamName,
        total: rows.length
      })
    }, 300)
  })
}

export default { getAlarmReport }
