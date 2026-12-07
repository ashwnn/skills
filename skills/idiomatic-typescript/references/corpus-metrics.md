# Empirical Corpus Metrics (Pre-AI Exemplary TypeScript Repositories)

Quantitative measurements across non-generated `.ts` and `.tsx` source files in four long-lived, pre-AI TypeScript repositories. Every number is computed directly by static token/block analysis and stored in [`metrics.json`](./metrics.json).

## Corpus Scope & Methodology

| Repository | Founded | Archetype | Prod Files | Prod SLOC | Runtime Test SLOC | Type-Test SLOC | Test:Prod SLOC |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| `zod` | 2020 | Runtime validation & static type inference | 129 | 30,818 | 42,578 | — | **1.38x** (`1.85x` excl. locales) |
| `query` | 2019 | Framework-agnostic async state + adapters | 278 | 31,091 | 101,116 | 27,042 | **4.12x** |
| `core` | 2018 | Reactivity, virtual DOM runtime & compiler | 233 | 46,733 | 92,612 | 4,468 | **2.08x** |
| `rxjs` | 2015 | Composable reactive streams & cancellation | 142 | 11,505 | 100,965 | — | **8.78x** |
| **4-Repo Aggregate** | — | — | **782** | **120,147** | **337,271** | **31,510** | **3.07x** |

- **Exclusions**: `node_modules/`, `dist/`, `build/`, `out/`, `coverage/`, `.d.ts`/`.d.mts`/`.d.cts` declarations, generated files (`*.gen.ts`, `*.generated.ts`), documentation/website apps (`docs/`, `apps/rxjs.dev/`), example & integration apps (`examples/`, `integrations/`, `packages-private/sfc-playground`, `template-explorer`), benchmarks (`bench/`, `__benchmarks__/`, `packages/bench`, `packages/treeshake`), codemod fixtures (`__testfixtures__/`), and tooling scripts/configs (`scripts/`, `*.config.*`).
- **Compiler baseline**: All four repositories enable `"strict": true` (`noImplicitAny`, `strictNullChecks`, `strictFunctionTypes`, `useUnknownInCatchVariables`), plus extra strictness flags: `noUncheckedIndexedAccess: true` in `query` and `rxjs`, `noImplicitOverride: true` and `noImplicitReturns: true` in `query` and `zod`, `exactOptionalPropertyTypes: true` in `zod`, and `isolatedModules: true` in `zod`, `query`, and `core`.

## Function & Method Size Distribution (4,202 Named/Method Production Functions)

| Metric | `zod` (excl. locales) | `query` (`query-core`) | `core` | `rxjs` (`packages/rxjs`) | 4-Repo Combined |
| --- | ---: | ---: | ---: | ---: | ---: |
| Functions / methods | 1,355 (1,221) | 900 (233) | 1,507 | 440 (246) | **4,202** |
| Span lines (median / p75) | 6 / 13 (6 / 12) | 13 / 27 (9 / 18) | 13 / 31 | 10 / 22 (8 / 19) | **11 / 23** |
| Span lines (p90 / p95) | 36 / 110 (23 / 43) | 65 / 115 (35 / 71) | 62 / 107 | 40 / 55 (41 / 55) | **55 / 106** |
| Body SLOC (median / p90) | 4 / 27 (4 / 18) | 7 / 38 (5 / 23) | 10 / 46 | 7 / 33 (6 / 34) | **7 / 40** |
| Functions `<= 30` lines | 89.2% (**93.0%**) | 78.4% (**87.1%**) | 74.9% | 83.2% (**82.9%**) | **81.1%** |

**Key insight**: Pure domain cores converge on tight, single-responsibility functions: **median 6–10 lines**, **p90 23–41 lines**, and **83–93% under 30 lines**. Longer outliers sit almost exclusively in template/compiler pipelines (`baseCreateRenderer` in Vue Core), SVG devtools icons (`TanstackLogo`), or 64 localization message maps (`zod/v4/locales/*.ts`).

## Type-Safety & Escape-Hatch Discipline (Production vs. Tests)

Raw `any` counts alone mislead without separating **type-erasing value casts** (`as any`, `: any`) from **type-level variance/conditional wildcards** (`T extends Mutation<any, any, any, any>`, `(...args: any[]) => unknown`, `ObservableValue<any>`):

| Signal (per 1k prod SLOC) | `zod` | `query` (`query-core`) | `core` | `rxjs` | 4-Repo Combined |
| --- | ---: | ---: | ---: | ---: | ---: |
| `@ts-ignore` | 0.52 (`16`) | **0.00** (`0`) | **0.00** (`0`) | **0.00** (`0`) | **0.13** (`16`) |
| `@ts-expect-error` (prod) | 0.00 (`0`) | 0.48 (`15`) | 0.58 (`27`) | 0.26 (`3`) | **0.37** (`45`) |
| `@ts-expect-error` (tests) | 3.43 (`146`) | 3.47 (`445`) | 3.74 (`363`) | 0.49 (`49`) | **2.72** (`1,003`) |
| `as unknown as` double-casts | 1.36 (`42`) | 0.68 (`21`) | **0.32** (`15`) | **0.17** (`2`) | **0.67** (`80`) |
| `as any` casts (`castAny`) | 14.44 (`445`) | **0.71** (`22`) | 3.49 (`163`) | **0.96** (`11`) | **5.34** (`641`) |
| Value `: any` (`valueAny`) | 6.78 (`209`) | **2.09** (`65`) | 6.23 (`291`) | 6.08 (`70`) | **5.29** (`635`) |
| Generic/variance `any` | 7.43 (`229`) | 20.13 (`626`) | 7.85 (`367`) | 13.04 (`150`) | **11.42** (`1,372`) |
| `unknown` usage | 14.18 (`437`) | **27.82** (`43.47` core) | 6.14 (`287`) | 10.95 (`126`) | **14.27** (`1,715`) |
| `unknown` : `as any` ratio | 0.98x | **39.32x** | 1.76x | **11.45x** | **2.68x** |
| Postfix non-null `!` | 3.28 (`101`) | **1.96** (`1.52` core) | 13.37 (`625`) | 3.56 (`41`) | **6.89** (`828`) |

