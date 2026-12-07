# Empirical Corpus Metrics (Pre-AI Exemplary PHP Repositories)

Quantitative measurements collected via full-lexer structural analysis across non-generated, non-fixture `.php` files in four long-lived, pre-AI PHP repositories. Every number below is reproduced directly in [`metrics.json`](./metrics.json).

## Corpus Scope & Test Coverage

| Repository | Founded | Domain Archetype | Prod Files | Prod SLOC | Test Files | Test SLOC | Test:Prod SLOC |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| `phpunit` | 2004 | Testing framework & event/value model | 1,472 | 89,404 | 897 (+2,148 `.phpt`) | 102,506 | **1.15x** |
| `phpstan-src` | 2016 | Static analyzer & type inference engine | 2,204 | 237,820 | 882 (+6,282 fixtures) | 130,622 | **0.55x** |
| `symfony` | 2010 | Decoupled components & PSR contracts | 4,964 | 340,464 | 3,546 (+90 `.phpt`) | 577,515 | **1.70x** |
| `laravel-framework` | 2011 | Expressive framework, container & ORM | 1,679 | 130,294 | 1,043 | 230,564 | **1.77x** |
| **4-Repo Aggregate** | — | — | **10,319** | **797,982** | **6,368** | **1,041,207** | **1.30x** |

- **Exclusions**: `.git/`, `vendor/`, `node_modules/`, `tmp/`, `cache/`, test fixture trees (`_files/`, `Fixtures/`, `tests/**/data/`, `nsrt/`, `notAutoloaded/`, `traits/`), generated CLDR/Unicode/parser tables (`Resources/data/`, `RegexParser.php`, `@generated` headers), templates (`*.blade.php`, `*.html.php`, `Resources/views/`), config/stubs, and standalone benchmark/e2e directories.

## Strictness, Immutability & Type Discipline

| Metric | PHPUnit | PHPStan | Symfony | Laravel | 4-Repo Corpus |
| --- | ---: | ---: | ---: | ---: | ---: |
| `declare(strict_types=1)` prod / test | **100.0%** / 100.0% | **100.0%** / 100.0% | 0.0% / 0.0% | 0.1% / 0.9% | **35.6%** / 28.1% |
| Native typed parameters | **100.0%** | **99.3%** | **90.8%** | 33.4% | **80.6%** |
| Native typed returns (eligible) | **100.0%** | **99.0%** | **98.9%** | 10.4% | **77.9%** |
| Native typed properties | **99.3%** | **99.5%** | **98.5%** | 14.2% | **85.7%** |
| `final` concrete classes | **99.7%** | **96.9%** | 39.8% | 0.2% | **56.3%** |
| `readonly` classes / `readonly` props | **67.5%** / 9.7% | 0.0% / 2.3% | 0.0% / **18.2%** | 0.0% / 0.8% | **10.0%** / 9.8% |
| Promoted constructor properties | 0 | **3,558** | **4,273** | 405 | **8,236** |

**Key insights**:
- **Strict libraries vs BC frameworks**: PHPUnit and PHPStan enforce `declare(strict_types=1)` on **100%** of production and test files, native types on **99.0%–100%** of signatures, and `final` on **96.9%–99.7%** of concrete classes. Symfony omits `declare(strict_types=1)` to preserve boundary coercion compatibility while still enforcing **98.9%** native return types and **98.5%** typed properties; Laravel keeps open inheritance (`0.2%` final) and loose native signatures (`33.4%` params) while enforcing **99.8%** PHPDoc contracts.

## Method, Type, and Interface Cohesion

| Metric | PHPUnit | PHPStan | Symfony | Laravel | 4-Repo Corpus |
| --- | ---: | ---: | ---: | ---: | ---: |
| Implemented prod methods | 7,077 | 15,430 | 22,798 | 13,528 | **58,833** |
| Method body SLOC (med / p75) | 1 / 7 | 1 / 8 | 3 / 10 | 2 / 6 | **2 / 8** |
| Method body SLOC (p90 / p95) | 15 / 25 | 24 / 41 | 22 / 34 | 12 / 17 | **19 / 31** |
| Methods `<= 20` / `> 50` body SLOC | 93.5% / 1.4% | 88.3% / 3.7% | 88.8% / 2.5% | 96.6% / 0.3% | **91.0% / 2.2%** |
| Type SLOC (median / p90) | 17 / 94 | 38 / 197 | 27 / 149 | 24 / 168 | **28 / 158** |
| Production interfaces | 154 | 145 | 585 | 177 | **1,061** |
| Interface methods (med / p90) | 1 / 2 | 2 / 9 | 1 / 5 | 2 / 11 | **1 / 6** |
| Interfaces `<= 3` methods | **96.1%** | 79.3% | **83.4%** | 69.5% | **82.4%** |

