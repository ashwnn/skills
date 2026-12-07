# Architecture, Modularity, and Type Design

Timeless structural patterns distilled from `ripgrep`, `Tokio`, `Serde`, and `Hyper`.

## 1. Workspace Modularity & Crate Boundaries

### Library-First CLI & Thin Binary Coordinator
Separate domain logic into cohesive, independently testable library crates; keep the binary crate (`main.rs`) focused strictly on argument parsing, wiring, and process exit codes.

- **Example (`ripgrep`)**: Nine single-responsibility crates (`globset`, `matcher`, `regex`, `pcre2`, `searcher`, `printer`, `ignore`, `cli`, and the `grep` facade crate) contain the algorithms and invariants. The `core` binary crate parses flags, builds a `SearchWorker`, and forwards results.
- **Why it works**: Library crates cannot rely on global process state, `std::process::exit`, or stderr side effects. Every component stays embeddable, unit-testable, and free of CLI coupling.

### Split Compile-Heavy Proc Macros from Core Traits
Never force downstream trait-implementing crates to wait for procedural macro dependencies (`syn`, `quote`, `proc-macro2`) unless they opt into derive code generation.

- **Example (`serde`)**: `serde_core` defines `Serialize`, `Deserializer`, `Visitor`, and formatting traits with zero proc-macro dependencies; `serde_derive` isolates macro expansion; `serde` re-exports traits and optionally enables `serde_derive`. Downstream format crates that depend only on `serde_core` compile in parallel with `serde_derive`.
- **Why it works**: Keeps compile graphs shallow, enables `no_std` core usage without conditional-compilation sprawl, and limits proc-macro compile costs to call sites that use `#[derive(...)]`.

### Additive Feature Flags with Lean Defaults
Design Cargo features so `default = []` (or the minimal core) compiles without pulling in OS drivers, executors, allocators, or heavy dependencies.

- **Example (`tokio`, `hyper`)**: `tokio` defaults to `[]` and exposes granular additive flags (`rt`, `sync`, `net`, `time`, `io-util`) plus a convenience `full` bundle for application binaries. `hyper` separates `client`, `server`, `http1`, and `http2`.
- **Rules**:
  - Features MUST be strictly additive (`feature_a` and `feature_b` together must always compile and behave consistently). Never make a feature remove functionality or invert defaults.
  - Libraries depending on a multi-feature crate should enable only the minimal features they need; binaries choose `full`.
  - Support `#![cfg_attr(not(feature = "std"), no_std)]` at the crate root when core logic only needs `core` (and optional `alloc`).

### Visibility Minimization (`pub(crate)` by Default)
Across the four reference codebases, **50.0%** of all `pub` declarations use restricted visibility (`pub(crate)`, `pub(super)`, or `pub(in ...)`) — reaching **66.0%** in `hyper`.

- Enforce `#![warn(unreachable_pub)]` or `#![deny(unreachable_pub)]` at the crate root so items that appear `pub` inside private modules are caught immediately.
- Default new modules, helper structs, and internal constructors to private or `pub(crate)`. Promote to `pub` only when an item belongs to the SemVer-supported contract.

---

## 2. Making Invalid States Unrepresentable

### Parse, Don't Validate (Two-Phase Configuration)
Separate raw, unvalidated external input from validated domain structures that encode verified invariants in their fields.

- **Example (`ripgrep`)**: `LowArgs` collects raw CLI flags and paths during parsing. Only after all arguments, config files, and conflict rules resolve does `HiArgs::from_low_args` construct `HiArgs` — which stores compiled `globs`, `Types`, `MmapChoice`, and resolved `SearchMode` rather than raw strings and booleans.
- **Why it works**: Downstream search workers never re-check flag conflicts or re-parse strings; impossible combinations are rejected once at the boundary.

### Newtypes & Capability Tokens
Wrap primitives and strategies in tuple structs with private fields so invalid values cannot be constructed outside their invariant boundary.

