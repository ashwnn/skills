# Rust Architecture & Code Review Checklist

Use this template when reviewing a new Rust crate, PR, or module refactor.

## 1. Crate Boundaries & Modularity
- [ ] **Library-first separation**: Core logic lives in library crates/modules without `std::process::exit`, global state, or direct CLI/stdout assumptions.
- [ ] **Compile graph hygiene**: Proc macros (`syn`/`quote`) are isolated from core trait/data-model crates.
- [ ] **Feature flags**: `default` is minimal/additive; no feature disables behavior or breaks compilation when combined with `--all-features`.
- [ ] **Visibility discipline**: Internals default to private or `pub(crate)`; crate roots enable `unreachable_pub` and `missing_docs`.

## 2. Type System & State Invariants
- [ ] **Parse, don't validate**: Unvalidated input (CLI flags, wire frames, config) converts into validated domain types once at the boundary.
- [ ] **Invalid states unrepresentable**: Mutually exclusive flags or lifecycle phases use `enum` variants or type-state wrappers rather than boolean combinations.
- [ ] **Newtypes**: Distinct identifiers, units, and validated strings/numbers are wrapped with private fields instead of raw primitives.
- [ ] **Traits**: Core traits are minimal (prefer 0–2 required methods); convenience methods live in `*Ext` traits with defaults; public traits that must evolve without SemVer breaks are sealed.
- [ ] **Evolvability**: Open enums/configs use `#[non_exhaustive]` or private fields + builders; results/guards/builders carry `#[must_use]`.

## 3. Ownership, Lifetimes, and Concurrency
- [ ] **Borrowed inputs**: Public APIs take `&str`, `&[T]`, `&Path`, or `impl AsRef<...>` (forwarding to monomorphic helpers) rather than forcing owned `String`/`Vec<T>`.
- [ ] **Clone justification**: `.clone()` is rare and justified (no borrow-checker band-aids); refcount bumps use `Arc::clone(&x)` / `Rc::clone(&x)`.
- [ ] **Zero-copy & lifetimes**: Lifetimes are elided where obvious and named meaningfully when multiple borrows interact; `Cow` is used where borrowing is the common case.
- [ ] **Concurrency & cancel safety**: Synchronous `MutexGuard`s are never held across `.await`; spawned tasks are bounded (`JoinSet` / structured scopes); async futures document and preserve cancel safety across `.await`.

## 4. `unsafe` Encapsulation
- [ ] **Necessity & scope**: Safe Rust cannot achieve the required soundness/performance; `unsafe` is confined to a small private module.
- [ ] **Compiler guard**: `#![deny(unsafe_op_in_unsafe_fn)]` is active.
- [ ] **Proofs**: Every `unsafe fn`/`unsafe trait` has a `# Safety` doc section; every `unsafe { ... }` block has an adjacent `// SAFETY:` comment proving preconditions (aliasing, bounds, alignment, UTF-8, `MaybeUninit` initialization, `Drop` invariants).

## 5. Error Handling & Verification
- [ ] **No blind unwraps in libraries**: Production paths return `Result` and propagate via `?`; `.expect("reason")` is reserved for statically proven invariants; `.unwrap()` is zero (or strictly confined to tests/binaries).
- [ ] **Error ergonomics**: Public errors implement `Debug`, `Display`, and `std::error::Error` (with `source()`), avoid exposing breaking internal variants, and wrap I/O/config context at application boundaries.
- [ ] **Layered tests**: Changes include unit tests (`#[cfg(test)]`), public-API integration tests (`tests/`), runnable doc-tests on public types/functions, and UI/fuzz/concurrency tests where appropriate.
- [ ] **Quantitative audit**: Run `audit-rust.mjs` and inspect any warnings on function length, trait size, doc coverage, unwrap density, or `// SAFETY:` coverage.
