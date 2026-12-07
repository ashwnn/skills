# Empirical Corpus Metrics (Untitled UI React & shadcn/ui)

Quantitative static analysis across **356 component files (352 `.tsx` + 4 `.ts`), 47,677 total lines (43,406 non-empty SLOC), and 1,661 exported component units** from two foundational copy-owned React + Tailwind UI ecosystems: `untitleduico/react` and `shadcn-ui/ui` (v4 registry). Every figure below is stored in [`metrics.json`](./metrics.json).

## Corpus Scope & Methodology

- **`untitleduico/react` (Core UI — 107 files / 103 `.tsx`)**: Includes `components/base/`, `components/application/`, and `components/foundations/featured-icon/`. Excludes `*.demo.tsx`, `*.story.tsx`, `*.stories.tsx`, and the 99 static brand/payment/social SVG icon wrappers under `components/foundations/{integration,payment,social}-icons` and `logo/`.
- **`shadcn-ui/ui` (`new-york-v4/ui` — 61 `.tsx` files)**: The primary inline-Tailwind copy-owned UI registry (`_registry.ts` excluded).
- **`shadcn-ui/ui` Multi-Primitive Bases (`bases/{radix,base,aria}/ui` — 188 `.tsx` files)**: Parallel implementations of the same component suite across Radix UI (`63` files), Base UI (`64` files), and React Aria Components (`61` files) where visual tokens are delegated to `styles/style-*.css` classes (`cn-*`).

| Component Set | `.tsx` Files | Total Lines / SLOC | Exported Parts | Lines (Med / p90 / p95) | `<= 200L` / `<= 350L` | Compound Files (`>= 2` exports) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `untitledui-react` (Core UI) | 103 | 15,043 / 13,474 | 236 | `113 / 318.6 / 393.5` | `78.6% / 91.3%` | `37.9%` (med `1`, p90 `6`) |
| `shadcn/ui` (`new-york-v4/ui`) | 61 | 7,355 / 6,705 | 342 | `89 / 249 / 276` | `83.6% / 96.7%` | `80.3%` (med `4`, p90 `10`) |
| **Primary Inline-Tailwind Combined** | **164** | **22,398 / 20,179** | **578** | **`105.5 / 274.2 / 373.7`** | **`80.5% / 93.3%`** | **`53.7%` (med `2`, p90 `9`)** |
| `shadcn/ui` (`bases/radix/ui`) | 63 | 8,202 / 7,518 | 367 | `93 / 276.4 / 322.9` | `77.8% / 96.8%` | `81.0%` (med `4`, p90 `11.6`) |
| `shadcn/ui` (`bases/base/ui`) | 64 | 8,599 / 7,896 | 383 | `92.5 / 281.1 / 318.3` | `73.4% / 96.9%` | `82.8%` (med `5`, p90 `12`) |
| `shadcn/ui` (`bases/aria/ui`) | 61 | 8,478 / 7,813 | 333 | `95 / 268 / 336` | `75.4% / 95.1%` | `80.3%` (med `4`, p90 `10`) |
| **All 5 Sets Combined** | **352** | **47,677 / 43,406** | **1,661** | **`99.5 / 280.8 / 345.4`** | **`77.8% / 94.9%`** | **`68.5%` (med `3`, p90 `10`)** |

**Key insight**: Both ecosystems avoid sprawling monoliths: roughly **80% of component files stay at or under 200 lines**, and **93–97% stay under 350 lines**. The handful of files exceeding 400 lines are compound layout suites exporting 6–23 sub-components (`sidebar.tsx`: 727L / 23 parts) or SVG badge art (`app-store-buttons.tsx`: 598L).

## Primitive Delegation & Composition Mechanics

| Signal | `untitledui-react` | `shadcn` (`new-york-v4`) | `shadcn` (`bases/radix`) | `shadcn` (`bases/base`) | `shadcn` (`bases/aria`) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Headless / specialized primitive usage | `65.0%` | `75.4%` | `71.4%` | `70.3%` | `67.2%` |
| Dominant primitive engine | React Aria (`59.2%`) | Radix UI (`60.7%`) | Radix UI (`57.1%`) | Base UI (`59.4%`) | React Aria (`57.4%`) |
| Polymorphic composition pattern | `slot=` (`12.6%`), render fns (`48.5%`) | `asChild` / `Slot.Root` (`23.0%`) | `asChild` / `Slot.Root` (`25.4%`) | `render` prop (`18.8%`) | `slot=` (`14.8%`), render fns (`23.0%`) |
| Named-only exports (`0` defaults) | `100%` | `100%` | `100%` | `100%` | `100%` |
| `React.forwardRef` calls | `0` | `0` | `0` | `0` | `0` |
| Prop spreading (`...props`/`...rest`) | `63.1%` | `98.4%` | `98.4%` | `98.4%` | `100.0%` |

