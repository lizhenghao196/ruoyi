import request from '@/utils/request'

/**
 * 表格提交（系统工具 > 表格提交）接口
 * ==========================================================================
 * 本文件只有两个接口：
 *
 *   getSubmitList(params)     查询表格列表
 *   updateRowRemark(data)     提交单行备注（整行数据 + 编辑后的备注）
 *
 * ⚠️ 后端接口**尚未实现**，当前 USE_MOCK = true 走本地假数据。
 *    接真实接口时：
 *      1. 把 USE_MOCK 改成 false
 *      2. 按后端实际路径调整下面 request 里的 url
 *      3. 确认返回结构能过 pickPayload（载荷在 data 或 rows）
 *
 * mock 数据放在模块级数组里（不是函数里现造），提交备注时**真的改那份数据**——
 * 否则「提交完重新拉列表」看到的还是旧备注，功能看着像没生效。
 * ==========================================================================
 */

/**
 * 演示数据开关
 *   true  → 走本地 mock，不发请求
 *   false → 走真实后端
 */
const USE_MOCK = true

/* ------------------------------ mock 数据 ------------------------------ */

/**
 * 列表假数据
 *
 * 字段说明（接后端时按实际字段名替换，页面只认 id / remark 两个字段做交互）：
 *   id          唯一标识，备注编辑靠它定位当前行
 *   orderNo     工单号
 *   systemName  系统名称
 *   applicant   提交人
 *   submitTime  提交时间
 *   status      状态
 *   remark      备注（页面可编辑的那一列）
 */
let MOCK_ROWS = [
  {
    id: 1,
    orderNo: 'CHG20261130001',
    systemName: 'S新核心_账户处理',
    applicant: '张伟',
    submitTime: '2026-11-30 08:12:33',
    status: '待审核',
    remark: '已完成预检，等待业务方确认窗口'
  },
  {
    id: 2,
    orderNo: 'CHG20261130002',
    systemName: 'S数据服务网关',
    applicant: '李娜',
    submitTime: '2026-11-30 08:40:07',
    status: '执行中',
    remark: '第一批节点已上线，观察 30 分钟'
  },
  {
    id: 3,
    orderNo: 'CHG20261130003',
    systemName: 'PAY-NGINX-A',
    applicant: '王强',
    submitTime: '2026-11-30 09:02:51',
    status: '待审核',
    remark: ''
  },
  {
    id: 4,
    orderNo: 'CHG20261130004',
    systemName: 'hfa-pay-elasticsearch-1',
    applicant: '陈晨',
    submitTime: '2026-11-30 09:15:20',
    status: '已通过',
    remark: '变更单已归档，无需回滚'
  },
  {
    id: 5,
    orderNo: 'CHG20261130005',
    systemName: 'S渠道接入服务',
    applicant: '刘洋',
    submitTime: '2026-11-30 09:21:44',
    status: '执行中',
    remark: ''
  },
  {
    id: 6,
    orderNo: 'CHG20261130006',
    systemName: 'REDIS-CACHE-02',
    applicant: '赵敏',
    submitTime: '2026-11-30 09:28:16',
    status: '待审核',
    remark: '扩容后需回归压测，联系人 138****6621'
  },
  {
    id: 7,
    orderNo: 'CHG20261130007',
    systemName: 'S对账批处理',
    applicant: '孙鹏',
    submitTime: '2026-11-30 09:31:05',
    status: '已通过',
    remark: '批处理时间已顺延至 02:00'
  },
  {
    id: 8,
    orderNo: 'CHG20261130008',
    systemName: 'MYSQL-ORDER-01',
    applicant: '周琳',
    submitTime: '2026-11-30 09:33:47',
    status: '待审核',
    remark: ''
  }
]

/**
 * mock：查询列表
 *
 * 返回结构与若依列表接口一致（rows + total），
 * 走 pickPayload 时 data 为 undefined 会取 rows。
 */
function mockQuery(params) {
  return new Promise((resolve) => {
    setTimeout(() => {
      // 深拷贝：不让页面直接持有 mock 的原始对象，避免误改
      const rows = MOCK_ROWS.map((row) => ({ ...row }))
      resolve({
        code: 200,
        msg: '查询成功',
        rows,
        total: rows.length
      })
    }, 260)
  })
}

/**
 * mock：提交单行备注
 *
 * 只回形状正确的响应 + 把备注写回 MOCK_ROWS（写回是必须的，见文件头说明）。
 * 入参就是整行数据，页面在调用前会打印一份到控制台，方便对后端字段。
 */
function mockUpdate(data) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (!data || data.id === undefined || data.id === null || data.id === '') {
        reject(new Error('id 不能为空'))
        return
      }
      const hit = MOCK_ROWS.find((row) => String(row.id) === String(data.id))
      if (!hit) {
        reject(new Error(`未找到记录：${data.id}`))
        return
      }
      hit.remark = data.remark
      resolve({ code: 200, msg: '提交成功' })
    }, 380)
  })
}

/* ------------------------------ 对外接口 ------------------------------ */

/**
 * 查询表格列表
 * @param {Object} [params] 预留查询参数（当前页面未使用）
 * @returns {Promise<Object>} 原始返回，用 pickPayload 取载荷
 */
export function getSubmitList(params) {
  if (USE_MOCK) {
    return mockQuery(params)
  }
  return request({
    url: '/tool/tableSubmit/list',
    method: 'post',
    data: params
  })
}

/**
 * 提交单行备注
 *
 * 入参是**整行数据**（后端要求哪几个字段，按后端实际契约传；
 * 当前按「整行 + 覆盖后的 remark」传，字段最全，后端可自行取用）。
 *
 * @param {Object} data 整行数据，remark 为编辑后的新值
 * @returns {Promise<Object>} 原始返回
 */
export function updateRowRemark(data) {
  if (USE_MOCK) {
    return mockUpdate(data)
  }
  return request({
    url: '/tool/tableSubmit/updateRemark',
    method: 'post',
    data
  })
}

/**
 * 取接口载荷
 *
 * 载荷可能在 `data` 或 `rows`，`data` 只要不是 undefined / null 就用它
 * （空数组 `[]`、`0`、`''` 都算有值，不能用 `||` 判）。
 *
 * @param {Object} res 接口原始返回
 * @returns {*} 载荷，取不到时 null
 */
export function pickPayload(res) {
  if (!res || typeof res !== 'object') {
    return null
  }
  if (res.data !== undefined && res.data !== null) {
    return res.data
  }
  if (res.rows !== undefined && res.rows !== null) {
    return res.rows
  }
  return null
}
