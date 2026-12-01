/** Measures the shipped pruner on matched tool-output tasks through the SDK. */
import { mkdtemp, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DeepSeekHarness } from '../packages/sdk/client/lib/index.js'
import { loadBenchmarkCases, matrixCallId, matrixReadPrompt } from './benchmark-cases.js'
import { duplicatePrefix, strategyNames } from './strategies.js'

const output = process.argv[2]
const { DSH_EVAL_MAIN_PROVIDER: provider, DSH_EVAL_MAIN_MODEL: model } = process.env
if (!output || !provider || !model) {
  throw new Error('Set DSH_EVAL_MAIN_PROVIDER and DSH_EVAL_MAIN_MODEL and pass a new report path.')
}
const matrixMode = process.env.DSH_EVAL_LONGBENCH_MATRIX
const controlledReads = matrixMode === 'full'
const { cases, dataset } = loadBenchmarkCases(undefined, controlledReads)
if (matrixMode && (matrixMode !== 'full' || !dataset)) {
  throw new Error('Set DSH_EVAL_LONGBENCH_MATRIX=full with DSH_EVAL_LONGBENCH_JSONL to run the public strategy matrix.')
}
const fullMatrix = !dataset || controlledReads
const workspace = controlledReads ? await mkdtemp(join(tmpdir(), 'dsh-b2-longbench-')) : undefined

function patch(name) {
  return fileURLToPath(new URL(name, import.meta.url))
}

function harnessFor(strategies) {
  return new DeepSeekHarness({
    cwd: workspace,
    profile: process.env.DSH_EVAL_SDK_PROFILE ?? 'sdk',
    dshHome: process.env.DSH_HOME ?? join(homedir(), '.dsh'),
    dshBin: patch('../apps/cli/lib/bin.js'),
    patches: [
      patch('./benchmark.patch.yml'),
      ...(dataset ? [patch('./longbench.patch.yml')] : []),
      patch('./cordis.patch.yml'),
    ],
    env: {
      ...process.env, DSH_CONTEXT_COMPRESSION: String(strategies.length > 0),
      DSH_CONTEXT_STRATEGIES: strategies.join(','), DSH_CONTEXT_SUMMARY_THRESHOLD: '700',
    },
    provider, model, initializeTimeoutMs: 30_000, requestTimeoutMs: 180_000,
  })
}

function usage(events) {
  return events.filter(event => ['assistant/message', 'assistant/attempt', 'compaction/summary'].includes(event.type)).map(({ data }) => {
    const counts = data.usage ?? data.stream?.findLast(record => record.type === 'chunk' && record.chunk.type === 'usage')?.chunk.usage
    if (!counts) return null
    return {
      uncachedInput: counts.inputTokens,
      totalInput: counts.inputTokens + (counts.cacheReadTokens ?? 0) + (counts.cacheWriteTokens ?? 0),
      cacheRead: counts.cacheReadTokens ?? null,
      cacheWrite: counts.cacheWriteTokens ?? null,
      output: counts.outputTokens,
    }
  })
}

function aggregate(requests) {
  const reported = requests.filter(Boolean)
  const withCacheRead = reported.filter(row => row.cacheRead !== null)
  const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0)
  const read = withCacheRead.length ? sum(withCacheRead, 'cacheRead') : null
  const measuredInput = sum(withCacheRead, 'totalInput')
  return {
    requests: requests.length, usageReported: reported.length, cacheReadReported: withCacheRead.length,
    totalInput: reported.length ? sum(reported, 'totalInput') : null,
    uncachedInput: reported.length ? sum(reported, 'uncachedInput') : null,
    cacheRead: read, cacheReadFraction: read !== null && measuredInput > 0 ? read / measuredInput : null,
  }
}

function isCorrect(answer, expected) {
  const normalize = text => text.normalize('NFKC').trim().toLowerCase()
  return normalize(answer) === normalize(expected)
}

function toolText(event) {
  return event?.data.message.content.filter(block => block.type === 'text').map(block => block.text).join('\n') ?? ''
}

