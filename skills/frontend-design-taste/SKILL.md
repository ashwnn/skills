---
name: frontend-design-taste
description: Design, implement, review, and audit web interfaces for high visual taste, optical craft, and Web Interface Guidelines compliance—eliminating generic AI UI slop while enforcing accessibility, form ergonomics, layout stability, and micro-detail polish. Use when building landing pages, product apps, or components, reviewing UI diffs, fixing CLS/mobile quirks, or running automated frontend UI audits.
metadata:
  version: "1.0.0"
  tags: "frontend, design, ui, ux, accessibility, visual-craft, css"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Frontend Design Taste & Web Interface Craft

Build web interfaces that look deliberately art-directed and feel physically responsive in the details users never consciously name. This skill synthesizes anti-slop visual taste (`tasteskill.dev`), Web Interface Guidelines (`vercel-labs/agent-skills`), optical/interaction engineering (`emilkowalski/skills`), and structured design-token discipline (`untitledui.com`).

## When to Use

- Designing or refactoring marketing pages, SaaS apps, dashboards, or interactive components.
- Replacing generic "AI template" UI with intentional hierarchy, disciplined color, and authentic layout rhythm.
- Reviewing UI code for accessibility, focus visibility, form ergonomics, layout shift (CLS), mobile touch behavior, or copy craft.
- Running a deterministic static audit across `.tsx`, `.jsx`, `.html`, `.vue`, `.svelte`, and `.css` files via `scripts/audit-web-ui.mjs`.

## Core Workflow

### 1. Commit to a Design Read Before Coding
Before writing markup or styles, state a brief **Design Read** (3–4 lines) naming the domain, surface posture, typography pairing, palette foundation, and three calibration dials (`1`–`10`):
- **`DESIGN_VARIANCE`** (`1–3` structured enterprise grids, `4–7` balanced asymmetry, `8–10` editorial/brutalist framing).
- **`VISUAL_DENSITY`** (`1–3` generous editorial whitespace, `4–7` balanced SaaS, `8–10` dense workspaces/tables).
- **`MOTION_INTENSITY`** (`1–3` instant/restrained for daily tools, `4–7` tactile feedback + `ease-out`, `8–10` expressive springs/choreography where justified).

### 2. Enforce Anti-Slop Guardrails
Reject statistical LLM UI defaults on sight:
- **No dark-purple glow clichés:** Never default to `#000`/`slate-950` paired with radial purple-indigo blurs, glassmorphism haze, and gradient pill buttons. Ground surfaces in warm off-whites, low-saturation neutrals, or deep charcoal with **one** purposeful accent color.
- **No template cloning:** Kill the centered hero + 3 equal rounded icon-title-paragraph feature cards + card-inside-card nesting. Vary adjacent section blueprints; use asymmetric splits, editorial indices, real product UI states, or tabular comparisons.
- **No typographic monoculture or stub clutter:** Match typeface personality to the product instead of defaulting blindly to Inter everywhere. Avoid eyebrow pills above every heading, excessive headline em-dashes, juvenile emoji icons, buzzword filler, and `TODO` stubs.

### 3. Apply Optical Polish & Tactile Craft
- **Hairline borders & shadows:** Separate raised surfaces with crisp `box-shadow: 0 0 0 1px rgba(...)` hairlines and layered soft shadows rather than heavy solid borders; reserve transparent borders or `box-shadow` for hover/selected state changes so items never nudge 1–2px.
- **Concentric corner radii:** Maintain `outerRadius = innerRadius + padding` (or `innerRadius = max(0, outerRadius - padding)`) across nested cards, media frames, and buttons.
- **Optical over mathematical alignment:** Visually center asymmetric glyphs (play triangles, chevrons), top-align (`align-items: flex-start`) avatars/icons on wrapping rows, and stabilize button widths across label transitions (`Save` → `Saving…`) with CSS grid stacking.
- **Typographic precision:** Apply `font-variant-numeric: tabular-nums` to counters, prices, timers, and table columns; `text-wrap: balance` on headings and `text-wrap: pretty` on prose; size-specific tracking (`-0.02em` on display headings, `~0` on body); `max-width: 65ch` on reading copy; true ellipsis `…`, curly quotes, and non-breaking spaces (`10\u00A0MB`, `⌘\u00A0K`).
- **Tactile, restrained motion:** Give pressable controls `transform: scale(0.97)` on `:active` (`100–160ms` `ease-out`), start entrances from `scale(0.95)` + `opacity: 0` (never `scale(0)`), anchor popovers with `transform-origin: var(--transform-origin)` (keep modals centered), keep UI transitions `< 300ms`, never animate 100+/day keyboard actions, and never use `transition: all` or `ease-in` on UI.

