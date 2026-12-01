/** Script model responses and record requests inside an isolated SDK profile. */
import { appendFileSync } from 'node:fs'
import { LlmAdapter } from '../../packages/llm/llm/lib/index.js'

export const name = 'assignment-acceptance-fixture'
export const inject = ['llm', 'web', 'sessions', 'sessionPersistence']

export const sources = Array.from({ length: 4 }, (_, index) => ({
  title: `Release ${index + 1}`,
  url: `https://example.test/release-${index + 1}`,
  summary: `Notes for release ${index + 1}`,
}))

export const caption = 'ORDER-ZX-2373'
export const summary = 'Earlier diagnostic work completed with verified evidence.'

/** Mount local model and search providers and capture a durable checkpoint.
 * @param {object} ctx - Cordis context for the isolated SDK profile.
 * @param {{trace: string, checkpointTurn?: number, fork?: boolean, compressionCaseId?: string}} config - Request trace, optional session checkpoint and compression case.
 */
export function apply(ctx, { trace, checkpointTurn, fork, compressionCaseId }) {
  function record(value) {
    appendFileSync(trace, JSON.stringify(value) + '\n')
  }

  ctx.effect(() => ctx.web.registerSearchProvider({
    id: 'assignment-fixture',
    available: () => true,
    async search({ query, maxResults }) {
      record({ type: 'search', query, maxResults })
      return { sources, truncated: false }
    },
  }))

  class FixtureAdapter extends LlmAdapter {
    async resolveModel(provider, model) {
      return { provider, id: model, name: model, inputModalities: ['text', 'image'], context: { contextWindow: 49152 } }
    }

    async *stream({ sessionId, purpose, model, messages, system, tools, signal }) {
      signal?.throwIfAborted()
      record({ type: 'model', sessionId, purpose, model, messages, system, tools })
      const calls = {
        'Search for recent releases.': ['custom_search_tool', { query: 'recent releases' }, 1],
        'Load the diagnostic log.': ['read_compression_fixture', { id: compressionCaseId ?? 'build-id' }, 1],
        'Load both copies of the diagnostic log.': ['read_compression_fixture', { id: compressionCaseId ?? 'repeat-build' }, 2],
      }
      const promptIndex = messages.findLastIndex(message => message.role === 'user'
        && message.content.some(block => block.type === 'text' && Object.hasOwn(calls, block.text)))
      const prompt = messages[promptIndex]?.content.find(block => block.type === 'text' && Object.hasOwn(calls, block.text)).text
      const call = calls[prompt]
      if (purpose === undefined && call && !messages.slice(promptIndex + 1).some(message => message.role === 'tool' || message.role === 'assistant')) {
        const [name, args, count] = call
        for (let index = 0; index < count; index++) {
          yield { type: 'block-start', index, blockType: 'tool-call' }
          yield { type: 'block-end', index, block: { type: 'tool-call', id: `fixture-call-${index}`, name, arguments: JSON.stringify(args) } }
        }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
        return
      }
      const hasCaption = JSON.stringify(messages).includes(caption)
      const text = purpose === 'image-preprocess' || hasCaption ? caption
        : purpose === 'compaction' ? summary
          : prompt === 'Search for recent releases.' ? `Release 1: ${sources[0].url}` : 'Diagnostic work completed.'
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.effect(() => ctx.llm.registerAdapter(['assignment-fixture'], new FixtureAdapter()).dispose)

  if (checkpointTurn !== undefined) ctx.on('session/event', async (session, event) => {
    if (event.type !== 'turn/end' || event.data.turn !== checkpointTurn || event.data.reason.kind !== 'completed') return
    try {
      const child = fork ? ctx.sessions.fork(session, event.seq) : undefined
      if (!await ctx.sessions.flush(session)) throw new Error('Acceptance SDK profile has no session persistence')
      if (child) {
        const writer = await ctx.sessionPersistence.create(child.header, { inheritedEventCount: child.inheritedEventCount })
        try {
          await writer.append(child.snapshotEvents())
        } finally {
          await writer.close()
        }
      }
      record({ type: 'checkpoint', sessionId: session.id, childId: child?.id })
    } catch (error) {
      record({ type: 'checkpoint', sessionId: session.id, error: String(error) })
    }
  })
}