- **Example (`ripgrep` `MmapChoice`)**: `pub struct MmapChoice(MmapChoiceImpl);` hides its inner enum `{ Auto, Never }`. Safe callers get `MmapChoice::never()` by default; opting into `MmapChoice::auto()` requires an `unsafe` constructor with documented invariants.
- **Rules**:
  - Prefer domain newtypes (`struct Port(u16)`, `struct HeaderName(...)`) over raw `u16`, `usize`, or `String` when invariants, units, or domain semantics differ.
  - Validate inside fallible constructors (`TryFrom`, `new() -> Result<Self, Error>`); keep inner fields private so validated invariants cannot be bypassed via struct literals.

### Encode Lifecycle & Protocol State Machines in Types
Replace boolean flags (`is_connected`, `headers_sent`, `closed`) with enums or type-state transitions where each variant carries only the data valid in that state.

- **Example (`hyper` HTTP/1 connection)**: Connection `reading` and `writing` states are modeled as explicit enums (`Reading::Init`, `Writing::Init`, keep-alive state `KA::Busy`), preventing out-of-phase reads/writes from sharing unrelated fields.
- **When to use enums vs type-state generics**:
  - Use **enum state machines** when transitions occur dynamically across `poll` loops, async state machines, or stored connection objects.
  - Use **type-state structs (`Conn<Disconnected>` -> `Conn<Connected>`)** when transitions are linear and statically known at compile time (builders, handshake stages, resource locks).

---

## 3. Trait Design, Coherence, and API Evolvability

### Keep Traits Small and Cohesive
Across 106 production traits in the reference corpus, the median method count is **1** (52.8% have 0 or 1 method; p90 is 7).

- **Single-responsibility traits**: Favor narrow traits (`Service`, `Body`, `Expected`) over kitchen-sink traits. If convenience helpers are useful, place them in an extension trait (`StreamExt`, `AsyncReadExt`) with a blanket `impl<T: CoreTrait + ?Sized> CoreTraitExt for T {}` and default implementations for all methods.
- **Associated types vs generic parameters**:
  - Use an **associated type** (`type Error;`, `type Response;`) when an implementing type logically has *one* canonical output or error type (e.g., `Sink::Error`, `Future::Output`). This improves type inference and prevents conflicting impls.
  - Use a **trait generic parameter** (`trait From<T>`, `trait Service<Request>`) only when one type legitimately implements the trait for multiple distinct input types.

### Decouple Trait Error Types
Avoid forcing one concrete error struct across trait boundaries when implementations own their failure modes.

- **Example (`ripgrep` `Sink` & `SinkError`)**: `Sink` defines `type Error: SinkError;`. `SinkError` requires only `error_message<T: Display>(T) -> Self` (with defaulted `error_io` and `error_config`), and ships built-in impls for `std::io::Error` and `Box<dyn std::error::Error>`. Callers get zero-friction ergonomics without sacrificing custom error fidelity.

### Sealed Traits for Evolvable Public Contracts
When consumers should *use* or *bound* on a trait (or implement an adjacent trait) without gaining the ability to break SemVer if new required methods are added, seal it:

- **Example (`hyper` `HttpService`)**:
  ```rust
  pub trait HttpService<ReqBody>: sealed::Sealed<ReqBody> {
      type ResBody: Body;
      type Error;
      // ...
  }
  mod sealed {
      pub trait Sealed<T> {}
  }
  ```
- **Why it works**: External crates cannot name `sealed::Sealed`, so you can add methods, bounds, or blanket implementations to `HttpService` in minor releases without SemVer breakage.

### API Evolvability Checklist
- **Mark public open-ended enums and option structs `#[non_exhaustive]`** if future variants or fields are expected, or keep fields private and provide constructors/builders + setters.
- **Use `#[must_use]`** on builders, futures, guards, results, and pure transformation methods whose dropped return value indicates a bug (Tokio even marks `#[must_use = "builders do nothing unless used to spawn a task"]`).
- **Avoid exposing external dependency types in your public API** unless they are foundational vocabulary types (`bytes::Bytes`, `http::Request`) that you commit to matching on major versions. Wrap or re-export intentionally.
