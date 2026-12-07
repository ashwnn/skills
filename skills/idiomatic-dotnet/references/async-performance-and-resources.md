# Async, Performance, and Resource Management

Version-agnostic concurrency, memory, and lifetime rules grounded in CLR execution semantics and observed across NodaTime, Serilog, Polly, and StackExchange.Redis.

## 1. Asynchronous & Cancellation Discipline

- **Never write `async void` methods in libraries or application services** (outside top-level UI event handler delegates where the signature is framework-mandated). Unhandled exceptions inside `async void` bypass `Task` observation and crash the process via the `SynchronizationContext` or thread pool.
  - Corpus benchmark: **0** `async void` methods across **1,372** production files (**114,515** SLOC).
- **Control continuation context intentionally in library code.**
  - **100% (`60 / 60`)** of static `ConfigureAwait(...)` calls in the analyzed repositories pass `ConfigureAwait(false)` (`0` pass `true`) to avoid deadlocks when a caller blocks higher up and to avoid unnecessary synchronization-context marshaling.
  - When building middleware/pipeline frameworks that wrap user callbacks (`Polly.Core`), flow a caller-configurable flag (`await callback(context, state).ConfigureAwait(context.ContinueOnCapturedContext)`) so UI/framework callers can opt back into context capture without forcing library code onto their context.
- **Propagate `CancellationToken` consistently across async boundaries.**
  - Accept `CancellationToken` on public async methods that perform I/O, delays, or waiting — either directly as an optional parameter (`CancellationToken cancellationToken = default`) or carried inside an explicit execution context (`ResilienceContext.CancellationToken` in Polly, where **72.5%** of externally visible `Task`/`ValueTask` methods carry cancellation).
  - Check `cancellationToken.ThrowIfCancellationRequested()` *before* entering retry delays or expensive work so already-canceled operations abort immediately without extra attempts (`RetryResilienceStrategy<T>`, `TimeProviderExtensions.DelayAsync`).
  - **Recognize deliberate protocol exceptions**: StackExchange.Redis intentionally omits `CancellationToken` on most `IDatabaseAsync` command methods (**3.1%** acceptance) because cancelling mid-write on a shared multiplexed TCP/RESP stream corrupts framing; instead it bounds work via timeouts and `CommandFlags`. Never silently accept a `CancellationToken` that you cannot honor safely.

## 2. Avoid Sync-over-Async — Isolate Unavoidable Bridges

- **Do not block on asynchronous work inside synchronous paths** via `.Result`, `.Wait()`, or `.GetAwaiter().GetResult()`. Sync-over-async ties up thread-pool threads (risking thread-pool starvation under load) and deadlocks whenever an async continuation needs a single-threaded `SynchronizationContext`.
  - Corpus benchmark: **0.21** sync-over-async flags per 1k production SLOC (**0** in NodaTime, **2** in Serilog, **6** in Polly, **16** in StackExchange.Redis).
