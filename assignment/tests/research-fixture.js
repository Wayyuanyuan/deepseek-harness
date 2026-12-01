/** Supply deterministic model, search and fetch responses to a real Web process. */
import assert from 'node:assert/strict'
import { LlmAdapter } from '../../packages/llm/llm/lib/index.js'

export const name = 'assignment-research-fixture'
export const inject = ['llm', 'web']
export const headings = ['Replication', 'Consistency', 'Recovery']
export const question = 'Compare the three system design dimensions.'
export const parentOnly = 'PARENT HISTORY MUST STAY ISOLATED'

const shared = 'https://example.test/reference'
const linkFor = heading => `https://example.test/${heading.toLowerCase()}`
const source = url => ({ url, title: 'Research fixture', summary: 'This source supports a comparison.' })

/** Register offline providers for the benchmark's fresh profile.
 * @param {object} ctx - Cordis context with the model and web registries.
 * @param {{invalidReference?: boolean, repeatFetch?: boolean, plainWriterReplies?: number, crossSectionCitation?: boolean}} config - Optional provider failures to exercise.
 */
export function apply(ctx, { invalidReference = false, repeatFetch = false, plainWriterReplies = 0, crossSectionCitation = false } = {}) {
  const arrivals = new Set()
  const searches = Promise.withResolvers()
  let writerNotes
  let writerAttempts = 0
  ctx.effect(() => ctx.web.registerSearchProvider({
    id: name,
    available: () => true,
    async search({ query }) {
      if (!headings.includes(query)) return { sources: [source(shared)], truncated: false }
      arrivals.add(query)
      if (arrivals.size === headings.length) searches.resolve()
      await searches.promise
      return { sources: [
        source(`${shared}#${query.toLowerCase()}`), source(`${linkFor(query)}?release=v3.3%2Bdoc#design`),
      ], truncated: false }
    },
  }))
  ctx.effect(() => ctx.web.registerFetchProvider({
    id: name,
    available: () => true,
    async fetch({ url }) {
      return { url, statusCode: 200, body: { kind: 'text', content: 'Supporting page: ' + url }, truncated: false }
    },
  }))

  class ResearchAdapter extends LlmAdapter {
    async listModels(provider) {
      return [await this.resolveModel(provider, 'fixture-main')]
    }

    async resolveModel(provider, model) {
      return { provider, id: model, name: model, context: { contextWindow: 32768 }, inputModalities: ['text'] }
    }

    async *stream({ messages, tools = [], signal }) {
      signal?.throwIfAborted()
      const inputs = messages.flatMap(message => message.role === 'user' ? message.content : [])
        .filter(block => block.type === 'text').map(block => block.text)
      const childPrompt = inputs.find(input => /^(?:Plan the research question|Research only this section|Write a cited research report)/u.test(input))
      const toolNames = new Set(tools.map(tool => tool.name))
      const calls = messages.flatMap(message => message.role === 'assistant' ? message.content : [])
        .filter(block => block.type === 'tool-call').map(block => block.name)
      const parallel = toolNames.has('deep_research') || calls.includes('deep_research')
      let reply
      if (childPrompt) {
        assert.ok(inputs.every(input => !input.includes(parentOnly)), 'A child request contained parent-only input')
        assert.ok(toolNames.has('structured_output'))
        assert.ok(!toolNames.has('deep_research'))
        if (childPrompt.startsWith('Plan ')) reply = ['structured_output', { sections: headings }]
        else if (childPrompt.startsWith('Write ')) {
          assert.deepEqual([...toolNames], ['structured_output'])
          assert.ok(!childPrompt.includes('https://example.test/'), 'Writer received raw source URLs')
          assert.ok(!childPrompt.includes('Supporting page:'), 'Writer received fetch output instead of summaries')
          const marker = '\nNotes: '
          const notes = JSON.parse(childPrompt.slice(childPrompt.indexOf(marker) + marker.length))
          writerNotes ??= notes
          assert.deepEqual(notes, writerNotes)
          writerAttempts += 1
          assert.equal(childPrompt.includes('The previous attempt ended in plain text.'), writerAttempts > 1)
          if (writerAttempts > plainWriterReplies) {
            const sections = notes.filter(note => note.sources).map(note => ({
              sectionId: note.sectionId,
              claims: [{ text: `Evidence for ${note.section}.`, sourceIds: note.sources.map(source => source.id) }],
            }))
            if (crossSectionCitation) sections[0].claims[0].sourceIds = [sections.at(-1).claims[0].sourceIds.at(-1)]
            reply = ['structured_output', { sections }]
          }
        } else {
          const heading = headings.find(value => childPrompt.startsWith(`Research only this section: ${JSON.stringify(value)}`))
          assert.ok(heading)
          assert.match(childPrompt, /Aim for 1800 characters or fewer\./u)
          assert.deepEqual([...toolNames].sort(), ['custom_search_tool', 'structured_output', 'web_fetch'])
          if (!calls.includes('custom_search_tool')) reply = ['custom_search_tool', { query: heading }]
          else if (!calls.includes('web_fetch')) reply = ['web_fetch', { url: shared }]
          else {
            const searchResults = messages.find(message => message.role === 'tool'
              && message.content.some(block => block.type === 'text' && block.text.includes('sourceId')))
            assert.ok(searchResults, 'Search results did not expose source IDs')
            const content = searchResults.content.find(block => block.type === 'text').text
            const results = JSON.parse(content.slice(content.indexOf('\n') + 1))
            assert.deepEqual(results.map(row => row.link), [`${shared}#${heading.toLowerCase()}`, `${linkFor(heading)}?release=v3.3%2Bdoc#design`])
            reply = ['structured_output', {
              summary: (`Summary for ${heading} based on ${results.map(row => row.sourceId).join(' and ')}.`)
                .padEnd(heading === headings[0] ? 2500 : 0, '.'),
              sourceIds: invalidReference && heading === headings[0] ? ['R2S1'] : results.map(row => row.sourceId),
            }]
          }
        }
      } else if (parallel && !calls.includes('deep_research')) {
        reply = ['deep_research', { question }]
      } else if (!parallel && !calls.includes('custom_search_tool')) {
        reply = ['custom_search_tool', { query: question }]
      } else if (!parallel && toolNames.has('web_fetch') && (repeatFetch || !calls.includes('web_fetch'))) {
        reply = ['web_fetch', { url: shared }]
      }
      if (reply) {
        const [name, args] = reply
        yield { type: 'block-start', index: 0, blockType: 'tool-call' }
        yield { type: 'block-end', index: 0, block: { type: 'tool-call', id: `fixture-${name}-${calls.length}`, name, arguments: JSON.stringify(args) } }
      } else {
        const text = `# Report\n## References\n1. <${shared}>`
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      }
      yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 } }
      yield { type: 'finish', reason: { kind: reply ? 'tool-calls' : 'stop' } }
    }
  }
  ctx.effect(() => ctx.llm.registerAdapter([name], new ResearchAdapter()).dispose)
}
