# Ownership, Concurrency, and Sound `unsafe` Encapsulation

Enduring Rust ownership, lifetime, concurrency, and safety-proof patterns drawn from `ripgrep`, `Tokio`, `Serde`, and `Hyper`.

## 1. Borrowing, Slices, and Allocation Discipline

Across the reference corpus, public function signatures prefer `&str` over `String` **43:1** and `&[T]` over `Vec<T>` **12.9:1**, while production `.clone()` usage stays at **4.12 calls per KLOC**.

### Parameter Acceptance Rules
- **Accept borrowed views for read-only inputs**: Use `&str` instead of `&String` or `String`, `&[T]` instead of `&Vec<T>` or `Vec<T>`, and `&Path` instead of `&PathBuf` or `PathBuf`.
- **Use generic conversions deliberately**: Accept `impl AsRef<Path>` / `impl AsRef<[u8]>` or `impl Into<String>` on ergonomic public entry points when callers frequently mix borrowed and owned types — but delegate immediately to a concrete private helper (`fn inner(&self, path: &Path)`) to avoid monomorphizing large function bodies per caller type!
- **Accept owned values only when ownership is truly transferred**: Builders, constructors storing data in a struct, or functions moving values into spawned tasks/channels should take owned `T` (or `impl Into<T>`) so callers who already own a value pay zero extra allocations.
- **Use `Cow<'a, str>` / `Cow<'a, [u8]>`** when a routine usually borrows unchanged input (fast zero-copy path) and only allocates in rare edge cases (e.g., UTF-8 lossy replacement or escaping).

### Clone & Shared Ownership Hygiene
- Never add `.clone()` solely to silence the borrow checker before checking whether restructuring borrows, splitting struct fields, taking `&mut` on individual subfields, or `mem::take` / `mem::replace` solves the conflict without allocation.
- Prefer `Arc::clone(&x)` / `Rc::clone(&x)` over `x.clone()` on reference-counted handles so code reviewers immediately see that the operation is an atomic refcount bump rather than a deep heap copy.
- For shared byte buffers in I/O and parsers (`hyper`), prefer reference-counted slice handles (`bytes::Bytes`) over copying `Vec<u8>` across protocol layers.

---

## 2. Lifetime Ergonomics & Zero-Copy Design

### Elide Simple Lifetimes; Name Meaningful Relationships
- Rely on lifetime elision whenever one input lifetime flows to output (`fn filled(&self) -> &[u8]`). Never write redundant explicit lifetimes where elision is clear.
- Name lifetimes descriptively when multiple distinct borrows coexist (`'data`, `'buf`, `'de`, `'borrow`, `'ctx`) — e.g., `Hyper`'s `ReadBuf<'data>` and `ReadBufCursor<'buf>`.

### Zero-Copy Deserialization (`'de`) & Higher-Ranked Trait Bounds (HRTBs)
- **Example (`serde` `Deserialize<'de>` vs `DeserializeOwned`)**:
  - `Deserialize<'de>` ties borrowed fields (`&'de str`, `&'de [u8]`) directly to the input buffer lifetime `'de`.
  - When a function owns or streams transient input (such as reading from an `io::Read` stream that cannot outlive the parse), bound on `T: DeserializeOwned` (defined as `for<'de> Deserialize<'de>`), guaranteeing `T` can be deserialized for *any* arbitrary short-lived lifetime without retaining references.
- **Stateful zero-allocation (`DeserializeSeed<'de>`)**: When deserialization must reuse caller-owned scratch buffers or pass runtime context (tables, interners) without global state or reallocating intermediate `Vec`s, inject state through a seed trait rather than thread-locals.

---

## 3. Concurrency, `Send`/`Sync`, and Structured Lifetimes

### Structured Concurrency & Cancel Safety
- **Bound task lifetimes structurally**: Prefer scoped task collections (`tokio::task::JoinSet`) that abort child tasks on drop rather than detaching background tasks with fire-and-forget `spawn` whose errors and lifetimes leak silently.
- **Document and uphold cancel safety**: Async operations paused inside `select!` or dropped mid-flight may be cancelled at any `.await` point.
  - **Example (`hyper` crate docs)**: Hyper explicitly documents cancel safety at the crate root and per-method: dropping an in-flight HTTP/1 request future closes the connection, whereas HTTP/2 issues `RST_STREAM` while keeping the multiplexed connection usable.
  - Keep state mutations atomic or idempotent across `.await` points; never leave partially consumed buffers or half-updated invariants before yielding `Poll::Pending`.

