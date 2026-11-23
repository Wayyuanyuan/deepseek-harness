/** Prints each observed turn's session events and live execution hooks. */
export const name = 'turn-logger'

/**
 * Observe turns across sessions without changing waterfall decisions.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Harness context receiving session and execution events.
 */
export function apply(ctx) {
  const activeTurns = new Map()
  let line = 0

  function print(sessionId, turn, type, fields) {
    console.log('[turn-log] ' + JSON.stringify({ line: ++line, sessionId, turn, type, ...fields }))
  }

  ctx.on('session/event', (session, event) => {
    const { type, data, seq } = event
    if (type === 'turn/start') activeTurns.set(session.id, data.turn)
    const turn = activeTurns.get(session.id)
    if (turn === undefined) return

    const fields = { seq, step: data.step }
    if (type === 'tool/call') Object.assign(fields, { tool: data.name, callId: data.callId })
    if (type === 'tool/result') Object.assign(fields, {
      callId: data.message.toolCallId,
      isError: data.message.isError === true,
    })
    if (type === 'turn/end') activeTurns.delete(session.id)
    print(session.id, turn, type, type === 'turn/end' ? { ...fields, reason: data.reason.kind } : fields)
  })

  ctx.on('session/disposed', session => {
    activeTurns.delete(session.id)
  })

  ctx.on('agent/pre-step', ({ agent, turn, step }, next) => {
    if (activeTurns.get(agent.session.id) === turn) {
      print(agent.session.id, turn, 'agent/pre-step', { step })
    }
    return next()
  })

  ctx.on('tools/execute', (exec, next) => {
    const sessionId = exec.agent?.session.id
    if (sessionId !== undefined) {
      const turn = activeTurns.get(sessionId)
      if (turn !== undefined) {
        print(sessionId, turn, 'tools/execute', { tool: exec.name, callId: exec.callId, rootCallId: exec.rootCallId })
      }
    }
    return next()
  })
}
