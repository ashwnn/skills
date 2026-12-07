# Compositing, Rendering Pipeline, and Performance

Perceived motion quality collapses the instant frames drop. A `60Hz` display allows **`16.67ms`** per frame; modern `120Hz` phones and laptops allow just **`8.33ms`**. A single layout recalculation on a complex DOM tree can easily exceed `50–100ms`, blowing multiple frames in one pass.

## 1. The Browser Rendering Pipeline & Property Tiers

Every visual change walks up to three pipeline stages: **Layout** (geometry computation) -> **Paint** (rasterizing pixels into textures) -> **Composite** (uploading/positioning GPU layers).

| Pipeline Cost | CSS Properties | Runtime Impact | Guidance |
| --- | --- | --- | --- |
| **Composite-only** | `transform`, `opacity` | Skips layout and paint; runs on compositor thread | Default for all UI motion |
| **Composited (with caveats)** | `clip-path`, `filter` | Usually composited for basic shapes/filters; heavy `blur()` (`> 20px`) or complex SVG filters spike GPU paint, especially on Safari | Sanctioned for reveals (`inset()`), subtle crossfade blur (`2–5px`), and `drop-shadow()` |
| **Paint + Composite** | `box-shadow`, `border-radius`, `color`, `background-color`, `border-color` | Repaints layer every frame without reflowing neighbors | Acceptable for fast (`<= 150ms`) color/hover tints; avoid animating `box-shadow` over large areas |
| **Layout + Paint + Composite** | `width`, `height`, `top`, `left`, `right`, `bottom`, `margin*`, `padding*`, `border-width`, `gap`, `font-size`, `flex-basis` | Reflows element and siblings on every tick | Avoid in transitions and keyframes; swap down to `transform` / `clip-path` |

### Swapping Expensive Properties Down a Tier

| Instead of Animating | Use This Alternative | Why / Tradeoff |
| --- | --- | --- |
| `top` / `left` / `margin` | `transform: translate3d(...)` or `translate(%)` | Percentages in `translate()` scale to the element's own box without reading layout |
| `width` / `height` (scaling elements) | `transform: scale()` or `clip-path: inset(...)` | `scale()` scales text/icons proportionally (ideal for presses); `clip-path` reveals without distorting text |
| `width` / `height` (collapsible disclosures) | `grid-template-rows: 0fr -> 1fr` (short `~200ms`) or measured height (`<= 200ms`) | When siblings must shift dynamically, keep duration tight (`<= 200ms`) and avoid fading content mid-clip |
| `box-shadow` | Static shadow on a pseudo-element whose `opacity` animates, or `filter: drop-shadow()` | Animating `opacity` on `::after` with a pre-rendered shadow runs strictly on the compositor |
| `display: none` / `visibility` | `opacity` + `pointer-events: none` (then `visibility: hidden` after transition ends) | Preserves exit transitions while preventing clicks on hidden overlays |
| `border-style` / dashed edge sizing | Render dashed border at final size on `::before` and transition `opacity` | Resizing a dashed border stretches/jitters dash segments |

## 2. High-Impact Anti-Patterns to Eliminate

### `transition: all` / `transition-all`

Never write `transition: all` or Tailwind `transition-all`.
- It animates *every* property that changes later—including accidental `width`, `padding`, `color`, `border-width`, or layout shifts during responsive breakpoints and hydration.
- It obscures which properties actually move, defeats static audits, and causes unexpected lag on theme switches (every color token interpolating simultaneously).
- Always declare explicit properties: `transition: transform 200ms var(--ease-out), opacity 160ms var(--ease-out);`.

### Inherited CSS Variables Driving Per-Frame Transforms

CSS custom properties inherit down the DOM subtree. Writing `--drag-y` or `--scroll-progress` on a parent container inside `pointermove` or `scroll` forces style recalculation across every descendant element on every frame—degrading smoothly from 60fps to jank as soon as a list grows past ~20 items.

```js
// Anti-pattern: invalidates style for every child in the drawer every frame
container.style.setProperty("--swipe-amount", `${dy}px`);

// Correct: mutates only the target element's own transform
container.style.transform = `translate3d(0, ${dy}px, 0)`;
```

### React `setState` Inside Per-Frame Handlers

Never call React `setState` inside `requestAnimationFrame`, `pointermove`, `touchmove`, or `scroll` callbacks. Reconciling virtual DOM subtrees every `8–16ms` saturates the main thread. Write directly to `ref.current.style.transform`, Web Animations API (`element.animate()`), or a framework motion value (`useMotionValue`) outside React's render loop.

### Main-Thread Contention During Page Load & Hydration

