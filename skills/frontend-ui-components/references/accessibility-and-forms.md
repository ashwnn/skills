# Accessibility, Form Ergonomics & Interactive Patterns

Accessibility is structural, not cosmetic. In both `untitleduico/react` and `shadcn-ui/ui`, interactive reliability comes from native semantics, headless state wiring, visible focus indicators, and consistent form/overlay contracts.

## 1. Focus Visibility & Keyboard Navigation

- **Never strip focus indicators globally**: Never write `outline-none` or `outline-hidden` unless immediately replaced with a high-contrast `focus-visible:` ring (`focus-visible:outline-2 focus-visible:outline-offset-2 outline-focus-ring` or `focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50`). In `new-york-v4/ui`, **90.9%** of direct interactive control files (100% including `buttonVariants`-backed `pagination.tsx`) enforce explicit `focus-visible` styling.
- **Prefer `:focus-visible` over `:focus` for buttons and tabs**: Pointer clicks should not flash heavy keyboard rings, while `Tab`/arrow navigation must show clear 2–3px contrast rings (`>= 3:1` against adjacent surfaces).
- **Use `focus-within` / `isFocusWithin` for composite input shells**: When an input sits inside a container with leading icons, prefixes, suffixes, or trailing buttons (`InputBase`, `InputGroup`), draw the focus ring on the wrapper (`group/input` or `has-[[data-slot=input-group-control]:focus-visible]:ring-[3px]`) and zero out the inner `<input>` outline so the entire control reads as one focused widget.
- **Zero fake `<div>`/`<span>` buttons**: Never attach `onClick` to a `<div>` or `<span>` as an interactive control (`0` genuine fake buttons across all 352 analyzed corpus files).
  - Use native `<button type="button">` for actions and `<a href="...">` for navigation. (If a link control has `href === undefined` when disabled, render a `<button>` rather than a clickable `<span>`—see `button-utility.tsx`).
  - Only narrow exceptions are acceptable on non-button containers: `e.stopPropagation()` on passive hint text inside a `<label>` (`Checkbox`) or mouse-only focus forwarding on an input addon wrapper (`InputGroupAddon` focusing its sibling `<input>`).

## 2. Icon-Only Buttons & Decorative SVGs

- **Every icon-only button must carry an accessible name**:
  - Either pass `aria-label="..."` directly (e.g., `CloseButton` defaulting `aria-label={label || "Close"}` and `ButtonUtility` setting `"aria-label": tooltip`)
  - Or include `<span className="sr-only">Close</span>` inside the button (used in **14.8–16.4%** of `shadcn/ui` files for modal/sheet/drawer close triggers).
- **Hide decorative icons from screen readers**: Mark decorative icons inside labeled buttons, inputs, and selects with `aria-hidden="true"` so assistive tech announces `"Delete item"` rather than `"Trash01 graphic Delete item"`.
- **Keep icon pointer events transparent**: Apply `pointer-events-none shrink-0` on icons inside buttons and input overlays so SVGs never steal clicks or distort flexbox sizing.

## 3. Form Field Ergonomics & Validation Wiring

Every form field (`Input`, `TextArea`, `Select`, `Checkbox`, `RadioGroup`) should compose cleanly around four coordinated pieces:

1. **Label (`<label>` / `FieldLabel`)**: Associated via `htmlFor`/`id` or React Aria's `TextField` / `Checkbox` context so clicking the label focuses or toggles the control. Never rely solely on `placeholder` as a field label.
2. **Required & optional indicators**: Render required asterisks visually (`*`) while preserving semantic `required` / `aria-required` attributes.
3. **Helper & error text (`HintText`, `FieldDescription`, `FieldError`)**: Wire descriptions via `aria-describedby` (or React Aria `slot="description"` / `slot="errorMessage"`) and give errors `role="alert"` or live announcements where dynamically injected.
4. **Invalid state styling (`aria-invalid` / `data-invalid`)**: Style invalid borders and rings with semantic error tokens (`aria-invalid:border-destructive aria-invalid:ring-destructive/20` or `group-invalid:ring-error_subtle`) so color-blind users get border weight/icon/text feedback alongside hue shifts.

### Native `disabled` vs. `aria-disabled`

- Use native `disabled` (or React Aria `isDisabled`) on standard `<button>`/`<input>`/`<select>` elements that should drop out of tab order and block form submission (`disabled:cursor-not-allowed disabled:opacity-50` or `disabled:pointer-events-none disabled:opacity-50`).
- Prefer `aria-disabled="true"` (preventing action in `onClick`/`onPress` while staying focusable) on toolbar items, trigger buttons attached to explanatory tooltips, or menu actions where keyboard/screen-reader users still need to discover *why* an action is unavailable. Never wrap a native `disabled` button inside a tooltip trigger expecting hover/focus tooltips to remain reachable!

## 4. Overlays, Modals, Drawers & Tooltips

- **Focus containment & Escape dismissal**: Delegate `Dialog`, `Modal`, `AlertDialog`, `Sheet`/`SlideoutMenu`, `Popover`, and `DropdownMenu` to headless primitives (`DialogPrimitive`, `AriaModalOverlay`) that portal to `document.body`, trap Tab focus, restore focus to the trigger on close, lock background scroll, and dismiss on `Escape`.
- **Required dialog labeling**: Every dialog must render an accessible title (`DialogTitle` / `Heading slot="title"`) or explicit `aria-label` (for drawers without visible headings) plus `DialogDescription` for destructive confirmations.
- **Viewport-safe overflow**: Cap modal height to viewport space (`max-h-[calc(var(--visual-viewport-height)-...)] overflow-y-auto`) and stack modal footer actions (`flex-col-reverse sm:flex-row sm:justify-end`) so primary actions stay ergonomic on mobile.
- **Tooltips are supplementary only**: Never place essential errors, interactive links, or primary instructions inside hover tooltips (`Tooltip` / `TooltipContent`); keep triggers focusable (`<button>`), and use click-triggered popovers for rich or interactive help.

## 5. Data Tables, Tabs & Empty/Loading States

- **Tables**: Always wrap `<table>` inside a horizontal scroll container (`overflow-x-auto`) so dense columns never break page layout on narrow viewports. Keep `<thead>` semantic (`<th>` with `text-left align-middle`), align selection checkboxes cleanly without row-click ambiguity, and separate row selection state (`data-[state=selected]`) from hover/focus states.
- **Tabs**: Support both horizontal and vertical orientations via semantic `data-orientation`, roving arrow-key navigation (via headless `Tabs`), and `TabPanel` focusability (`focus-visible:outline-2`).
- **Empty & loading states**:
  - Provide structured `Empty` / `EmptyState` compositions (`Header`/media icon, clear `Title`, concise `Description`, primary recovery action in `Footer`/`Content`) instead of blank screens.
  - During button/form async loading (`isLoading` / `data-loading`), preserve button width to prevent layout jump (hide label visually via `invisible` while centering the spinner, or keep label visible via `showTextWhileLoading`), disable re-submission, and expose loading status to assistive tech (`aria-busy` or descriptive `sr-only` text).
