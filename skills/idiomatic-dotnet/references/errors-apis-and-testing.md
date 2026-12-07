# Errors, Public APIs, and Deterministic Testing

Version-agnostic principles for exception design, API evolution, compiler-enforced invariants, XML documentation, and testing observed across NodaTime, Serilog, Polly, and StackExchange.Redis.

## 1. Fail-Fast Guard Clauses vs Pipeline Outcomes

- **Validate inputs eagerly at public boundaries.**
  - Across the 4-repo corpus, there are **2,021** explicit guard checks (`ArgumentNullException`, `ArgumentOutOfRangeException`, `ArgumentException`, `Preconditions.*`, `Guard.*`) versus **1,852** `throw` statements.
  - Centralize repeated validation in internal guard helpers (`NodaTime.Utility.Preconditions`, `Serilog.Guard`, `Polly.Utils.Guard`) that preserve the exact parameter name (`nameof(param)`) and fail with the canonical BCL exception (`ArgumentNullException`, `ArgumentOutOfRangeException`, `ArgumentException`).
  - NodaTime pairs public `Preconditions.CheckNotNull(...)` with `[Conditional("DEBUG")]` `Preconditions.DebugCheckNotNull(...)` / `[Trusted]` on internal fast paths so validated internal calls pay zero release overhead while catching invariant bugs in debug tests.
- **Avoid using exceptions for expected control flow inside hot pipelines.**
  - `Polly.Core` wraps execution success/failure in `readonly struct Outcome<TResult>` so inner strategies evaluate predicates and retries without re-throwing on every attempt (`ResilienceStrategy.ExecuteCore` remarks: *"do not throw exceptions from your strategy implementation. Instead, return an exception instance as `Outcome<TResult>`"*).
- **Check arithmetic overflow explicitly when domain integrity depends on bounds.**
  - NodaTime enables `<CheckForOverflowUnderflow>True</CheckForOverflowUnderflow>` globally and tests boundary overflow directly (`LocalDate.MaxIsoValue.PlusDays(1)` throws `OverflowException`).

## 2. Exception Hygiene: Domain Purity vs Isolation Boundaries

- **Pure domain code must almost never catch `Exception`.**
  - `NodaTime` core (`src/NodaTime/`) has **0** `catch (Exception)` / bare `catch` blocks (`0.00` per 1k SLOC; **100%** of its catch blocks catch specific exception types).
- **Reserve `catch (Exception)` strictly for explicit failure-isolation boundaries** — and never swallow silently:
  - **Logging sinks (`Serilog`: 1.52/1k SLOC)**: Sinks let exceptions propagate from `ILogEventSink.Emit` to the logger/dispatcher boundary, which catches `Exception` and reports to `SelfLog` / `ILoggingFailureListener` so logging never crashes host applications.
  - **Resilience engines (`Polly`: 2.50/1k SLOC)**: Strategy wrappers catch `Exception` at the execution boundary to convert into `Outcome<T>` and run configured predicates/telemetry.
  - **Transport/I/O loops (`StackExchange.Redis`: 3.64/1k SLOC)**: Socket pumps catch `Exception` to fault all pending in-flight `Message` completions and schedule deterministic reconnection.
- **Outside those boundaries**, catch only specific actionable exception types (or let unexpected failures propagate).

## 3. Public API Surface, Evolvability, and Compiler Enforcement

All four exemplary codebases shift correctness and compatibility checks from human memory to build-time enforcement:

- **Zero-warning policy & nullability**: Every analyzed repo enables `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` and `<Nullable>enable</Nullable>` on core libraries.
- **Track shipped public symbols explicitly**:
  - `Polly` and `StackExchange.Redis` commit `PublicAPI.Shipped.txt` / `PublicAPI.Unshipped.txt` so accidental breaking signature changes fail compilation.
  - `NodaTime` enables `<EnablePackageValidation>true</EnablePackageValidation>` and `<ApiCompatEnableRuleCannotChangeParameterName>true</ApiCompatEnableRuleCannotChangeParameterName>` because renaming a public parameter breaks callers using named arguments.
