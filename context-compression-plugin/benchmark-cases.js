/** Loads the fixed diagnostic suite or a passage-retrieval subset of LongBench. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { cases } from './cases.js'

const seed = '20261201'
const task = 'passage_retrieval_en'
const retainedHead = 4096
const retainedTail = 1024
const perPosition = 4
const digest = text => createHash('sha256').update(text).digest('hex')
/** Prompt prefix reserved for the public matrix's controlled tool reads. */
export const matrixReadPrompt = 'Read LongBench case '
/**
 * @param {number} index - Zero-based call position in the controlled batch.
 * @returns {string} The durable tool call ID used to identify the batch in the report.
 */
export const matrixCallId = index => `call_dsh_matrix_read_${index + 1}`

function locatePassage(context, answer) {
  const labels = [...context.matchAll(/^(Paragraph \d+):/gmu)]
  const index = labels.findIndex(match => match[1] === answer)
  if (index === -1) return undefined
  const start = labels[index].index
  const end = labels[index + 1]?.index ?? context.length
  const tail = context.length - retainedTail
  if (end <= retainedHead) return { position: 'head', start, end }
  if (start >= tail) return { position: 'tail', start, end }
  if (start >= retainedHead && end <= tail) return { position: 'middle', start, end }
  return undefined
}

/**
 * Selects four public passages per position, outside the truncation cut points.
 * @param {string | undefined} path - Published LongBench English passage retrieval JSONL.
 * @param {boolean} repeatPerPosition - Assign two reads to the shortest selected record in each position.
 * @returns {{ cases: object[], dataset?: object }} Paired inputs and optional public sample metadata.
 */
export function loadBenchmarkCases(path = process.env.DSH_EVAL_LONGBENCH_JSONL, repeatPerPosition = false) {
  if (!path) return { cases }
  const payload = readFileSync(path, 'utf8')
  const groups = { head: [], middle: [], tail: [] }
  const ids = new Set()
  for (const line of payload.split(/\r?\n/u).filter(Boolean)) {
    const row = JSON.parse(line)
    const answer = row.answers?.[0]
    if (row.dataset !== task || typeof row._id !== 'string' || !row._id || ids.has(row._id)
      || typeof row.input !== 'string' || !row.input.trim() || typeof row.context !== 'string'
      || row.answers?.length !== 1 || typeof answer !== 'string' || !/^Paragraph \d+$/u.test(answer)) {
      throw new Error('Expected the published LongBench passage_retrieval_en rows.')
    }
    ids.add(row._id)
    if (row.context.length <= 8192 || row.context.length > 80000) continue
    const location = locatePassage(row.context, answer)
    if (!location) continue
    const { position, start, end } = location
    groups[position].push({
      sourceId: row._id, placement: position, question: row.input, context: row.context,
      answer, evidence: row.context.slice(start, end).trimEnd(), location: { start, end }, calls: 1,
      order: digest(seed + ':' + row._id),
    })
  }
  const selected = Object.entries(groups).map(([position, group]) => {
    if (group.length < perPosition) throw new Error(`Expected at least ${perPosition} LongBench passages at ${position}.`)
    const sample = group.sort((left, right) => left.order.localeCompare(right.order)).slice(0, perPosition)
    if (repeatPerPosition) {
      const shortest = sample.reduce((first, next) => first.context.length <= next.context.length ? first : next)
      shortest.calls = 2
    }
    return sample
  })
  const ordered = selected[0].flatMap((_, index) => selected.map(group => group[index]))
  return {
    cases: ordered.map(({ order, ...sample }, index) => ({ id: `lb-${String(index + 1).padStart(2, '0')}`, ...sample })),
    dataset: {
      name: 'LongBench', task, split: 'test', seed, sha256: digest(payload),
      url: 'https://huggingface.co/datasets/zai-org/LongBench',
      considered: ids.size, perPosition, retainedHead, retainedTail,
    },
  }
}
