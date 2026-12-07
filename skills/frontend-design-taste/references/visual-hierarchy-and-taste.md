# Visual Hierarchy, Taste Dials & Anti-Slop Rules

Visual taste is structural before it is decorative. Most generic "AI-looking" interfaces fail before a single border or gradient is tuned because they inherit statistical template averages: centered heroes, indigo glows on black backgrounds, repetitive three-card feature grids, and uniform typography.

## 1. Brief Inference Gate (The Design Read)

Before writing markup or styles, translate the product prompt into an explicit **Design Read** so every component serves a coherent art direction:

1. **Product & Audience:** What is the artifact (developer workspace, editorial showcase, consumer fintech, marketing launch, internal admin)?
2. **Aesthetic Posture:** Which surface discipline fits (Soft Editorial, Swiss/Brutalist Utility, Minimalist Document, or Structured SaaS)?
3. **Typography Pairing:** Choose an intentional display/body/mono combination anchored to the domain (never default blindly to Inter-on-dark everywhere).
4. **Palette Foundation & Accent:** Define neutral background/foreground steps plus **one** accent color reserved for high-intent interactive states.
5. **Calibrate the Three Taste Dials (`1–10`):**

| Dial | Low (`1–3`) | Mid (`4–7`) | High (`8–10`) |
| --- | --- | --- | --- |
| **`DESIGN_VARIANCE`** | Conventional symmetric grids, predictable enterprise cadence | Asymmetric hero splits, varied column ratios, staggered rhythm | Editorial/brutalist framing, dramatic scale jumps, broken grids |
| **`VISUAL_DENSITY`** | Generous editorial margins (`py-24`–`py-32`), single focal points | Balanced SaaS spacing, scannable cards and forms | High-density tables, inspector sidebars, multi-pane toolbars |
| **`MOTION_INTENSITY`** | Instant/static (mandatory for 100+/day power tools & shortcuts) | Crisp `ease-out` micro-feedback (`150–250ms`), press scale `0.97` | Expressive physics springs and narrative transitions where earned |

### Aesthetic Archetype Profiles

| Archetype | Surfaces & Elevation | Color & Contrast | Typography & Rhythm |
| --- | --- | --- | --- |
| **Editorial Minimalist** | Flat warm surfaces, `1px` low-opacity hairlines, zero drop shadows | Off-white/stone canvas (`#FBFBFA`, `#F7F6F3`), warm ink (`#1A1A19`), 1 muted accent | Expressive serif or grotesque display + crisp monospace specs (`65ch` measure) |
| **Soft Luxury** | Layered soft ambient shadows, subtle translucency, generous radiuses | Low-saturation warm neutrals; avoid `#000000` on `#FFFFFF` glare | Refined display + generous line height (`1.5–1.6`), calm negative space |
| **Industrial / Swiss** | Rigid exposed grid lines, sharp corners or tight `2–4px` radii, stark partitions | Monochrome ink/paper with high-voltage utility accent (amber/crimson/cobalt) | Heavy grotesque headers (`clamp(...)`) juxtaposed with tracked micro-metadata |
| **Structured SaaS** | Semantic gray ramps (`gray25`–`gray900`), `xs`–`xl` layered shadows + inset hairlines | WCAG AA semantic ramps (`primary`, `error`, `warning`, `success`), clean dark mode | Modular type scale, `tabular-nums` metrics, predictable spacing tokens |

---

## 2. Anti-"AI Slop" Guardrails & Replacements

