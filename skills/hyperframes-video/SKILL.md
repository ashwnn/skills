---
name: hyperframes-video
description: Create, edit, storyboard, audit, and render deterministic programmatic videos with HyperFrames (HTML, CSS, GSAP, Canvas/WebGL, audio, and captions rendered frame-by-frame to MP4/WebM). Use when building launch videos, explainers, social vertical clips, data motion graphics, or reviewing HyperFrames compositions for seek determinism and visual craft.
license: Apache-2.0
metadata:
  version: "1.0.0"
  tags: "video, hyperframes, motion-graphics, gsap, programmatic-video, deterministic-rendering"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# HyperFrames Video

Create and audit deterministic programmatic videos using **HyperFrames** (HTML/CSS/GSAP/Canvas/WebGL -> frame-accurate MP4), calibrated against the core HyperFrames framework (`heygen-com/hyperframes` `7ffe83d`, `151` static lint rules, `74` CLI/check codes, `448` registry blocks/components, `9` official examples) and **26 production launch films** (`heygen-com/hyperframes-launches` `d7ac350`, `44,471` authored SLOC).

> **Core thesis:** HyperFrames renders by spawning parallel headless Chromium workers that seek non-linearly (`window.__hf.seek(t)`). Every frame `t` must be a **pure function of timeline time**—never wall clocks, animation loops, or unseeded randomness.

## When to Use

- Creating launch videos, motion stings, explainers, 9:16 social clips, data graphics, or shader/3D scenes in HyperFrames.
- Structuring root `index.html`, `compositions/*.html` scenes, audio/SFX mixes, and captions.
- Debugging blank renders, 45s readiness stalls, chunk-seam snaps, font fallbacks, or layout/contrast failures.
- Auditing any HyperFrames project against empirical production baselines.

## End-to-End Video Workflow

1. **Frame the story & numeric spec (films `> 15 s`):** Anchor on **one viewer takeaway** and one real task flowing hook -> payoff (`STORYLINES.md`). Turn subjective adjectives into exact hexes, font px, damping ratios, and frame counts in `SPEC.md` (or `frame.md` / `DESIGN.md`). Capture brand tokens/screens (`npx hyperframes capture <url> --json`) and rebuild only the UI slice each beat needs at **1.6–2× scale**—never invent mockups.
2. **Approve stills before animating (`STORYBOARD.md`):** Pose one hero still per shot (`boards/storyboard.html`), confirm frame `0` is never blank (social thumbnail), and verify legibility at `360 px` phone width.
3. **Author deterministic compositions:** Scaffold via `npx hyperframes init <dir> --skip-skills` (`landscape` `1920x1080`, `portrait` `1080x1920`, or `square` `1080x1080`) and check reusable registry blocks (`npx hyperframes catalog` / `add`). Keep `index.html` lean (mounts, `<video>`, `<audio>`, master seams) and put scenes in `<template>` files under `compositions/`.
4. **Sync sound & captions:** Films `> 15 s` require a music bed (`-16 to -14 LUFS`, `<= -1 dBTP`) and zero-onset SFX `~33 ms` after visual impact. Keep captions on one `data-track-kind="captions"` host with inline `TRANSCRIPT`.
5. **Audit, gate, preview & render:**
   ```bash
   bun <skill-dir>/scripts/audit-hyperframes.mjs .
   npx hyperframes check --json --snapshots
   npx hyperframes snapshot --review
   npx hyperframes preview --background
   npx hyperframes render --quality delivery -o final.mp4
   ```

## Non-Negotiable Invariants

