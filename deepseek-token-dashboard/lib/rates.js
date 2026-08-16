'use strict'

/**
 * 回退单价：deepseek-v4-flash 实际账单单价（每百万 token，人民币）。
 * 依据 2026-08-16 平台消费明细（amount CSV）逐项反推：
 *   input_cache_miss_tokens  0.000001/token → ¥1/M
 *   input_cache_hit_tokens   0.00000002/token → ¥0.02/M
 *   output_tokens            0.000002/token → ¥2/M
 */
const DEFAULT_RATES = Object.freeze({ inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 })

/**
 * 按模型分组的单价表（每百万 token，人民币）。
 * deepseek-v4-flash / deepseek-v4-pro 依据 2026-08-16 平台消费明细（amount CSV）逐项反推；
 * deepseek-chat / deepseek-reasoner 为官方公开价（2026 年中）。官方调价时更新本表即可。
 */
const MODEL_PRICES = Object.freeze({
  'deepseek-v4-flash': Object.freeze({ inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 }),
  'deepseek-v4-pro': Object.freeze({ inputMissCnyPerM: 3, inputHitCnyPerM: 0.025, outputCnyPerM: 6 }),
  'deepseek-chat': Object.freeze({ inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 }),
  'deepseek-reasoner': Object.freeze({ inputMissCnyPerM: 4, inputHitCnyPerM: 1, outputCnyPerM: 16 }),
})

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

function normalizeModel(model) {
  return typeof model === 'string' ? model.trim().toLowerCase() : ''
}

/**
 * 按当前模型自动选价：显式环境变量覆盖 > 模型单价表 > 默认（v4-flash 账单价）。
 * env 部分覆盖时以所选模型的单价为基底合并（未覆盖字段保留模型价）。
 * @param {string|undefined} model 当前模型 id（如 deepseek-v4-flash）
 * @param {{DEEPSEEK_TOKEN_DASHBOARD_RATES?: string} | undefined} env
 * @returns {{inputMissCnyPerM:number,inputHitCnyPerM:number,outputCnyPerM:number}}
 */
function resolveRates(model, env) {
  const key = normalizeModel(model)
  const base = key && MODEL_PRICES[key] ? MODEL_PRICES[key] : DEFAULT_RATES
  const raw = env && env.DEEPSEEK_TOKEN_DASHBOARD_RATES
  if (!raw) return { ...base }
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ...base }
    const next = { ...base }
    for (const k of Object.keys(DEFAULT_RATES)) {
      const value = parsed[k]
      if (typeof value === 'number' && Number.isFinite(value)) next[k] = value
    }
    return next
  } catch {
    return { ...base }
  }
}

module.exports = { DEFAULT_RATES, MODEL_PRICES, readRates, resolveRates }
