# CLI Workflow, Rendering Pipeline & Troubleshooting

Verified against `@hyperframes/cli`, `@hyperframes/lint` (151 static rules), `@hyperframes/engine`, and `@hyperframes/producer` (`heygen-com/hyperframes` `7ffe83d`).

---

## 1. Environment & Project Setup

Requirements: **Node.js `>= 22.19`**, **FFmpeg / FFprobe**, and pinned Chromium (`headless-shell`).

```bash
npx hyperframes doctor --json          # Verify Node, FFmpeg/FFprobe, Chrome, disk/mem (gate on .ok)
npx hyperframes browser ensure         # Download/verify pinned Chromium build for deterministic pixels
npx hyperframes init my-video --skip-skills --resolution landscape   # Blank project (1920x1080 @ 30fps)
npx hyperframes init my-video --skip-skills --resolution portrait    # Vertical (1080x1920)
npx hyperframes capture https://brand.com -o brand-video --json      # Capture brand tokens, fonts, plates
```

Notes:
- Always pass `--skip-skills` in automated/agent runs unless explicitly installing HyperFrames' own skill pack.
- Treat `capture` non-zero exit, `ok: false`, or an output `BLOCKED.md` as a hard stop; retry into a fresh directory.
- Search ~448 reusable registry items (`210` blocks + `238` components) before building common UI/charts/transitions from scratch:
  `npx hyperframes catalog --tag transition --json` / `npx hyperframes add <slug>`.

---

## 2. Iterative Verification & Render Loop

Run commands in order—never skip `check` before `preview` or `render`:

1. **Inspect existing timeline (if editing):**
   ```bash
   npx hyperframes timeline --json      # Static clip tree with absStart, absEnd, file, durationSource
   npx hyperframes compositions --json  # Lists all data-composition-id blocks, durations, dimensions
   ```
2. **Fast static feedback while authoring:**
   ```bash
   npx hyperframes lint --json          # 151 static HTML/CSS/GSAP/media/font rules
   ```
3. **Full browser & craft verification gate:**
   ```bash
   npx hyperframes check --json --snapshots
   ```
   Runs static lint + single headless Chromium sweep measuring runtime errors, layout overflow/overlap/occlusion, `*.motion.json` sidecar assertions, WCAG AA contrast (`4.5:1` normal / `3:1` large `>=24px` or `>=19px` bold, providing `suggestedColor`), audio readability, and craft floors (`line_unread`, `dead_stretch`, `text_below_floor`, `first_frame_empty`, `film_silent`, `blank_span`).
   - Useful flags: `--samples 15`, `--at 1.5,4,7.25`, `--at-transitions`, `--safe-zone tiktok|reels|shorts`, `--frame-check`, `--caption-zone "x0=0;y0=.82;x1=1;y1=1"`, `--strict`.
   - **Critical:** If any static lint **error** exists, browser layout/contrast audits may be skipped (`browserSkipped: true` or `0 samples`); fix lint errors first.
4. **Visual pixel inspection (`snapshot` & `keyframes`):**
   ```bash
   npx hyperframes snapshot --review            # Writes beat sheet, seam strips (-0.2..+0.2s), 360px phone sheet
   npx hyperframes snapshot --range 3,5 --frames 8
   npx hyperframes snapshot --zoom "#cta"       # 3x high-DPI crop without changing layout
   npx hyperframes snapshot --at 4,0,4 --no-end # Determinism check: 4s before & after rewind must match
   npx hyperframes keyframes --shot motion.png --selector "#hero"
   ```
5. **Interactive Studio preview & deterministic render:**
   ```bash
   npx hyperframes preview --background         # Live Studio at http://localhost:<port>/#project/<name>
   npx hyperframes render --quality draft -o out-draft.mp4
   npx hyperframes render --quality delivery --fps 30 -o final.mp4
   ```

### Render Flags & Formats Reference

| Flag | Values / Notes |
| --- | --- |
| `--quality` | `draft` (fast iteration), `looks` (default, CRF 16 standard), `delivery` (`high`) |
| `--format` | `mp4` (default), `webm` / `mov` (alpha transparency), `gif` (2-pass palette, max 30 fps, prefer `--fps 15`), `png-sequence` (RGBA frames), `hls` (VOD directory) |
| `--resolution` | `landscape` (1080p), `portrait`, `square`, `landscape-1440p` / `portrait-1440p` / `square-1440p`, `landscape-4k` / `portrait-4k` / `square-4k` (uses `deviceScaleFactor`) |
| `--chroma-subsampling` | `420` (default) or `444` (sharp thin colored UI/text, SDR MP4 + software encoder only) |
| `--docker` | Reproducible containerized Chrome + FFmpeg encode across machines |
| `--variables` / `--variables-file` | Override `data-composition-variables` per render; add `--strict-variables` to reject typos |
| `--batch rows.json` | Batch-render templated variants (e.g. `-o "renders/{name}.mp4"`) |
| `--workers` | Parallel Chromium render workers (`~256 MB` RAM per worker); `auto` by default |
| `cloud` / `lambda` / `cloudrun` | Hosted cloud, AWS Lambda, or GCP Cloud Run renders (supports `24/25/30/60` fps) |

---

## 3. Asset, Font & Media Hygiene

