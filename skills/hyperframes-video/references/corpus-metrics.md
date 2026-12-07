# Empirical Corpus Metrics

Quantitative and qualitative baselines distilled from the HyperFrames core framework repository, 26 production launch video compositions, 9 official examples, 448 registry blocks/components, and community production playbooks.

## Corpus Scope

| Source | Identifier / Commit | Scope Measured |
| --- | --- | --- |
| `heygen-com/hyperframes` | `7ffe83d` | `16` packages (`501,814` prod SLOC / `651,056` test SLOC, `1.30x` test ratio), `151` lint rules, `74` CLI/check codes, `9` official examples, `210` registry blocks, `238` registry components |
| `heygen-com/hyperframes-launches` | `d7ac350` | `20` launch directories comprising `26` distinct compositions (`159` HTML files, `133` sub-composition files, `44,471` authored SLOC) |
| Local community & guide docs | `HyperFrames_Guide.md`, `HyperFrames_Community_Showcases.md` | Jake Moran launch playbook (20M+ views), Bin Liu 2-prompt workflow, `frame.md` gallery, Midudev & creator workflows |

Excluded from composition SLOC and hazard measurements: `capture/`, `boards/`, `mockups/`, `background-studies/`, `contact-sheet*.html`, `preview.html`, `storyboard*.html`, `node_modules/`, and vendored `gsap.min.js`.

---

## Aggregate Production Baselines (`hyperframes-launches`, n = 26)

| Metric | Min | p25 | Median | p75 | p90 | p95 | Max | Target / Threshold |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Total film duration (s)** | `6.00` | `12.31` | `33.67` | `44.63` | `53.75` | `58.74` | `64.05` | Launch: `20–45s`; Sting: `6–16s` |
| **Mounted scenes (multi-scene films, n=15)** | `1` | `5` | `8` | `9.5` | `10.6` | `13` | `16` | Split complex films into modular scenes |
| **Mounted scene duration (s, n=113)** | `0.15` | `2.90` | `4.54` | `6.80` | `11.64` | `13.62` | `56.25` | Beat change every `2–4s`; holds `<= 3s` |
| **Authored SLOC per video** | `176` | `545` | `1,340` | `2,628` | `3,948` | `4,222` | `4,417` | Keep individual HTML files `<= 300` lines |
| **Lines per HTML file (n=159)** | `18` | `95` | `187` | `343` | `581` | `754` | `3,323` | `71.1%` are `<= 300` lines (`MAX_COMPOSITION_LINES`) |

### Resolution & Aspect Ratio Distribution

| Aspect Ratio | Projects (`n=26`) | Share | Resolutions Observed |
| --- | ---: | ---: | --- |
| `16:9` (Landscape) | `17` | `65.4%` | `1920x1080` (16), `3840x2160` 4K (1) |
| `1:1` (Square) | `8` | `30.8%` | `720x720` (5), `1080x1080` (3) |
| `9:16` (Portrait) | `1` | `3.8%` | `720x1280` (1) — plus `13` portrait blocks (`1080x1920` / `1440x2560`) in `registry/blocks` & `example/vignelli` (`1080x1920`) |

### GSAP Motion & Easing Profile (`n = 3,612` calls across 26 launches)

| GSAP Call | Count | Share | Empirical Takeaway |
| --- | ---: | ---: | --- |
| `.to(...)` | `1,963` | `54.3%` | Primary forward state transition after initial baseline |
| `.set(...)` | `1,224` | `33.9%` | Instant state swaps, hard cuts, caption hard-kills (`opacity: 0, visibility: "hidden"`), initial `gsap.set()` |
| `.fromTo(...)` | `418` | `11.6%` | Explicit two-endpoint anchor safe under cold/non-linear seek |
| `.from(...)` | `7` | `0.19%` | Almost completely avoided (`0.19%`) because host re-seeking drifts `.from()` baselines |

Top eases by usage: `power2.out` (`431`), `none` (`338` — linear progress/scroll/rotation/shader drivers), `power2.in` (`274` — fast exits), `power3.out` (`232`), `power2.inOut` (`110` — camera/panel moves), `expo.out` (`98` — signature crisp landings), `power1.inOut` (`87`), `power3.inOut` (`67`), `power1.out` (`66`), `power3.in` (`66`), `sine.inOut` (`64`), `power4.out` (`41`), `power1.in` (`39`), `springSoft` (`38`), `power4.in` (`32`).

### Architecture & Asset Adoption (`n = 26` launches)

