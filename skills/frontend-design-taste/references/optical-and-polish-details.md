# Optical & Polish Details

Interfaces feel effortlessly crafted when dozens of microscopic optical, physical, and typographic adjustments agree. Individually each fix looks small; together they separate high-craft engineering from passable scaffolding.

## 1. Hairline Borders, Elevation & State Stability

### `box-shadow` Hairlines vs. CSS `border`
Prefer a zero-blur `1px` spread `box-shadow` over `border` for subtle card outlines, thumbnails, avatars, and surface dividers:

```css
.card {
  box-shadow:
    0 0 0 1px rgba(15, 23, 42, 0.08),
    0 4px 16px -4px rgba(15, 23, 42, 0.07);
}
```

Why this works better than a raw `1px solid` border:
- **Exact corner curvature:** `box-shadow` follows complex `border-radius` curves cleanly without subtle anti-aliasing seams around images or nested fills.
- **Zero layout nudge:** Switching from `0 0 0 1px rgba(..., 0.08)` to `0 0 0 1px rgba(..., 0.2)` on hover or focus never shifts sibling layout by 1–2px.
- **Composable elevation:** Ambient depth shadows, inset skeuomorphic edge highlights (`inset 0 1px 0 rgba(255, 255, 255, 0.1)`), and outer rings stack in one property.

*Note on animation performance:* Do not animate `box-shadow` on every frame during continuous interactions (which triggers paint). Toggle static shadow states on discrete transitions or composite `filter: drop-shadow(...)` / `opacity` pseudo-element layers when animating elevation smoothly.

### Preventing 1–2px State Jitter
When an element actually uses a CSS `border` (such as an input or active tab), keep a `border: 1px solid transparent` in its resting state and only swap `border-color` on hover/selection—never transition `border-width` from `0` to `1px`.

---

## 2. Concentric Border Radius Math

Nested rounded elements look pinched when inner and outer corners share the same `border-radius`. Maintain equal radial wall thickness around corners using:

```text
outerRadius = innerRadius + padding
innerRadius = max(0, outerRadius - padding)
```

In CSS:

```css
.panel {
  --panel-radius: 16px;
  --panel-pad: 6px;
  border-radius: var(--panel-radius);
  padding: var(--panel-pad);
}

.panel-inner {
  border-radius: max(0px, calc(var(--panel-radius) - var(--panel-pad))); /* 10px */
}
```

Use a disciplined radius scale (`0`, `2px`, `4px`, `6px`, `8px`, `12px`, `16px`, `24px`, `9999px`) so outer shells, cards, inputs, and inner badges stay mathematically proportional.

---

## 3. Optical Alignment vs. Mathematical Centering

Bounding boxes measure glyph or SVG geometry, not visual center of mass:

- **Asymmetric icons:** A triangular play icon inside a circular button looks pushed left when geometrically centered; nudge it `+1px` to `+2px` along the pointing axis (`translateX(1px)`). Apply the same check to warning triangles and directional arrows.
- **Menu & dropdown text alignment:** When a dropdown menu opens beneath a trigger button, visually align the menu item *text* with the trigger's *text* (or container edge) by offsetting negative horizontal margin equal to the menu item's inner horizontal padding (`margin-inline-start: calc(var(--item-pad-x) * -1)`).
- **Multi-line row alignment:** `align-items: center` centers an avatar or icon against a 1-line name, but leaves it floating awkwardly next to a wrapping 3-line title. Switch to `align-items: flex-start` with optical top padding (`padding-top: 2px`) whenever rows can wrap.
- **Stabilizing button & tab widths:**
  - When a button changes label (`Save` → `Saving…`, `Copy` → `Copied!`), stack all labels inside one `inline-grid` cell (`grid-area: 1 / 1`) with inactive labels marked `visibility: hidden`, or overlay a spinner atop `visibility: hidden` text so the button never jumps width.
  - When active tabs turn bold (`font-weight: 600`), reserve bold width via a `::after { content: attr(data-text); font-weight: 600; height: 0; overflow: hidden; visibility: hidden; }` pseudo-element.

---

## 4. Typographic Craft & Numeric Alignment

