# Motion & Micro-Interaction Review Checklist

Use this checklist before shipping UI transitions, overlays, gesture handlers, or choreographed product demos.

## 1. Frequency & Purpose Gate
- [ ] **No motion on 100+/day actions**: Keyboard shortcuts, `Cmd+K` command palettes, arrow-key list navigation, and high-frequency in-app route/tab switches transition instantaneously (`0ms`).
- [ ] **Clear causal purpose**: Every remaining animation serves feedback, spatial consistency, state indication, bridging teleportation, or (for rare/onboarding moments) explanation/delight.
- [ ] **Functional data stays calm**: Charts, tables, and counters do not animate decoratively on mount/refresh—only to communicate real user-driven or live data updates.
- [ ] **Restraint check**: Removing the motion from supporting elements makes the focal action clearer, not noisier.

## 2. Duration Budgets & Easing
- [ ] **Within interactive timing budgets**:
  - Press feedback: `100–160ms`
  - Tooltips & small popovers: `125–200ms` (with `0ms` instant switch on subsequent tooltips)
  - Dropdowns, selects & menus: `150–250ms`
  - General UI ceiling: `<= 300ms` (modals `200–350ms`; edge-attached sheets `<= 500ms`; toasts `<= 400ms`)
- [ ] **Zero `ease-in` on UI**: Entrances and exits use strong custom `ease-out` (e.g., `cubic-bezier(0.23, 1, 0.32, 1)` or `(0.22, 1, 0.36, 1)`); on-screen movement uses strong `ease-in-out` (`cubic-bezier(0.77, 0, 0.175, 1)`); edge sheets use `cubic-bezier(0.32, 0.72, 0, 1)`.
- [ ] **Asymmetric timing**: Exits are faster than entrances (`~0.70–0.85×`); deliberate holds (e.g., `2s linear` hold-to-confirm) snap back rapidly (`200ms` ease-out) on cancel.
- [ ] **Demo vs. app clarity**: Slower `500–1000ms` curves are confined strictly to marketing/product-demo storytelling, never interactive app controls.

## 3. Physicality, Origin & Interruptibility
- [ ] **No `scale(0)` entrances**: Overlays start from `scale(0.90–0.98)` + `opacity: 0`.
- [ ] **Origin-aware anchoring**: Popovers, menus, and tooltips set `transform-origin` at their trigger (`var(--transform-origin)`); centered modals remain `transform-origin: center`.
- [ ] **Tactile press state**: Pressable controls confirm immediately on `:active` / `pointerdown` (`scale(0.95–0.98)`, typically `0.97`).
- [ ] **Interruptible mid-flight**: Dynamic/rapidly triggered UI (toasts, toggles, panels) uses CSS transitions or retargeting springs—never `@keyframes` that restart from zero.
- [ ] **Velocity-preserving gestures**: Pointer drags track `1:1` with zero transition (`setPointerCapture` + multi-touch guard), dismiss on distance **or** velocity (`> 0.11 px/ms` / `> 500 px/s`), rubber-band past boundaries, and release into a velocity-seeded spring (`bounce: 0` default, `0.1–0.3` on momentum flicks).

## 4. Compositor Performance & Layout Stability
- [ ] **Zero `transition: all` / `transition-all`**: Animated properties are explicitly enumerated.
- [ ] **Compositor-only properties**: Motion uses `transform`, `opacity`, `clip-path`, or modest `filter` (`blur() < 20px`); layout properties (`width`, `height`, `top`, `left`, `margin`, `padding`) are not animated (measured accordions `<= 200ms` excepted).
- [ ] **No per-frame style storms**: Drags and scrolls never update inherited parent CSS variables or call React `setState`; transforms write directly to the element or motion value.
- [ ] **Sub-pixel text & glyph stability**: `tabular-nums` prevents digit jitter; button label swaps keep a shared grid cell or smooth width; popover text does not wobble at the end of a scale; `will-change` is applied narrowly only where needed (never on `*` or layout props).

## 5. Choreography, Continuity & Accessibility
- [ ] **One entrance per container**: Opening containers do not also stagger their children; product UI staggers are non-uniform (`30–80ms` step, `<= 300ms` total) and never block clicks.
- [ ] **Coordinated neighbors**: Exiting items leave layout immediately (`popLayout` / `position: absolute`) so siblings glide closed while fading; open popovers keep their anchor edge pinned (`no anchor drift`).
- [ ] **Touch & hover gating**: `:hover` motion is wrapped in `@media (hover: hover) and (pointer: fine)`; controls use `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent`.
- [ ] **Reduced motion honored thoughtfully**: `@media (prefers-reduced-motion: reduce)` / `useReducedMotion()` removes translation, scale, bounce, and loops while retaining clear `120–200ms` opacity/color feedback and complete settled end-states.
- [ ] **Verified across speeds & hardware**: Audited with `audit-motion.mjs`, inspected at `2–5×` slow motion (`10–25%` DevTools speed), and checked on narrow mobile widths / real hardware.
