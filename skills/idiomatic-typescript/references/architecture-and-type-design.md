# Architecture & Type-System Design

Enduring, version-agnostic principles for organizing TypeScript codebases and modeling invariants at compile time, distilled from `zod`, `TanStack Query`, `vuejs/core`, and `RxJS`.

## 1. Framework-Agnostic Core + Thin Adapters

Separate domain state machines, scheduling, caching, validation, and protocol logic into pure TypeScript modules with zero UI-framework imports. Keep framework packages as thin lifecycle adapters:

- **TanStack Query**: `packages/query-core` (**5,935 SLOC** across 23 files) owns `QueryClient`, `QueryObserver`, `Retryer`, and `Subscribable`. Framework adapters (`react-query`, `vue-query`, `solid-query`, `angular-query`, `svelte-query`, `preact-query`, `lit-query`) stay slim by delegating subscriptions and state transitions to `QueryObserver` (for example, `useQuery` delegates in a single line to `useBaseQuery(options, QueryObserver, queryClient)`).
- **Vue Core**: `@vue/reactivity` and `@vue/compiler-core` contain zero DOM assumptions; `@vue/runtime-dom` and `@vue/compiler-dom` inject host/platform operations cleanly at the outer edge.
- **Zod**: `v4/core` decouples schema definitions, issue formatting, and JSON Schema emission from surface APIs (`classic` chaining methods vs tree-shakeable `mini` functions).

**Rule**: If state transitions, retry loops, or validation rules import React/Vue/framework primitives, extract a plain TypeScript core class or function module first and wrap only subscription/rendering hooks in the adapter.

## 2. Discriminated Unions & Unrepresentable Invalid States

Never model mutually exclusive lifecycle states as a single bag of optional fields (`{ data?: T; error?: E; loading?: boolean }`), where callers must guess or force non-null assertions (`data!`). Model each valid state as an explicit union variant keyed by a literal discriminant:

```ts
// Adapted from TanStack Query's QueryObserverResult / InfiniteQueryObserverResult:
// Checking `status` OR `isSuccess` / `isError` / `isPending` narrows `data` and `error` together.
export type QueryResult<TData, TError> =
  | { readonly status: 'pending'; readonly isPending: true; readonly isSuccess: false; readonly data: undefined; readonly error: null }
  | { readonly status: 'error';   readonly isPending: false; readonly isSuccess: false; readonly data: undefined; readonly error: TError }
  | { readonly status: 'success'; readonly isPending: false; readonly isSuccess: true;  readonly data: TData;     readonly error: null };
```

Real-world variations observed across the corpus:
- **Exhaustive domain issues (`zod/v4/core/errors.ts`)**: `$ZodIssue` unions 11 structural issue interfaces discriminated by `readonly code` (`"invalid_type"`, `"too_big"`, `"too_small"`, `"invalid_format"`, etc.).
- **Stream notifications (`rxjs/notification.ts`)**: `ObservableNotification<T>` unions `NextNotification<T>`, `ErrorNotification`, and `CompleteNotification` via `readonly kind: 'N' | 'E' | 'C'`.
- **Sentinel values over boolean + `!` (`query/react-query/src/useQuery.ts`)**: Instead of pairing `enabled: postId != null` with `queryFn: () => fetchPost(postId!)`, accept a typed sentinel (`skipToken`) in the union (`queryFn: postId != null ? () => fetchPost(postId) : skipToken`) so invalid states cannot even be written.
- **Compiler ASTs (`core/compiler-core/src/ast.ts`)**: `TemplateChildNode` and `ElementNode` split distinct node roles (`PlainElementNode`, `ComponentNode`, `SlotOutletNode`, `TemplateNode`) behind `tagType` so codegen paths operate only on guaranteed fields.

## 3. Inference-First Generic APIs

Design generics so **callers almost never write `<...>` type arguments at call sites**. Types should flow forward from schema definitions, option factories, or tagged keys:

- **Derive outputs from inputs (`zod/v4/core/parse.ts`)**: `$Parse` binds `<T extends schemas.$ZodType>(schema: T, value: unknown) => core.output<T>`, computing return types automatically from the schema value passed in.
- **Overload narrowing (`query/react-query/src/useQuery.ts`)**: Provide distinct function overloads for `DefinedInitialDataOptions` vs `UndefinedInitialDataOptions` so passing `initialData` automatically eliminates `undefined` from `result.data` without manual casts.
- **Phantom symbol tagging (`query/query-core/src/types.ts`, `core/reactivity/src/ref.ts`)**:
  - `DataTag<TType, TValue, TError>` intersects a unique runtime `Symbol()` (`[dataTagSymbol]: TValue`) onto query keys so `queryClient.getQueryData(options.queryKey)` infers `TValue` automatically with zero extra runtime payload.
  - `Ref<T>` uses an unexported `declare const RefSymbol: unique symbol` property (`[RefSymbol]: true`) so branded wrappers stay structurally distinct without polluting IDE autocomplete.
