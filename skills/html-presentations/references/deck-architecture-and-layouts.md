# Deck Architecture, Stage Scaling & Layout Grammar

Every presentation generated under this skill is a **zero-dependency, offline-runnable single HTML file** (`presentation.html`) built on a viewport-locked `1920×1080` stage, semantic `:root` design tokens, and non-repeating slide blueprints.

---

## 1. Zero-Dependency Single-HTML Anatomy

Inline all CSS and JavaScript into one self-contained `.html` file so it opens instantaneously via `file://` in any modern browser without a build tool, package manager, or local server.

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Deck Title</title>
  <!-- Optional webfonts: pair every family with local system fallbacks for offline runs -->
  <style>
    /* 1. :root semantic design tokens (palette, surface, ink, accent, fonts, radii, easing) */
    /* 2. Viewport-locked 16:9 stage & slide isolation rules */
    /* 3. Layout blueprints & typography hierarchy (authored at 1920x1080) */
    /* 4. Compositor-only reveal & transition rules */
    /* 5. @page + @media print pagination overrides */
    /* 6. @media (prefers-reduced-motion: reduce) fallback */
  </style>
</head>
<body>
  <main class="deck-viewport">
    <div class="deck-stage" id="deckStage">
      <section class="slide active" data-layout="cover" data-title="Title">
        <!-- Audience-facing markup only -->
        <aside class="notes"><!-- Speaker cues hidden from audience --></aside>
      </section>
      <!-- Additional slides... -->
    </div>
  </main>

  <!-- Deck-level chrome sits OUTSIDE .deck-stage so it stays crisp at native DPR -->
  <nav class="deck-controls" aria-label="Slide controls">...</nav>
  <div class="progress-bar" aria-hidden="true"><span></span></div>

  <script>
    /* Stage scaler, keyboard/touch nav, presenter sync, E-key inline edit & HTML save */
  </script>
