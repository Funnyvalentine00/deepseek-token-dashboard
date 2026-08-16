'use strict'

const { z } = require('zod')
const { emptyUsage, foldUsage, usageTotals } = require('./usage')
const { estimateCost } = require('./cost')
const { DEFAULT_RATES, resolveRates } = require('./rates')
const { parseBalance } = require('./balance')

const BALANCE_URL = 'https://api.deepseek.com/user/balance'
const BALANCE_INTERVAL_MS = 60_000
const BALANCE_TIMEOUT_MS = 15_000
const API_KEY_ENV = 'DEEPSEEK_API_KEY'

const balanceSchema = z.object({
  isAvailable: z.boolean(),
  currency: z.string(),
  total: z.string().nullable(),
  granted: z.string().nullable(),
  toppedUp: z.string().nullable(),
}).nullable()

const schema = z.object({
  tokens: z.object({
    input: z.number(),
    output: z.number(),
    cacheRead: z.number(),
    cacheWrite: z.number(),
    total: z.number(),
    calls: z.number(),
  }),
  costCny: z.object({
    input: z.number(),
    output: z.number(),
    cacheRead: z.number(),
    cacheWrite: z.number(),
    total: z.number(),
  }),
  balance: balanceSchema,
  balanceError: z.string().nullable(),
  model: z.string(),
})

/**
 * 纯函数：投影 view 输出。返回必须通过 {@link schema} 校验（schema.parse 失败会中断投影推送）。
 * @param {ReturnType<typeof usageTotals>} totals usageTotals(state) 结果
 * @param {ReturnType<typeof parseBalance>|null} balance 余额缓存
 * @param {string|null} balanceError 余额错误
 * @param {{inputMissCnyPerM:number,inputHitCnyPerM:number,outputCnyPerM:number}} rates
 * @param {string|null} model 当前模型 id（用于展示按哪个模型估算）
 */
function buildView(totals, balance, balanceError, rates, model) {
  return {
    tokens: totals,
    costCny: estimateCost(totals, rates),
    balance,
    balanceError,
    model: model || 'unknown',
  }
}

module.exports = {
  inject: ['sessionProjections', 'credentials', 'timer'],
  apply(ctx) {
    const DEFAULT_MODEL = 'deepseek-v4-flash'
    let model = DEFAULT_MODEL
    let rates = resolveRates(model, process.env)

    let balance = null
    let balanceError = null

    // 读取当前默认模型并据此自动选价（agentDefaultModel 为可选服务）。
    const refreshModel = () => {
      const adm = ctx.get('agentDefaultModel')
      if (adm) {
        try {
          const sel = adm.currentSelection()
          if (sel && typeof sel.model === 'string' && sel.model) model = sel.model
        } catch (err) {
          model = DEFAULT_MODEL
        }
      }
      rates = resolveRates(model, process.env)
    }
    refreshModel()

    const refreshBalance = async () => {
      try {
        const credentials = ctx.get('credentials')
        const resolved = credentials ? await credentials.resolve(API_KEY_ENV) : undefined
        if (!resolved || !resolved.value) {
          balanceError = '未配置 DEEPSEEK_API_KEY'
          return
        }
        const res = await fetch(BALANCE_URL, {
          headers: { Authorization: `Bearer ${resolved.value}` },
          signal: AbortSignal.timeout(BALANCE_TIMEOUT_MS),
        })
        const text = await res.text()
        if (!res.ok) {
          balanceError = `HTTP ${res.status}`
          return
        }
        balance = parseBalance(JSON.parse(text))
        balanceError = null
      } catch (err) {
        balanceError = err instanceof Error ? err.message : String(err)
      }
    }

    // 立即抓取一次，随后每 60s 刷新余额缓存与模型单价；投影 view 读取该缓存。
    refreshBalance()
    ctx.timer.interval(() => {
      refreshBalance()
      refreshModel()
    }, BALANCE_INTERVAL_MS)

    ctx.sessionProjections.register({
      key: 'tokenDashboard',
      schema,
      init: emptyUsage,
      apply: foldUsage,
      view: (state) => buildView(usageTotals(state), balance, balanceError, rates, model),
      // v2：折叠语义从 event.usage 改为 event.data.usage（SessionEvent 真实形状），
      // 使持久化的 v1 全零检查点失效，重启后全量重放历史用量。
      stateVersion: 2,
    })
  },
}

// 测试接口：schema 与 view 纯函数（供 schema 一致性测试使用）。
module.exports.schema = schema
module.exports.buildView = buildView
module.exports.DEFAULT_RATES = DEFAULT_RATES