- **`tabular-nums` on dynamic and tabular numbers:**
  Apply `font-variant-numeric: tabular-nums` (Tailwind `tabular-nums`) to countdown timers, live metrics, progress indicators, prices, timestamps, and numeric `<td>` cells. Pair `table-layout: fixed` with explicit column widths so sorting or pagination never shifts columns. Reserve `min-width` in `ch` (or right-align) when digit counts cross orders of magnitude (`9` → `10`).
- **Line wrapping without orphans:**
  - Apply `text-wrap: balance` on headings and short callouts (`<= 4` lines) so line breaks distribute evenly.
  - Apply `text-wrap: pretty` on body paragraphs to prevent trailing single-word orphan lines.
- **True Unicode punctuation:**
  - Use a single ellipsis character `…` (`U+2026`), never three ASCII dots `...`, in loading copy (`"Saving…"`), truncated placeholders (`"Search issues…"`), and menus (`"More options…"`).
  - Use curly quotes (`“` `”` and `’`) in editorial/marketing UI prose and non-breaking spaces (`&nbsp;` / `\u00A0`) inside units (`10\u00A0MB`), brand names, and shortcut chords (`⌘\u00A0K`).
  - Use `text-underline-offset: 3px` with subtle link underline opacity so underlines clear descenders cleanly (`g`, `p`, `y`).

---

## 5. Hit-Target Expansion & Tactile Interaction

### Decoupling Visual Size from Hit Area
Never make a `16px` close icon a `16×16px` click box, and never bloat the visual button just to pass touch guidelines. Expand the interactive surface invisibly:

```css
.icon-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
}

.icon-button::before {
  content: "";
  position: absolute;
  inset: -8px; /* yields 44x44px hit target without affecting layout */
}
```

### Tactile Feedback & Motion Restraint
- **Press response:** Give buttons and interactive tiles immediate `:active` feedback (`transform: scale(0.97)`, `100–160ms var(--ease-out)`). Range: `0.95–0.98`.
- **Natural entrances:** Never animate from `scale(0)` (objects don't materialize from zero dimensions). Start from `scale(0.95)` (or `>= 0.9`) paired with `opacity: 0`.
- **Origin-aware surfaces:** Set `transform-origin: var(--transform-origin)` (or the trigger anchor) on popovers, dropdowns, and tooltips; keep viewport-centered modals at `transform-origin: center`.
- **Easing & timing discipline:**
  - Use strong custom curves for UI (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for enter/exit; `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` for on-screen movement). Never use `ease-in` on UI transitions—it makes the first frames feel frozen.
  - Keep standard UI transitions `< 300ms` (`125–200ms` tooltips/popovers, `150–250ms` dropdowns, `200–500ms` drawers/modals). Make exits slightly faster than entrances.
  - **Zero animation** on 100+/day keyboard shortcuts and command palettes (`⌘K`), and honor `@media (prefers-reduced-motion: reduce)` by swapping transforms for gentle opacity fades (`~200ms ease`).
- **Tooltip group continuity:** Delay the first tooltip open to avoid accidental flickers, then allow adjacent tooltips in the group to appear instantaneously (`0ms` transition) while one is already active.
- **Masking awkward swaps & banding:** When crossfading dissimilar states feels abrupt, bridge with subtle `filter: blur(2px)` (always `< 20px` for performance). For gradient scrims/fades, add intermediate eased opacity stops rather than a harsh 2-stop linear gradient so edges dissolve smoothly.

---

## 6. Dark Mode Calibration & Icon Weight

- **Platform integration:** Set `color-scheme: light dark` on `<html>`, match `<meta name="theme-color" media="(prefers-color-scheme: ...)">` to the top header surface, and apply explicit `background-color` and `color` on native `<select>` elements (preventing unreadable white-on-white option popups on Windows dark mode).
- **Depth without black-on-black shadows:** On dark surfaces, drop shadows carry less visual contrast. Separate elevated dark cards and popovers using subtle lightness steps (`+4%` to `+8%` surface lift) combined with a translucent top highlight (`inset 0 1px 0 rgba(255, 255, 255, 0.08)`) and crisp low-opacity white border ring (`0 0 0 1px rgba(255, 255, 255, 0.09)`).
- **Iconography discipline:** Standardize stroke weight (`1.5px` or `2px`) and corner caps across every icon in a view, size icons to integer pixel grids (`16px`, `20px`, `24px`) with `flex-shrink: 0`, and match icon stroke density to adjacent text weight so icons never overpower labels.
