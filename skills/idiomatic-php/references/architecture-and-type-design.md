# Architecture and Type Design

Timeless, version-agnostic PHP design principles extracted from empirical inspection of PHPUnit, PHPStan, Symfony, and Laravel (**10,319 production files / 797,982 production SLOC**).

## 1. Cohesive PSR-4 File Layout & Decoupled Components

- **Keep one namespace and one matching primary type per file.**
  - Across the 4-repo corpus, **99.1%** of production files match `1 namespace + 1 primary type == filename` (**99.9%** PHPUnit, **99.8%** PHPStan, **99.1%** Laravel, **98.4%** Symfony). Zero multi-type production files exist in PHPUnit, PHPStan, or Laravel.
  - Keep declaration files strictly side-effect-free (do not mix class declarations with executable bootstrap statements or `echo`/HTTP output). Note Symfony's rare intentional `class_exists(...)` preloading hints at file headers are purely opcache preload declarations, not domain execution.
- **Depend on narrow shared contracts across component boundaries.**
  - Extract minimal contract packages (`Symfony\Contracts\*`, `Psr\*`, `Illuminate\Contracts\*`) so callers depend on interfaces rather than heavyweight frameworks (`Symfony\Component\HttpKernel\HttpKernel` depends on `EventDispatcherInterface` and `ControllerResolverInterface`, not a monolithic container).

## 2. Seal Concrete Classes by Default (`final` vs `abstract`)

- **Default every concrete class to `final` unless explicitly designed and tested for inheritance.**
  - **Invariant safety**: Unsealed concrete classes allow callers to subclass and override undocumented helper methods, breaking state invariants assumed by the parent class.
  - **Backward-compatibility optionality**: Removing `final` later is non-breaking; adding `final` to a previously shipped unsealed class is a breaking change.
  - **Empirical convergence**: PHPUnit seals **99.7%** (`1,244 / 1,248`) of concrete classes (enforced via static analysis with only 4 explicit exceptions in `phpstan.neon`) and PHPStan seals **96.9%** (`1,951 / 2,014`). Symfony seals **39.8%** (`1,577 / 3,967`) as modern components replace legacy extensible classes, while Laravel leaves classes open (**0.2%** final) specifically as a framework inheritance extension model.
- **When inheritance is intentional**, mark the root `abstract`, keep overridable hooks narrow and documented (`PHPUnit\Framework\TestCase`, `Symfony\Component\Uid\AbstractUid`), and mark concrete leaf implementations `final`.

## 3. Model Values as Immutable Objects

- **Represent data carriers, DTOs, events, and domain values as immutable objects.**
  - **PHPUnit**: **67.5%** (`874`) of classes are `readonly` (such as `PHPUnit\Event\Code\Throwable`), tagged `@immutable`, with private state exposed only via pure query methods.
  - **PHPStan**: Core type lattice and analysis results (`PHPStan\Type\AcceptsResult`, `PHPStan\Analyser\AnalyserResult`) expose `readonly` properties or private state, share flyweight singletons (`AcceptsResult::createYes()`), and cap unbounded diagnostics (`REASONS_LIMIT = 10`).
  - **Symfony**: Uses **1,581** `readonly` properties (**18.2%**) and returns defensive clones on clock/time objects (`MockClock::now()` returns `clone $this->now`; `withTimeZone()` mutates a clone and returns the new instance).
- **Avoid public mutable property bags in new code.** Where legacy public properties must be phased out without breaking callers immediately, emit deprecation warnings on mutation (e.g., `Symfony\Component\HttpFoundation\Request` intercepting direct writes to `$attributes`, `$request`, and `$query`).

## 4. Enforce Strict Types & Explicit Declarations

- **Adopt strict scalar typing (`declare(strict_types=1);`) on all greenfield libraries and applications.**
  - **100%** of production and test files in both PHPUnit (`1,472 / 1,472`) and PHPStan (`2,204 / 2,204`) enforce `declare(strict_types=1);`.
  - **Intentional framework exception**: Symfony (`0%`) and Laravel (`0.1%`) omit `declare(strict_types=1);` in library internals so user-land callers passing coerced scalar values across loose HTTP/config boundaries do not break backwards compatibility. Even without `strict_types=1`, Symfony maintains **90.8%** native parameter types, **98.9%** return types, and **98.5%** property types.
- **Declare native types on every parameter, return (outside constructors/destructors), and property.**
  - Strict core benchmarks: **99.3%–100%** parameter types, **99.0%–100%** return types, **99.3%–99.5%** property types.
  - Where legacy compatibility prevents native scalar hints (Laravel: **33.4%** native params, **10.4%** native returns), maintain **99.8%** PHPDoc `@param`/`@return` coverage and verify contracts with static analysis.
- **Ban ambiguous runtime coercion and dynamic variable injection.**
  - Prefer strict comparisons (`===`, `!==`) over loose comparisons (`==`, `!=`), explicit emptiness/type checks over `empty()`, and explicit array destructuring over `extract()` (**0** in PHPUnit and PHPStan; **5** total in `797,982` SLOC) and `compact()` (**0** in PHPUnit and PHPStan; **14** total).

## 5. Inject Dependencies via Constructors; Avoid Global State & Trait Overuse

- **Prefer constructor dependency injection over static calls or service locators.**
  - **63.3%** of constructors across the corpus receive typed object/interface dependencies (**78.5%** in PHPStan, **63.2%** in Symfony, **55.8%** in PHPUnit).
  - Only **9.0%** (`7.6%–12.8%`) of class methods are `static`, primarily reserved for named constructors/factories (`AcceptsResult::createFromBoolean()`, `Finder::create()`, `LazyCollection::make()`).
  - Even when a framework provides ergonomic static proxies (`Illuminate\Support\Facades\Facade`), back them with container-resolved instances so callers can swap test doubles (`Facade::shouldReceive()`, `Facade::swap()`).
- **Keep traits rare and narrow.**
  - Trait density is **0.04 / 1k SLOC** in PHPUnit (**0.3%** of classes), **1.22 / 1k** in Symfony (**6.1%**), and **1.55 / 1k** in PHPStan (**4.1%**). Even trait-heavy Laravel (`4.42 / 1k`, `23.9%` of classes) reserves traits for orthogonal mixins (`Conditionable`, `EnumeratesValues`, `Macroable`) rather than horizontal state sharing.
  - Prefer composition via injected collaborators over traits whenever behavior requires dependencies or internal state.
- **Eliminate `global` variables and isolate SAPI superglobals at the edge.**
  - Across **797,982 production SLOC**, `global $var` appears **once** (`0.001 / 1k SLOC`).
  - Superglobals (`$_GET`, `$_POST`, `$_SERVER`, `$_ENV`, `$_FILES`, `$GLOBALS`) stay confined to boundary adapters (`HttpFoundation\Request`, `Dotenv`, `Runtime`, `Console`, `Application` bootstrap, `PHPUnit\Util\GlobalState`), averaging **0.10 / 1k SLOC** in PHPStan and **0.62 / 1k SLOC** overall. Never read superglobals directly inside domain services.
