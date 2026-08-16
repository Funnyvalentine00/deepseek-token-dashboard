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

module.exports = { estimateCost }
