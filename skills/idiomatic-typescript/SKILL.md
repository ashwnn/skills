---
name: idiomatic-typescript
description: "Design, implement, refactor, review, and audit TypeScript libraries and applications using timeless, version-agnostic type-system, boundary-validation, lifecycle, and module-hygiene principles empirically distilled from Zod, TanStack Query, Vue Core, and RxJS. Use when designing a TypeScript library or app module, reviewing a TypeScript PR, removing `any`/unsafe casts, or auditing a TypeScript repository."
metadata:
  version: "1.0.0"
  tags: "typescript, architecture, type-safety, code-review"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Idiomatic TypeScript

Apply enduring, version-agnostic engineering principles calibrated against four foundational, pre-AI TypeScript repositories (**782 production `.ts`/`.tsx` files, 120,147 production SLOC, 368,781 runtime + type-test SLOC** across `zod`, `TanStack/query`, `vuejs/core`, and `RxJS`).

## When to use

- Designing new TypeScript libraries, domain cores, framework adapters, or public API surfaces.
- Modeling state machines, discriminated unions, or inference-first generic signatures.
- Auditing runtime/type boundaries, async cancellation/teardown, error handling, or escape hatches.
- Quantitatively auditing an existing TypeScript repository against empirical OSS benchmarks.

## Core Decision Rules

1. **Separate a framework-agnostic core from thin adapters.** Put state machines, caches, reactivity, and validation rules in pure TypeScript modules (`query-core`, `@vue/reactivity`, `zod/core`); keep React/Vue/DOM layers as thin lifecycle bindings.
2. **Make invalid states unrepresentable with discriminated unions.** Model mutually exclusive states (`pending | error | success`, issues, notifications, AST nodes) with literal discriminant fields so checking the tag narrows payloads and errors automatically. Replace paired boolean flags and `!` assertions with typed sentinels (such as `skipToken`).
3. **Design inference-first generics.** Derive outputs from schema/key/factory arguments (`output<T>`, branded unique symbols, overload narrowing) so callers rarely pass explicit `<...>` type arguments. Constrain utility types (`K extends keyof T`) so misspelled keys fail compilation.
4. **Accept `unknown` at untrusted boundaries; never trust casts.** All parsed JSON, network responses, DOM/storage inputs, and `catch` values enter as `unknown` and narrow through schemas or type predicates before entering domain logic (`query-core` uses `unknown` at **43.5/KLOC**, outnumbering `as any` by **21.5:1**).
5. **Distinguish variance wildcards from unsafe escape hatches.** Ban `@ts-ignore` (`0` across Query, Core, RxJS). Reserve `@ts-expect-error` for self-verifying negative type tests (`2.72/KLOC` in corpus tests) or rare documented edge cases. Keep `as any` (`<= 4.0/KLOC`), `as unknown as` (`<= 1.5/KLOC`), and postfix `!` (`<= 6.0/KLOC`) out of domain code or strictly behind proven runtime invariants.
6. **Choose `interface`, `type`, and `enum` deliberately.** Use `interface` for extensible object contracts and declaration-merging hooks; use `type` for unions, intersections, mapped/conditional types, and signatures; use literal unions or `as const` objects instead of `enum` outside compact numeric bitfields (`1` enum each in Query and RxJS vs `250` union aliases across the corpus).
7. **Keep modules tree-shakeable, named, and immutable.** Prefer named exports (corpus **59.1:1**, `0` default exports in `query-core` & `rxjs`), mark pure type edges with `import type` / `export type` (**32.2%** of corpus imports), mark DTO/protocol fields `readonly`, enforce runtime privacy with `#private` or `@internal`, and avoid module-top-level side effects.
8. **Design deterministic cancellation, teardown, and error contracts.** Propagate `AbortSignal`, return explicit cleanup/unsubscribe closures, restore shared state in `try ... finally`, attach `.catch(...)` to internally held promises, throw structured `Error` subclasses (or return discriminated results for expected validation failures), and never swallow `catch` blocks silently.
9. **Verify both runtime behavior and type contracts.** Keep named functions cohesive (median **11L**, p90 **55L**, **81.1% <= 30L**), test to high parity (**3.07x** combined test-to-prod SLOC), and include dedicated type-level tests (`*.test-d.ts`) proving positive inference, modifier preservation, and negative `@ts-expect-error` rejections.

