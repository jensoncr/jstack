# design.md template

The canonical spec. Written for a future agent with zero context: it must be able to build
on-system UI from this file alone. Every token value carries a one-line rationale traceable to a
reference, Stage 1 taste canvas, or interview answer—rationale is what stops future sessions from
"improving" the design back into generic slop.

Keep it under ~300 lines in inspiration mode. If a section is growing past that, the token set is
sprawling—prune.

```markdown
# {Project} Design System

> Source of truth for all UI. Use tokens from `design/tokens.css` — never raw hex/px values.
> To change the design, change the token here and in `tokens.css`, then verify in `showcase.html`.
> Derived from: `{taste/<slug>/index.html or reference URLs}`

## Character

**Feels:** {one plain-English line — e.g. "Dense and technical; dark ground, almost no colour,
motion you barely notice."}

{3-5 adjectives + 2-3 sentences. What should someone remember about this UI? What is it NOT?}

**Taste rules** (3-6 one-line rules, <=130 chars, each with a number; layout as shares/relations,
never pinned coordinates):
- {e.g. Ink #ededed / #a1a1a1 / #6e6e6e on #0b0b0c; panels #121214; never pure white text}
- {e.g. Headings 500 at 44/46, tracking -0.025em; body 15/24 at 400, -0.01em}
- {e.g. Primary text column ~45% of container width, left-aligned; section gap 3x internal gap}
- {e.g. Hairlines 1px white at 8%, never opaque grey; radius 6px on controls, 10px on panels}

**Avoid:** {what would break the system, e.g. "saturated accents outside status, drop shadows on
dark, weights above 500, flat grey placeholder boxes"}

## Color

Light mode is default (or Dark mode is default); alternate mode swaps the semantic layer only
(see Dark mode).

| Token | Value | Role / rationale |
|---|---|---|
| color-brand | ... | Primary brand hue — from {reference} |
| color-brand-hover | ... | ... |
| color-on-brand | ... | Text/icon on brand fill |
| color-surface / -raised / -sunken | ... | Page, card, inset backgrounds |
| color-text / -muted / -faint | ... | Three text emphasis levels only |
| color-border / -border-strong | ... | ... |
| color-success / -warning / -danger / -info | ... | Semantic; each with -bg pair |

Rules: {e.g. "brand color appears once per view — buttons OR links, not both"; "never pure
#000/#FFF"}. All fg/bg pairs must pass WCAG AA (4.5:1 body, 3:1 large).

## Typography

| Token | Value | Used for |
|---|---|---|
| font-display / font-body / font-mono | ... | ... (note font swaps if licensed face replaced) |

Scale (fixed ramp — do not invent sizes):

| Step | Size / line-height / weight / tracking | Used for |
|---|---|---|
| display | ... | Hero / Signature only |
| h1 ... h3 | ... | ... |
| body / small / caption | ... | ... |

{Case/letter-spacing rules, e.g. "headings tight (-0.025em); no all-caps except badges".}

## Spacing

Base unit: {n}px. Ramp: spacing-1 ... spacing-12 (values). Rules: {e.g. "section padding
spacing-10; card padding spacing-5; never off-ramp values"}.

## Shape & depth

| Token | Value | Applied to |
|---|---|---|
| radius-sm / -md / -lg / -full | ... | inputs, buttons+cards, modals, pills |
| shadow-sm / -md / -lg | ... | ... |

Philosophy: {borders-first vs shadows-first, and why — this is the #1 consistency killer}.

## Motion

| Token | Value | Used for |
|---|---|---|
| ease-out-soft / ease-spring ... | cubic-bezier(...) | ... |
| duration-fast / -base / -slow | ...ms | micro / standard / entrances |

Rules: {what animates (transform+opacity only?), what never animates, signature moves from
references, reduced-motion behavior}.

## Components

One subsection per component in the inventory (button variants, badge, input, card, dialog, form,
dropdown, tooltip, avatar, alert, nav, ...). Each: 2-4 lines of anatomy expressed strictly in
tokens — e.g. "Button primary: bg color-brand, text color-on-brand, radius-md, padding
spacing-2/spacing-4, text small/500, hover: color-brand-hover duration-fast ease-out-soft."

## Dark mode

Which tokens flip and to what. Semantic tokens (surface/text/border) swap; brand and semantic
hues {adjust how}. Anything that must NOT simply invert.

## Replicate-mode sections (required when the system replicates a measured product)

### App shell
The measured layout tree: sidebar/rail widths (expanded and collapsed), bar heights, gutters,
what each region's bg/border tokens are, and how the shell reflows at 768 / 390.

### Sizing ladder
Control heights and icon sizes the product actually uses (e.g. buttons 20/24/28/32, icons
12/14/16/20) as tokens; components pick from the ladder, never ad-hoc heights.

### State matrix
Table: control | rest | hover | active/selected | focus-visible | disabled, expressed in tokens,
for every interactive control in the inventory. Both themes where values differ.

### Iconography
Icon families (viewBox, stroke width, caps), sizes per context, colour inheritance rule.

### Theme mapping
Table: token | light | dark, for every token that flips; list tokens that intentionally do not
flip.

### Fidelity ledger
Every place the system deviates from the measured source: | Source value | System value | Why |.
Includes source defects deliberately fixed, brand overrides, and declared-but-unrendered tokens
that were dropped. If this table is empty, say so explicitly.

## Assumptions & decisions log

Every place the user said "use your judgment", with the call made: | Decision | Chosen | Why |
```