| Generic AI Tell | Why It Fails | High-Craft Replacement |
| --- | --- | --- |
| Centered hero headline + radial purple/indigo blur on `#000`/`slate-950` + pill CTA | Immediately reads as an unedited LLM template; sacrifices above-the-fold clarity for haze | Left-aligned asymmetric split with commanding type, real product UI or authentic imagery, and `min-height: 100svh` |
| Three identical feature cards (`icon tile + bold title + 2-line gray blurb`) | Equal visual weight signals zero hierarchy; encourages filler copy | Alternating spec rows, numbered editorial index (`01`, `02`, `03`), comparison table, or asymmetric 2:1 bento |
| Card nested inside card (or decorative rounded icon box above every heading) | Creates visual noise, cramped concentric corners, and diluted scannability | Flat section dividers or single-layer containers; keep icons functional (actions, status, navigation) |
| Eyebrow badge/pill over every single section title | Exhausts attention hierarchy; turns badges into wallpaper | Use at most one contextual label where classification actually aids scanning |
| Two consecutive sections with the exact same layout blueprint | Produces monotonous vertical scrolling fatigue | Alternate layout geometry (e.g., split showcase → dense data strip → editorial quote/list) and surface polarity |
| Generic copy: buzzwords, ubiquitous headline em-dashes, emoji bullets, `TODO` stubs | Erodes product credibility and leaves unfinished artifacts | Plain, active-voice copy grounded in concrete product capabilities; zero placeholder stubs |

---

## 3. Color & Surface Restraint

- **Neutral foundation first:** Dedicate ~85–90% of viewport area to low-saturation neutrals (warm stone, cool slate-free grays, or calibrated charcoal). Pure `#000000` on pure `#FFFFFF` causes halation glare; prefer deep charcoal (`#0A0A0A`–`#18181B`) and warm/off-white (`#FAFAFA`–`#F7F6F3`).
- **One primary accent per view:** Reserve brand saturation for primary CTAs, active selections, links, and focus indicators. Keep semantic status colors (`error`, `warning`, `success`) strictly tied to state feedback.
- **Tokenize for both modes:** Map semantic surface, border, and text tokens (`--surface-canvas`, `--surface-elevated`, `--border-subtle`, `--text-primary`, `--text-secondary`) rather than hardcoding raw hex values inside components.
- **Avoid gratuitous glassmorphism:** Only apply `backdrop-filter: blur()` to floating functional chrome (sticky toolbars, floating navs, transient sheets) where content genuinely scrolls underneath—never stack translucent surfaces on top of each other.

---

## 4. Typography, Scale & Vertical Rhythm

- **Inverse leading and tracking by scale:**
  - Large display headlines (`>= 32px`): tight leading (`1.05–1.2`) and negative tracking (`-0.02em` to `-0.03em`) so giant letters hold together as a word shape.
  - Body prose (`14–18px`): comfortable leading (`1.45–1.6`) and neutral tracking (`0` to `-0.005em`).
  - Micro uppercase metadata/labels (`11–12px`): positive tracking (`+0.02em` to `+0.06em`) for legibility.
- **Readable measure:** Cap prose blocks at `max-width: 65ch` (stay within `55–75ch`). Ultra-wide paragraphs destroy eye tracking on desktop monitors.
- **Fluid container gutters:** Use responsive clamping for outer margins (`clamp(1rem, 2.2vw, 2rem)`) and consistent `4px`/`8px` spacing multiples so sections breathe proportionally across breakpoints.
- **Weight + size + color hierarchy:** Separate primary titles, secondary metadata, and tertiary timestamps through weight (`600` vs `400`), scale, and ink opacity—never rely on font size alone.

---

## 5. Elevation, Hairlines & Container Geometry

Choose one surface delineation strategy per product rather than mixing random shadows and heavy borders:

1. **Hairline + Ambient Shadow (SaaS / Precision UI):**
   ```css
   .surface-raised {
     box-shadow:
       0 0 0 1px rgba(15, 23, 42, 0.08),
       0 4px 12px -2px rgba(15, 23, 42, 0.06),
       0 1px 2px rgba(15, 23, 42, 0.04);
   }
   ```
2. **Skeuomorphic Tactile Control (Buttons / Inputs):**
   Combine a 1px inset ring with a subtle bottom/top edge highlight so controls feel crisp on light and dark backgrounds without shifting layout geometry on hover.
3. **Strict Concentric Radii:**
   Whenever a rounded element sits inside a rounded container with padding `P`, keep corner arcs concentric:
   `outerRadius = innerRadius + P` (equivalently `innerRadius = max(0, outerRadius - P)`).
   For example, a `16px`-radius card with `8px` padding should frame an inner thumbnail at `8px` radius—never `16px` inside `16px`.