**Key insight**: Across **58,833** production methods, **91.0%** are `<= 20` body SLOC (median **2**, p90 **19**), and **82.4%** of all **1,061** interfaces declare **0–3 methods** (median **1**). Wide interfaces (`Type` 157, `Enumerable` 150, `Emitter` 98) are strictly exceptional algebraic lattices, collection traits, or `@internal` event catalogs.

## OOP Hygiene, Error Handling, and Contracts

| Metric | PHPUnit | PHPStan | Symfony | Laravel | 4-Repo Corpus |
| --- | ---: | ---: | ---: | ---: | ---: |
| PSR-4 file/type cohesion | **99.9%** | **99.8%** | **98.4%** | **99.1%** | **99.1%** |
| Typed-dep constructors | 55.8% | **78.5%** | 63.2% | 45.2% | **63.3%** |
| Static class method share | 12.8% | **7.6%** | 9.2% | 8.2% | **9.0%** |
| Trait uses per 1k SLOC (% cls) | **0.04** (0.3%) | 1.55 (4.1%) | 1.22 (6.1%) | 4.42 (23.9%) | **1.71** (7.4%) |
| Public contract complete (native or doc) | **100.0%** | **99.5%** | 93.3% | **99.9%** | **97.3%** |
| Public method / iface PHPDoc | 58.9% / 37.5% | 21.0% / 47.6% | 34.6% / **85.6%** | **99.8%** / **100.0%** | 47.6% / **77.1%** |
| Specific catches (% of catches) | 65.5% | **82.4%** | **78.0%** | 51.8% | **73.7%** |
| Global catch-all per 1k SLOC | 0.79 | **0.16** | 1.01 | 1.16 | **0.75** |
| `@` suppression per 1k SLOC | 0.57 | 0.56 | 0.99 | **0.23** | **0.69** |
| `eval` / `extract` / `global` / `` `` `` | 3 / 0 / 0 / 0 | **0 / 0 / 0 / 0** | 6 / 1 / 1 / 0 | 1 / 4 / 0 / 0 | **10 / 5 / 1 / 0** |

## Target Thresholds (`audit-php.mjs`)

| Dimension | Healthy Target | Review / Flag Trigger |
| --- | --- | --- |
| Test-to-source SLOC ratio | `>= 0.8x` (ideal `1.0x–1.8x`) | `< 0.8x` (`< 0.5x` flag) |
| Method body SLOC | med `<= 6`, p90 `<= 24`, `>50 <= 4%` | p90 `> 35` or `>50 > 7%` flag |
| Interface cohesion | med `<= 3`, `>= 65%` with `<= 3` | med `> 5` or `< 50%` small flag |
| PSR-4 file/type cohesion | `>= 95%` | `< 95%` (`< 80%` flag) |
| Public contract completeness | `>= 90%` (native types or PHPDoc) | `< 90%` (`< 75%` flag) |
| `declare(strict_types=1)` | `>= 95%` (greenfield libraries) | `< 95%` warning (verify BC policy) |
| Native typing (params / ret / prop) | `>= 80% / >= 80% / >= 85%` | `< 30%` without `>= 80%` PHPDoc flag |
| `final` concrete classes | `>= 80%` (strict libraries) | `< 80%` warning (verify BC/framework policy) |
| Specific catches / global catch-all | `>= 60%` specific; `<= 1.5/1k` catch-all | `> 3.0/1k` catch-all flag |
| `@` error-suppression & hazards | `@ <= 1.0/1k`; `0` `eval`/`extract`/`global`/backticks | `@ > 2.5/1k` or hazard rate `> 0.05/1k` flag |
