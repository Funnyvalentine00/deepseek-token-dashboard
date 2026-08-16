'use strict'

function emptyUsage() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 }
}

function foldUsage(state, event) {
  // SessionEvent 形状：{ type, time, data: { turn, step, message, usage } }
  if (event.type !== 'assistant/message') return state
  const usage = event.data ? event.data.usage : undefined
  if (!usage || !Number.isFinite(usage.inputTokens)) return state
  return {
    input: state.input + usage.inputTokens,
    output: state.output + (Number.isFinite(usage.outputTokens) ? usage.outputTokens : 0) + (Number.isFinite(usage.reasoningTokens) ? usage.reasoningTokens : 0),
    cacheRead: state.cacheRead + (Number.isFinite(usage.cacheReadTokens) ? usage.cacheReadTokens : 0),
    cacheWrite: state.cacheWrite + (Number.isFinite(usage.cacheWriteTokens) ? usage.cacheWriteTokens : 0),
    calls: state.calls + 1,
  }
}

function usageTotals(u) {
  const total = u.input + u.output + u.cacheRead + u.cacheWrite
  return {
    input: u.input,
    output: u.output,
    cacheRead: u.cacheRead,
    cacheWrite: u.cacheWrite,
    total,
    calls: u.calls,
  }
}

module.exports = { emptyUsage, foldUsage, usageTotals }
