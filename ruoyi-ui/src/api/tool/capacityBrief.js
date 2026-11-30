import request from '@/utils/request'
import { summaryRes } from '../../../mockData/res'

/**
 * 性能容量简报接口
 *
 * 接口：POST /proxy/capacity_manager/cap/summary
 * 入参：{ systemId }
 *
 * 返回数据与 mockData/res.js 中的 summaryRes 结构保持一致：
 * {
 *   code: '0000',
 *   data: {
 *     组件类型（ES / HADOOP / JAVA微服务 / MYSQL / NGINX / REDIS / 应用）: [
 *       {
 *         参照集群: 'hfa-pay-elasticsearch-1@Redhat@pdata',
 *         集群组名?: 'PAY-NGINX-A',            // 只有 NGINX / REDIS 有
 *         同城集群: { 集群名: 台数 },
 *         当前集群资源: { Total, cpu, disk, memory, 物理机, 虚拟机 },
 *         推荐规格: { CPU, 内存, 磁盘 },
 *         数据: { 指标名: [ [日期...], [值...] ] },
 *         本地集群信息: [ { component, cpu, disk, hostname, idc, ip, memory, mtype, net_zone_code, os, sn, vip } ],
 *         算法: { 指标名: { 增速, 建议值, 浮动比, 阈值 } }
 *       }
 *     ]
 *   },
 *   pm, total, vm
 * }
 *
 * ⚠️ 成功码是字符串 '0000'，utils/request.js 的响应拦截器已把它加进成功码白名单。
 */

/**
 * 演示数据开关
 * ==========================================================================
 *   true   → 走本地 mock（mockData/res.js 的 summaryRes），不区分 systemId
 *   false  → 走真实后端 /proxy/capacity_manager/cap/summary
 *
 * 想彻底清掉 mock：删掉本常量 + 下面函数开头那段 `if (USE_MOCK)` 即可。
 * ==========================================================================
 */
const USE_MOCK = true

/**
 * 查询指定系统的性能容量汇总
 * @param {String} systemId 系统 ID
 * @returns {Promise<Object>} 原始返回（用 pickPayload 取载荷）
 */
export function getCapacitySummary(systemId) {
  if (USE_MOCK) {
    return new Promise((resolve) => {
      setTimeout(() => resolve(JSON.parse(JSON.stringify(summaryRes))), 420)
    })
  }
  return request({
    url: '/proxy/capacity_manager/cap/summary',
    method: 'post',
    data: { systemId }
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

/**
 * 把载荷整理成页面要用的分组结构
 *
 * - 只认「值是数组」的键（组件类型），顺序沿用后端返回顺序
 * - 每个分组补上 open（默认只有第一组展开）、activeItem（当前 tab 的集群对象）、clusterCount、hostTotal
 * - 顺带汇总物理机 / 虚拟机 / 总台数：后端给了 pm/total/vm 就用后端的，否则按主机明细累加
 *
 * @param {Object} payload 载荷
 * @returns {{ groups: Array, totals: Object }}
 */
export function normalizeSummary(payload) {
  const groups = []
  if (payload && typeof payload === 'object') {
    Object.keys(payload).forEach((key) => {
      const list = payload[key]
      if (!Array.isArray(list)) {
        return
      }
      const items = list.filter((item) => item && typeof item === 'object')
      if (!items.length) {
        return
      }
      let hostTotal = 0
      items.forEach((item) => {
        hostTotal += hostCountOf(item)
      })
      groups.push({
        key,
        items,
        clusterCount: items.length,
        hostTotal,
        open: groups.length === 0,
        activeItem: items[0]
      })
    })
  }

  let pm = 0
  let vm = 0
  let total = 0
  groups.forEach((group) => {
    group.items.forEach((item) => {
      const hosts = Array.isArray(item.本地集群信息) ? item.本地集群信息 : []
      hosts.forEach((host) => {
        if (host && host.mtype === 'v') {
          vm += 1
        } else {
          pm += 1
        }
      })
      total += hosts.length
    })
  })

  const pick = (v, fallback) => (typeof v === 'number' && isFinite(v) ? v : fallback)
  return {
    groups,
    totals: {
      pm: pick(payload && payload.pm, pm),
      vm: pick(payload && payload.vm, vm),
      total: pick(payload && payload.total, total)
    }
  }
}

/**
 * 单个集群的主机台数：优先「当前集群资源.Total」，没有就数主机明细
 * @param {Object} item 集群对象
 * @returns {Number}
 */
export function hostCountOf(item) {
  const res = item && item.当前集群资源
  if (res && typeof res.Total === 'number' && isFinite(res.Total)) {
    return res.Total
  }
  return Array.isArray(item && item.本地集群信息) ? item.本地集群信息.length : 0
}

/**
 * 集群的指标列表（按 数据 对象的键顺序，且必须是 [日期, 值] 两段式）
 * @param {Object} item 集群对象
 * @returns {String[]}
 */
export function metricsOf(item) {
  const data = item && item.数据
  if (!data || typeof data !== 'object') {
    return []
  }
  return Object.keys(data).filter((key) => {
    const series = data[key]
    return Array.isArray(series) && series.length === 2 && Array.isArray(series[1])
  })
}
