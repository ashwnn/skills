# Error Modeling, Public API Stability & Verification

Patterns for structured errors, SemVer-safe public exports, documentation hygiene, and combined runtime + type-level verification observed across `zod`, `TanStack Query`, `vuejs/core`, and `RxJS`.

## 1. Error Modeling & `catch` Boundaries

- **Throw real `Error` subclasses with structured metadata**:
  - `query-core/src/retryer.ts` defines `CancelledError extends Error` carrying `revert?: boolean` and `silent?: boolean` so retry/cache logic can inspect cancellation semantics via `instanceof CancelledError` rather than brittle string matching on `.message`.
  - `zod` defines `$ZodError` carrying immutable `issues: readonly $ZodIssue[]`; `rxjs` defines typed error classes (`EmptyError`, `NotFoundError`, `SequenceError`, `TimeoutError`, `ArgumentOutOfRangeError`) for distinct stream contract violations.
- **Prefer discriminated error results for expected validation failures**:
  - When failure is a normal caller branch (user form input, schema parsing, configuration loading), return a discriminated union (`safeParse` -> `{ success: true; data } | { success: false; error }`) so callers handle errors via explicit branching without hidden control-flow jumps.
- **Treat caught values as `unknown`**:
  - Under `strict: true` (`useUnknownInCatchVariables`), `catch (err)` types `err` as `unknown`. Narrow with `err instanceof Error` (or domain guards) before reading `.message` or `.stack`.
  - **Isolate user callbacks cleanly**: `core/runtime-core/src/errorHandling.ts` wraps synchronous user hooks (`callWithErrorHandling`) and attaches `.catch(...)` to returned promises (`callWithAsyncErrorHandling`) so async hook failures route to the same error boundary instead of escaping silently.
  - **No silent `catch {}` blocks**: Only **18 of 271 `catch` blocks (6.6%)** across the entire 120K-SLOC corpus are empty, and legitimate best-effort catches (e.g., optional environment cleanup) should document *why* ignoring the error is safe.

## 2. Public API Surface, SemVer Hygiene & Documentation

1. **Curate explicit package entry points (`index.ts`)**:
   - Export deliberate public symbols and `type` aliases from package roots (`rxjs/src/index.ts`, `query-core/src/index.ts`), avoiding `export *` re-exports of deep internal folders that accidentally leak private helpers into SemVer guarantees.
   - Maintain **>= 95% named exports** (corpus **59.1:1** named-to-default; `0` default exports in `query-core` and `rxjs`).
2. **Use `import type` and `export type` consistently**:
   - Marking type-only imports/exports (`48.9%` in `zod`, `51.8%` in `query-core`) ensures bundlers strip them reliably and prevents `isolatedModules` build errors or cyclic runtime evaluation.
3. **Separate internal helpers from public contracts**:
   - Mark cross-module internal fields/methods with `/** @internal */` (when using declaration stripping, as in `vue/core` and `query-core`) and deprecate older APIs with clear migration instructions (`/** @deprecated Use instanceof CancelledError instead. */`).
4. **Document public contracts clearly**:
   - `query-core` achieves **97.4% JSDoc coverage** (`89.2%` across all TanStack Query packages) with concise summaries, `@param`/`@returns` descriptions, `@see` cross-links, and runnable `@example` blocks explaining *edge semantics* (e.g., what happens if `select` throws or when `skipToken` interacts with `refetch`).
   - Where a repository maintains external documentation sites (`zod`, `core`, `rxjs`), still document non-obvious **invariants and "why" rationales** inline (`// Fast path: LIFO case...`, `// Always both keys so the read site sees one shape...`).
5. **Enforce strict compiler baselines**:
   - Every exemplary repo runs `"strict": true`. Strong public libraries also add `noUncheckedIndexedAccess` (`query`, `rxjs`) so array/record indexing forces explicit `undefined` handling, `noImplicitOverride` (`query`, `zod`), `noImplicitReturns` (`query`, `zod`), `isolatedModules` (`zod`, `query`, `core`), and `exactOptionalPropertyTypes` (`zod`).

## 3. Layered Verification: Runtime + Type-Level Tests

Exemplary TypeScript projects verify **both runtime behavior and compile-time type contracts**, averaging **3.07x test-to-production SLOC** across the corpus (`1.38x` in `zod`, `2.08x` in `core`, `4.12x` in `query`, `8.78x` in `rxjs`):

- **Dedicated type-level test suites (`*.test-d.ts` / `dts-test/`)**:
  - `query` ships **97 type-test files (27,042 SLOC)** right next to unit tests (`queryObserver.test-d.tsx`, `OmitKeyof.test-d.ts`); `core` ships **21 type-test files (4,468 SLOC)** under `packages-private/dts-test/`; `zod` tests `expectTypeOf` inline inside runtime Vitest specs (`discriminated-unions.test.ts`).
  - Test **four dimensions** in every generic/utility API:
    1. **Inference accuracy**: Callers get expected narrowed types without manual type arguments.
    2. **Modifier preservation**: `readonly` and optional `?` modifiers survive mapped/utility transformations.
    3. **Union behavior**: Conditional/mapped helpers distribute or collapse intentionally (`DistributiveOmit` vs `OmitKeyof`), and `any` inputs do not collapse wrappers (`expectType<IsAny<typeof a>>(false)`).
    4. **Negative compilation proofs (`@ts-expect-error`)**: Prove invalid keys, mismatched discriminator tags, or missing required fields *fail* to type-check (`1,003` `@ts-expect-error` assertions across corpus tests!).

## 4. Common Anti-Patterns & Concrete Fixes

| Anti-Pattern | Failure Mode | Idiomatic Fix |
| --- | --- | --- |
| `const x = JSON.parse(s) as User` | Type erasure lies at runtime; silent `undefined` crashes downstream | Accept `unknown`, validate via schema/type guard at boundary |
| Bag of optionals `{ loading, error?, data? }` | Impossible states compile; forces `data!` everywhere | Discriminated union on literal `status` or `kind` |
| `enabled: id != null` + `() => fetch(id!)` | Type checker cannot verify correlation; `!` hides refactor bugs | Sentinel union (`skipToken` or `id != null ? () => fetch(id) : skipToken`) |
| `// @ts-ignore` in production | Silently hides future real errors after refactors | Fix types or use `// @ts-expect-error <why>` so stale suppressions fail |
| `export default` + barrel `export *` | Weak tree-shaking, inconsistent import names, leaked internals | Named exports (`export { A, type B } from './mod.js'`) |
| String `enum Role { Admin = 'ADMIN' }` | Emits runtime IIFE/object, nominal mismatch with `'ADMIN'` literals | Literal union `type Role = 'ADMIN' \| 'USER'` or `as const` object |
| Unbounded `Omit<T, 'typo'>` | Typo silently becomes a no-op | Constrain keys with `K extends keyof T` (`OmitKeyof`) |
| Forgotten timer/listener teardown | Memory leaks, stale callbacks updating unmounted components | Return cleanup fn, wire `AbortSignal`, clean up in `try ... finally` |
| Swallowed `catch (e) {}` | Silent data loss and masked invariants | Narrow `unknown`, log/rethrow/return typed failure, or document intentional ignore |
