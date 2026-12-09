// Shared headless Chromium CDP transport over --remote-debugging-pipe (Node 18+, zero deps).
// Adapted in spirit from ibelick/skills extract-taste (MIT).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

export function findChrome() {
  const home = homedir()
  const win = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
  const cached = (dir, match, tail) => {
    try {
      return readdirSync(dir).filter((d) => match.test(d)).sort().reverse().map((d) => join(dir, d, ...tail))
    } catch {
      return []
    }
  }
  const candidates = [
    process.env.CHROME_PATH,
    ...['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser', 'Google Chrome Canary'].flatMap((n) => [
      `/Applications/${n}.app/Contents/MacOS/${n}`,
      `${home}/Applications/${n}.app/Contents/MacOS/${n}`,
    ]),
    ...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'].flatMap((n) => [
      `/usr/bin/${n}`,
      `/snap/bin/${n}`,
      `/usr/local/bin/${n}`,
    ]),
    ...win.flatMap((d) => [
      join(d, 'Google/Chrome/Application/chrome.exe'),
      join(d, 'Microsoft/Edge/Application/msedge.exe'),
      join(d, 'BraveSoftware/Brave-Browser/Application/brave.exe'),
    ]),
    ...cached(join(home, 'Library/Caches/ms-playwright'), /^chromium-\d/, ['chrome-mac/Chromium.app/Contents/MacOS/Chromium']),
    ...cached(join(home, 'Library/Caches/ms-playwright'), /^chromium-\d/, ['chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium']),
    ...cached(join(home, '.cache/ms-playwright'), /^chromium-\d/, ['chrome-linux/chrome']),
    ...cached(join(process.env.LOCALAPPDATA ?? home, 'ms-playwright'), /^chromium-\d/, ['chrome-win/chrome.exe']),
  ]
  return candidates.find((p) => p && existsSync(p)) ?? null
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const timeout = (p, ms) => {
  let id
  return Promise.race([
    p,
    new Promise((r) => {
      id = setTimeout(() => r(undefined), ms)
      id.unref?.()
    }),
  ]).finally(() => clearTimeout(id))
}

export async function withPage(fn) {
  const chrome = findChrome()
  if (!chrome) throw new Error('No Chrome, Chromium, Edge, or Brave found. Install one or set CHROME_PATH.')
  const profile = mkdtempSync(join(tmpdir(), 'ds-cdp-'))
  const browser = spawn(
    chrome,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--remote-debugging-pipe',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--hide-scrollbars',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  )
  const input = browser.stdio[3]
  const output = browser.stdio[4]
  const pending = new Map()
  const waiters = new Map()
  const errors = []
  let id = 0
  let buf = []

  output.on('data', (chunk) => {
    let from = 0
    for (let at = chunk.indexOf(0); at >= 0; at = chunk.indexOf(0, from)) {
      buf.push(chunk.subarray(from, at))
      const msg = JSON.parse(Buffer.concat(buf).toString('utf8'))
      buf = []
      from = at + 1
      if (msg.method === 'Runtime.exceptionThrown') {
        errors.push(String(msg.params?.exceptionDetails?.exception?.description ?? msg.params?.exceptionDetails?.text).split('\n')[0])
      }
      if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params?.type)) {
        errors.push((msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300))
      }
      if (msg.method) {
        const w = waiters.get(msg.method)
        if (w) {
          waiters.delete(msg.method)
          w.forEach((f) => f())
        }
      }
      const p = msg.id === undefined ? undefined : pending.get(msg.id)
      if (!p) continue
      pending.delete(msg.id)
      if (msg.error) p.fail(new Error(msg.error.message))
      else p.ok(msg.result ?? {})
    }
    buf.push(chunk.subarray(from))
  })

  let session
  const raw = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      const n = ++id
      pending.set(n, { ok, fail })
      const payload = { id: n, method, params, ...(sessionId ? { sessionId } : {}) }
      input.write(JSON.stringify(payload) + '\0')
    })

  const send = (method, params = {}) => raw(method, params, session)
  const events = (method) =>
    new Promise((ok) => {
      const list = waiters.get(method) || []
      list.push(ok)
      waiters.set(method, list)
    })

  try {
    const { targetInfos } = await raw('Target.getTargets')
    const pageTarget = targetInfos.find((t) => t.type === 'page') ?? (await raw('Target.createTarget', { url: 'about:blank' }))
    const attached = await raw('Target.attachToTarget', { targetId: pageTarget.targetId, flatten: true })
    session = attached.sessionId
    await Promise.all([send('Page.enable'), send('Runtime.enable')])
    return await fn(send, events, errors)
  } finally {
    try { browser.kill() } catch {}
    try { rmSync(profile, { recursive: true, force: true }) } catch {}
  }
}

export async function go(send, events, url) {
  const loaded = events('Page.loadEventFired')
  await send('Page.navigate', { url })
  await timeout(loaded, 30_000)
}

export async function evaluate(send, expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}

export async function screenshot(send, file, clip, scale = 1) {
  const r = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: !!clip,
    ...(clip ? { clip: { ...clip, scale } } : {}),
  })
  writeFileSync(file, Buffer.from(r.data, 'base64'))
}

export const viewport = (send, width, height, mobile = false, dpr = 1) =>
  Promise.all([
    send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile }),
    send('Emulation.setTouchEmulationEnabled', { enabled: mobile }),
    send('Emulation.setUserAgentOverride', {
      userAgent: mobile
        ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
        : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    }),
  ])
