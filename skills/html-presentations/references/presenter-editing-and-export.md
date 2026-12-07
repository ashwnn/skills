# Presenter Mode, Inline Editing, PDF Export & PPTX Migration

A high-craft HTML deck is not finished when slide 1 renders—it must survive live dual-screen delivery, last-minute typo fixes five minutes before going on stage, and clean `16:9` PDF distribution.

---

## 1. Keyboard, Touch & Deep-Link Navigation Engine

Bind navigation cleanly across desktop keyboards, presentation clickers (which emit `ArrowLeft` / `ArrowRight` / `PageUp` / `PageDown`), touch screens, and URL hashes.

### Standard Shortcut Map
| Input | Action | Guardrails |
| --- | --- | --- |
| `ArrowRight`, `Space`, `PageDown` | Next slide | Ignore when `e.target.isContentEditable` or inside `INPUT`/`TEXTAREA`/`SELECT` |
| `ArrowLeft`, `PageUp` | Previous slide | Ignore modified chords (`metaKey`, `ctrlKey`, `altKey`) |
| `Home` / `End` | Jump to first / last slide | Update URL hash via `history.replaceState(null, '', '#/' + (i + 1))` |
| `1`–`9` (`0` = 10) | Quick jump to slide `N` | Guard against edit mode and modifier keys |
| `F` | Toggle browser Fullscreen | Call `document.documentElement.requestFullscreen()` with fallback |
| `S` | Open dual-window Presenter View | Sync via `BroadcastChannel` + `window.opener`/`postMessage` bridge |
| `N` | Toggle single-window Notes drawer | Essential fallback when popups are blocked or only 1 screen exists |
| `O` | Toggle Overview thumbnail grid | Scale miniature `1920×1080` clones inside a `4`-column CSS grid |
| `T` | Cycle embedded theme presets | Optional; syncs active tokens to presenter previews |
| `E` | Toggle inline `contenteditable` mode | Saves edits to `localStorage`; pair with `Ctrl/Cmd+S` clean HTML download |
| `Esc` | Close Overview / Notes / exit Edit mode | Never close the deck unexpectedly |

### Passive Touch Swipe Hygiene
```javascript
let x0 = 0, y0 = 0, t0 = 0, tracking = false;
const isInteractive = (el) => !!el?.closest('button, a, input, textarea, [contenteditable="true"], .overview, .notes-overlay');

document.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1 || isInteractive(e.target)) { tracking = false; return; }
  x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); tracking = true;
}, { passive: true });

document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1) tracking = false; // Yield immediately to pinch-zoom
}, { passive: true });

document.addEventListener('touchend', (e) => {
  if (!tracking) return;
  tracking = false;
  const t = e.changedTouches?.[0];
  if (!t || Date.now() - t0 > 800) return;
  const dx = t.clientX - x0, dy = t.clientY - y0;
  if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? idx + 1 : idx - 1);
}, { passive: true });
```
Keeping listeners `{ passive: true }` ensures browser pinch-zoom and accessibility panning never freeze or throw passive-listener warnings.

---

## 2. Dual-Window Presenter Mode (Notes + Timer)

### Speaker Notes Authoring Rules
1. **Strict audience isolation:** Place all presenter cues inside `<aside class="notes">...</aside>` inside each `<section class="slide">`, styled with `.notes, .speaker-notes { display: none !important; }`. Never leak speaker-only text ("Note: mention X here") onto visible slide surfaces.
2. **Cue-based scannability:** Write `120–250` English words (`150–300` CJK characters) per slide for a `1.5–3.0 min/slide` cadence. Format as short spoken-tone paragraphs with `<strong>` anchor phrases and isolated transition lines so the speaker recognizes the next beat in `< 1s` of peripheral glance.

### Dual-Screen Popup Architecture (`S` Key)
Pressing `S` opens a popup window (`window.open('', 'presenter', 'width=1280,height=820')`) containing four functional zones:
1. **Current Slide Preview:** Pixel-perfect scaled `1920×1080` preview.
2. **Next Slide Preview:** Shows upcoming slide (or `— END OF DECK —` on the final slide) so the speaker prepares transitions before advancing.
3. **Speaker Script:** Scrollable `18–20px` high-contrast pane displaying the current slide's `<aside class="notes">` HTML.
4. **Elapsed Timer & Controls:** `tabular-nums` `MM:SS` timer, `Slide X / Total` counter, `Prev` / `Next` buttons, and `Reset` (`R`) timer trigger.

### Reliable Preview & `file://` Sync Strategy
- **Pixel-perfect preview rendering:** On HTTP or same-origin URLs, iframes loading `?preview=N` render the exact deck CSS at `1920×1080` scaled down via `transform: scale()`, and slide changes dispatch `postMessage({ type: 'preview-goto', idx })` with zero iframe reload flicker.
- **`file://` null-origin resilience:** Several browsers partition `BroadcastChannel` or restrict cross-frame `iframe` scripting under `file://` (`null` origin). Always pair `BroadcastChannel` with a direct `presenterWin.postMessage` / `window.opener.postMessage` channel AND clone the active `.slide` DOM node (or render an inline `N`-key notes drawer) as a zero-failure offline fallback.
- **Security escaping:** When serializing `<aside class="notes">` HTML into an inline presenter `<script>`, escape `<` (`JSON.stringify(notes).replace(/</g, '\\u003c')`) so a literal `</script>` snippet inside technical notes cannot prematurely terminate the popup's script block.

