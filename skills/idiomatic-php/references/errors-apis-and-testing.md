# Errors, APIs, Static Analysis, and Testing

Version-agnostic discipline for domain exceptions, error boundaries, static-analysis contracts, deterministic testing, and review anti-patterns observed across PHPUnit, PHPStan, Symfony, and Laravel.

## 1. Domain Exception Hierarchies & Marker Interfaces

- **Define narrow, domain-specific exception hierarchies instead of throwing generic `\Exception`.**
  - The 4-repo corpus defines **729** custom `*Exception` / `*Error` classes and **9,514** explicit throws (**11.92 / 1k SLOC**).
  - **Component marker-interface pattern (Symfony)**: Define a component-level marker interface extending `\Throwable` (e.g., `ExceptionInterface`), then attach domain subtypes implementing it (`ClientExceptionInterface`, `TransportExceptionInterface`, `DecodingExceptionInterface` in `Symfony\Contracts\HttpClient`; `BadRequestException` in `HttpFoundation`). Callers can catch a single component family cleanly without swallowing unrelated system errors.
  - **Explicit impossible-state errors (PHPStan)**: `PHPStan\ShouldNotHappenException` marks unreachable invariant violations loudly instead of returning `null` or corrupting downstream state.
  - **Fail-fast accessor guards (PHPUnit)**: Pair query predicates with throwing accessors (`hasPrevious(): bool` + `@phpstan-assert-if-true !null $this->previous`, paired with `previous(): self` throwing `NoPreviousThrowableException` on `PHPUnit\Event\Code\Throwable`).

## 2. Specific Catches vs Isolation Boundaries

- **Catch specific exception types inside domain code; reserve `catch (\Throwable)` for outer isolation boundaries.**
  - **73.7%** of all `2,288` `catch` blocks across the corpus target specific exception types (**82.4%** in PHPStan, **78.0%** in Symfony, **65.5%** in PHPUnit).
  - Global `catch (\Throwable | \Exception)` averages **0.75 / 1k SLOC** (**0.16 / 1k** in PHPStan, **0.79 / 1k** in PHPUnit, **1.01 / 1k** in Symfony, **1.16 / 1k** in Laravel) and is strictly confined to execution/framework isolation boundaries:
    - **HTTP kernel (`Symfony\Component\HttpKernel\HttpKernel::handle()`)**: Catches `\Throwable`, immediately re-throws `\Error` unless configured to handle all throwables, translates `RequestExceptionInterface` into HTTP 400 (`BadRequestHttpException`), and delegates formatting.
    - **Event dispatcher (`PHPUnit\Event\DirectDispatcher::dispatch()`)**: Wraps subscriber/tracer calls in `catch (Throwable $t)`, warns only if the throwable originated from a third-party file outside PHPUnit, and re-throws internal PHPUnit failures unchanged.
    - **Static analyzer / queue / transaction runners**: `PHPStan\Analyser\Analyser` and `ResultCacheManager`, Laravel `Batch` / `DatabaseLock` / `Gate`, and Symfony `DoctrineDbalTransactionMiddleware` isolate failures to report diagnostics, roll back transactions, or release locks — never silently swallowing exceptions.
- **Avoid `@` error suppression outside legacy C-extension APIs — and always check the return value.**
  - `@` density averages **0.69 / 1k SLOC** (`0.23` Laravel, `0.56` PHPStan, `0.57` PHPUnit, `0.99` Symfony). When unavoidable (e.g., `@preg_match()` or `@unlink()` emitting `E_WARNING` alongside a `false` return), immediately check `=== false` and throw a contextual domain exception (`preg_last_error_msg()` in `PHPUnit\Framework\Constraint\String\RegularExpression`).

## 3. Public API Contracts & Static-Analysis Rigor