## Workflow

1. **Baseline audit** (for existing repositories):
   ```sh
   bun <skill-dir>/scripts/audit-typescript.mjs /path/to/ts-repo
   ```
   Also works with `node <skill-dir>/scripts/audit-typescript.mjs`. Pass `--json` for structured metrics, `--strict` to exit non-zero on `[WARN]` checks, or `--exclude dir1,dir2` to ignore generated/fixture paths.
2. **Verify compiler & boundary posture**: Confirm `strict: true` (plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `isolatedModules` where applicable), inspect any `[WARN]` escape-hatch densities, and trace every `unknown` boundary.
3. **Review or refactor against the checklist**: Walk through [`templates/design-review-checklist.md`](templates/design-review-checklist.md) and apply the focused reference guides below.

## Quick Empirical Targets

| Signal | 4-Repo Combined | Core Libraries (`zod`*, `query-core`, `rxjs`) | Target Threshold |
| --- | ---: | ---: | --- |
| Test-to-production SLOC ratio | `3.07x` | `1.85x – 13.09x` | `>= 0.80x` |
| Function span (median / p90) | `11L / 55L` | `6L–9L / 23L–41L` | `<= 15L / <= 55L` |
| Functions `<= 30` lines | `81.1%` | `82.9% – 93.0%` | `>= 75%` |
| `@ts-ignore` density | `0.13 / KLOC` (`0` in 3 repos) | `0.00 – 0.70 / KLOC` | `<= 0.25 / KLOC` (`0` new) |
| `as any` / `as unknown as` | `5.34 / 0.67 / KLOC` | `0.71–2.02` `as any` (Query/RxJS) | `<= 4.0 / <= 1.5 / KLOC` |
| Postfix `!` density | `6.89 / KLOC` | `1.52 – 4.39 / KLOC` | `<= 6.0 / KLOC` |
| Named export share | `98.3%` (`59.1:1`) | `99.9% – 100%` | `>= 95%` |
| `import type` share | `32.2%` | `31.6% – 51.8%` (`zod`, `query-core`) | `>= 20%` (advisory) |
| Export JSDoc coverage | `24.6%` (`89.2%` Query) | `97.4%` (`query-core`) | `>= 75%` (public SDKs) |

\* *`zod` core/classic figures exclude the 64 localization files under `v4/locales/`.*

## Supporting Material

- [`references/architecture-and-type-design.md`](references/architecture-and-type-design.md) — framework-agnostic cores, discriminated unions, inference-first generics, `interface` vs `type` vs `enum`, `readonly`, `#private`, and tree-shaking.
- [`references/runtime-async-and-boundaries.md`](references/runtime-async-and-boundaries.md) — `unknown` boundary validation, escape-hatch triage, `AbortSignal`/teardown lifecycles, and zero-cost runtime optimization.
- [`references/errors-apis-and-testing.md`](references/errors-apis-and-testing.md) — structured errors, SemVer-safe exports & JSDoc, strict `tsconfig` baselines, `*.test-d.ts` verification, and anti-patterns.
- [`references/corpus-metrics.md`](references/corpus-metrics.md) and [`references/metrics.json`](references/metrics.json) — complete empirical benchmark breakdown across `zod`, `TanStack/query`, `vuejs/core`, and `RxJS`.
- [`templates/design-review-checklist.md`](templates/design-review-checklist.md) — actionable PR and architecture review checklist.
- [`scripts/audit-typescript.mjs`](scripts/audit-typescript.mjs) — zero-dependency Node/Bun repository auditor.
