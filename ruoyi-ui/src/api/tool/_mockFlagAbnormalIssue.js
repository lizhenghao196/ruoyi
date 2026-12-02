/**
 * 异常问题页面：演示 / 真实接口的开关
 *
 * true  = 走 api/tool/_mockAbnormalIssue.js 里的假数据（页面能直接看到效果，不需要内网）
 * false = 走真实接口（python 8121 / java release）
 *
 * ⚠️ 改这里**一处**即整页生效，不用去注释各个函数。
 *    本文件与 abnormalIssue.js 一一对应，不与其他页面的 _mockFlag 共享。
 */
export const USE_MOCK = false;