- **Legitimate narrow exceptions (always document and guard them)**:
  1. **Completed `ValueTask`/`Task` fast paths**: Guard synchronous extraction with `if (valueTask.IsCompletedSuccessfully)` (Polly's `Outcome.FromValueTask` and `TaskHelper.GetResult`) so the synchronous branch never blocks and properly consumes `IValueTaskSource`-backed instances.
  2. **Deterministic teardown of dedicated background loops**: `Dispose()` draining a single-owned worker task after signaling completion (Serilog's `BatchingSink.cs` and `BackgroundWorkerSink.cs`, which call `_queue.CompleteAdding(); _worker.Wait();`).
  3. **Explicit synchronous facade over an async multiplexer**: `ConnectionMultiplexer.Wait` bounds blocking with `TimeoutMilliseconds`, unwraps single-inner `AggregateException`, and ensures all internal I/O loops never depend on a caller's `SynchronizationContext`.

## 3. Hot-Path Allocation & GC Discipline

High-throughput .NET libraries minimize Generation 0/2 allocations and boxing through five recurring techniques:

1. **Use `ValueTask` / `ValueTask<T>` when synchronous completion is common.**
   - In `Polly.Core`, **82.2%** (`83 / 101`) of async-returning methods return `ValueTask` or `ValueTask<T>` (`42.1%` in Serilog) because un-faulted retries, circuit checks, and synchronous callbacks complete synchronously without allocating a `Task` object.
   - Remember `ValueTask` usage invariants: never await it twice, never access `.Result` concurrently or before completion, and call `.Preserve()` / `.AsTask()` if storing or fanning out.
2. **Eliminate `params object[]` and boxing via generic overloads or typed carriers.**
   - Serilog provides generic `Information<T0>(...)`, `Information<T0, T1>(...)`, `Information<T0, T1, T2>(...)` overloads and pre-allocated empty arrays (`static readonly object[] NoPropertyValues = Array.Empty<object>()`) so common log calls allocate zero arrays.
   - Polly passes generic `TState` alongside `ResilienceContext` in `ExecuteCore<TResult, TState>(..., TState state)` so callers avoid closure heap allocations on every pipeline invocation.
3. **Stream directly to buffers/`TextWriter` instead of building intermediate strings.**
   - Serilog's `LogEvent.RenderMessage(TextWriter output, IFormatProvider? formatProvider = null)` formats directly into the sink's writer rather than allocating a `string` per event.
4. **Pool heavy mutable per-operation state cleanly.**
   - Polly's `ResilienceContextPool` loans `ResilienceContext` instances and clears all fields/collections deterministically in `Reset()` before returning them to the pool.
5. **Keep throw paths out of hot inlineable methods.**
   - StackExchange.Redis isolates throws in local or private helper methods (`Throw(); static void Throw() => throw ...;`), keeping hot paths (such as `RedisValue` constructors) small enough for JIT inlining.

## 4. Deterministic Resource Disposal

- **Implement `IDisposable` (and `IAsyncDisposable` when flush/teardown involves async I/O) on every type owning unmanaged handles, timers, streams, locks, or background workers.**
  - Corpus counts: **26** disposable types in Serilog (**7** `IAsyncDisposable`), **15** in StackExchange.Redis (**4** `IAsyncDisposable`), **12** in Polly (**6** `IAsyncDisposable`), and **0** in pure-value NodaTime.
- **Acquire and dispose short-lived resources with `using` / `await using` scopes** in the narrowest lexical scope possible.
- **Clean up intermediate disposable results on retry/replacement.**
  - When a retry strategy replaces a failed or transient result value (`RetryResilienceStrategy<T>`), dispose the discarded intermediate result safely (`DisposeHelper.TryDisposeSafeAsync`) before re-invoking the callback so failed attempts do not leak connections or HTTP responses.

## 5. Thread Safety & Concurrency Clarity

- **Immutability is the cheapest, safest concurrency strategy.** Immutable value types (`LocalDate`, `Instant`, `RedisValue`) and immutable pipelines/definitions require zero locking.
- **Document thread-safety guarantees explicitly** on public types (NodaTime uses `<threadsafety>` XML remarks on `IClock`, `SystemClock`, `LocalDate`, `DateTimeZone`, and `FakeClock`).
- **Use explicit lock-free primitives carefully when contention matters**:
  - Snapshot shared mutable delegates into a local before null-checking and invoking (`var o = _output; o?.Invoke(...)` in Serilog `SelfLog`) to avoid TOCTOU races.
  - Keep fast-path reads CPU-cache friendly (`readonly LogEventLevel _minimumLevel` paired with nullable `_levelSwitch` in Serilog `Logger`) or use `Volatile.Read`/`Volatile.Write`/`Interlocked` state machines (`PhysicalBridge` in StackExchange.Redis).
  - Never mutate caller-supplied configuration objects shared across instances (e.g., `ConnectionMultiplexer` documents why it resolves `GroupCircuitBreaker` locally without mutating `RawConfig`).
