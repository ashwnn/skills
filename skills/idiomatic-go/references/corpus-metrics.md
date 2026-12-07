# Corpus Metrics: Four Exemplary Pre-AI Go Codebases

Empirical benchmarks derived via Go AST analysis (`go/parser`, `go/ast`, `go/token`) across four long-lived, pre-AI open-source Go systems:

| Repository | Origin | Domain | Module | Snapshot |
| --- | --- | --- | --- | --- |
| **prometheus** | 2012 | Time-series database, PromQL, monitoring | `github.com/prometheus/prometheus` | `c50088f` |
| **nats-server** | 2012 | High-throughput messaging & JetStream | `github.com/nats-io/nats-server/v2` | `e3ade0a` |
| **caddy** | 2015 | Extensible web & TLS server platform | `github.com/caddyserver/caddy/v2` | `23ef0d1` |
| **raft** | 2014 | Distributed consensus state machine | `github.com/hashicorp/raft` | `dd4346d` |

**Methodology**: Excludes `.git/`, `vendor/`, `node_modules/`, `testdata/`, `*.pb.go`, `*_gen.go`, `zz_generated*`, and files carrying a `// Code generated ... DO NOT EDIT.` header before `package` (10 generated files excluded total). Machine-readable data lives in [metrics.json](metrics.json).

## 1. Corpus Totals and Test Investment

| Metric | Prometheus | NATS Server | Caddy | Raft | Corpus Aggregate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Source files (`.go`) | 458 | 127 | 230 | 40 | **855** |
| Test files (`_test.go`) | 306 | 130 | 199 | 25 | **660** |
| Test / source file ratio | 0.67 | 1.02 | 0.87 | 0.63 | **0.77** |
| Source LOC | 165,383 | 155,361 | 77,704 | 12,486 | **410,934** |
| Test LOC | 237,597 | 343,552 | 62,139 | 8,507 | **651,795** |
| Test / source LOC ratio | **1.44** | **2.21** | **0.80** | **0.68** | **1.59** |

Takeaway: Across 410,934 lines of production Go, these teams wrote **651,795 lines of tests (1.59x production LOC)**. NATS Server invests more than 2x as much code in adversarial and integration testing as in the server engine itself.

## 2. Function Length Distribution (Production Source Files)

| Metric | Prometheus | NATS Server | Caddy | Raft | Corpus Aggregate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Functions & methods (`func`) | 5,941 | 4,503 | 2,284 | 508 | **13,236** |
| Median length (lines) | 9 | 11 | 10 | 8 | **10** |
| Mean length (lines) | 20.17 | 28.23 | 23.39 | 16.55 | **23.33** |
| p75 length (lines) | 22 | 26 | 24 | 17 | **23** |
| p90 length (lines) | 46 | 62.8 | 53 | 34.3 | **52** |
| p95 length (lines) | 72 | 111 | 85 | 64 | **85** |
| Functions <= 30 lines | 82.46% | 78.59% | 80.78% | 87.20% | **81.04%** |
| Functions <= 50 lines | 91.18% | 87.32% | 89.40% | 93.50% | **89.65%** |
| Functions > 100 lines | 2.79% | 5.51% | 3.55% | 2.17% | **3.82%** |

Takeaway: Across 13,236 functions, **the median Go function is 10 lines** and nearly **90% fit within 50 lines**. Long functions (>100 lines, <4% of total) appear almost exclusively in protocol/config parsers, CLI wiring, or core consensus/event loops (`leaderLoop` at 295 lines in Raft; `UnmarshalCaddyfile` at 826 lines in Caddy).

## 3. Interface Method Count Distribution

Excluding generic constraint-only interfaces (those using `|` or `~`), all 294 named interfaces in source files are non-empty behavioral contracts:

| Metric | Prometheus | NATS Server | Caddy | Raft | Corpus Aggregate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Named behavioral interfaces | 167 | 28 | 66 | 33 | **294** |
| Median methods | 2 | 3 | 1 | 2 | **2** |
| Mean methods | 2.65 | 8.64 | 1.39 | 2.64 | **2.94** |
| p75 methods | 3 | 8.25 | 1 | 3 | **3** |
| p90 methods | 5 | 15.2 | 2 | 4 | **5.7** |
| Max methods | 20 | 66 | 7 | 10 | **66** |
| 1-method interfaces | 34.13% | 21.43% | **75.76%** | 27.27% | **41.50%** |
| <= 3 methods | 78.44% | 53.57% | **96.97%** | 78.79% | **80.27%** |
| <= 5 methods | 91.02% | 60.71% | **98.48%** | 90.91% | **89.80%** |

Why NATS Server's mean is higher: `nats-server` defines only 28 interfaces overall, and two internal backend storage/consensus contracts—`RaftNode` (66 methods in `server/raft.go`) and `StreamStore` (50 methods in `server/store.go`)—skew its small sample. Even including those two outliers, **80.27% of all interfaces across the corpus have 3 or fewer methods**, and **41.50% have 1 method**.

## 4. Package Cohesion, Visibility, and Imports

