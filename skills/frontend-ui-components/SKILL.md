---
name: frontend-ui-components
description: Design, build, refactor, review, and audit accessible React and Tailwind CSS UI components and design systems using copy-owned architecture, headless primitives, semantic CSS tokens, compound composition, and empirical baselines distilled from Untitled UI React and shadcn/ui. Use when creating or refactoring a component or component library, wiring Radix/Base UI/React Aria primitives, setting up design tokens, or reviewing a component PR.
metadata:
  version: "1.0.0"
  tags: "frontend, ui-components, design-system, accessibility, react, tailwind"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Frontend UI & Component Architecture

Build maintainable, accessible, copy-owned React UI components and design systems grounded in empirical analysis of **`untitleduico/react`** and **`shadcn-ui/ui`** (**356 component files / 352 `.tsx`, 47,677 lines, 1,661 exported component units** across inline-Tailwind and multi-primitive registries).

## When to Use

- Designing or refactoring a UI component library, design system, or shared `components/ui` layer.
- Defining design tokens (semantic surface/text/border roles, typography scales, elevation, dark mode CSS variables).
- Choosing headless primitive boundaries, variant APIs (`cva` vs. typed style maps), or compound component composition.
- Reviewing or auditing React/TSX components for accessibility gaps, token leaks, or monolithic prop bloat.

## Core Decision Rules

1. **Own the visual component layer; delegate interaction mechanics to headless primitives.** Keep visual markup and tokens editable in local TSX files, and delegate focus trapping, roving tabindex, collision positioning, and ARIA state machines to React Aria, Radix UI, or Base UI for any overlay, listbox, combobox, menu, tab, slider, or toggle (**67.1%** of primary corpus components delegate to headless/specialized primitives; reserve native HTML for static layout and simple `<input>`/`<button>` wrappers).
2. **Compose compound sub-components instead of prop-bloated "god components."** Expose cohesive parts (`DialogHeader`, `DialogTitle`, `DialogFooter` or `Select.Item`, `Select.Footer`) connected by React Context or structural `data-slot` attributes (**53.7%** of primary files and **80.3%** of `shadcn/ui` files are compound; median **2–4** parts/file). Keep **~80%** of files `<= 200` lines and split shared state/types when files exceed `~350` lines.
3. **Separate palette scales from semantic CSS tokens.** Map raw color ramps (`oklch`/`rgb`), radii, and shadows into semantic CSS custom properties (`--background`, `--foreground`, `--primary`, `--destructive`, `--border`, `--ring` or `--color-bg-primary`, `--color-text-primary`, `--color-fg-quaternary`) and flip them in `.dark` / `.dark-mode` (`93–379` tokens). Keep component TSX free of hardcoded hex/`rgb()`/`oklch()` literals (`<= 2%`) and raw palette hues like `bg-gray-500` (`<= 5%`).
4. **Enforce conflict-safe class merging and explicit variant schemas.** Always merge caller `className` with `cn()` or `cx()` (`85.4%` of primary files; extend `tailwind-merge` when adding custom `text-display-*` groups). Model discrete visual axes with `cva` (`24.6–29.5%` in `shadcn/ui`) or typed style maps (`32.0%` in `untitledui-react`) instead of nested template-string ternary chains.
5. **Preserve native element ergonomics, `ref` forwarding, and a single polymorphic pattern.** Extend `ComponentProps<...>` (explicitly `Omit`-ing conflicting HTML props like `size` on `<input>`), spread `...props`, accept `ref` directly as a prop (`0` `React.forwardRef` calls across all `352` `.tsx` files), use named-only exports (`100%` of corpus), and standardize on one polymorphism pattern (`asChild`, `render` prop, or discriminated `href` union).
6. **Never strip focus outlines without a `focus-visible` ring, and ban clickable `<div>`/`<span>` controls.** Every interactive control needs a high-contrast `focus-visible:` / `isFocusVisible` (or wrapper `focus-within`) indicator (**80.7%–90.9%** of direct interactive files). Use real `<button>` and `<a>` elements (**0** fake clickable containers across the corpus).
7. **Give every icon-only button an accessible name and hide decorative icons.** Provide `aria-label` or `<span className="sr-only">` on icon-only triggers (`CloseButton`, `ButtonUtility`, modal close buttons), mark decorative SVGs `aria-hidden="true"`, and keep form controls wired to `<label>`, helper text, `aria-invalid`, and error messaging (`role="alert"` / `slot="errorMessage"`).