**Key insights**:
- **`@ts-ignore` is virtually zero**: Three of four codebases have **zero** `@ts-ignore` directives in production (`query`, `core`, `rxjs`). Self-verifying `@ts-expect-error` appears rarely in production (`0.37/KLOC`) and heavily in **tests** (`1,003` negative type assertions proving invalid calls fail compilation).
- **Generic variance vs. unsafe casts**: In `query`, **88% of `any` tokens** (`20.13` of `22.93/KLOC`) are generic constraints/wildcards, while `as any` is **0.71/KLOC** and `unknown` beats `as any` by **39.3:1**. Zod concentrates `as any` inside internal schema compiler/builder factories (`v4/core/schemas.ts`, `v4/core/parse.ts`) while keeping external inputs typed as `unknown`.

## Type Modeling, Module Hygiene, & Lifecycle Patterns

| Signal | `zod` | `query` (`query-core`) | `core` | `rxjs` (`packages/rxjs`) | 4-Repo Combined |
| --- | ---: | ---: | ---: | ---: | ---: |
| `interface` / `type` decls (ratio) | 626 / 466 (`1.34`) | 185 / 449 (`0.41`) | 251 / 325 (`0.77`) | 88 / 68 (`1.29`) | **1,150 / 1,308 (`0.88`)** |
| `enum` decls (`const enum`) | 2 (`0`) | 1 (`0`) | 42 (`0`) | 1 (`0`) | **46 (`0`)** |
| Union / discriminated union aliases | 66 / 13 | 65 / 10 | 102 / 8 | 17 / 2 | **250 / 33** |
| `readonly` density / member share | 8.21/KLOC / 9.9% | 4.89/KLOC / 2.6% | 2.12/KLOC / 0.4% | **37.38/KLOC / 76.2%** | **7.77/KLOC / 9.4%** |
| Named / default exports (ratio) | 2,006 / 65 (`30.9:1`*) | 944 / 6 (**157.3:1**) | 1,358 / 7 (**194:1**) | 301 / 0 (**301:0**) | **4,609 / 78 (`59.1:1`)** |
| `import type` share of imports | **48.9%** | **45.1%** (`51.8%` core) | 20.8% | 9.8% | **32.2%** |
| Export JSDoc coverage | 5.7% | **89.2%** (**97.4%** core) | 14.2% | 9.4% | **24.6%** |
| `AbortSignal` / teardown refs | 0 / 0 | 11 / 86 | 0 / 10 | **94 / 55** (`17.9/KLOC` core) | **105 / 151** |
| Empty `catch` blocks (of total) | 7 / 37 | 2 / 74 | 6 / 47 | 3 / 113 | **18 / 271 (6.6%)** |

\* *64 of Zod's 65 default exports are lazy-loaded locale bundles (`v4/locales/*.ts`); excluding locales, Zod is `2,006:1` named-to-default.*

## Target Thresholds (`audit-typescript.mjs`)

| Dimension | Healthy Target | Review / Warning Trigger |
| --- | --- | --- |
| Test-to-prod SLOC ratio | `>= 0.80x` (ideal `>= 1.0x`) | `< 0.80x` |
| Function span (median / p90 / `<=30L`) | `<= 15L` / `<= 55L` / `>= 75%` | Median `> 15L`, p90 `> 55L`, or `< 75% <= 30L` |
| `@ts-ignore` density | `0` (`<= 0.25/KLOC`) | Any unannotated `@ts-ignore` (`> 0.25/KLOC`) |
| `as any` / `as unknown as` density | `<= 4.0/KLOC` / `<= 1.5/KLOC` | `> 4.0/KLOC` `as any` or `> 1.5/KLOC` double-cast |
| Value `: any` annotations | `<= 7.0/KLOC` | `> 7.0/KLOC` (separate from generic constraints) |
| `unknown` : `as any` ratio | `>= 1.0x` | `< 1.0x` when parsing untrusted boundaries |
| Postfix `!` non-null assertions | `<= 6.0/KLOC` | `> 6.0/KLOC` without adjacent invariant checks |
| Named export share | `>= 95%` | `> 5%` default exports outside framework routes/locales |
| `import type` share | `>= 20%` | `< 20%` in multi-module type-heavy codebases |
| Exported JSDoc coverage | `>= 75%` (public SDKs/libs) | `< 75%` on public packages lacking external docs |
