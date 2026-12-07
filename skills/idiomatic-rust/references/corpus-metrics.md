# Empirical Corpus Metrics

Quantitative measurements across four foundational Rust codebases: **ripgrep** (CLI & multi-crate library workspace), **Tokio** (async runtime & synchronization primitives), **Serde** (traits, zero-copy deserialization, `no_std`, proc-macro derive), and **Hyper** (HTTP/1 & HTTP/2 protocol state machines).

## Methodology

Metrics were extracted with a token-aware Rust scanner that distinguishes:

- **Production code**: source outside test/bench/example/fuzz directories and outside inline `#[cfg(test)]`, `#[cfg(loom)]`, and `#[test]` items.
- **Test code**: `tests/`, `tests-integration/`, `tests-build/`, `test_suite/`, `*_test(s).rs`, `testutil.rs`, mock files, and inline `#[cfg(test)]` modules/functions.
- **UI / compile-fail tests**: counted for test file inventory, excluded from production AST metrics.
- **Exported public items vs internal `pub`**: separates truly public API items (`pub fn`, `pub struct`, `pub enum`, `pub trait`, `pub type`, `pub mod`, `pub const`, `pub static`) from `pub(crate)`/`pub(super)` items and internal crates/modules (`proc-macro` internals, `private/`, C-FFI bindings, binary internals).

Machine-readable numbers and audit thresholds live in [`metrics.json`](metrics.json).

## Corpus Summary (1,229 `.rs` files, 109,469 production SLOC)

| Metric | ripgrep | Tokio | Serde | Hyper | Combined | Target Threshold |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Total `.rs` files | 105 | 816 | 208 | 100 | **1,229** | — |
| Production SLOC | 24,268 | 53,858 | 18,968 | 12,375 | **109,469** | — |
| Test SLOC | 17,399 | 51,222 | 14,246 | 12,629 | **95,496** | — |
| Test-to-prod SLOC ratio | 0.72 | 0.95 | 0.75 | 1.02 | **0.87** | `>= 0.60` |
| `#[test]` functions | 124 | 2,181 | 414 | 147 | **2,866** | — |
| Prod functions | 2,224 | 4,827 | 1,162 | 834 | **9,047** | — |
| Fn span lines (median / p90 / p95) | 4 / 22 / 36 | 5 / 20 / 30 | 6 / 25 / 43 | 5 / 25 / 41 | **5 / 21 / 35** | `<= 12 / 30 / 50` |
| Fn code lines (median / p90 / p95) | 3 / 19 / 31 | 4 / 15 / 22 | 4 / 20 / 35 | 5 / 20 / 33 | **4 / 17 / 27** | — |
| Trait methods (median / p90 / p95) | 5 / 25 / 25 | 1 / 5 / 7 | 2 / 29 / 33 | 1 / 5 / 5 | **1 / 7 / 12** | `<= 3 / 10 / —` |
| Doc coverage on exported `pub` (%) | 99.4% | 97.1% | 74.6% | 83.9% | **96.0%** | `>= 90%` |
| Restricted `pub(...)` share of all `pub` | 45.8% | 51.1% | 10.6% | 66.0% | **50.0%** | `>= 30%` |
| Prod `unsafe {}` blocks / KLOC | 0.16 | 13.02 | 0.11 | 2.83 | **6.78** | `<= 5.0` (non-runtime) |
| `// SAFETY:` coverage on `unsafe {}` | 100.0% | 42.2% | 50.0% | 51.4% (100% core) | **43.0%** | `100%` for new code |
| Prod `.unwrap()` / KLOC | 2.93 | 2.56 | 0.84 | 0.00 | **2.06** | `<= 3.0` (`0` in libs) |
| Prod `.unwrap()` + `.expect()` / KLOC | 3.38 | 4.16 | 1.05 | 4.28 | **3.46** | `<= 5.0` |
| Prod `panic!()` / KLOC | 0.12 | 1.80 | 0.16 | 0.57 | **1.00** | `<= 2.0` |
| Prod `.clone()` / KLOC | 5.32 | 4.03 | 3.74 | 2.75 | **4.12** | `<= 8.0` |
| Test `.unwrap()` + `.expect()` / KLOC | 64.08 | 59.35 | 3.65 | 93.20 | **56.38** | — |

## Key Empirical Takeaways

1. **Functions stay tiny and composable.** Across 9,047 production functions, half are `<= 5` lines long (4 code lines), 90% are `<= 21` lines, and 95% are `<= 35` lines.
2. **Traits stay focused.** Out of 106 traits, the median method count is **1**, and **52.8%** (56 of 106) have 0 or 1 method. The rare large traits (`Serializer` with 35, `Deserializer` with 33, `Visitor` with 29, `Matcher` with 25, `StreamExt` with 23) either model an entire data-model visitor protocol or provide default implementations for almost every method.
3. **Half of all visibility modifiers restrict exposure.** Exactly **50.0%** of all `pub` items use `pub(crate)`, `pub(super)`, or `pub(in ...)` — peaking at **66.0%** in Hyper — reflecting crate-root lints like `unreachable_pub` and strict API minimization.
4. **Exported APIs are heavily documented.** Exported public items achieve **96.0%** doc-comment coverage overall (**99.4%** in ripgrep, **97.1%** in Tokio), enforced via `#![deny(missing_docs)]` or `#![warn(missing_docs)]` at crate roots.
5. **Library code almost never unwraps blindly.** Production code averages **2.06 `.unwrap()`/KLOC** (and **0.00** in Hyper, where every invariant assertion uses `.expect("reason")`), compared to **56.38 `.unwrap()`/`.expect()`/KLOC** in tests — a **16.3×** contrast. In ripgrep, `grep`, `pcre2`, and `searcher` combine for 1 `.unwrap()` across thousands of lines, while `crates/core` (the CLI binary) accounts for 22.
6. **Borrowing vastly dominates public signatures.** Across all four codebases, public function parameters use `&str` over `String` **43:1** (43 vs 1), `&[T]` over `Vec<T>` **12.9:1** (90 vs 7), plus **61** generic `AsRef`/`Into` bounds. Production `.clone()` stays at **4.12 / KLOC**.
7. **`unsafe` is concentrated in systems primitives and zero-copy boundaries.** Application/parser code (`ripgrep` 0.16/KLOC, `serde` 0.11/KLOC) barely touches `unsafe`. Hyper's pure-Rust HTTP core contains only 18 `unsafe` blocks (outside C-FFI), **100%** carrying `// SAFETY:` comments, just like ripgrep (**100%**). Tokio concentrates 701 `unsafe` blocks inside synchronization, lock-free queues, and I/O drivers — legacy pre-lint blocks pull its corpus-wide `// SAFETY:` rate to 42.2%, while new synchronization primitives (`SetOnce`, `Notify`) maintain strict `// SAFETY:` justifications and `unsafe_op_in_unsafe_fn` denial.
8. **Testing approaches 1:1 parity with production code.** The combined test-to-production SLOC ratio is **0.87** (reaching **0.95** in Tokio and **1.02** in Hyper), augmented by compile-fail UI tests (`serde` 118, `tokio` 13), fuzz targets, and concurrency permutation models (`loom`).
