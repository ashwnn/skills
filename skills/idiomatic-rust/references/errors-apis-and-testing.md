# Error Handling, Compiler Guardrails, Testing, and Anti-Patterns

Verification, API hygiene, and error-handling practices drawn from `ripgrep`, `Tokio`, `Serde`, and `Hyper`.

## 1. Error Handling: Libraries vs Binaries

### Libraries: Structured, Opaque or Enumerated Errors Without Panics
- **Prefer zero `.unwrap()` in library code**: Across the corpus, production `.unwrap()` averages **2.06 / KLOC** (and **0.00 / KLOC** in `hyper`), versus **56.38 / KLOC** in test suites. In `ripgrep`, core libraries (`grep`, `pcre2`, `searcher`) have almost zero unwraps while the CLI binary handles user-facing failures.
- **Use `.expect("invariant reason")` ONLY for statically proven invariants** (never for I/O, parsing, network input, clock skew, or caller arguments). Always state *why* the `None`/`Err` branch is unreachable, not what you wished happened (e.g., `"overflow"` or `"mutex poisoned"`, never `"should work"`).
- **Keep library errors decoupled and evolvable**:
  - **Opaque wrapper pattern (`hyper::Error`)**: `pub struct Error { inner: Box<ErrorImpl> }` wraps a private `enum Kind` plus `Option<Box<dyn Error + Send + Sync>>`. Benefits:
    1. `Result<T, Error>` stays pointer-sized (avoiding stack bloat on the `Ok` hot path).
    2. Adding new internal error `Kind` variants is never a SemVer-breaking change.
    3. Callers inspect conditions via query methods (`is_canceled()`, `is_timeout()`) and traverse causes via `std::error::Error::source()`.
  - **Typed enum pattern**: When callers *must* match exhaustively on failure cases (parsers, validation libraries), use a focused enum annotated with `#[non_exhaustive]` if future variants are likely, implementing `Debug`, `Display`, and `std::error::Error` (with `source()` delegating to underlying causes).
- **Propagate errors with `?`**, never swallow `Result`s silently (`let _ = ...` requires a comment explaining why ignoring failure is harmless).

### Application Binaries: Contextual Propagation & Graceful Exit
- Wrap domain errors with actionable operational context at boundary transitions (file paths, flags, config keys, URLs — e.g., `ripgrep` using contextual wrappers in `crates/core`) rather than letting bare `io::Error` ("No such file or directory") surface without saying *which* file failed.
- Handle broken pipes (`BrokenPipe` on stdout) and expected user errors cleanly with meaningful exit codes instead of panicking.

---

## 2. Crate-Root Compiler & Lint Discipline

Exemplary Rust crates encode invariants in compiler attributes right in `lib.rs` (or workspace `[lints]`):

| Attribute / Lint | Real-World Usage | Why It Matters |
| --- | --- | --- |
| `#![deny(missing_docs)]` / `#![warn(missing_docs)]` | `hyper`, `serde`, `ripgrep` crates, `tokio` | Keeps exported API doc coverage at **96.0%** across the corpus |
| `#![warn(unreachable_pub)]` / `#![deny(unreachable_pub)]` | `hyper`, `tokio` | Forces private helpers to be `pub(crate)` or private instead of accidental `pub` |
| `#![deny(missing_debug_implementations)]` | `hyper`, `tokio` (warn) | Prevents un-inspectable public types (`Debug` is ubiquitous for diagnostics) |
| `#![deny(unsafe_op_in_unsafe_fn)]` | `tokio` | Prevents unchecked unsafe ops inside `unsafe fn` bodies |
| `#![deny(unused_must_use)]` | `tokio` | Catches dropped `Result`s, locks, and unawaited futures |
| `#![doc(test(attr(deny(warnings))))]` | `tokio` | Guarantees every doc-test compiles cleanly without stale warnings |

---

## 3. Layered Testing & Verification Strategy

