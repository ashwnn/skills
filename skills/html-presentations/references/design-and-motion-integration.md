# Composing Frontend Taste, Motion & UI Components for Slides

This presentation skill extends—rather than duplicates—three core frontend engineering skills in this repository: **`frontend-design-taste`**, **`frontend-motion-craft`**, and **`frontend-ui-components`**. Apply their disciplines at `1920×1080` projection scale using the adaptations below.

---

## 1. Applying `frontend-design-taste` to Presentations

### The Presentation Design Read
Before generating style previews or full decks, commit to a concise 3–4 line **Design Read** naming the audience/context, surface posture (e.g., *Warm Paper Editorial*, *Technical Blueprint*, *Executive Swiss*), typography pairing, neutral canvas + **one** primary accent, and calibrated taste dials (`1–10`):
- **`DESIGN_VARIANCE`** (`1–3` structured board/investor cadence, `4–7` balanced editorial splits, `8–10` dramatic poster/magazine framing).
- **`VISUAL_DENSITY`** (`1–3` Speaker-Led keynotes with `<= 45` words/slide, `4–7` balanced Reading-First decks, `8–10` dense analytical tables/reference handouts—still capped at `<= 80–120` words).
- **`MOTION_INTENSITY`** (`1–3` instant/quiet corporate decks, `4–7` crisp `ease-out` slide transitions + staggered bullet reveals, `8–10` expressive narrative beats on launch/demo decks).

### Anti-Slop Guardrails on Slides
- **Kill dark-purple glow clichés:** Never default to `#000`/`slate-950` slabs lit by blurred radial indigo-purple blobs and gradient pill badges. Anchor surfaces in calibrated warm off-whites (`#f7f6f3`), crisp papers (`#fcfcfb`), or deep charcoal (`#111216`) with **one** purposeful accent (`>= 85%` neutral surface area).
- **Kill template cloning:** Never stack three identical rounded `icon + bold title + 2-line gray blurb` cards slide after slide, never nest cards inside cards, and never stamp an uppercase pill badge above every slide heading.
- **No generic stub copy:** Replace placeholder phrases (`Empower your workflow`, `Seamless integration`, `TODO`) and emoji bullet wallpaper with active, concrete claims.

### Projection Contrast & Optical Polish
- **Projector distance legibility:** Projectors wash out low-contrast muted grays and shrink thin `14px` body copy into unreadable blur. Enforce a **`>= 18px` body floor** (`>= 24px` for Speaker-Led) at `1080p`, **`>= 4.5:1` WCAG AA contrast** on all body text and `--accent-ink` labels, and **`>= 3:1`** on large display headings and interactive controls.
- **Optical precision:**
  - Use `1px` crisp hairlines (`box-shadow: 0 0 0 1px var(--border)`) and soft directional shadows rather than heavy `2px` dark borders.
  - Enforce concentric corner radii (`outerRadius = innerRadius + padding`, e.g. `16px` card + `8px` padding -> `8px` inner frame radius).
  - Set `font-variant-numeric: tabular-nums` on every KPI tile, table numeric column, timer (`04:12`), and slide counter (`03 / 12`) so digits never jitter horizontally.
  - Apply `text-wrap: balance` on slide headlines (`h1`, `h2`), `text-wrap: pretty` on paragraphs, `-0.02em` tracking on large Latin display text (`0` on CJK), `max-width: 65ch` on prose, real ellipsis `…`, curly quotes, and non-breaking spaces (`10\u00A0ms`, `←\u00A0→`).

---

## 2. Applying `frontend-motion-craft` to Slide Choreography

Slide decks tolerate slightly longer narrative beats than high-frequency productivity UI (`220–450ms` vs. `< 300ms`), yet every rule of compositor discipline and interruptibility still governs the deck.

### Motion Budgets by Role
| Element | Duration | Curve | Rule |
| --- | --- | --- | --- |
| **Toolbar / control press** | `100–160ms` | `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) | `:active` `transform: scale(0.97)`; UI controls always stay `< 300ms` |
| **Slide-to-slide transition** | `240–420ms` | `--ease-out` / `cubic-bezier(0.16, 1, 0.3, 1)` | Animate only `opacity` and subtle `transform` (`translateX/Y(16–24px)`); never delay keyboard scrubbing |
| **Fragment reveals (`.reveal`)** | `220–450ms` | `--ease-out` | Stagger siblings `40–80ms`, capped at `<= 320ms` total delay so bullet 4 never arrives late |
| **Reduced motion (`reduce`)** | `120–200ms` | `linear` / `ease` | Drop all translation, scale, blur, and stagger delays; keep instant/short opacity crossfade |

### Non-Negotiable Performance & Safety Rules
1. **Compositor-only properties (`transform`, `opacity`, `clip-path`):** Never animate `width`, `height`, `top`, `left`, `margin`, `padding`, or `font-size`.
   - *Progress bar fix:* Animate `.progress-bar > span` with `transform: scaleX(progress)` (`transform-origin: left center`), **not** `width: 40%`.
2. **Ban `transition: all` and `ease-in`:** Explicitly declare `transition: opacity 280ms var(--ease-out), transform 280ms var(--ease-out)`. `ease-in` makes slides feel sluggish right after pressing `ArrowRight`.
3. **Never start from `scale(0)`:** Start zoom/card entrances from `scale(0.92–0.96)` + `opacity: 0`.
4. **Restrain `filter: blur()` and `will-change`:** Keep animated blur `< 20px` (ideally `<= 6px` or `0`), avoid heavy continuous `<canvas>` particle loops behind dense reading slides, and reserve `will-change: transform` strictly for active sliding stages.
5. **Respect `prefers-reduced-motion: reduce`:** Always ship a `@media (prefers-reduced-motion: reduce)` rule disabling keyframes, spatial transforms, and stagger delays.

---

## 3. Applying `frontend-ui-components` to Slide Primitives

Even in a zero-build single HTML file without React/Tailwind, enforce the same architectural boundaries as a copy-owned component system:

- **Two-tier semantic tokens:** Define palette/typography primitives and semantic surface/ink/border/accent/focus tokens cleanly inside `:root`, keeping slide HTML completely free of inline color literals (`style="color: #888"`).
- **Accessible deck chrome & controls:**
  - Use native `<button type="button">` for Prev/Next, Overview (`O`), Notes (`N`), Theme (`T`), and Edit (`E`) controls—never clickable `<div>` or `<span>` wrappers.
  - Provide explicit `aria-label` on icon-only controls (`aria-label="Previous slide"`), mark decorative SVGs `aria-hidden="true"`, and require `alt` on every `<img>` (`alt=""` only when purely decorative).
  - **Never strip focus outlines blindly:** Replace default rings only with a high-contrast `:focus-visible` indicator (`outline: 2px solid var(--accent); outline-offset: 2px;`). Never write `:focus-visible { outline: none; }` without a visible `box-shadow` replacement.
- **Clean, reusable slide primitives:** Keep cards (`.card`, `.card-soft`, `.card-outline`), tables (`thead`, `th`, right-aligned `td.num` with `tabular-nums`), status pills (`.pill` using semantic `--good`/`--warn`/`--bad` or `--accent` + `--accent-ink`), and code blocks (`<pre><code>` with readable contrast and copyable text) modular and theme-agnostic.
