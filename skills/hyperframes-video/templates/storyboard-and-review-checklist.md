# HyperFrames Storyboard & Pre-Render Review Checklist

Use this checklist before animating (Phases 1–2) and before running the final `delivery` render (Phases 3–4).

## Phase 1: Context, Story & Numeric Spec
- [ ] **One takeaway defined:** Stated the single concept/claim the viewer should remember (`STORYLINES.md`).
- [ ] **Three angles explored (for films `> 15 s`):** Chose one coherent spine (a real task, data item, or character) rather than a list of 3 unrelated feature cards.
- [ ] **Numeric `SPEC.md` written:** Replaced every vague adjective ("modern", "clean", "premium", "dynamic") with exact canvas `W x H`, `fps`, palette hexes, font families/weights/px, spring damping, frame durations, and an explicit `BANNED` defaults list.
- [ ] **Real brand & UI sources gathered:** Brand tokens and real product UI extracted via `npx hyperframes capture <url>` / Figma / real screenshots (rebuilt cleanly at `1.6–2×` scale where needed); zero invented dashboards or memory-drawn logos.
- [ ] **Audio plan decided:** Films `> 15 s` have a music bed (`-16 to -14 LUFS`, `<= -1 dBTP`), zero-onset SFX mapped to real cursor clicks/cuts, and VO (only if requested) paced at `~2.2 words/sec`.

## Phase 2: Stills Storyboard (Approve Before Animating)
- [ ] **Contact sheet posed:** Built one key still frame per shot (`STORYBOARD.md` + `boards/storyboard.html`) with real copy, fonts, and colors.
- [ ] **Frame 0 thumbnail check:** `t = 0` opens immediately on the hook/subject/headline—never black, empty background, or a lone logo.
- [ ] **Story reads without motion or sound:** Reading the contact sheet thumbnails in order tells the pitch; no abstract placeholder shapes need explaining.
- [ ] **360 px phone legibility:** All reading text is `>= 2.6%` of the canvas short side (`>= 28 px` at `1080p`), and key headlines remain readable at `360 px` preview width.

## Phase 3: Deterministic Composition & Timeline Hygiene
- [ ] **Root & sub-composition IDs match:** Every host `data-composition-id` === scene `#root` `data-composition-id` === `window.__timelines["<id>"]` key (or `data-no-timeline` for static roots/hosts).
- [ ] **No root `<template>` wrapper:** Root `index.html` is a full HTML document; sub-compositions under `compositions/` wrap styles/DOM/scripts in `<template>` with `#root { position: absolute; inset: 0; }`.
- [ ] **All timed elements valid:** Every clip has `class="clip"`, `data-start`, `data-duration` (no `data-end` / `data-layer`), and stays within root `data-duration`.
- [ ] **Zero wall-clock or unseeded randomness:** Zero `requestAnimationFrame`, `Date.now()`, `new Date()`, `performance.now()`, unseeded `Math.random()`, `gsap.utils.random()`, `repeat: -1`, or non-zero CSS `transition:`. Randomness uses `mulberry32` or seeded PRNG.
- [ ] **Seek-safe GSAP tweens:** Used `.fromTo()` / `.to()` / `.set()` (never `.from()` inside sub-compositions; `immediateRender: false` on repeated `.fromTo()`). No `left`/`top`/`fontSize`/`letterSpacing` motion; no `visibility`/`display`/`autoAlpha` tweened directly on `.clip` elements; no CSS `transform` clashing with GSAP transforms.
- [ ] **Timeline registered last:** `window.__timelines[id] = tl;` runs *after* `document.fonts.ready` / DOM setup completes.
- [ ] **Media & fonts clean:** Every `<audio>` has a unique `id`; every timed `<video>` has `muted` or `data-has-audio="true"`; no `play()`/`pause()`/`.currentTime =` calls on `<video>`/`<audio>`; no `crossorigin`; custom fonts use `@font-face` to `assets/fonts/*.woff2`; asset paths stay inside project root (`assets/...`).
- [ ] **Captions (if present):** Hosted on one `data-track-kind="captions"` container, inline `TRANSCRIPT`, `position: absolute`, `overflow: visible`, `fitTextFontSize` adjusted for emphasis `scale`, and `tl.set(group, { opacity: 0, visibility: "hidden" }, end)` kill.
- [ ] **Automated script audit clean:** `bun <skill-dir>/scripts/audit-hyperframes.mjs .` reports `0` errors.

## Phase 4: Browser Gate, Visual Review & Render
- [ ] **`npx hyperframes check --json --snapshots` passes:** `ok: true`, `browserSkipped: false`, `0` contrast failures, `0` layout errors, `0` `*.motion.json` failures.
- [ ] **Craft warnings triaged:** Verified `line_unread` (`0.5s + 0.3s * words`, `>= 2s` on final line), `dead_stretch` (`<= 3s`), `text_below_floor`, `blank_span`, and `film_silent`—fixed or explicitly marked (`data-hold`, `data-layout-allow-blank`) in `REVIEW.md`.
- [ ] **Safe zones verified:** Content inside 90% action-safe / 80% title-safe; vertical 9:16 key elements inside `y: 288..1248, x: 120..888` (narrowing right to `780` below `y=840`).
- [ ] **Review sheets inspected:** Checked `npx hyperframes snapshot --review` (`review-beats.jpg`, `review-seam-NN.jpg`, `review-phone.jpg`) and `snapshot --at T,0,T` seek-determinism match.
- [ ] **Rendered output verified:** `npx hyperframes render --quality delivery -o final.mp4` -> `ffprobe` confirms expected `W x H`, `fps`, `data-duration`, and `npx hyperframes audio final.mp4 --json` confirms sound presence & loudness.

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
