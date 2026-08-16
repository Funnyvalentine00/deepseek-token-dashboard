'use strict'

/**
 * DeepSeek deepseek-chat 现行官方单价（每百万 token，人民币）。
 * 注：官方 2026-08-17 调价；默认取现行价，可用环境变量覆盖。
 */
const DEFAULT_RATES = Object.freeze({ inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 })

/**
 * 从环境读取单价：`DEEPSEEK_TOKEN_DASHBOARD_RATES` 为 JSON 字符串，覆盖默认值对应字段。
 * 非法/缺失一律回退默认值，不抛异常。
 * @param {{DEEPSEEK_TOKEN_DASHBOARD_RATES?: string} | undefined} env
 * @returns {{inputMissCnyPerM:number,inputHitCnyPerM:number,outputCnyPerM:number}}
 */
function readRates(env) {
  const raw = env && env.DEEPSEEK_TOKEN_DASHBOARD_RATES
  if (!raw) return { ...DEFAULT_RATES }
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ...DEFAULT_RATES }
    const next = { ...DEFAULT_RATES }
    for (const key of Object.keys(DEFAULT_RATES)) {
      const value = parsed[key]
      if (typeof value === 'number' && Number.isFinite(value)) next[key] = value
    }
    return next
  } catch {
    return { ...DEFAULT_RATES }
  }
}

module.exports = { DEFAULT_RATES, readRates }
