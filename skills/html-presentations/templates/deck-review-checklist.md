# Pre-Presentation Deck QA Checklist

Run through this checklist after generating or editing any HTML presentation and before delivering it to the user or stepping on stage.

## 1. Narrative, Density & Layout Variety
- [ ] **Density budget honored**: Speaker-Led slides stay `<= 45` words (`1–3` bullets); Reading-First slides stay `<= 80` words (`120` hard ceiling, never crammed).
- [ ] **No consecutive layout clones**: Adjacent slides never repeat the exact same `data-layout` blueprint (`cover`, `split-visual`, `kpi-grid`, `comparison`, `process-timeline`, `data-table`, `code-terminal`, `big-quote`).
- [ ] **Audience-only slide copy**: Zero speaker instructions or meta-labels (`"Option A"`, `"Preview"`, `"Speaker note:"`) appear on visible slides; presenter cues live inside hidden `<aside class="notes">`.

## 2. Visual Taste & Design Tokens (`frontend-design-taste` + `frontend-ui-components`)
- [ ] **Explicit Design Read**: Deck commits to a coherent surface posture, intentional font pairing (with offline system fallbacks), neutral foundation (`>= 85%`), and **1** primary accent.
- [ ] **Anti-slop clean**: Free of `#000`/`slate-950` radial purple-indigo haze, repetitive 3-card icon grids, nested cards-in-cards, eyebrow tags over every slide, and `TODO` stubs.
- [ ] **Tokenized colors & `--accent-ink`**: All colors trace to `:root` custom properties; text on `--accent` fills uses `--accent-ink` (`>= 4.5:1` WCAG AA contrast); zero hardcoded non-token hex/`rgb` literals in slide markup.
- [ ] **Projector-grade typography**: Body text is `>= 18px` (`>= 24px` Speaker-Led) at `1920×1080`; counters, timers, KPIs, and numeric table columns use `font-variant-numeric: tabular-nums`; headings use `text-wrap: balance`.
- [ ] **Optical polish**: Raised cards use `1px` hairlines (`box-shadow: 0 0 0 1px var(--border)`) and concentric radii (`outerRadius = innerRadius + padding`).

## 3. Fixed 16:9 Stage, Overflow & Media Framing
- [ ] **Viewport-locked scaling**: Slides render inside a `1920×1080` stage (`1080×1440` for `3:4` social) centered in a `100dvh` viewport (`overflow: hidden`); resizing from `1920×1080` down to `1280×720` and a mobile viewport scales uniformly without reflow or clipping.
- [ ] **Slide isolation**: Slides hide via `visibility: hidden; opacity: 0; pointer-events: none;` (never `display: none` alone).
- [ ] **Visual overlap check**: Inspected screenshots at `1280×720` and mobile widths confirm zero overflowing text, zero cut-off footers, and zero overlapping grid panels.
- [ ] **Framed media & `alt` text**: Every `<img>` declares `alt` and sits inside an `.img-frame` (`.img-frame.contain` for screenshots, diagrams, and logos).

## 4. Motion & Accessibility (`frontend-motion-craft`)
- [ ] **Compositor-only motion**: Slide transitions and `.reveal` entrances animate `transform`, `opacity`, and `clip-path` only (`--ease-out`), start at `>= scale(0.90)`, and never use `transition: all`, `ease-in`, or layout properties (`width`, `height`, `top`, `left`).
- [ ] **UI controls stay snappy**: Interactive chrome buttons settle in `< 300ms` (`scale(0.97)` on `:active`) and expose visible `:focus-visible` rings + `aria-label` on icon-only buttons.
- [ ] **Reduced motion supported**: `@media (prefers-reduced-motion: reduce)` collapses spatial transforms, staggers, and loops into crisp opacity fades.

## 5. Offline Portability, Presenter Mode & Export
- [ ] **Single-file runnable via `file://`**: All CSS and JS are inlined (no external unpinned CDN scripts/stylesheets); keyboard (`←/→`, `Space`, `Home/End`, `F`, `S`, `N`, `O`, `E`), touch swipe, and `#/N` hash navigation work cleanly offline.
- [ ] **Inline edit & save verified**: Pressing `E` (or using the `400ms` grace hover toggle) edits text cleanly and downloading saves clean HTML stripped of `contenteditable` artifacts.
- [ ] **Print-to-PDF verified**: `@page { size: 1920px 1080px; margin: 0; }` + `@media print` renders exactly one full-bleed slide per PDF page with controls hidden and fragments visible.
- [ ] **Static audit clean**: `node <skill-dir>/scripts/audit-deck.mjs <deck.html> --strict` exits `0` with zero errors or warnings.

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
