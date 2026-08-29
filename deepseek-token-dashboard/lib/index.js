'use strict'

const { z } = require('zod')
const { emptyUsage, foldUsage, usageTotals } = require('./usage')
const { emptyCost, accrueCost } = require('./cost')
const { DEFAULT_RATES, MODEL_PRICES, resolveRates } = require('./rates')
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
  modelKnown: z.boolean(),
  balanceAtStart: z.number().nullable(),
})

/**
 * 纯函数：投影 view 输出。返回必须通过 {@link schema} 校验（schema.parse 失败会中断投影推送）。
 * 花费不再在此按“当前单价”重算：costCny 是 apply 阶段按事件发生时段的单价逐事件累计的结果，
 * 峰谷切换/调价不会改写历史花费。
 * @param {ReturnType<typeof usageTotals>} totals usageTotals(state.tokens) 结果
 * @param {ReturnType<typeof emptyCost>} costCny 已累计花费（元）
 * @param {number|null} balanceAtStart 会话起始余额快照（首次用量时点抓取，用于“花费/起始余额”比率）
 * @param {ReturnType<typeof parseBalance>|null} balance 余额缓存（当前剩余）
 * @param {string|null} balanceError 余额错误
 * @param {string|null} model 当前模型 id（仅用于展示）
 */
function buildView(totals, costCny, balanceAtStart, balance, balanceError, model) {
  const key = typeof model === 'string' ? model.trim().toLowerCase() : ''
  return {
    tokens: totals,
    costCny,
    balance,
    balanceError,
    model: model || 'unknown',
    modelKnown: !!MODEL_PRICES[key],
    balanceAtStart,
  }
}

module.exports = {
  inject: ['sessionProjections', 'credentials', 'timer'],
  apply(ctx) {
    const DEFAULT_MODEL = 'deepseek-v4-flash'
    let model = DEFAULT_MODEL

    let balance = null
    let balanceError = null

    // 读取当前默认模型并据此为事件选价（agentDefaultModel 为可选服务）。
    // 事件不含模型字段，取折叠时点的当前选择；峰谷时段则严格按事件发生时间（event.time）判定。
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
    }
    refreshModel()

    // 事件发生时段的单价：模型 + 北京时间峰谷（按 event.time）+ 环境变量覆盖。
    const ratesAt = (event) =>
      resolveRates(model, process.env, typeof event.time === 'number' ? event.time : Date.now())

    // v3：状态形状改为 { tokens, cost }；花费在 apply 阶段按事件发生时段的单价逐事件累计。
    // 修复 v2 在 view 阶段按“当前时段”单价重算累计 token、导致峰时段花费随后续切换到
    // 空闲时段被整体改写成半价的问题（如 ¥12 → ¥6）。
    // v4：状态增加 balanceAtStart——首次用量事件时点抓取账户余额快照。
    // /user/balance 返回的是“当前剩余”（已扣掉本会话花费），直接用“花费/当前余额”会产生
    // 假超支（如会话花 ¥7、剩余 ¥5 → 误报已超支，实际起始余额是 ¥12）。
    const initState = () => ({ tokens: emptyUsage(), cost: emptyCost(), balanceAtStart: null })
    const applyState = (state, event) => {
      if (event.type !== 'assistant/message') return state
      const usage = event.data ? event.data.usage : undefined
      if (!usage || !Number.isFinite(usage.inputTokens)) return state
      const next = {
        tokens: foldUsage(state.tokens, event),
        cost: accrueCost(state.cost, event, ratesAt(event)),
        balanceAtStart: state.balanceAtStart,
      }
      // 余额快照只在缺失时补一次（含重启重放场景：用当时的余额，之后不再漂移）。
      if (next.balanceAtStart == null && balance && balance.total !== null) {
        next.balanceAtStart = parseFloat(balance.total)
      }
      return next
    }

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

    // 立即抓取一次，随后每 60s 刷新余额缓存与模型选择；投影 view 读取该缓存。
    refreshBalance()
    ctx.timer.interval(() => {
      refreshBalance()
      refreshModel()
    }, BALANCE_INTERVAL_MS)

    ctx.sessionProjections.register({
      key: 'tokenDashboard',
      schema,
      init: initState,
      apply: applyState,
      view: (state) => buildView(usageTotals(state.tokens), state.cost, state.balanceAtStart, balance, balanceError, model),
      // v4：状态形状新增 balanceAtStart（起始余额快照），使持久化的 v3 检查点失效、
      // 重启后全量重放历史用量；花费与余额基准均在各事件发生时定格。
      stateVersion: 4,
    })
  },
}

// 测试接口：schema 与 view 纯函数（供 schema 一致性测试使用）。
module.exports.schema = schema
module.exports.buildView = buildView
module.exports.DEFAULT_RATES = DEFAULT_RATES
