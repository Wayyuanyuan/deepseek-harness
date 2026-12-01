/** Exercise B3 through the built Web profile with fixed provider responses. */
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runResearchTurn } from '../../deep-research-plugin/web-turn.js'
import { summarizeResearch } from '../../deep-research-plugin/evaluation-results.js'
import { headings, name, parentOnly, question } from './research-fixture.js'

async function fixture(t, config = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-acceptance-b3-'))
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 3 }))
  const patch = join(directory, 'fixture.patch.yml')
  const route = { provider: name, model: 'fixture-main' }
  await writeFile(patch, JSON.stringify([
    { id: 'web', config: { searchProvider: name, fetchProvider: name } },
    { id: 'agent-default-model', config: route },
    { id: 'session-title-llm', disabled: true },
    { insert: [
      { id: name, name: fileURLToPath(new URL('./research-fixture.js', import.meta.url)), config },
      { id: 'custom-search-tool', name: fileURLToPath(new URL('../../custom-search-plugin/index.js', import.meta.url)) },
    ] },
  ]))
  return async parallel => {
    const run = await runResearchTurn({ profile: 'web', directory: join(directory, parallel ? 'parallel' : 'single'),
      prompt: `${question}\n${parentOnly}`, parallel, route, patches: [patch], signal: t.signal, budgeted: true,
      env: { DSH_HOME: join(directory, 'home') } })
    return summarizeResearch(run, parallel)
  }
}

test('B3: Web compares a single Agent with overlapping isolated research workers', { timeout: 90_000 }, async t => {
  const evaluate = await fixture(t)
  const single = await evaluate(false)
  const parallel = await evaluate(true)
  for (const result of [single, parallel]) {
    assert.equal(result.finish.kind, 'completed', JSON.stringify(result.finish))
    assert.ok(result.pathVerified, JSON.stringify({ checks: result.checks, tools: result.toolCalls }))
    assert.equal(result.usage.calls, result.usage.meteredCalls)
  }
  assert.deepEqual(single.model, parallel.model)
  assert.deepEqual(single.toolCalls.map(row => row.name), ['custom_search_tool', 'web_fetch'])
  assert.deepEqual(parallel.checks.headings, headings)
  assert.equal(parallel.checks.readingWorkers, 3)
  assert.equal(parallel.citations.length, 4)
  assert.equal(parallel.citations.find(row => row.url.endsWith('/reference'))?.reachability, 'reachable')
  assert.match(parallel.markdown, /example\.test\/reference#replication/u)
  assert.match(parallel.markdown, /Evidence for Recovery\. \[1\] \[4\]/u)
  assert.match(parallel.markdown, /4\. <https:\/\/example\.test\/recovery\?release=v3\.3%2Bdoc#design>/u)
  assert.equal(single.usage.totalTokens, 36)
  assert.equal(parallel.usage.totalTokens, 156)
})

test('B3: a source ID absent from its worker search is excluded and reported as a gap', { timeout: 90_000 }, async t => {
  const evaluate = await fixture(t, { invalidReference: true })
  const result = await evaluate(true)
  assert.equal(result.finish.kind, 'completed')
  assert.ok(result.toolCalls.find(row => row.name === 'deep_research')?.ok, JSON.stringify(result.toolCalls))
  assert.equal(result.pathVerified, false)
  assert.equal(result.checks.complete, false)
  assert.ok(result.trace.some(row => row.event === 'coverage-gap' && row.section === headings[0]
    && row.code === 'DEEP_RESEARCH_UNKNOWN_SOURCE'))
  assert.match(result.markdown, /## Replication\n\nResearch worker failed\./u)
  assert.ok(!result.markdown.includes('/replication?'))
  assert.equal(result.citations.length, 3)
})

test('B3: plain-text Writer output triggers one isolated Writer retry', { timeout: 90_000 }, async t => {
  const evaluate = await fixture(t, { plainWriterReplies: 1 })
  const result = await evaluate(true)
  assert.ok(result.pathVerified, JSON.stringify(result.toolCalls))
  assert.deepEqual(result.trace.filter(row => row.event === 'child-start').map(row => row.phase),
    ['planner', 'research', 'research', 'research', 'writer', 'writer'])
  assert.equal(result.trace.filter(row => row.event === 'writer-retry').length, 1)
  assert.equal(result.usage.totalTokens, 168)
  assert.match(result.markdown, /## References/u)
})

test('B3: a second plain-text Writer answer fails without more research or retries', { timeout: 90_000 }, async t => {
  const evaluate = await fixture(t, { plainWriterReplies: 2 })
  const result = await evaluate(true)
  assert.deepEqual(result.trace.filter(row => row.event === 'child-start').map(row => row.phase),
    ['planner', 'research', 'research', 'research', 'writer', 'writer'])
  assert.equal(result.pathVerified, false)
  assert.equal(result.toolCalls.find(row => row.name === 'deep_research')?.ok, false)
  assert.match(result.toolCalls.find(row => row.name === 'deep_research')?.error ?? '', /structured report/u)
  assert.equal(result.citations.length, 0)
})

test('B3: a Writer cannot cite another section’s source for a claim', { timeout: 90_000 }, async t => {
  const evaluate = await fixture(t, { crossSectionCitation: true })
  const result = await evaluate(true)
  assert.equal(result.pathVerified, false)
  assert.equal(result.toolCalls.find(row => row.name === 'deep_research')?.ok, false)
  assert.match(result.toolCalls.find(row => row.name === 'deep_research')?.error ?? '', /own section/u)
  assert.equal(result.citations.length, 0)
})

test('B3: the single-Agent benchmark closes an exhausted fetch tool', { timeout: 90_000 }, async t => {
  const evaluate = await fixture(t, { repeatFetch: true })
  const result = await evaluate(false)
  assert.equal(result.finish.kind, 'completed')
  assert.ok(result.pathVerified)
  assert.equal(result.toolCalls.filter(row => row.name === 'web_fetch').length, 6)
  assert.equal(result.usage.calls, 8)
})
