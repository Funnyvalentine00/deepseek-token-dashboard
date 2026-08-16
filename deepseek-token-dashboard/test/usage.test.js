'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { emptyUsage, foldUsage, usageTotals } = require('../lib/usage')

// 真实 SessionEvent 形状：{ type, time, data: { turn, step, message, usage } }
function msg(usage) {
  return { type: 'assistant/message', time: 0, data: usage ? { turn: 1, step: 1, message: {}, usage } : { turn: 1, step: 1, message: {} } }
}

test('emptyUsage 返回全零状态', () => {
  assert.deepEqual(emptyUsage(), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 })
})

test('foldUsage 累加 assistant/message 事件 data.usage', () => {
  const ev = msg({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 3 })
  const s1 = foldUsage(emptyUsage(), ev)
  assert.deepEqual(s1, { input: 10, output: 5, cacheRead: 2, cacheWrite: 3, calls: 1 })
  const s2 = foldUsage(s1, ev)
  assert.deepEqual(s2, { input: 20, output: 10, cacheRead: 4, cacheWrite: 6, calls: 2 })
})

test('foldUsage 忽略无 usage 的 assistant/message 与其它事件', () => {
  const s0 = emptyUsage()
  assert.equal(foldUsage(s0, msg()), s0, '无 data.usage 返回同引用')
  assert.equal(foldUsage(s0, { type: 'assistant/message' }), s0, '无 data 字段返回同引用')
  assert.equal(foldUsage(s0, { type: 'user/message', time: 0, data: {} }), s0)
  assert.equal(foldUsage(s0, { type: 'assistant/chunk', time: 0, data: { chunk: {} } }), s0)
})

test('usageTotals 汇总并含 reasoning 输出', () => {
  const s = { input: 10, output: 5, cacheRead: 2, cacheWrite: 3, calls: 1 }
  assert.deepEqual(usageTotals(s), { input: 10, output: 5, cacheRead: 2, cacheWrite: 3, total: 20, calls: 1 })
  assert.equal(usageTotals({ ...s, output: 8 }).total, 23)
})

test('foldUsage 将 reasoningTokens 并入输出', () => {
  const s1 = foldUsage(emptyUsage(), msg({ inputTokens: 1, outputTokens: 2, reasoningTokens: 3 }))
  assert.equal(s1.output, 5)
  assert.equal(s1.calls, 1)
})
