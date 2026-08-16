'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { schema, buildView } = require('../lib/index')
const { emptyUsage, foldUsage, usageTotals } = require('../lib/usage')
const { DEFAULT_RATES } = require('../lib/rates')
const { parseBalance } = require('../lib/balance')

const RATES = { ...DEFAULT_RATES }
// 真实 SessionEvent 形状：usage 在 data.usage
const EV = { type: 'assistant/message', time: 0, data: { turn: 1, step: 1, message: {}, usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 3 } } }

function viewFor(state, balance, balanceError, rates = RATES, model = 'deepseek-v4-flash') {
  return buildView(usageTotals(state), balance, balanceError, rates, model)
}

test('投影 view 输出始终通过 schema 校验（边界组合）', () => {
  const cases = [
    viewFor(emptyUsage(), null, null),
    viewFor(foldUsage(emptyUsage(), EV), null, null),
    viewFor(foldUsage(emptyUsage(), EV), parseBalance({
      is_available: true,
      balance_infos: [{ currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' }],
    }), null),
    viewFor(foldUsage(emptyUsage(), EV), null, 'HTTP 401'),
    viewFor(foldUsage(emptyUsage(), EV), null, '未配置 DEEPSEEK_API_KEY'),
  ]
  for (const v of cases) {
    const r = schema.safeParse(v)
    assert.equal(r.success, true, `schema 校验失败: ${JSON.stringify(v)} -> ${JSON.stringify(r.error && r.error.issues)}`)
  }
})

test('schema 拒绝非数字 token（防 NaN 泄漏）', () => {
  const bad = { tokens: { input: NaN, output: 1, cacheRead: 0, cacheWrite: 0, total: NaN, calls: 1 }, costCny: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }, balance: null, balanceError: null, model: 'deepseek-v4-flash' }
  assert.equal(schema.safeParse(bad).success, false)
})

test('buildView 输出携带 model 字段', () => {
  const v = viewFor(foldUsage(emptyUsage(), EV), null, null, RATES, 'deepseek-v4-pro')
  assert.equal(v.model, 'deepseek-v4-pro')
  assert.equal(schema.safeParse(v).success, true)
})

test('坏单价经 buildView 仍产出合法输出（零花费兜底）', () => {
  const state = foldUsage(emptyUsage(), EV)
  const badRates = { inputMissCnyPerM: NaN, inputHitCnyPerM: 0.5, outputCnyPerM: 8 }
  const v = viewFor(state, null, null, badRates)
  assert.deepEqual(v.costCny, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 })
  assert.equal(schema.safeParse(v).success, true)
})
