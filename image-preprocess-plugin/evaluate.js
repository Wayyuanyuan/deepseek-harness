/** Runs matched image cases through native and preprocessed SDK profiles. */
import { readFile, mkdtemp, writeFile } from 'node:fs/promises'
import { extname, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { DeepSeekHarness } from '../packages/sdk/client/lib/index.js'

const [manifestPath, outputPath] = process.argv.slice(2)
const { DSH_EVAL_MAIN_PROVIDER: provider, DSH_EVAL_MAIN_MODEL: model } = process.env
if (!manifestPath || !outputPath || !provider || !model) {
  throw new Error('Set DSH_EVAL_MAIN_PROVIDER and DSH_EVAL_MAIN_MODEL, then pass the case manifest and report path.')
}

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
if (!Array.isArray(manifest) || manifest.length < 10 || manifest.length > 20) {
  throw new Error('The manifest must contain 10–20 image cases.')
}
const mimeTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'], ['.gif', 'image/gif'],
])
const ids = new Set()
const cases = await Promise.all(manifest.map(async ({ id, image, question, answers }) => {
  const mimeType = typeof image === 'string' ? mimeTypes.get(extname(image).toLowerCase()) : undefined
  if (typeof id !== 'string' || !id.trim() || ids.has(id) || !mimeType || typeof question !== 'string'
    || !question.trim() || !Array.isArray(answers) || !answers.length
    || answers.some(answer => typeof answer !== 'string' || !answer.trim())) {
    throw new Error('Each case requires a unique id, raster image path, question, and non-empty list of accepted answers.')
  }
  ids.add(id)
  const data = await readFile(resolve(dirname(manifestPath), image), 'base64')
  return { id, answers, input: [
    { type: 'text', text: question + '\nReply with the shortest exact answer only.' },
    { type: 'image', data, mimeType },
  ] }
}))

const directory = await mkdtemp(join(tmpdir(), 'dsh-image-eval-'))
const variants = ['native', 'plugin'].map(name => {
  const metrics = join(directory, name + '.jsonl')
  return { name, metrics, rows: [], harness: new DeepSeekHarness({
    dshHome: process.env.DSH_HOME ?? join(process.env.USERPROFILE ?? process.env.HOME ?? directory, '.dsh'),
    profile: process.env.DSH_EVAL_SDK_PROFILE ?? 'sdk',
    dshBin: fileURLToPath(new URL('../apps/cli/lib/bin.js', import.meta.url)),
    patches: [fileURLToPath(new URL(name === 'native' ? './native-metrics.patch.yml' : './cordis.patch.yml', import.meta.url))],
    env: { ...process.env, DSH_IMAGE_METRICS_FILE: metrics },
    initializeTimeoutMs: 30_000,
    requestTimeoutMs: 180_000,
    provider,
    model,
  }) }
})

function normalize(text) {
  return text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
}

function usageFor(records, stage) {
  const calls = records.filter(row => row.event === 'settled' && (stage === undefined || row.stage === stage))
  const report = { calls: calls.length, reported: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
  for (const { usage } of calls) {
    if (usage === undefined) continue
    report.reported += 1
    for (const field of ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']) report[field] += usage[field] ?? 0
  }
  return report
}

try {
  for (const { harness } of variants) await harness.start()
  for (const [index, test] of cases.entries()) {
    for (const variant of index % 2 === 0 ? variants : [...variants].reverse()) {
      const session = variant.harness.session()
      const started = performance.now()
      try {
        const result = await session.run(test.input)
        variant.rows.push({
          id: test.id, sessionId: session.id, elapsedMs: Math.round(performance.now() - started),
          finish: result.finishReason, answer: result.finalResponse, answers: test.answers,
        })
      } catch (error) {
        variant.rows.push({ id: test.id, sessionId: session.id, elapsedMs: Math.round(performance.now() - started),
          finish: 'error', error: error.name, answers: test.answers })
      }
      console.error(`Completed ${variant.name} case ${test.id}`)
    }
  }
} finally {
  const shutdown = await Promise.allSettled(variants.map(({ harness }) => harness.close()))
  for (const result of shutdown) if (result.status === 'rejected') console.error(result.reason.name)
}

const report = { main: { provider, model }, vision: null, variants: [] }
for (const { name, metrics, rows } of variants) {
  const raw = await readFile(metrics, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  const records = raw.split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line))
  if (name === 'plugin') {
    const vision = records.find(row => row.event === 'request' && row.stage === 'vision')
    if (vision) report.vision = { provider: vision.provider, model: vision.model }
  }
  for (const row of rows) {
    const matches = records.filter(record => record.sessionId === row.sessionId)
    const main = matches.filter(record => record.event === 'request' && record.stage === 'main')
    const visionCalls = matches.filter(record => record.event === 'request' && record.stage === 'vision')
    const firstMain = main[0]
    row.pathVerified = name === 'native' ? firstMain?.images === 1 && visionCalls.length === 0
      : visionCalls.length === 1 && firstMain?.images === 0 && firstMain.captions === 1
    row.correct = row.finish === 'completed' && row.answers.some(answer => normalize(answer) === normalize(row.answer))
    row.mainUsage = usageFor(matches, 'main')
    row.visionUsage = usageFor(matches, 'vision')
    row.combinedUsage = usageFor(matches)
    row.visionElapsedMs = matches.find(record => record.event === 'settled' && record.stage === 'vision')?.elapsedMs ?? null
  }
  const successful = rows.filter(row => row.finish === 'completed')
  const times = successful.map(row => row.elapsedMs).sort((a, b) => a - b)
  const percentile = fraction => times[Math.ceil(times.length * fraction) - 1] ?? null
  report.variants.push({
    name, cases: rows.length, failures: rows.length - successful.length,
    accuracy: rows.filter(row => row.correct).length / rows.length,
    verifiedPaths: rows.filter(row => row.pathVerified).length,
    p50Ms: percentile(0.5), p90Ms: percentile(0.9),
    mainUsage: usageFor(records, 'main'), visionUsage: usageFor(records, 'vision'), combinedUsage: usageFor(records), rows,
  })
}
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
console.log(`Wrote ${outputPath}`)
if (report.variants.some(variant => variant.verifiedPaths !== cases.length || variant.failures > 0)) process.exitCode = 1
