# Micro-Interactions, Spatial Continuity, and Accessibility

Great interface motion feels inevitable because every element obeys physical intuition, preserves visual identity across state changes, stays out of the way during high-frequency tasks, and degrades cleanly for reduced-motion and touch users.

## 1. Restraint First: The Frequency & Purpose Gate

The single highest-leverage motion decision is knowing **when not to animate**. Even well-tuned `200ms` transitions become friction when repeated hundreds of times a day.

### Frequency Decision Matrix

| Usage Frequency | Examples | Motion Policy |
| --- | --- | --- |
| **100+ times/day** | Keyboard shortcuts, `Cmd+K` command palettes, daily tab switches, arrow-key navigation, in-app route swaps | **Zero animation.** Instant state change. Raycast's zero-delay open/close is the gold standard. |
| **Tens of times/day** | List row hovers, card hovers, frequent filter toggles | **Near-imperceptible or omit.** Tint/opacity only (`<= 150ms`), no spatial bounce or large lift. |
| **Occasional** | Modals, drawers, sheets, toasts, dropdowns, popovers | **Standard purposeful motion** within duration budgets (`125–250ms` UI; `200–500ms` overlays). |
| **Rare / first-time** | Onboarding, empty states, completion moments, celebrations | **Delight budget.** Selective expressive springs, non-uniform stagger, or multi-beat choreography. |

### Valid Purposes (Reject "It Looks Cool")

Every non-rare animation must serve at least one functional purpose:
- **Feedback:** Confirming input immediately (`scale(0.97)` on press).
- **Spatial consistency:** Connecting an overlay to its trigger or dismissal axis.
- **State indication:** Making mode or status changes legible without abrupt snaps.
- **Bridging teleportation:** Preventing jarring disappearances/appearances when layout changes.
- **Explanation:** Demonstrating how a mechanism works (onboarding or marketing demos).

**Rule on functional data:** Never animate charts, tables, or live metrics decoratively on every mount or refresh. Animate numbers or series only to signal an actual user-driven or live data change.

## 2. Origin, Scale Bounds, and Tactile Micro-Interactions

### Never Animate From `scale(0)`

In the physical world, solid objects do not materialize from zero volume. Starting popovers, tooltips, or modals at `scale(0)` makes them feel like they teleported out of nowhere.
- **Entrance scale floor:** Start between **`scale(0.90)` and `scale(0.98)`** (typically `scale(0.95)` or `0.96`) paired with `opacity: 0`.
- **Exception:** Tiny status indicators (e.g., an inline checkmark inside a pre-reserved ring) or continuous progress bars (`scaleX(0)` -> `1`) where growth *is* the metaphor.

### Origin-Aware Surfaces vs. Centered Modals

- **Trigger-anchored surfaces** (popovers, dropdowns, context menus, tooltips) must scale from the trigger edge, not `center`. Use `transform-origin: var(--transform-origin)` (provided by headless primitives like Base UI / Radix) or align explicitly (`top left`, `bottom right`, etc.).
- **Centered modals** have no anchor trigger on screen and remain `transform-origin: center` (`scale(0.96)` + `opacity: 0`, `250ms var(--ease-out)`).
- **Anchor stability:** Once a popover or command menu is open, pin it by its opening edge. Never re-center an open popover vertically while its filtered results shrink (`anchor drift`).

### Tactile Press Feedback

Give buttons and interactive controls immediate confirmation on `:active` / `pointerdown`:

```css
.control {
  transition: transform 160ms var(--ease-out), background-color 150ms ease;
}

.control:active {
  transform: scale(0.97); /* subtle tactile range: 0.95–0.98 */
}
```

Why `scale()` works here: unlike changing padding or width, `scale()` proportionally scales the button's label and icon together as one solid object.

### Tooltip Instant-Switch Pattern

Tooltips require an initial hover delay (`~300–500ms`) to prevent visual noise as a pointer sweeps across a toolbar. Once one tooltip is active, hovering sibling tooltips should skip both the delay and the entrance transition (`0ms`), making toolbar scanning feel instantaneous:

```css
.tooltip {
  transform-origin: var(--transform-origin);
  transition: transform 125ms var(--ease-out), opacity 125ms var(--ease-out);
}
.tooltip[data-starting-style],
.tooltip[data-ending-style] {
  opacity: 0;
  transform: scale(0.97);
}
.tooltip[data-instant] {
  transition-duration: 0ms;
}
```

## 3. Spatial Continuity, Text Stability, and Neighbor Motion

Motion breaks down when elements change identity or push siblings in two disconnected steps:

