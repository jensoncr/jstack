# showcase.html requirements (Stage 2 interactive canvas)

The visual validation surface for Stage 2. Built on the same zero-build Shadow-DOM pan-and-zoom
canvas (`canvas/canvas.js`) as Stage 1 so the user can pan, zoom, rearrange pieces, toggle Light
and Dark mode live (`T` or the toolbar button), and click any piece's label to copy its exact name
into critique messages.

Copy `canvas/canvas.js` beside `design/showcase.html` and start from `canvas/showcase-template.html`.
Inline the tokens from `design/tokens.css` as `:root` and `.dark` inside `/* BEGIN TOKENS */` in
`<head>` (transcribed verbatim, not reinvented). Load free fonts via `<link>` in `<head>` with
system-stack fallbacks; never load fonts inside `<template>` shadow roots.

## Required pieces (`<template id="..." data-name="..." data-w="...">`)

Keep element pieces compact (240–720px wide); allow up to 960px for `Signature` and up to 1120px
for `App shell` / `State matrix` in replicate mode. Omit `data-h` unless a fixed height is part of
the demo, so content never clips.

1. **`Overview · character and rules`** — system name, `Feels` line, 3–6 numbered taste rules,
   `Avoid` list, and references it derives from.
2. **`Palette · semantic tokens and contrast`** — swatches grouped (brand / surfaces / text /
   borders / semantic), each labelled with its exact `--token-name` and rendered fg/bg text samples
   with computed WCAG contrast ratios.
3. **`Fonts · families and weights`** — specimen per family (`Aa`, alphabet, digits, active weights
   and roles, font swap note if applicable).
4. **`Type scale · display through caption`** — every step rendered at true size with token name,
   size/line-height/weight/tracking annotation, and unique copy.
5. **`Spacing & Radius · ramps`** — visual bars and corner tiles per token step, labelled with
   token names.
6. **`Depth · borders and shadows`** — cards at each elevation / hairline level, showing the
   borders-first vs. shadows-first philosophy.
7. **`Motion · primitives`** — live looping demos (hover transition, entrance, signature move)
   with a `Pause` button, token labels (`--duration-*`, `--ease-*`), and
   `@media (prefers-reduced-motion: reduce)` showing the settled end state.
8. **`Signature · …`** (≤ 960px, inspiration mode) — the memorable visual centerpiece rebuilt with
   the system's own tokens in real CSS, SVG, or `<canvas>`, never a flat grey placeholder box.
9. **Component pieces** — one piece per component group in `design.md`'s inventory (`Button`,
   `Input & Form`, `Card & Badge`, `Dialog & Dropdown`, `Alert & Toast`, `Nav & Tabs`, `Table`,
   etc.). Show every variant and state side by side using forced state classes (`.is-hover`,
   `.is-press`, `.is-focus`, `disabled`, error state) *alongside* real `:hover`/`:active`/
   `:focus-visible` pseudo-classes.
10. **`Application · …`** (≤ 640px, inspiration mode) — an out-of-sample composed slice (a settings
    panel, empty state, or dashboard card cluster) built solely from tokens to verify the system
    holds together on screens the references never showed.
    **Replicate mode:** replace with **`App shell · measured layout`** (sidebar, top bar, toolbar,
    content, rail at measured dimensions with one open overlay) and **`State matrix · all
    controls`** (grid of every control row × every measured state column).

## Hard rules

- **Zero raw colors inside `<template>` styles:** every color in every piece must reference a
  `var(--…)` token defined in `<head>` and `design/tokens.css`. `check-canvas.mjs --mode system`
  fails on any raw `#hex`, `rgb()`, `hsl()`, or `oklch()` inside template CSS or inline styles.
- **Every token exercised:** every token in `design/tokens.css` should appear in at least one
  showcase piece; dead tokens are pruned or documented.
- **Dual-theme readiness:** when the system includes dark mode, set `data-themes="light,dark"` on
  `<html>` and override only the flipping semantic tokens in `.dark { ... }`. Because `canvas.js`
  toggles `.dark` on `<html>` and every Shadow-DOM host, all `:root`/`.dark` custom properties
  cascade automatically into every piece.
- **`:host` paints its own ground** (`background: var(--color-surface);`) and leaves inner padding
  so no text touches the frame edge.
- **Stable path:** keep `design/showcase.html` at the same path across preview-loop rounds.
