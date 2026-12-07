# Architecture and Type Design

Timeless .NET design rules grounded in CLR type semantics and observed across NodaTime, Serilog, Polly, and StackExchange.Redis.

## 1. Model Values as Immutable `readonly` Value Types

- **Use `struct` only for genuine, small, immutable value concepts** whose identity is purely their data (e.g., dates, durations, tagged primitives, lightweight outcome carriers).
- **Mark structs `readonly`** so the JIT does not generate defensive hidden copies when invoking methods or accessing properties on `readonly` fields, `in` parameters, or `ref readonly` locals.
  - Corpus benchmark: **85.3%** of structs across all four codebases are `readonly` (**100%** in `Polly.Core`, **95.2%** in NodaTime, **87.0%** in StackExchange.Redis main).
- **Make the zero-initialized (`default`) state valid and meaningful.** Every CLR value type can be created via `default(T)` or zeroed array allocation without running a constructor.
  - In NodaTime, `LocalDate` wraps a `YearMonthDayCalendar` whose all-zeros representation intentionally maps to `0001-01-01` in the ISO calendar (`LocalDateTest.DefaultConstructor` asserts `new LocalDate() == new LocalDate(1, 1, 1)`).
  - In StackExchange.Redis, `RedisValue` uses `[StructLayout(LayoutKind.Explicit)]` to overlap `long`, `double`, and `(int index, int length)` with a single `object?` sentinel/payload reference: `default` represents Redis null, small integers and <= 8-byte inline blobs avoid heap allocation entirely, and only larger payloads allocate a `byte[]` or reference a `string`.
- **Implement structural equality and ordering explicitly** on value types (`IEquatable<T>`, `IComparable<T>`, `GetHashCode`, `==`/`!=`) to avoid `ValueType.Equals` reflection fallback and boxing.

## 2. Seal Concrete Classes by Default

- **Declare concrete non-static classes `sealed` unless the type is explicitly engineered for inheritance.**
  - **Correctness**: Unsealed concrete types tempt callers to override undocumented internal hooks, breaking invariants that base-class constructors or state machines rely on.
  - **Evolvability**: Removing `sealed` later is a non-breaking change; adding `sealed` to a shipped public class is a breaking binary and source change.
  - **CLR Performance**: Sealed types let the JIT devirtualize interface and virtual calls (including `Equals`, `Dispose`, and strategy hooks) without guarded runtime type checks.
- **Empirical convergence across modern core assemblies**:
  - **93.2%** of concrete non-static classes are `sealed` in `NodaTime` core (`138 / 148`).
  - **91.4%** in `StackExchange.Redis` (`339 / 371`).
  - **76.4%** in redesigned `Polly.Core` (`55 / 72`) vs only **15.7%** in legacy `Polly` (`17 / 108`).
- **When inheritance IS intended**, design the contract explicitly: mark the root `abstract`, document thread-safety and override invariants, and keep concrete leaf implementations `sealed` (e.g., NodaTime's `abstract class DateTimeZone` with `sealed` implementations such as `FixedDateTimeZone`).

## 3. Prefer Small, Cohesive Interfaces — or Abstract Base Classes When Evolving

- **Keep interfaces narrow and single-responsibility.**
  - Corpus benchmark: median interface size across all 106 production interfaces is **1 member**; **73.6%** of all interfaces (`78 / 106`) have **<= 3 members** (e.g., `IClock.GetCurrentInstant()` in NodaTime; `ILogEventSink.Emit(LogEvent)` and `ILogEventEnricher.Enrich(...)` in Serilog).
- **Recognize the two rare justified exceptions to small interfaces**:
  1. **Typed-arity zero-allocation overloads**: Serilog's `ILogger` declares **81 members** specifically to provide generic overloads (`Write<T>`, `Information<T0, T1, T2>`) that prevent `params object[]` array and value-type boxing allocations at every log call site.
  2. **Protocol/command facades**: StackExchange.Redis's `IDatabase` (**339**), `IDatabaseAsync` (**336**), and `IServer` (**149**) expose a huge Redis command vocabulary over a shared internal implementation (`internal partial class RedisDatabase`).
- **Prefer abstract base classes for extensible plugin points that must evolve safely without breaking implementers.**
  - Notice the architectural shift between Polly v7 (`IAsyncPolicy` with **37** members, `ISyncPolicy` with **25** members) and Polly v8 (`Polly.Core`): `Polly.Core` eliminated policy-matrix interfaces in favor of a single `abstract class ResilienceStrategy` with one `protected internal abstract ValueTask<Outcome<TResult>> ExecuteCore<TResult, TState>(...)` hook and a `sealed class ResiliencePipeline` facade.

## 4. Keep Methods and Types Focused

- **Small methods are the norm across every domain**, from pure calendar math to async socket I/O:
  - Corpus median method body: **4 SLOC**; p90: **18 SLOC**; p95: **26 SLOC**.
  - **92.2%** of 9,753 implemented production methods are **<= 20 body SLOC**; only **1.4%** exceed 50 SLOC.
- **When a method grows beyond ~30–50 SLOC**, verify it is a genuine linear parser/state machine (e.g., `NormalizingIsoPatternImpl.Parse`, `ConnectionMultiplexer.ReconfigureAsync`) rather than mixed responsibilities.
- **Keep types small by default**: corpus median is **21 SLOC**, p90 is **127 SLOC**. When a single implementation file grows large due to a wide public surface (e.g., `RedisDatabase`, `Logger`, `ConnectionMultiplexer`), split cohesive concerns into `partial` files by domain area (`IDatabase.Arrays.cs`, `ConnectionMultiplexer.Sentinel.cs`, `HealthCheck.LagAware.cs`).

## 5. Enforce Clean Assembly, Visibility, and Dependency Boundaries

- **Expose interfaces or abstract types to callers; hide concrete machinery as `internal sealed`.**
  - Serilog's `Logger` class doc explicitly warns: *"Most application code should depend on `ILogger`, not this class."*
  - StackExchange.Redis hides `RedisDatabase`, `PhysicalBridge`, and `PhysicalConnection` as `internal`, exposing `IDatabase` / `IServer` / `IConnectionMultiplexer`.
- **Ban ambient global state (wall-clock time, randomness) inside core logic.**
  - NodaTime injects `IClock` (production uses `sealed SystemClock.Instance`, tests inject `FakeClock`).
  - Polly injects `TimeProvider` and `Randomizer` and enforces the rule at build time via `BannedSymbols.txt` (banning `DateTime.Now`, `DateTime.Today`, `DateTimeOffset.Now`, and implicit `DateTime`-to-`DateTimeOffset` casts).
- **Separate test helpers from production assemblies.**
  - Keep test doubles (`FakeClock` in `NodaTime.Testing`, `Polly.Testing`) in dedicated `.Testing` packages and expose internal constructors/helpers to test and benchmark assemblies selectively via `InternalsVisibleTo`.