---

## 3. Post-Draft Inline Editing (`E` Key) & Clean HTML Export

Include lightweight inline editing by default (unless the user requests a locked/read-only export). Never ask the user to configure editing controls during initial discovery.

### Avoiding the CSS Sibling Hover Trap
Do **not** reveal a hidden edit toggle via `.edit-hotzone:hover ~ .edit-toggle`. Because hidden buttons start with `pointer-events: none`, moving the cursor off the hotzone toward the button immediately drops `:hover` and hides the toggle before the user can click.

Use a **JavaScript `400ms` grace timeout** on both the corner hotzone and the toggle button (`mouseenter` clears timeout and adds `.show`; `mouseleave` sets a `400ms` timeout before removing `.show`), alongside direct `E` keyboard toggle (ignoring when already editing inside `[contenteditable="true"]`).

### Clean HTML Save (`Ctrl/Cmd+S` or Save Button)
1. **Live autosave:** Persist edited slide innerHTML in `localStorage` keyed by document pathname/title so accidental refreshes retain changes.
2. **Clean serialization on download:** Before building a `Blob` (`text/html;charset=utf-8`) for `<a download="presentation-edited.html">`, clone `document.documentElement`, strip temporary UI state (`contenteditable` attributes, `.edit-active` / `.show` classes, transient presenter/overview overlays), reset slide `0` as `.active`, and serialize `<!DOCTYPE html>\n` + `clone.outerHTML`. Never ship a saved file littered with `contenteditable="true"` artifacts.

---

## 4. Print & `16:9` PDF Export (`@media print` + `@page`)

Browser **Print → Save as PDF** (`Cmd/Ctrl+P`) produces crisp, selectable vector text and sharp SVG diagrams when `@page` and `@media print` neutralize screen scaling.

### Mandatory Combined Print CSS
```css
@page {
  size: 1920px 1080px;
  margin: 0;
}

@media print {
  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  html, body {
    width: 1920px !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: visible !important;
    background: none !important;
  }

  .deck-viewport {
    position: static !important;
    display: block !important;
    overflow: visible !important;
  }

  .deck-stage {
    position: static !important;
    width: auto !important;
    height: auto !important;
    transform: none !important;
    overflow: visible !important;
  }

  .slide {
    position: relative !important;
    inset: auto !important;
    display: flex !important;
    visibility: visible !important;
    opacity: 1 !important;
    pointer-events: auto !important;
    transform: none !important;
    width: 1920px !important;
    height: 1080px !important;
    break-after: page;
    page-break-after: always;
    break-inside: avoid;
  }

  .slide:last-child {
    break-after: auto;
    page-break-after: auto;
  }

  /* Reveal any scroll/transition fragments in their settled end state */
  .reveal, [data-anim] {
    opacity: 1 !important;
    transform: none !important;
    filter: none !important;
    animation: none !important;
  }

  .deck-controls,
  .progress-bar,
  .notes-overlay,
  .overview,
  .edit-hotzone,
  .edit-toggle {
    display: none !important;
  }
}
```
Why `!important` matters here: theme or layout selectors (such as `.theme-dark .slide`) carry `(0,2,0)` specificity and silently override bare `.slide` `(0,1,0)` pagination resets unless marked `!important`.

### Headless Chromium Export Fallback
When a deck relies on runtime canvas charts (`<canvas>`), custom webfont servers, or fixed-DPI raster handouts, run headless Chromium (`--headless=new --print-to-pdf` or step through `#/1`..`#/N` at `1920×1080` or `1280×720` compact mode, forcing `.reveal` visibility and waiting for `document.fonts.ready`). Remind users that exported PDFs capture settled visual states—animations and interactive hover states are omitted.

---

## 5. PPTX-to-HTML Migration Workflow

When converting an existing `.pptx` deck into a modern local HTML presentation:
1. **Extract structured content:** Parse slide numbers, titles, text runs, speaker notes, and embedded picture blobs (for example with Python's `python-pptx` writing `extracted-slides.json` + `assets/slideN_imgM.ext`).
2. **Confirm outline & prune noise:** Summarize extracted titles, bullet density, and image inventory for the user. Flag slides exceeding `80` words for splitting and discard decorative PowerPoint clipart.
3. **Run Style Discovery (Phase 2):** Never mimic default PowerPoint bullet templates or absolute pixel coordinates. Re-skin the extracted structure through 2–3 distinct HTML style previews.
4. **Rebuild semantically:** Map each extracted slide to an appropriate non-repeating layout (`split-visual` with `.img-frame.contain` for diagrams, `kpi-grid` for metrics, `comparison` for two-column tables) and transfer PowerPoint speaker notes verbatim into hidden `<aside class="notes">` elements.
