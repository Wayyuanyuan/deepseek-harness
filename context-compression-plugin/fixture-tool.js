/** Supplies identical synthetic tool results to both evaluation variants. */
import { cases, casesById, fixtureText } from './cases.js'

export const name = 'compression-fixture'
export const inject = ['tools']

/** @param {import('@deepseek-ai/cordis').Context} ctx - Tool registration context. */
export function apply(ctx) {
  ctx.tools.register({
    name: 'read_compression_fixture',
    description: 'Read the synthetic diagnostic log for the requested benchmark case.',
    parameters: {
      type: 'object', required: ['id'], additionalProperties: false,
      properties: { id: { type: 'string', enum: cases.map(test => test.id) } },
    },
    output: { schema: { type: 'string' }, render: (_args, text) => [{ type: 'text', text }] },
    async execute({ id }) {
      const test = casesById.get(id)
      if (!test) throw new Error('Unknown compression benchmark fixture.')
      return fixtureText(test)
    },
  })
}