## Workflow

1. **Run a baseline audit** on any component directory:
   ```sh
   bun <skill-dir>/scripts/audit-ui-components.mjs path/to/components
   ```
   Also works with `node <skill-dir>/scripts/audit-ui-components.mjs`. Pass `--json` for structured output, `--strict` to exit non-zero on `[WARN]` findings, or `--exclude dir1,dir2` to skip generated/demo/vendor folders.
2. **Inspect token and primitive boundaries**: Verify `:root` and `.dark` CSS custom properties cover canvas, surface, border, brand, destructive, and focus-ring roles, and confirm complex widgets (`Dialog`, `Select`, `Tabs`, `Tooltip`, `Dropdown`) wrap headless primitives rather than hand-rolled ARIA.
3. **Review components against the checklist**: Walk through [`templates/component-review-checklist.md`](templates/component-review-checklist.md) and consult the focused guides below for implementation patterns.

## Empirical Baselines (`untitledui-react` & `shadcn/ui`)

| Signal | `untitledui-react` (`103` `.tsx`) | `shadcn/ui new-york-v4` (`61` `.tsx`) | Primary Combined (`164` `.tsx`) | Audit Target |
| --- | ---: | ---: | ---: | --- |
| File length (median / p90) | `113L / 318.6L` | `89L / 249L` | `105.5L / 274.2L` | `<= 140L / <= 320L` |
| Files `<= 200L` / `<= 350L` | `78.6% / 91.3%` | `83.6% / 96.7%` | `80.5% / 93.3%` | `<= 5%` files `> 400L` |
| Compound files (`>= 2` exports) | `37.9%` (med `1`, p90 `6`) | `80.3%` (med `4`, p90 `10`) | `53.7%` (med `2`, p90 `9`) | Split >350L parts |
| Headless / specialized primitive share | `65.0%` (React Aria `59.2%`) | `75.4%` (Radix `60.7%`) | `67.1%` | Wrap overlays/inputs |
| `cn` / `cx` class merge adoption | `80.6%` (`cx`) | `93.4%` (`cn`) | `85.4%` | `>= 75%` |
| Non-brand files with `#hex` literals | `1` file (`textarea.tsx` URI) | `0` files | `0.6%` | `<= 2%` |
| Raw Tailwind hues (e.g. `neutral-500`) | `1.0%` (`1` file) | `0.0%` | `0.6%` | `<= 5%` |
| Direct interactive `focus-visible` coverage | `78.3%` | `90.9%` | `80.7%` | `>= 75%` |
| Fake `<div onClick>` / `<span onClick>` controls | `0` | `0` | `0` | `0` |
| Named-only exports / `forwardRef` calls | `100%` / `0` | `100%` / `0` | `100%` / `0` | `>= 95%` / `0` new |

## Supporting Material

- [`references/component-architecture.md`](references/component-architecture.md) — copy-owned registries, headless primitive delegation (React Aria / Radix / Base UI), compound APIs, `data-slot` vs. Context, React 19 refs, and polymorphism (`asChild` vs. `render` vs. discriminated `href`).
- [`references/tokens-theming-and-styling.md`](references/tokens-theming-and-styling.md) — two-tier semantic token architecture, typography/spacing/radius scales, elevation & inset rings, dark mode via CSS variables, and `cn`/`cx`/`cva`/style-map discipline.
- [`references/accessibility-and-forms.md`](references/accessibility-and-forms.md) — `:focus-visible` & `focus-within` rings, icon-only button naming, form label/hint/error wiring, `disabled` vs. `aria-disabled`, overlays, tables, and empty/loading states.
- [`references/corpus-metrics.md`](references/corpus-metrics.md) and [`references/metrics.json`](references/metrics.json) — full empirical breakdown across `untitledui-react`, `new-york-v4/ui`, and `bases/{radix,base,aria}/ui`.
- [`templates/component-review-checklist.md`](templates/component-review-checklist.md) — actionable UI & design-system review checklist.
- [`scripts/audit-ui-components.mjs`](scripts/audit-ui-components.mjs) — zero-dependency Node/Bun static auditor with `--json`, `--strict`, and `--exclude`.
