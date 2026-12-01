/** Credential-free checks through the built DSH SDK profile. */
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { DeepSeekHarness } from '../../packages/sdk/client/lib/index.js'
import { loadBenchmarkCases } from '../../context-compression-plugin/benchmark-cases.js'
import { duplicatePrefix, strategyNames } from '../../context-compression-plugin/strategies.js'
import { caption, sources, summary } from './runtime-fixture.js'

const local = path => fileURLToPath(new URL(path, import.meta.url))

async function scenario(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dsh-assignment-')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }))
  const start = async (home, entries, { patches = [], env = {}, checkpointTurn, fork, compressionCaseId, traceName = home } = {}) => {
    const trace = join(root, `${traceName}-requests.jsonl`)
    const patchPath = join(root, `${home}.patch.yml`)
    await writeFile(patchPath, JSON.stringify([
      { id: 'session-log-deepseek', disabled: true },
      { id: 'time-context', disabled: true },
      { id: 'session-persistence-jsonl', config: { root: join(root, home, 'sessions'), compression: 'none' } },
      { id: 'web', config: { searchProvider: 'assignment-fixture' } },
      { insert: [{ id: 'assignment-acceptance-fixture', name: local('./runtime-fixture.js'),
        config: { trace, checkpointTurn, fork, compressionCaseId } }, ...entries] },
    ]))
    const harness = new DeepSeekHarness({
      dshBin: local('../../apps/cli/lib/bin.js'), profile: 'sdk', dshHome: join(root, home), cwd: root, processCwd: root,
      provider: 'assignment-fixture', model: 'main', maxTokens: 512, patches: [...patches, patchPath],
      env: { ...process.env, DSH_TELEMETRY_DISABLED: '1', ...env },
      initializeTimeoutMs: 30_000, requestTimeoutMs: 30_000,
    })
    return { harness, trace }
  }
  return { root, start }
}

async function records(path) {
  return (await readFile(path, 'utf8')).trim().split(/\r?\n/u).map(line => JSON.parse(line))
}

async function completed(session, input) {
  const result = await session.run(input)
  const end = result.events.findLast(event => event.type === 'turn/end')
  assert.equal(result.finishReason, 'completed', JSON.stringify(end?.data.reason))
  return result
}

async function checkpoint(trace, id) {
  const deadline = performance.now() + 10_000
  while (performance.now() < deadline) {
    const saved = (await records(trace)).find(row => row.type === 'checkpoint' && row.sessionId === id)
    if (saved) {
      assert.equal(saved.error, undefined)
      return saved
    }
    await delay(30)
  }
  assert.fail(`Session ${id} did not publish its durable checkpoint`)
}