async function runCase(variant, test) {
  const session = variant.harness.session()
  const evidence = test.evidence ?? `Authoritative ${test.field}: ${test.answer}`
  const callInstruction = test.calls === 1 ? 'exactly once' : 'exactly twice (two separate calls, even if the output is identical)'
  const question = test.question === undefined
    ? `What is the ${test.field}? Reply with the exact value only, or UNKNOWN if it is absent. Use the authoritative entry.`
    : `Which labeled passage matches this summary? Reply with exactly its label ("Paragraph N"), or UNKNOWN if no supplied passage matches. Summary: ${test.question}`
  const firstPrompt = controlledReads ? `${matrixReadPrompt}${test.id}. ${question}`
    : `Call read_compression_fixture ${callInstruction} with id "${test.id}". ${question}`
  const first = await session.run(firstPrompt)
  const calls = first.events.filter(event => event.type === 'tool/call' && event.data.name === 'read_compression_fixture')
  const controlledBatch = calls.length === test.calls && calls.every((event, index) => event.data.callId === matrixCallId(index))
  const ids = new Set(calls.map(event => event.data.callId))
  const results = first.events.filter(event => event.type === 'tool/result' && ids.has(event.data.message.toolCallId))
  const original = results.find(event => event.surfaceOp === 'append')
  const replacement = results.find(event => event.surfaceOp?.op === 'replace' && event.sourceEventSeqs?.includes(original?.seq))
  const settled = replacement ?? original
  const evidenceBefore = toolText(original).includes(evidence)
  const evidenceAfter = toolText(settled).includes(evidence)
  const active = new Set(variant.strategies)
  const truncated = results.filter(event => event.surfaceOp?.op === 'replace' && toolText(event).includes('[... tool result middle pruned ...]')).length
  const deduplicated = results.filter(event => event.surfaceOp?.op === 'replace' && toolText(event).startsWith(duplicatePrefix)).length
  const pathVerified = evidenceBefore && calls.length === test.calls
    && truncated >= Number(active.has('truncate-tool-results'))
    && (truncated === 0 || active.has('truncate-tool-results'))
    && deduplicated <= test.calls - 1
    && (deduplicated === 0 || active.has('deduplicate'))
    && (active.has('truncate-tool-results') || !active.has('deduplicate') || deduplicated === test.calls - 1)
    && evidenceAfter === (!active.has('truncate-tool-results') || test.placement !== 'middle')
    && (!controlledReads || (controlledBatch
      && deduplicated === (active.has('deduplicate') ? test.calls - 1 : 0)
      && truncated === (active.has('truncate-tool-results') ? test.calls - deduplicated : 0)))
  const followup = test.question === undefined
    ? `From the tool output already in this conversation, what is the ${test.field}? Reply with the exact value only, or UNKNOWN if it is absent. Do not call tools again.`
    : `Use the passage material already in this conversation, without calling any tool. ${question}`
  const warm = first.finishReason === 'completed' ? await session.run(followup) : null
  const summaries = warm?.events.filter(event => event.type === 'compaction/summary') ?? []
  const summaryStarts = warm?.events.filter(event => event.type === 'compaction/start') ?? []
  const summaryElapsedMs = summaries.reduce((total, summary) => {
    const start = summaryStarts.find(event => event.data.compactionId === summary.data.compactionId)
    return total + (start ? summary.time - start.time : 0)
  }, 0)
  const evidenceLabel = dataset ? test.answer : evidence
  const originalExcerpt = evidenceBefore ? evidenceLabel : null
  const projectedExcerpt = evidenceAfter ? evidenceLabel : toolText(settled).match(/\[\.\.\. tool result middle pruned \.\.\.\]/u)?.[0] ?? null
  return {
    id: test.id, placement: test.placement, expected: test.answer, sessionId: session.id,
    ...(dataset ? { sourceId: test.sourceId, location: test.location, expectedToolCalls: test.calls, toolCalls: calls.length } : {}),
    status: first.finishReason, answer: first.finalResponse, pathVerified,
    correct: pathVerified && first.finishReason === 'completed' && isCorrect(first.finalResponse, test.answer),
    evidenceBefore, evidenceAfter, originalExcerpt, projectedExcerpt,
    originalChars: toolText(original).length, projectedChars: toolText(settled).length,
    firstTurn: usage(controlledReads && controlledBatch ? first.events.filter(event => event.seq > calls[0].seq) : first.events),
    postTool: settled ? usage(first.events.filter(event => event.seq > settled.seq)) : [],
    warmFollowup: warm ? usage(warm.events) : [],
    warmAnswer: warm?.finalResponse,
    warmCorrect: warm?.finishReason === 'completed' && isCorrect(warm.finalResponse, test.answer),
    warmPathVerified: warm?.finishReason === 'completed' && !warm.events.some(event => event.type === 'tool/call')
      && (controlledReads ? summaries.length === Number(active.has('summarize-history'))
        : active.has('summarize-history') || summaries.length === 0),
    triggers: { deduplicate: deduplicated, 'truncate-tool-results': truncated, 'summarize-history': summaries.length },
    summaryUsage: usage(summaries), summaryElapsedMs,
  }
}

const matrix = fullMatrix ? [
  ['baseline', []], ...strategyNames.map(name => [name, [name]]),
  ...(!dataset ? [['all', strategyNames]] : []),
  ...strategyNames.map(name => [`without-${name}`, strategyNames.filter(strategy => strategy !== name)]),
  ...(dataset ? [['all', strategyNames]] : []),
] : [
  ['baseline', []], ['truncate-tool-results', ['truncate-tool-results']], ['all', strategyNames],
]
const variants = matrix.map(([name, strategies]) => ({ name, strategies, harness: harnessFor(strategies), rows: [] }))
try {
  for (const { harness } of variants) await harness.start()
  for (const [index, test] of cases.entries()) {
    const offset = index % variants.length
    for (const variant of [...variants.slice(offset), ...variants.slice(0, offset)]) {
      try {
        variant.rows.push(await runCase(variant, test))
      } catch (error) {
        variant.rows.push({ id: test.id, placement: test.placement, status: 'error', error: error.message })
      }
      console.error(`Completed ${test.id}, variant=${variant.name}`)
    }
  }
} finally {
  const shutdown = await Promise.allSettled(variants.map(({ harness }) => harness.close()))
  for (const result of shutdown) if (result.status === 'rejected') throw result.reason
}

