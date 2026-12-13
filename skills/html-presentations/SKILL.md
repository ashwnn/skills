---
name: html-presentations
description: Create, review, and audit local, runnable, exportable zero-dependency HTML presentations—combining visual style discovery, fixed 16:9 viewport-locked staging, token-based theming, presenter mode with speaker notes and timer, inline editing, and print-to-PDF export. Composes explicitly with frontend-design-taste, frontend-motion-craft, and frontend-ui-components. Use when building pitch decks, technical talks, demos, reading handouts, converting PPTX to HTML, or auditing HTML slide decks.
metadata:
  version: "1.0.0"
  tags: "presentations, slides, html, design, motion, accessibility, export"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# HTML Presentations

Build **single-file, zero-dependency HTML presentations** that open directly via `file://` in any browser, render crisply at a fixed `16:9` stage across projectors and phones, support presenter notes and inline editing, and export cleanly to PDF. This skill synthesizes visual exploration and fixed-stage mechanics (`frontend-slides`) with token theming and presenter tooling (`html-ppt-skill`), composed over `frontend-design-taste`, `frontend-motion-craft`, and `frontend-ui-components`.

## When to Use

- Building a new presentation, pitch deck, technical talk, workshop, or async reading handout from topic notes or structured copy.
- Converting an existing `.pptx` deck into a modern local HTML presentation.
- Auditing or refactoring an `.html` slide deck for density, overflow, offline portability, accessibility, motion safety, or print-to-PDF readiness.

## End-to-End Creation Workflow

### 1. Discovery & Density Calibration
Clarify requirements in one concise turn (or propose defaults if rich material is already supplied):
- **Audience, goal & length:** Target viewers, slide count, language/CJK needs, and provided images/logos.
- **Density mode (pick one):**
  - **Speaker-Led** (talks, keynotes): `<= 45` words/slide, `1–3` bullets, `>= 24px` body at `1080p`, detail moved to `<aside class="notes">`.
  - **Reading-First** (reports, async memos): `<= 80` words/slide (`120` ceiling), structured tables/cards/diagrams, `>= 18px` body at `1080p`.
- Do **not** ask about inline editing during discovery—include `E`-key editing post-draft by default unless a locked export is requested. If converting `.pptx`, extract slide titles, text, images, and notes first, confirm the outline, then continue to Step 2.

### 2. Design Read & Visual Style Previews ("Show, Don't Tell")
Before authoring the full deck, write a 3–4 line **Design Read** (`frontend-design-taste`) naming the audience, surface posture, font pairing, neutral canvas + **1** primary accent, and dials (`DESIGN_VARIANCE`, `VISUAL_DENSITY`, `MOTION_INTENSITY` on `1–10`).

Then generate **2–3 distinct single-slide title previews** (`style-a.html`, `style-b.html`, `style-c.html`) using real deck title/copy—for instance: a restrained baseline, a bold editorial/high-contrast system, and a context-specific wildcard.
- Never print internal workflow labels (`Option A`, `Preview`, `Template`, file paths, or audience notes) on preview slides.
- Build the full deck only after the user selects or blends a direction.

### 3. Build the Single-File 16:9 HTML Deck
Author one self-contained `.html` file (CSS and JS inline; local images relative in `assets/`) obeying these structural invariants:
- **Viewport-locked `1920×1080` stage:** Wrap slides inside a `100vw × 100dvh` (`overflow: hidden`) host and uniformly scale `.deck-stage` (`1920×1080`, or `1080×1440` for `3:4` social) using `min(vw / w, vh / h)`. Never reflow slide content per screen size—letterbox/pillarbox cleanly.
- **Zero-overflow slide isolation:** Keep `.slide { overflow: hidden; }` and switch visibility via `visibility`, `opacity`, and `pointer-events` (never `display: none` alone, which flex/grid layout rules can override). Split content into continuation slides rather than shrinking body copy below `18px`.
- **Two-tier semantic tokens:** Define all surfaces, ink ramps, borders, radii, fonts, and `--accent` / `--accent-ink` (`>= 4.5:1` contrast) in `:root`. Never put raw hex/`rgb` colors in slide markup. Support runtime theme swapping (`T`) with token maps when requested.
- **Non-repeating layout cadence:** Never use the same `data-layout` blueprint on adjacent slides. Alternate `cover`, `section-divider`, `split-visual`, `stat-highlight`, `kpi-grid`, `comparison`, `process-timeline`, `data-table`, `code-terminal`, `big-quote`, and `closing-cta`.
- **Navigation, presenter mode & inline editing:** Wire `←/→`, `Space`, `Home/End`, `PgUp/PgDn`, `F` (fullscreen), `O` (overview), `S` (dual-window presenter popup with Current/Next previews, `<aside class="notes">`, and `tabular-nums` timer), `N` (single-window notes drawer fallback), passive touch swipe, `#/N` hash links, and `E` (`contenteditable` + `400ms` JS hover grace + clean HTML download).
- **PDF export readiness:** Ship `@page { size: 1920px 1080px; margin: 0; }` plus `!important` `@media print` overrides so Print → Save as PDF outputs one full-bleed slide per page with controls hidden and fragments settled.

