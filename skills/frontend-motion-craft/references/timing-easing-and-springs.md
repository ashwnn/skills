# Timing, Easing, and Spring Physics

Motion communicates responsiveness and physical weight only when duration, curve shape, and interruption behavior are selected together for the job. One uniform duration and easing flattened across every interaction destroys hierarchy.

## 1. Two Distinct Timing Regimes

Separate **interactive product UI** (where the user waits on the interface dozens to hundreds of times a day) from **choreographed product storytelling** (walkthroughs, launch demos, marketing explainers where the viewer watches cause and effect):

| Regime | Goal | Typical Range | Rule |
| --- | --- | --- | --- |
| **Interactive Product UI** | Immediate response, zero perceived lag | `100–250ms` (ceiling `300ms`; sheets/toasts up to `400–500ms`) | Never make daily-use UI wait on choreography |
| **Choreographed Demos / Marketing** | Legible sequence, reading time, payoff | `500–1000ms` travel; `2000ms` payoff hold; `10–16s` loop | Keep direct click feedback fast (`160–180ms`) even inside a slower story |

## 2. Duration Budgets by Interaction Class

Exact targets from [`metrics.json`](metrics.json):

| Interaction Class | Duration Budget | Default | Notes |
| --- | --- | --- | --- |
| **Press / tap feedback** | `100–160ms` | `160ms` | Fires on `:active` / `pointerdown`, never delayed until `click` release |
| **Tooltips & micro-popovers** | `125–200ms` | `125ms` | After the first tooltip opens, adjacent tooltips skip delay and transition (`0ms`) |
| **Dropdowns, selects & menus** | `150–250ms` | `200ms` | Anything `> 300ms` reads as sluggish on frequent opens |
| **Modals & dialogs** | `200–350ms` (max `500ms`) | `250ms` | Backdrop opacity shares the exact timing family |
| **Floating drawers / panels** | `180–250ms` | `200ms` | Compact overlays not anchored to a viewport edge |
| **Edge-attached sheets / drawers** | `300–500ms` | `500ms` | Only feels crisp with a steep-start curve (`--ease-drawer`) |
| **Toasts / status banners** | `250–400ms` | `400ms` | Cohesive slightly unhurried arrival (`ease`) when stacking/reflowing |
| **Accordions / disclosures** | `150–250ms` | `200ms` | Keep short because height transitions trigger layout |
| **Resizing containers (dynamic height)** | `150–270ms` | `clamp(150ms, Δh / 0.5, 270ms)` | Scale duration by height delta so tiny jumps do not flicker and large jumps do not snap |
| **Hold-to-confirm (destructive)** | Press `2000ms` / Cancel `200ms` | `2000ms` / `200ms` | Deliberate `linear` fill on hold; snappy `ease-out` snap-back on early release |

### Asymmetric Enter / Exit Timing

Entrances and exits serve opposite psychological states:
- **Exits are faster than entrances** (`~0.70–0.85×` the entrance duration, e.g., enter `250ms`, exit `180–200ms`). Once the user dismisses an element, their attention has already moved to the next task; lingering exits block flow.
- **Simultaneous exits for groups.** Do not reverse-stagger list or menu items when closing a surface—dismiss the container as one cohesive unit.
- **Deliberate vs. responsive asymmetry.** Slow down only where the user is making an irreversible choice (e.g., `2s linear` hold-to-delete), and snap back immediately (`200ms` ease-out) if they abort.

## 3. Easing Selection Rules

Choose the curve from the motion's spatial job, in strict decision order:

```text
Is the element entering or exiting?
  ├── Yes -> Custom strong ease-out (fast start, soft settle)
  └── No -> Is it already on screen and moving/morphing from A to B?
              ├── Yes -> Custom strong ease-in-out (accelerate, cruise, decelerate)
              └── No -> Is it a hover color/tint shift?
                          ├── Yes -> CSS ease (or fast 120–150ms ease-out)
                          └── Is it continuous progress, a marquee, or a spinner?
                                ├── Yes -> linear
                                └── Default -> Custom strong ease-out
```

### Curated Custom Bezier Presets

Built-in CSS `ease-out` (`cubic-bezier(0, 0, 0.58, 1)`) and `ease-in-out` (`cubic-bezier(0.42, 0, 0.58, 1)`) have shallow acceleration tails that feel flat on UI controls. Standardize shared CSS tokens instead of inventing ad-hoc curves per component:

```css
:root {
  /* Production UI curves */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);        /* snappy UI entrances, popovers, press release */
  --ease-out-crisp: cubic-bezier(0.22, 1, 0.36, 1);  /* toggles, badges, soft landings, label width */
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);    /* on-screen movement, morphs, clip-path reveals */
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);     /* edge-attached sheets, digit rolls, swipe throws */

  /* Storytelling / demo curves (longer travel, clear arrival) */
  --ease-story-travel: cubic-bezier(0.45, 0, 0.1, 1);
  --ease-story-arrival: cubic-bezier(0.25, 0.8, 0.25, 1);
}
```

