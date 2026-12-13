---
name: codebase-distillation
description: Empirically analyze exemplary open-source or internal repositories (for a language, library, framework, or domain), extract quantitative metrics and timeless engineering principles, and package them into a validated Agent Skill with references, metrics, templates, and an automated audit script. Use when turning real-world codebases into reusable engineering guidance or coding skills.
metadata:
  version: "1.0.0"
  tags: "meta, skills, code-analysis, libraries, architecture, engineering-standards"
---

> `<skill-dir>` in the commands below is the directory that contains this `SKILL.md`. Run the script from there by path against the target project; do not copy it into the project.

# Codebase Distillation

Turn exemplary real-world repositories—whether for a **programming language**, a **library or framework**, an **SDK**, or an **architectural domain**—into an evidence-backed, version-agnostic Agent Skill.

Unlike opinion-based style guides, codebase distillation grounds every rule in **verifiable corpus metrics** and **real production source code** from battle-tested repositories.

## When to Use

- Distilling idiomatic engineering practices for a programming language (e.g., Go, Rust, .NET, TypeScript, PHP).
- Learning how to use or architect with a specific library or framework (e.g., TanStack Query, SQLAlchemy, FastAPI, gRPC, OpenTelemetry) by studying the library's own source, official examples, and exemplary consumer apps.
- Codifying an organization's golden-path patterns from its most reliable internal services into a reusable skill.
- Creating a skill that pairs qualitative guidance with empirical benchmarks (`metrics.json`) and a runnable audit script (`scripts/audit-*.mjs`).

## Core Workflow

Execute these six phases in order. For multiple independent targets (e.g., several languages or libraries), run one isolated agent per target in parallel using [templates/distillation-brief.md](templates/distillation-brief.md).

### Phase 1: Scope & Corpus Selection
1. Classify the target as **language**, **library/framework**, or **internal platform/domain**.
2. Select **3–5 exemplary repositories** that are large, battle-tested, and widely recognized for high engineering quality. Prefer pre-AI or canonical, long-lived codebases where design trade-offs have survived years of maintenance.
   - For a **library/framework**, combine: (a) the library's own core repository (to understand invariants, extension points, and intended idioms) and (b) 2–3 respected real-world consumer repos or official reference apps (to see clean integration patterns).
3. Define explicit **non-goals**: keep guidance **version-agnostic** (focus on enduring mental models, boundary design, and invariants rather than fleeting minor-release syntax trivia).
4. See [references/corpus-selection.md](references/corpus-selection.md) for selection criteria and file-exclusion rules.

### Phase 2: Isolated Acquisition
1. Clone repositories into a **scratch or temporary directory outside the target workspace** so external code never pollutes the skills repository.
2. Use shallow clones (`git clone --depth 1 <url>`) for speed; use sparse checkout (`--filter=blob:none --sparse`) only for massive monorepos.
3. Record the exact repository URL and short commit SHA for reproducibility in `references/metrics.json`.

### Phase 3: Quantitative Empirical Measurement
1. Write a deterministic script (Node/Bun ESM or Python) in scratch storage to scan non-generated source files and separate **production code** from **test code**.
2. Measure distributions—**median, p90, p95** (never means alone)—and normalize rate metrics **per KLOC** (thousand source lines of code).
3. Capture both universal metrics (test ratio, function/method length, interface/contract size, doc coverage, escape-hatch density) and target-specific metrics (e.g., concurrency primitives, `unsafe`/`any` density, library hook/middleware depth, boundary validation).
4. Record raw per-repo data, corpus aggregates, and calibrated thresholds in `references/metrics.json` following [templates/metrics-schema.json](templates/metrics-schema.json).
5. See [references/metrics-and-methodology.md](references/metrics-and-methodology.md) for statistical hygiene and avoiding Goodhart's Law.

### Phase 4: Qualitative Source Reading
Numbers show *what* great codebases look like; reading code explains *why*.
1. Inspect real files across every cloned repository covering:
   - **Architecture & modularity:** package/module boundaries, dependency direction, extension points.
   - **Core mechanics:** ownership/lifecycle, concurrency/async cancellation, state management, resource cleanup.
   - **Boundaries & errors:** input validation, error propagation, public API evolvability, avoiding leaky abstractions.
   - **Testing:** determinism, fakes vs. mocks, contract/property/compile-fail tests.
2. Explain **legitimate exceptions** observed in the corpus (e.g., why a protocol facade has a wide interface or why a runtime core has higher `unsafe` density) so the skill teaches judgment rather than dogma.
3. Extract concrete **anti-patterns** with before/after mental models.

### Phase 5: Progressive-Disclosure Skill Authoring
Structure the output to comply with the Agent Skills specification (`agentskills.io`) and repository validation rules (see [references/skill-packaging-spec.md](references/skill-packaging-spec.md)). You can bootstrap the folder with `scripts/scaffold-skill.mjs`:

```bash
bun <skill-dir>/scripts/scaffold-skill.mjs --name <skill-slug> --kind <language|library|framework|domain> --out <skills-dir>
```

Standard layout:
- `SKILL.md` — Concise entry point (~4–9 KB, well under size limits): when to use, decision rules, target metric table, and pointers to supporting files.
- `references/` — 3–4 focused deep-dive guides (architecture, core mechanics/boundaries, errors/APIs/testing) + `corpus-metrics.md` + machine-readable `metrics.json`.
- `scripts/audit-<target>.mjs` — Zero-dependency runnable script that audits any codebase against the empirical thresholds and supports `--json` output.
- `templates/design-review-checklist.md` — Actionable checklist for code and design reviews.

### Phase 6: Calibration & Validation
1. **Self-calibrate the audit script:** Run `scripts/audit-<target>.mjs` (both human-readable and `--json`) directly against the cloned reference repositories and confirm its numbers align with the corpus analysis.
2. **Validate the skill package:** Run the repository's validator (e.g., `bun run validate` and `bun run test`) to verify frontmatter fields, slug naming, file counts, byte limits, and allowed extensions.
3. **Sync to clients:** Run `bun run sync` when ready to expose the new skill to local AI coding clients.

## Decision Rules

- **Evidence over folklore:** Never state a threshold ("keep functions under 20 lines") unless it is backed by measured corpus percentiles.
- **Version-agnostic by default:** Anchor rules in timeless principles (composition, immutability, explicit lifecycles, narrow contracts). Only mention version-specific features if the target itself is a specific major version of a library.
- **Separate prod from tests:** Never blend test-file metrics (which legitimately have longer table-driven functions, `.unwrap()`, or looser assertions) with production metrics.
- **Zero-dependency audit scripts:** Keep `scripts/audit-*.mjs` self-contained (standard Node/Bun built-ins only) so any agent or developer can run it immediately without `npm install`.

## Progressive Disclosure Map

- Choosing repos & filtering generated noise: [references/corpus-selection.md](references/corpus-selection.md)
- Metrics taxonomy & statistical rigor: [references/metrics-and-methodology.md](references/metrics-and-methodology.md)
- Agent Skills spec & packaging checklist: [references/skill-packaging-spec.md](references/skill-packaging-spec.md)
- Reusable brief for delegating a distillation run: [templates/distillation-brief.md](templates/distillation-brief.md)
- Standard JSON schema for `metrics.json`: [templates/metrics-schema.json](templates/metrics-schema.json)
- Skill scaffolding utility: [scripts/scaffold-skill.mjs](scripts/scaffold-skill.mjs)
