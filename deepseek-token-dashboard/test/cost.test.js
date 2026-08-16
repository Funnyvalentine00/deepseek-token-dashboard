'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { estimateCost } = require('../lib/cost')

const R = { inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 }

test('estimateCost 按未命中/命中/输出分项计价', () => {
  const t = { input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 1_000_000, total: 4_000_000, calls: 1 }
  const c = estimateCost(t, R)
  // input 分项 = (未命中 1M + 缓存写入 1M)/1M * 2 = 4（DeepSeek 无独立写入价，按未命中计）
  assert.equal(c.input, 4)
  assert.equal(c.output, 8)
  assert.equal(c.cacheRead, 0.5)
  assert.equal(c.cacheWrite, 0)
  assert.equal(c.total, 12.5)
})

test('estimateCost 零用量为零花费', () => {
  const t = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, calls: 0 }
  const c = estimateCost(t, R)
  assert.deepEqual(c, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 })
})

test('estimateCost 小用量为小数', () => {
  const t = { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0, total: 1500, calls: 1 }
  const c = estimateCost(t, R)
  assert.equal(c.input, 0.002)
  assert.equal(c.output, 0.004)
  assert.equal(c.total, 0.006)
})

test('estimateCost 非有限输入返回零花费（NaN 防泄漏）', () => {
  const t = { input: NaN, output: 1, cacheRead: 0, cacheWrite: 0, total: NaN, calls: 1 }
  assert.deepEqual(estimateCost(t, R), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 })
  const badRates = { inputMissCnyPerM: NaN, inputHitCnyPerM: 0.5, outputCnyPerM: 8 }
  assert.deepEqual(estimateCost({ input: 1, output: 1, cacheRead: 0, cacheWrite: 0, total: 2, calls: 1 }, badRates),
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 })
})
