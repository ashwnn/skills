# PHP Design and Code Review Checklist

Use this checklist when designing a new PHP library/module or reviewing a pull request. Run `node <skill-dir>/scripts/audit-php.mjs` first when evaluating an entire repository.

## 1. Type Design, Strictness & Immutability
- [ ] New files declare `declare(strict_types=1);` (unless the repository intentionally maintains a scalar-coercive legacy BC boundary).
- [ ] Every file maps 1:1 to a single PSR-4 namespace and matching primary class/interface/trait/enum (`99.1%` corpus baseline), with zero top-level side effects.
- [ ] Concrete classes are `final` by default (`96.9%–99.7%` in strict libraries) unless explicitly designed as an `abstract` inheritance root or framework extension point.
- [ ] Value objects, DTOs, events, and results are immutable (`readonly` classes/properties, defensive cloning or `with*` clones, constructor invariant validation).
- [ ] Parameters, non-constructor returns, and properties carry explicit native types (or full PHPDoc + static-analysis contracts where BC prevents native hints), avoiding `mixed`, loose `==`, `empty()`, `compact()`, and `extract()`.

## 2. Interfaces, Dependencies & Boundaries
- [ ] Interfaces are narrow and single-purpose (target `1–3` methods, median `1`, `82.4% <= 3`); wide interfaces are explicitly annotated (`@internal` or `@api-do-not-implement`) or split by role.
- [ ] Collaborators are injected via typed constructor parameters (`>= 60%` constructor DI); static methods are reserved for pure named constructors/factories (`~9%` share).
- [ ] Traits are minimal orthogonal mixins, never substitutes for collaborator injection or hidden shared mutable state.
- [ ] Zero `global $var`, `eval()`, `extract()`, or backtick shell execution in domain code; SAPI superglobals (`$_GET`, `$_POST`, `$_SERVER`, `$_ENV`) stay strictly at HTTP/CLI/env adapter boundaries.

## 3. Methods, Streaming & Lifecycles
- [ ] Methods stay short and single-concern (target median `<= 6` body SLOC, p90 `<= 24` SLOC); long methods (`> 40–50` SLOC) are flat linear mappers/parsers rather than tangled logic.
- [ ] Large streams use `iterable` / lazy chunking; reusable lazy pipelines accept generator factories (`Closure(): Generator`), never already-instantiated bare `Generator` objects.
- [ ] Long-lived closures that do not reference object state use `static fn` / `static function` to avoid retaining enclosing object graphs.
- [ ] Stateful request/worker stacks and resource cleanup are bracketed in `try { ... } finally { ... }`, and stateful services running in worker loops implement a deterministic `reset()` hook.

## 4. Error Handling, Contracts & Testing
- [ ] Domain failures throw narrow, domain-specific exception classes or marker-interface subtypes instead of generic `\Exception`.
- [ ] `catch` blocks target specific exceptions (`>= 60%`); `catch (\Throwable)` appears only at HTTP, CLI, dispatcher, transaction, or worker isolation boundaries and always logs, wraps, or re-throws internal `\Error`s.
- [ ] `@` error suppression is absent outside legacy C-extension functions (`preg_match`, `unlink`), and every such call checks `=== false` and throws/handles explicitly.
- [ ] Public APIs carry complete contracts (native types + generics/shapes/`@throws`/`@internal` where needed), pass static analysis cleanly, inject deterministic clock/time abstractions instead of `time()`/`sleep()`, and maintain strong test-to-source SLOC coverage (target `>= 0.8x`).

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
