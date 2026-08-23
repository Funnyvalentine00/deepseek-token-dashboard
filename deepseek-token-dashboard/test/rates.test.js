'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { DEFAULT_RATES, MODEL_PRICES, readRates, resolveRates, isBeijingPeak, isBeijingWeekend } = require('../lib/rates')

// 时间锚点（均为北京时间 +08:00）
const BEFORE_EFFECTIVE = Date.parse('2026-08-16T20:00:00+08:00')   // 峰谷定价生效前（旧价）
const OFFPEAK_AFTER = Date.parse('2026-08-17T20:00:00+08:00')       // 生效后·空闲时段（周一晚）
const PEAK_AFTER = Date.parse('2026-08-17T10:00:00+08:00')          // 生效后·高峰时段（周一上午）
const SAT_OLD_RULE = Date.parse('2026-08-22T10:00:00+08:00')        // 周六·周末优惠生效前（<08-23 00:00）→ 仍按钟点高峰
const SUN_NEW_RULE = Date.parse('2026-08-23T10:00:00+08:00')        // 周日·周末优惠生效后 → 全天空闲
const SAT_NEW_RULE = Date.parse('2026-08-29T10:00:00+08:00')        // 周六·周末优惠生效后 → 全天空闲
const MON_AFTER = Date.parse('2026-08-24T10:00:00+08:00')           // 周一·周末优惠生效后 → 仍按钟点高峰
const MON_AFTER_EVENING = Date.parse('2026-08-24T20:00:00+08:00')   // 周一晚 → 空闲

test('默认值即 deepseek-v4-flash 现行官方价（=账单校准价）', () => {
  assert.deepEqual(DEFAULT_RATES, { inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 })
})

test('无环境变量时返回默认值', () => {
  assert.deepEqual(readRates({}), DEFAULT_RATES)
  assert.deepEqual(readRates(undefined), DEFAULT_RATES)
})

test('合法 JSON 覆盖对应字段', () => {
  const r = readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":16}' })
  assert.equal(r.outputCnyPerM, 16)
  assert.equal(r.inputMissCnyPerM, 1) // 未覆盖字段保留默认
})

test('非法 JSON 静默回退默认值', () => {
  assert.deepEqual(readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: 'not-json{' }), DEFAULT_RATES)
  assert.deepEqual(readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '[1,2]' }), DEFAULT_RATES)
})

test('非数字/非有限数字覆盖静默回退默认值', () => {
  assert.deepEqual(readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":"abc"}' }), DEFAULT_RATES)
  assert.deepEqual(readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":{}}' }), DEFAULT_RATES)
  assert.deepEqual(readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":NaN}' }), DEFAULT_RATES)
  assert.deepEqual(readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":Infinity}' }), DEFAULT_RATES)
  const r = readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":16,"inputMissCnyPerM":"bad"}' })
  assert.equal(r.outputCnyPerM, 16)
  assert.equal(r.inputMissCnyPerM, 1)
})

test('返回独立副本，修改不影响默认值', () => {
  const r = readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":16}' })
  r.outputCnyPerM = 999
  assert.equal(DEFAULT_RATES.outputCnyPerM, 2)
})

test('MODEL_PRICES：v4 模型为峰谷+周末谷时结构，legacy 模型为平铺价', () => {
  const flash = MODEL_PRICES['deepseek-v4-flash']
  assert.equal(typeof flash.effectiveFrom, 'number')
  assert.equal(typeof flash.weekendOffpeakFrom, 'number')
  assert.deepEqual(flash.legacy, { inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 })
  assert.deepEqual(flash.offPeak, { inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 })
  assert.deepEqual(flash.peak, { inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 })
  const pro = MODEL_PRICES['deepseek-v4-pro']
  assert.deepEqual(pro.legacy, { inputMissCnyPerM: 3, inputHitCnyPerM: 0.025, outputCnyPerM: 6 })
  assert.deepEqual(pro.offPeak, { inputMissCnyPerM: 4.5, inputHitCnyPerM: 0.15, outputCnyPerM: 13.5 })
  assert.deepEqual(pro.peak, { inputMissCnyPerM: 9, inputHitCnyPerM: 0.3, outputCnyPerM: 27 })
  // 视觉实验模型价格与 flash 一致
  const vision = MODEL_PRICES['deepseek-v4-flash-vision-exp']
  assert.deepEqual(vision.legacy, flash.legacy)
  assert.deepEqual(vision.offPeak, flash.offPeak)
  assert.deepEqual(vision.peak, flash.peak)
  assert.equal(vision.weekendOffpeakFrom, flash.weekendOffpeakFrom)
  assert.deepEqual(MODEL_PRICES['deepseek-chat'], { inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 })
  assert.deepEqual(MODEL_PRICES['deepseek-reasoner'], { inputMissCnyPerM: 4, inputHitCnyPerM: 1, outputCnyPerM: 16 })
})

test('isBeijingPeak 按北京时间判断高峰（9-12、14-18）', () => {
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T08:59:00+08:00')), false)
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T09:00:00+08:00')), true)
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T11:59:00+08:00')), true)
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T12:00:00+08:00')), false)
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T13:59:00+08:00')), false)
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T14:00:00+08:00')), true)
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T17:59:00+08:00')), true)
  assert.equal(isBeijingPeak(Date.parse('2026-08-17T18:00:00+08:00')), false)
})

test('isBeijingWeekend 按北京时间判断周六/周日', () => {
  assert.equal(isBeijingWeekend(Date.parse('2026-08-15T12:00:00+08:00')), true) // 周六
  assert.equal(isBeijingWeekend(Date.parse('2026-08-16T12:00:00+08:00')), true) // 周日
  assert.equal(isBeijingWeekend(Date.parse('2026-08-17T12:00:00+08:00')), false) // 周一
  assert.equal(isBeijingWeekend(Date.parse('2026-08-22T12:00:00+08:00')), true) // 周六
  assert.equal(isBeijingWeekend(Date.parse('2026-08-23T12:00:00+08:00')), true) // 周日
  assert.equal(isBeijingWeekend(Date.parse('2026-08-24T12:00:00+08:00')), false) // 周一
})

test('resolveRates：周末谷时优惠（2026-08-23 00:00 起周六/周天全天空闲价）', () => {
  // 优惠生效前的周六（08-22）仍按钟点规则：10:00 高峰
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, SAT_OLD_RULE), { inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 })
  assert.deepEqual(resolveRates('deepseek-v4-pro', {}, SAT_OLD_RULE), { inputMissCnyPerM: 9, inputHitCnyPerM: 0.3, outputCnyPerM: 27 })
  // 优惠生效后的周日（08-23）白天不再高峰 → 全天空闲价（回归：08-23 10:00 不再按高峰）
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, SUN_NEW_RULE), { inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 })
  assert.deepEqual(resolveRates('deepseek-v4-pro', {}, SUN_NEW_RULE), { inputMissCnyPerM: 4.5, inputHitCnyPerM: 0.15, outputCnyPerM: 13.5 })
  // 生效后的周六（08-29）白天同样全天空闲价
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, SAT_NEW_RULE), { inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 })
  // 生效后工作日不受影响：周一上午高峰、晚上空闲
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, MON_AFTER), { inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 })
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, MON_AFTER_EVENING), { inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 })
  // 生效边界：08-23 00:00 起即按周末谷价
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, Date.parse('2026-08-23T00:00:00+08:00')), { inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 })
})