- **Preserve object identity.** Rotate/morph the same icon strokes (`+` rotating `45deg` into `×`), keep the same `<button>` mounted across label transitions (`Save` -> `Saving...` -> `Saved`), and ensure handoff transitions measure the landing element's exact box rather than a padded wrapper.
- **Prevent text layout jitter.** Use `font-variant-numeric: tabular-nums` on changing counters, timers, and prices. When a button label changes length (`Save` -> `Saved`), stack variants in a shared CSS grid cell (`grid-area: 1 / 1`) with `visibility: hidden` on inactive labels, or ease the width while keeping adjacent siblings in normal flex flow so neighbors move continuously rather than jumping at the end.
- **Animate neighbors with insertions/removals.** Opening space (`Collapse`) and sliding content in (`opacity` + `translateY`) must belong to one coordinated timeline; on removal, take the exiting item out of flow (`position: absolute` or `AnimatePresence mode="popLayout"`) immediately so siblings glide closed *while* the item fades rather than waiting for a blank gap to linger.
- **Never slice text with a hard clipping edge (`hard edge`).** Fade text opacity out *before* a closing container edge passes over it, or use a soft gradient `mask-image` on scrolling/rolling text slots (`Roll`).
- **Mask double-exposed crossfades.** If two overlapping text or icon states visibly ghost during a swap, add subtle `filter: blur(2px)` on the exiting/entering states to blend them into one transition. Keep animated blur `< 20px`.
- **Keep solid surfaces opaque when traveling.** Large windows, cards, and mobile sheets should arrive by motion rather than fading from half-transparent ghost states (`onion skin`).
- **Pre-spin loaders.** Start spinner rotation before the spinner fades in and keep it spinning until its fade-out finishes so it never looks frozen mid-opacity.

## 4. Touch, Mobile Hygiene, and Gestures

Desktop Chrome device emulation misses touch physics, tap delays, and sticky hover states.

1. **Gate hover motion by pointer capability:**
   ```css
   @media (hover: hover) and (pointer: fine) {
     .card:hover { transform: translateY(-2px); }
   }
   ```
   Without this guard, mobile taps trigger `:hover` and leave elements stuck scaled/lifted until the user taps elsewhere. Keep `:active` outside the media query so touch devices retain press feedback.
2. **Eliminate tap lag and browser flash:**
   ```css
   html { -webkit-tap-highlight-color: transparent; }
   button, a, [role="button"] {
     touch-action: manipulation; /* disables 300ms double-tap zoom wait */
     user-select: none;
     -webkit-user-select: none;
   }
   ```
3. **Two-phase gesture discipline:**
   - **Track phase (pointer down):** `1:1` direct tracking (`translate` directly on the element, zero CSS transition, zero spring, zero React `setState`). Disable transitions via a swiping attribute (`[data-swiping] { transition: none; }`). Capture pointer events (`setPointerCapture`) and ignore secondary touch points (`if (isDragging) return`).
   - **Release phase (pointer up):** Hand off to a spring seeded with release velocity. Dismiss if either distance exceeds threshold (`~40%`) **or** flick velocity exceeds `0.11 px/ms` (`~500 px/s`).
   - **Symmetric axis:** Swipe-to-dismiss along the exact axis the surface entered (a bottom toast swipes down; a right drawer swipes right).
   - **Soft boundaries:** Apply progressive rubber-band resistance (`(overshoot * dim * 0.55) / (dim + 0.55 * |overshoot|)`) instead of rigid walls.
   - **Explicit `touch-action`:** Set `pan-x` on vertically dragged sheets and `pan-y` on horizontal carousels so native scroll and custom drag never fight.
   - **Hit targets:** Keep interactive controls `>= 44×44px` (use an invisible `::before` pseudo-element hitbox if the visual icon is smaller).

## 5. Accessibility: `prefers-reduced-motion` and Sibling Media Queries

**Reduced motion does not mean zero feedback.** Removing all transitions destroys spatial and state comprehension (elements pop abruptly or fail to signal completion). Instead, **strip vestibular/spatial motion** (translation, large scaling, rotation, bounce, parallax, continuous loops) and **keep gentle opacity or color transitions** (`120–200ms`):

```css
@media (prefers-reduced-motion: reduce) {
  .popover,
  .drawer,
  .toast {
    transform: none;
    transition: opacity 160ms ease;
  }

  .spinner {
    /* Functional ongoing-work indicators may simplify or slow */
    animation-duration: 1.5s;
  }

  .stagger-item {
    animation-name: reduced-fade;
    animation-duration: 150ms;
    animation-delay: 0ms; /* collapse stagger delays so group appears together */
  }
}

@keyframes reduced-fade {
  from { opacity: 0; }
}
```

In JavaScript / React spring components:
- Read `useReducedMotion()` (or `window.matchMedia("(prefers-reduced-motion: reduce)")` with live `change` listener).
- Collapse spatial offsets (`const closedX = reduced ? 0 : "-100%"`), disable spring bounce (`bounce: 0` / instant settle), and render the **complete, settled end-state** (or jump cleanly between discrete frames in step-by-step demos) rather than stopping mid-fade.
- Under `prefers-reduced-transparency: reduce`, raise translucent surface background opacity and disable `backdrop-filter: blur()`. Under `prefers-contrast: more`, pair surfaces with crisp contrasting borders.