</body>
</html>
```

### Asset Portability Rules
- **Inline CSS & JS by default.** Avoid external script/stylesheet CDNs (`<script src="https://...">`, unpinned links) so presentations never break on conference Wi-Fi or offline laptops.
- **Webfont fallback stacks:** When linking Google Fonts or Fontshare, always define realistic local fallbacks (`'Instrument Serif', Georgia, serif` or `'Space Grotesk', 'Segoe UI', system-ui, sans-serif`) so offline viewing preserves hierarchy and line wrapping.
- **Local images:** Keep accompanying images in a sibling folder (`assets/` or `[deck]-assets/`) with relative paths (`src="assets/diagram.png"`), or inline compact vector art as `<svg>` / `data:image/svg+xml`. Never use absolute local filesystem paths (`C:\...` or `/Users/...`).

---

## 2. Fixed 16:9 Stage Scaling & Zero-Overflow Invariants

Authored slide typography, grid tracks, and margins must render identically on a 4K projector, a 13" laptop, a tablet, a presenter preview iframe, and a PDF page. Never reflow slide layout across responsive breakpoints; instead, author inside a fixed **`1920×1080` stage** (`1080×1440` when building a `3:4` vertical social carousel) and scale the entire stage uniformly.

### Mandatory Base Stage CSS
```css
html, body {
  width: 100%;
  height: 100dvh;
  margin: 0;
  overflow: hidden;
  background: var(--stage-letterbox, #0c0d10);
}

.deck-viewport {
  position: fixed;
  inset: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.deck-stage {
  position: relative;
  flex: none;
  width: var(--deck-w, 1920px);
  height: var(--deck-h, 1080px);
  overflow: hidden;
  background: var(--bg);
  transform: scale(var(--deck-scale, 1));
  transform-origin: center center;
}

.slide {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 72px 96px;
  box-sizing: border-box;
  overflow: hidden;
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
}

.slide.active {
  visibility: visible;
  opacity: 1;
  pointer-events: auto;
  z-index: 2;
}
```

### Uniform Stage Scaling Script
```javascript
function fitStage(stage, designW = 1920, designH = 1080) {
  const scale = Math.min(window.innerWidth / designW, window.innerHeight / designH);
  stage.style.setProperty('--deck-scale', String(scale));
}
window.addEventListener('resize', () => fitStage(stage));
window.visualViewport?.addEventListener('resize', () => fitStage(stage));
document.fonts?.ready.then(() => fitStage(stage));
```

### Critical Stage Invariants
1. **Isolate slides with `visibility` + `opacity` + `pointer-events`, never `display: none` alone:** A subsequent layout class like `.slide-split { display: grid; }` overrides `.slide { display: none; }` because both have `(0,1,0)` specificity, causing inactive slides to leak onto the canvas simultaneously.
2. **Never negate CSS math functions directly:** `-clamp(...)` and `-min(...)` are invalid CSS syntax and silently ignored by browsers. Always wrap negations in `calc(-1 * clamp(...))`.
3. **Contain media inside explicit aspect boxes (`.img-frame`):** Bare `<img>` tags expand to intrinsic pixel height and shove headlines/footers out of the `1080px` box. Wrap every image in a bounded frame:
   - `.img-frame` (`aspect-ratio: var(--img-ratio, 16/10); overflow: hidden;`) with `img { width: 100%; height: 100%; object-fit: cover; }` for photos.
   - `.img-frame.contain` (`object-fit: contain;`) for screenshots, UI captures, diagrams, and logos where cropping destroys meaning.
4. **Overflow splits instead of font shrinking:** If copy or cards push near the bottom padding, split the slide into `Part 1 / Part 2` rather than compressing body type below `18px` at `1080p`.

---

## 3. Two-Tier Token Architecture & Theme Swapping

Never scatter raw hex literals (`#111`, `#3b82f6`, `rgba(...)`) inside slide markup or component classes. Bind all visual roles to semantic `:root` custom properties so swapping themes (or pressing `T` to audition palettes) transforms the entire deck atomically:

```css
:root {
  /* Surface & Ink Hierarchy */
  --bg: #f8f7f4;
  --bg-soft: #efede8;
  --surface: #ffffff;
  --surface-2: #f2f0eb;
  --border: rgba(20, 20, 18, 0.09);
  --border-strong: rgba(20, 20, 18, 0.18);
  --text-1: #141413;
  --text-2: #52514d;
  --text-3: #83817b;

  /* Single Primary Accent + Guaranteed Contrast Pair */
  --accent: #1d4ed8;
  --accent-ink: #ffffff; /* Text rendered ON --accent fills (>= 4.5:1 AA) */

  /* Semantic Status (Data & Diffs Only) */
  --good: #059669;
  --warn: #d97706;
  --bad: #dc2626;

  /* Typography & Geometry */
  --font-display: 'Fraunces', Georgia, serif;
  --font-body: 'Plus Jakarta Sans', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, monospace;
  --radius-outer: 16px;
  --radius-inner: 8px;
  --shadow-card: 0 0 0 1px var(--border), 0 10px 28px rgba(18, 20, 24, 0.06);
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
}
```

- **Mandatory `--accent-ink` pairing:** Whenever a badge, pill, step index, or button fills with `background: var(--accent)`, set `color: var(--accent-ink)`. Hardcoding `#ffffff` or `#000000` breaks contrast whenever a theme swaps between light and dark accents (for instance, near-black ink on a dark-indigo accent drops contrast near `1:1`).
- **Runtime theme switching:** To support theme cycling (`T`), store named token maps (`{ "--bg": ..., "--text-1": ..., "--accent": ..., "--accent-ink": ... }`) in an inline JS dictionary and apply them to `document.documentElement.style.setProperty(...)`—preserving full offline single-file execution with zero extra CSS requests.
- **CJK & bilingual typography:** Declare `lang="zh-CN"` (or `zh-TW`/`ja`) when primary content is CJK, include `Noto Sans SC` / `Noto Serif SC` in `--font-body`/`--font-display`, reset `letter-spacing: 0` on CJK headings (negative Latin tracking crowds ideographs), and avoid `text-transform: uppercase` on mixed CJK labels.

---

## 4. Layout Catalog & Anti-Repetition Grammar

**Rule of Adjacent Variety:** Never use the same `data-layout` blueprint on two consecutive slides (`maxConsecutiveSameLayout = 1`). Alternate focal geometry, text-to-visual balance, and surface polarity across the narrative arc:

`Cover -> Thesis / Agenda -> Section Divider -> Evidence (Split / Metrics / Diagram / Comparison / Code) -> Proof -> CTA / Closing`

| Blueprint (`data-layout`) | Best Role | Budget at `1920×1080` | Structural Guardrail |
| --- | --- | --- | --- |
| `cover` | Opening title slide | Title + `<= 12` word subtitle + optional meta/logo | Left-aligned or editorial split; avoid radial glow clichés |
| `section-divider` | Act / topic break | Section index (`01`) + `<= 6` word headline + 1-line kicker | Flip polarity (dark beat in a light deck) to reset attention |
| `split-visual` | Concept + screenshot/diagram | 50/50 or 45/55 grid; `1` `.img-frame` + `<= 3` bullets | Place `.img-frame` in a `min-height: 0` flex/grid column |
| `stat-highlight` | Single breakthrough number | `1` mega figure (`140–220px`, `tabular-nums`) + `<= 18` word proof | Let negative space carry weight; omit surrounding card chrome |
| `kpi-grid` | Executive scorecard | `3–4` metric tiles max (`number` + `label` + `delta`) | Keep card copy `<= 12` words each; highlight at most `1` tile |
| `comparison` | Before/After or Tradeoff | `2` columns (`VS` or `Before / After`) with paired rows | Contrast visually via border/header weight, not noisy color blocks |
| `process-timeline` | Steps, architecture, roadmap | `3–5` sequential nodes connected horizontally or vertically | Emphasize `1` active/critical step; keep node labels concise |
| `data-table` | Benchmarks, pricing, matrix | `<= 5` columns × `<= 6` rows; right-aligned numeric cells | Apply `font-variant-numeric: tabular-nums` on every numeric cell |
| `code-terminal` | Technical talk / API walkthrough | `1` focused snippet (`<= 14` lines) + `1–2` callout annotations | Size code `>= 20–24px` at `1080p`; highlight `2–4` key lines |
| `big-quote` | Customer voice or thesis pull | `1` quote (`<= 30` words, `40–56px`) + attribution | Generous whitespace (`>= 40%` empty canvas) |
| `closing-cta` | Actionable finale / Q&A | `1` headline + `<= 3` concrete next steps/links | Keep contact URLs/handles crisp and high contrast |

---

## 5. Density Calibration: Speaker-Led vs. Reading-First

Choose one mode during Phase 1 discovery and enforce it strictly across every slide:

| Dimension | Speaker-Led (Live Talk / Keynote) | Reading-First (Async Handout / Report) |
| --- | --- | --- |
| **Words per slide** | `<= 45` words (`~25` ideal) | `<= 80` words (`120` hard ceiling) |
| **Bullets / Cards** | `1–3` bullets or `<= 3` cards | `<= 6` bullets or `4–6` structured cards |
| **Body type at 1080p** | `>= 24px` (`26–32px` preferred) | `>= 18px` (`20–24px` preferred) |
| **Where detail lives** | Spoken aloud via `<aside class="notes">` | Structured tables, captions, and compact multi-column cards |
| **Target pacing** | `1–2` minutes per slide (more slides, lighter pages) | Self-contained comprehension without a presenter |
