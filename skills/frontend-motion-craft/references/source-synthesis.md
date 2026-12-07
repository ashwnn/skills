# Source Synthesis & Attribution

This skill synthesizes and reconciles the motion, micro-interaction, and UI-craft engineering principles published across two open-source agent-skill repositories:

1. **Emil Kowalski — `emilkowalski/skills`** ([github.com/emilkowalski/skills](https://github.com/emilkowalski/skills)):
   - Skills inspected: `emil-design-eng`, `animate`, `animate-expo`, `review-animations`, `improve-animations`, `remove-animations`, `find-animation-opportunities`, `choreograph`, `gestures`, `animation-performance`, `apple-design`, `mobile-native`, `fix-layout-shift`, `animation-vocabulary`, `pick-ui-library`, `ask-sonner`, `ask-emil`, `prototype`, `break-ui`, `learn-taste`, plus `performance-cheatsheet.md` and `ui-cheatsheet.md`.
2. **Benji Taylor — `benjitaylor/skills`** ([github.com/benjitaylor/skills](https://github.com/benjitaylor/skills)):
   - `stageshow` skill inspected across `SKILL.md`, `references/` (`motion.md`, `choreography.md`, `craft.md`, `framing.md`, `kit.md`, `teaching.md`, `annotations.md`, `verify.md`, `rehearse.md`, `review.md`, `looks.md`), and core motion/runtime primitives (`kit/ease.ts`, `kit/clock.ts`, `kit/reduced-motion.ts`, `kit/stage.css`, `kit/motion/*.css`, `kit/motion/Follow.tsx`, `kit/controls/Button.css`, `kit/controls/Toggle.css`, `scripts/motion-watch.mjs`, `scripts/jumps-core.mjs`).

## 1. Where Both Philosophies Converge

| Principle | Emil Kowalski Emphasis | Benji Taylor Emphasis | Unified Heuristic |
| --- | --- | --- | --- |
| **Restraint & Purpose** | Frequency gate (`100+/day = 0 motion`), *"You Don't Need Animations"* | *"Every motion has a cause; cover each element—if clearer without it, cut it"* | Motion must earn its presence via feedback, causality, continuity, or state clarity |
| **Custom Easing & Fast Feedback** | `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, press `100–160ms`, UI `< 300ms` | Direct feedback starts on input (`160–180ms` press), `--ease-out` `cubic-bezier(0.22, 1, 0.36, 1)` | Never use `ease-in` on UI; direct input feedback stays crisp (`100–180ms`) |
| **Physicality & Origin** | No `scale(0)` (`0.95` + opacity), `var(--transform-origin)` on popovers, centered modals | `Popover.css` scales `0.96` from `--ss-popover-origin`, `0.965` island press, subtle lift `1.03` | Start entrances from `scale(0.90–0.98)` + opacity; anchor overlays to trigger |
| **Crossfade & Seam Polish** | `filter: blur(2px)` + opacity to blend overlapping swaps (`< 20px`) | `States.css`, `Swap.css`, `Roll.css`, `stage.css` use `filter: blur(2px)` + `3–4px` travel or vertical drum roll | Mask imperfect crossfades with `2px` blur; prefer vertical `Roll` for status/digits |
| **Compositor & Layer Hygiene** | `transform`/`opacity`/`clip-path` only; no `transition: all`; no parent CSS-var drag; targeted `will-change` | Avoid `steps in its box` / `lands on a transform` pixel hops; keep `will-change: transform` on carried cards/buttons; scale `::before` on popovers | Animate compositor properties; isolate text from scale landings or retain transform layers deliberately |
| **Interruptibility & Springs** | CSS transitions (`@starting-style`) over `@keyframes` for dynamic UI; velocity-carrying springs (`bounce: 0–0.2`) | `Follow.tsx` 60Hz spring retargeting (`stiffness = 0.25`, `0.95` critical damping); resizing surfaces retarget from live geometry | Transitions or retargeting springs for interruptible UI; never reset from zero |
| **Sibling & Layout Continuity** | `AnimatePresence mode="popLayout"` + height-delta clamped crossfades (`150–270ms`, Family drawer) | Animate space with arrivals (`Collapse`), never jump neighbors or drift popover anchors (`anchor drift`) | Animate container space and content together; hold outer frame steady |
| **Accessibility** | `prefers-reduced-motion` keeps opacity/color, drops movement; `@media (hover: hover) and (pointer: fine)` | `useReducedMotion()` + `[data-still]` renders complete settled poster/result cleanly | Preserve non-vestibular state feedback (`120–200ms` fade) and complete settled states |
| **Frame-by-Frame Review** | Slow down `2–5×`, DevTools Animations panel, test on real mid-range phones | Virtual clock + `--slow 4–6`, frame-level `snap` (`> 2px`) and `drift` (`> 1px`) verification | Never sign off from fast-machine feel alone; inspect slow motion and narrow viewports |

## 2. Key Domain Distinction: Production UI vs. Storytelling Demos

A frequent agent failure mode is conflating **production application UI** rules with **product-demo storytelling** rules:

- **Production UI (`emilkowalski/skills`):** Users trigger controls repeatedly every day. Speed and zero friction dominate. UI animations stay under `300ms` (`150–250ms` sweet spot), command palettes and daily tab switches get `0ms` (no animation), and only edge-attached drawers (`500ms`) or toasts (`400ms`) exceed `300ms`.
- **Choreographed Demos (`benjitaylor/skills`):** First-time visitors watch a silent `10–16s` story (`stageshow`) where cause-and-effect must be readable without audio. Travel slows deliberately (`500–1000ms` on `cubic-bezier(0.45, 0, 0.1, 1)` or `(0.25, 0.8, 0.25, 1)`), payoffs hold for `~2s`, and direct button presses stay snappy (`160–180ms`) so the UI still reads as responsive.

Always identify which regime you are authoring before picking durations above `300ms`.