### 4. Automated Audit & Visual QA
Run the zero-dependency static auditor before finalizing:
```sh
node <skill-dir>/scripts/audit-deck.mjs path/to/presentation.html --strict
```
Works identically with `bun <skill-dir>/scripts/audit-deck.mjs`. Pass `--json` for structured findings. Inspect rendered screenshots at `1280×720` and a mobile viewport (checking panel overlap, not just `scrollHeight`), verify Print-to-PDF preview, and review [`templates/deck-review-checklist.md`](templates/deck-review-checklist.md).

### 5. Delivery & Export
Clean up any temporary preview folder, summarize file path and keyboard shortcuts (`←/→`, `F`, `S`, `N`, `O`, `E`, `Ctrl/Cmd+S`), and offer Print-to-PDF or headless screenshot export guidance.

## Composing Sibling Frontend Skills

| Sibling Skill | Applied Discipline in HTML Presentations |
| --- | --- |
| **`frontend-design-taste`** | Design Read + taste dials; ban `#000`/`slate-950` purple-indigo glow clichés, 3-card icon clones, and eyebrow wallpaper; enforce `>= 85%` neutral surface + `1` accent, `>= 4.5:1` AA contrast, `1px` hairlines, concentric radii (`outer = inner + pad`), `tabular-nums`, and `text-wrap: balance`. |
| **`frontend-motion-craft`** | Compositor-only slide & `.reveal` transitions (`transform`, `opacity`, `clip-path`); `--ease-out` curves (`cubic-bezier(0.23, 1, 0.32, 1)`); `< 300ms` UI controls (`100–160ms` `scale(0.97)` press); `>= scale(0.90)` entries (never `scale(0)`); `<= 320ms` total stagger; zero `transition: all`, `ease-in`, or `width`/`top` animations (use `scaleX()` for progress bars); mandatory `@media (prefers-reduced-motion: reduce)`. |
| **`frontend-ui-components`** | Semantic `:root` token separation (`--accent-ink` paired with `--accent`); native `<button type="button">` controls with `aria-label` (zero clickable `<div>`/`<span>`); high-contrast `:focus-visible` rings (never raw `outline: none`); `alt` on `<img>`; clean `.card`, `.img-frame`, `.pill`, code, and table primitives. |

## Quantitative Slide Baselines

| Metric | Speaker-Led Target | Reading-First Target | Audit Limit |
| --- | --- | --- | --- |
| Stage canvas / padding | `1920×1080` (`72px 96px`) | `1920×1080` (`72px 96px`) | `16:9` locked (`100dvh` host) |
| Words per slide (excl. notes) | `<= 45` (`~25` ideal) | `<= 80` (`<= 120` ceiling) | `> 80` warn · `> 120` error |
| Bullets / cards per slide | `1–3` bullets · `<= 3` cards | `<= 6` bullets · `<= 6` cards | Split overflow to next slide |
| Body / title font at `1080p` | `>= 24px` / `>= 56px` | `>= 18px` / `>= 44px` | Floor `>= 18px` body |
| Adjacent identical layouts | `0` consecutive repeats | `0` consecutive repeats | Max `1` in a row |
| Slide / UI motion duration | `240–420ms` / `< 300ms` | `200–350ms` / `< 300ms` | Reduced motion `120–200ms` |
| Speaker notes cadence | `120–250` words (`150–300` CJK) | Optional summary cues | Hidden in `<aside class="notes">` |

## Supporting Material

- [`references/deck-architecture-and-layouts.md`](references/deck-architecture-and-layouts.md) — Single-HTML structure, `1920×1080` scaling math, `.img-frame` framing, two-tier `:root` tokens (`--accent-ink`, CJK), layout catalog, and density budgets.
- [`references/presenter-editing-and-export.md`](references/presenter-editing-and-export.md) — Keyboard/touch navigation, `S`-key dual-window presenter mode + `N` drawer, `E`-key inline edit + clean HTML download, `@page` / `@media print` PDF export, and `.pptx` conversion.
- [`references/design-and-motion-integration.md`](references/design-and-motion-integration.md) — Concrete bridge integrating `frontend-design-taste`, `frontend-motion-craft`, and `frontend-ui-components` onto widescreen slides.
- [`references/source-synthesis.md`](references/source-synthesis.md) — Empirical attribution of `zarazhangrui/frontend-slides` and `lewislulu/html-ppt-skill` plus defects caught and corrected.
- [`references/metrics.json`](references/metrics.json) — Machine-readable stage, density, typography, motion, and static-audit thresholds.
- [`scripts/audit-deck.mjs`](scripts/audit-deck.mjs) — Zero-dependency Node/Bun static deck auditor (`--help`, `--json`, `--strict`, `--exclude`).
- [`templates/deck-review-checklist.md`](templates/deck-review-checklist.md) — Pre-presentation visual, overflow, presenter, and PDF export checklist.