- **Module augmentation hooks (`query/query-core/src/types.ts`)**: Expose an empty `export interface Register {}` combined with conditional extraction (`Register extends { defaultError: infer E } ? E : Error`) so applications customize defaults globally across every package via declaration merging.
- **Type-level guardrails (`query/query-core/src/types.ts`, `zod/v4/core/util.ts`, `core/reactivity/src/ref.ts`)**:
  - Built-in `Omit<T, K>` silently ignores misspelled keys because `K extends PropertyKey`. Wrap it (`OmitKeyof<TObject, TKey extends keyof TObject>`) so typos fail compilation, and provide `DistributiveOmit<T, K>` when omitting keys across a union without collapsing variants.
  - Guard conditional types against `any` collapsing unions (`IsAny<T>` / `IfAny<T, Ref<T>, T>`) and normalize human-readable error/hover types (`Flatten<T>`).
- **Why generic `any` differs from unsafe `any`**: In `query-core`, **48.5/KLOC** of `any` tokens are variance wildcards (`Mutation<any, any, any, any>`, `(...args: any[]) => unknown`) needed because `unknown` breaks function contravariance in generic constraints, whereas `as any` casts stay at **2.02/KLOC**. Never confuse legitimate type-constraint wildcards with `as any` escape hatches.

## 4. `interface` vs `type` vs `enum` vs `as const`

Corpus measurements show balanced `interface` vs `type` usage (`0.88:1` combined: `1,150` interfaces vs `1,308` type aliases) and strong avoidance of runtime `enum`s outside low-level numeric bitfields:

| Construct | Best Used For | Corpus Evidence |
| --- | --- | --- |
| `interface` | Object shapes, public extensible contracts, class `implements`, declaration merging (`Register`, `Observable`) | `zod` (`1.34:1`), `rxjs` (`1.29:1`), `query-core` (`0.97:1`) |
| `type` | Unions, intersections, mapped/conditional types, tuple types, function signatures | `query` (`2.4:1` `type` over `interface`), `core` (`1.3:1`) |
| Literal unions / `as const` | String states (`'pending' \| 'error' \| 'success'`), error codes, configuration sets (zero runtime bundle cost) | Only `1` enum in `query`, `1` in `rxjs`, `2` in `zod` vs `250` union aliases + `95` `as const` |
| Numeric `enum` | Performance-critical bitwise flags & compact compiler opcodes (`1 << 0`, `1 << 1`) | `core` (`42` enums: `PatchFlags`, `NodeTypes`, `SchedulerJobFlags`) |

**Open autocomplete unions**: To accept arbitrary strings while preserving IDE autocomplete for known literals, use `string & {}` (used in `zod`'s `$ZodInvalidTypeExpected`, `JWTAlgorithm`, and `StandardJSONSchemaV1.Target`).

## 5. Immutability, Encapsulation & Module Boundaries

- **`readonly` on protocols & events**: Mark shared payloads, error objects, and input collections `readonly` / `ReadonlyArray<T>` (`rxjs` marks **76.2%** of interface/type properties `readonly` in its packages; `zod` marks every `$ZodIssue` and `StandardSchemaV1` field `readonly`). When builders accept caller arrays (`checks`), snapshot them (`[...def.checks]`) so downstream mutations never corrupt shared definitions.
- **Runtime privacy over naming conventions**: Use ECMAScript `#private` fields (`QueryClient`, `QueryObserver`, `Subject`) when invariants must hold against untyped JS callers or structural leakage, and reserve `/** @internal */` for internal fields needed across sibling files within the same build (`declaration` stripping removes them from published `.d.ts` files).
- **Named exports & `import type`**: Prefer named exports (**59.1:1** combined; **301:0** in `rxjs`, **194:1** in `core`, **157.3:1** in `query`). Reserve `default` exports solely for lazy-loaded data bundles (`zod/v4/locales/*.ts`) or framework routing conventions. Use `import type` / `export type` (`48.9%` of imports in `zod`, `51.8%` in `query-core`) to guarantee zero runtime side effects and prevent circular module initialization bugs.
- **Side-effect-free initialization**: Avoid mutating global registries at module top level so bundlers honoring `sideEffects: false` can tree-shake unused modules cleanly; initialize defaults lazily on first factory/constructor invocation (as Zod does with `_ensureDefaultLocale()` and `/*@__NO_SIDE_EFFECTS__*/`).