- **Guarantee 100% contract completeness on every public method and type.**
  - **97.3%** of all `45,242` public methods across the corpus declare a complete contract (`100.0%` PHPUnit, `99.9%` Laravel, `99.5%` PHPStan, `93.3%` Symfony) via one of two disciplined styles:
    1. **Native types + precision generics/shapes (PHPUnit, PHPStan, Symfony)**: Put native types on every parameter (`90.8%–100%`), return (`98.9%–100%`), and property (`98.5%–99.5%`); omit redundant `@param int $x` docblocks (`21.0%` method PHPDoc in PHPStan), and write PHPDoc specifically for generics (`@template`, `@implements`), non-trivial shapes (`list<T>`, `non-empty-string`, `positive-int`, `class-string`), type narrowing (`@phpstan-assert-if-true`), `@throws`, and `@internal` / `@api` BC boundaries.
    2. **Comprehensive PHPDoc contracts where BC limits native hints (Laravel)**: `99.8%` public method PHPDoc and `100.0%` interface method PHPDoc carrying `@template`, `@param`, `@return`, and `@throws` verified by static analysis (`types/` suite).
- **Document interfaces and API stability promises thoroughly.**
  - Interface methods achieve **85.6%** PHPDoc in Symfony and **100.0%** in Laravel.
  - Mark internal machinery explicitly with `@internal` (**2,706** annotations across the corpus; **1,271** in PHPUnit, **1,027** in Symfony) and signal backward-compatibility boundaries cleanly (e.g., PHPUnit `@no-named-arguments` and `@immutable`; PHPStan `@api` vs `@api-do-not-implement`).
- **Enforce invariants automatically in CI.**
  - Run maximum-strictness static analysis (`phpstan.neon` level 10 + strict rules in PHPUnit, strict coding standards in PHPStan, dedicated `types/` tests in Laravel, `psalm.xml` + `phpstan.dist.neon` in Symfony) rather than relying on manual review.

## 4. High-Coverage, Deterministic Testing

- **Test production code at parity or above.**
  - Corpus aggregate test-to-production SLOC ratio is **1.30x** (`1,041,207` test SLOC across `6,368` `.php` test files vs `797,982` production SLOC): **1.77x** Laravel, **1.70x** Symfony, **1.15x** PHPUnit (plus **2,148** `.phpt` end-to-end tests), and **0.55x** PHPStan (plus **6,282** static-analysis fixture files).
- **Eliminate time, network, and global-state flakiness.**
  - Inject an explicit clock interface (`Psr\Clock\ClockInterface` / `Symfony\Component\Clock\MockClock`) instead of calling `time()` or `sleep()` directly, so time advancement (`$clock->sleep(5)`, `$clock->modify('+1 hour')`) is instant and deterministic.
  - Design reusable contract test suites alongside interfaces (`Symfony\Contracts\HttpClient\Test\HttpClientTestCase`) so every implementation passes identical behavioral invariants.
  - Test failure paths, boundary conditions, serialization/reset lifecycles, and type-level assertions explicitly; keep test fixtures isolated under dedicated fixture directories (`_files/`, `Fixtures/`, `data/`).

## 5. Anti-Patterns to Reject in Code Review

| Anti-pattern | Failure mode | Idiomatic alternative |
| --- | --- | --- |
| Missing `declare(strict_types=1)` in new code | Silent string/int/bool coercion bugs across call boundaries | Add `declare(strict_types=1);` and explicit scalar/union types |
| Bare `@` suppression without error check | Masks filesystem, regex, or I/O failures silently | Avoid `@`; where legacy C functions require it, check `=== false` and throw with diagnostic message |
| Broad `catch (\Throwable)` / `catch (\Exception)` inside domain services | Hides logic bugs and `TypeError`/`Error` defects | Catch specific domain exceptions; restrict `\Throwable` catches to HTTP/CLI/worker/dispatcher edges |
| `global $var`, `extract()`, `eval()`, backticks | Unbounded coupling, variable injection, opcode cache defeat | Constructor DI, explicit array keys/destructuring, declarative code |
| Direct `$_GET`/`$_SERVER`/`time()` inside services | Untestable business logic coupled to SAPI globals & wall clock | Wrap HTTP input in `Request`, inject `ClockInterface` & typed config DTOs |
| Unsealed concrete classes with mutable public properties | Fragile subclassing breaks hidden state invariants | Mark concrete classes `final` (`readonly` for value objects) and expose narrow behavior methods |
| Passing bare `Generator` to reusable lazy APIs | Runtime crash on second iteration (`Cannot traverse an already closed generator`) | Accept `Closure(): Generator` or `iterable` with explicit single-pass contract |
| Swallowing internal errors vs third-party plugin errors | Core framework bugs masquerade as harmless warnings | Re-throw internal `\Error`/exceptions; isolate only explicitly bounded third-party/user extensions |
