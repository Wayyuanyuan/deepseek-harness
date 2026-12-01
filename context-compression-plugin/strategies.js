/** Predicates and durable mutations for the selectable compression policies. */
export const strategyNames = ['deduplicate', 'truncate-tool-results', 'summarize-history']
export const duplicatePrefix = '[context compression: identical to earlier tool result '

/**
 * Plan replacements for exact successful text duplicates without changing the input.
 * @param {readonly {seq: number, data: {message: object}}[]} events - Original tool results in current surface order.
 * @returns {Array} Results paired with the first identical output and their replacement marker.
 */
export function planDuplicates(events) {
  const firstByContent = new Map()
  const replacements = []
  for (const event of events) {
    const message = event.data.message
    if (message.isError || !message.content.length || message.content.some(block => block.type !== 'text')) continue
    const key = JSON.stringify(message.content)
    const first = firstByContent.get(key)
    if (!first) {
      firstByContent.set(key, event)
      continue
    }
    const text = `${duplicatePrefix}${JSON.stringify(first.data.message.toolCallId)}]`
    if (text.length >= message.content.reduce((count, block) => count + block.text.length, 0)) continue
    replacements.push({ event, text })
  }
  return replacements
}

function required(agent, key) {
  const service = agent.ctx.get(key)
  if (!service) throw new Error(`Context compression requires ${key} in the agent preset.`)
  return service
}

function deduplicate({ agent }) {
  const session = agent.session
  const originals = session.surface.nodes.map(seq => session.eventAt(seq))
    .filter(event => event?.type === 'tool/result' && event.surfaceOp === 'append')
  const replacements = planDuplicates(originals)
  if (!replacements.length) return 0
  const meter = required(agent, 'tokenMeter')
  for (const { event, text } of replacements) {
    const original = event.data.message
    session.append('compaction/prune', {
      shadowedRange: { start: event.seq, end: event.seq }, shadowedSeqs: [event.seq],
      shadowedTokenCount: meter.estimateMessage(original),
    })
    session.append('tool/result', {
      ...event.data, message: { ...original, content: [{ type: 'text', text }] },
    }, {
      surfaceOp: { op: 'replace', startSeq: event.seq, endSeq: event.seq },
      sourceEventSeqs: [event.seq],
    })
  }
  return replacements.length
}

async function summarize({ agent, step, signal }, threshold) {
  if (step !== 1) return 0
  const { session } = agent
  if (!session.requestHeader()) return 0
  const meter = required(agent, 'tokenMeter')
  const measurement = meter.measure(session)
  const nodes = session.surface.nodes
  const start = nodes.length && session.eventAt(nodes[0])?.type === 'system/message' ? 1 : 0
  if (nodes.length - start < 2) return 0
  const historyTokens = measurement.nodes.slice(start).reduce((total, node) => total + node.tokens, 0)
  if (historyTokens < threshold) return 0
  await required(agent, 'compaction').compactRegion(nodes[start], nodes.at(-1), agent, signal)
  return 1
}

export const strategies = {
  deduplicate,
  'truncate-tool-results': ({ agent }) => required(agent, 'toolResultPruner').pruneSession(agent.session).pruned.length,
  'summarize-history': summarize,
}