1. **Triple ID alignment:** Host `data-composition-id`, sub-composition `#root` `data-composition-id`, and `window.__timelines["<id>"]` key must match verbatim (add `data-no-timeline` on static roots/hosts). Never `add()` a scene timeline to the root timeline.
2. **Root vs. `<template>` boundary:** Root `index.html` is a full `<!doctype html>` document; sub-compositions wrap styles, markup, and scripts in `<template>` with `#root { position: absolute; inset: 0; }`.
3. **Half-open clip contract:** Every timed element uses `class="clip"`, `data-start`, and `data-duration` in local seconds (`[start, start + duration)`). Never use deprecated `data-end` or `data-layer`, and never tween `display`, `visibility`, or `autoAlpha` on a `.clip` element—animate a child wrapper instead.
4. **Pure function of `t` (zero wall clocks or unseeded RNG):** Never use `requestAnimationFrame()`, `Date.now()`, `new Date()`, `performance.now()`, `setInterval()`, non-zero CSS `transition:`, `repeat: -1`, or unseeded `Math.random()` / `gsap.utils.random()`. Use `mulberry32` for seeded randomness and `hf-seek` + `window.__hf.buildReady` for Canvas/Three.js/WebGL.
5. **Seek-safe GSAP only:** Use `.fromTo()`, `.to()`, and `.set()` (`.from()` is `0.19%` of production calls because re-seeking drifts baselines). Never tween layout/reflow properties (`left`, `top`, `margin*`, `fontSize`, `letterSpacing`) outside `<canvas layoutsubtree>`, never mix CSS `transform` with GSAP transforms without `.fromTo()`, and register `window.__timelines[id]` **at the end** of async `document.fonts.ready` setup.
6. **Declarative media ownership:** Every `<audio>` requires a unique `id` (or it is omitted from the render mix). Every timed `<video>` requires `muted` or `data-has-audio="true"`. Never call `.play()`, `.pause()`, or set `.currentTime` in scripts, and never add `crossorigin` or `preload="none"`.
7. **Self-contained assets & pinned fonts:** Keep asset URLs project-relative (`assets/...`, never climbing above project root with `../`). Fonts outside the 18 bundled families require `@font-face` pointing to `assets/fonts/*.woff2` (add `&display=block` on Google Fonts links).
8. **Caption hard-kill & overflow discipline:** Keep captions `position: absolute` with `overflow: visible`, compute size via `fitTextFontSize` adjusted for emphasis `scale`, and append `tl.set(group, { opacity: 0, visibility: "hidden" }, end)` after every exit fade.
9. **Legibility & perception floors:** Keep reading text `>= 2.6%` of the canvas short side (`>= 28 px` at `1080p`), hold lines at least `0.75 * (0.5 + 0.3 * words)` seconds (`>= 2.0 s` final line), avoid `> 3.0 s` static dead stretches, and keep 9:16 key content inside `y: 288..1248, x: 120..888` (`780` below `y=840`).
10. **Compositor hygiene:** Keep blur/clip-path/radial-gradient overlays `< 25` per file and isolate negative `z-index` elements with `isolation: isolate`.

## Empirical Baselines & Targets

| Metric | Corpus Baseline (`hyperframes-launches`, `n=26`) | Target / Gate |
| --- | --- | --- |
| **Film duration** | Median `33.7 s` (`p25 12.3s`, `p90 53.8s`) | Launches `20–55 s`; stings `6–16 s` |
| **Mounted scenes (multi-scene, `n=15`)** | Median `8` scenes (`range 1–16`), `4.54 s` median scene | Modularize complex films under `compositions/` |
| **HTML file size (`n=159` files)** | Median `187` lines (`71.1% <= 300` lines) | `<= 300` structural lines / file (`<= 3` timed leaves) |
| **Aspect ratios** | `65.4%` `16:9` · `30.8%` `1:1` · `3.8%` `9:16` | Native framing (never squeeze 16:9 into 9:16) |
| **GSAP `.from()` share** | `0.19%` (`7 / 3,612` calls) | `<= 1.0%` (prefer `.fromTo()` / `.to()`) |
| **Clock / RNG / `transition:` hazards** | `0.00 / KLOC` across all launches & 448 registry items | `0` (`--strict` gate) |
| **Reading hold / Type floor** | `0.5s + 0.3s/word` · `>= 2.6%` short side (`28px@1080p`) | `0` `line_unread` / `text_below_floor` warnings |

Run the zero-dependency static auditor on any project or collection:

```bash
bun <skill-dir>/scripts/audit-hyperframes.mjs /path/to/project --json
node <skill-dir>/scripts/audit-hyperframes.mjs /path/to/project --strict
```

## Supporting Material

- [`references/composition-and-timeline.md`](references/composition-and-timeline.md) — seek-safe architecture, `<template>` sub-compositions, GSAP rules, `hf-seek` / Three.js / WebGL / Lottie runtimes, and overlays.
- [`references/visual-craft-and-pacing.md`](references/visual-craft-and-pacing.md) — storyboarding, `SPEC.md`, real-UI capture, pacing budgets, easing/transitions, 9:16 safe zones, audio, and captions.
- [`references/cli-rendering-and-troubleshooting.md`](references/cli-rendering-and-troubleshooting.md) — CLI workflow (`init`, `capture`, `check`, `snapshot`, `preview`, `render`), font/asset loading, and symptom-to-fix table.
- [`references/corpus-metrics.md`](references/corpus-metrics.md) and [`references/metrics.json`](references/metrics.json) — empirical measurements across `hyperframes`, `hyperframes-launches`, examples, and registry.
- [`templates/storyboard-and-review-checklist.md`](templates/storyboard-and-review-checklist.md) — pre-animation storyboard and pre-render QA checklist.
- [`scripts/audit-hyperframes.mjs`](scripts/audit-hyperframes.mjs) — zero-dependency Node/Bun static auditor (`--json`, `--strict`, `--exclude`, `--help`).
