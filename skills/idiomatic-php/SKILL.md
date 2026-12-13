---
name: idiomatic-php
description: Design, implement, refactor, review, and quantitatively audit PHP codebases using timeless, version-agnostic OOP, type-safety, boundary-isolation, and testing principles distilled from PHPUnit, PHPStan, Symfony, and Laravel. Use when designing a PHP library or service, reviewing a PHP PR, tightening static-analysis levels, or auditing a PHP repository.
metadata:
  version: "1.0.0"
  tags: "php, architecture, code-review, static-analysis, testing"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Idiomatic PHP Engineering

Apply enduring, version-agnostic PHP design discipline calibrated against four pre-AI exemplary OSS repositories (**10,319 production files / 797,982 production SLOC** and **6,368 test files / 1,041,207 test SLOC** across `phpunit`, `phpstan-src`, `symfony`, and `laravel-framework`).

## When to use

- Designing new PHP libraries, domain models, decoupled components, service contracts, or framework integrations.
- Reviewing PHP pull requests or refactoring legacy codebases for strict typing, immutability, maintainability, and testability.
- Running automated quantitative health audits on any PHP repository against empirical corpus baselines.

## Workflow

### A. Quantitative repository audit
1. Run the zero-dependency auditor from the skill directory (works identically under `bun` and `node`):
   ```bash
   bun <skill-dir>/scripts/audit-php.mjs <target-repo-path>
   ```
   Pass `--json` for machine-readable metrics or `--strict` in CI to exit non-zero on `FLAG` findings.
2. Inspect `[FLAG]` and `[WARN]` items first: dynamic hazards (`eval`, `extract`, `global`, backticks), `@` error-suppression density, catch-all density, long methods, oversized interfaces, PSR-4 mismatches, and missing public contracts or tests.
3. Interpret `declare(strict_types=1)` and `final` percentages by architectural role: greenfield libraries and core domain services should match PHPUnit/PHPStan strictness (`>= 95%` strict types, `>= 80%` `final`), whereas frameworks maintaining legacy boundary coercion or open inheritance compensate with `>= 90%` contract completeness via PHPDoc + static analysis.

### B. Designing, implementing, or reviewing PHP code
1. **Enforce PSR-4 1:1 file cohesion**: Put one namespace and one matching primary type in every declaration file (`99.1%` across corpus), with zero top-level side effects.
2. **Seal concrete classes (`final`) and model values as immutable**: Default concrete classes to `final` (`99.7%` PHPUnit, `96.9%` PHPStan) unless designed as an explicit `abstract` inheritance root. Keep value objects, DTOs, and events `readonly`/immutable, validating invariants in constructors and cloning cleanly on `with*` updates.
3. **Make types and contracts unambiguous**: Enable `declare(strict_types=1);` (`100%` in PHPUnit/PHPStan) and declare native types on parameters, returns, and properties (`>= 90%–100%` in strict cores). Add PHPDoc generics/shapes (`@template`, `list<T>`, `non-empty-string`, `@throws`, `@internal`) whenever native hints cannot express the full invariant (`97.3%` public contract completeness across corpus).
4. **Keep interfaces and methods small**: Target `1–3` methods per interface (median `1`, `82.4% <= 3`) and short, single-concern methods (median `2` body SLOC, p90 `19`, `91.0% <= 20` SLOC). Split oversized interfaces or justify closed algebraic lattices/internal catalogs explicitly.
5. **Inject dependencies; reject ambient global state**: Pass collaborators via constructor injection (`63.3%` corpus, `78.5%` PHPStan). Keep traits narrow and rare (`0.04–1.55 / 1k` in strict cores). Never use `global $var`, `extract()`, `eval()`, or backtick execution; isolate superglobals (`$_GET`, `$_SERVER`, `$_ENV`) strictly at SAPI/HTTP/CLI adapter edges.
6. **Stream large workloads and bound lifecycles**: Use `iterable` and generator factories (`Closure(): Generator`, never bare single-pass `Generator` objects) for lazy pipelines. Keep services stateless or implement explicit reset hooks, and bracket resource/stack cleanup inside `try { ... } finally { ... }`.
7. **Throw domain exceptions; isolate `\Throwable` at outer boundaries**: Catch specific exceptions inside domain logic (`73.7%` of corpus catches; `82.4%` in PHPStan) and reserve `catch (\Throwable)` for HTTP/CLI/dispatcher/worker isolation boundaries (`0.75 / 1k SLOC`). Never use `@` without immediately checking `=== false` and throwing.
8. **Test deterministically at parity**: Inject abstract clocks instead of `time()`/`sleep()`, verify boundary errors and resource lifecycles, and target `>= 0.8x` test-to-source SLOC (`1.30x` corpus aggregate).

## Empirical Target Thresholds

| Metric | 4-Repo Corpus Baseline | Audit Target |
| --- | ---: | --- |
| Test-to-source SLOC ratio | `1.30x` (`0.55x–1.77x`) | `>= 0.8x` (ideal `1.0x–1.8x`) |
| Method body SLOC (med / p90 / `>50`) | `2` / `19` / `2.2%` | med `<= 6`, p90 `<= 24`, `>50` `<= 4%` |
| Interface cohesion (med / `<=3` methods) | `1` / `82.4%` | med `<= 3`, `>= 65%` with `<= 3` |
| PSR-4 file/type cohesion | `99.1%` (`98.4%–99.9%`) | `>= 95%` |
| Public contract completeness | `97.3%` (`93.3%–100.0%`) | `>= 90%` (native types or PHPDoc) |
| `declare(strict_types=1)` (greenfield) | `100%` PHPUnit/PHPStan (`35.6%` all) | `>= 95%` (greenfield libraries) |
| Native types (params / returns / props) | `80.6%` / `77.9%` / `85.7%` | `>= 80%` / `>= 80%` / `>= 85%` |
| `final` concrete classes | `96.9%–99.7%` core (`56.3%` all) | `>= 80%` (strict libraries) |
| Specific catches / global catch-all | `73.7%` / `0.75 / 1k SLOC` | `>= 60%` / `<= 1.5 / 1k SLOC` |
| `@` error-suppression density | `0.69 / 1k SLOC` | `<= 1.0 / 1k SLOC` (checked only) |
| `eval` / `extract` / `global` / backticks | `10` / `5` / `1` / `0` across `798k` SLOC | `0` / `0` / `0` / `0` |

## Supporting material

- **Type & module architecture**: Read [`references/architecture-and-type-design.md`](references/architecture-and-type-design.md) for PSR-4 cohesion, `final` classes, immutable value objects, strict typing, DI, and trait/global discipline.
- **Contracts, streaming & lifecycles**: Read [`references/contracts-boundaries-and-performance.md`](references/contracts-boundaries-and-performance.md) for narrow interfaces, small methods, generator factories, memory bounds, and worker resets.
- **Errors, APIs & testing**: Read [`references/errors-apis-and-testing.md`](references/errors-apis-and-testing.md) for exception hierarchies, isolation boundaries, static analysis contracts, deterministic tests, and review anti-patterns.
- **Empirical benchmark breakdown**: Read [`references/corpus-metrics.md`](references/corpus-metrics.md) and [`references/metrics.json`](references/metrics.json) for full per-repo distributions and JSON thresholds.
- **Review template**: Copy [`templates/design-review-checklist.md`](templates/design-review-checklist.md) for PR and architecture design reviews.
- **Audit CLI**: Run [`scripts/audit-php.mjs`](scripts/audit-php.mjs) via `bun` or `node` on any PHP repository.
