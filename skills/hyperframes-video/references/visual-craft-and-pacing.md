# Visual Craft, Storyboarding, Pacing & Audio Synchronization

Distilled from `hyperframes-launches` (26 production films), `HyperFrames_Guide.md`, `HyperFrames_Community_Showcases.md`, and the HyperFrames craft/layout audit engines (`craftAudit.ts`, `safeAreas.ts`).

---

## 1. Pre-Production: Story -> Spec -> Real UI -> Storyboard

Skipping pre-production produces "AI-generated" slop: floating dark cards, generic fade-ups, and disconnected feature lists. Follow the proven launch workflow:

1. **Context dump & single spine:** Capture what is launching, source material (docs/PR/screens), target aspect ratio, rough length, and **the one thing a viewer must remember**. Anchor films `> 15 s` on one concrete viewer task (one prompt, PR, or query flowing hook -> payoff) rather than a feature list.
2. **Generate divergent story angles (`STORYLINES.md`):** Sketch 3–5 genuinely distinct world/device/form combinations before writing HTML (e.g., *one continuous take*, *object-to-object morph chain*, *cut-on-the-beat*, *match cuts*, *endless zoom*, *moment in someone's day*).
3. **Turn every adjective into numbers (`SPEC.md`):** Never specify "premium, modern, clean, dynamic". Pin exact hex grounds, grain/vignette %, exact font families/weights/px/tracking, spring damping ratios, frame-counted beats, and an explicit **BANNED** list:
   - *BANNED by default (unless brand-mandated):* dark void with small UI floating in the center; unmotivated glow/bloom/particles; purple/blue mesh gradients & glass cards; cream-paper + serif + mono `01/02` caps template; every beat fading & sliding up; 3-cards-in-a-row / KPI grids; titles drifting/breathing while read; corner HUD brackets; docked corner logos; opening on a lone prompt box typing.
4. **Real UI only:** Invented mockups destroy credibility (`launch.md`).
   - Run `npx hyperframes capture <url> --json` to extract real brand fonts, `.woff2` files, palette tokens, logos, and `1920`-wide full-page plates.
   - Rebuild only the UI slice each beat needs at **1.6–2× scale** on a clean stage (never small full-page screenshots floating in void, and never tilt product UI in 3D).
   - Never substitute a camera pan over a static screenshot for real UI interaction—animate clicks, traces drawing, panels morphing, and results populating.
5. **Approve still storyboard first (`STORYBOARD.md` + `boards/storyboard.html`):** Pose one still frame per shot at its hero moment, snapshot them as a contact sheet, verify legibility and story progression *without* motion, and lock before animating.

---

## 2. Duration, Scene Pacing & Shot Budgets

Measured across `hyperframes-launches` (`n = 26` productions):

| Format / Scope | Empirical Range | Target Pacing & Structure |
| --- | --- | --- |
| **Motion stings & vertical reels** | `6.0–16.5 s` (`0` sub-comps) | Continuous single-canvas morphs (`01-ui-sting`, `04-generate-reel`, `liquid-brand-refraction`) |
| **Feature launch films** | `20–55 s` (median `33.7 s`, p75 `44.6 s`) | `5–11` mounted scenes (median `8`), `4.54 s` median scene length (`p25 2.9 s`, `p75 6.8 s`) |
| **Full product / story films** | `45–64 s` (max `64.05 s`) | Hook (`~8%`) -> Tension (`~12%`) -> Reveal (`~8%`) -> Proof (`~40%`, 3–6 verbs) -> Payoff (`~20%`) -> Claim (`~8%`) -> End card (`~8%`, `1.5–3 s` hold) |

### Automated Craft Audit Limits (`craftAudit.ts`)
`npx hyperframes check` automatically evaluates an 8 fps sweep against hard perception floors:

- **First-frame thumbnail (`first_frame_empty`):** Frame `t = 0` must never be blank/solid background or occluded by an overlay—social players freeze frame `0` as the thumbnail. Open with the hero object, face, or bold hook already visible.
- **Line reading hold (`line_unread`):**
  $$\text{Target hold (s)} = 0.5 + 0.3 \times \text{words}$$
  Check warns below `75%` of target (`0.4 s` absolute floor for `1–2` word chapter flashes; **`>= 2.0 s`** mandatory floor for the film's final closing line). Cut words rather than shrinking type or rushing reads.
- **Dead-stretch ceiling (`dead_stretch`):** No `> 3.0 s` window with zero visual change (excluding the final `3 s` end card or elements explicitly tagged `data-hold`).
- **Blank-span ceiling (`blank_span`):** Never leave `>= 0.5 s` of empty stage between hard cuts (unless tagged `data-layout-allow-blank`).
- **Type size floor (`text_below_floor`):** Reading text held `>= 0.5 s` must be **`>= 2.6%` of the canvas short side** (`>= 28 px` at `1080p`, `>= 19 px` at `720p`, `>= 56 px` at `4K`). Title headlines sit at `4–9%` of frame height (`43–97 px` at `1080p`), portrait titles `~1.35×` landscape, and hero words can span `60–90%` of canvas width.

---

## 3. Resolution, Aspect Ratios & Safe Zones

Corpus breakdown (`hyperframes-launches`): **16:9** `65.4%` (`1920x1080`, `3840x2160`), **1:1** `30.8%` (`1080x1080`, `720x720`), **9:16** `3.8%` (`720x1280`, plus 13 `1080x1920` / `1440x2560` vertical templates in `registry/blocks`). Never letterbox/squeeze a 16:9 video into 9:16—recompose vertically with single centered subjects and stacked beats.

### Safe-Zone Geometry (`packages/core/src/safeAreas.ts`)
- **Universal margins:** Action-safe = **90%** (`5%` inset each edge); Title-safe = **80%** (`10%` inset each edge: `x: 192..1728, y: 108..972` on `1920x1080`).
- **Vertical 9:16 platform UI clear bands** (avoiding status bar, top search, right like/share rail, and bottom caption/handle overlay):

| Zone Preset | Reference Canvas | Clear Box `[top, bottom, left, right]` |
| --- | --- | --- |
| **Combined 9:16 (`outside_safe_zone` default)** | `1080 x 1920` | `y: 288..1248`, `x: 120..888` (narrows right edge to **`780 px`** below `y = 840` for TikTok's action rail) |
| **YouTube Shorts** (`--safe-zone shorts`) | `1080 x 1920` | `y: 288..1248`, `x: 48..888` |
| **TikTok** (`--safe-zone tiktok`) | `720 x 1280` | Upper band `y: 160..560, x: 80..640`; lower band `y: 560..840, x: 80..520` |
| **Instagram Reels** (`--safe-zone reels`) | `%` (`100 x 100`) | `y: 14%..65%`, `x: 6%..94%` |

---

## 4. Motion Choreography, Easing & Transitions

### Easing by Role (Empirical Corpus Grammar)
Do not put `power2.out` with `0.5s` on every element. Assign curves by physical role:
- **Hero arrivals:** Long-tail deceleration (`expo.out`, `power4.out`, `power3.out`, or explicit `EO = p => 1 - Math.pow(2, -10 * p)`). Land titles cleanly, then hold them **dead still** while reading.
- **Exits:** `40–50%` shorter than arrivals, accelerating out (`power2.in`, `power3.in`, `power4.in`). Exit in one smooth gesture—never slide, stop, then exit.
- **Camera moves & morphs:** Symmetric `power2.inOut` or `power3.inOut`.
- **Linear (`none`):** Strictly for rotations, progress bars, continuous scroll/pan, or shader time drivers (`338` uses across launches).
- **Springs:** Damping `1.0` = crisp no-bounce; `0.7–0.85` = refined (`springSoft` / `back.out(1.4)`); `0.4–0.6` = playful (`back.out(2)`). Bounce position/scale only—never opacity or color.
- **Overlap & staggers:** Start the next beat when the current move is `30–50%` complete. Stagger letters `~1 frame` (`33 ms`), words `60–120 ms`, list items `40–80 ms`.
- **Cursor choreography:** Oversized pointer (`4–7%` of frame), enters from off-screen, presses on `scale: 0.85–0.90` (`0.10 s` `power2.in` -> `0.20 s` `power2.out`), triggering the next screen/ripple on the exact press frame.

### Motivated Seam Transitions (`hyperframes-launches`)
Pick **3–5 transition families** per film (at most 1/3 hard cuts between beats; never crossfade unrelated worlds):
1. **Cut-the-curve (directional handoff):** Outgoing scene accelerates off-axis (`xPercent: -13`, `0.26s`, `power2.in`) while incoming scene enters on the same vector at peak velocity (`power4.out`).
2. **Zoom-through / Inverse zoom-through:** Click or hero element scales past frame (`scale: 1 -> 2.5` or `0.8 + blur(10px)`) with matching Z-direction on incoming scene (`1.25 + blur -> 1.0`, `expo.out`).
3. **Center mask-open / Explode-out:** Terminal/modal pops from center (`scale: 0.04 -> 1`, `expo.out`) and blasts out (`scale: 1.55`, `filter: blur(18px)`, `opacity: 0`, `power2.in`, `0.34 s` — `sfx-music-launch`).
4. **Shared-element morph:** Button -> card -> container (`width`/`height`/`borderRadius` on a single DOM node, e.g., `04-generate-reel`).
5. **Color flood / Blur swap / Iris:** Ground shifts (`~0.4 s`, `power2.inOut`), `clip-path: circle()` opens from click coordinates (`0.15 s`), or content blurs out/in (`8 px`, `0.13–0.20 s`) over a persistent stage.

---

## 5. Audio, Voiceover & Captions

### Audio Mixing & Synchronization
- **Rule of `15 s` (`film_silent`):** Any narrative/launch film `> 15 s` requires a music bed and motivated SFX unless explicitly silent.
- **Mandatory `id` & track hygiene:** Every `<audio>` tag MUST have a unique `id` (`media_missing_id`) and non-overlapping `data-track-index` (if two clicks overlap, place them on separate track indices or lanes).
- **Audio levels:** Music under voiceover sits around `data-volume="0.14"`; keep individual sources `<= -1 dBTP` true peak and final social mix at **`-16 to -14 LUFS`** (`npx hyperframes normalize-audio`). Avoid sub-150 Hz-only beds that vanish on phone speakers.
- **Sync & zero-onset SFX:** Place SFX so the peak lands **1 frame (`~33 ms`) after** visual contact, and strip leading silence from raw click/whoosh assets (`claude-design-send-hyperframes-launch` notes trimming `43–394 ms` silence so clicks hit on the press frame). Fire SFX at press (`scale: 0.90`), not release.
- **Voiceover pacing:** TTS speaks at **`~2.2 words/sec`** (`~19 words` per `9 s` scene, `<= 155` words for `30–90 s`, `<= 400` words overall). Reveal UI elements across the back half of a scene as the voice names them; never duplicate spoken sentences verbatim as on-screen titles.

### Captions (`captions.md` & `captions.ts` Rules)
1. **Single captions track:** Host all captions in one sub-composition with `data-track-kind="captions"`.
2. **Inline transcript:** Embed `var TRANSCRIPT = [{ "id": "w0", "text": "...", "start": 0.1, "end": 0.5 }, ...]` inline rather than `fetch()` (`caption_transcript_not_inline`). Drop Whisper hallucinated trailing `"Thank you."` inside final silences.
3. **Group sizing & placement:** `2–3` words (high energy) or `3–5` (conversational). Use `position: absolute` (never `relative` — `caption_container_relative_position`), full-width centered text alignment (not `left: 50%; transform: translateX(-50%)`), `overflow: visible` (`caption_overflow_clips_scaled_words`), landscape `80–120 px` from bottom, portrait `y <= 1248` (`>= 672 px` from bottom).
4. **Fit & emphasis:** Size via `window.__hyperframes.fitTextFontSize(text, { fontFamily, fontWeight, maxWidth })` (`maxWidth` `1600` landscape / `900` portrait divided by peak emphasis `scale` — `caption_fittext_scale_mismatch`). Put `textShadow` on active word spans, not the group container (`caption_textshadow_on_group_container`).
5. **Mandatory hard kill:** End every caption group exit tween with `tl.set(groupEl, { opacity: 0, visibility: "hidden" }, end)` (`caption_exit_missing_hard_kill`) so stale phrases never remain stuck on screen.
