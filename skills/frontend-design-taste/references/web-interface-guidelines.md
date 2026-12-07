# Web Interface Guidelines & Ergonomics

High visual taste fails immediately if keyboard users lose focus, forms block paste, images jump on load, or mobile taps feel laggy. These rules translate Web Interface Guidelines (`vercel-labs/agent-skills`) and runtime stability engineering (`fix-layout-shift`, `break-ui`, `mobile-native`) into concrete defaults.

## 1. Accessibility, Semantics & Focus Discipline

- **Native interactive elements first:**
  - Use `<button type="button">` (or `type="submit"`) for in-page actions.
  - Use `<a href>` / framework `<Link>` for navigation so `Cmd/Ctrl+click`, middle-click, drag-to-tab, and URL preview work natively.
  - Never put click handlers on `<div>` or `<span>` as shortcuts for buttons or links.
- **Accessible names & media alternatives:**
  - Icon-only buttons require `aria-label` (or `aria-labelledby`), while decorative icons inside buttons/labels require `aria-hidden="true"`.
  - Every `<img>` requires `alt` (descriptive text for informative media; explicit `alt=""` for purely decorative visuals).
  - Media with audio/video needs captions or transcripts; controls require keyboard reachability.
- **Document structure & live updates:**
  - Use sequential headings (`<h1>`–`<h6>`), provide a skip-to-main-content link, and set `scroll-margin-top` on anchor-linked headings so sticky headers never cover jumped sections.
  - Announce async status changes, validation summaries, and toasts via `aria-live="polite"`.
- **Visible focus rings:**
  - Never strip `outline-none` / `outline: none` without providing an immediate `:focus-visible` replacement (`focus-visible:ring-2` or `outline: 2px solid var(--focus-ring); outline-offset: 2px`).
  - Prefer `:focus-visible` over `:focus` so mouse/tap users don't get persistent rings while keyboard navigation remains unmistakable.
  - Use `:focus-within` on compound controls (search bars with inline buttons, segmented inputs), and verify sticky headers/footers do not obscure the focused element.
- **Contrast (WCAG 2.1 AA minimum):**
  - Body text: `>= 4.5:1`; large text (`>= 18pt` / `24px` or `>= 14pt` / `18.66px` bold): `>= 3.0:1`; UI controls, borders of inputs, icons, and focus indicators: `>= 3.0:1`.

---

## 2. Forms & Input Ergonomics

