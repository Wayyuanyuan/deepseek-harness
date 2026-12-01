/** Applies configured context compression policies before model steps. */
import { strategies, strategyNames } from './strategies.js'

export const name = 'context-compression'

/**
 * Install the optional early-pruning policy.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Context receiving agent admission hooks.
 * @param {{ enabled?: boolean, strategyList?: string[], summaryThresholdTokens?: number }} config - Strategy order and minimum history size for summarization.
 */
export function apply(ctx, { enabled = false, strategyList = ['truncate-tool-results'], summaryThresholdTokens = 12_000 } = {}) {
  if (typeof enabled !== 'boolean') throw new Error('Context compression enabled must be a boolean.')
  if (!Array.isArray(strategyList) || new Set(strategyList).size !== strategyList.length
    || strategyList.some(strategy => !strategyNames.includes(strategy))) {
    throw new Error('Select unique compression strategies from deduplicate, truncate-tool-results, summarize-history.')
  }
  if (!Number.isSafeInteger(summaryThresholdTokens) || summaryThresholdTokens <= 0) {
    throw new Error('Context compression summaryThresholdTokens must be a positive integer.')
  }
  if (!enabled) return

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision.kind !== 'enter') return decision
    const { agent, turn, step, signal } = payload
    for (const strategy of strategyList) {
      signal.throwIfAborted()
      const replacements = await strategies[strategy](payload, summaryThresholdTokens)
      if (replacements > 0) {
        console.error('[context-compression] ' + JSON.stringify({
          sessionId: agent.session.id, turn, step, strategy, replacements,
        }))
      }
    }
    return decision
  })
}