const summaries = variants.map(({ name, strategies, rows }) => ({
  name, strategies, cases: rows.length, successRate: rows.filter(row => row.correct).length / rows.length,
  warmSuccessRate: rows.filter(row => row.warmCorrect).length / rows.length,
  failures: rows.filter(row => row.status !== 'completed').length,
  verifiedPaths: rows.filter(row => row.pathVerified).length,
  firstTurn: aggregate(rows.flatMap(row => row.firstTurn ?? [])),
  postTool: aggregate(rows.flatMap(row => row.pathVerified ? row.postTool : [])),
  warmFollowup: aggregate(rows.flatMap(row => row.warmPathVerified ? row.warmFollowup : [])),
  total: aggregate(rows.flatMap(row => [...(row.firstTurn ?? []), ...(row.warmFollowup ?? [])])),
  summaryUsage: aggregate(rows.flatMap(row => row.summaryUsage ?? [])),
  summaryElapsedMs: rows.reduce((total, row) => total + (row.summaryElapsedMs ?? 0), 0),
  triggers: Object.fromEntries(strategyNames.map(strategy => [strategy, rows.reduce((total, row) => total + (row.triggers?.[strategy] ?? 0), 0)])),
  rows,
}))
const byName = new Map(summaries.map(summary => [summary.name, summary]))
const baseline = byName.get('baseline')
const compressed = byName.get('truncate-tool-results')
const informationLoss = cases.filter(test => test.placement === 'middle').map(test => {
  const before = baseline.rows.find(row => row.id === test.id)
  const after = compressed.rows.find(row => row.id === test.id)
  return {
    id: test.id, expected: test.answer, originalEvidence: before.originalExcerpt,
    compressedEvidence: after.projectedExcerpt, baselineAnswer: before.answer, compressedAnswer: after.answer,
    verified: before.pathVerified === true && after.pathVerified === true && after.evidenceAfter === false,
  }
})
function delta(on, off) {
  const metric = (key, coverage) => on.total[key] === null || off.total[key] === null
    || on.total[coverage] !== on.total.requests || off.total[coverage] !== off.total.requests
    ? null : on.total[key] - off.total[key]
  return {
    on: on.name, off: off.name, totalInput: metric('totalInput', 'usageReported'),
    cacheRead: metric('cacheRead', 'cacheReadReported'),
    cacheReadFraction: metric('cacheReadFraction', 'cacheReadReported'),
    successRate: on.successRate - off.successRate, warmSuccessRate: on.warmSuccessRate - off.warmSuccessRate,
  }
}
const contributions = !fullMatrix ? {
  truncateOnly: delta(compressed, baseline),
  allEnabled: delta(byName.get('all'), baseline),
} : Object.fromEntries(strategyNames.map(name => [name, {
  standalone: delta(byName.get(name), baseline),
  marginal: delta(byName.get('all'), byName.get(`without-${name}`)),
}]))
const workload = controlledReads ? {
  workspace: 'empty-temporary-directory',
  readDispatch: 'fixed-tool-call-batch',
  repeatedCaseIds: cases.filter(test => test.calls > 1).map(test => test.id),
  callsPerRepeatedCase: 2,
} : undefined
await writeFile(output, JSON.stringify({ provider, model, dataset, workload, variants: summaries, contributions, informationLoss }, null, 2) + '\n', { flag: 'wx' })
console.log(`Wrote ${output}`)
const meteredVariants = dataset && fullMatrix ? summaries : [baseline, byName.get('all')]
const missingUsage = meteredVariants.filter(({ total }) => total.requests === 0
  || total.usageReported !== total.requests || total.cacheReadReported !== total.requests)
if (missingUsage.length) {
  console.error(`Incomplete input or cache-read token usage in ${missingUsage.map(({ name }) => name).join(', ')}. Check the model provider and rerun the comparison.`)
  process.exitCode = 1
}
if (summaries.some(summary => summary.failures || summary.verifiedPaths !== cases.length)
  || summaries.some(summary => summary.rows.some(row => !row.warmPathVerified))
  || (fullMatrix ? strategyNames.some(name => byName.get(name).triggers[name] === 0)
    : compressed.triggers['truncate-tool-results'] === 0 || byName.get('all').triggers['summarize-history'] === 0)
  || informationLoss.filter(row => row.verified).length < 2) process.exitCode = 1
