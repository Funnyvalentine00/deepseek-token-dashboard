'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { DEFAULT_RATES, readRates } = require('../lib/rates')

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
