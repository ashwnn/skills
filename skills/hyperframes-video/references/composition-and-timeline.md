# Composition Format, Timeline Mechanics & Deterministic Rendering

HyperFrames renders HTML to MP4 by spawning headless Chromium capture workers that seek the timeline non-linearly to arbitrary frame timestamps (`window.__hf.seek(t)` / `hf-seek`) via Chrome `BeginFrame` or screenshot capture. Because cold render workers jump directly into the middle of a render chunk instead of playing forward from `t = 0`, **every visual property on screen at frame `t` must be a pure function of `t` alone**.

---

## 1. Project Anatomy & Root vs. Sub-Compositions

```text
my-video/
├── index.html               # Root composition: declares variables, mounts scenes, audio, master seams
├── compositions/
│   ├── scene-01-hook.html   # Sub-composition wrapped in <template> with #root
│   └── captions.html        # Single caption host (data-track-kind="captions")
├── assets/
│   ├── fonts/               # Self-hosted .woff2 fonts
│   ├── sfx/                 # Zero-onset trimmed SFX (.mp3/.wav)
│   └── *.mp4 / *.png / *.svg
├── SPEC.md                  # Numeric director's brief
├── frame.md / DESIGN.md     # Brand & visual identity tokens
└── STORYBOARD.md            # Scene-by-scene beats & boards/storyboard.html
```

### Root `index.html` Contract
- **Must be a full HTML document** (`<!doctype html><html>...</html>`), **never** wrapped in `<template>` (`standalone_composition_wrapped_in_template`).
- **Root element attributes** (typically `<div id="root" ...>`):
  - `data-composition-id="<id>"` (required; unique within the file — `root_missing_composition_id`, `duplicate_composition_id`)
  - `data-width="<px>"` and `data-height="<px>"` (required — `root_missing_dimensions`; must match `html, body` CSS and `<meta viewport>` to prevent `root_dimensions_mismatch` clipping)
  - `data-start="0"` and `data-duration="<seconds>"` (root duration is authoritative: overruns are truncated, early ends hold the last frame)
  - Optional `data-fps="<n>"` (default `30`), `data-motion-blur="on"` (render-time path smear for fast 2D movers)
- **Root `<script>`**: creates one paused GSAP root timeline and registers it under the exact root `data-composition-id`:
  ```html
  <script>
    window.__timelines = window.__timelines || {};
    const tl = gsap.timeline({ paused: true });
    // Only seam transitions or root-level media overlays live here
    window.__timelines["main"] = tl;
  </script>
  ```
- **What belongs in `index.html`:** Sub-composition hosts (`data-composition-src="compositions/..."`), `<video>`, `<audio>`, and master seam transitions. Avoid embedding multi-scene DOM trees directly inside `index.html` (`nested_structure_needs_subcomposition`, `timeline_track_too_dense`).

### Sub-Composition (`compositions/*.html`) Contract
In `hyperframes-launches`, **101 of 133 (`75.9%`)** sub-composition files use the canonical `<template>` fragment wrapper:

```html
<template>
  <style>
    #root {
      position: absolute;
      inset: 0;
    }
  </style>
  <div id="root" data-composition-id="intro" data-width="1920" data-height="1080">
    <h1 id="intro-headline" class="clip" data-start="0.4" data-duration="3">Hello</h1>
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(
      "#intro-headline",
      { opacity: 0, y: 24 },
      { opacity: 1, y: 0, duration: 0.35, ease: "expo.out" },
      0.4,
    );
    window.__timelines["intro"] = tl;
  </script>
</template>
```

Critical sub-composition invariants:
1. **Triple ID match:** Host `data-composition-id`, inner `#root`'s `data-composition-id`, and `window.__timelines["<id>"]` must be identical (`timeline_id_mismatch`). A mismatch stalls every render for the **45-second** readiness timeout and renders static frames.
2. **Never nest timelines manually:** Do **not** call `masterTl.add(sceneTl)`. HyperFrames discovers `window.__timelines[id]` and drives each sub-composition on its host's `[data-start, data-start + data-duration)` clock; manual nesting double-seeks the scene.
3. **Never size `#root` in fixed pixels inside `<template>`:** Use `position: absolute; inset: 0;` and declare `data-width` / `data-height` matching the host. Style the root via `#root`, not a class (`subcomposition_root_styled_by_class`); linked external stylesheets cannot style `#root` by ID (`subcomposition_linked_style_names_root_id`).
4. **Prefix element IDs per scene** (`#intro-headline`, `#hero-cta`) so IDs stay unique when `compositionLoader` mounts scenes into the host DOM.
5. **Do not inherit styles/scripts outside `<template>`:** Anything outside `<template>` in a sub-composition fragment is dropped at mount (`subcomposition_style_outside_template`).
6. **Static scenes:** If a root or host has no timeline (`gsap` or `hf-seek`), add `data-no-timeline` on its `data-composition-id` element, otherwise the producer polls for 45 s (`missing_data_no_timeline`).

---

## 2. Clips, Timing Windows & Studio Lanes

