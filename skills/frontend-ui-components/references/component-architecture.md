# Component Architecture & Composition

Modern UI systems in both `untitleduico/react` and `shadcn-ui/ui` share a distinct architectural philosophy: **copy-owned source components** layered over **headless accessibility primitives**, exposed through **cohesive compound APIs** rather than monolithic configuration objects.

## 1. Copy-Owned Components vs. Black-Box Packages

Traditional component packages ship compiled bundles with escape hatches (`theme` overrides, deeply nested CSS specificity selectors, or dozens of render props). Copy-owned registries invert this model:

- **Full source ownership**: Teams own the TSX file directly in their repository. Adding a custom variant, tweaking spacing, or wiring app-specific analytics takes a local edit instead of a library fork.
- **Zero styling lock-in**: Components consume the project's semantic CSS tokens and utility merge helper (`cn`/`cx`) directly, eliminating runtime CSS-in-JS overhead and cascade wars.
- **Stable dependency boundary**: Behavioral complexity (focus trapping, ARIA state machines, collision positioning, keyboard roving tabindex) stays inside headless primitives, while visual tokens and layout anatomy live in editable application files.
- **Update discipline**: Keep business/domain state (`useQuery`, route navigation, API mutations) out of base UI files so design-system updates remain clean, localized diffs.

## 2. Headless Primitive Delegation

Across the analyzed corpus, **67.1%** of primary `.tsx` files (**68.5%** across all five sets) delegate state and accessibility mechanics rather than hand-rolling DOM event state machines:

| Primitive Tier | Examples | When to Use | Empirical Share |
| --- | --- | --- | --- |
| **Native HTML elements** | `<button>`, `<input>`, `<textarea>`, `<table>` | Stateless semantics, native form controls, simple structural cards/headers | `~25–35%` (`Card`, `Input`, `Table`, `Badge`) |
| **Headless UI engines** | React Aria Components, Radix UI, Base UI | Anything with overlays, focus management, roving keyboard nav, or composite ARIA roles (`Dialog`, `Select`, `Tabs`, `Menu`, `Popover`, `Checkbox`, `Slider`) | `57–61%` of component sets |
| **Specialized domain engines** | `cmdk`, `vaul`, `react-day-picker`, `input-otp`, `@tanstack/react-table`, `embla-carousel-react`, `recharts` | Complex pointer/virtualization/calendar/chart math where edge cases are deep | `~8–15%` |

### Prefix & Wrap Primitives Cleanly

- **Prevent name collisions**: When wrapping a headless primitive with the same domain name (`Button`, `Dialog`, `Select`, `Input`), alias imports consistently (`Button as AriaButton` or `Dialog as DialogPrimitive`) so local exports stay clean and callers never mix raw primitives with styled wrappers by accident.
- **Preserve primitive slots and state**: Forward `...props` onto the root primitive element and merge `className` with `cn()` / `cx()`. For React Aria components whose `className` can be a state callback `(state) => string`, support both static strings and render-state callbacks (`typeof className === "function" ? className(state) : className`).

## 3. Compound Components Over "God Components"

A persistent UI anti-pattern is the prop-bloated "god component" (`<Modal title="..." subtitle="..." footerButtons={...} headerExtra={...} hideDivider showCloseIcon />`) that grows a new boolean prop for every layout tweak.

Both reference ecosystems replace prop explosion with **compound sub-components** (`53.7%` of primary files and `80.3%` of `shadcn/ui` files export 2–23 sub-parts; median **2–4** exports per file, p90 **9–10**):

- **Namespace-dot vs. flat named exports**:
  - *Flat named exports* (`Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogFooter`) tree-shake effortlessly with zero runtime property attachment and work cleanly in React Server Components when sub-parts are stateless layout containers.
  - *Namespace attachment* (`Select.Item`, `Select.ComboBox`, `Dropdown.Menu`, `EmptyState.Root`) groups discoverability under a single autocomplete root while optionally re-exporting named symbols.
- **Two ways to share parent state**:
  1. **React Context** (`TableContext`, `TabListContext`, `TextFieldContext`, `EmptyState` `RootContext`): Propagates shared density (`size="sm" | "md"`), orientation, or class overrides downward without prop drilling.
  2. **Structural `data-slot` hooks** (`data-slot="card-header"`, `data-slot="field-description"`, `data-slot="select-value"` — used in **95.1%** of `shadcn/ui` files) or semantic `data-*` attributes (`data-icon`, `data-text`, `data-input-wrapper` in `untitledui-react`): Lets parent CSS query child presence (`has-data-[slot=card-action]:grid-cols-[1fr_auto]`, `*:data-icon:size-5`, `in-data-input-wrapper:rounded-l-none`) with zero extra React Context overhead.

### Sizing & Splitting Discipline

- Keep **>= 80%** of component files at or below **200 lines** (corpus median **99.5–105.5L**, p90 **274–281L**).
- When a compound component crosses **~350 lines**, split shared types/context/styles into sibling internal modules (`select-shared.ts`, `select-item.tsx`, `select-footer.tsx`, `pagination-base.tsx`) rather than burying 600+ lines of unrelated markup in one file.

## 4. Prop Forwarding, Refs & Polymorphism

### React 19 Ref-as-Prop & Type Derivation

- **Zero `forwardRef` boilerplate**: Across all **352 `.tsx`** files analyzed, `React.forwardRef` appeared **0 times**. Modern React passes `ref` as an ordinary prop.
- **Extend native/primitive element props**: Derive component props via `React.ComponentProps<"button">`, `React.ComponentPropsWithRef<typeof El>`, or `Omit<AriaButtonProps, "children" | "className">` so standard HTML attributes (`id`, `aria-*`, `data-*`, `disabled`, `type`, `onClick`) flow through predictably.
- **Explicitly omit conflicting keys before extending**: HTML `<input>` defines a numeric `size` attribute; always write `Omit<AriaInputProps, "size">` before declaring `size?: "sm" | "md" | "lg"`. Similarly omit `"className"` or `"children"` when narrowing React Aria render-prop types to `string` / `ReactNode`.

### Polymorphism Patterns

Choose one consistent polymorphic mechanism matching your primitive layer—never mix competing patterns on the same component:

| Mechanism | Ecosystem | How It Works | Tradeoff |
| --- | --- | --- | --- |
| **`asChild` + `Slot`** | Radix UI (`23–25%`) | `<Button asChild><Link href="/docs">Docs</Link></Button>` merges props/classes onto the single child element | Ergonomic for consumers, but requires strictly one React element child and hides prop types on wrapped elements |
| **`render` prop** | Base UI (`18.8%`) | `<DialogClose render={<Button variant="outline" />} />` passes a typed JSX element or render callback | Explicit, SSR-safe, works seamlessly with multi-child slots without cloning children |
| **Dedicated dual-variant or `slot` prop** | React Aria (`untitledui-react`) | Discriminated prop union (`ButtonProps \| LinkProps` switching on `"href" in props` to `<AriaLink>` vs `<AriaButton>`) plus `slot="close"` wiring | Type-safe discrimination (`href` disables `type="submit"`), zero child cloning bugs |

## 5. Module Hygiene

- **Named exports only**: **100%** of analyzed component files (`352 / 352`) use named exports (`0` `export default`), enabling deterministic auto-imports, refactoring safety, and tree-shaking.
- **Boundary directives**: Mark files using React hooks, context, or client-only headless primitives with `"use client"` at line 1, while keeping pure server-safe presentational primitives (`Card`, `Badge`, `Empty`, `Table`) directive-free when possible so they render inside Server Components without client bundle bloat.