- **Sub-composition encapsulation:** `101 / 133` (`75.9%`) sub-composition files wrap styles/markup/scripts inside `<template>` (documented canonical contract).
- **Audio & video tracks:** `17 / 26` (`65.4%`) include `<video>`; `15 / 26` (`57.7%`) include `<audio>` (all 11 single-file stings/WebGL loops omit audio or pair it in post; multi-scene films `> 15s` overwhelmingly carry music/VO/SFX).
- **Font hygiene:** `17 / 26` (`65.4%`) embed self-hosted `@font-face` `.woff2` fonts; `6 / 26` (`23.1%`) load Google Fonts with `display=block`; `3 / 26` rely on bundled system/Inter fonts.
- **GPU & procedural techniques:** `will-change` in `17 / 26` (`65.4%`), `filter: blur(...)` in `10 / 26` (`38.5%`), `backdrop-filter` in `7 / 26` (`26.9%`), `<canvas>` in `6 / 26` (`23.1%`), WebGL / Three.js in `4 / 26` (`15.4%`), seeded `mulberry32` PRNG in `3 / 26` (`11.5%`), `hf-seek` listener in `1 / 26`, CSS `@keyframes` in `1 / 26`.
- **Variables (`data-composition-variables`):** `0 / 26` in bespoke one-off launch films vs. `184 / 238` (`77.3%`) in reusable `registry/components` and `63 / 210` (`30.0%`) in `registry/blocks`.

---

## Determinism & Hygiene Verification (`hyperframes-launches`, `44,471` SLOC)

| Check | Total Hits | Rate / KLOC | Notes |
| --- | ---: | ---: | --- |
| `requestAnimationFrame()` | `0` | `0.00` | Strictly eliminated across all launches, examples, and 448 registry items |
| `Date.now()` / `new Date()` / `performance.now()` | `0` | `0.00` | Zero wall-clock dependence |
| Unseeded `Math.random()` / `gsap.utils.random()` | `0` | `0.00` | Seeded `mulberry32` used where randomness is needed (`03-message-sting`, `inspector-launch`, `k3-promo`) |
| Non-zero CSS `transition:` | `0` | `0.00` | Zero browser-clock transitions |
| GSAP `repeat: -1` | `0` | `0.00` | Zero infinite timeline repeats |
| `../` asset path traversal outside root | `0` | `0.00` | All asset URLs stay inside project root |
| Timed `<video>` missing `muted` / `data-has-audio` | `0` | `0.00` | 100% explicit audio posture |
| `setTimeout` in readiness poll (pre-registration) | `3` | `0.07` | `timeline-launch` polling `window.lottie` before registering timeline |
| `setTimeout` retry before DOM ready | `2` | `0.04` | `hyperframes-launch/compositions/canvas-close.html` DOM guard |
| Imperative `<video>` `.play()`/`.pause()` | `3` | `0.07` | Legacy `variables-launch` (preceded `imperative_media_control` lint rule) |
| Unguarded `tl.play()` | `1` | `0.02` | `texture-launch-video` guarded by `if (!window.__hyperframes)` |
| Dev-only `if (q.get('dev')==='1') tl.play()` | `34` | `0.76` | Safe standalone browser preview helper (`claude-paper-launch`, `spacex-launch`, `HF-heygen-stripe`, `sfx-music-launch`) |
| Layout prop tweens (`left`/`top`/`fontSize`) | `95` | `2.14` | Legacy pre-lint films (`claude-paper-launch`, `spacex-launch`, `inspector-launch`, `frame-md-launch-storyboard`, `cloud-render-launch`) — now blocked by `gsap_non_transform_motion` except inside `<canvas layoutsubtree>` |

---

## Per-Project Breakdown (`hyperframes-launches`)

