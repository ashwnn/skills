# Source Synthesis & Attribution

This skill originally synthesizes visual art direction, web interface standards, optical engineering, and token architecture from four primary sources. Where frameworks emphasize different priorities, this document records how they fit together cleanly.

## 1. Source Contributions

| Source | Primary Focus | Distilled Principles |
| --- | --- | --- |
| **TasteSkill** (`tasteskill.dev`, `Leonxlnx/taste-skill`) | Art direction & anti-"AI slop" discipline | Brief Inference Gate ("Design Read"), tunable dials (`DESIGN_VARIANCE`, `VISUAL_DENSITY`, `MOTION_INTENSITY`), banning centered purple-glow dark templates and repetitive 3-card grids, neighbor section blueprint variety, neutral + single-accent discipline, honest real-content copy without stubs, and automated pre-handoff verification gates. |
| **Vercel Web Interface Guidelines** (`vercel-labs/agent-skills/skills/web-design-guidelines`) | Web ergonomics, accessibility & runtime rigor | Semantic `<button>`/`<a>`, visible `:focus-visible` rings, form `autocomplete`/`type`/`inputmode` and paste preservation, URL state synchronization, `img` dimensions & CLS hygiene, `touch-action` & `overscroll-behavior`, safe-area insets, `Intl.*` formatting, hydration safety, active concise microcopy, and terse `file:line` issue reporting. |
| **Emil Kowalski Skills** (`emilkowalski/skills`) | Optical craft, tactile feedback & layout stability | Compounding micro-details, frequency-based animation restraint (`0ms` for 100+/day shortcuts, `<300ms` UI, strong custom `ease-out`, `scale(0.97)` active press, `>=0.9` entry scale, trigger-anchored `transform-origin`, interruptible transitions/springs), `box-shadow` hairlines, hit-target expansion, `tabular-nums`, `scrollbar-gutter: stable`, grid-stacked button widths, mobile-native fixes, and worst-case data resilience (`break-ui`, `fix-layout-shift`). |
| **Untitled UI** (`untitledui.com`) | Tokenized scalability & UI system polish | Low-saturation neutral gray ramp (`gray25`–`gray900`), single primary + semantic state ramps, WCAG 2.1 contrast baked into palette steps, granular radius tokens (`xs`–`3xl`), multi-layered soft elevation shadows + skeuomorphic inset hairline rings, `text-underline-offset: 3px`, and semantic dark-mode token mapping. |

---

## 2. Reconciled Design Tensions

1. **Expressive Typography (TasteSkill) vs. System Font Pragmatism (Emil / Apple Design):**
   - *Tension:* TasteSkill rejects generic default Inter everywhere in favor of domain-matched expressive pairings; Apple/Emil notes system fonts already include tuned optical sizing and zero font-swap CLS.
   - *Synthesis:* Match typography ambition to the **Design Read** and `DESIGN_VARIANCE`. Editorial/marketing surfaces benefit from intentional display + readable body pairings (preloaded with metric-matched fallbacks); high-frequency productivity apps may choose refined sans or native system stacks—provided both enforce size-specific tracking (`-0.02em` headings), inverse leading, and zero layout shift on swap.
2. **Flat Hairline Surfaces (Minimalist TasteSkill) vs. Layered Shadows (Soft / Untitled UI):**
   - *Tension:* Editorial minimalism forbids heavy drop shadows; SaaS UI kits use multi-layered shadows (`--shadow-xs` to `--shadow-2xl`).
   - *Synthesis:* Commit to one surface model per Design Read. Editorial/Swiss designs rely on `1px` low-opacity hairlines (`box-shadow: 0 0 0 1px ...`) and generous spacing; SaaS/floating overlays layer subtle ambient shadows with inset hairline rings so surfaces remain distinct in both light and dark modes.
3. **Motion Restraint (Emil `remove-animations` / Power Tools) vs. Expressive Motion (High `MOTION_INTENSITY`):**
   - *Tension:* Marketing showcases invite scroll-driven reveals; daily developer tools feel broken if delayed by entrance animations.
   - *Synthesis:* Gate motion by **interaction frequency** and `MOTION_INTENSITY`: never animate 100+/day keyboard actions, keep everyday UI controls crisp (`150–250ms` `ease-out`), and reserve richer springs/choreography for physical drag gestures, onboarding, or rare editorial storytelling—always respecting `prefers-reduced-motion`.
