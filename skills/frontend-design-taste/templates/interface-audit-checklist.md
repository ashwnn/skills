# Web Interface Taste & Craft Audit Checklist

Use this checklist before finalizing a new frontend page/component or when reviewing a UI pull request.

## 1. Art Direction & Anti-Slop Taste
- [ ] **Explicit Design Read**: Page/component commits to a clear surface posture, typography pairing, neutral palette, single primary accent, and calibrated `DESIGN_VARIANCE` / `VISUAL_DENSITY` / `MOTION_INTENSITY` dials.
- [ ] **No AI-slop clichés**: Free of default `slate-950`/black + glowing indigo/purple gradient haze, centered filler heroes, repetitive 3-card icon-blurb grids, nested cards-in-cards, ubiquitous eyebrow badges, and `TODO` stubs.
- [ ] **Neighbor blueprint variety**: No two consecutive sections reuse the exact same column/card layout template.
- [ ] **Palette & copy discipline**: Low-saturation neutrals carry ~85–90% of the canvas; `1` purposeful accent handles primary actions; prose stays in `55–75ch` (`max-width: 65ch`); copy is direct, active-voice, and free of buzzword filler.

## 2. Optical & Visual Polish
- [ ] **Hairline borders & elevation**: Raised surfaces use crisp `box-shadow: 0 0 0 1px ...` hairlines and/or cohesive layered soft shadows; hover/selection never shifts layout by 1–2px.
- [ ] **Concentric radii**: Nested rounded containers follow `outerRadius = innerRadius + padding`.
- [ ] **Optical alignment**: Asymmetric icons (play arrows, chevrons) are visually centered; wrapping rows top-align avatars/icons (`align-items: flex-start`); dropdown labels align optically with triggers.
- [ ] **Typographic polish**: Counters, timers, prices, and numeric table columns use `tabular-nums`; headings use `text-wrap: balance` and `-0.02em` tracking; paragraphs use `text-wrap: pretty`; copy uses `…`, curly quotes, and `\u00A0` in units/shortcuts (`10\u00A0MB`, `⌘\u00A0K`).
- [ ] **Tactile restrained motion**: Pressable buttons use `scale(0.97)` on `:active`; entrances start `>= scale(0.9)` + `opacity: 0` (never `scale(0)`); popovers scale from trigger `transform-origin`; UI transitions stay `< 300ms` with `ease-out` (never `ease-in` or `transition: all`); 100+/day keyboard actions have `0ms` animation; `prefers-reduced-motion` is honored.

## 3. Accessibility, Semantics & Forms
- [ ] **Semantic controls & names**: `<button>` for actions, `<a href>`/`<Link>` for navigation (zero clickable `<div>`/`<span>`); icon buttons have `aria-label`; decorative SVGs have `aria-hidden="true"`; `<img>` tags have `alt`.
- [ ] **Visible focus & contrast**: Zero raw `outline-none` without `:focus-visible` replacement; focus indicators and controls meet `>= 3:1` contrast, body text meets `>= 4.5:1`.
- [ ] **Form ergonomics**: Inputs have clickable `<label>`, semantic `type`/`inputmode`/`autocomplete`, `spellCheck={false}` on identifiers, `font-size >= 16px` on touch devices, and never block `onPaste`; errors appear inline without bouncing the submit button.

## 4. Layout Stability, Touch & Resilience
- [ ] **Zero CLS geometry**: `<img>` and inline `<svg>` declare explicit `width`/`height`; skeletons match full `line-height` and final layout; `scrollbar-gutter: stable` prevents scrollbar jumps; label changes (`Save` → `Saving…`) never resize buttons.
- [ ] **Worst-case data handling**: Flex/grid text columns have `min-w-0` + `overflow-wrap: anywhere`; avatars/icons/trailing menus have `flex-shrink: 0`; empty, single-item (`1 member`), and `> 50` row states (virtualized) behave cleanly; dates/numbers/plurals use `Intl.*`.
- [ ] **Mobile & URL state**: Touch targets `>= 44×44px` (`>= 24×24px` pointer); hover rules gated in `@media (hover: hover) and (pointer: fine)`; heroes use `100svh`, app shells use `100dvh`; overlays set `overscroll-behavior: contain` and `env(safe-area-inset-*)`; zoom is never disabled; tabs/filters sync to URL params; `target="_blank"` includes `rel="noopener noreferrer"`.

## 5. Automated Audit
- [ ] Run `bun <skill-dir>/scripts/audit-web-ui.mjs <target>` (or `node <skill-dir>/scripts/audit-web-ui.mjs <target>`) and resolve all `[ERR]` and `[WARN]` findings.

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