| Project | Resolution | Duration | Sub-Comps | SLOC | V / A / Img / SVG / Cvs | Notable Patterns |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `claude-design-send-hyperframes-launch` | `1080x1080` | `49.28s` | `5` | `2,727` | `2 / 8 / 16 / 47 / 0` | `STORYBOARD.md`, trimmed zero-onset SFX, continuous pull across seam |
| `claude-paper-launch` | `1920x1080` | `53.30s` | `10` | `3,880` | `0 / 89 / 2 / 38 / 0` | Local `@font-face`, 89 audio cues, `?dev=1` preview |
| `cloud-render-launch` | `1920x1080` | `38.00s` | `9` | `1,009` | `13 / 34 / 2 / 5 / 0` | `STORYBOARD.md`, 13 video panels, 34 SFX/VO cues |
| `codex-five-hour-limit-replica` | `3840x2160` | `10.15s` | `3` | `272` | `1 / 0 / 0 / 8 / 0` | Native 4K UI replica |
| `figma-launch` | `1080x1080` | `64.05s` | `11` | `1,549` | `8 / 7 / 5 / 50 / 0` | Longest launch; 11 acts, `CustomEase`, Studio `data-hf-id` |
| `frame-md-launch-storyboard` | `1920x1080` | `60.25s` | `9` | `4,291` | `3 / 2 / 1 / 4 / 0` | Dedicated `quiet-captions` track, 9 scenes |
| `heygen-apple-motion/01-ui-sting` | `720x720` | `10.83s` | `0` | `479` | `0 / 0 / 7 / 3 / 0` | Single-file motion sting, `ledger.json`, local `.woff2` |
| `heygen-apple-motion/02-bouncy-ui` | `1080x1080` | `12.13s` | `0` | `798` | `0 / 0 / 0 / 3 / 0` | Single-file spring UI choreography |
| `heygen-apple-motion/03-message-sting` | `720x720` | `12.83s` | `0` | `485` | `0 / 0 / 8 / 3 / 0` | `mulberry32` seeded PRNG, frame-indexed `F(f)` timing |
| `heygen-apple-motion/04-generate-reel` | `720x1280` | `11.79s` | `0` | `444` | `3 / 0 / 0 / 5 / 0` | Vertical 9:16 reel, seek-safe `fromTo` anchors after `onUpdate` |
| `heygen-apple-motion/examples/instagram` | `720x720` | `10.83s` | `0` | `487` | `0 / 0 / 6 / 3 / 0` | Reskinned template variant of `01-ui-sting` |
| `heygen-apple-motion/examples/spotify` | `720x720` | `10.83s` | `0` | `493` | `0 / 0 / 6 / 3 / 0` | Reskinned template variant of `01-ui-sting` |
| `heygen-apple-motion/hero` | `720x720` | `54.20s` | `0` | `176` | `5 / 0 / 2 / 0 / 0` | Compilation hero stitch |
| `HF-heygen-stripe` | `1920x1080` | `38.70s` | `8` | `702` | `9 / 1 / 4 / 1 / 0` | A-roll + terminal + captions sub-comp architecture |
| `hyperframes-launch` | `1920x1080` | `49.77s` | `16` | `4,417` | `13 / 2 / 3 / 11 / 2` | 16 sub-comps, WebGL/CSS/GSAP/Three showcase, captions |
| `inspector-launch` | `1920x1080` | `44.97s` | `0` | `3,023` | `0 / 1 / 1 / 18 / 1` | Single-file canvas + SVG + `DESIGN.md` + `STORYBOARD.md` |
| `k3-promo` | `1920x1080` | `16.47s` | `0` | `1,721` | `0 / 0 / 0 / 3 / 1` | Generative canvas promo with `mulberry32` |
| `liquid-brand-refraction` | `1920x1080` | `6.00s` | `0` | `844` | `30 / 5 / 0 / 0 / 7` | Three.js `.glb` prism + `hf-seek` + `importmap` |
| `pr-to-video-launch` | `1920x1080` | `30.00s` | `10` | `1,320` | `2 / 23 / 6 / 12 / 0` | 10 focused sub-comps, 23 audio cues |
| `sfx-music-launch` | `1920x1080` | `33.80s` | `7` | `1,142` | `6 / 1 / 1 / 15 / 0` | `STORYBOARD.md`, master seam grammar (`maskOpen`, `explode`) |
| `spacex-launch` | `1920x1080` | `39.50s` | `7` | `4,016` | `0 / 16 / 2 / 49 / 0` | `frame.md` style tokens, SVG-heavy motion |
| `texture-launch-video` | `1920x1080` | `21.96s` | `0` | `2,330` | `1 / 0 / 0 / 0 / 2` | WebGL domain-warp shaders + `DESIGN.md` |
| `timeline-launch` | `1920x1080` | `33.53s` | `6` | `2,892` | `1 / 9 / 3 / 21 / 0` | Lottie + VO-aligned per-word timings + `STORYBOARD.md` |
| `variables-launch` | `1920x1080` | `43.60s` | `9` | `1,359` | `13 / 4 / 1 / 0 / 0` | `boards/storyboard.html`, 9 scenes |
| `vfx-heygen-combined` | `1920x1080` | `26.26s` | `1` | `2,215` | `2 / 0 / 3 / 7 / 6` | Three.js + WebGL + CSS VFX combined |
| `website-to-hyperframes` | `1920x1080` | `41.80s` | `2` | `1,400` | `11 / 28 / 5 / 12 / 0` | `STORYBOARD.md`, 28 audio clips, 11 videos |

## Legitimate Deviations & Context

1. **Single-file stings vs. multi-scene films:** Stings (`6–16s`, `0` sub-compositions) legitimately keep everything in `index.html` (`~444–798` SLOC), while multi-scene launch films (`20–64s`) decompose into `5–16` sub-compositions (`median 8`) under `compositions/` so each file stays readable (`median 187` lines).
2. **`?dev=1` preview playback:** Several launch compositions include `if (q.get('dev')==='1') tl.play()` (or `if (!window.__hyperframes) tl.play(0)`) purely for opening the raw HTML directly in a browser tab outside Studio; under HyperFrames `window.__hyperframes` is always defined, leaving the timeline paused for deterministic frame seeking.
3. **Pre-lint legacy patterns:** Older launches (`variables-launch`, `claude-paper-launch`, `spacex-launch`, `inspector-launch`) contain `left`/`top`/`fontSize` GSAP tweens (`95` hits, `2.14/KLOC`) and `<video>.play()` (`3` hits) or `<audio>` missing `id` (`8` instances). The core `@hyperframes/lint` package subsequently codified `gsap_non_transform_motion`, `imperative_media_control`, and `media_missing_id` specifically to eliminate those failure modes in new compositions.