### Synchronization & `Send`/`Sync` Boundaries
- Do not hold a synchronous `std::sync::MutexGuard` across an `.await` point (it blocks executor threads and makes futures `!Send`). Scope lock acquisition in a small synchronous block `{ let guard = lock.lock(); ... }` and drop it before `.await`, or pass messages over bounded channels.
- Never implement `unsafe impl Send` or `unsafe impl Sync` unless you are building a genuine synchronization primitive or wrapper over raw pointers with an explicit memory-ordering and aliasing proof.
- **Model-check lock-free and atomic code**: Like Tokio's `crate::loom` abstraction, isolate `UnsafeCell`, `Atomic*`, and mutex imports behind an internal module so deterministic concurrency permutation testing (`loom`) can verify every interleaving without changing production logic.

---

## 4. Isolating `unsafe` Behind Sound Abstractions

Application and parser crates in the corpus keep `unsafe` near zero (`ripgrep`: **0.16 / KLOC**, `serde`: **0.11 / KLOC**, `hyper` core HTTP: 18 blocks total). When systems code genuinely requires `unsafe`, obey five strict rules:

### Rule 1: Keep `unsafe` Modules Tiny and Privately Encapsulated
Place raw pointers, `MaybeUninit`, FFI bindings, and manual `Drop` logic inside small, private modules or types whose fields are inaccessible externally. Expose only safe methods (or tightly gated `unsafe` escape hatches) to the rest of the crate.

### Rule 2: Enforce `#![deny(unsafe_op_in_unsafe_fn)]`
Even inside an `unsafe fn`, require explicit nested `unsafe { ... }` blocks around each individual unsafe operation (as `tokio` does at its crate root). An `unsafe fn` header documents *caller* preconditions; nested `unsafe {}` blocks mark the exact internal operations whose soundness must be proven.

### Rule 3: Document Preconditions (`# Safety`) and Proofs (`// SAFETY:`)
Every `unsafe` function or trait MUST have a `# Safety` doc section stating exact caller obligations, and every `unsafe { ... }` block MUST have an adjacent `// SAFETY:` comment explaining **why** those invariants hold at that exact call site.

- **Example (`hyper` `ReadBuf` / `ReadBufCursor`)**:
  - `ReadBuf` maintains `filled <= init <= capacity` privately.
  - `unsafe fn advance(&mut self, n: usize)` documents `# Safety`: caller must have initialized `n` more bytes.
  - Internal `unsafe { ... }` blocks prove bounds checks (`"the length is asserted above"`), alignment, non-nullness, and layout equivalence (`MaybeUninit<u8>` has the same memory layout as `u8`).
- **Example (`tokio` `SetOnce::drop`)**:
  - `// SAFETY: If the value_set is true, then the value is initialized then there is a value to be dropped and this is safe`

### Rule 4: Shift `unsafe` Opt-In to Capability Construction When Possible
If runtime checking is impossible without destroying performance (e.g., OS-level `mmap` where an external process might truncate a file), put `unsafe` on the *opt-in constructor* (`MmapChoice::auto()`) rather than scattering `unsafe` across callers, and have internal uses cite that constructor invariant.

### Rule 5: Prove Soundness Against Undefined Behavior Hazards
Verify before writing `unsafe`:
- **Aliasing**: Never create `&mut T` and `&T` (or two `&mut T`s) referencing overlapping memory simultaneously; work through raw pointers (`addr_of!`, `addr_of_mut!`, `UnsafeCell`) until turning a final pointer into a reference.
- **Initialization & `Drop`**: Use `MaybeUninit<T>` instead of `mem::zeroed` or uninitialized memory; track initialized counts (`init` cursor or `AtomicBool`) so `Drop` only drops initialized elements and does not double-drop on panic/unwind.
- **UTF-8 & Validity**: Only call `str::from_utf8_unchecked` when prior construction provably wrote only valid UTF-8 (e.g., ASCII formatting buffer in `serde_core`).
- **FFI Boundaries**: Validate non-null pointers, length bounds (`len == 0` with null pointer is UB in `slice::from_raw_parts`!), alignment, and catch panics before unwinding across `extern "C"` boundaries.