- **Project-relative paths only:** Always use `assets/...` (no leading `/`), and never traverse above the project root with `../` (`invalid_parent_traversal_in_asset_path`). Inside `compositions/scene.html`, `assets/x.png` or `../assets/x.png` stay inside the project root (`../../assets/` escapes it).
- **Font loading (`fontRules`):**
  - **18 bundled families** resolve offline without `@font-face`: `Inter`, `Montserrat`, `Outfit`, `Nunito`, `Oswald`, `League Gothic`, `Archivo Black`, `Space Mono`, `IBM Plex Mono`, `JetBrains Mono`, `EB Garamond`, `Playfair Display`, `Source Code Pro`, `Noto Sans JP`, `Roboto`, `Open Sans`, `Lato`, `Poppins` (common system aliases like Helvetica/Arial map to nearest bundled family locally, but warn `system_font_will_alias` on distributed/Lambda renders).
  - Any custom font **requires** `@font-face` pointing to a `url('assets/fonts/Name.woff2')` inside the project (`font_family_without_font_face`); avoid `src: local(...)`-only declarations which fail in cloud/Docker renders (`font_face_local_only`).
  - When using Google Fonts links, append `&display=block` so Chromium never captures fallback-font flashes on frame `0`, and await `document.fonts.ready` *before* registering `window.__timelines[id]`.
- **Media tag rules:**
  - Never base64-encode large images/audio/video inline (`base64_media_prohibited`).
  - Never add `crossorigin` to `<video>`/`<audio>` (`media_crossorigin_breaks_preview`) or `preload="none"` (`media_preload_none`).
  - Never use self-closing `<video ... />` or `<audio ... />` (`self_closing_media_tag`).
  - Re-encode seek-heavy A-roll video clips with dense keyframes (`ffmpeg -g <fps>`) so non-linear frame extraction never stalls or freezes on long GOP intervals.
  - Probe final rendered audio with `npx hyperframes audio out.mp4 --json` and video streams with `ffprobe` to verify duration, resolution, peak loudness (`<= -1 dBTP`), and hit alignment.

---

## 4. Capture Fast Path vs. Screenshot Fallback & Troubleshooting

HyperFrames optimizes rendering via `BeginFrame` / `drawElement` (with static-frame dedup) and falls back to full `Page.captureScreenshot` when CSS features break paint-record capture (`filter: blur()`, `filter: drop-shadow()`, `backdrop-filter`, complex `clip-path`). Read the second line of `render` output (`beginframe capture` vs `screenshot capture`) to verify path.

| Symptom | Root Cause / Lint Code | Fix |
| --- | --- | --- |
| Render stalls 45s per scene, then shows static frames | Host `data-composition-id` != scene `#root` `data-composition-id` or `window.__timelines[key]`, or missing `data-no-timeline` (`timeline_id_mismatch`, `missing_data_no_timeline`) | Align all three IDs exactly, or add `data-no-timeline` on static compositions |
| Scene renders completely blank | Timeline registered before `document.fonts.ready` / async build (`gsap_timeline_registered_before_async_build`), or CSS `opacity: 0` paired with `tl.from(..., { opacity: 0 })` (`gsap_from_opacity_noop`), or `.clip` visibility tweened (`gsap_animates_clip_element`) | Register `window.__timelines[id]` at the **end** of async setup; animate child wrappers; use `fromTo` with explicit `opacity: 1` |
| Elements disappear behind root background | Negative `z-index` paints behind root's background (`negative_z_index`) | Add `isolation: isolate` on parent wrapper or use positive `z-index` |
| Cold render workers snap/jump at chunk seams | Relative `+=`/`-=` values with concurrent writers (`gsap_relative_value_second_writer`), `onUpdate` DOM measurements (`gsap_callback_dom_measurement`), missing `fromTo` after `onUpdate`, or unseeded `Math.random()` | Use explicit `fromTo` endpoints, measure geometry synchronously before timeline registration, seed RNG with `mulberry32` |
| Early frames occluded by full-screen overlay | Overlay starts visible before its reveal tween (`gsap_fullscreen_overlay_starts_visible`) | Set initial `opacity: 0` in CSS or standalone `gsap.set()` outside the timeline |
| First ~half of render is solid black | Too many `blur()`, `clip-path`, or `radial-gradient` layers (`>= 25` — `composition_heavy_overlay_count_high`) | Simplify layers, bake static backgrounds to raster PNGs, or hide inactive layers with `display: none` |
| `<audio>` missing from rendered MP4 | Missing `id` attribute (`media_missing_id`) or file unreadable/silent (`audio_source_rejected`) | Give every `<audio>` a unique `id`; run `npx hyperframes check --json` to verify audio streams |
| Element off-center after GSAP tween | CSS `transform: translateX(-50%)` combined with GSAP `xPercent: -50` (`gsap_css_transform_conflict`) | Remove CSS `transform`; pass `{ xPercent: -50, ... }` in `tl.fromTo()` |
| Slow ease-out tail stutters pixel-by-pixel | Tweening `left`/`top`/`fontSize`/`letterSpacing` (`gsap_non_transform_motion`) | Animate `x`/`y`/`scale` transforms (sub-pixel interpolated) |
| SVG draw-on stroke stays visible or shows dot | CSS multi-value `stroke-dasharray` (`svg_drawon_css_dasharray_conflict`) or `dash == gap == offset` on round cap (`svg_round_cap_hidden_dash`) | Remove CSS dasharray; set gap `1.2x` `pathLength` (`dasharray="100 120"`, `dashoffset="110"`) |
| Layout audit complains on deliberate design | Full-bleed bleed, overlapping type, or speaker cutout (`text_occluded`) | Apply narrowest opt-out: `data-layout-allow-overflow`, `data-layout-allow-overlap`, `data-layout-allow-occlusion`, `data-layout-allow-caption-zone`, or `data-layout-ignore` |
