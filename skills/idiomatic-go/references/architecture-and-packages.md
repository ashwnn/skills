# Architecture, Packages, and Interfaces

Principles extracted from `prometheus`, `nats-server`, `caddy`, and `hashicorp/raft` on structuring Go codebases so modules stay cohesive, decoupled, and easy to change years later.

## 1. Package Boundaries and Encapsulation

- **Cohesive, purpose-driven packages**: Across 197 non-test packages in the corpus, the median package contains **2 source files** (mean 4.34, p90 10). Split packages by domain responsibility (`tsdb`, `scrape`, `storage`, `promql`), not by technical layer (`models/`, `handlers/`, `interfaces/`, `utils/`).
- **Hide mechanics behind small exported surfaces**: Overall only **44.52%** of top-level symbols are exported. In `nats-server`, only **26.16%** of functions and methods are exported (1,178 exported vs. 3,325 unexported)—its `server` package packs 68 files of internal protocol, routing, and persistence machinery behind clean configuration and lifecycle entry points.
- **Avoid catch-all utility packages**: Keep helpers inside the domain package that owns the concept until two independent packages genuinely share them. When shared utilities exist, give them crisp, singular jobs (e.g., `prometheus/util/pool` for bucketed byte slices, `prometheus/util/zeropool` for type-safe pooling).

## 2. Dependency Discipline and Inversion

- **Prefer the standard library over shallow third-party wrappers**: Across 855 source files, files average **4.71 standard library imports** versus only **1.54 external imports**. Both `hashicorp/raft` (4 direct dependencies in `go.mod`) and `nats-server` (11 direct dependencies for a full distributed broker) treat every external dependency as a long-term liability.
- **Accept small dependencies via copying when trivial and isolated**: As `prometheus/util/zeropool/pool.go` notes directly: *"little copying is better than little dependency"*. Pulling a whole external package for a 40-line helper widens supply-chain, build, and API churn risk.
- **Invert dependencies at architectural seams**: Core engines (`raft`, `prometheus/storage`, `caddy`) define narrow interfaces for what they *require* from collaborators (`raft.FSM`, `raft.LogStore`, `storage.Queryable`, `caddy.Module`) rather than importing concrete backends into the core package.

## 3. Small Interfaces and Optional Capabilities

Empirical proof from 294 named interfaces: **median 2 methods, 41.50% single-method, 80.27% <= 3 methods, 89.80% <= 5 methods**.

- **Design around behavior, not full-object abstractions**:
  - In `caddy/modules.go`, extensibility rests on 1-method interfaces: `Module` (`CaddyModule() ModuleInfo`), `Provisioner` (`Provision(Context) error`), `Validator` (`Validate() error`), and `CleanerUpper` (`Cleanup() error`). A plugin implements only the lifecycle hooks it actually needs.
  - In `caddy/modules/caddyhttp/reverseproxy/reverseproxy.go`, optional transport capabilities (`TLSTransport`, `H2CTransport`, `ProxyProtocolTransport`, `BufferedTransport`) are separate tiny interfaces rather than flags on a monolithic `Transport` interface.
- **Compose larger roles from small building blocks**:
  - In `prometheus/storage/interface.go`, `SampleAndChunkQueryable` embeds `Queryable` and `ChunkQueryable`; `Storage` embeds `SampleAndChunkQueryable`, `Appendable`, and `AppendableV2` alongside `StartTime()` and `Close()`.
  - In `raft/transport.go`, `LoopbackTransport` composes `Transport`, `WithPeers`, `WithClose`, and `WithPreVote`.
- **Evolve interfaces without breaking callers via optional capability assertion**:
  - When `raft` needed `RequestPreVote` and `Close` without breaking existing `Transport` implementations, `raft/transport.go` defined separate 1-method `WithPreVote` and `WithClose` interfaces and checked them at runtime with type assertions.
  - Similarly, `raft/fsm.go` defines `FSM` (3 methods: `Apply`, `Snapshot`, `Restore`) and `BatchingFSM` (embeds `FSM`, adds `ApplyBatch`), checked in `runFSM()` via `batchingFSM, batchingEnabled := r.fsm.(BatchingFSM)`.
- **Enforce interface satisfaction at compile time**: Place `var _ Interface = (*ConcreteType)(nil)` (or `var _ Searcher = noopQuerier{}` as in `prometheus/storage/noop.go` and `var _ CommitTrackingLogStore = &InmemCommitTrackingStore{}` in `raft/inmem_store.go`) next to implementations so signature drift fails the build immediately.
- **When large interfaces are justified**: Only 2 of 294 interfaces in the corpus exceed 20 methods (`nats-server`'s internal `RaftNode` and `StreamStore`). Both are internal engine contracts shared across multiple full-featured storage/replication backends inside one package—never public extension points for external callers.

## 4. Zero-Value Usefulness and Invariants

- **Make the zero value ready to use when possible**: Structs embedding `sync.Mutex`, `atomic.Int64`/`atomic.Uint64`, or zero-ready pools (`zeropool.Pool[T]` explicitly guarantees its zero value is valid) avoid constructor boilerplate and nil-dereference bugs.
- **Document explicitly when the zero value is NOT valid**: When a type requires an initialized map, channel, or background worker, provide a `New...` constructor and state the precondition loudly in the type doc comment—just as `caddy/usagepool.go` warns: *"An empty UsagePool is NOT safe to use; always call NewUsagePool() to make a new one."*
- **Accept interfaces, return concrete structs (unless hiding multiple backends)**: Functions that accept small interfaces (`io.Reader`, `storage.Queryable`, `raft.FSM`) remain easy to test and reuse; constructors that return concrete types expose fields/methods without forcing callers into premature abstraction.

## 5. Composition, Struct Layout, and Receivers

- **Embed to reuse synchronization or orthogonal traits, not to fake class hierarchies**: Embedding a `sync.Mutex` or `deferError` (`raft/future.go`) supplies shared mechanics without virtual dispatch ambiguity. Avoid embedding types whose full method set you do not intend to export as part of your public API.
- **Be deliberate about pointer vs. value receivers**:
  - Stateful engines and synchronized types use pointer receivers consistently (**97.15%** in `nats-server`, **93.22%** in `raft`, **85.90%** in `prometheus`). Never mix value and pointer receivers on the same type when it mutates state or holds locks/atomics (copying a `sync.Mutex` or `atomic` corrupts state).
  - Lightweight value descriptors, IDs, and declarative module types use value receivers cleanly (**47.17%** value receivers in `caddy`, where `ModuleID.Namespace()`, `ModuleID.Name()`, and `CaddyModule()` operate on small immutable values).
- **Keep hot-path struct layout cache- and alignment-aware**: Both `raft/state.go` (`raftState`) and `nats-server/server/client.go` (`client`) group atomically accessed 64-bit counters at the top of the struct with explicit comments noting 64-bit alignment requirements, and pack dense boolean state into bitmask integers (`type clientFlag uint16`).
