---
name: idiomatic-dotnet
description: "Design, implement, refactor, review, and quantitatively audit .NET and C# codebases using enduring CLR principles and empirical benchmarks extracted from NodaTime, Serilog, Polly, and StackExchange.Redis. Use when designing .NET libraries/services, reviewing C# PRs, diagnosing async/allocation/API issues, or running automated codebase health audits."
metadata:
  version: "1.0.0"
  tags: "dotnet, csharp, architecture, code-review, performance"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Idiomatic .NET Engineering

Apply timeless, version-agnostic C# and CLR design discipline calibrated against four pre-AI OSS references (**1,372 production files / 114,515 SLOC** across `nodatime`, `serilog`, `Polly`, and `StackExchange.Redis`).

## When to use

- Designing new .NET libraries, domain models, public APIs, or concurrency/I/O components.
- Reviewing C# pull requests or refactoring existing assemblies for maintainability, safety, and allocation efficiency.
- Auditing any .NET repository quantitatively against empirical corpus benchmarks.

## Workflow

### A. Quantitative repository audit
1. Run the zero-dependency auditor from the skill directory:
   - `bun <skill-dir>/scripts/audit-dotnet.mjs <target-repo-path>` (or `node <skill-dir>/scripts/audit-dotnet.mjs <target-repo-path>`, add `--json` for machine output or `--strict` in CI).
2. Review `[FLAG]` and `[WARN]` findings first: inspect `async void` occurrences, unguarded sync-over-async locations, method/interface outliers, missing public XML docs, and test-to-source SLOC ratio.
3. Interpret `catch (Exception)` and sync-bridge hits by architectural layer: pure domain code should be near `0/1k SLOC`, whereas transport, resilience, and logging boundaries legitimately isolate failures when they log, wrap, or fault cleanly.

### B. Designing, implementing, or reviewing C# code
1. **Model types by value vs identity**: Use `readonly struct` with valid `default` state and `IEquatable<T>` for immutable value concepts; keep reference types `sealed` by default unless explicitly designed as an `abstract` inheritance root.
2. **Keep contracts minimal**: Target 1–3 members per interface (or an `abstract` base class for evolving extension points). Expose interfaces/facades publicly and keep heavy machinery `internal sealed`.
3. **Keep methods focused**: Target `<= 20` body SLOC (`92.2%` of corpus methods are `<= 20` SLOC; p90 is `18`). Extract helpers rather than mixing parsing, I/O, and policy in one method.
4. **Enforce async & cancellation safety**: Never write `async void`. Accept `CancellationToken` (directly or via explicit execution context) when cancellation can be honored safely, pass `ConfigureAwait(false)` (or a caller-controlled continuation flag) in libraries, and never block with `.Result`/`.Wait()`/`.GetAwaiter().GetResult()` outside guarded `IsCompletedSuccessfully` fast paths or documented teardown boundaries.
5. **Control allocations & lifetimes**: Use `ValueTask<T>` where sync completion dominates, pass state parameters or generic overloads to eliminate closure/`params object[]` boxing, stream to `TextWriter`/buffers instead of temporary strings, implement `IDisposable`/`IAsyncDisposable`, and scope resources with `using`/`await using`.
6. **Fail fast at boundaries, isolate errors deliberately**: Validate public inputs eagerly (`ArgumentNullException`, `ArgumentOutOfRangeException`, `ArgumentException` with `nameof(...)`). Return outcomes or let specific exceptions propagate inside domain code; reserve `catch (Exception)` for explicit isolation boundaries that report or wrap failures.
7. **Shift invariants to the build & tests**: Enable warnings-as-errors, nullable annotations, XML doc generation (`>= 95%` on externally visible types/members), and public API compatibility checks. Inject clock/randomness abstractions so tests are deterministic with zero `Thread.Sleep` or real wall-clock dependencies.

## Empirical Target Thresholds

| Metric | 4-Repo Corpus Baseline | Audit Target |
| --- | --- | --- |
| Test-to-source SLOC ratio | `1.39x` (`0.91x–2.98x`) | `>= 0.9x` (ideal `1.0x–2.0x`) |
| Method body SLOC (med / p90 / `>50`) | `4` / `18` / `1.4%` | med `<= 8`, p90 `<= 22`, `>50` `<= 3%` |
| Interface cohesion (med / `<=3` members) | `1` / `73.6%` | med `<= 3`, `>= 60%` with `<= 3` |
| `sealed` concrete classes | `68.8%` (`76–93%` modern cores) | `>= 65%` |
| `readonly` structs | `85.3%` (`95–100%` NodaTime/Polly.Core) | `>= 80%` |
| Public XML doc coverage | `98.7%` types / `98.0%` methods | `>= 95%` |
| `async void` methods | `0` | `0` |
| Sync-over-async flags | `0.21 / 1k SLOC` | `<= 0.25 / 1k SLOC` (guarded only) |
| Static `ConfigureAwait(false)` share | `100%` (`60 / 60`) | `>= 95%` |

## Supporting material

- **Type & module architecture**: Read [`references/architecture-and-type-design.md`](references/architecture-and-type-design.md) when designing domain models, interfaces, class hierarchies, or assembly boundaries.
- **Async, memory & disposal**: Read [`references/async-performance-and-resources.md`](references/async-performance-and-resources.md) when reviewing concurrency, `ValueTask`, hot-path allocations, pooling, thread safety, or `IDisposable`.
- **Errors, APIs & testing**: Read [`references/errors-apis-and-testing.md`](references/errors-apis-and-testing.md) for guard clauses, exception boundaries, public API evolvability, XML docs, testing patterns, and anti-patterns.
- **Empirical benchmark breakdown**: Read [`references/corpus-metrics.md`](references/corpus-metrics.md) and [`references/metrics.json`](references/metrics.json) for full per-repo distributions and JSON thresholds.
- **Review template**: Copy [`templates/design-review-checklist.md`](templates/design-review-checklist.md) for PR or architecture design reviews.
- **Audit CLI**: Run [`scripts/audit-dotnet.mjs`](scripts/audit-dotnet.mjs) via `bun` or `node` on any C#/.NET repository.
