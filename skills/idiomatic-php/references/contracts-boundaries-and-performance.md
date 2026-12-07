# Contracts, Boundaries, and Performance

Timeless principles for interface cohesion, method decomposition, streaming memory discipline, and deterministic resource lifecycles across PHPUnit, PHPStan, Symfony, and Laravel.

## 1. Design Small, Cohesive Interfaces

- **Keep interfaces narrow and single-responsibility.**
  - Across **1,061** production interfaces in the 4-repo corpus, the median interface has **1 method** (p75: **3**, p90: **6**), and **82.4%** declare **<= 3 methods** (**96.1%** in PHPUnit, **83.4%** in Symfony, **79.3%** in PHPStan, **69.5%** in Laravel).
  - Canonical examples: `Symfony\Contracts\Service\ResetInterface` (`reset()`), `Symfony\Contracts\Cache\CacheInterface` (`get()`, `delete()`), `Symfony\Component\Clock\ClockInterface` (`now()`, `sleep()`, `withTimeZone()`), `Symfony\Contracts\HttpClient\HttpClientInterface` (`request()`, `stream()`, `withOptions()`).
- **Segregate read, write, and lifecycle concerns** so consumers only depend on the methods they actually call (`HttpKernelInterface` vs `TerminableInterface` in Symfony).
- **Recognize the three rare justified exceptions to small interfaces** — and label them explicitly:
  1. **Closed algebraic type lattices** (`PHPStan\Type\Type`, 157 methods): annotated `@api-do-not-implement` so external extensions inherit a base class rather than implementing 157 methods directly.
  2. **Internal typed event catalogs** (`PHPUnit\Event\Emitter`, 98 methods): annotated `@internal` to give callers strongly typed emission methods over an internal dispatcher.
  3. **Shared collection/facade vocabularies** (`Illuminate\Collections\Enumerable`, 150 methods): backed by a single reusable implementation trait (`EnumeratesValues`) shared by eager `Collection` and `LazyCollection`.

## 2. Keep Methods Short and Single-Concern

- **Small methods are universal across domains.**
  - Across **58,833** implemented production methods, median body SLOC is **2** (`1–3` across all 4 repos), p90 is **19** (`12–24`), p95 is **31** (`17–41`), and **91.0%** of all methods are **<= 20 body SLOC**.
  - Only **2.2%** exceed 50 body SLOC.
- **Audit every method exceeding ~40–50 SLOC**: verify it is a flat, linear configuration merger, AST rule switch, or template dumper (e.g., `Merger::merge`, `AssignHandler::applyWrite`, `MessageSelector::getPluralIndex`), not a tangle of I/O, validation, transformation, and error handling.

## 3. Lazy Streaming & Memory Discipline

- **Stream large datasets incrementally with `iterable` and generator factories instead of building intermediate arrays.**
  - `Symfony\Component\HttpFoundation\StreamedResponse::setChunks(iterable $chunks)` emits chunks and flushes buffers iteratively without buffering the full payload in memory.
  - `Symfony\Contracts\HttpClient\HttpClientInterface::stream()` and `ResponseInterface` retrieve HTTP responses lazily and provide `cancel()` to close underlying buffers early.
- **Accept generator factories (`Closure(): Generator`), never bare `Generator` instances, in reusable lazy pipelines.**
  - Because PHP `Generator` objects are single-pass and cannot be rewound once started, `Illuminate\Support\LazyCollection::__construct()` explicitly rejects a raw `Generator` with `InvalidArgumentException('Generators should not be passed directly to LazyCollection. Instead, pass a generator function.')`. Accepting `Closure(): Generator` preserves O(1) memory while allowing safe re-iteration.
- **Prevent unbounded memory growth in hot loops and recursive graphs.**
  - Bound diagnostic/error collection (`PHPStan\Type\AcceptsResult::REASONS_LIMIT = 10` prevents nested union failures from multiplying error arrays exponentially).
  - Declare closures that do not need `$this` as `static fn (...)` / `static function (...)` (`StreamedResponse::setChunks()`, `AnalyserResult::getErrors()`) so closures do not retain references to enclosing service graphs.
  - Reuse immutable flyweight instances for constant states (`AcceptsResult::createYes()`, `createNo()`, `createMaybe()`).

## 4. Predictable Lifecycles for Requests, Workers, and Resources

- **Prefer stateless services; expose explicit reset hooks when state must be cached.**
  - `Symfony\Contracts\Service\ResetInterface` explicitly advises: *"we advise making your services stateless instead of implementing this interface when possible."* For stateful caches or profilers running inside long-lived worker loops, implement `reset()` to restore initial state deterministically.
- **Always bracket stateful mutations and resource cleanup with `try ... finally`.**
  - `Symfony\Component\HttpKernel\HttpKernel::handle()` pushes `$request` onto `$this->requestStack` and pops it inside `finally` — and wraps `StreamedResponse` callbacks so the push/pop also brackets deferred streaming execution.
  - `Illuminate\Pipeline\Pipeline::then()` executes its `$finally` hook inside a `finally` block regardless of exceptions or early returns.
- **Design cache contracts against thundering herds and partial failures.**
  - `Symfony\Contracts\Cache\CacheInterface::get()` separates key lookup from atomic recomputation (`$callback`) and documents probabilistic early expiration (`$beta`) plus save-failure metadata rather than letting callers hand-roll racy `get()` + `set()` sequences.

## 5. Serialization, Compilation, and Runtime Boundaries

- **Do not rely on `eval()` or dynamic string code execution in application logic.**
  - Across **797,982 SLOC**, `eval()` appears only **10 times** (`0` in PHPStan; `1` diagnostic serialization check in Laravel `ConfigCacheCommand`; `3` in PHPUnit mock/PHPT generators; `6` in Symfony lazy-proxy/compiled-matcher/PHPUnit-bridge internals). Keep runtime logic declarative and compilable without dynamic code evaluation.
- **Isolate serialization boundaries defensively.**
  - Treat deserialization boundaries (`unserialize`, file-cache loading, JSON decoding) as untrusted boundaries unless verified; validate decoded structures into typed objects before entering domain code (e.g., `Symfony\Contracts\HttpClient\ResponseInterface::toArray()` throwing `DecodingExceptionInterface` on malformed payloads).
