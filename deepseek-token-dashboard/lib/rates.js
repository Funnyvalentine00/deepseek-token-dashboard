'use strict'

/**
 * deepseek-v4-flash 实际账单单价（每百万 token，人民币）。
 * 依据 2026-08-16 平台消费明细（amount CSV）逐项反推：
 *   input_cache_miss_tokens  0.000001/token → ¥1/M
 *   input_cache_hit_tokens   0.00000002/token → ¥0.02/M
 *   output_tokens            0.000002/token → ¥2/M
 * 官方后续调价时用 DEEPSEEK_TOKEN_DASHBOARD_RATES 覆盖。
 */
const DEFAULT_RATES = Object.freeze({ inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 })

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
