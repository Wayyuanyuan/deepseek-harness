/** Run the single-Agent and parallel research comparison on the same Web profile. */
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { runResearchTurn } from './web-turn.js'
import { summarizeResearch } from './evaluation-results.js'

const usage = 'Usage: node deep-research-plugin/evaluate.js <new output directory>'
const [destination, ...extra] = process.argv.slice(2)
if (destination === '--help') {
  console.log(usage)
  process.exit(0)
}
if (!destination || extra.length) throw new Error(usage)

const profile = process.env.DSH_EVAL_WEB_PROFILE ?? 'custom-search'
const { DSH_EVAL_MAIN_PROVIDER: provider, DSH_EVAL_MAIN_MODEL: model } = process.env
if (Boolean(provider) !== Boolean(model)) throw new Error('Set both DSH_EVAL_MAIN_PROVIDER and DSH_EVAL_MAIN_MODEL to override the profile route.')
const route = provider ? { provider, model } : undefined
const question = 'Compare etcd and Consul. Use exactly these three section headings verbatim: Replication, Consistency, Recovery. Each heading must be just that one word. For each section, verify one distinction using etcd.io/docs or developer.hashicorp.com/consul/docs. Return short Markdown with numbered citations and reference links.'
const variants = [
  { name: 'single', method: 'Research directly with custom_search_tool and web_fetch. Search for the three topics and read relevant sources. Never fetch the same URL twice. If a fetch fails, use the other evidence. Then stop searching and write the report yourself.' },
  { name: 'parallel', method: 'Call deep_research exactly once with the question below. Present the tool report with its references.' },
]
const directory = resolve(destination)
const signal = new AbortController()
const interrupt = () => signal.abort(new Error('Research comparison interrupted'))
await mkdir(directory)
process.once('SIGINT', interrupt)
const results = []
try {
  for (const { name, method } of variants) {
    signal.signal.throwIfAborted()
    const parallel = name === 'parallel'
    try {
      const run = await runResearchTurn({ profile, directory: join(directory, name), route, parallel, budgeted: true,
        prompt: `${method}\n\n${question}`, signal: signal.signal })
      const { markdown, answer, trace, ...metrics } = await summarizeResearch(run, parallel)
      await writeFile(join(directory, `${name}.md`), markdown + '\n')
      if (parallel) await writeFile(join(directory, 'parallel-events.jsonl'), trace.map(row => JSON.stringify(row)).join('\n') + '\n')
      results.push({ name, ...metrics, answer })
      console.log(`${name}: ${metrics.finish.kind}, ${metrics.elapsedMs} ms, path=${metrics.pathVerified}, ${metrics.citations.length} references`)
    } catch (error) {
      results.push({ name, error: error.message })
      console.error(`${name}: ${error.message}`)
    }
  }
} finally {
  process.removeListener('SIGINT', interrupt)
  const [single, parallel] = results
  const comparable = Boolean(single?.model?.provider && single.model.id
    && single.model.provider === parallel?.model?.provider && single.model.id === parallel.model.id)
  await writeFile(join(directory, 'report.json'), JSON.stringify({ profile, question, comparable, variants: results }, null, 2) + '\n', { flag: 'wx' })
  console.log(`Report: ${join(directory, 'report.json')}`)
  if (!comparable || results.some(row => row.error || row.finish.kind !== 'completed' || !row.pathVerified
    || row.usage.calls === 0 || row.usage.calls !== row.usage.meteredCalls || row.citations.length === 0)
    || parallel?.checks?.headings.length !== 3) process.exitCode = 1
}