### 4. Enforce Web Interface Ergonomics
- **Semantics & focus:** Use `<button>` for actions and `<a>`/`<Link>` for navigation (never clickable `<div>`/`<span>`). Keep visible `:focus-visible` rings (never raw `outline-none`), `aria-label` on icon-only buttons, `alt` on `<img>`, sequential headings, and WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` UI/focus).
- **Forms & input resilience:** Pair every control with a clickable `<label>`, proper `type`/`inputmode`/`autocomplete`, `spellCheck={false}` on codes/emails, `font-size >= 16px` on touch inputs (never disable zoom via `user-scalable=no` or `maximum-scale=1`), and never block paste (`onPaste` + `preventDefault`). Preserve input on errors and keep submit buttons stable.
- **Layout stability & worst-case text:** Declare explicit `width` and `height` on `<img>` and inline `<svg>`, match skeleton geometry to real `line-height`, set `scrollbar-gutter: stable` on `html`, put `min-w-0` + `overflow-wrap: anywhere` on flex/grid text columns, `flex-shrink: 0` on avatars/icons/trailing actions, and use `Intl.*` for dates, numbers, and plurals.
- **Touch, URL state & safe areas:** Expand small control hit targets (`>= 44×44px` touch, `>= 24×24px` pointer) via `::before`, gate hover styles with `@media (hover: hover) and (pointer: fine)`, use `100svh` for heroes and `100dvh` for app shells, sync stateful filters/tabs/pagination to URL params, set `overscroll-behavior: contain` + `env(safe-area-inset-*)` on overlays, and virtualize lists `> 50` items.

### 5. Run Static Audit & Checklist Review
Run the bundled zero-dependency auditor before finishing any frontend task:
```sh
bun <skill-dir>/scripts/audit-web-ui.mjs <target-dir>
```
Works identically with `node <skill-dir>/scripts/audit-web-ui.mjs <target-dir>`. Pass `--json` for machine-readable output or `--strict` to fail on hard errors (`outline-none`, non-semantic clicks, missing `alt`, blocked paste, disabled zoom, unsafe `target="_blank"`, unlabeled icon buttons). Complete verification with [`templates/interface-audit-checklist.md`](templates/interface-audit-checklist.md).

## Quantitative Craft Thresholds

| Signal | Target / Threshold | Notes |
| --- | --- | --- |
| Touch / pointer hit area | `>= 44×44px` / `>= 24×24px` | Expand small icons via `::before` pseudo-element |
| Touch input font size | `>= 16px` | Prevents iOS Safari zoom without disabling pinch-zoom |
| Contrast ratio (WCAG 2.1 AA) | `>= 4.5:1` text · `>= 3:1` large/UI | Applies to placeholders, icons, and focus rings |
| Reading measure (`max-width`) | `65ch` ideal (`55–75ch` range) | Paired with `1.45–1.6` body leading |
| Display tracking / leading | `-0.02em` / `1.05–1.2` | Tighten as font size grows; inverse of body |
| Adjacent identical sections | `<= 1` (`0` consecutive clones) | Vary layout blueprint, polarity, or density |
| Primary accent colors / view | `1` purposeful accent | Rest on low-saturation neutral foundations |
| UI transition duration | `< 300ms` (`150–250ms` typical) | Modals/drawers `200–500ms`; keyboard actions `0ms` |
| Active press scale / entry | `0.97` (`0.95–0.98`) / `>= 0.9` | Never animate from `scale(0)` |
| Virtualization threshold | `> 50` list items | Use virtualization or `content-visibility: auto` |

## Progressive Disclosure Map

- **Visual hierarchy, taste dials & anti-slop rules:** [`references/visual-hierarchy-and-taste.md`](references/visual-hierarchy-and-taste.md)
- **Web interface ergonomics, a11y, forms & CLS:** [`references/web-interface-guidelines.md`](references/web-interface-guidelines.md)
- **Optical precision, hairlines, radii, typography & tactile polish:** [`references/optical-and-polish-details.md`](references/optical-and-polish-details.md)
- **Source attribution & cross-framework synthesis:** [`references/source-synthesis.md`](references/source-synthesis.md)
- **Machine-readable craft thresholds & audit rules:** [`references/metrics.json`](references/metrics.json)
- **Runnable zero-dependency UI source auditor:** [`scripts/audit-web-ui.mjs`](scripts/audit-web-ui.mjs)
- **Actionable UI review checklist:** [`templates/interface-audit-checklist.md`](templates/interface-audit-checklist.md)
