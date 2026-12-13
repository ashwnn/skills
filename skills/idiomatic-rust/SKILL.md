---
name: idiomatic-rust
description: "Write, design, refactor, or review Rust crates and applications using empirically grounded ownership, type-system, modularity, concurrency, error-handling, and safety-encapsulation principles distilled from ripgrep, Tokio, Serde, and Hyper. Use when designing a crate or workspace, reviewing a Rust PR, untangling ownership or async boundaries, or auditing `unsafe`, `.unwrap()`, and public API surface."
metadata:
  version: "1.0.0"
  tags: "rust, architecture, code-review, systems"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# When to use

Use this skill when designing a new Rust crate/workspace, refactoring complex ownership or async boundaries, auditing `unsafe` blocks, establishing API error and visibility contracts, or reviewing Rust code for idiomatic quality.

# Core Decision Rules

Apply these version-agnostic principles grounded in empirical analysis of **1,229 `.rs` files (109,469 production SLOC)** across `ripgrep`, `Tokio`, `Serde`, and `Hyper`:

1. **Keep crates modular and library-first.** Put domain algorithms and invariants in cohesive library crates; keep binary entry points (`main.rs`) as thin argument/wiring coordinators. Split compile-heavy proc-macro crates from core trait crates so downstream crates compile in parallel, and default Cargo features to `[]` with strictly additive flags.
2. **Minimize public surface (`pub(crate)` by default).** Half (**50.0%**) of all `pub` items in the reference corpus use restricted visibility (`pub(crate)`, `pub(super)`). Enable `#![warn(unreachable_pub)]` and `#![deny(missing_docs)]` (or `warn`) at crate roots; exported items achieve **96.0%** doc coverage.
3. **Make invalid states unrepresentable.** Parse untrusted input once into validated domain types (`LowArgs` -> `HiArgs`). Wrap constrained primitives in private-field newtypes/capability tokens (`MmapChoice`). Replace boolean flag combinations with sum-type `enum`s or type-state transitions.
4. **Keep functions tiny and traits sharp.** Across 9,047 production functions, median length is **5 lines** (p90: **21**, p95: **35**). Across 106 traits, median method count is **1** (52.8% have 0–1 method). Put convenience helpers in `*Ext` extension traits with defaults, use associated types for canonical outputs, and seal public traits whose methods may evolve.
5. **Borrow at boundaries; justify every `.clone()`.** Public functions prefer `&str` over `String` (**43:1**) and `&[T]` over `Vec<T>` (**12.9:1**), using `impl AsRef<...>` only at ergonomic entry points that delegate to monomorphic helpers. Production `.clone()` stays around **4.1 / KLOC** — prefer subfield borrows, `Cow`, `mem::take`, or explicit `Arc::clone(&x)`.
6. **Eliminate blind `.unwrap()` in library code.** Production code averages **2.06 `.unwrap()`/KLOC** (**0.00** in Hyper) versus **56.38 `.unwrap()`/`.expect()`/KLOC** in tests. Return `Result<T, Error>` with `?`, reserve `.expect("reason")` for statically proven invariants, and wrap internal error variants behind opaque or `#[non_exhaustive]` error types.
7. **Isolate `unsafe` behind sound abstractions.** Keep `unsafe` in small private modules (`0.11–0.16 / KLOC` outside runtime/FFI cores). Enforce `#![deny(unsafe_op_in_unsafe_fn)]`, document caller obligations under `# Safety`, and prove every `unsafe { ... }` invariant with an adjacent `// SAFETY:` comment.
8. **Respect async & structured concurrency boundaries.** Never hold synchronous `MutexGuard`s across `.await`, bound spawned task lifetimes with structured scopes (`JoinSet`), document cancel safety across `.await`, and isolate atomics/raw primitives for deterministic concurrency testing.
9. **Test to near-parity with production code.** Maintain layered coverage (`#[cfg(test)]` unit tests, public-API `tests/*.rs`, runnable doc-tests, plus UI/compile-fail or fuzz tests for complex invariants). The corpus averages **0.87 test-to-prod SLOC**.

# Workflow

1. **Clarify crate role**: Identify whether the target is a **library crate** (zero panics, SemVer-safe opaque errors, lean default features, strict `pub` docs) or an **application binary** (thin CLI/runtime wrapper adding contextual error reporting and graceful exit).
2. **Audit structure & metrics** (for existing repos): Run the audit script to measure function sizes, trait sizes, `pub` docs, `pub(crate)` ratio, `.unwrap()`/`.clone()` density, and `// SAFETY:` coverage:
   ```bash
   bun <skill-dir>/scripts/audit-rust.mjs /path/to/rust-repo
   ```
   Pass `--json` for structured metrics or `--strict` to fail on benchmark warnings.
3. **Review or refactor against the checklist**: Walk through [`templates/design-review-checklist.md`](templates/design-review-checklist.md) and apply targeted fixes from the reference guides below.

# Empirical Benchmark Targets

| Signal | Corpus Combined | Target Threshold |
| --- | ---: | --- |
| Function span lines (median / p90 / p95) | 5 / 21 / 35 | `<= 12 / <= 30 / <= 50` |
| Trait methods (median / p90) | 1 / 7 | `<= 3 / <= 10` |
| Doc coverage on exported `pub` items | 96.0% | `>= 90%` |
| Restricted `pub(...)` share of all `pub` | 50.0% | `>= 30%` |
| Prod `.unwrap()` / `.clone()` per KLOC | 2.06 / 4.12 | `<= 3.0` (`0` libs) / `<= 8.0` |
| `// SAFETY:` comments on `unsafe {}` | 100% (`ripgrep`, `hyper` core) | `100%` |
| Test-to-production SLOC ratio | 0.87 | `>= 0.60` |

# Supporting Material

Read the focused reference guides on demand:

- [`references/architecture-and-types.md`](references/architecture-and-types.md): Workspace modularity, feature flags, parse-don't-validate, newtypes/type-state, trait coherence, sealed traits, and API evolvability.
- [`references/ownership-concurrency-and-unsafe.md`](references/ownership-concurrency-and-unsafe.md): Borrowing vs cloning, lifetime ergonomics, zero-copy `'de` & HRTBs, structured concurrency & cancel safety, and `unsafe` soundness proofs.
- [`references/errors-apis-and-testing.md`](references/errors-apis-and-testing.md): Library vs binary errors, crate-root compiler lints, layered testing (unit, integration, doc-tests, UI/compile-fail, fuzz/loom), and anti-patterns.
- [`references/corpus-metrics.md`](references/corpus-metrics.md) and [`references/metrics.json`](references/metrics.json): Detailed empirical benchmark breakdown across `ripgrep`, `Tokio`, `Serde`, and `Hyper`.
- [`templates/design-review-checklist.md`](templates/design-review-checklist.md): Actionable checklist for PR and architecture reviews.