"JavaScript animation" and "main-thread animation" are distinct:
- **Always main-thread (`rAF`):** Hand-rolled `requestAnimationFrame` loops, GSAP tweens, Motion layout animations (`layout`, `layoutId`), `onUpdate` callbacks, inertia momentum, and `useTransform`-driven values.
- **Off-main-thread capable (compositor):** CSS transitions, CSS `@keyframes`, and WAAPI (`element.animate()`) on `transform` and `opacity` (and in `motion` `14.2+`, shorthand props `x`, `y`, `scale`, `rotate` on HTML elements when no main-thread callback forces `rAF`; pre-`14.2`, pass explicit `transform: "translateX(...)"` strings to get WAAPI acceleration).

When an animation runs *concurrently with heavy JS work*—route navigation, React hydration, data fetching, large list renders—main-thread `rAF` animations drop frames. Use pure CSS or WAAPI for tab indicators, route loaders, and mount transitions that fire during busy phases.

### Excessive Blur (`filter: blur()`)

Animated `blur()` is expensive on GPU fill-rate, especially in WebKit/Safari. Keep animated blur under `20px` (typically `2–5px` for crossfade seam masking). On frosted chrome (`backdrop-filter`), avoid animating the blur radius continuously on scroll or Android/low-power GPUs; crossfade the layer's `opacity` instead.

## 3. `will-change` Restraint & Sub-Pixel Glyph Stability

Browsers automatically promote elements actively animating `transform` or `opacity`. Scattering `will-change: transform` preemptively across stylesheets—or worse, on `*` or large page wrappers—wastes GPU texture memory and can crash mobile tabs.

**Add `will-change` only for two specific, observed causes:**
1. **Layer handoff snap / glyph shimmer (`steps in its box` / `lands on a transform`):** When an element finishes a `transform` transition and drops its GPU layer, sub-pixel anti-aliased text can snap 1px vertically/horizontally, or a layout-moved box (`top`/`left`) can step text in whole pixels while its background glides. Keep a lasting transform layer (`will-change: transform`) on that specific interactive button, carried card, or text glide wrapper—or better yet, decouple scaling surfaces from text (e.g., scale `::before` on popover entry while keeping text purely fading).
2. **Heavy paint promotion:** A genuinely expensive painted/filtered surface that stutters during active interaction; remove or scope `will-change` when idle if memory is constrained.

Never use `will-change: all`, never place `will-change` on `*`, and never promote layout properties (`will-change: width, height, top, left`).

## 4. Choosing the Right Execution Primitive

Walk down this ladder and stop at the lightest tool that satisfies interruption and thread requirements:

| Requirement | Tool | Why |
| --- | --- | --- |
| Hover, press, focus, state toggle | **CSS `transition`** | Zero JS, runs on compositor, interrupts and retargets mid-flight |
| Mount entrance without JS state | **CSS `@starting-style`** (fallback: `data-mounted` effect) | Pure CSS entry transition while preserving interruptibility |
| Predetermined motion during busy page load | **CSS `@keyframes` (`transform`/`opacity`)** | Stays off main thread during hydration/routing; avoid for rapid toggles |
| Imperative programmatic control without library | **WAAPI (`element.animate()`)** | Hardware-accelerated, cancelable/interruptible, zero bundle overhead |
| Gestures, velocity handoff, unmounting exits, springs | **Spring / Motion library** | Physics retargeting, `AnimatePresence` exit hold, gesture velocity continuity |

### Transitions vs. Keyframes for Dynamic UI

For any element that can be triggered repeatedly or rapidly—toasts stacking, accordions toggling, popovers opening/closing—use **CSS transitions** (or springs), not `@keyframes`. Keyframes restart from `0%` on re-trigger; transitions smoothly interpolate from the element's current live computed state.

## 5. Frame-Level & Slow-Motion Verification

Desktop developer machines with warm caches and fast CPUs mask layout thrashing and main-thread stalls. Verify performance rigorously:
1. **Slow-motion inspection (`2–5×` slower):** Use browser DevTools Animations panel (`10–25%` playback speed) to catch unsynchronized opacity/height seams, 1px layer-handoff text shifts, and jagged crossfades.
2. **Frame-level invariants:** Check that no element jumps `> 2px` in a single frame (`snap`), no sibling list gap wobbles `> 1px` due to mismatched easing curves (`drift`), and no open popover shifts its anchor edge while inner rows filter (`anchor drift`).
3. **Real mid-range mobile hardware:** Profile in DevTools Performance (check for purple Layout/Recalculate Style bars during animation) and test touch/120Hz behavior on an actual mid-range phone over remote debugging.
