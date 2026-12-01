/** Run the B1 comparison through an isolated DSH Web profile and its real browser controls. */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { loadOverlayPatches } from '../packages/boot/app-boot/lib/index.js'
import { incompleteUsage, readImageCases, summarizeVariant } from './evaluation-results.js'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { limit: { type: 'string' }, 'show-browser': { type: 'boolean' }, help: { type: 'boolean' } },
})
const usage = 'Usage: node image-preprocess-plugin/evaluate-web.js <cases.json> <new output directory> [--limit N] [--show-browser]'
if (values.help) {
  console.log(usage)
  process.exit(0)
}
if (positionals.length !== 2) throw new Error(usage)

const [manifestPath, outputPath] = positionals.map(path => resolve(path))
const allCases = await readImageCases(manifestPath)
const limit = values.limit === undefined ? allCases.length : Number(values.limit)
if (!Number.isSafeInteger(limit) || limit < 1 || limit > allCases.length) {
  throw new Error(`--limit must be between 1 and ${allCases.length}.`)
}
const cases = allCases.slice(0, limit)
const home = join(outputPath, 'harness-home')
const workspace = join(outputPath, 'workspace')
const cli = fileURLToPath(new URL('../apps/cli/lib/bin.js', import.meta.url))
const picker = fileURLToPath(new URL('../apps/web/tests/pin-browse-picker.overlay.yml', import.meta.url))
const main = { provider: 'dsh-main', model: 'dsh-main', baseURL: 'http://127.0.0.1:8000/v1' }
const vision = { provider: 'dsh-vision', model: 'dsh-vision', baseURL: 'http://127.0.0.1:8001/v1' }
const maxTokens = 2048
const stop = new AbortController()

function diagnosticText(message) {
  return message.replace(/http:\/\/127\.0\.0\.1:\d+\S*/gu, '[local URL]')
}

async function waitFor(read, description, timeoutMs) {
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    stop.signal.throwIfAborted()
    const value = await read()
    if (value !== undefined) return value
    await delay(40, undefined, { signal: stop.signal })
  }
  throw new Error(`Timed out waiting for ${description}.`)
}

async function checkEndpoint({ baseURL, model }) {
  const result = await fetch(`${baseURL}/models`, { signal: AbortSignal.timeout(5000) }).catch(error => {
    throw new Error(`Cannot reach ${baseURL}/models. Check the SSH tunnel and model service.`, { cause: error })
  })
  if (!result.ok) throw new Error(`GET ${baseURL}/models returned HTTP ${result.status}.`)
  const entry = (await result.json()).data?.find(row => row.id === model)
  if (!Number.isSafeInteger(entry?.max_model_len) || entry.max_model_len <= maxTokens) {
    throw new Error(`${baseURL}/models must report a context window above ${maxTokens} tokens for ${model}.`)
  }
  return entry.max_model_len
}

