/** Bound Web tool work in the B3 comparison profile. */
export const name = 'research-benchmark-budget'
export const inject = ['tools']

/** Restrict evaluation turns to their assigned tools and close each exhausted tool.
 * @param {object} ctx - The isolated Web process's Cordis context.
 * @param {{parallel: boolean}} config - Select the compared research path.
 */
export function apply(ctx, { parallel }) {
  const search = 'custom_search_tool'
  const fetch = 'web_fetch'
  const research = 'deep_research'
  const states = new WeakMap()
  ctx.on('agent/created', ({ agent }) => {
    const child = agent.session.header.parentSession !== undefined
    if (child && agent.session.header.agentPreset !== 'deep-research-child') return
    const budget = child ? { [search]: 2, [fetch]: 2 }
      : parallel ? { [research]: 1 } : { [search]: 6, [fetch]: 6 }
    if (!child) agent.ctx.tools.restrict({ allow: Object.keys(budget) })
    states.set(agent, { budget, calls: new Map(), closed: new Set() })
  })

  ctx.on('tools/pre-execute', (exec, next) => {
    const state = states.get(exec.agent)
    const limit = state?.budget[exec.name]
    if (!limit) return next()
    const count = state.calls.get(exec.name) ?? 0
    if (count >= limit) return Promise.resolve({
      kind: 'deny', reason: 'The benchmark has reached this tool’s call budget. Finish with the available sources.',
      info: { name: 'ResearchBenchmarkBudget', code: 'RESEARCH_BENCHMARK_BUDGET_EXHAUSTED' },
    })
    state.calls.set(exec.name, count + 1)
    return next()
  })

  ctx.on('tools/result', exec => {
    const state = states.get(exec.agent)
    if (!state || !state.calls.has(exec.name) || state.calls.get(exec.name) < state.budget[exec.name] || state.closed.has(exec.name)) return
    exec.agent.ctx.tools.restrict({ deny: [exec.name] })
    state.closed.add(exec.name)
  })
}
