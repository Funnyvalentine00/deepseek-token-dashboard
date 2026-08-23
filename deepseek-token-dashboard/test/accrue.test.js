'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { emptyCost, accrueCost } = require('../lib/cost')
const { resolveRates } = require('../lib/rates')

// 北京时间锚点（峰谷定价 2026-08-17 00:00 起生效）
const BEFORE_T = Date.parse('2026-08-16T20:00:00+08:00')   // 生效前（legacy 价）
const PEAK_T = Date.parse('2026-08-17T10:00:00+08:00')     // 生效后·高峰（9-12）
const OFFPEAK_T = Date.parse('2026-08-17T20:00:00+08:00')  // 生效后·空闲

function ev(time, usage) {
  return { type: 'assistant/message', time, data: { turn: 1, step: 1, message: {}, usage } }
}

// 1M 未命中输入 + 1M 输出：峰值 3+9=12，空闲 1.5+4.5=6，legacy 1+2=3
const USAGE = { inputTokens: 1_000_000, outputTokens: 1_000_000 }

function ratesAt(model, time) {
  return resolveRates(model, {}, time)
}

test('accrueCost 按事件发生时段的峰谷单价记账', () => {
  const peak = accrueCost(emptyCost(), ev(PEAK_T, USAGE), ratesAt('deepseek-v4-flash', PEAK_T))
  assert.equal(peak.total, 12)
  const off = accrueCost(emptyCost(), ev(OFFPEAK_T, USAGE), ratesAt('deepseek-v4-flash', OFFPEAK_T))
  assert.equal(off.total, 6)
})

test('峰时段花费不随后续空闲时段重算（回归：¥12 不再变成 ¥6）', () => {
  // 先折叠一个高峰事件 → 花费 12
  let state = accrueCost(emptyCost(), ev(PEAK_T, USAGE), ratesAt('deepseek-v4-flash', PEAK_T))
  assert.equal(state.total, 12)
  // 进入空闲时段后再折叠一个相同事件 → 总花费 = 12 + 6 = 18（而不是把全部按空闲价重算为 12）
  state = accrueCost(state, ev(OFFPEAK_T, USAGE), ratesAt('deepseek-v4-flash', OFFPEAK_T))
  assert.equal(state.total, 18)
  // 已累计部分保持峰值价，不被后续时段改写
  assert.equal(state.input, 3 + 1.5)
  assert.equal(state.output, 9 + 4.5)
})

test('生效前事件按 legacy 价记账', () => {
  const s = accrueCost(emptyCost(), ev(BEFORE_T, USAGE), ratesAt('deepseek-v4-flash', BEFORE_T))
  assert.equal(s.total, 3)
})

test('周末优惠生效后：周日白天按空闲价记账（不再按钟点高峰）', () => {
  const SUN_T = Date.parse('2026-08-23T10:00:00+08:00') // 周日 10:00
  const s = accrueCost(emptyCost(), ev(SUN_T, USAGE), ratesAt('deepseek-v4-flash', SUN_T))
  assert.equal(s.total, 6) // 1.5 + 4.5
})

test('cacheRead/cacheWrite 按命中/未命中分项累计', () => {
  const u = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000 }
  const s = accrueCost(emptyCost(), ev(OFFPEAK_T, u), ratesAt('deepseek-v4-flash', OFFPEAK_T))
  // 写入并入输入按未命中空闲价 1.5；命中空闲价 0.05
  assert.equal(s.input, 1.5)
  assert.equal(s.cacheRead, 0.05)
  assert.equal(s.total, 1.55)
})

test('accrueCost 忽略无 usage / 非 assistant/message 事件（返回同引用）', () => {
  const s0 = emptyCost()
  assert.equal(accrueCost(s0, { type: 'assistant/message', time: PEAK_T, data: { turn: 1, step: 1, message: {} } }, ratesAt('deepseek-v4-flash', PEAK_T)), s0)
  assert.equal(accrueCost(s0, { type: 'user/message', time: PEAK_T, data: {} }, ratesAt('deepseek-v4-flash', PEAK_T)), s0)
})

test('accrueCost 非有限输入返回零花费（NaN 防泄漏）', () => {
  const bad = { inputTokens: NaN, outputTokens: 1 }
  const s = accrueCost(emptyCost(), ev(PEAK_T, bad), ratesAt('deepseek-v4-flash', PEAK_T))
  assert.deepEqual(s, emptyCost())
})
