# Metrics & Empirical Methodology

Quantitative metrics turn vague advice ("write small functions", "keep interfaces minimal") into verifiable engineering baselines. Follow these practices so your measurements are honest, reproducible, and useful.

## Statistical Hygiene

1. **Always report percentiles (`median`, `p90`, `p95`), not just means.**
   Code metrics are heavily right-skewed: a handful of parser state machines or generated switch tables will inflate the mean while hiding the fact that 80%+ of functions are under 20 lines.
2. **Strictly separate production code from test code.**
   Test files legitimately have higher assertion/panic/unwrap density, longer table-driven test cases, and different visibility rules. Mixing them corrupts both signals.
3. **Normalize counts per KLOC (1,000 non-blank, non-comment SLOC).**
   Raw counts of `unsafe`, `any`, `panic`, `catch (Exception)`, or `go` statements are meaningless across repos of different sizes. Express rates as `count / (prodSLOC / 1000)`.
4. **Preserve per-repo breakdowns alongside corpus totals.**
   Never hide variance behind a single aggregate. Showing that Repo A has 0.00 `unsafe`/KLOC while Repo B (an async runtime) has 13.0/KLOC teaches *contextual judgment*.

## Universal Metrics Taxonomy

Collect these baseline metrics for almost any language, library, or platform:

| Category | Metrics to Measure | Why It Matters |
| :--- | :--- | :--- |
| **Scale & Testing** | Prod files/SLOC, Test files/SLOC, Test-to-prod SLOC ratio | Measures investment in automated verification |
| **Function / Method Size** | Median, p75, p90, p95 SLOC; % <= threshold; % > 100 lines | Captures decomposition discipline and readability |
| **Contract / Interface Size** | Median, mean, p90 members per interface/trait/protocol; % <= 3 | Measures adherence to interface segregation |
| **Visibility & Encapsulation** | Exported vs. internal/private ratios; `final`/`sealed`/`readonly` adoption | Measures API surface discipline and immutability |
| **Escape Hatches** | Language-specific unsafety/bypass rates per KLOC (`unsafe`, `any`, `@ts-ignore`, `panic`, `@`, `.Result`) | Measures how tightly invariants are enforced |
| **Documentation** | Doc-comment coverage on exported/public types and functions | Measures API self-descriptiveness |
| **Dependencies** | Stdlib vs. external imports per file; fan-out | Measures coupling and supply-chain restraint |

## Additional Metrics for Libraries & Frameworks

When distilling a **library or framework**, supplement the universal metrics with usage- and integration-focused signals:
- **Boundary isolation:** Percentage of files that import the library directly vs. wrapping it behind domain abstractions.
- **Lifecycle & cleanup discipline:** Ratio of resource/subscription/client creations paired with explicit teardown (`Dispose`, `Close`, `AbortSignal`, `unsubscribe`, context cancellation).
- **Error translation:** Whether library-specific errors are caught and mapped at integration boundaries rather than leaking raw transport/driver errors into domain logic.
- **Configuration vs. convention:** Centralization of client/instance setup (single factory/DI registration vs. scattered inline construction).
- **Public API surface (when studying the library itself):** Exported symbols vs. internal helpers, overload/option-object ergonomics, deprecation and migration hooks.

## Avoiding Goodhart's Law

> *"When a measure becomes a target, it ceases to be a good measure."*

Document **justified exceptions** directly in `references/corpus-metrics.md` and `SKILL.md`:
- A protocol client facade (e.g., Redis `IDatabase`) or typed zero-allocation logger (`ILogger`) may legitimately have dozens of interface methods.
- A runtime scheduler or FFI layer may legitimately concentrate `unsafe` blocks—provided they are isolated in small modules with explicit safety invariants.
- A parser or state machine may have a 150-line `switch`/`match` that is clearer intact than artificially shattered into 15 tiny helpers.

Thresholds in `metrics.json` should use **green / warn / review** bands (not rigid pass/fail dogma) so reviewers investigate outliers instead of gaming numbers.