function host(args) {
  return spawn(process.execPath, [cli, '--profile', 'web', ...args], {
    env: {
      ...process.env, DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1',
      DSH_B1_LOCAL_KEY: 'local-vllm',
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

async function initializeProfile() {
  const child = host(['--dump-default-config'])
  child.stdout.resume()
  child.stderr.pipe(process.stderr, { end: false })
  const [code] = await once(child, 'close')
  if (code !== 0) throw new Error('Could not initialize the isolated Web profile. Run pnpm run build first.')
  const providers = Object.fromEntries([main, vision].map(route => [route.provider, {
    api: 'openai-completions', baseURL: route.baseURL, apiKeyEnv: 'DSH_B1_LOCAL_KEY',
    models: [{ id: route.model, input: ['text', 'image'], contextWindow, maxTokens }],
  }]))
  const minimalPatch = fileURLToPath(new URL('../packages/bundle/web-app/presets/minimal.patch.yml', import.meta.url))
  const preset = loadOverlayPatches('B1 evaluator', minimalPatch).flatMap(layer => layer.insert ?? [])
    .find(entry => entry.id === 'preset-minimal')
  const imageTool = preset?.config.plugins.find(entry => entry.id === 'tool-fs')
  const shell = preset?.config.plugins.find(entry => entry.id === 'persistent-shell')
  if (!imageTool) throw new Error('The B1 evaluator could not find the filesystem tools in the minimal preset.')
  if (!shell) throw new Error('The B1 evaluator could not find the shell tools in the minimal preset.')
  // Reopening the upload adds another image to the model request on single-image endpoints.
  imageTool.config.readImage = false
  shell.disabled = true
  const patch = [
    { id: 'locale', config: { preference: 'zh-CN' } },
    { id: 'tool-working-directory', disabled: true },
    { id: 'agent-preset-registry', config: { default: 'minimal' } },
    { id: preset.id, config: preset.config },
    { id: 'agent-default-model', config: { provider: main.provider, model: main.model } },
    { id: 'llm-pi-ai', config: { providers } },
    { id: 'session-persistence-jsonl', config: { root: join(home, 'sessions'), compression: 'none' } },
    { insert: [{
      id: 'image-preprocess', name: new URL('./index.js', import.meta.url).href,
      config: { enabled: false, provider: vision.provider, model: vision.model },
    }] },
  ]
  await writeFile(join(home, 'profiles', 'web', 'cordis.patch.yml'), JSON.stringify(patch, null, 2) + '\n')
}

async function setPreprocessing(page, enabled) {
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '设置', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '设置', exact: true })
  await dialog.getByRole('button', { name: '通用设置', exact: true }).click()
  const toggle = dialog.getByRole('switch', { name: '图片预处理', exact: true })
  if (await toggle.getAttribute('aria-checked') !== String(enabled)) {
    await toggle.click()
    const save = dialog.getByRole('button', { name: '保存', exact: true })
    await save.click()
    await save.and(dialog.locator('button:disabled')).waitFor()
  }
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
}

async function openBenchmarkWorkspace(page) {
  await page.getByRole('button', { name: '添加工作区', exact: true }).click()
  const picker = page.getByRole('dialog', { name: '选择工作区目录', exact: true })
  await picker.getByRole('button', { name: '编辑路径', exact: true }).click()
  const pathInput = picker.getByRole('textbox', { name: '编辑路径', exact: true })
  await pathInput.fill(workspace)
  await page.keyboard.press('Enter')
  await pathInput.waitFor({ state: 'detached' })
  await picker.getByRole('navigation').getByRole('button', { name: basename(workspace), exact: true }).waitFor()
  await picker.getByRole('button', { name: '打开', exact: true }).click()
  await picker.waitFor({ state: 'hidden' })
}

async function readFinishedTurn(sessionId) {
  const sessions = join(home, 'sessions')
  const file = await waitFor(async () => {
    const entries = await readdir(sessions, { withFileTypes: true, recursive: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    return entries.find(entry => entry.isFile() && /^session\.v\d+\.jsonl$/u.test(entry.name)
      && basename(entry.parentPath) === sessionId)
  }, `the log for ${sessionId}`, 30_000)
  return waitFor(async () => {
    const contents = await readFile(join(file.parentPath, file.name), 'utf8')
    const rows = contents.slice(0, contents.lastIndexOf('\n')).split('\n').filter(Boolean).map(line => JSON.parse(line))
    const end = rows.find(row => row.type === 'turn/end')
    if (end === undefined) return undefined
    if (rows[0]?.agentPreset !== 'minimal') throw new Error(`Session ${sessionId} did not use the minimal preset.`)
    if (rows[0]?.cwd !== workspace) throw new Error(`Session ${sessionId} did not use the benchmark workspace.`)
    const reply = rows.findLast(row => row.type === 'assistant/message' && row.data.turn === end.data.turn)
    const answer = reply?.data.message.content.filter(block => block.type === 'text').map(block => block.text).join('\n') ?? ''
    const error = end.data.reason.error?.message ?? rows.find(row => row.type === 'compaction/end')?.data.error
    return { finish: end.data.reason.kind, answer, ...(typeof error === 'string' ? { error } : {}) }
  }, `the answer in ${sessionId}`, 180_000)
}

const contextWindow = Math.min(...await Promise.all([checkEndpoint(main), checkEndpoint(vision)]))
await mkdir(outputPath)
await mkdir(workspace)
const variants = [{ name: 'native', rows: [] }, { name: 'plugin', rows: [] }]
const records = []
let child, childClosed, browser, page, hostError, failure
const interrupt = () => stop.abort(new Error('Benchmark interrupted.'))
process.once('SIGINT', interrupt)

try {
  await initializeProfile()
  let url
  child = host(['--patch', picker, '--host', '127.0.0.1', '--port', '0', '--no-open'])
  childClosed = once(child, 'close').catch(error => { hostError = error })
  createInterface({ input: child.stdout }).on('line', line => {
    url ??= /^dsh web: (http:\/\/127\.0\.0\.1:\d+\S*)/u.exec(line)?.[1]
  })
  createInterface({ input: child.stderr }).on('line', line => {
    const prefix = '[image-preprocess] '
    if (line.startsWith(prefix)) records.push(JSON.parse(line.slice(prefix.length)))
    else if (line.trim()) console.error(diagnosticText(line))
  })
  await waitFor(() => {
    if (hostError || child.exitCode !== null) throw hostError ?? new Error(`DSH Web exited with code ${child.exitCode}.`)
    return url
  }, 'DSH Web startup', 45_000)
  const edge = process.platform === 'win32' ? { channel: 'msedge' } : {}
  browser = await chromium.launch({ ...edge, headless: !values['show-browser'], args: ['--no-proxy-server'] })
  page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 920 } })
  page.setDefaultTimeout(20_000)
  await page.goto(url)
  await page.getByRole('button', { name: '继续', exact: true }).click({ timeout: 5000 }).catch(error => {
    if (error.name !== 'TimeoutError') throw error
  })
  await openBenchmarkWorkspace(page)

  const viewSelector = '[data-conversation-content][data-conversation-session]:not([data-sidebar-chat] *)'
  const view = page.locator(viewSelector).last()
  const composer = view.locator('[data-composer-input][contenteditable="true"]')
  const workspaceName = basename(workspace)
  const workspaceRow = page.getByRole('treeitem').filter({ has: page.getByText(workspaceName, { exact: true }) })
  const newSession = workspaceRow.getByRole('button', { name: `在“${workspaceName}”中新建会话`, exact: true })
  const sessions = new Set()
  let previous
  for (const variant of variants) {
    await setPreprocessing(page, variant.name === 'plugin')
    for (const test of cases) {
      stop.signal.throwIfAborted()
      const row = { id: test.id, difficulty: test.difficulty, image: test.imagePath, question: test.prompt, answers: test.answers }
      try {
        await workspaceRow.hover()
        await newSession.click()
        await page.waitForFunction(({ selector, prior }) => {
          const current = [...document.querySelectorAll(selector)].at(-1)
          return current?.getAttribute('data-conversation-session') && current.getAttribute('data-conversation-session') !== prior
        }, { selector: viewSelector, prior: previous })
        const sessionId = await view.getAttribute('data-conversation-session')
        if (!sessionId || sessions.has(sessionId)) throw new Error('The browser did not open a fresh session.')
        row.sessionId = previous = sessionId
        sessions.add(sessionId)
        await composer.fill(test.prompt)
        await view.locator('[data-composer-card] input[type="file"]').setInputFiles(test.imagePath)
        const started = performance.now()
        await view.getByRole('button', { name: '发送消息', exact: true }).click()
        Object.assign(row, await readFinishedTurn(sessionId), { elapsedMs: Math.round(performance.now() - started) })
        const route = records.find(record => record.sessionId === sessionId && record.event === 'request' && record.stage === 'main')
        if (row.finish === 'completed' && (route?.provider !== main.provider || route.model !== main.model)) {
          throw new Error('Model-router diagnostics did not confirm the configured main model.')
        }
        console.log(`${variant.name} ${test.id}: ${row.finish} (${row.elapsedMs} ms)`)
      } catch (error) {
        row.finish = 'error'
        row.error = diagnosticText(error.message)
        throw error
      } finally {
        variant.rows.push(row)
        await appendFile(join(outputPath, 'results.jsonl'), JSON.stringify({ variant: variant.name, ...row }) + '\n')
      }
    }
  }
  await setPreprocessing(page, false)
} catch (error) {
  failure = diagnosticText(error.message)
  await page?.screenshot({ path: join(outputPath, 'failure.png') }).catch(screenshotError => {
    console.error(diagnosticText(screenshotError.message))
  })
  process.exitCode = 1
} finally {
  process.removeListener('SIGINT', interrupt)
  if (child && child.exitCode === null && child.signalCode === null) child.kill()
  await childClosed
  await browser?.close().catch(error => { failure ??= diagnosticText(error.message) })
}

const report = {
  main, vision, contextWindow, maxTokens, preset: 'minimal', readImage: false, manifest: manifestPath,
  plannedCases: cases.length, failure: failure ?? null,
  variants: variants.map(({ name, rows }) => {
    const ids = new Set(rows.map(row => row.sessionId))
    return summarizeVariant(name, rows, records.filter(record => ids.has(record.sessionId)))
  }),
}
await writeFile(join(outputPath, 'request-metrics.jsonl'), records.map(record => JSON.stringify(record)).join('\n') + '\n')
await writeFile(join(outputPath, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
console.log(`Report: ${join(outputPath, 'report.json')}`)
if (failure) {
  console.error(failure)
  process.exitCode = 1
}
const missingUsage = incompleteUsage(report.variants)
if (missingUsage.length) {
  console.error(`Incomplete token usage in ${missingUsage.join(', ')}. Check the model providers and rerun the comparison.`)
  process.exitCode = 1
}
if (report.variants.some(variant => variant.verifiedPaths !== cases.length || variant.failures > 0)) process.exitCode = 1