- **Preserve backward compatibility over cosmetic cleanups**:
  - Serilog's `SelfLog.WriteLine` explicitly documents keeping its historical name despite taking format arguments because third-party sink packages depend on the symbol.
  - When deprecating members, mark with `[Obsolete(..., error: ...)]` and point callers directly to the replacement (`StackExchange.Redis` `IServer.IsSlave` -> `IsReplica`, `ConnectionMultiplexer.IncludeDetailInExceptions` -> `ConfigurationOptions.IncludeDetailInExceptions`).
- **Keep third-party/ambient hazards banned at compile time**:
  - `Polly` uses `BannedSymbols.txt` to forbid `DateTime.Now`, `DateTimeOffset.Now`, and implicit `DateTime`-to-`DateTimeOffset` conversions.

## 4. Document the Entire External Surface

- **Corpus benchmark**: **98.7%** of externally visible types and **98.0%** of externally visible non-override methods have XML documentation (**100%** in `NodaTime` core and `Serilog`, **99.6%** methods in `StackExchange.Redis` main).
- **Document contracts, not just names**:
  - Include `<exception cref="...">` for precondition throws, `<remarks>` for edge cases or error ownership (e.g., `ILogEventSink.Emit`), and `<threadsafety>` guarantees (`NodaTime`).
  - Use `/// <inheritdoc/>` (supported via `<InheritDocEnabled>true</InheritDocEnabled>`) on implementations/overloads instead of copy-pasting stale doc blocks.
  - Keep `<GenerateDocumentationFile>true</GenerateDocumentationFile>` active on shipped library projects (excluding tests) so missing docs become compiler warnings/errors.

## 5. Deterministic, High-Coverage Testing

- **Test volume scales with library invariants**:
  - Corpus aggregate: **1.39x** test-to-source SLOC (**0.91x** Serilog, **1.16x** StackExchange.Redis, **1.25x** NodaTime, **2.98x** Polly with `<MutationScore>100</MutationScore>`).
- **Eliminate wall-clock flakiness**:
  - Never call `Thread.Sleep` or assert against real `DateTime.Now` in unit tests.
  - Inject deterministic time and randomness abstractions (`FakeClock` in `NodaTime.Testing`; `FakeTimeProvider` and fixed `Randomizer = () => 1` in `Polly.Core.Tests`).
- **Systematically test boundary conditions**:
  - Default struct zero-values (`LocalDateTest.DefaultConstructor`).
  - Null/invalid constructor inputs (`LocalDateTest.Construction_NullCalendar_Throws`).
  - Arithmetic overflow/underflow bounds (`MaxIsoValue.PlusDays(1)` -> `OverflowException`).
  - Cancellation timing matrices: already-canceled before execution, canceled mid-execution, and canceled after execution before retry delay (`RetryResilienceStrategyTests`).

## 6. Anti-Patterns to Reject in Code Review

| Anti-pattern | Failure mode | Idiomatic alternative |
| --- | --- | --- |
| `async void` method | Unobserved exceptions crash the process | Return `Task` / `ValueTask` (or bind event delegate explicitly at UI edge) |
| `.Result` / `.Wait()` / `.GetAwaiter().GetResult()` in async paths | Thread-pool starvation and `SynchronizationContext` deadlocks | `await` asynchronously; reserve sync extraction for `IsCompletedSuccessfully` fast paths or documented teardown boundaries |
| Missing `ConfigureAwait(false)` in library awaits | Unnecessary context capture / deadlock risk for blocking callers | `.ConfigureAwait(false)` (or caller-controlled `ContinueOnCapturedContext`) |
| Unbounded `catch (Exception) { }` in domain code | Masks bugs and corrupts invariants | Catch specific exceptions; isolate `catch (Exception)` to top-level/logging/resilience/I/O boundaries with explicit reporting |
| Unsealed concrete classes by default | Accidental overrides break invariants and inhibit devirtualization | Mark concrete classes `sealed` unless designed and tested as `abstract` base types |
| Mutable `struct` without `readonly` | Hidden defensive copies on `readonly` fields/`in` params; tearing | Make value types `readonly struct` with valid `default` state |
| Fat service interfaces (10+ unrelated methods) | Hard to mock, breaks implementers on every addition | Keep interfaces 1–3 cohesive members or use `abstract` base class for evolving extension points |
| Direct `DateTime.Now` / `Task.Delay` in core logic | Non-deterministic tests and hidden ambient coupling | Inject clock (`TimeProvider` / `IClock`) and pass `CancellationToken` |