- **Semantics & mobile keyboards:**
  - Pair every input with a clickable `<label htmlFor="...">` or wrapping `<label>`. Checkbox/radio labels and controls must share one continuous hit area (no dead unclickable gap).
  - Set appropriate `type` (`email`, `tel`, `url`, `number`, `search`), `inputmode` (`numeric`, `decimal`), `enterkeyhint` (`search`, `send`, `done`), meaningful `name`, and `autocomplete` (use `autocomplete="off"` on non-auth inputs like API keys or search filters where password managers shouldn't intrude).
  - Disable spellcheck and auto-capitalization on identifiers (`spellCheck={false}`, `autocorrect="off"`, `autocapitalize="none"`).
- **Never block paste:** Never call `e.preventDefault()` inside `onPaste`—users paste passwords, 2FA codes, emails, and IBANs.
- **Prevent iOS input zoom without breaking accessibility:**
  - Never add `user-scalable=no` or `maximum-scale=1` to `<meta name="viewport">`.
  - Keep `input`, `textarea`, and `select` at `font-size >= 16px` on coarse-pointer/mobile viewports so Safari does not auto-zoom on focus.
- **Resilient submission & validation:**
  - Keep the submit button enabled until submission begins (so clicking reveals field validation rather than silently dead-ending); guard against double-submit and display pending feedback while preserving all entered values.
  - Place validation errors inline next to the offending field and focus the first invalid control on failed submit. Reserve one error line or place summary feedback where it won't bounce the submit button under the user's cursor.
  - End placeholder examples with `…` (e.g., `"Search deployments…"`). Warn before navigating away from dirty forms.

---

## 3. Layout Stability (CLS), Hydration & Extreme Data

Every fix for layout shift follows one rule: **make final geometry known before content arrives.**

- **Media & embeds:**
  - Set explicit `width` and `height` attributes on every `<img>` and inline `<svg>` (`height: auto; max-width: 100%` in CSS so aspect ratio locks immediately).
  - Reserve `aspect-ratio` on videos, `<picture>`, `<iframe>` embeds, and carousels; size avatar wrappers explicitly (`flex-shrink: 0`) with an `onError` initials fallback.
  - Lazy-load below-the-fold images (`loading="lazy"`); prioritize hero/LCP assets (`fetchpriority="high"`).
- **Fonts & skeletons:**
  - Use `next/font` or metric-matched `@font-face` fallbacks (`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`) + `<link rel="preload" as="font" crossorigin>` for above-the-fold weights.
  - Size skeleton bars inside boxes matching actual `line-height` (never `font-size` alone), match item counts/padding to the real component (`<Row loading />`), and keep stale data visible (`keepPreviousData`) while filtering or sorting rather than collapsing to a spinner.
- **Scrollbars, hydration & state transitions:**
  - Set `scrollbar-gutter: stable` on `html` so modals, scroll locks, and dynamically lengthening lists never shift page layout horizontally by ~15px.
  - Never render layout-altering banners or toasts in document flow after load; render overlays fixed or reserve space server-side.
  - Guard against SSR/client hydration mismatches: never return `null` on `!mounted` for visible blocks (render matched-size placeholders), resolve initial theme via a blocking `<head>` script before paint, and match locale/timezone formatting across server and client.
  - Controlled inputs with `value` must have `onChange`; use `defaultValue` for uncontrolled inputs.
- **Worst-case data resilience:**
  - Put `min-w-0` (`minmax(0, 1fr)` in CSS Grid) on flexible text columns and `overflow-wrap: anywhere` on unbreakable strings (long emails, URLs, UUIDs, German compound words).
  - Put `flex-shrink: 0` on avatars, icons, badges, and trailing `•••` action buttons so long labels never squish them into ovals or clip actions off-screen.
  - Choose truncation intentionally per field: **wrap** people's names; **end-truncate** secondary descriptions (with tooltip/detail access); **middle-truncate** filenames, hashes, and paths that differ at the end; **line-clamp** multi-line card excerpts; **never truncate** prices, dates, or counts.

---

## 4. Navigation, URL State & Destructive Actions

- **Deep-link stateful UI:** Mirror active filters, tabs, sort order, pagination, and open drawers/modals in URL search params so links are shareable and Back/Reload behave predictably.
- **Safe external links:** Pair every `target="_blank"` with `rel="noopener noreferrer"`.
- **Reversibility & destructive friction:** Destructive actions (delete workspace, revoke key, overwrite data) require either a brief undo toast window or an explicit confirmation dialog naming the target—never immediate silent deletion.

---

## 5. Touch, Pointer, Viewport & Performance

- **Generous hit areas:** Ensure interactive targets are `>= 44×44px` on touch devices and `>= 24×24px` on pointer devices (expanding small visual icons via pseudo-elements without altering layout flow).
- **Eliminate sticky mobile hover:** Wrap hover-only styles inside `@media (hover: hover) and (pointer: fine)` and always provide `:active` press feedback.
- **Fast tap & clean overscroll:**
  - Apply `touch-action: manipulation` on buttons/links and `-webkit-tap-highlight-color: transparent` on `html` (paired with explicit `:active` feedback).
  - Set `user-select: none` on buttons, tabs, and drag handles only—never on `body` or error messages users may copy.
  - Set `overscroll-behavior: contain` on scrollable modals, drawers, and sheets; set `overscroll-behavior: none` on `html` under `@media (pointer: fine)` (or app shells where pull-to-refresh interferes, keeping coarse-pointer document defaults intact where pull-to-refresh is expected).
  - Use `touch-action: pan-y` on horizontal gesture tracks (or native `scroll-snap-type: x mandatory`).
- **Viewport & safe areas:**
  - Use `min-height: 100svh` for hero sections (immune to mobile URL-bar collapse jump) and `height: 100dvh` for full-screen app shells—avoid bare `100vh` on bottom-pinned UI and `100vw` (which includes scrollbar width).
  - Add `viewport-fit=cover` in `<meta name="viewport">` and pad fixed bars/sheets with `env(safe-area-inset-*)`.
- **Rendering & list performance:**
  - Virtualize lists/tables exceeding `~50` rows (`Virtuoso`, `content-visibility: auto`).
  - Avoid DOM layout reads inside render/loops (`getBoundingClientRect`, `offsetWidth`, `scrollTop`); batch DOM reads before writes.
  - Prefer `<video autoplay muted loop playsinline>` (with reduced-motion still fallback) over heavy animated GIFs.

---

## 6. Copy, Locale & Empty States

- **Active, specific microcopy:** Prefer `"Save API Key"` over `"Continue"`, Title Case on buttons/headings, numerals for counts (`"8 deployments"`), and actionable error messages stating both what failed and how to recover.
- **Localization hygiene:** Format dates, relative times (switch to absolute dates after `7` days), numbers, currencies, and plurals with `Intl.DateTimeFormat`, `Intl.RelativeTimeFormat`, `Intl.NumberFormat`, and `Intl.PluralRules`. Mark brand names, CLI commands, and identifiers with `translate="no"`.
- **Honest empty & zero states:** Differentiate "nothing created yet" (explain purpose + primary CTA) from "no search/filter matches" (show active filter + reset action) and handle `null`/`undefined`/single-item (`1 member`) cases cleanly.
