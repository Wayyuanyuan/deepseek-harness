/** Runs matched image cases through native and preprocessed SDK profiles. */
import { readFile, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { DeepSeekHarness } from '../packages/sdk/client/lib/index.js'
import { incompleteUsage, readImageCases, summarizeVariant } from './evaluation-results.js'

const [manifestPath, outputPath] = process.argv.slice(2)
const { DSH_EVAL_MAIN_PROVIDER: provider, DSH_EVAL_MAIN_MODEL: model } = process.env
if (!manifestPath || !outputPath || !provider || !model) {
  throw new Error('Set DSH_EVAL_MAIN_PROVIDER and DSH_EVAL_MAIN_MODEL, then pass the case manifest and report path.')
}

const cases = await Promise.all((await readImageCases(manifestPath)).map(async ({ id, imagePath, mimeType, prompt, answers, difficulty }) => {
  const data = await readFile(imagePath, 'base64')
  return { id, answers, difficulty, input: [
    { type: 'text', text: prompt },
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

try {
  for (const { harness } of variants) await harness.start()
  for (const [index, test] of cases.entries()) {
    for (const variant of index % 2 === 0 ? variants : [...variants].reverse()) {
      const session = variant.harness.session()
      const started = performance.now()
      const row = { id: test.id, sessionId: session.id, answers: test.answers, difficulty: test.difficulty }
      try {
        const result = await session.run(test.input)
        variant.rows.push({
          ...row, elapsedMs: Math.round(performance.now() - started), finish: result.finishReason, answer: result.finalResponse,
        })
      } catch (error) {
        variant.rows.push({ ...row, elapsedMs: Math.round(performance.now() - started), finish: 'error', error: error.name })
      }
      console.error(`Completed ${variant.name} case ${test.id}`)
    }
  }
} finally {
  const shutdown = await Promise.allSettled(variants.map(({ harness }) => harness.close()))
  for (const result of shutdown) if (result.status === 'rejected') {
    console.error(`SDK shutdown failed: ${result.reason.name}`)
    process.exitCode = 1
  }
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
  report.variants.push(summarizeVariant(name, rows, records))
}
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
console.log(`Wrote ${outputPath}`)
const missingUsage = incompleteUsage(report.variants)
if (missingUsage.length) {
  console.error(`Incomplete token usage in ${missingUsage.join(', ')}. Check the model providers and rerun the comparison.`)
  process.exitCode = 1
}
if (report.variants.some(variant => variant.verifiedPaths !== cases.length || variant.failures > 0)) process.exitCode = 1