- **Clip contract:** Every timed element carries `class="clip"`, `data-start` (seconds, local to its declaring file), and `data-duration` (seconds). Never use deprecated `data-end` or `data-layer` (`deprecated_data_end`, `deprecated_data_layer`).
- **Half-open visibility `[start, start + duration)`:** A clip is visible while `start <= t < start + duration`. An end-state keyframe placed exactly at `start + duration` is never rendered; land exits just before `end` (e.g., `end - 0.01` or `end - duration`) or place an instant `tl.set(..., end)` kill.
- **Relative start syntax:** `data-start="intro + 0.5"` (spaces around `+` required). Missing IDs or cycles silently evaluate to `0`.
- **Nested clips count from composition `0`:** A timed element nested inside another timed element still evaluates `data-start` in composition-local seconds (not parent-relative) and is visible only during the intersection with its parent (`nested_clip_never_visible`).
- **Media timing:** Time `<video>` directly—never put `data-start`/`data-duration` on a wrapper `<div>` around a `<video>` (`video_nested_in_timed_element`). `<video>` / `<audio>` without `data-duration` use probed media length; `<img>` defaults to `3 s`.
- **Studio lanes (`data-track-index`):** Purely organizational in Studio (`z-index` controls paint order). Non-overlapping scenes share lane `1`; overlays share the next lane; music gets its own lane; voiceover gets its own lane; SFX share a lane unless overlapping.
- **File modularity budgets (`@hyperframes/lint`):** Keep each HTML file `<= 300` structural lines (`composition_file_too_large` — `71.1%` of launch files stay `<= 300` lines, median `187`) and `<= 3` non-media/non-mount timed elements (`timeline_track_too_dense`).

---

## 3. Seek-Safe GSAP Rules

Across 3,612 GSAP calls in `hyperframes-launches`, **99.81% use `.to()`, `.set()`, or `.fromTo()`**; `.from()` appears in only **0.19% (7 calls)**.

1. **Prefer `.fromTo()` over `.from()`:** Host re-seeking re-initializes scene state; `.from()` captures its baseline once and drifts on rewind/scrub.
2. **Repeated `.fromTo()` on one target:** Add `immediateRender: false` on every `.fromTo()` after the earliest-positioned one (`gsap_repeated_fromto_without_baseline`), otherwise the last-authored `from` state leaks before the first tween runs.
3. **Never tween `display`, `visibility`, or `autoAlpha` on `.clip`:** HyperFrames owns `.clip` visibility (`gsap_animates_clip_element`). Animate a child wrapper instead. Inside a scene, hide/show nested layers with `autoAlpha`, not bare `visibility` (`gsap_nested_visibility`).
4. **Initial hidden state:** Put `opacity: 0` in CSS or an immediate standalone `gsap.set("#el", { opacity: 0 })` *outside* the timeline—never `tl.set("#el", { opacity: 0 }, 0)` (`gsap_timeline_set_initial_hide`, which leaves frame `t = 0` visible), and never pair CSS `opacity: 0` with `tl.from(..., { opacity: 0 })` (`gsap_from_opacity_noop` animates `0 -> 0`). If an element starts hidden in CSS and uses `tl.fromTo()`, always include `opacity: 1` (or `autoAlpha: 1`) in the **to** object (`gsap_cold_seek_hidden_fromto_missing_reveal`).
5. **Never mix CSS `transform` with GSAP transforms without `.fromTo()`:** GSAP bakes existing CSS transforms on seek (`translateX(-50%)` + `xPercent: -50` doubles to `-100%` — `gsap_css_transform_conflict`). Remove CSS `transform` and declare `{ xPercent: -50, ... }` inside `tl.fromTo()`.
6. **Transforms only—no layout/reflow tweens:** Never tween `left`, `top`, `right`, `bottom`, `margin*`, `letterSpacing`, `wordSpacing`, `fontSize`, or `roundProps` (`gsap_non_transform_motion`). Layout props snap to integer pixels during slow ease-out tails and visibly stutter. (Exception: DOM elements inside `<canvas layoutsubtree>` rasterize sub-pixel via html-in-canvas.)
7. **Post-`onUpdate` anchor rule:** If a tween updates an element via `onUpdate` (such as an arc path), subsequent tweens on that element must use explicit `tl.fromTo(..., { immediateRender: false })` anchors (`04-generate-reel/index.html`) because cold-seeking workers skip earlier `onUpdate` side effects.
8. **No relative values (`+=`/`-=`) under concurrent writers or `repeatRefresh: true`:** Cold workers evaluate from different seek states (`gsap_relative_value_second_writer`, `gsap_repeat_refresh_relative_value`).
9. **No runtime DOM measurements inside callbacks or function values:** Measure layout synchronously *before* registering the timeline, never inside `onUpdate`, `tl.call()`, or `(i, target) => ...` (`gsap_callback_dom_measurement`, `gsap_function_value_hazard`). Note GSAP function values pass `(index, target, targets)`—calling DOM methods on the first numeric arg throws.
10. **Register timeline last:** When awaiting `document.fonts.ready` or script loads, execute `window.__timelines[id] = tl;` at the **end** of the async block after all tweens are added (`gsap_timeline_registered_before_async_build`).
11. **Do not store `tl.to()` return values as tweens:** `tl.to()` returns the `Timeline`, not a `Tween` (`gsap_timeline_return_used_as_tween`). Use `gsap.to(...)` + `tl.add(tween, t)` if you need a tween reference.
12. **Finite repeats only:** Use `repeat: Math.max(0, Math.floor(totalDuration / cycleDuration) - 1)` — never `repeat: -1` (`gsap_infinite_repeat`) or `Math.ceil(...) - 1` (`gsap_repeat_ceil_overshoot`).

