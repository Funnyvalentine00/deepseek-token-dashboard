'use strict'

function emptyUsage() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 }
}

function foldUsage(state, event) {
  if (event.type !== 'assistant/message') return state
  const usage = event.usage
  if (!usage || typeof usage.inputTokens !== 'number') return state
  return {
    input: state.input + usage.inputTokens,
    output: state.output + (usage.outputTokens || 0) + (usage.reasoningTokens || 0),
    cacheRead: state.cacheRead + (usage.cacheReadTokens || 0),
    cacheWrite: state.cacheWrite + (usage.cacheWriteTokens || 0),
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
