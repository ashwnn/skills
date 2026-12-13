# Agent Skills Packaging Specification

Every distilled skill must conform to the open Agent Skills specification (`agentskills.io`) and the local repository's `skills.config.json` validation rules.

## Directory Layout

```text
skills/<skill-name>/
├── SKILL.md                             # Required: YAML frontmatter + concise core instructions
├── references/
│   ├── architecture-and-design.md       # Deep dive 1: structure, types, modularity
│   ├── core-mechanics-and-boundaries.md # Deep dive 2: concurrency, lifecycle, performance
│   ├── errors-apis-and-testing.md       # Deep dive 3: errors, public API, testing, anti-patterns
│   ├── corpus-metrics.md                # Human-readable synthesis of empirical findings
│   └── metrics.json                     # Machine-readable per-repo data + target thresholds
├── scripts/
│   └── audit-<target>.mjs               # Zero-dependency runnable codebase auditor
└── templates/
    └── design-review-checklist.md       # Actionable review checklist
```

## Frontmatter Rules

Required fields:
- `name`: Lowercase kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`), max 64 chars, **must match the directory name**.
- `description`: Concise, non-empty summary of *what* the skill does and *when* to activate it (max 1,024 chars).

Top-level fields are limited to the Agent Skills specification: `name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`. Repository-specific fields go under `metadata`, whose values must be strings:
- `metadata.version`: Semver string (`^\d+\.\d+\.\d+$`, e.g., `"1.0.0"`). Bump it when behavior changes.
- `metadata.tags`: Comma-separated lowercase kebab-case tags (e.g., `"rust, architecture"`).
- `metadata.required_zdr`: `"true"` only when the skill is ZDR-restricted.

The `description` must state when to activate the skill ("Use when ..."); the validator rejects descriptions without a trigger clause.

## Trigger Evals

Ship `evals/triggers.json` with at least three `should_trigger` prompts and three `should_not_trigger` near-miss prompts (requests that belong to a neighbouring skill). Replace the scaffolded placeholders with realistic user requests, then measure the description with the repository's trigger eval runner.

## Script Paths

Write commands as `<skill-dir>/scripts/<file>` and say that `<skill-dir>` is the directory containing `SKILL.md`. An agent's working directory is the target project, not the skill folder.

## Progressive Disclosure & Size Budgets

1. **Discovery tier (~100 tokens):** Only `name` and `description` load at startup—make `description` trigger-accurate.
2. **Activation tier (`SKILL.md` body):** Keep concise (~4,000–9,000 bytes; hard repo limit 32,000 bytes). Put core workflow, decision rules, summary threshold table, and links to supporting files here.
3. **On-demand tier (`references/`, `templates/`, `scripts/`):**
   - Keep total supporting files well under the repo limit (aim for 6–10 files; hard limit 20).
   - Keep individual files focused and under 200,000 bytes.
   - Allowed non-script extensions: `.md`, `.txt`, `.json`, `.yaml`, `.yml`.
   - Allowed script extensions (under `scripts/` only): `.sh`, `.py`, `.js`, `.mjs`, `.ts`, `.rb`, `.ps1`.

## Audit Script Contract (`scripts/audit-<target>.mjs`)

A great distilled skill ships an executable tool so agents can *measure* a target repository rather than guessing:
- **Zero external dependencies:** Use only built-in Node/Bun APIs (`node:fs`, `node:path`, `node:process`) so it runs anywhere with `bun` or `node`.
- **Standard CLI interface:**
  - Accepts a target directory path (defaulting to `.`).
  - Supports `--help` / `-h`.
  - Supports `--json` for machine-readable output.
  - Exits `0` on normal report (and optionally non-zero only when `--strict` is passed and hard thresholds fail).
- **Self-calibrated:** Before finishing, run the script against at least two repositories from the analyzed corpus and confirm its metrics match `references/metrics.json`.
