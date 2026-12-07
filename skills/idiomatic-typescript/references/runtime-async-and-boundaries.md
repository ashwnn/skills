# Runtime Boundaries, Async Lifecycles & Escape-Hatch Discipline

How exemplary TypeScript codebases bridge the gap between compile-time types (which erase completely at runtime) and untrusted inputs, async cancellation, teardown lifecycles, and hot-path performance.

## 1. Validate Untrusted Boundaries (`unknown` -> Narrowing)

TypeScript types vanish at runtime. Any data crossing an untrusted boundary—network responses, `JSON.parse`, URL/query strings, storage, DOM events, postMessage/IPC, or `catch` values—must enter typed as **`unknown`**, never `any` or a blind `as MyType` assertion:

- **Schema & guard entry points**: In `zod/v4/core/parse.ts` and `standard-schema.ts`, every parsing and validation entry (`parse`, `safeParse`, `validate`, `StandardSchemaV1.Props.validate`) accepts `value: unknown` and returns either a parsed output (`core.output<T>`), a discriminated result (`{ success: true; data } | { success: false; error }`), or a type predicate (`value is core.input<T>`).
- **Corpus benchmark**: `query-core` uses `unknown` at **43.47/KLOC** (`27.82/KLOC` across all `query` packages), outnumbering `as any` casts by **39.3:1**; `rxjs` outnumbers `as any` with `unknown` by **11.45:1**.
- **User-defined type predicates (`val is T`)**: Centralize runtime structural checks in small, pure type guards (`isRef` in `core/reactivity/src/ref.ts`, `isString`/`isPromise`/`isModelListener` in `core/shared/src/general.ts`, `isCancelledError` in `query-core`). Remember that inside a type predicate function body, TypeScript trusts *your* boolean check—keep predicates single-purpose, verify `val !== null && typeof val === 'object'` before indexing, and pair them with unit tests.

```ts
// Anti-pattern: compiler trusts caller blindly; crashes deep inside domain logic
const cfg = JSON.parse(raw) as AppConfig;

// Idiomatic: enter as unknown, validate once at the boundary, pass typed domain value inward
export function parseConfig(raw: unknown): AppConfig {
  const result = appConfigSchema.safeParse(raw);
  if (!result.success) {
    throw new ConfigValidationError(result.error.issues);
  }
  return result.data;
}
```

## 2. Eliminate Escape Hatches (`@ts-ignore`, `as any`, `as unknown as`, `!`)

Escape hatches silence the type checker rather than proving soundness:

| Escape Hatch | Corpus Prod Rate (4-Repo) | Rule |
| --- | ---: | --- |
| `@ts-ignore` | **0.13 / KLOC** (`0` in Query, Core, RxJS) | **Ban in new code.** Never suppresses silently; if a compiler limitation forces an override, use `@ts-expect-error <reason>` so removing the underlying mismatch breaks the build immediately. |
| `@ts-expect-error` | **0.37 / KLOC** prod / **2.72 / KLOC** tests | Reserve almost entirely for negative type tests (`*.test-d.ts`), where it *proves* invalid usage is rejected. Any production occurrence needs a brief explanation. |
| `as unknown as` | **0.67 / KLOC** (`0.17` RxJS, `0.32` Core, `0.68` Query) | Treat as a structural-bug smell. Refactor mismatched types or isolate inside one low-level adapter with a runtime check. |
| `as any` | **0.71 / KLOC** Query, **0.96** RxJS, **3.49** Core | Keep out of application & domain modules (`<= 2–4/KLOC`). When low-level metaprogramming/compiler builders (`zod/v4/core`) need internal casts for speed or variance, hide them behind strictly typed public overloads. |
| Postfix `!` | **1.96 / KLOC** Query, **3.28** Zod, **3.56** RxJS | Prefer control-flow narrowing, early returns, or sentinels (`skipToken`). Only use `!` right after an explicit runtime invariant check (as in `EffectScope.stop()` right after `if (!this.detached && this.parent && !fromParent)`) or in hot inner loops where optional chaining adds proven overhead. |

