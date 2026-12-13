# UI Component & Design-System Review Checklist

Use this checklist when designing new UI primitives, assembling a design system, or reviewing component pull requests.

## 1. Architecture & Composition
- [ ] **Right primitive boundary**: Stateful overlays, menus, selects, tabs, sliders, and tooltips wrap a headless primitive (React Aria, Radix UI, Base UI) rather than hand-rolling focus trapping, roving tabindex, or ARIA state machines.
- [ ] **Compound API over prop bloat**: Multi-part layouts (`Dialog`, `Card`, `Table`, `EmptyState`, `Field`) export composable sub-components connected via React Context or `data-slot` attributes rather than boolean/render-prop monoliths.
- [ ] **Cohesive file size**: Component files stay concise (target median `<= 140` lines, p90 `<= 320` lines); suites over `~350` lines extract shared types/styles/sub-parts into sibling files.
- [ ] **Named exports & boundary hygiene**: Exports are named (`export { Button }` — no `export default`); `"use client"` is present only on interactive/hook-using files so static layout shells remain server-renderable.
- [ ] **React 19 prop/ref forwarding**: Props extend `ComponentProps<...>` (with conflicting HTML keys like `size` omitted), spread `...props` onto the underlying primitive/element, and pass `ref` directly without `React.forwardRef`.
- [ ] **Single polymorphic contract**: Polymorphism uses one project-wide convention (`asChild`, `render` prop, or discriminated `href` union) rather than mixing patterns.

## 2. Design Tokens, Theming & Styling
- [ ] **Two-tier semantic CSS tokens**: Components reference semantic role variables (`--background`, `--foreground`, `--primary`, `--destructive`, `--border`, `--ring` or `--color-bg-primary`, `--color-text-primary`, `--color-border-secondary`), never raw `#hex`, `rgb()`, `hsl()`, or `oklch()` literals.
- [ ] **No raw palette leaks**: Component TSX avoids raw scale classes (`bg-gray-500`, `text-slate-700`, `border-blue-600`) except inside token/theme stylesheets or genuine brand SVG artwork.
- [ ] **Dark mode via CSS variables**: Light/dark themes flip semantic token values in `:root` / `.dark` rather than scattering redundant `dark:` overrides across every component line.
- [ ] **Safe class merging**: Caller `className` is merged with `cn()` / `cx()` (with `extendTailwindMerge` configured for any custom `text-display-*` scale tokens) — never raw string concatenation.
- [ ] **Structured variant definitions**: Multi-variant styling uses `cva` or typed `sortCx` / lookup maps with explicit `defaultVariants` or defaults, not sprawling inline ternary chains.
- [ ] **4px rhythm & proportional radii**: Heights, padding, gaps, and typography follow a consistent scale (`4px` grid; optical `calc(var(--radius) - ...)` on nested controls; mobile input font `>= 16px` if preventing Safari zoom).

## 3. Accessibility & Interaction States
- [ ] **Visible `:focus-visible` indicator**: Interactive controls provide a high-contrast `focus-visible:` / `isFocusVisible` ring (or `focus-within` on composite input shells) and never strip `outline-none` / `outline-hidden` without a replacement ring.
- [ ] **Semantic interactive elements**: Actions use `<button type="button">` and navigation uses `<a href="...">` — zero `<div onClick>` or `<span onClick>` fake buttons.
- [ ] **Icon-only buttons named**: Every icon-only trigger carries `aria-label`, `aria-labelledby`, or `<span className="sr-only">`; decorative icons inside buttons/inputs carry `aria-hidden="true"` and `pointer-events-none`.
- [ ] **Complete form wiring**: Inputs pair with an associated `<label>`, helper description (`aria-describedby`), invalid marker (`aria-invalid`), and accessible error text (`FieldError` / `slot="errorMessage"`).
- [ ] **Deliberate disabled semantics**: Standard disabled inputs use `disabled` / `isDisabled`; interactive elements carrying explanatory tooltips or toolbar positions use `aria-disabled="true"` so keyboard users can still reach the explanation.
- [ ] **Overlays, tables & async states**: Modals/drawers trap focus, restore focus on close, support `Escape`, and carry a `DialogTitle`/`aria-label`; tables wrap in `overflow-x-auto`; loading buttons preserve width and prevent double-submission.

## 4. Automated Verification
- [ ] **Quantitative UI audit passes**: Run `bun <skill-dir>/scripts/audit-ui-components.mjs <components-dir> --strict` (or `node ...`) with zero unexplained `[WARN]` checks or raw clickable container findings.

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
