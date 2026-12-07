# Design Tokens, Theming & Styling Architecture

Both `untitleduico/react` and `shadcn-ui/ui` achieve seamless brand customization and dark mode support by enforcing a **strict separation between raw palette scales, semantic color roles, and component class recipes**.

## 1. Two-Tier Semantic Token Architecture

Never bind component styles directly to hex codes (`#7F56D9`), raw functional colors (`rgb(15, 23, 42)`), or raw Tailwind color ramps (`bg-gray-100`, `text-slate-700`). Define a two-tier CSS custom property pipeline:

1. **Tier 1 — Primitive / Scale Tokens**: Raw color ramps (neutral 25–950, brand 50–950, red/green/amber scales in OKLCH or RGB), base spacing unit, font stacks, shadow definitions, and base `--radius`.
2. **Tier 2 — Semantic Role Tokens**: Purpose-named CSS variables mapped to Tier 1 values in `:root` (light) and remapped inside `.dark` / `.dark-mode`:

| Role Category | Untitled UI Naming (`theme.css`, 379 vars) | shadcn/ui Naming (`globals.css`, 93 vars) | Purpose |
| --- | --- | --- | --- |
| **Canvas & Surface** | `--color-bg-primary`, `bg-secondary`, `bg-tertiary`, `bg-overlay` | `--background`, `--card`, `--popover`, `--muted`, `--surface` | Layered surface hierarchy (page -> card -> inset/table header -> popover) |
| **Foreground / Text** | `--color-text-primary`, `text-secondary`, `text-tertiary`, `text-placeholder`, `--color-fg-quaternary` | `--foreground`, `--card-foreground`, `--muted-foreground`, `--accent-foreground` | Contrast hierarchy for headings, labels, muted hints, placeholders, and icons |
| **Interactive Brand** | `--color-bg-brand-solid`, `bg-brand-solid_hover`, `text-brand-secondary` | `--primary`, `--primary-foreground`, `--accent`, `--secondary` | Primary CTAs, active tabs, selected checkboxes, brand links |
| **Destructive / Status** | `--color-bg-error-solid`, `bg-error-primary`, `text-error-primary`, `border-error_subtle` | `--destructive`, `--destructive-foreground` | Danger buttons, validation borders, inline error text |
| **Borders & Focus Rings** | `--color-border-primary`, `border-secondary`, `--color-focus-ring`, `focus-ring-error` | `--border`, `--input`, `--ring` | 1px surface hairlines, form input borders, keyboard focus outlines |

### Why Semantic Roles Beat `dark:` Prefixes Everywhere

Notice how `untitledui-react` overrides `--color-bg-primary`, `--color-text-primary`, `--color-border-secondary`, and `--color-utility-*` inside `.dark-mode` at the CSS variable layer. Components simply write `bg-primary text-primary border-secondary` **once**, cutting duplicated `dark:` utility strings dramatically while guaranteeing consistent dark-mode contrast. Reserve `dark:` overrides in TSX only for translucent glass/input surfaces (e.g., `dark:bg-input/30`, `dark:aria-invalid:ring-destructive/40`) where opacity behaves differently on dark vs. light backdrops.

## 2. Typography, Spacing & Radius Scales

- **Separate UI text from display headings**:
  - *UI body & controls*: `text-xs` (`12px`), `text-sm` (`14px`), `text-md`/`text-base` (`16px`) paired with explicit line-heights (`1.5` / `20px`–`24px`). Avoid `< 12px` text for interactive controls or critical hints.
  - *Display headings*: Scale cleanly (`display-xs` 24px -> `display-2xl` 72px) with tighter negative letter-spacing (`-0.72px` to `-1.44px` on `display-md`+) and explicit line heights.
  - *Mobile input zoom guard*: In `shadcn/ui`'s `Input`, mobile uses `text-base` (`16px`) stepping down to `md:text-sm` (`14px`) on desktop so iOS Safari does not auto-zoom when focusing inputs.
- **4px Spatial Rhythm**: Anchor paddings, gaps, and control heights on a consistent 4px grid (`h-8` 32px `sm`, `h-9` 36px `default`, `h-10` 40px `lg`; `gap-1.5` 6px label-to-input, `gap-2` 8px icon-to-label, `gap-4`–`gap-6` 16–24px card sections).
- **Proportional Radii**: Derive inner radii from a single root `--radius` (`--radius-sm: calc(var(--radius) * 0.6)`, `--radius-lg: var(--radius)`, `--radius-xl: calc(var(--radius) * 1.4)`), or nest inner elements (`rounded-[calc(var(--radius)-5px)]` for `kbd`/addon buttons inside an input) so nested corners look optically concentric.

## 3. Elevation, Borders & Surface Contrast

- **Hairline borders + subtle shadows**: Combine `ring-1 ring-inset` or `border` with soft elevation (`shadow-xs` on inputs/buttons, `shadow-sm` on cards, `shadow-lg`/`shadow-xl` on popovers/modals) rather than heavy drop shadows that turn muddy in dark mode.
- **Inset borders over layout-shifting outlines**: Using `ring-1 ring-inset` (or pseudo-element `after:h-px after:bg-border-secondary`) keeps component dimensions identical across default, hover, and `ring-2` error/focus states without 1–2px layout jitter.
- **Translucent modal backdrops**: Pair high-elevation dialogs (`bg-primary`/`bg-background`, `shadow-xl`) with dimmed + optionally blurred overlays (`bg-overlay/70 backdrop-blur-[6px]` or `bg-black/50`) to reinforce depth.

## 4. Variant APIs & Class-Merging Discipline

Always expose `className` on component roots and pass final class strings through a conflict-aware merge helper (`cn` via `clsx` + `tailwind-merge`, or `cx` via `extendTailwindMerge` — observed in **85.4%** of primary corpus files and **90.3%** overall):

- **Custom utility groups need `extendTailwindMerge`**: If your design system adds custom text tokens like `text-display-sm` alongside color tokens like `text-primary`, default `tailwind-merge` can misclassify `text-display-sm` as a color and strip `text-primary`! Register custom scale groups explicitly (`extend: { theme: { text: ["display-xs", ...] } }`, as seen in `untitledui-react/utils/cx.ts`).
- **Choose between `cva` and structured style objects**:
  - Use **`cva`** (`class-variance-authority`, ~25–30% of `shadcn/ui` files) when a component exports reusable variant styles (`buttonVariants`, `badgeVariants`, `tabsListVariants`) or combines multi-axis `variants` + `compoundVariants` + `VariantProps<typeof ...>`.
  - Use **typed lookup maps (`sortCx` / `const sizes = { ... }`)** (~32% of `untitledui-react` files) when variants govern multiple nested slots (`root`, `iconLeading`, `iconTrailing`, `linkRoot`) in one cohesive map.
- **Never concatenate classes with raw template strings** (`className={\`px-4 \${className}\`}`) — caller overrides like `px-2` will lose unpredictably to CSS source order instead of merging cleanly.

## 5. Multi-Style Decoupling (Optional for Design Systems)

When maintaining multiple visual themes across one component API (such as `shadcn/ui`'s `bases/*` + `styles/style-*.css`), tag semantic structural hooks (`cn-button`, `cn-dialog-content`, `data-slot="button"`) in TSX and place pure styling rules in theme stylesheets—keeping behavior and accessibility completely invariant across visual themes.
