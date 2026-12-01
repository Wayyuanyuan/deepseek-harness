/** Score observed research paths and account for model usage without counting uncaptured calls as zero. */
import { researchSessions } from './web-turn.js'

const search = 'custom_search_tool'
const fetch = 'web_fetch'

function messageText(event) {
  return event?.data.message.content.filter(block => block.type === 'text').map(block => block.text).join('\n') ?? ''
}

function usage(rows) {
  const calls = rows.filter(row => row.type === 'assistant/message' || row.type === 'assistant/attempt').map(({ data }) =>
    data.usage ?? data.stream?.findLast(record => record.type === 'chunk' && record.chunk.type === 'usage')?.chunk.usage)
  const measured = calls.filter(Boolean)
  return {
    calls: calls.length, meteredCalls: measured.length,
    inputTokens: measured.reduce((sum, row) => sum + row.inputTokens + (row.cacheReadTokens ?? 0) + (row.cacheWriteTokens ?? 0), 0),
    outputTokens: measured.reduce((sum, row) => sum + row.outputTokens, 0),
  }
}

function normalizedUrl(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return undefined
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined
  url.hash = ''
  return url.href
}

function referencesFrom(markdown, reads) {
  const urls = new Set(Array.from(markdown.matchAll(/https?:\/\/[^\s<>()[\]"，。；]+/gu), match =>
    normalizedUrl(match[0].replace(/[.,;]+$/u, ''))).filter(Boolean))
  return [...urls].map(url => {
    const matching = reads.filter(read => read.url === url || read.requestedUrl === url)
    const ok = matching.find(read => read.status >= 200 && read.status < 300)
    const last = ok ?? matching.at(-1)
    return { url, reachability: ok ? 'reachable' : last ? 'fetch-failed' : 'unchecked', status: last?.status ?? null }
  })
}

function toolsFor(rows) {
  const results = new Map(rows.filter(row => row.type === 'tool/result').map(row => [row.data.message.toolCallId, row]))
  return rows.filter(row => row.type === 'tool/call').map(({ data }) => ({ data, result: results.get(data.callId) }))
}

function readsFrom(calls) {
  return calls.filter(call => call.data.name === fetch && call.result).map(({ data, result }) => {
    let requestedUrl
    try {
      requestedUrl = normalizedUrl(JSON.parse(data.arguments)?.url)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
    return { requestedUrl, url: normalizedUrl(result.data.meta?.url), status: result.data.meta?.statusCode ?? null }
  })
}

function parallelChecks(trace) {
  const plan = trace.find(row => row.event === 'plan')
  const starts = trace.filter(row => row.event === 'child-start' && row.phase === 'research')
  const firstEnd = trace.findIndex(row => row.event === 'child-end' && row.phase === 'research')
  const searched = new Set(trace.filter(row => row.event === 'search' && row.succeeded && row.sourceCount > 0).map(row => row.childId))
  const read = new Set(trace.filter(row => row.event === 'read' && row.status >= 200 && row.status < 300).map(row => row.childId))
  const report = trace.find(row => row.event === 'report')
  const writer = trace.findIndex(row => row.event === 'child-start' && row.phase === 'writer')
  const lastResearch = trace.findLastIndex(row => row.event === 'child-end' && row.phase === 'research')
  return {
    headings: plan?.sections ?? [], workers: starts.length, searchedWorkers: searched.size, readingWorkers: read.size,
    distinctWorkers: starts.length >= 3 && starts.length <= 5 && starts.length === plan?.sections.length
      && plan.sections.every(section => starts.filter(row => row.section === section).length === 1)
      && new Set(starts.map(row => row.childId)).size === starts.length,
    overlapped: firstEnd !== -1 && starts.filter(row => trace.indexOf(row) < firstEnd).length >= 2,
    allResearched: starts.length > 0 && starts.every(row => searched.has(row.childId) && read.has(row.childId)),
    writerAfterResearch: lastResearch !== -1 && writer > lastResearch,
    complete: report?.failedSections === 0,
  }
}

/** Summarize one measured run from its durable tool and model events.
 * @param {object} run - Result of the Web research driver.
 * @param {boolean} parallel - Whether the B3 tool should own this run.
 * @returns {Promise<object>} Observed path, final report, usage and citations.
 */
export async function summarizeResearch(run, parallel) {
  const trace = run.trace.filter(row => row.sessionId === run.sessionId)
  const children = trace.filter(row => row.event === 'child-end')
  const sessions = await researchSessions(run.sessions, [run.sessionId, ...children.map(row => row.childId)])
  const parent = sessions.get(run.sessionId) ?? []
  const rootUsage = usage(parent)
  const totals = [rootUsage, ...children].reduce((total, row) => {
    for (const key of ['calls', 'meteredCalls', 'inputTokens', 'outputTokens']) total[key] += row[key] ?? 0
    return total
  }, { calls: 0, meteredCalls: 0, inputTokens: 0, outputTokens: 0 })
  const rootCalls = toolsFor(parent)
  const research = rootCalls.filter(call => call.data.name === 'deep_research')
  const nativeCall = name => rootCalls.some(call => call.data.name === name && call.result && !call.result.data.message.isError)
  const answer = messageText(parent.findLast(row => row.type === 'assistant/message' && row.data.turn === run.terminal.data.turn))
  const markdown = parallel ? messageText(research[0]?.result) : answer
  const citations = referencesFrom(markdown, readsFrom([...sessions.values()].flatMap(toolsFor)))
  const nativeRead = !parallel && readsFrom(rootCalls).some(row => row.status >= 200 && row.status < 300)
  const checks = parallel ? parallelChecks(trace) : null
  const route = parent.find(row => row.type === 'request/context')?.data
  const statuses = rootCalls.map(({ data, result }) => ({
    name: data.name, ok: Boolean(result && !result.data.message.isError),
    ...(result?.data.message.isError ? { error: result.data.error?.reason ?? messageText(result) } : {}),
  }))
  return {
    model: { provider: route?.provider ?? null, id: route?.model ?? null },
    elapsedMs: run.elapsedMs, finish: run.terminal.data.reason,
    pathVerified: parallel
      ? research.length === 1 && research[0].result?.data.message.isError === false && /(?:^|\n)## References\n/u.test(markdown)
        && checks.distinctWorkers && checks.overlapped && checks.allResearched && checks.writerAfterResearch && checks.complete
      : nativeCall(search) && nativeRead && !rootCalls.some(call => /^(?:deep_research|subagent(?:_|$))/u.test(call.data.name)),
    checks, toolCalls: statuses, usage: { ...totals, totalTokens: totals.inputTokens + totals.outputTokens },
    citations, markdown, answer, trace,
  }
}
