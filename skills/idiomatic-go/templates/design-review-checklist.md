# Go Design & Code Review Checklist

Use this template when reviewing a new Go package, concurrency change, public API, or service refactor. Empirical guardrails come from [corpus-metrics.md](../references/corpus-metrics.md).

## 1. Packages, Dependencies, and API Surface
- [ ] **Cohesive package scope**: Package models a domain capability, not a horizontal layer (`models/`, `utils/`).
- [ ] **Minimal dependencies**: Standard library used before adding third-party packages; no unnecessary external imports in core packages (target: external imports p90 <= 12 per package).
- [ ] **Small public surface**: Internal mechanics stay unexported; zero-value behavior is either safe out of the box or explicitly documented as requiring `New...()`.
- [ ] **Small consumer interfaces**: Interfaces have 1–3 methods where feasible (corpus: 80.27% <= 3 methods); optional capabilities use separate small interfaces + type assertions rather than fat interfaces.
- [ ] **Compile-time interface checks**: `var _ Interface = (*Impl)(nil)` guards interface satisfaction next to implementations.
- [ ] **Receiver consistency**: Mutable or lock/atomic-bearing types use pointer receivers exclusively; no copying of `sync.Mutex` or `atomic` values.
- [ ] **Exported docs**: Exported types (>= 80% target) and functions document concurrency safety, zero-value preconditions, and lifecycle order.

## 2. Functions and Error Handling
- [ ] **Short, flat functions**: Happy path stays unindented via early error returns (target: median <= 15 lines, p90 <= 55 lines, >= 85% <= 50 lines).
- [ ] **Explicit errors**: Runtime, I/O, validation, and cancellation failures return `error`; no `panic()` for recoverable inputs (target: <= 1.5 panics / KLOC).
- [ ] **Actionable error contracts**: Expected failure modes expose sentinel `Err...` values or typed errors; wrapping uses `%w` intentionally across boundaries and omits it where encapsulation requires hiding internals.
- [ ] **No dropped errors**: Cleanup/flush/close errors are checked, joined, or explicitly documented when ignored.

## 3. Concurrency, Lifecycle, and Allocations
- [ ] **Owned goroutines**: Every `go` statement has an owner, a stop signal (`<-ctx.Done()` or `close(quitCh)`), and a join point (`sync.WaitGroup` or actor group).
- [ ] **Clean teardown**: Pending timers/tickers are stopped on exit; teardown stops producers before closing downstream storage.
- [ ] **Short critical sections**: Mutexes are never held across blocking I/O, network calls, or arbitrary user callbacks; multi-lock acquisition order is documented on the lock field.
- [ ] **Channel safety**: Notification/response channels are appropriately buffered (often size 1) or paired with cancellation cases in `select` so senders never block orphaned.
- [ ] **Hot-path allocations**: Repeated buffers reuse inline arrays or `sync.Pool` (with slice reset `s[:0]`); stateful handles are never kept in `sync.Pool`.

## 4. Testing and Verification
- [ ] **Proportional test coverage**: Behavioral changes carry matching tests (target: test-to-source LOC >= 0.70; corpus median/agg 1.59).
- [ ] **Table-driven clarity & fakes**: Variant cases use clean table-driven tests; dependencies are exercised via lightweight in-memory fakes rather than brittle mock frameworks.
- [ ] **Concurrency determinism**: Tests synchronize via channels/barriers instead of `time.Sleep`, pass `-race`, and verify no leaked goroutines.
- [ ] **Automated metric check**: Run `node <skill-dir>/scripts/audit-go.mjs <repo-path>` to inspect regressions against corpus guardrails.

`<skill-dir>` is the directory that contains this skill's `SKILL.md`.
