'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseBalance, formatBalance } = require('../lib/balance')

const OFFICIAL = {
  is_available: true,
  balance_infos: [
    { currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' },
  ],
}

test('解析官方响应结构', () => {
  assert.deepEqual(parseBalance(OFFICIAL), {
    isAvailable: true, currency: 'CNY', total: '110.00', granted: '10.00', toppedUp: '100.00',
  })
})

test('优先选取 CNY 条目', () => {
  const r = parseBalance({
    is_available: true,
    balance_infos: [
      { currency: 'USD', total_balance: '5.00' },
      { currency: 'CNY', total_balance: '60.00', granted_balance: '1.00' },
    ],
  })
  assert.equal(r.currency, 'CNY')
  assert.equal(r.total, '60.00')
})

test('字段缺失容错为 null，不抛异常', () => {
  assert.deepEqual(parseBalance({}), { isAvailable: false, currency: 'CNY', total: null, granted: null, toppedUp: null })
  assert.deepEqual(parseBalance({ is_available: true, balance_infos: [{ currency: 'CNY' }] }),
    { isAvailable: true, currency: 'CNY', total: null, granted: null, toppedUp: null })
  assert.doesNotThrow(() => parseBalance(null))
  assert.doesNotThrow(() => parseBalance('not-json'))
  assert.doesNotThrow(() => parseBalance(undefined))
})

test('formatBalance 组合展示', () => {
  const b = parseBalance(OFFICIAL)
  assert.equal(formatBalance(b), 'CNY 110.00（赠送 10.00）')
  assert.equal(formatBalance(parseBalance({})), '不可用')
})
