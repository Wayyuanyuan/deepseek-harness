/** Supplies the same recorded benchmark inputs to every compression variant. */
import { loadBenchmarkCases, matrixCallId, matrixReadPrompt } from './benchmark-cases.js'
import { fixtureText } from './cases.js'

export const name = 'compression-fixture'
export const inject = ['tools']
const toolName = 'read_compression_fixture'

async function* dispatchReads(test) {
  for (let index = 0; index < test.calls; index++) {
    yield { type: 'block-start', index, blockType: 'tool-call' }
    yield { type: 'block-end', index, block: {
      type: 'tool-call', id: matrixCallId(index), name: toolName,
      arguments: JSON.stringify({ id: test.id }),
    } }
  }
  yield { type: 'finish', reason: { kind: 'tool-calls' } }
}

/** @param {import('@deepseek-ai/cordis').Context} ctx - Tool registration context. */
export function apply(ctx) {
  const controlledReads = process.env.DSH_EVAL_LONGBENCH_MATRIX === 'full'
  const { cases, dataset } = loadBenchmarkCases(undefined, controlledReads)
  const casesById = new Map(cases.map(test => [test.id, test]))
  if (dataset && controlledReads) {
    ctx.on('agent/created', ({ agent }) => {
      agent.ctx.tools.restrict({ allow: [toolName] })
    })
    ctx.on('llm/stream', ({ messages, purpose }, next) => {
      if (purpose !== undefined) return next()
      const promptIndex = messages.findLastIndex(message => message.role === 'user'
        && message.content.some(block => block.type === 'text' && block.text.startsWith(matrixReadPrompt)))
      if (promptIndex === -1 || messages.slice(promptIndex + 1).some(message => message.role === 'tool' || message.role === 'assistant')) return next()
      const prompt = messages[promptIndex].content.find(block => block.type === 'text' && block.text.startsWith(matrixReadPrompt)).text
      const test = casesById.get(prompt.slice(matrixReadPrompt.length).split('.', 1)[0])
      return test ? dispatchReads(test) : next()
    })
  }
  ctx.tools.register({
    name: toolName,
    description: dataset ? 'Read the labeled passages for the requested benchmark case.'
      : 'Read the synthetic diagnostic log for the requested benchmark case.',
    parameters: {
      type: 'object', required: ['id'], additionalProperties: false,
      properties: { id: { type: 'string', enum: cases.map(test => test.id) } },
    },
    output: { schema: { type: 'string' }, render: (_args, text) => [{ type: 'text', text }] },
    async execute({ id }) {
      const test = casesById.get(id)
      if (!test) throw new Error('Unknown compression benchmark fixture.')
      return test.context ?? fixtureText(test)
    },
  }, dataset && controlledReads ? {
    when: ({ agent }) => !agent.session.snapshotEvents().some(event =>
      event.type === 'tool/call' && event.data.callId === matrixCallId(0)),
  } : undefined)
}
