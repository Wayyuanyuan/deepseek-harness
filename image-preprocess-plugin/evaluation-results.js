/** Shared case validation and scoring for the SDK and Web image evaluations. */
import { access, readFile } from 'node:fs/promises'
import { dirname, extname, resolve } from 'node:path'

const mimeTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'], ['.gif', 'image/gif'],
])
const difficulties = ['basic', 'intermediate', 'advanced']

/** Load 10–60 raster cases and resolve their images relative to the manifest. */
export async function readImageCases(manifestPath) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (!Array.isArray(manifest) || manifest.length < 10 || manifest.length > 60) {
    throw new Error('The manifest must contain 10–60 image cases.')
  }
  const ids = new Set()
  return Promise.all(manifest.map(async ({ id, image, question, answers, difficulty }) => {
    const mimeType = typeof image === 'string' ? mimeTypes.get(extname(image).toLowerCase()) : undefined
    if (typeof id !== 'string' || !id.trim() || ids.has(id) || !mimeType || typeof question !== 'string'
      || !question.trim() || !Array.isArray(answers) || !answers.length
      || answers.some(answer => typeof answer !== 'string' || !answer.trim())) {
      throw new Error('Each case requires a unique id, raster image path, question, and non-empty list of accepted answers.')
    }
    if (difficulty !== undefined && !difficulties.includes(difficulty)) {
      throw new Error(`Invalid difficulty for ${id}. Use basic, intermediate, or advanced.`)
    }
    ids.add(id)
    const imagePath = resolve(dirname(manifestPath), image)
    await access(imagePath)
    return { id, imagePath, mimeType, answers, difficulty, prompt: question + '\nReply with the shortest exact answer only.' }
  }))
}

function normalize(text) {
  return text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
}

function usageFor(records, stage) {
  const calls = records.filter(row => row.event === 'settled' && (stage === undefined || row.stage === stage))
  const report = { calls: calls.length, reported: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0 }
  for (const { usage } of calls) {
    if (usage === undefined) continue
    report.reported += 1
    for (const field of ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'totalTokens']) report[field] += usage[field] ?? 0
  }
  return report
}

/** Score completed answers and use model-router diagnostics to verify each delivery path. */
export function summarizeVariant(name, results, records) {
  const rows = results.map(row => {
    const matches = records.filter(record => record.sessionId === row.sessionId)
    const firstMain = matches.find(record => record.event === 'request' && record.stage === 'main')
    const visionCalls = matches.filter(record => record.event === 'request' && record.stage === 'vision')
    return {
      ...row,
      pathVerified: name === 'native' ? firstMain?.images === 1 && visionCalls.length === 0
        : visionCalls.length === 1 && visionCalls[0].images === 1 && firstMain?.images === 0 && firstMain.captions === 1
          && matches.indexOf(visionCalls[0]) < matches.indexOf(firstMain),
      correct: row.finish === 'completed' && typeof row.answer === 'string' && row.answers.some(answer => normalize(answer) === normalize(row.answer)),
      mainUsage: usageFor(matches, 'main'),
      visionUsage: usageFor(matches, 'vision'),
      combinedUsage: usageFor(matches),
      visionElapsedMs: matches.find(record => record.event === 'settled' && record.stage === 'vision')?.elapsedMs ?? null,
    }
  })
  const byDifficulty = {}
  for (const difficulty of difficulties) {
    const selected = rows.filter(row => row.difficulty === difficulty)
    if (!selected.length) continue
    const sessions = new Set(selected.map(row => row.sessionId))
    byDifficulty[difficulty] = summarizeRows(selected, records.filter(record => sessions.has(record.sessionId)))
  }
  return { name, ...summarizeRows(rows, records), ...(Object.keys(byDifficulty).length ? { byDifficulty } : {}), rows }
}

function summarizeRows(rows, records) {
  const successful = rows.filter(row => row.finish === 'completed')
  const times = successful.map(row => row.elapsedMs).sort((a, b) => a - b)
  const percentile = fraction => times[Math.ceil(times.length * fraction) - 1] ?? null
  return {
    cases: rows.length, failures: rows.length - successful.length,
    accuracy: rows.length === 0 ? null : rows.filter(row => row.correct).length / rows.length,
    verifiedPaths: rows.filter(row => row.pathVerified).length,
    p50Ms: percentile(0.5), p90Ms: percentile(0.9),
    mainUsage: usageFor(records, 'main'), visionUsage: usageFor(records, 'vision'), combinedUsage: usageFor(records),
  }
}

/** Report missing usage rather than accepting a partial token comparison.
 * @param {ReturnType<typeof summarizeVariant>[]} variants - Reported comparison groups.
 * @returns {string[]} Names of groups with incomplete model usage.
 */
export function incompleteUsage(variants) {
  return variants.filter(({ mainUsage, visionUsage }) => mainUsage.calls === 0 || mainUsage.reported !== mainUsage.calls
    || visionUsage.reported !== visionUsage.calls).map(({ name }) => name)
}
