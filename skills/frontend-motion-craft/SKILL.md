---
name: frontend-motion-craft
description: Design, implement, review, and audit frontend UI animations, micro-interactions, gestures, and choreographed product transitions using version-agnostic timing, custom easing, spring physics, compositor-only performance, spatial continuity, and reduced-motion accessibility heuristics. Use when adding or tuning transitions, hover/press feedback, drag gestures, page or layout animations, or when reviewing a UI that feels janky, slow, or lifeless.
metadata:
  version: "1.0.0"
  tags: "frontend, animation, micro-interactions, motion, accessibility, performance"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Frontend Motion Craft

Build and audit interface motion where every transition has a clear cause, stays within sub-300ms UI budgets, runs on the GPU compositor, preserves spatial continuity, and respects human perception and accessibility.

> **Core thesis:** Invisible correctness compounds. Sometimes the highest-craft animation is **no animation**; when motion earns its place, it responds immediately on input, starts from real geometry, interrupts cleanly, and respects `prefers-reduced-motion`.

## When to Use

- Designing or implementing UI transitions, micro-interactions, overlays (popovers, dropdowns, modals, drawers, toasts), and gesture-driven controls.
- Reviewing or debugging janky, sluggish, or jarring animations across CSS, Tailwind, WAAPI, or spring/motion libraries.
- Auditing an existing frontend repository for motion performance, accessibility, and craft regressions.
- Separating fast interactive product UI (`<= 300ms`) from slower choreographed product demos (`500–1000ms` storytelling beats).

## 1. Should It Animate? (Frequency & Purpose Gate)

Before picking an easing or duration, run every candidate through the frequency gate and name its purpose:

| Usage Frequency | Examples | Decision |
| --- | --- | --- |
| **100+ times/day** | Keyboard shortcuts, `Cmd+K` command palettes, arrow-key nav, daily tab/route swaps | **No animation (`0ms`).** Instant state transitions feel fastest. |
| **Tens of times/day** | List row hovers, card hovers, frequent filter toggles | **Omit or keep near-imperceptible** (`<= 150ms` opacity/color only). |
| **Occasional** | Modals, drawers, sheets, toasts, dropdowns, popovers, tooltips | **Standard purposeful motion** within interaction budgets. |
| **Rare / first-time** | Onboarding flows, empty states, success confirmations, celebrations | **Delight budget:** selective springs, non-uniform staggers, or choreography. |

Every non-rare animation must answer **"why does this move?"** with one concrete purpose: **feedback**, **spatial consistency**, **state indication**, **bridging teleporting layout**, or **explanation**. Never animate functional data (charts, tables, counters) decoratively on every mount—animate only to reflect genuine value changes.

## 2. Timing Budgets & Easing Quick Reference

Choose duration and curve together by job. Never apply one uniform easing everywhere.

| Interaction Class | Duration Budget | Easing / Physics | Rule |
| --- | --- | --- | --- |
| **Press / tap feedback** | `100–160ms` | `--ease-out` | Fire on `:active` / `pointerdown` (`scale(0.97)`), never on release. |
| **Tooltips & micro-popovers** | `125–200ms` | `--ease-out` | Skip delay and transition (`0ms`) on adjacent tooltips once one is open. |
| **Dropdowns, selects, menus** | `150–250ms` | `--ease-out` | Keep `< 300ms`; anchor `transform-origin` to the trigger. |
| **Modals & dialogs** | `200–350ms` (max `500ms`) | `--ease-out` | Exempt from trigger origin—keep `transform-origin: center`. |
| **Floating vs. edge sheets** | `200ms` / `300–500ms` | `--ease-out` / `--ease-drawer` | Edge sheets need steep start (`cubic-bezier(0.32, 0.72, 0, 1)`). |
| **Toasts / status banners** | `250–400ms` | `ease` (cohesive) | Enter and exit along the same axis; transitions, never `@keyframes`. |
| **Accordions / height swaps** | `150–250ms` | `--ease-out` | Clamp dynamic height swaps (`150–270ms`); fade before clipping text. |
| **Choreographed product demos** | `500–1000ms` travel | `--ease-story-travel` | Confined to walkthroughs/marketing (`2s` hold, `10–16s` loop); UI clicks stay `160–180ms`. |

```css
:root {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);       /* UI entrances, exits, press feedback */
  --ease-out-crisp: cubic-bezier(0.22, 1, 0.36, 1); /* toggles, badges, soft landings */
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);   /* on-screen movement, morphs, clip-path */
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);    /* edge-attached sheets, digit rolls */
}
```

