/** Verify a recorded Web search turn against its terminal and Session logs. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { zstdDecompressSync } from 'node:zlib'

const usage = 'Usage: node custom-search-plugin/verify-turn.js <terminal log> <session JSONL or .zstd> [new report.json]'
const prefix = '[turn-log] '

function parseLines(text) {
  return text.split(/\r?\n/u).filter(line => line.trim()).map(line => JSON.parse(line))
}

function textOf(blocks) {
  return (blocks ?? []).filter(block => block.type === 'text').map(block => block.text).join('\n')
}

function searchSources(message) {
  const text = textOf(message.content)
  const newline = text.indexOf('\n')
  if (newline === -1) return []
  let sources
  try {
    sources = JSON.parse(text.slice(newline + 1))
  } catch (error) {
    if (error instanceof SyntaxError) return []
    throw error
  }
  if (!Array.isArray(sources) || sources.length !== 3 || sources.some(source =>
    !source || !['title', 'link', 'summary'].every(key => typeof source[key] === 'string' && source[key].trim())
      || !/^https?:\/\//iu.test(source.link))) return []
  return sources
}

function searchTurn(log, events) {
  for (const [index, call] of log.entries()) {
    if (call.type !== 'tool/call' || call.tool !== 'custom_search_tool' || !call.callId) continue
    const sameTurn = row => row.turn === call.turn
    const start = log.slice(0, index).findLast(row => sameTurn(row) && row.type === 'turn/start')
    const preStep = log.slice(0, index).findLast(row => sameTurn(row) && row.type === 'agent/pre-step' && row.step === call.step)
    const step = log.slice(0, index).findLast(row => sameTurn(row) && row.type === 'step/start' && row.step === call.step)
    const execute = log.slice(index + 1).find(row => sameTurn(row) && row.type === 'tools/execute' && row.callId === call.callId)
    const returned = log.slice(index + 1).find(row => sameTurn(row) && row.type === 'tool/result' && row.callId === call.callId)
    const end = log.slice(index + 1).find(row => sameTurn(row) && row.type === 'turn/end' && row.reason === 'completed')
    const sequence = [start, preStep, step, call, execute, returned, end]
    if (!sequence.every((row, i) => row && (i === 0 || row.line > sequence[i - 1].line)) || returned.isError !== false) continue

    const durableCall = events.find(row => row.seq === call.seq && row.type === 'tool/call')
    if (durableCall?.data.name !== call.tool || durableCall.data.callId !== call.callId || durableCall.data.turn !== call.turn) continue
    const turn = events.filter(row => row.seq > start.seq && row.seq < end.seq)
    const message = turn.find(row => row.seq === returned.seq && row.type === 'tool/result')?.data.message
    if (!message || message.isError || message.toolCallId !== call.callId) continue
    const sources = searchSources(message)
    const query = textOf(turn.find(row => row.type === 'user/message' && row.data.source?.kind === 'user')?.data.content)
    const answer = textOf(turn.findLast(row => row.type === 'assistant/message' && row.seq > returned.seq)?.data.message.content)
    if (!query || !answer || !sources.some(source => answer.includes(source.link))) continue
    return { sessionId: call.sessionId, turn: call.turn, query, sources, answer, sequence }
  }
  assert.fail('No completed turn links custom_search_tool, three complete results and an answer citing one of those results')
}

const [terminalPath, sessionPath, reportPath, ...extra] = process.argv.slice(2)
if (terminalPath === '--help') {
  console.log(usage)
} else {
  assert.ok(terminalPath && sessionPath && extra.length === 0, usage)
  const [terminal, bytes] = await Promise.all([readFile(terminalPath, 'utf8'), readFile(sessionPath)])
  const session = sessionPath.endsWith('.zstd') ? zstdDecompressSync(bytes) : bytes
  const [header, ...events] = parseLines(session.toString('utf8'))
  assert.ok(header?.type === 'session' && header.id, 'The Session log must start with a session header')
  const logs = terminal.split(/\r?\n/u).filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length)))
  const result = searchTurn(logs.filter(row => row.sessionId === header.id), events)
  if (reportPath) await writeFile(reportPath, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(`A passed for ${result.sessionId} turn ${result.turn}`)
}
