---
name: idiomatic-go
description: Author, refactor, and review Go packages, interfaces, concurrency lifecycles, error handling, and tests using enduring principles empirically measured across Prometheus, NATS Server, Caddy, and HashiCorp Raft. Use when designing a Go module or service, reviewing a Go PR, debugging goroutine leaks or context misuse, or auditing a Go repository.
metadata:
  version: "1.0.0"
  tags: "go, architecture, concurrency, code-review"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Idiomatic Go

Apply these version-agnostic engineering principles when designing, implementing, refactoring, or reviewing Go codebases. Every threshold and heuristic is anchored in an AST audit of four long-lived, pre-AI Go systems (`prometheus`, `nats-server`, `caddy`, and `hashicorp/raft` — 855 source files, 410,934 source LOC, 651,795 test LOC, 13,236 source functions, and 294 named interfaces).

## When to use

- Designing new Go packages, public APIs, interfaces, or service lifecycles.
- Reviewing Go diffs for goroutine leaks, lock contention, over-abstraction, or panic misuse.
- Auditing an existing Go repository's structural health against empirical benchmarks.

## Core decision rules

1. **Keep functions small and flat**: Guard invalid states and return errors early so the happy path hugs the left margin. Target median <= 15 lines and p90 <= 55 lines (corpus: median 10, p90 52, 89.65% <= 50 lines).
2. **Keep interfaces tiny and consumer-owned**: Define 1–3 method interfaces for what a caller needs; extend behavior with optional capability interfaces and type assertions instead of bloating core interfaces (corpus: median 2 methods, 41.50% single-method, 80.27% <= 3 methods). Add compile-time checks (`var _ Interface = (*Type)(nil)`).
3. **Encapsulate aggressively, depend conservatively**: Organize packages by domain capability (corpus median: 2 source files per package), keep internal machinery unexported (44.52% exported overall; 26.16% exported functions in `nats-server`), and prefer the standard library over shallow external dependencies.
4. **Make zero values safe—or warn loudly**: Structs holding `sync.Mutex` or atomic counters should work at zero value; if initialization is mandatory, expose `New...()` and document the precondition on the type. Never mix pointer and value receivers on stateful/locked types.
5. **Never spawn an unowned goroutine**: Every `go` statement needs a lifecycle owner, a stop channel or `context.Context`, and a deterministic join point (`sync.WaitGroup` or actor group). Broadcast shutdown via `close(quitCh)` and stop producers before closing downstream stores.
6. **Keep locks short and ordered**: Never hold a mutex across blocking I/O or external callbacks. Document lock acquisition order directly on struct fields when multiple locks exist. Use channels + `select` for coordination/state machines and `sync.Mutex` / `sync/atomic` for guarded state.
7. **Return `error`; reserve `panic` for broken invariants**: Return explicit errors for all I/O, input, timeout, and validation failures (29.66% of corpus functions return `error`; `panic` density is only 0.80/KLOC). Use `panic` strictly for programmer contract bugs at setup or unrecoverable internal state corruption.
8. **Document exported types and contracts**: Target >= 80% doc coverage on exported types (corpus: 85.14%; 97.99% in Caddy, 92.13% in Raft). State concurrency safety, zero-value rules, and call ordering explicitly.
9. **Test with tables and in-memory fakes**: Target >= 0.70 test-to-source LOC ratio (corpus aggregate: 1.59). Prefer table-driven cases and real in-memory fakes of narrow interfaces over heavy mocking frameworks, and verify concurrency with `-race` and leak checks instead of `time.Sleep`.

## Review & authoring workflow

1. **Measure baseline health** (when auditing or refactoring an existing repo):
   ```sh
   node <skill-dir>/scripts/audit-go.mjs /path/to/go-repo
   ```
   Pass `--json` for machine-readable output or `--exclude dir1,dir2` to skip additional folders. Inspect the flagged `WARN`/`REVIEW` checks, longest functions, and largest interfaces.
2. **Evaluate package & interface seams**: Check `references/architecture-and-packages.md` before introducing new packages, interfaces, or third-party imports.
3. **Verify concurrency & memory lifecycle**: Check `references/concurrency-and-lifecycle.md` for every goroutine, channel, mutex, timer, and `sync.Pool`.
4. **Verify errors, docs, and tests**: Check `references/errors-apis-and-testing.md` and walk through `templates/design-review-checklist.md` before approving changes.

## Quick empirical targets

| Signal | Corpus Aggregate | Recommended Target | Warning Threshold |
| --- | --- | --- | --- |
| Function length (median / p90) | 10 / 52 lines | <= 15 / <= 55 lines | > 25 / > 70 lines |
| Functions <= 50 lines | 89.65% | >= 85% | < 75% |
| Interface methods (median / <= 3) | 2 / 80.27% | <= 3 / >= 70% | > 5 / < 55% |
| Test / source LOC ratio | 1.59 | >= 0.70 | < 0.40 |
| `panic()` density (source) | 0.80 / KLOC | <= 1.5 / KLOC | > 3.0 / KLOC |
| Exported type doc coverage | 85.14% | >= 80% | < 60% |
| External imports p90 per package | 11 | <= 12 | > 20 |

## Supporting material

- [references/architecture-and-packages.md](references/architecture-and-packages.md) — package boundaries, dependency inversion, small interfaces, zero-value usefulness, struct layout, and receivers.
- [references/concurrency-and-lifecycle.md](references/concurrency-and-lifecycle.md) — goroutine ownership, shutdown coordination, lock vs. channel trade-offs, context boundaries, and allocation discipline.
- [references/errors-apis-and-testing.md](references/errors-apis-and-testing.md) — explicit error design, sentinel vs. wrapped errors, doc contracts, table-driven tests, in-memory fakes, and anti-patterns.
- [references/corpus-metrics.md](references/corpus-metrics.md) — full empirical breakdown across Prometheus, NATS Server, Caddy, and HashiCorp Raft.
- [references/metrics.json](references/metrics.json) — machine-readable AST dataset and target thresholds consumed by the audit script.
- [scripts/audit-go.mjs](scripts/audit-go.mjs) — zero-dependency Node/Bun ESM script to audit any Go repository against the corpus metrics.
- [templates/design-review-checklist.md](templates/design-review-checklist.md) — ready-to-use checklist for Go code and design reviews.