- **Never use `ease-in` on UI:** It stalls the initial `50–100ms` when the user is watching most closely and stops abruptly.
- **Make exits faster than entrances** (`~0.70–0.85×`, e.g., `250ms` enter / `180–200ms` exit) and dismiss groups simultaneously.
- **Use springs for gestures and mid-flight interruption:** Critically damped default `{ type: "spring", duration: 0.4, bounce: 0 }` (`dampingRatio: 1.0, response: 0.4`); reserve subtle bounce (`0.1–0.3`) strictly for momentum flicks/drags with pointer velocity handoff (`velocity > 0.11 px/ms` or `> 500 px/s`).

## 3. Non-Negotiable Craft, Performance & Accessibility Rules

1. **Compositor-only by default (`transform`, `opacity`, `clip-path`).** Never animate `width`, `height`, `top`, `left`, `margin`, or `padding` (short `<= 200ms` measured/grid-row accordions excepted). Never write `transition: all` or Tailwind `transition-all`.
2. **Respect `8.33ms` (120Hz) and `16.67ms` (60Hz) frame budgets.** Never call React `setState` or mutate inherited parent CSS custom properties (`--drag-y`) inside `pointermove`/`scroll`/`requestAnimationFrame` handlers; write `transform` directly on the target element or motion value. Keep animated `blur() < 20px`.
3. **Use `will-change` sparingly.** Browsers auto-promote `transform`/`opacity`. Add `will-change: transform` only to fix an observed 1px layer-handoff text hop or heavy paint; never put it on `*`, `all`, or layout properties.
4. **Never animate from `scale(0)`.** Start overlays from `scale(0.90–0.98)` (typically `0.95`) + `opacity: 0`. Set `transform-origin: var(--transform-origin)` on trigger-anchored surfaces; keep open popover anchors pinned as content resizes.
5. **Preserve interruptibility & continuity.** Use CSS transitions (`@starting-style`) or springs instead of `@keyframes` for rapidly triggered toasts/toggles/menus. Keep button widths stable (`tabular-nums`, shared CSS grid cell) and animate sibling space alongside insertions/removals (`popLayout` / collapsed tracks).
6. **Gate hover motion and support mobile touch.** Wrap `:hover` transforms in `@media (hover: hover) and (pointer: fine)` so taps never leave sticky hover states; set `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent`.
7. **Honor `prefers-reduced-motion` without erasing comprehension.** Drop spatial translation, scale, bounce, parallax, and stagger delays, while preserving clear `120–200ms` opacity/color state feedback and complete settled end-states.

## 4. Workflow & Automated Audit

1. **Run the static motion auditor** on any frontend codebase or file:
   ```sh
   bun <skill-dir>/scripts/audit-motion.mjs /path/to/frontend-repo
   ```
   Also works with `node <skill-dir>/scripts/audit-motion.mjs`. Pass `--json` for machine-readable output, `--strict` to exit `1` on `[ERROR]`/`[WARN]` findings, `--exclude dir1,dir2`, or `--help`.
2. **Review against the checklist** in [`templates/motion-review-checklist.md`](templates/motion-review-checklist.md) for qualitative feel, origin alignment, and frequency restraint.
3. **Feel-check in slow motion and on hardware:** Inspect transitions at `2–5×` slower playback in browser DevTools (`10–25%` speed) to verify opacity/height synchronization and sub-pixel text stability, and test touch gestures on real mobile hardware.

## Supporting Material

- [`references/timing-easing-and-springs.md`](references/timing-easing-and-springs.md) — production vs. demo budgets, custom bezier tokens, spring physics, velocity handoff, momentum projection, and non-uniform staggers.
- [`references/compositing-and-performance.md`](references/compositing-and-performance.md) — rendering pipeline tiers, property swap table, parent CSS-var & `setState` traps, `Motion` acceleration boundaries, `will-change` discipline, and tool selection.
- [`references/microinteractions-and-accessibility.md`](references/microinteractions-and-accessibility.md) — frequency gate, `scale(0)` & origin rules, tactile press feedback, text stability, touch hygiene, two-phase gestures, and `prefers-reduced-motion`.
- [`references/source-synthesis.md`](references/source-synthesis.md) — attribution and comparative synthesis of `emilkowalski/skills` and `benjitaylor/skills`.
- [`references/metrics.json`](references/metrics.json) — machine-readable timing, easing, spring, scale, gesture, and static-audit thresholds.
- [`templates/motion-review-checklist.md`](templates/motion-review-checklist.md) — actionable PR and UI animation review checklist.
- [`scripts/audit-motion.mjs`](scripts/audit-motion.mjs) — zero-dependency Node/Bun static motion auditor.