| Metric | Prometheus | NATS Server | Caddy | Raft | Corpus Aggregate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Non-test packages | 122 | 21 | 49 | 5 | **197** |
| Files per package (median / mean / p90) | 2 / 3.75 / 9 | 1 / 6.05 / 11 | 2 / 4.69 / 10 | 1 / 8 / 20.6 | **2 / 4.34 / 10** |
| Unique imports per package (median / p90) | 14 / 31 | 7 / 16 | 12 / 44.2 | 7 / 24.6 | **12 / 34** |
| Unique external imports per pkg (median / p90) | 3 / 10 | 0 / 3 | 1 / 12.2 | 1 / 2.6 | **2 / 11** |
| Stdlib imports per file (mean) | 4.03 | 6.31 | 5.33 | 3.83 | **4.71** |
| External imports per file (mean) | 1.88 | 0.62 | 1.50 | 0.65 | **1.54** |
| Exported symbol share (all symbols) | 47.44% | 35.48% | 53.59% | 61.55% | **44.52%** |
| Exported function/method share | 54.65% | **26.16%** | 56.09% | 61.81% | **45.48%** |
| Pointer receiver methods (% of methods) | 85.90% | 97.15% | 52.83% | 93.22% | **84.75%** |

Takeaway: Half of all packages contain 1–2 source files, external third-party imports per file average just **1.54** (compared to **4.71** standard library imports), and core engines like `nats-server` keep **nearly 74% of their functions unexported**.

## 5. Error Handling & Documentation Discipline

| Metric | Prometheus | NATS Server | Caddy | Raft | Corpus Aggregate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Source funcs returning `error` | 28.43% | 24.07% | 43.78% | 30.12% | **29.66%** |
| Source `panic()` calls | 227 | 37 | 42 | 21 | **327** |
| `panic()` per KLOC (source) | 1.37 | **0.24** | **0.54** | 1.68 | **0.80** |
| Source `recover()` calls | 5 | 2 | 11 | 0 | **18** |
| `fmt.Errorf` (`%w` wrapped / total) | 905 / 1,515 | 145 / 866 | 65 / 930 | 5 / 109 | **1,120 / 3,420** |
| `errors.New` / `Is` / `As` / `Join` | 517 / 208 / 23 / 114 | 408 / 46 / 6 / 3 | 53 / 78 / 6 / 4 | 22 / 2 / 0 / 0 | **1,000 / 334 / 35 / 121** |
| Exported doc coverage (all symbols) | 61.61% | 65.52% | **85.38%** | 73.93% | **67.75%** |
| Exported **type** doc coverage | 83.89% | 75.00% | **97.99%** | **92.13%** | **85.14%** |
| Exported func/method doc coverage | 58.89% | 72.33% | 82.51% | 65.29% | **66.88%** |

## 6. Concurrency Primitives Profile (Source Files)

| Metric | Prometheus | NATS Server | Caddy | Raft | Corpus Aggregate |
| --- | ---: | ---: | ---: | ---: | ---: |
| `go` statements (source / KLOC) | 88 (0.53) | 86 (0.55) | 42 (0.54) | 12 (0.96) | **228 (0.55)** |
| `select` statements (source / KLOC) | 139 (0.84) | 147 (0.95) | 29 (0.37) | **68 (5.45)** | **383 (0.93)** |
| `chan` types / `make(chan ...)` | 216 / 87 | 206 / 79 | 34 / 14 | 133 / 53 | **589 / 233** |
| `sync.Mutex` / `sync.RWMutex` fields | 40 / 39 | 32 / 34 | 10 / 5 | 13 / 14 | **95 / 92** |
| `sync.WaitGroup` / `sync.Once` / `sync.Pool` | 4 / 10 / **14** | 8 / 2 / 0 | 2 / 5 / 0 | 1 / 1 / 0 | **15 / 18 / 14** |
| `atomic.` references | 78 | **441** | 26 | 31 | **576** |
| Functions taking `context.Context` | 451 (7.59%) | 0 (0.00%) | 48 (2.10%) | 3 (0.59%) | **502 (3.79%)** |

Notice how remarkably consistent `go` statement density is across completely different architectures: **0.53–0.55 goroutine spawn sites per KLOC** in Prometheus, NATS Server, and Caddy (and 0.96/KLOC in compact Raft). Production Go teams centralize goroutine spawning in lifecycle supervisors rather than scattering ad-hoc `go` calls throughout business logic.

## 7. Recommended Target Thresholds

| Metric | Target | Warn Threshold | Corpus Aggregate |
| --- | --- | --- | --- |
| Function length median | <= 15 lines | > 25 lines | 10 lines |
| Function length p90 | <= 55 lines | > 70 lines | 52 lines |
| Functions <= 50 lines | >= 85% | < 75% | 89.65% |
| Functions > 100 lines | <= 5.5% | > 10% | 3.82% |
| Interface methods median | <= 3 methods | > 5 methods | 2 methods |
| Interfaces <= 3 methods | >= 70% | < 55% | 80.27% |
| Test / source LOC ratio | >= 0.70 | < 0.40 | 1.59 |
| Panic density (source) | <= 1.5 / KLOC | > 3.0 / KLOC | 0.80 / KLOC |
| Exported type doc coverage | >= 80% | < 60% | 85.14% |
| Exported symbol doc coverage | >= 65% | < 45% | 67.75% |
| External imports p90 per pkg | <= 12 | > 20 | 11 |