> **Special note on `!:` definite assignment**: Class fields initialized in a helper called by `constructor` (such as `QueryObserver.#currentQuery`) should ideally be assigned directly in the constructor when feasible; if deferred to a shared `reset()` helper, document the initialization order clearly.

## 3. Async Lifecycles, Cancellation & Deterministic Teardown

Resource leaks, orphaned timers, stale async races, and unhandled rejections are the primary runtime failure modes in TypeScript libraries:

1. **Propagate `AbortSignal` everywhere async work happens**:
   - In `rxjs/switch-map.ts`, each active inner subscription gets its own `AbortController`; when the outer stream emits beyond `concurrent`, `active.shift()!.abort()` cancels the stale inner work immediately before subscribing to the next.
   - In `query-core`, `QueryFunctionContext` passes an `AbortSignal` into `queryFn` so `fetch`/SDK calls abort automatically on unmount, query cancellation, or key change.
2. **Return explicit cleanup handles & compose idempotent teardown**:
   - `Subscribable.subscribe(listener)` returns `() => void` to delete the listener and fire `onUnsubscribe()` once the last subscriber leaves.
   - `QueryClient.mount()` reference-counts active providers (`#mountCount`) so nested mounts share one focus/online listener and the final unmount cleans up both handles.
   - `rxjs/finalize.ts` registers `subscriber.addTeardown(...)` **and** wraps `subscriber.error`/`subscriber.complete` in `try ... finally` guarded by an idempotent `finalized` boolean so cleanup executes **exactly once** whether the stream completes, errors, or is aborted upstream.
3. **Restore global/active stacks in `try ... finally` (and handle interleaving)**:
   - `core/reactivity/src/effectScope.ts` saves `currentEffectScope` before setting `activeEffectScope = this` inside `run()`, restoring it in `finally`. For async continuations where scopes can interleave out of LIFO order (`off()`), it unlinks `this` cleanly from the linked chain instead of corrupting the active stack.
4. **Prevent unhandled promise rejections on background promises**:
   - In `query-core/src/retryer.ts`, internally created deferred promises immediately attach `promise.catch(noop)` when exposed as optional handle fields, avoiding process crashes if a caller cancels before awaiting `.promise`.
5. **Avoid `async` wrapper bloat on pass-through functions**:
   - Use `async`/`await` where sequential awaits or `try`/`catch` clarification help readability; return the promise directly (or synchronously handle fast paths like `Observable` / `Retryer` `promiseOrValue`) where wrapping adds extra microtask ticks (`zod` keeps `_parse` synchronous and throws `$ZodAsyncError` if an async schema is run synchronously, preventing silent race conditions).

## 4. Zero-Cost Type Erasure & Runtime Performance

Good TypeScript gives rich static types **without** bloating bundle size or deoptimizing hot execution paths:

- **Keep object shapes monomorphic**: In `zod/v4/core/parse.ts`, `finalizeParams` always sets both `{ callee, Err }` keys so downstream property reads hit a single inline-cache shape.
- **Defer expensive error construction**: `SafeParseResult` returns a lazy getter `get error()` that materializes issues only if the caller inspects `.error`, and clears captured closures (`issues = undefined as any`) once built so parsed inputs can be garbage-collected immediately.
- **Dev-only safety checks & bounding**: Freeze sentinel constants only under `__DEV__` (`Object.freeze({})` in `core/shared/src/general.ts`) and bound memoization caches (`STRING_CACHE_MAX_SIZE = 10000`) so long-lived processes never leak unbounded cache memory.
- **Hot-path function splitting**: Isolate cold/fallback branches into separate helpers (as `zod/v4/core/parse.ts` splits `validateFallback` out of `validate` so small fast paths remain inlineable by JS engines).
