# Source Synthesis & Empirical Attribution

`html-presentations` synthesizes proven architectural patterns from two open-source HTML presentation skills while bridging them with the visual taste, motion engineering, and accessible component standards of this repository's frontend skill suite.

---

## 1. Inspected Source Repositories

| Source Repository | Core Strengths Inspected | Key Files & Artifacts Analyzed |
| --- | --- | --- |
| [`zarazhangrui/frontend-slides`](https://github.com/zarazhangrui/frontend-slides) | Single-HTML zero-dependency distribution; "Show, Don't Tell" 3-preview style discovery; fixed `1920×1080` scaled stage (`viewport-base.css`, `<deck-stage>`); progressive disclosure (`selection-index.json` -> `preview.md` -> `design.md`); Speaker-Led vs. Reading-First density modes; `E`-key `contenteditable` inline editing with `400ms` JS hover grace timeout; `python-pptx` extraction & Playwright PDF capture | `SKILL.md`, `STYLE_PRESETS.md` (`12` presets), `viewport-base.css`, `html-template.md`, `animation-patterns.md`, `bold-template-pack/selection-index.json` (`34` bold templates), `bold-template-pack/deck-stage.js`, `scripts/extract-pptx.py`, `scripts/export-pdf.sh` |
| [`lewislulu/html-ppt-skill`](https://github.com/lewislulu/html-ppt-skill) | Two-tier `:root` token system (`assets/base.css`) with `--accent-ink` contrast pairing; `36` swappable theme stylesheets; `36` single-page layout templates (`image-*` `.img-frame` / `.img-frame.contain` primitives); `15` full-deck scaffolds; dual-window `BroadcastChannel` + `?preview=N` presenter mode (4 draggable/resizable cards: Current, Next, Speaker Script, Timer); `N` notes drawer, `O` overview grid, `T` theme cycle; `@media print` `!important` pagination overrides; CJK typography guidance | `SKILL.md`, `assets/base.css`, `assets/fonts.css`, `assets/runtime.js`, `assets/animations/animations.css` (`27` CSS anims) + `fx/` (`20` canvas FX modules), `assets/themes/*.css` (`36` files), `templates/single-page/*.html` (`36` files), `templates/full-decks/*` (`15` decks), `references/presenter-mode.md`, `references/themes.md`, `references/layouts.md`, `references/authoring-guide.md` |

---

## 2. Architectural Synthesis Matrix

| Concern | `frontend-slides` Pattern | `html-ppt-skill` Pattern | Synthesized `html-presentations` Standard |
| --- | --- | --- | --- |
| **Distribution** | Single self-contained `.html` (inline CSS/JS) | Multi-file tree (`base.css` + `themes/*.css` + `runtime.js`) | **Single-file self-contained `.html` by default** (inline tokens, stage CSS, and runtime), runnable offline via `file://` |
| **Style Selection** | Interactive 3-preview visual comparison before building full deck | Pre-generation Q&A + `T`-key live theme switching across token files | **Design Read + 2–3 distinct visual HTML previews** before full build, backed by swappable `:root` token maps |
| **Stage & Scaling** | Fixed `1920×1080` stage scaled uniformly; `visibility`/`opacity` slide isolation | Fixed `1920×1080` `.deck` scaled via `--deck-scale` (with `1080×1440` `data-w/h` escape hatch) | **Fixed `1920×1080` stage (`100dvh` wrapper)** with `visibility`/`opacity`/`pointer-events` slide isolation and `.img-frame` ratio locks |
| **Theming & Tokens** | Preset CSS variables + inline custom CSS | `:root` semantic palette (`--bg`, `--surface`, `--text-1..3`, `--accent`, `--accent-ink`) | **Two-tier semantic `:root` variables** including mandatory `--accent-ink` (`>= 4.5:1`), zero hardcoded color literals in slides |
| **Presenter & Notes** | Optional `#speaker-notes` JSON postMessage in `<deck-stage>` | Full dual-window `BroadcastChannel` + `?preview=N` popup + `N` notes drawer + `O` overview | **Hidden `<aside class="notes">`** (`120–250` words) powering `S` dual-window presenter mode (with `file://` `postMessage` fallback) + `N` drawer + `O` overview |
| **Inline Editing** | Press-`E` `contenteditable` + `400ms` JS hover grace + `localStorage` autosave | Static authoring only | **Post-draft `E`-key inline edit** + `localStorage` autosave + **clean HTML `Blob` download** (strips transient edit attributes) |
| **PDF Export** | Headless Playwright PNG-to-PDF script (`export-pdf.sh`) + `@page` in `deck-stage.js` | `@media print` `!important` pagination overrides + headless Chrome PNG script | **Combined `@page { size: 1920px 1080px; margin: 0; }` + `@media print !important` rules** in every deck, plus optional headless Chromium fallback |

---

## 3. Empirical Defects Found in Sources & Explicitly Corrected

Inspecting the real source files and running our static auditor (`scripts/audit-deck.mjs`) across `html-ppt-skill/templates/full-decks/` (`15` decks, `119` slides) and `frontend-slides` internals surfaced six concrete pitfalls corrected in `html-presentations`:

1. **Missing `@media (prefers-reduced-motion: reduce)` in multi-file decks:** `html-ppt-skill/assets/base.css` relies on `animations.css` for reduced-motion guards; `8` of the `15` full-deck templates (`dir-key-nav-minimal`, `graphify-dark-graph`, `hermes-cyber-terminal`, `knowledge-arch-blueprint`, `obsidian-claude-gradient`, `testing-safety-alert`, `xhs-pastel-card`, and `xhs-white-editorial`) omit `animations.css` and ship transitions/animations with zero reduced-motion guard. `html-presentations` mandates `@media (prefers-reduced-motion: reduce)` in the base deck stylesheet.
2. **Stripped `:focus-visible` outline in `<deck-stage>`:** `frontend-slides/bold-template-pack/deck-stage.js` contained `.btn:focus-visible { outline: none; }` with no replacement ring, leaving keyboard toolbar users blind. `html-presentations` enforces visible `:focus-visible` rings on every interactive button.
3. **Missing `@page` sizing vs. missing `@media print`:** `frontend-slides/viewport-base.css` defines `@media print` without `@page`, while `html-ppt-skill/assets/base.css` omits `@page` across all `15` inspected full decks. Combining `@page { size: 1920px 1080px; margin: 0; }` with `!important` `@media print` rules eliminates cropped letter-page exports.
4. **Layout-thrashing CSS animations:** `html-ppt-skill/assets/base.css` animates `.progress-bar > span` via `width`, and `animations.css` animates `width` (`kf-type`) and `scale(0.6)` (`kf-zoom`). `html-presentations` replaces progress widths with `transform: scaleX(...)` and floors entrance scales at `>= 0.90`.
5. **Sub-18px body text & hardcoded inline colors at 1080p:** Several inspected templates (`obsidian-claude-gradient`, `knowledge-arch-blueprint`, `xhs-post`, `pitch-deck`) used inline hex/`rgba` overrides and `13–14px` body copy on `1920×1080` stages. `html-presentations` enforces `>= 18px` body text (`>= 24px` Speaker-Led) and token-only color styling.
6. **`file://` `BroadcastChannel` origin isolation:** Relying solely on `BroadcastChannel` for presenter sync can fail under `null`-origin `file://` execution in strict browsers; pairing `BroadcastChannel` with `window.opener`/`postMessage` and an inline `N`-key drawer ensures universal offline operation.