The reference corpus maintains a **0.87 test-to-production SLOC ratio** (0.95 in Tokio, 1.02 in Hyper) by combining complementary test layers:

1. **Inline Unit Tests (`#[cfg(test)] mod tests`)**:
   - Co-located next to private invariants and edge cases (`hyper` has 22 inline `#[cfg(test)]` modules, `ripgrep` has 41, `tokio` has 64).
   - Keep test helpers, mocks, and `.unwrap()` ergonomics inside `#[cfg(test)]` so production builds pay zero binary or compile overhead.
2. **External Integration Tests (`tests/*.rs`)**:
   - Compile solely against the crate's public API (`pub` items), immediately validating ergonomics, missing trait exports, and visibility boundaries.
3. **Runnable Doc-Tests (`///`)**:
   - Every key public API and safety abstraction (`ReadBufCursor`, `JoinSet`, `SetOnce`) includes runnable examples verified by `cargo test --doc`. Use `#` hidden setup lines to keep docs concise while still executing real code.
4. **Compile-Fail / Type-Level Tests (`tests/ui`, `tests-build`)**:
   - Both `serde` (118 UI tests) and `tokio` (13 build tests) test that invalid trait bounds, wrong lifetimes, non-`Send` captures, or conflicting attributes fail to compile with clear error messages!
   - Use `#[diagnostic::on_unimplemented]` (as `serde_core` does on `Deserialize` / `Expected`) where available to turn opaque generic compiler errors into actionable guidance.
5. **Fuzzing & Concurrency Permutation Testing**:
   - Parsers and matchers (`ripgrep` `fuzz_glob`, `tokio` fuzz targets) fuzz untrusted byte inputs.
   - Concurrent primitives (`tokio` `loom_*` tests) exhaustively explore thread interleavings and atomic memory orderings.

---

## 4. Common Anti-Patterns & Concrete Fixes

| Anti-Pattern | Failure Mode | Idiomatic Fix |
| --- | --- | --- |
| `.unwrap()` in library code | Crashes caller processes on malformed input or transient I/O errors | Return `Result<T, Error>`, propagate with `?`, or use `.expect("invariant")` only when statically guaranteed |
| `String` / `Vec<T>` params for read-only args | Forces callers with `&str` / `&[u8]` / arrays to heap-allocate unnecessarily | Take `&str`, `&[T]`, `&Path`, or `impl AsRef<...>` forwarding to a monomorphic helper |
| `pub` everything inside internal modules | Leaks implementation details, breaks SemVer on internal refactors | Default to private or `pub(crate)` and enable `unreachable_pub` |
| Boolean soup (`is_open`, `has_headers`, `errored`) | Allows contradictory states and spreads runtime `assert!` checks | Replace with sum-type `enum State { ... }` or type-state wrappers |
| Holding `MutexGuard` across `.await` | Deadlocks async tasks or fails `Send` bounds on futures | Scope locks in synchronous blocks before `.await` or use message passing / async-aware primitives |
| `.clone()` everywhere to appease borrow checker | Hidden allocations, stale state copies, degraded cache locality | Borrow subfields independently, restructure lifetimes, or use `mem::take` / `Arc::clone` explicitly |
| Kitchen-sink `trait` with 15+ required methods | Hard to implement, fragile across versions, clumsy mocking | Keep core traits minimal (0–2 required methods) and move helpers to `*Ext` extension traits with defaults |
| Undocumented `unsafe` blocks or `unsafe fn` | Silent UB regressions during maintenance | Enforce `unsafe_op_in_unsafe_fn`, write `# Safety` preconditions and per-block `// SAFETY:` proofs |
| Unbounded `spawn` without handles | Silent panics, orphaned tasks, shutdown leaks | Track tasks with structured scopes (`JoinSet`) and explicit cancellation/shutdown paths |
| Hand-rolled `Error` matching via string formatting | Fragile callers parsing error strings | Expose opaque `Error` with `is_*` predicates + `source()` or `#[non_exhaustive]` typed enums |
