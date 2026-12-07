# Concurrency, Lifecycle, and Performance

Patterns from `nats-server`, `raft`, `prometheus`, and `caddy` for running thousands of concurrent operations safely without leaked goroutines, deadlocks, or avoidable GC pressure.

## 1. Goroutine Ownership and Bounded Lifecycles

Across all four repositories, `go` statements are remarkably rare in production code: **0.53–0.55 per KLOC** in Prometheus, NATS Server, and Caddy, and **0.96 per KLOC** in Raft. Production Go code does not scatter untracked `go func()` calls inside request paths.

- **Every spawned goroutine must have an owner, a stop signal, and a join point**:
  - **Supervisor helper + `WaitGroup`**: In `raft/state.go`, `r.goFunc(f)` increments `r.routinesGroup.Add(1)` *before* launching `go func() { defer r.routinesGroup.Done(); f() }()`, and `waitShutdown()` waits on `r.routinesGroup.Wait()`. Incrementing `Add(1)` before `go` prevents the classic race where `Wait()` returns before the goroutine even starts.
  - **Guarded startup during shutdown**: In `nats-server/server/server.go`, `s.startGoRoutine(f)` acquires `s.grMu`, checks `if s.grRunning`, calls `s.grWG.Add(1)`, and spawns `f`. During `Shutdown()`, closing `s.quitCh` broadcasts stop, accept loops drain via `<-s.done`, and `s.grWG.Wait()` waits for every worker to exit.
  - **Actor group orchestration**: In `prometheus/cmd/prometheus/main.go`, subsystems register `(execute func() error, interrupt func(error))` pairs in a `run.Group`. Notice the comments at lines 1425–1430: the scrape manager must stop *before* closing local TSDB so it never writes to closed storage. When one actor exits or receives `SIGTERM`, every other actor receives `interrupt(err)` deterministically.
- **Clean up timers and callbacks on exit**: As `nats-server/server/server.go` demonstrates during shutdown, clearing pending `time.Timer` references prevents timers from pinning large parent structs (like an entire `Account` or `Server`) in memory until they fire.
- **Verify zero leaks in tests**: `prometheus/util/testutil/testing.go` runs `goleak.VerifyTestMain(m, ...)` and individual tests use `defer goleak.VerifyNone(t)` to catch orphaned background goroutines in CI.

## 2. Channels vs. Mutexes vs. Atomics

Choose the synchronization primitive that matches the ownership model, not dogma:

| Mechanism | Use When | Corpus Evidence |
| --- | --- | --- |
| **Channels + `select`** | Coordinating ownership transfer, state-machine event loops, cancellation broadcast (`<-quitCh`, `<-ctx.Done()`), backpressure | `raft` uses **5.45 `select`/KLOC** (`runFollower`, `leaderLoop`) to keep Raft consensus transitions single-threaded without lock juggling |
| **`sync.Mutex` / `sync.RWMutex`** | Protecting short-lived in-memory invariants, maps, caches, or multi-field updates | Corpus splits evenly: **95 `sync.Mutex`** and **92 `sync.RWMutex`** struct fields; `caddy.UsagePool` uses fine-grained locks to avoid holding the map lock during constructor I/O |
| **`sync/atomic`** | Lock-free counters, state flags, single-word snapshots on hot paths | `nats-server` uses **441 `atomic.` references** alongside 66 mutexes; `raftState` reads `currentTerm`, `commitIndex`, and `state` atomically |

- **Never hold a mutex across blocking I/O or arbitrary callbacks**:
  - In `caddy/usagepool.go` (`LoadOrNew`), the pool acquires `up.Lock()` only long enough to insert a placeholder entry (`*usagePoolVal`) that carries its own lock, unlocks the pool map, runs `construct()`, and acquires `up.Lock()` again only if construction failed and cleanup is needed. Slow constructors never stall unrelated keys.
- **Document lock hierarchy whenever multiple locks coexist**:
  - In `prometheus/tsdb/head.go`, `walSeriesMtx` carries an explicit lock-ordering contract right on the struct field: *"Lock order: walSeriesMtx, then the WAL's lock. Never take it while holding a series lock."*
- **Broadcast shutdown with `close(ch)`, never `N` sends**: Closing a `chan struct{}` wakes *all* listeners waiting on `case <-quitCh:` simultaneously without needing to know how many goroutines are running.
- **Buffer size 1 for single-notification signals**: As in `raft/commitment_test.go` (`make(chan struct{}, 1)`) and `raft/future.go` (`d.errCh = make(chan error, 1)`), a 1-buffered notification or response channel prevents the sender from blocking forever if the receiver already timed out or exited on `<-ShutdownCh`.

## 3. Context Discipline

- **Pass `context.Context` as the first parameter at I/O and query boundaries**: Prometheus passes `context.Context` in **451 source functions** (`storage.Queryable`/`Select`, remote write, scraping, PromQL evaluation) so slow queries and scrapes abort promptly.
- **Do not store `context.Context` inside long-lived structs** (unless wrapping an active scoped execution handle); pass it explicitly down call chains.
- **Skip `context.Context` inside microsecond hot paths that have dedicated lifecycle channels**: `nats-server` has **0** `context.Context` parameters inside its core broker message loops, preferring per-server `quitCh` and per-connection deadlines (`net.Conn.SetWriteDeadline`) to avoid per-message allocation and interface dispatch overhead.

## 4. Allocation Awareness on Hot Paths

High-throughput Go avoids GC pauses by controlling allocations at the design level, not via micro-hacks:

- **Inline fixed scratch arrays inside connection/session structs**: `nats-server/server/client.go` embeds `msgb [1024]byte` directly in `client` for message-header scratch space, and uses a stack-allocated 1-element array `var _bufs [1][]byte; bufs := _bufs[:1]` in `readLoop` so normal reads never allocate a `[][]byte` slice on the heap.
- **Coalesce writes with `net.Buffers` and reuse slice backing arrays**: `outbound` in `nats-server/server/client.go` maintains `nb net.Buffers` and a reusable `wnb net.Buffers` working slice across `flushOutbound` calls instead of allocating fresh slices per flush.
- **Pool variable-size or high-churn buffers responsibly**:
  - `prometheus/tsdb/head.go` reuses chunk and WAL replay scratch slices via `zeropool.Pool[T]` and `memChunkPool sync.Pool`, resetting slice lengths (`s[:0]`) before returning them.
  - `prometheus/util/pool/pool.go` buckets variable-size byte slices across geometrically spaced `sync.Pool` tiers so oversized slices do not sit permanently in small buckets.
  - Remember `sync.Pool` caches can be cleared at any GC cycle—never store stateful resources (files, sockets, locks) inside a `sync.Pool`; use reference-counted pools (`caddy.UsagePool` with `Destructor`) when deterministic cleanup is required.
