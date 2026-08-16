'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { DEFAULT_RATES, MODEL_PRICES, readRates, resolveRates } = require('../lib/rates')

test('默认值即 deepseek-v4-flash 实际账单单价（2026-08-16 账单校准）', () => {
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

test('MODEL_PRICES 覆盖主要模型（账单/官方价）', () => {
  assert.deepEqual(MODEL_PRICES['deepseek-v4-flash'], { inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 })
  assert.deepEqual(MODEL_PRICES['deepseek-v4-pro'], { inputMissCnyPerM: 3, inputHitCnyPerM: 0.025, outputCnyPerM: 6 })
  assert.deepEqual(MODEL_PRICES['deepseek-chat'], { inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 })
  assert.deepEqual(MODEL_PRICES['deepseek-reasoner'], { inputMissCnyPerM: 4, inputHitCnyPerM: 1, outputCnyPerM: 16 })
})

test('resolveRates 按模型自动选价（大小写不敏感）', () => {
  assert.deepEqual(resolveRates('deepseek-v4-flash', {}), MODEL_PRICES['deepseek-v4-flash'])
  assert.deepEqual(resolveRates('DeepSeek-V4-PRO', {}), MODEL_PRICES['deepseek-v4-pro'])
  assert.deepEqual(resolveRates('deepseek-reasoner', {}), MODEL_PRICES['deepseek-reasoner'])
})

test('resolveRates 未知/缺失模型回退默认值（v4-flash 账单价）', () => {
  assert.deepEqual(resolveRates('some-unknown-model', {}), DEFAULT_RATES)
  assert.deepEqual(resolveRates(undefined, {}), DEFAULT_RATES)
  assert.deepEqual(resolveRates('', {}), DEFAULT_RATES)
})

test('resolveRates 环境变量显式覆盖优先于模型表', () => {
  const r = resolveRates('deepseek-v4-pro', { DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":16}' })
  assert.equal(r.outputCnyPerM, 16)
  assert.equal(r.inputMissCnyPerM, 3) // 未覆盖字段仍取模型表值
})
