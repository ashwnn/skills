# TypeScript Architecture & Code Review Checklist

Use this checklist when designing a new TypeScript package, auditing module boundaries, or reviewing a pull request.

## 1. Module Architecture & Public Surface
- [ ] **Framework-agnostic core**: Domain logic, state machines, and pure transformations live in framework-independent modules; framework packages (`react`, `vue`, `solid`, etc.) are thin lifecycle adapters.
- [ ] **Named exports**: Public modules use named exports (corpus ratio **59:1**; `0` defaults in `query-core` & `rxjs`) unless a framework convention or lazy-loaded module (`locales/*.ts`) requires `default`.
- [ ] **Type-only import hygiene**: Pure type imports/exports use `import type` / `export type` so bundlers erase them cleanly and circular runtime edges cannot form.
- [ ] **Tree-shaking & side effects**: Library modules avoid top-level mutation on import (`sideEffects: false`, lazy init or `/*@__NO_SIDE_EFFECTS__*/` where pure factories matter).
- [ ] **Encapsulation**: Runtime invariants use `#private` fields or unexported closures; internal-only exports carry `@internal` so declaration builds strip them.

## 2. Type Design & State Invariants
- [ ] **Strict compiler baseline**: `strict: true` is active, paired where feasible with `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `isolatedModules`, and `exactOptionalPropertyTypes`.
- [ ] **Discriminated unions over loose optionals**: Mutually exclusive states (`pending` | `error` | `success`, `Result` / `Notification` / AST nodes) use literal discriminant tags so checking the tag narrows payload and error fields automatically.
- [ ] **Invalid states unrepresentable**: Sentinel symbols/types (`skipToken`) or union variants replace paired `enabled` booleans + `!` non-null assertions.
- [ ] **Inference-first generics**: Callers omit explicit `<T>` arguments; parameters infer from schema/key/factory inputs (`DataTag`, `output<T>`) and utility helpers (`OmitKeyof`, `DistributiveOmit`) reject typoed keys.
- [ ] **Intentional `interface` vs `type` vs `enum`**: `interface` models extensible object contracts and declaration-merging hooks; `type` models unions, intersections, mapped/conditional types, and function signatures; literal unions or `as const` objects replace runtime `enum`s outside compact numeric bitfields.
- [ ] **Immutability by default**: Wire DTOs, errors, issues, and collection parameters (`ReadonlyArray<T>`, `readonly` fields) forbid accidental mutation; internal builder arrays clone defensively.

## 3. Boundaries, Escape Hatches & Async Lifecycle
- [ ] **Untrusted inputs enter as `unknown`**: JSON, DOM/storage, `catch (err)`, and IPC payloads are `unknown` until validated by a schema or type guard — never trusted via `as DomainType`.
- [ ] **Zero `@ts-ignore`**: Suppressions use self-verifying `@ts-expect-error` with a one-line explanation, and live primarily in negative type tests (`*.test-d.ts`), not production logic.
- [ ] **Isolated casts & assertions**: `as any`, `as unknown as`, and postfix `!` are absent from domain code or strictly confined next to explicit runtime invariant checks.
- [ ] **Deterministic cancellation & teardown**: Async/subscription flows accept `AbortSignal` or return an idempotent cleanup/unsubscribe callback, clean up in `try ... finally`, and attach `.catch(...)` to internally held promises to prevent unhandled rejections.

## 4. Functions, Errors & Verification
- [ ] **Cohesive function spans**: Functions/methods are focused (target median `<= 15` lines, p90 `<= 55` lines, `>= 75%` under 30 lines) with early returns keeping nesting shallow.
- [ ] **Typed errors & explicit catches**: Custom `Error` subclasses preserve stack/cause/structured metadata; `catch` blocks narrow `unknown` (`instanceof`, guards) and never silently swallow unexpected errors.
- [ ] **Runtime + type-level tests**: Complex generic APIs ship both runtime tests and `*.test-d.ts` assertions (testing positive inference and `@ts-expect-error` negative cases) with test SLOC `>= 0.80x` production SLOC.
- [ ] **Quantitative audit**: Run `bun <skill-dir>/scripts/audit-typescript.mjs <repo>` (or `node <skill-dir>/scripts/audit-typescript.mjs <repo>`) and resolve any `[WARN]` checks or hotspot files.

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