---

## 4. Non-Determinism Ban List & Custom Runtimes (Canvas, Three.js, WebGL, Lottie)

Every occurrence of the following is banned in production compositions (`0.00 / KLOC` across all 26 launches and 448 registry items):

| Hazard | Why It Breaks Frame Capture | Deterministic Replacement |
| --- | --- | --- |
| `requestAnimationFrame()` | Runs on browser vsync, decoupled from frame-by-frame seek | `window.addEventListener("hf-seek", (e) => renderAt(e.detail.time))` or GSAP timeline proxy `{ t: 0 }` |
| `Date.now()`, `new Date()`, `performance.now()` | Frozen or divergent wall clock across capture workers | Derive everything from `e.detail.time` / timeline position; pass fixed date string to `new Date("2026-01-01")` |
| `Math.random()`, `gsap.utils.random()`, `crypto.randomUUID()` | Re-rolls per worker/chunk, causing particle jumps at chunk seams | Precompute with `mulberry32(seed)` (used in `03-message-sting`, `inspector-launch`, `k3-promo`) or `anime.createSeededRandom` |
| `setInterval()` / animation `setTimeout()` | Drift against seek clock | Timeline callbacks or `e.detail.time` thresholds |
| CSS `transition:` (non-zero) | Interpolates on wall-clock time; unseekable across workers | Explicit GSAP `.fromTo()` / `.to()` tweens on state changes |
| `video.play()`, `pause()`, `.currentTime =` | Fights HyperFrames' frame extractor (`imperative_media_control`) | Declarative `data-start`, `data-duration`, `data-media-start`, `data-playback-rate` |

### Custom `hf-seek`, WebGL & Three.js Protocol
For procedural `<canvas>`, Three.js, or path-traced scenes (e.g., `liquid-brand-refraction`, `path-traced-3d`):
1. Register async GPU/model setup on `window.__hf.buildReady["<key>"] = setupPromise`, awaiting `renderer.compileAsync(scene, camera)` (never `scheduler.yield()`, which starves `compileAsync` timers).
2. Create WebGL contexts with `preserveDrawingBuffer: true` (`domain-warp-dissolve.html`, `liquid-pop-v2.js`).
3. Render strictly inside `hf-seek`:
   ```js
   window.addEventListener("hf-seek", (e) => {
     const promise = renderFrameAt(e.detail.time);
     if (promise) e.detail.waitUntil(promise); // synchronous call
   });
   renderFrameAt(0);
   ```
4. Clamp GLSL Fresnel/dot products on **both** bounds (`pow(1.0 - clamp(dot(n, v), 0.0, 1.0), exp)`) to avoid `NaN`/black artifacts from GPU floating-point overshoot (`shader_unbounded_cosine_pow`).
5. **CSS `@keyframes` / WAAPI / Lottie:** CSS `@keyframes` must use finite `animation-iteration-count` and `animation-fill-mode: both` with `data-start`. WAAPI animations must be `pause()`d after creation with `fill: "both"` and `delay`. Lottie/dotLottie uses `autoplay: false`, explicit `loop`, local `.wasm`/ESM bundle, and `window.__hfLottie.push(player)`.

---

## 5. Compositing, Layering & Heavy-Overlay Hygiene

- **Negative `z-index` trap:** A negative `z-index` element paints behind its nearest stacking context's content—if its parent is the composition root with an opaque background, it vanishes silently (`negative_z_index`). Fix by setting `isolation: isolate` on the parent wrapper or using non-negative `z-index` values in DOM order.
- **Heavy-overlay ceiling:** Keep elements carrying `filter: blur(...)`, non-`none` `clip-path`, or `radial-gradient(...)` under **25 per composition** (`composition_heavy_overlay_count_high`); `~40+` such layers cause Chromium's capture pipeline to stall or output black frames.
- **Root fill rule:** Do not put background fills on the `#root` element when using shader transitions or HDR media; place backgrounds on a full-bleed child `div` with `position: absolute; inset: 0;`.
- **Variables (`data-composition-variables`):** Reusable blocks/components declare typed JSON variable schemas (`string`, `number`, `color`, `boolean`, `enum`, `font`, `image`) on `<html>` or root div and bind via `data-var-text`, `data-var-src` (keeping a valid fallback `src`), CSS `var(--id)`, or `window.__hyperframes.getVariables()`.