### Why `ease-in` Is Banned on Interactive UI

`ease-in` starts slowly (near-zero initial slope) and accelerates into an abrupt stop. On any UI trigger—opening a dropdown, pressing a button, expanding a menu—the user watches the first `50–100ms` hardest. Delaying initial displacement makes `ease-in` at `200ms` *feel* slower and heavier than `ease-out` at `200ms`, and ending at peak velocity makes the stop feel like hitting a wall.

## 4. Spring Physics & Interruptibility

Duration-based CSS `@keyframes` cannot be redirected cleanly: when interrupted mid-flight, keyframes restart from `0%`, and a fixed-duration curve ignores how fast the user's pointer was moving.

### When Springs Beat Duration Curves

Use springs when:
1. **A gesture releases into motion** (drag-to-dismiss sheets, swipeable cards, rubber-band snap-back) where initial spring velocity must match pointer release velocity.
2. **A target changes mid-flight** (selection highlights, drag drop targets, expandable trays, interruptible panels).
3. **An element benefits from physical continuity** (Dynamic Island morphs, decorative cursor-following tilt).

For simple state toggles, fades, tooltips, and motion that must remain smooth while the main thread is busy hydrating or navigating, prefer CSS transitions or WAAPI instead of JS springs.

### Configuring Springs Without Guesswork

Prefer designer-centric **duration + bounce** (or Apple's **response + damping ratio**) over raw `mass` / `stiffness` / `damping` triplets:

| Mode | Motion Config | Apple Equivalent | Behavior & Use Case |
| --- | --- | --- | --- |
| **Critically damped UI default** | `{ type: "spring", duration: 0.4, bounce: 0 }` | `dampingRatio: 1.0, response: 0.4` | Zero overshoot; smooth, redirectable UI settle |
| **Momentum / gesture release** | `{ type: "spring", duration: 0.5, bounce: 0.2 }` | `dampingRatio: 0.8, response: 0.3` | Subtle bounce (`0.1–0.3`) earned *only* by physical force/flick |
| **Decorative tracking** | `{ type: "spring", mass: 1, stiffness: 100, damping: 10 }` | Underdamped | Playful pointer follow (`useSpring`); avoid on functional charts |

Rules for springs:
- **Zero bounce on button-triggered opens/closes.** Add overshoot (`bounce: 0.1–0.3`) only when a drag or flick imparted physical momentum, or on rare celebratory micro-icons.
- **Scale bounce inversely with size.** Small chips/icons need slightly more bounce to register; full-width sheets with `bounce > 0.2` look floppy and slow to settle.
- **Always pass release velocity.** Seed the spring with the pointer's release velocity (normalized `gestureVelocity / (target - current)` for relative APIs, or raw `px/s` for Motion) so the handoff from finger to spring has no visible seam.
- **Project momentum before choosing a snap target.** Compute where the flick is heading via exponential decay (`current + (v / 1000) * d / (1 - d)`, with `d ≈ 0.998` for scroll-like feel or `0.99` for snappier snaps), then spring to the snap point closest to that projected endpoint.
- **Keep 2D axes independent.** Decompose `x` and `y` drags into separate springs so oblique flicks do not desynchronize.
- **Avoid animating from target state on interrupt.** Read the live presentation transform (or let a continuous spring integration loop track current position and velocity) before retargeting.

## 5. Choreography & Non-Uniform Staggers

When multiple elements respond to one event:
1. **Cast roles first:** **Lead** (focal subject—moves first, travels furthest), **Support** (secondary copy/actions—smaller travel, overlaps lead), **Decoration** (badges/dividers—fade only or static), **Static** (outer chrome/frames—stay still so the eye has an anchor).
2. **One entrance per container.** Never slide a drawer in *and* stagger its inner rows; either carry the children with the container, or keep the container calm and update only the inner content.
3. **Never use uniform linear staggers (`i * 100ms`).** Uniform spacing feels robotic. Shrink gaps across items (`0ms -> 50ms -> 90ms -> 120ms`, or eased stagger delays) within `30–80ms` per item (`<= 300ms` total group spread for product UI). Cap long lists after item `4–6` so item `20` never waits a second.
4. **Never stagger high-frequency UI.** Menus, command palettes, and daily list rows render together immediately.
5. **Never block interaction during stagger.** Controls remain clickable as soon as they appear.
6. **Sub-animations share one timing family.** If a panel resizes while its inner view crossfades, align their durations and use lighter curves from the same easing family so the surface reads as one physical object.