test('resolveRates：deepseek-v4-flash-vision-exp 与 flash 同价（含峰谷/周末）', () => {
  assert.deepEqual(resolveRates('deepseek-v4-flash-vision-exp', {}, PEAK_AFTER), { inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 })
  assert.deepEqual(resolveRates('deepseek-v4-flash-vision-exp', {}, SUN_NEW_RULE), { inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 })
})

test('resolveRates：生效前用旧价（=账单校准价）', () => {
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, BEFORE_EFFECTIVE), { inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 })
  assert.deepEqual(resolveRates('deepseek-v4-pro', {}, BEFORE_EFFECTIVE), { inputMissCnyPerM: 3, inputHitCnyPerM: 0.025, outputCnyPerM: 6 })
})

test('resolveRates：生效后按峰谷自动选价（大小写不敏感）', () => {
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, OFFPEAK_AFTER), { inputMissCnyPerM: 1.5, inputHitCnyPerM: 0.05, outputCnyPerM: 4.5 })
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}, PEAK_AFTER), { inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 })
  assert.deepEqual(resolveRates('DeepSeek-V4-PRO', {}, OFFPEAK_AFTER), { inputMissCnyPerM: 4.5, inputHitCnyPerM: 0.15, outputCnyPerM: 13.5 })
  assert.deepEqual(resolveRates('deepseek-v4-pro', {}, PEAK_AFTER), { inputMissCnyPerM: 9, inputHitCnyPerM: 0.3, outputCnyPerM: 27 })
  // legacy 模型不受峰谷影响
  assert.deepEqual(resolveRates('deepseek-reasoner', {}, PEAK_AFTER), MODEL_PRICES['deepseek-reasoner'])
})

test('resolveRates 默认 now 取当前时间（向前兼容）', () => {
  const r = resolveRates('deepseek-v4-flash', {})
  assert.equal(typeof r.inputMissCnyPerM, 'number')
})

test('resolveRates 未知/缺失模型回退默认值', () => {
  assert.deepEqual(resolveRates('some-unknown-model', {}, PEAK_AFTER), DEFAULT_RATES)
  assert.deepEqual(resolveRates(undefined, {}, PEAK_AFTER), DEFAULT_RATES)
  assert.deepEqual(resolveRates('', {}, PEAK_AFTER), DEFAULT_RATES)
})

test('resolveRates 环境变量显式覆盖优先于峰谷自动价', () => {
  const r = resolveRates('deepseek-v4-pro', { DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":16}' }, PEAK_AFTER)
  assert.equal(r.outputCnyPerM, 16)
  assert.equal(r.inputMissCnyPerM, 9) // 未覆盖字段仍取高峰价
  const r2 = resolveRates('deepseek-v4-flash', { DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":16}' }, OFFPEAK_AFTER)
  assert.equal(r2.inputMissCnyPerM, 1.5) // 空闲价
})
