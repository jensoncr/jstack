#!/usr/bin/env node
// Headless Chromium quality gate for Stage 1 (taste canvas) and Stage 2 (design-system showcase).
// Catches structural, token-sync, typography, layout, accessibility, and placeholder defects,
// then captures 1:1 @ 2x solo screenshots for visual comparison (in both light and dark modes
// when the canvas supports dual themes).
//
// Usage:
//   node check-canvas.mjs <index.html|showcase.html> [<shots-dir>]
//     [--mode taste|system]
//     [--tokens design/tokens.css]
//     [--spec design/design.md]
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { evaluate, go, screenshot, sleep, viewport, withPage } from './cdp.mjs'

function parseArgs(argv) {
  const pos = []
  const opts = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2)
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true
      opts[k] = v
    } else {
      pos.push(argv[i])
    }
  }
  return { file: pos[0], out: pos[1], mode: opts.mode, tokens: opts.tokens, spec: opts.spec }
}

function buildBrowserCheck(mode) {
  return `(async () => {
  await document.fonts.ready
  await new Promise((r) => setTimeout(r, 500))
  const mode = ${JSON.stringify(mode)}
  const problems = [], warnings = []
  const tpls = [...document.querySelectorAll('template[data-name]')]
  const headCss = [...document.querySelectorAll('head style')].map((s) => s.textContent).join('\\n')
  const dualTheme = /light/i.test(document.documentElement.dataset.themes || '') && /dark/i.test(document.documentElement.dataset.themes || '') || /(?:^|[\\s,}])\\.dark\\s*\\{/.test(headCss)

  const header = [...document.body.childNodes].find((n) => n.nodeType === 8 && (mode === 'taste' ? /Rules:/.test(n.textContent) : /DESIGN SYSTEM|Source:/i.test(n.textContent)))?.textContent ?? ''
  if (/\\bSOURCE\\b|\\bDATE\\b|\\bPROJECT\\b|FAMILY|one line, in plain words/.test(header) || /Taste · SOURCE|Design System · PROJECT/.test(document.title)) {
    problems.push('Header comment or <title> still has template placeholders.')
  }

  if (mode === 'taste') {
    if (!header) problems.push('No header comment with Feels / Rules / Swaps / Avoid.')
    const rules = (header.split(/Rules:/)[1] || '').split(/\\n\\s*(Swaps|Avoid):/)[0].split('\\n').filter((l) => /^\\s*-\\s/.test(l))
    if (rules.length < 3 || rules.length > 6) problems.push('Rules: ' + rules.length + ' found; write 3-6.')
    rules.filter((l) => !/\\d/.test(l)).forEach((l) => problems.push('Rule without a number: ' + l.trim()))
    const short = (l) => l.trim().slice(2, 60) + '...'
    rules.filter((l) => l.trim().length > 130).forEach((l) => problems.push('Rule longer than 130 chars (' + l.trim().length + '): ' + short(l)))
    rules.filter((l) => /\\b[xy]\\s*[=:]?\\s*\\d|\\(\\s*[~≈]?\\s*\\d+\\s*,\\s*\\d+\\s*\\)|\\bat\\s+[xy]\\b/i.test(l)).forEach((l) => problems.push('Rule pins absolute coordinates instead of a share/relation: ' + short(l)))
    const vars = headCss.match(/--(?!canvas)[\\w-]+\\s*:/g) || []
    if (vars.length < 4) problems.push('Define at least 4 role-named :root values (--taste-ground, --taste-ink, --taste-sans, --taste-ease...).')
    const named = (re) => tpls.some((t) => re.test(t.dataset.name || ''))
    if (!named(/^Palette\\b/i)) problems.push('Missing "Palette · ..." piece.')
    if (!named(/^Fonts?\\b/i)) problems.push('Missing "Fonts · ..." piece (skip only for a still without text).')
    if (!named(/^Type scale\\b/i)) problems.push('Missing "Type scale · ..." piece.')
    if (!named(/^Signature\\b/i)) problems.push('Missing "Signature · ..." piece.')
    if (!named(/^Application\\b/i)) problems.push('Missing "Application · ..." piece (out-of-sample transfer test).')
    const kind = (t) => (/^(Layout|Signature)\\b/i.exec(t.dataset.name || '') || [''])[0].toLowerCase()
    const wide = tpls.filter((t) => +t.dataset.w > 720)
    const bad = wide.filter((t) => !kind(t) || (kind(t) === 'signature' && +t.dataset.w > 960))
    if (bad.length || wide.filter((t) => kind(t) === 'layout').length > 1 || wide.filter((t) => kind(t) === 'signature').length > 1) {
      problems.push('Pieces should be elements <= 720px (only one Layout and one Signature <= 960 may exceed 720): ' + wide.map((t) => t.id + ' ' + t.dataset.w).join(', '))
    }
    if (tpls.length < 6 || tpls.length > 14) problems.push(tpls.length + ' pieces; taste canvases should hold 6-14.')
  } else {
    const named = (re) => tpls.some((t) => re.test(t.dataset.name || ''))
    if (!named(/^(Palette|Color)\\b/i)) problems.push('Missing "Palette · ..." or "Color · ..." piece.')
    if (!named(/^(Type|Typography|Fonts?)\\b/i)) problems.push('Missing Typography / Fonts piece.')
    if (tpls.length < 4) problems.push(tpls.length + ' pieces; design-system showcase looks incomplete.')
  }

  const seen = new Set(), names = new Set()
  for (const t of tpls) {
    if (seen.has(t.id)) problems.push('Duplicate template id: ' + t.id); seen.add(t.id)
    if (names.has(t.dataset.name)) problems.push('Duplicate data-name: ' + t.dataset.name); names.add(t.dataset.name)
    if (!t.dataset.w) warnings.push(t.id + ': no data-w; falls back to 640.')
    if (/TEMPLATE EXAMPLE/.test(t.innerHTML)) problems.push(t.id + ': still contains TEMPLATE EXAMPLE marker.')
  }

  const ctx = new OffscreenCanvas(8, 8).getContext('2d')
  const textWidth = (f) => { ctx.font = '40px ' + f; return ctx.measureText('mmmmmmmmmmlli WQ@#gy 0123').width }
  const generic = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont|math|emoji|inherit|initial)$/i
  const missingFonts = new Set()
  const items = []
  const big = {}
  const lum = (c) => {
    const m = (c || '').match(/[\\d.]+/g)
    if (!m || (m[3] !== undefined && +m[3] === 0)) return null
    const [r, g, b] = m.map(Number)
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  }
  const lightGrounds = {}

  for (const sec of document.querySelectorAll('.tc-item')) {
    const id = sec.dataset.id, tpl = document.getElementById(id), host = sec.querySelector('.tc-preview'), root = host.shadowRoot
    const src = tpl.innerHTML
    const fams = new Set()
    for (const el of root.querySelectorAll('*')) {
      const cs = getComputedStyle(el)
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
        fams.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim())
      }
      const urls = [el.getAttribute('src'), el.getAttribute('href'), cs.backgroundImage, cs.maskImage].join(' ').match(/https?:[^"')\\s]+/g)
      if (urls) urls.forEach((u) => warnings.push(id + ': loads remote URL ' + u.slice(0, 90)))
    }

    const hb = host.getBoundingClientRect()
    const edge = [...root.querySelectorAll('*')].find((el) =>
      [...el.childNodes].some((n) => {
        if (n.nodeType !== 3 || !n.textContent.trim()) return false
        const range = document.createRange()
        range.selectNodeContents(n)
        const r = range.getBoundingClientRect()
        return r.width > 0 && (r.left - hb.left < 2 || hb.right - r.right < 2)
      }),
    )
    if (edge) warnings.push(id + ': text touches frame edge ("' + edge.textContent.trim().slice(0, 30) + '").')

    for (const f of fams) {
      if (!generic.test(f) && ['monospace', 'serif'].every((b) => textWidth('"' + f + '", ' + b) === textWidth(b))) {
        missingFonts.add(f + ' (in ' + id + ')')
      }
    }

    const frame = sec.querySelector('.tc-frame')
    if (tpl.dataset.h && (host.scrollHeight > frame.clientHeight + 1 || [...root.children].some((c) => c.scrollHeight > c.clientHeight + 1 && getComputedStyle(c).overflow === 'visible'))) {
      warnings.push(id + ': content is taller than data-h=' + tpl.dataset.h + ' and clips.')
    }
    if (/transition|animation|@keyframes/.test(src) && !/prefers-reduced-motion/.test(src)) {
      problems.push(id + ': has motion without prefers-reduced-motion guard.')
    }
    if (/<(button|a |input|select|textarea)/.test(src) && !/:focus-visible/.test(src)) {
      problems.push(id + ': interactive element without :focus-visible style.')
    }
    if (!/:host\\s*\\{[^}]*background/.test(src)) {
      warnings.push(id + ': :host has no background; paint the surface ground explicitly.')
    }

    lightGrounds[id] = lum(getComputedStyle(host).backgroundColor)

    for (const el of root.querySelectorAll('*')) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\\s+/g, ' ').trim().toLowerCase()
      if (own.length < 4 || parseFloat(getComputedStyle(el).fontSize) < 28) continue
      ;(big[own] ||= new Set()).add(id)
    }

    const grey = [...root.querySelectorAll('*')].find((el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect()
      const hint = (el.className + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('role') || '')).toLowerCase()
      if (r.width < 100 || r.height < 80 || el.textContent.trim() || cs.backgroundImage !== 'none' || el.children.length > 1 || el.querySelector('svg, canvas, img, video')) return false
      if (!/photo|image|img|picture|media|device|screen|product|hero|shot|thumb|cover/.test(hint)) return false
      const m = cs.backgroundColor.match(/[\\d.]+/g)
      if (!m || (m[3] !== undefined && +m[3] === 0)) return false
      const [r0, g0, b0] = m.map(Number)
      return Math.max(r0, g0, b0) - Math.min(r0, g0, b0) < 14
    })
    if (grey) warnings.push(id + ': flat grey box stands in for a picture (.' + String(grey.className).split(' ')[0] + ').')

    items.push({ id, name: tpl.dataset.name || id, w: +tpl.dataset.w || 640 })
  }

  for (const [line, ids] of Object.entries(big)) {
    if (ids.size > 1) problems.push('"' + line + '" is a large headline repeated across ' + [...ids].join(', ') + '; use unique copy per piece.')
  }
  missingFonts.forEach((f) => problems.push('Font not loaded (falling back): ' + f))

  // Verify dark mode actually flips ground luminance when dual themes are declared
  let darkFlips = 0
  if (dualTheme) {
    document.documentElement.classList.add('dark')
    for (const sec of document.querySelectorAll('.tc-item')) {
      const host = sec.querySelector('.tc-preview')
      host.classList.add('dark')
    }
    await new Promise((r) => setTimeout(r, 80))
    for (const sec of document.querySelectorAll('.tc-item')) {
      const id = sec.dataset.id
      const host = sec.querySelector('.tc-preview')
      const darkLum = lum(getComputedStyle(host).backgroundColor)
      if (lightGrounds[id] != null && darkLum != null && Math.abs(lightGrounds[id] - darkLum) > 0.15) darkFlips++
    }
    if (darkFlips === 0) problems.push('Dual theme declared (.dark), but no piece surface changes luminance when .dark is toggled.')
  }

  return { problems, warnings, items, title: document.title, dualTheme }
})()`
}

