'use strict'

/**
 * 按 DeepSeek deepseek-chat 官方单价估算一次用量状态的花费（元）。
 * DeepSeek 无独立缓存写入价，缓存写入按「未命中输入」价计。
 * @param {{input:number,output:number,cacheRead:number,cacheWrite:number}} totals usageTotals 输出
 * @param {{inputMissCnyPerM:number,inputHitCnyPerM:number,outputCnyPerM:number}} rates 每百万 token 人民币单价
 * @returns {{input:number,output:number,cacheRead:number,cacheWrite:number,total:number}}
 */
function estimateCost(totals, rates) {
  // 防御纵深：任何非有限输入（如上游异常）一律返回零花费，绝不让 NaN 进入投影 schema。
  const values = [totals.input, totals.output, totals.cacheRead, totals.cacheWrite, rates.inputMissCnyPerM, rates.inputHitCnyPerM, rates.outputCnyPerM]
  if (!values.every((v) => Number.isFinite(v))) {
    return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
  }
  const input = (totals.input + totals.cacheWrite) / 1e6 * rates.inputMissCnyPerM
  const output = totals.output / 1e6 * rates.outputCnyPerM
  const cacheRead = totals.cacheRead / 1e6 * rates.inputHitCnyPerM
  const total = input + output + cacheRead
  return { input, output, cacheRead, cacheWrite: 0, total }
}

/**
 * 空花费累计状态（元）。
 * @returns {{input:number,output:number,cacheRead:number,cacheWrite:number,total:number}}
 */
function emptyCost() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
}

/**
 * 按事件发生时段的单价，把一次 assistant/message 用量的花费累加进状态。
 * 关键：单价由调用方按 event.time（北京时间峰谷 + 模型 + 环境变量覆盖）在事件发生时解析，
 * 之后峰谷切换或调价都不会改写已累计的历史花费。
 * @param {{input:number,output:number,cacheRead:number,cacheWrite:number,total:number}} state 累计花费状态
 * @param {{type:string,time:number,data?:{usage?:object}}} event SessionEvent
 * @param {{inputMissCnyPerM:number,inputHitCnyPerM:number,outputCnyPerM:number}} rates 该事件发生时段的单价
 * @returns {typeof state}
 */
function accrueCost(state, event, rates) {
  const usage = event.data ? event.data.usage : undefined
  if (!usage || !Number.isFinite(usage.inputTokens)) return state
  const per = estimateCost({
    input: usage.inputTokens,
    output: (Number.isFinite(usage.outputTokens) ? usage.outputTokens : 0) + (Number.isFinite(usage.reasoningTokens) ? usage.reasoningTokens : 0),
    cacheRead: Number.isFinite(usage.cacheReadTokens) ? usage.cacheReadTokens : 0,
    cacheWrite: Number.isFinite(usage.cacheWriteTokens) ? usage.cacheWriteTokens : 0,
    total: 0,
    calls: 1,
  }, rates)
  return {
    input: state.input + per.input,
    output: state.output + per.output,
    cacheRead: state.cacheRead + per.cacheRead,
    cacheWrite: state.cacheWrite + per.cacheWrite,
    total: state.total + per.total,
  }
}

module.exports = { estimateCost, emptyCost, accrueCost }
