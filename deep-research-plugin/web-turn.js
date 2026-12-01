/** Run one isolated research turn through the shipped Web profile and its authenticated Remote interface. */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../apps/cli/lib/bin.js', import.meta.url))
const researchPatch = fileURLToPath(new URL('./cordis.patch.yml', import.meta.url))
const budgetPlugin = new URL('./benchmark-budget.js', import.meta.url).href
const tracePrefix = '[deep-research] '

async function waitFor(read, description, signal) {
  try {
    while (true) {
      signal.throwIfAborted()
      const value = await read()
      if (value !== undefined) return value
      await delay(40, undefined, { signal })
    }
  } catch (error) {
    if (signal.aborted) throw new Error(`Stopped waiting for ${description}: ${signal.reason.message}`, { cause: error })
    throw error
  }
}

/** Read complete lines from the requested Session generations.
 * @param {string} directory - The private plain JSONL persistence root.
 * @param {string[]} ids - Parent and research child session IDs.
 * @returns {Promise<Map<string, object[]>>} Complete JSONL rows keyed by session ID.
 */
export async function researchSessions(directory, ids) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter(entry => entry.isFile() && /^session\.v\d+\.jsonl$/u.test(entry.name)
    && ids.includes(basename(entry.parentPath)))
  return new Map(await Promise.all(files.map(async file => {
    const text = await readFile(join(file.parentPath, file.name), 'utf8')
    const rows = text.slice(0, text.lastIndexOf('\n') + 1).split('\n').filter(Boolean).map(line => JSON.parse(line))
    return [basename(file.parentPath), rows]
  })))
}

async function connect(launchUrl, signal) {
  const login = await fetch(launchUrl, { redirect: 'manual', signal })
  const cookie = login.headers.get('set-cookie')?.split(';', 1)[0]
  if (login.status !== 303 || !cookie) throw new Error(`Web session authentication failed with HTTP ${login.status}`)
  const { origin } = new URL(launchUrl)
  return async (method, request) => {
    const response = await fetch(`${origin}/api/${method}`, {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' }, signal,
      body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload: { args: { request } } }),
    })
    if (!response.ok) throw new Error(`${method} returned HTTP ${response.status}`)
    const { result } = await response.json()
    if (!result.ok) throw new Error(`${method}: ${result.error.code}: ${result.error.message}`)
    return result.value
  }
}

/** Launch one Web subprocess on an ephemeral port, submit a turn, and reap the process.
 * @param {object} options - Profile, new evidence directory, prompt, and optional fixture overrides.
 * @returns {Promise<object>} Terminal outcome, duration, Session root and B3 trace.
 */
export async function runResearchTurn({ profile, directory, prompt, parallel, route, patches = [], env = {}, signal, budgeted = false }) {
  await mkdir(directory)
  const cwd = await realpath(directory)
  const sessions = join(cwd, 'sessions')
  const patch = join(cwd, 'benchmark.patch.yml')
  await writeFile(patch, JSON.stringify([
    { id: 'session-log-deepseek', disabled: true },
    { id: 'session-persistence-jsonl', config: { root: sessions, compression: 'none' } },
    ...(budgeted ? [{ insert: [{ id: 'research-benchmark-budget', name: budgetPlugin, config: { parallel } }] }] : []),
  ]))
  const overlays = [...patches, ...(parallel ? [researchPatch] : []), patch]
  const stopped = new AbortController()
  let diagnostic = ''
  const child = spawn(process.execPath, [cli, '--profile', profile, ...overlays.flatMap(path => ['--patch', path]),
    '--host', '127.0.0.1', '--port', '0', '--no-open'], {
    cwd, env: { ...process.env, ...env, DSH_TELEMETRY_DISABLED: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const closed = new Promise(resolve => child.once('close', (code, exitSignal) => {
    stopped.abort(new Error(`DSH Web exited (${code ?? exitSignal}): ${diagnostic.trim()}`))
    resolve()
  }))
  child.once('error', error => stopped.abort(error))
  const lifetime = AbortSignal.any([stopped.signal, ...(signal ? [signal] : [])])
  const trace = []
  let launchUrl
  createInterface({ input: child.stdout }).on('line', line => {
    launchUrl ??= /^dsh web: (http:\/\/127\.0\.0\.1:\d+\S*)/u.exec(line)?.[1]
  })
  createInterface({ input: child.stderr }).on('line', line => {
    if (line.startsWith(tracePrefix)) trace.push(JSON.parse(line.slice(tracePrefix.length)))
    else diagnostic = `${diagnostic}\n${line.replace(/([?&]token=)[^\s&]+/gu, '$1[redacted]')}`.slice(-1600)
  })
  try {
    const startup = AbortSignal.any([lifetime, AbortSignal.timeout(45_000)])
    const url = await waitFor(() => launchUrl, 'Web startup', startup)
    const rpc = await connect(url, AbortSignal.any([lifetime, AbortSignal.timeout(30_000)]))
    const created = await rpc('session/create', { cwd, agentPreset: 'standard' })
    if (created.agentPreset !== 'standard') throw new Error('The benchmark session did not select the standard preset')
    const { sessionId } = created
    if (route) await rpc('session/selectModel', { sessionId, ...route })
    const started = performance.now()
    await rpc('session/prompt', { sessionId, mode: 'queue', requestId: randomUUID(), content: [{ type: 'text', text: prompt }] })
    const terminal = await waitFor(async () => {
      const rows = (await researchSessions(sessions, [sessionId])).get(sessionId)
      return rows?.find(row => row.type === 'turn/end')
    }, 'the research turn to finish', AbortSignal.any([lifetime, AbortSignal.timeout(360_000)]))
    return { sessionId, elapsedMs: Math.round(performance.now() - started), terminal, sessions, trace }
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill()
    await closed
  }
}
