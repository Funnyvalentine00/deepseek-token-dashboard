'use strict'

/**
 * 解析 DeepSeek 官方 GET /user/balance 响应。
 * 优先选取 CNY 条目；字段缺失容错为 null；任何畸形输入不抛异常。
 * @param {unknown} json 接口响应 JSON
 * @returns {{isAvailable:boolean,currency:string,total:string|null,granted:string|null,toppedUp:string|null}}
 */
function parseBalance(json) {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return { isAvailable: false, currency: 'CNY', total: null, granted: null, toppedUp: null }
  }
  const infos = Array.isArray(json.balance_infos) ? json.balance_infos : []
  const entry = infos.find((it) => it && it.currency === 'CNY') || infos[0] || {}
  return {
    isAvailable: json.is_available === true,
    currency: typeof entry.currency === 'string' ? entry.currency : 'CNY',
    total: typeof entry.total_balance === 'string' ? entry.total_balance : null,
    granted: typeof entry.granted_balance === 'string' ? entry.granted_balance : null,
    toppedUp: typeof entry.topped_up_balance === 'string' ? entry.topped_up_balance : null,
  }
}

/**
 * 组合余额展示文本。
 * @param {{total:string|null,granted:string|null,currency:string}|null|undefined} b
 * @returns {string}
 */
function formatBalance(b) {
  if (!b || b.total === null) return '不可用'
  const granted = b.granted !== null ? `（赠送 ${b.granted}）` : ''
  return `${b.currency} ${b.total}${granted}`
}

module.exports = { parseBalance, formatBalance }