**Key insights**:
- **Roughly two-thirds of components delegate state & ARIA mechanics**: Stateful interactive controls (`Dialog`, `Select`, `ComboBox`, `Dropdown`, `Tabs`, `Tooltip`, `Checkbox`, `Radio`, `Slider`, `DatePicker`) never hand-roll focus trapping, roving `tabIndex`, or dismissal logic; the remaining ~25–35% are layout/display primitives (`Card`, `Badge`, `Empty`, `Separator`, `Table`, `Skeleton`) or thin native `<input>` wrappers (`Input`).
- **Zero `forwardRef`, 100% named exports**: Modern React 19 copy-owned components accept `ref` directly as a prop via `React.ComponentProps<...>` (`96.7%` in `new-york-v4/ui`), `ComponentPropsWithRef<...>`, or `RefAttributes<...>` (`30.1%` combined in `untitledui-react`), eliminating `forwardRef` boilerplate across all **352 `.tsx` files**.

## Styling, Token Discipline & Accessibility Signals

| Signal | `untitledui-react` | `shadcn` (`new-york-v4`) | Combined Inline-Tailwind (`164` `.tsx`) |
| --- | ---: | ---: | ---: |
| `cn` / `cx` class-merge call | `80.6%` (`cx`) | `93.4%` (`cn`) | `85.4%` |
| Variant API (`cva` vs style map) | `32.0%` maps (`11.7%` `sortCx`) | `24.6%` `cva` calls | `29.2%` structured variants |
| Non-brand files with `#hex` literals | `1` file (`textarea.tsx` SVG URI) | `0` files | `0.6%` (`1 / 164`) |
| Non-brand files with raw Tailwind hues (e.g. `neutral-500`) | `1.0%` (`1` line in `badges.tsx`) | `0.0%` | `0.6%` (`1 / 164`) |
| `data-slot` structural hooks | `0.0%` (uses `data-icon`/`data-text`) | `95.1%` (`382` slots) | `35.4%` |
| Explicit `aria-*` attributes in TSX | `77.7%` (`231` attrs) | `39.3%` (`68` attrs) | `63.4%` |
| `focus-visible` / `isFocusVisible` on direct interactive controls | `78.3%` (`36 / 46`) | `90.9%` (`10 / 11`) | `80.7%` (`46 / 57`) |
| Fake-button `<div onClick>` / `<span onClick>` without semantics | `0` | `0` | `0` |
| CSS token count in theme stylesheet | `379` (`styles/theme.css`) | `93` (`app/globals.css`) | `93–379` semantic variables |

*Note on hex exclusion*: Raw SVG brand artwork (`app-store-buttons*.tsx`, `social-logos.tsx`, `social-button.tsx`), HTML numeric entities (`&#8230;`), and Recharts CSS attribute selectors (`[stroke='#ccc']`) are excluded from color-leak counts. Both repositories achieve **>= 99% semantic token compliance** inside UI component styling.

## Audit Thresholds (`audit-ui-components.mjs`)

| Dimension | Healthy Target | Warning Trigger |
| --- | --- | --- |
| Component file size (median / p90) | `<= 140L` / `<= 320L` | Median `> 140L` or p90 `> 320L` |
| Oversized files (`> 400L` excluding pure SVG art) | `<= 5.0%` of files | `> 5.0%` monolithic files |
| Hardcoded hex / `rgb()` / `hsl()` / `oklch()` literals | `<= 2.0%` of component files | `> 2.0%` (breaks theming & dark mode) |
| Raw Tailwind palette classes (`gray-500`, `blue-600`) | `<= 5.0%` of component files | `> 5.0%` outside token definitions |
| Interactive controls with `focus-visible` / `isFocusVisible` | `>= 75.0%` | `< 75.0%` or `outline-none` without ring |
| Raw clickable `<div>` / `<span>` without `role` + keyboard handler | `0` occurrences | Any fake non-semantic interactive container |
| Icon-only buttons with `aria-label` / `aria-labelledby` / `sr-only` | `>= 90.0%` | Unlabeled icon-only buttons |
| Named exports & class-merge (`cn`/`cx`) usage | `>= 95%` named / `>= 75%` merge | Excess default exports or raw string concatenation |
