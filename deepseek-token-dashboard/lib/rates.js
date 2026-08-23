'use strict'

/**
 * 回退单价：deepseek-v4-flash 现行官方价（每百万 token，人民币）。
 * = 2026-08-16 平台账单校准价（amount CSV 反推）：
 *   input_cache_miss_tokens  0.000001/token → ¥1/M
 *   input_cache_hit_tokens   0.00000002/token → ¥0.02/M
 *   output_tokens            0.000002/token → ¥2/M
 */
const DEFAULT_RATES = Object.freeze({ inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 })

/**
 * 峰谷定价生效时间（北京 2026-08-17 00:00，官方公布）。
 * 生效前用 legacy 平铺价；生效后按北京时间高峰/空闲时段选价。
 */
const PEAK_PRICING_EFFECTIVE_FROM = Date.parse('2026-08-17T00:00:00+08:00')

/**
 * 周末谷时优惠生效时间（北京 2026-08-23 00:00，官方公布）。
 * 生效后周六/周日全天按空闲（谷时）价计费；生效前按原钟点峰谷规则。
 * 新规生效前产生的费用仍按原计费标准。
 */
const WEEKEND_OFFPEAK_FROM = Date.parse('2026-08-23T00:00:00+08:00')

/**
 * 按模型分组的单价表（每百万 token，人民币）。
 * v4 模型为峰谷结构 { effectiveFrom, weekendOffpeakFrom, peak, offPeak, legacy }，
 * 来源：官方定价页（api-docs.deepseek.com/quick_start/pricing）：
 * - 2026-08-17 起按北京时间高峰/空闲峰谷计价；
 * - 2026-08-23 起周六/周日全天按空闲价计费；
 * deepseek-chat / deepseek-reasoner 为旧版模型历史公开价。
 */
const MODEL_PRICES = Object.freeze({
  'deepseek-v4-flash': Object.freeze({
    effectiveFrom: PEAK_PRICING_EFFECTIVE_FROM,
    weekendOffpeakFrom: WEEKEND_OFFPEAK_FROM,
    legacy: Object.freeze({ inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 }),
    offPeak: Object.freeze({ inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 }),
    peak: Object.freeze({ inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 }),
  }),
  'deepseek-v4-pro': Object.freeze({
    effectiveFrom: PEAK_PRICING_EFFECTIVE_FROM,
    weekendOffpeakFrom: WEEKEND_OFFPEAK_FROM,
    legacy: Object.freeze({ inputMissCnyPerM: 3, inputHitCnyPerM: 0.025, outputCnyPerM: 6 }),
    offPeak: Object.freeze({ inputMissCnyPerM: 4.5, inputHitCnyPerM: 0.15, outputCnyPerM: 13.5 }),
    peak: Object.freeze({ inputMissCnyPerM: 9, inputHitCnyPerM: 0.3, outputCnyPerM: 27 }),
  }),
  // 视觉实验模型：官方定价页已上架，价格与 deepseek-v4-flash 完全一致（含峰谷/周末规则）。
  'deepseek-v4-flash-vision-exp': Object.freeze({
    effectiveFrom: PEAK_PRICING_EFFECTIVE_FROM,
    weekendOffpeakFrom: WEEKEND_OFFPEAK_FROM,
    legacy: Object.freeze({ inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 }),
    offPeak: Object.freeze({ inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 }),
    peak: Object.freeze({ inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 }),
  }),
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
 * 北京时间是否为高峰时段（官方：9:00-12:00、14:00-18:00，其余空闲）。
 * 注意：仅按钟点判断；周六/周日的周末谷时优惠在 {@link entryRates} 层叠加处理。
 * @param {number} now epoch ms
 * @returns {boolean}
 */
function isBeijingPeak(now) {
  const d = new Date(now + 8 * 3600 * 1000) // 移到 UTC+8 再读 UTC 时钟
  const h = d.getUTCHours()
  return (h >= 9 && h < 12) || (h >= 14 && h < 18)
}

/**
 * 北京时间是否为周末（周六/周日，官方周末谷时优惠适用日）。
 * @param {number} now epoch ms
 * @returns {boolean}
 */
function isBeijingWeekend(now) {
  const day = new Date(now + 8 * 3600 * 1000).getUTCDay()
  return day === 0 || day === 6 // 0=周日, 6=周六
}

/**
 * 取模型的当前单价：峰谷结构按生效时间、北京时段与周末谷时优惠选择，平铺结构直接用。
 * 选择顺序：生效前 legacy → 周末优惠生效后的周六/周日 offPeak → 钟点 peak/offPeak。
 * @param {string|undefined} model
 * @param {number} now
 * @returns {{inputMissCnyPerM:number,inputHitCnyPerM:number,outputCnyPerM:number}}
 */
function entryRates(model, now) {
  const key = normalizeModel(model)
  const entry = key && MODEL_PRICES[key] ? MODEL_PRICES[key] : null
  if (!entry) return { ...DEFAULT_RATES }
  if (typeof entry.peak === 'object' && entry.peak !== null) {
    if (now < entry.effectiveFrom) return { ...entry.legacy }
    if (entry.weekendOffpeakFrom != null && now >= entry.weekendOffpeakFrom && isBeijingWeekend(now)) {
      return { ...entry.offPeak }
    }
    return { ...(isBeijingPeak(now) ? entry.peak : entry.offPeak) }
  }
  return { ...entry }
}

/**
 * 按当前模型自动选价：显式环境变量覆盖 > 模型单价表（含峰谷）> 默认。
 * env 部分覆盖时以所选模型/时段的单价为基底合并（未覆盖字段保留自动价）。
 * @param {string|undefined} model 当前模型 id（如 deepseek-v4-flash）
 * @param {{DEEPSEEK_TOKEN_DASHBOARD_RATES?: string} | undefined} env
 * @param {number} [now] 当前时间（默认 Date.now()）
 * @returns {{inputMissCnyPerM:number,inputHitCnyPerM:number,outputCnyPerM:number}}
 */
function resolveRates(model, env, now = Date.now()) {
  const base = entryRates(model, now)
  const raw = env && env.DEEPSEEK_TOKEN_DASHBOARD_RATES
  if (!raw) return base
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return base
    const next = { ...base }
    for (const k of Object.keys(DEFAULT_RATES)) {
      const value = parsed[k]
      if (typeof value === 'number' && Number.isFinite(value)) next[k] = value
    }
    return next
  } catch {
    return base
  }
}

module.exports = { DEFAULT_RATES, MODEL_PRICES, readRates, resolveRates, isBeijingPeak, isBeijingWeekend }
