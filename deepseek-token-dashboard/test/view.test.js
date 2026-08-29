'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { schema, buildView } = require('../lib/index')
const { emptyUsage, foldUsage, usageTotals } = require('../lib/usage')
const { emptyCost, accrueCost } = require('../lib/cost')
const { DEFAULT_RATES } = require('../lib/rates')
const { parseBalance } = require('../lib/balance')

const RATES = { ...DEFAULT_RATES }
// 真实 SessionEvent 形状：usage 在 data.usage
const EV = { type: 'assistant/message', time: 0, data: { turn: 1, step: 1, message: {}, usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 3 } } }

// 同一事件折叠出的 token 状态与按 RATES 累计的花费状态
const TOKENS = () => usageTotals(foldUsage(emptyUsage(), EV))
const COST = () => accrueCost(emptyCost(), EV, RATES)

function viewFor(state, balance, balanceError, cost = COST(), model = 'deepseek-v4-flash', balanceAtStart = null) {
  return buildView(state, cost, balanceAtStart, balance, balanceError, model)
}

test('投影 view 输出始终通过 schema 校验（边界组合）', () => {
  const cases = [
    viewFor(TOKENS(), null, null),
    viewFor(TOKENS(), parseBalance({
      is_available: true,
      balance_infos: [{ currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' }],
    }), null),
    viewFor(TOKENS(), null, 'HTTP 401'),
    viewFor(TOKENS(), null, '未配置 DEEPSEEK_API_KEY'),
  ]
  for (const v of cases) {
    const r = schema.safeParse(v)
    assert.equal(r.success, true, `schema 校验失败: ${JSON.stringify(v)} -> ${JSON.stringify(r.error && r.error.issues)}`)
  }
})

test('schema 拒绝非数字 token（防 NaN 泄漏）', () => {
  const bad = { tokens: { input: NaN, output: 1, cacheRead: 0, cacheWrite: 0, total: NaN, calls: 1 }, costCny: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }, balance: null, balanceError: null, model: 'deepseek-v4-flash', modelKnown: true, balanceAtStart: null }
  assert.equal(schema.safeParse(bad).success, false)
})

test('buildView 透传会话起始余额快照（假超支回归依据）', () => {
  const v = viewFor(TOKENS(), null, null, COST(), 'deepseek-v4-flash', 12.0)
  assert.equal(v.balanceAtStart, 12.0)
  assert.equal(schema.safeParse(v).success, true)
  const vNull = viewFor(TOKENS(), null, null)
  assert.equal(vNull.balanceAtStart, null)
  assert.equal(schema.safeParse(vNull).success, true)
})

test('buildView 输出携带 model 字段', () => {
  const v = viewFor(TOKENS(), null, null, COST(), 'deepseek-v4-pro')
  assert.equal(v.model, 'deepseek-v4-pro')
  assert.equal(schema.safeParse(v).success, true)
})

test('buildView 标记模型是否在内置单价表（未知模型提示依据）', () => {
  const known = viewFor(TOKENS(), null, null, COST(), 'deepseek-v4-flash-vision-exp')
  assert.equal(known.modelKnown, true)
  const unknown = viewFor(TOKENS(), null, null, COST(), 'some-new-model')
  assert.equal(unknown.modelKnown, false)
  assert.equal(unknown.model, 'some-new-model')
  assert.equal(schema.safeParse(unknown).success, true)
})

test('buildView 透传已累计花费，不按当前单价重算（峰谷回归）', () => {
  // 峰值价累计出的花费，即使后续“当前”已是空闲价，view 也必须原样透传
  const peakRates = { inputMissCnyPerM: 3, inputHitCnyPerM: 0.1, outputCnyPerM: 9 }
  const peakCost = accrueCost(emptyCost(), EV, peakRates)
  const v = buildView(TOKENS(), peakCost, null, null, null, 'deepseek-v4-flash')
  assert.deepEqual(v.costCny, peakCost)
  assert.equal(schema.safeParse(v).success, true)
})
