# Errors, Public APIs, Testing, and Anti-Patterns

Enduring practices for Go error propagation, API clarity, deterministic testing, and avoiding common structural traps.

## 1. Explicit Errors Over Panics

Across 410,934 lines of source code in the four repositories:
- **29.66%** of all source functions and methods explicitly return `error` (rising to **43.78%** in `caddy`).
- **`panic()` density is just 0.80 per KLOC** across the corpus (**0.24/KLOC** in `nats-server`, **0.54/KLOC** in `caddy`), with only **18 `recover()` calls** across the entire 410K-LOC corpus.

### When `error` is mandatory vs. when `panic` is acceptable
- **Always return `error`** for I/O failures, invalid user/network input, missing resources, timeouts, cancelled contexts, and configuration errors.
- **Reserve `panic()` strictly for**:
  1. **Broken programmer contracts at initialization/configuration time** (e.g., `prometheus/util/pool/pool.go` panicking in `New()` when `minSize < 1` or `factor <= 1`; `caddy/context.go` `LoadModule` panicking when a Go struct field or `caddy:"..."` tag itself does not exist).
  2. **Unrecoverable invariant/state corruption** where continuing would silently corrupt persisted or replicated state (e.g., `raft` panicking on an unrecognized log entry type or failed snapshot restore after consensus commit, or `raft/util.go` flagging concurrent sends on a single-producer channel).
  3. **Converting external crashes at strict boundaries**: `recover()` belongs only at top-level server/middleware/goroutine boundaries (like Caddy's HTTP panic recovery or `caddy/sigtrap`), never as routine control flow.

### Structuring Errors for Callers and Operators
- **Define exported sentinel errors for expected conditions**: Both `nats-server/server/errors.go` (`ErrConnectionClosed`, `ErrMaxPayload`, `ErrAuthTimeout`) and `prometheus/storage/interface.go` (`ErrNotFound`, `ErrOutOfOrderSample`, `ErrOutOfBounds`) expose stable `Err...` variables so callers can match with `errors.Is` without brittle string comparisons.
- **Add context as errors cross package boundaries**: Use `fmt.Errorf("...: %w", err)` when callers may need `errors.Is`/`errors.As` inspection (Prometheus wraps **905 of 1,515** `fmt.Errorf` calls with `%w`), and omit `%w` intentionally when hiding internal implementation errors behind an opaque boundary contract.
- **Never discard or silently overwrite errors**: Every `Close()`, `Flush()`, or cleanup error that affects data integrity must be returned, joined (`errors.Join`), or explicitly logged with rationale if unrecoverable during teardown.

## 2. Public API Design and Documentation

- **Document every exported type and invariant**: Across the corpus, **85.14%** of exported types carry doc comments (**97.99%** in Caddy, **92.13%** in Raft, **83.89%** in Prometheus). Good Go doc comments explain:
  - What the type represents and whether its zero value is valid (`caddy.UsagePool`, `zeropool.Pool`).
  - Concurrency guarantees (*"All methods are goroutine-safe"* in `storage.Storage`, or *"not OK to call twice concurrently"* in `raft.Future`).
  - Lifecycle rules and ordering contracts (`raft.FSMSnapshot.Persist` vs `Release`; `raft.ApplyFuture.Error()` must return before calling `Response()` or `Index()`).
- **Start doc comments with the declared identifier's name** so tooling and package docs read cleanly.
- **Keep function bodies short and shallow**: Corpus median is **10 lines**, **81.04% <= 30 lines**, **89.65% <= 50 lines**. Return early on error cases (`if err != nil { return ... }`) so the happy path stays unindented at the left margin.

## 3. Testing Discipline

Across the corpus, test code outweighs source code by **1.59x** (651,795 test LOC vs. 410,934 source LOC).

- **Table-driven tests for input/output matrices**:
  - `caddy/modules_test.go` (`TestGetModules`, `TestModuleID`) and `prometheus/storage/buffer_test.go` (`TestSampleRing`) define slice literals of anonymous test-case structs (`[]struct{ ... }{ ... }`) and iterate cleanly over cases. Keep table cases focused and readable; split unrelated behaviors into separate `Test...` functions.
- **In-memory fakes over reflection/mocking frameworks**:
  - None of the four repositories rely on heavy code-generated mock frameworks for core logic.
  - `raft` tests consensus, log replay, snapshots, and network partitions using lightweight, real in-memory implementations of its narrow interfaces: `InmemStore` (`raft/inmem_store.go`), `InmemSnapshotStore`, and `InmemTransport` (`LoopbackTransport`).
  - `prometheus/storage` provides `NoopQuerier()`, `NoopSeriesSet()`, and `MockQueryable` directly in the package so tests compose real iterators cleanly.
- **Deterministic concurrency tests**:
  - Avoid arbitrary `time.Sleep` synchronization in tests. Use channels, `WaitGroup`, `InmemTransport` peer disconnect hooks, explicit state barriers, and leak checks (`goleak.VerifyTestMain` / `goleak.VerifyNone`).
- **Keep test-only code in `_test.go` (or testutil subpackages)**: Test dependencies (`testify`, cluster harnesses) should not leak into production runtime packages.

## 4. Common Go Anti-Patterns and Fixes

| Anti-Pattern | Why It Fails | Idiomatic Alternative |
| --- | --- | --- |
| **God interfaces (10+ methods) defined on the producer side** | Couples callers to irrelevant methods; forces massive test stubs | Define 1–3 method consumer interfaces (`Reader`, `Validator`); extend via optional small interfaces + type assertions |
| **Untracked `go func()` without cancel or `WaitGroup`** | Leaks goroutines, races on shutdown, causes flaky tests | Wrap spawning in an owned lifecycle helper (`goFunc` / `startGoRoutine` / `run.Group`) with `quitCh`/`ctx` + `WaitGroup` |
| **`panic()` for runtime/user/network errors** | Crashes processes on normal bad inputs or transient I/O | Return explicit `error`; wrap with `%w`; reserve `panic` for broken invariants or init-time programmer bugs |
| **Holding a `sync.Mutex` across I/O or external calls** | Serializes unrelated work and invites lock-order deadlocks | Snapshot needed data or insert placeholder state under lock, release lock, do I/O, then re-lock briefly to commit |
| **Deep `if/else` nesting after error checks** | Obscures control flow and hides error handling paths | Guard and `return err` early so the main path stays flat |
| **Premature third-party micro-dependencies** | Expands transitive tree and version churn | Use stdlib first; copy tiny self-contained helpers with attribution when appropriate |
| **Mixing value and pointer receivers on mutable/locked types** | Silently copies mutexes/atomics or breaks interface satisfaction | Use pointer receivers uniformly for stateful/locked structs; value receivers only for small immutable values |