function checkFilesStatic(file, mode, tokensPath, specPath, problems, warnings) {
  const abs = resolve(file)
  const dir = dirname(abs)
  const html = readFileSync(abs, 'utf8')

  // Reference image hygiene (applies to both modes when a source.* sits beside the canvas)
  const pic = /\.(png|jpe?g|webp|gif|avif|heic|tiff?|bmp|mp4|mov|webm)$/i
  const own = /^source\.[a-z0-9]+$/i
  const extra = readdirSync(dir).filter((n) => pic.test(n) && !own.test(n))
  const kept = readdirSync(dir).filter((n) => own.test(n))
  if (kept.length && !(existsSync(join(dir, '.gitignore')) && /source\.\*|source\./.test(readFileSync(join(dir, '.gitignore'), 'utf8')))) {
    problems.push('Add a .gitignore beside the canvas with "source.*": reference captures must not be committed.')
  }
  if (extra.length) {
    problems.push('Extra picture files beside the canvas (' + extra.join(', ') + '): keep crops in tmp; draw visuals in pieces.')
  }
  const usedMedia = (t) =>
    [...t.matchAll(/(?:src=|url\()\s*["']?([^"')\s>]+)|['"]([^'"\s]+\.(?:png|jpe?g|webp|gif|avif))['"]/gi)]
      .map((m) => m[1] || m[2])
      .filter((u) => u && pic.test(u) && !/^(https?:|data:)/.test(u))
  for (const m of html.matchAll(/<template\b[^>]*\bid="([^"]+)"[^>]*\bdata-name="([^"]*)"[^>]*>([\s\S]*?)<\/template>/g)) {
    const refs = usedMedia(m[3])
    if (refs.length && !/^Source\b/i.test(m[2])) {
      problems.push(m[1] + ' uses ' + refs.join(', ') + ': only the "Source · ..." piece may reference source.*.')
    }
  }

  // Stage 2 token-only & 3-way sync enforcement
  if (mode === 'system') {
    const headMatch = html.match(/<head>[\s\S]*?<\/head>/i)
    const headCss = headMatch ? headMatch[0] : ''
    const definedInShowcase = new Set([...headCss.matchAll(/(--(?!canvas)[\w-]+)\s*:/g)].map((m) => m[1]))

    // Every <template> in Stage 2 must use var(--...) for colors — no raw hex/rgb/hsl/oklch
    const usedVars = new Set()
    for (const m of html.matchAll(/<template\b[^>]*\bid="([^"]+)"[^>]*\bdata-name="([^"]*)"[^>]*>([\s\S]*?)<\/template>/g)) {
      const [, id, , body] = m
      for (const vm of body.matchAll(/var\(\s*(--[\w-]+)/g)) usedVars.add(vm[1])
      // Strip HTML comments and visible text nodes before checking CSS/style attributes for raw colors
      const styleBlocks = [...body.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((s) => s[1])
      const inlineStyles = [...body.matchAll(/\bstyle="([^"]*)"/gi)].map((s) => s[1])
      const cssText = [...styleBlocks, ...inlineStyles].join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
      const rawColors = cssText.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\s*\(/g)
      if (rawColors?.length) {
        problems.push(`${id}: raw color literal(s) in showcase styles (${[...new Set(rawColors)].slice(0, 5).join(', ')}); use var(--...) tokens.`)
      }
    }

    for (const v of usedVars) {
      if (!definedInShowcase.has(v)) problems.push(`showcase.html references var(${v}), which is not defined in <head> tokens.`)
    }

    const resolvedTokens = tokensPath ? resolve(tokensPath) : existsSync(join(dir, 'tokens.css')) ? join(dir, 'tokens.css') : null
    if (resolvedTokens && existsSync(resolvedTokens)) {
      const tokensCss = readFileSync(resolvedTokens, 'utf8')
      const definedInTokens = new Set([...tokensCss.matchAll(/(--(?!tw-)[\w-]+)\s*:/g)].map((m) => m[1]))
      for (const v of usedVars) {
        if (!definedInTokens.has(v)) problems.push(`showcase.html uses var(${v}), missing from ${resolvedTokens}.`)
      }
      for (const v of definedInTokens) {
        if (!definedInShowcase.has(v)) warnings.push(`Token ${v} in tokens.css is not inlined in showcase.html.`)
        if (!usedVars.has(v)) warnings.push(`Dead token: ${v} in tokens.css is not exercised by any showcase piece.`)
      }

      const resolvedSpec = specPath ? resolve(specPath) : existsSync(join(dir, 'design.md')) ? join(dir, 'design.md') : null
      if (resolvedSpec && existsSync(resolvedSpec)) {
        const specMd = readFileSync(resolvedSpec, 'utf8')
        for (const v of definedInTokens) {
          const bare = v.replace(/^--/, '')
          if (!specMd.includes(v) && !specMd.includes(bare)) {
            problems.push(`Token ${v} in tokens.css does not appear in ${resolvedSpec}.`)
          }
        }
      }
    }
  }
}

async function run() {
  const { file, out, mode: modeArg, tokens, spec } = parseArgs(process.argv.slice(2))
  if (!file) {
    console.log('Usage: node check-canvas.mjs <index.html|showcase.html> [<shots-dir>] [--mode taste|system] [--tokens tokens.css] [--spec design.md]')
    process.exit(0)
  }
  const abs = resolve(file)
  const html = readFileSync(abs, 'utf8')
  const mode = modeArg || (/showcase/i.test(abs) || /DESIGN SYSTEM ·/.test(html) ? 'system' : 'taste')
  const shotsDir = resolve(out ?? join(tmpdir(), `canvas-check-${mode}`))
  mkdirSync(shotsDir, { recursive: true })
  const url = pathToFileURL(abs).href

  let failed = false
  await withPage(async (send, events, errors) => {
    await viewport(send, 1440, 900)
    await go(send, events, url + '?check&theme=light')
    const r = await evaluate(send, buildBrowserCheck(mode))

    const shots = []
    const themes = r.dualTheme ? ['light', 'dark'] : ['light']
    for (const theme of themes) {
      for (const it of r.items) {
        await viewport(send, Math.max(it.w, 320), 900, false, 2)
        await go(send, events, `${url}?solo=${encodeURIComponent(it.id)}&theme=${theme}`)
        await sleep(500)
        let box = await evaluate(send, `(() => { const el = document.querySelector('.tc-frame'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) } })()`)
        if (!box) continue
        if (box.height > 900) {
          await viewport(send, Math.max(it.w, 320), Math.min(box.height, 4000), false, 2)
          await sleep(200)
          box = await evaluate(send, `(() => { const r = document.querySelector('.tc-frame').getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) } })()`)
        }
        const suffix = r.dualTheme ? `-${theme}` : ''
        const f = join(shotsDir, `${it.id}${suffix}.png`)
        await screenshot(send, f, box)
        shots.push(f)
      }
    }

    const errs = [...new Set(errors)]
    errs.forEach((e) => r.problems.push('Console: ' + e))
    checkFilesStatic(abs, mode, tokens, spec, r.problems, r.warnings)

    failed = r.problems.length > 0
    console.log(`${r.title} · mode=${mode} · ${r.items.length} pieces${r.dualTheme ? ' · dual-theme' : ''}`)
    console.log(r.problems.length ? '\nFix:\n' + r.problems.map((p) => '- ' + p).join('\n') : '\nNo problems.')
    if (r.warnings.length) console.log('\nLook at:\n' + r.warnings.map((w) => '- ' + w).join('\n'))
    console.log(`\nSolo shots at 1:1 (2x) in ${shotsDir} (${shots.length} files):`)
    shots.slice(0, 24).forEach((s) => console.log('  ' + s))
    if (shots.length > 24) console.log(`  ... and ${shots.length - 24} more`)
  })
  if (failed) process.exitCode = 1
}

run().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