async function copyCheckpoint(root, id) {
  const from = join(root, 'live', 'sessions')
  const logs = (await readdir(from, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()
    && basename(entry.parentPath) === id && /^session\.v\d+\.jsonl$/u.test(entry.name))
  assert.equal(logs.length, 1, `Expected one saved JSONL generation for ${id}`)
  const source = join(logs[0].parentPath, logs[0].name)
  const target = join(root, 'restart', 'sessions', relative(from, source))
  await mkdir(dirname(target), { recursive: true })
  await copyFile(source, target)
}

test('A: the registered search tool returns three ranked sources to the model', { timeout: 90_000 }, async t => {
  const { start } = await scenario(t)
  const { harness, trace } = await start('search', [{ id: 'custom-search-tool', name: local('../../custom-search-plugin/index.js') }])
  await using runtime = harness
  const result = await completed(runtime.session(), 'Search for recent releases.')
  const call = result.events.find(event => event.type === 'tool/call' && event.data.name === 'custom_search_tool')
  assert.ok(call, 'The model did not call custom_search_tool')
  const returned = result.events.find(event => event.type === 'tool/result' && event.data.message.toolCallId === call.data.callId)
  assert.equal(returned?.data.message.isError, false, JSON.stringify(returned?.data.message.content))
  const toolText = returned.data.message.content.find(block => block.type === 'text').text
  assert.deepEqual(JSON.parse(toolText.split('\n').at(-1)), sources.slice(0, 3).map(({ url, ...source }) => ({ ...source, link: url })))
  assert.match(result.finalResponse, /https:\/\/example\.test\/release-1/u)
  assert.deepEqual((await records(trace)).filter(row => row.type === 'search'), [{ type: 'search', query: 'recent releases', maxResults: 3 }])
})

test('B1: the first turn stores the caption and both resume and fork reuse it', { timeout: 90_000 }, async t => {
  const { start } = await scenario(t)
  const entries = [{ id: 'image-preprocess', name: local('../../image-preprocess-plugin/index.js'), config: {
    provider: 'assignment-fixture', model: 'vision',
  } }]
  const original = await start('image', entries, { checkpointTurn: 1, fork: true })
  const image = await readFile(local('../../image-preprocess-plugin/cases/case-01.png'), 'base64')
  const session = original.harness.session()
  let childId
  {
    await using runtime = original.harness
    const first = await completed(session, [{ type: 'text', text: 'Read the order reference.' }, { type: 'image', data: image, mimeType: 'image/png' }])
    assert.equal(first.finalResponse, caption)
    const saved = first.events.find(event => event.type === 'user/message' && event.data.content.some(block => block.text?.includes(caption)))
    assert.ok(saved, 'The generated caption is missing from user/message')
    assert.ok(saved.data.content.every(block => block.type !== 'image'))
    const requests = (await records(original.trace)).filter(row => row.type === 'model' && row.sessionId === session.id)
    assert.deepEqual(requests.map(row => [row.purpose, row.model, row.messages.flatMap(message => message.content).filter(block => block.type === 'image').length]), [
      ['image-preprocess', 'vision', 1], [undefined, 'main', 0],
    ])
    assert.ok(JSON.stringify(requests[1].messages).includes(caption), 'Main request omitted the generated caption')
    childId = (await checkpoint(original.trace, session.id)).childId
    assert.match(childId, /^session-/u)
    assert.notEqual(childId, session.id)
  }
  const restarted = await start('image', entries, { traceName: 'image-resumed' })
  await using runtime = restarted.harness
  for (const id of [session.id, childId]) {
    const followup = await completed(await runtime.resumeSession(id), 'Repeat the order reference from the prior image.')
    assert.equal(followup.finalResponse, caption)
  }
  const followupRequests = await records(restarted.trace)
  assert.deepEqual(followupRequests.map(row => [row.sessionId, row.purpose]), [[session.id, undefined], [childId, undefined]])
  for (const request of followupRequests) {
    assert.ok(JSON.stringify(request.messages).includes(caption), `Caption missing from ${request.sessionId}`)
    assert.ok(request.messages.every(message => message.content.every(block => block.type !== 'image')))
  }
})

const resumeCase = process.env.DSH_EVAL_LONGBENCH_JSONL
  ? loadBenchmarkCases().cases.find(test => test.placement === 'middle')
  : undefined
for (const strategy of strategyNames) {
  test(`B2: ${strategy} preserves the model request after resume`, { timeout: 90_000 }, async t => {
    const { root, start } = await scenario(t)
    const patches = [local('../../context-compression-plugin/benchmark.patch.yml'), local('../../context-compression-plugin/cordis.patch.yml')]
    if (resumeCase) patches.push(local('../../context-compression-plugin/longbench.patch.yml'))
    const env = { DSH_CONTEXT_COMPRESSION: 'true', DSH_CONTEXT_STRATEGIES: strategy, DSH_CONTEXT_SUMMARY_THRESHOLD: '700' }
    const compressionCaseId = resumeCase?.id
    const live = await start('live', [], { patches, env, compressionCaseId, checkpointTurn: strategy === 'summarize-history' ? 2 : 1 })
    await using liveRuntime = live.harness
    const session = liveRuntime.session()
    const input = strategy === 'deduplicate' ? 'Load both copies of the diagnostic log.' : 'Load the diagnostic log.'
    const seed = await completed(session, input)
    const toolResults = seed.events.filter(event => event.type === 'tool/result')
    assert.ok(toolResults.some(event => event.data.message.content.some(block => block.text?.includes(resumeCase?.evidence ?? 'Authoritative'))))
    if (strategy === 'summarize-history') {
      const compacted = await completed(session, 'Use the diagnostic history.')
      assert.ok(compacted.events.some(event => event.type === 'compaction/summary'), 'No summary was persisted before the checkpoint')
    }
    await checkpoint(live.trace, session.id)
    await copyCheckpoint(root, session.id)
    const followup = 'Respond using the diagnostic history that is still available.'
    await completed(session, followup)
    const before = (await records(live.trace)).filter(row => row.type === 'model' && row.purpose === undefined).at(-1)
    const restarted = await start('restart', [], { patches, env, compressionCaseId })
    await using resumedRuntime = restarted.harness
    await completed(await resumedRuntime.resumeSession(session.id), followup)
    const replayedRequests = await records(restarted.trace)
    assert.deepEqual(replayedRequests.map(row => [row.type, row.purpose]), [['model', undefined]], 'Resume should reuse the saved compression result')
    const [after] = replayedRequests
    assert.ok(after.messages.some(message => message.role === 'user' && message.content.some(block => block.text === followup)))
    const requestText = JSON.stringify(before.messages)
    const marker = {
      deduplicate: duplicatePrefix,
      'truncate-tool-results': '[... tool result middle pruned ...]',
      'summarize-history': summary,
    }[strategy]
    assert.ok(requestText.includes(marker), `${strategy} was not present in the live model request`)
    const fullLogs = before.messages.filter(message => message.content.some(block => block.text?.includes(resumeCase?.evidence ?? 'trace 190')))
    assert.equal(fullLogs.length, strategy === 'deduplicate' ? 1 : 0)
    // Two independent admissions mint different message ids for identical model input.
    const modelInput = request => ({ ...request, messages: request.messages.map(({ id, ...message }) => message) })
    assert.deepEqual(modelInput(after), modelInput(before))
  })
}
