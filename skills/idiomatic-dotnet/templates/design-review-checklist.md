# .NET Design and Code Review Checklist

Use this checklist when designing a new .NET assembly/API or reviewing a pull request. Run `node <skill-dir>/scripts/audit-dotnet.mjs` first when evaluating a full repository or module.

## 1. Type Design & Mutability
- [ ] Value concepts (`struct`) are small, immutable, marked `readonly struct`, and implement `IEquatable<T>` (plus explicit handling so `default(T)` is valid and safe).
- [ ] Concrete non-static classes are `sealed` by default unless explicitly designed and documented as `abstract` extension roots.
- [ ] Public domain types avoid mutable shared state and ambient static dependencies (time, randomness, environment) by accepting explicit abstractions (`IClock`, `TimeProvider`).
- [ ] Methods are cohesive and short (target median <= 5 SLOC, p90 <= 20 SLOC); long methods represent linear parsers/state machines rather than tangled concerns.

## 2. Interfaces & Boundaries
- [ ] New interfaces are narrow and single-purpose (target 1–3 members); multi-member extension points use `abstract` base classes if they may evolve over time.
- [ ] Concrete infrastructure implementations (`Logger`, socket bridges, internal caches) are `internal sealed` or hidden behind public interfaces/facades.
- [ ] Test helpers/fakes live in dedicated test or `.Testing` assemblies, not inside production packages.

## 3. Async, Concurrency & Thread Safety
- [ ] Zero `async void` methods outside framework-mandated event handler delegates.
- [ ] Public async methods accept `CancellationToken` (or carry it via an explicit context) when cancellation can be honored safely, and check `ThrowIfCancellationRequested()` before delays/retries.
- [ ] Library awaits specify `.ConfigureAwait(false)` (or flow a caller-configured continuation flag).
- [ ] Zero unguarded `.Result`, `.Wait()`, or `.GetAwaiter().GetResult()` sync-over-async calls; any intentional fast-path or teardown bridge checks `IsCompletedSuccessfully` or bounds wait timeouts explicitly.
- [ ] Thread-safety contracts are explicit; shared mutable delegates are snapshotted into locals before invocation, and caller-supplied configuration objects are never mutated.

## 4. Allocations & Resource Disposal
- [ ] Hot paths avoid hidden heap allocations (`ValueTask<T>` for frequently synchronous paths, typed generic overloads or state parameters to avoid `params object[]`/closures, direct `TextWriter`/buffer streaming instead of temporary `string` formatting, pooled contexts with deterministic `Reset()`).
- [ ] Every type owning unmanaged resources, streams, timers, or background loops implements `IDisposable` (and `IAsyncDisposable` if teardown flushes async I/O).
- [ ] Disposable instances are scoped with `using`/`await using`, and transient disposable results discarded during retries are disposed.

## 5. Error Handling, Public API & Testing
- [ ] Public boundaries validate arguments eagerly via guard clauses throwing `ArgumentNullException` / `ArgumentOutOfRangeException` / `ArgumentException` with `nameof(param)`.
- [ ] `catch (Exception)` appears only at explicit failure-isolation boundaries (logging dispatcher, resilience wrapper, transport loop) and always reports/records or wraps—never swallows silently.
- [ ] Build enables warnings-as-errors, nullable annotations, XML doc generation (`>= 95%` coverage on externally visible types/members), and public API compatibility tracking where shipped as a library.
- [ ] Tests avoid `Thread.Sleep` and real wall-clock assertions, cover `default(T)`, null/range guards, overflow boundaries, and cancellation timing, and maintain strong test-to-source coverage (target `>= 0.9x` SLOC).

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
