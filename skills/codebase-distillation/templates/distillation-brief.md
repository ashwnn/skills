# Distillation Agent Brief Template

Use this template to brief a single agent (or parallel per-target agents) to distill a programming language, library, framework, or internal platform into a validated Agent Skill.

---

## Prompt Template

```markdown
You are tasked with downloading and analyzing exemplary, battle-tested repositories for **<TARGET_NAME>** (<language | library | framework | domain>), extracting verifiable quantitative metrics and timeless, version-agnostic engineering principles, and authoring a complete Agent Skill at `<SKILLS_ROOT>/<SKILL_SLUG>/`.

### 1. Clone & Explore Repositories
Shallow-clone (`git clone --depth 1`) into `<SCRATCH_ROOT>/<TARGET_SLUG>/` (never clone inside `<SKILLS_ROOT>`):
1. `<REPO_URL_1>` — <why selected / what it exemplifies>
2. `<REPO_URL_2>` — <why selected / what it exemplifies>
3. `<REPO_URL_3>` — <why selected / what it exemplifies>
4. `<REPO_URL_4>` — <why selected / what it exemplifies>

*(For a library/framework, include the library's own core repo plus 2–3 well-architected real-world consumer repos.)*

### 2. Quantitative Empirical Analysis
Write and run an analysis script in scratch storage over non-generated source files (separating production code from test code) to measure:
- Scale & test-to-source file and SLOC ratios
- Function/method length distribution (median, p90, p95)
- Interface/contract/API surface sizes and visibility/immutability ratios
- Escape-hatch / unsafety / anti-pattern densities per KLOC
- Documentation coverage on exported/public symbols
- Target-specific metrics: <LIST 2–4 METRICS SPECIFIC TO THIS LANGUAGE OR LIBRARY>

Read real source files across all cloned repos to explain *why* these patterns work and document justified exceptions. Keep all guidance **version-agnostic**.

### 3. Author the Skill (`<SKILLS_ROOT>/<SKILL_SLUG>/`)
Follow the Agent Skills specification and `skills.config.json`:
- `SKILL.md`: Valid frontmatter (`name: <SKILL_SLUG>`, `description` with a "Use when ..." clause, `metadata.version: "1.0.0"`, `metadata.tags`), concise body (~4–9 KB, <= 32 KB) using progressive disclosure.
- `references/`: 3 focused deep-dive `.md` files + `corpus-metrics.md` + machine-readable `metrics.json`.
- `scripts/audit-<TARGET_SLUG>.mjs`: Zero-dependency Node/Bun ESM script auditing any repo against the empirical thresholds, with `--help` and `--json` support.
- `templates/design-review-checklist.md`: Practical checklist for design/code reviews.

### 4. Verify & Report
1. Run `scripts/audit-<TARGET_SLUG>.mjs` (text and `--json`) against the cloned repos and confirm calibration.
2. Validate the skill against the repo validator (`bun run validate`).
3. Reply with: repos analyzed (with SHAs), key empirical findings, and files created.
```
