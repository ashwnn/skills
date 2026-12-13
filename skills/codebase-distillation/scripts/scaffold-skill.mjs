#!/usr/bin/env node
// Scaffolds a new distilled Agent Skill directory compliant with the Agent Skills
// specification (agentskills.io) and repository skills.config.json rules.
// Zero external dependencies; runs under Node or Bun.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ALLOWED_KINDS = new Set(["language", "library", "framework", "domain"]);

function usage() {
  console.log(`Usage:
  bun scaffold-skill.mjs --name <skill-slug> [--kind language|library|framework|domain] [--out <skills-dir>] [--dry-run]

Options:
  --name <slug>     Required. Lowercase kebab-case skill name (e.g., idiomatic-python, fastapi-patterns).
  --kind <kind>     Target kind: language | library | framework | domain (default: language).
  --out <dir>       Parent skills directory (default: ./skills).
  --dry-run         Print files that would be created without writing to disk.
  --help, -h        Show this help message.
`);
}

function parseArgs(argv) {
  const args = { name: "", kind: "language", out: "skills", dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--help" || token === "-h") args.help = true;
    else if (token === "--dry-run") args.dryRun = true;
    else if (token === "--name") args.name = argv[++i] ?? "";
    else if (token === "--kind") args.kind = argv[++i] ?? "";
    else if (token === "--out") args.out = argv[++i] ?? "";
    else throw new Error(`Unknown argument: ${token}`);
  }
  return args;
}

function buildFiles(name, kind) {
  const today = new Date().toISOString().slice(0, 10);
  const title = name
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  return [
    {
      rel: "SKILL.md",
      content: `---
name: ${name}
description: Evidence-backed, version-agnostic engineering guidance for ${title} (${kind}), distilled from exemplary production repositories with empirical metrics and an automated audit script. Use when writing, reviewing, or refactoring ${title} code.
metadata:
  version: "1.0.0"
  tags: "${kind}, ${name}, engineering-standards"
---

> \`<skill-dir>\` in the commands below is the directory that contains this \`SKILL.md\`. Run the script from there by path against the target project; do not copy it into the project.

# ${title}

Version-agnostic engineering practices distilled from exemplary ${kind} repositories.

## When to Use

- Designing, implementing, or reviewing ${title} codebases.
- Auditing an existing repository against empirical quality baselines.

## Core Principles

1. **TODO:** Add empirically backed architectural and boundary principles.
2. **TODO:** Add core lifecycle, concurrency, and resource-management rules.
3. **TODO:** Add error handling, public API, and testing conventions.

## Empirical Baselines

| Metric | Corpus Median / Range | Target |
| :--- | :--- | :--- |
| Test-to-prod SLOC ratio | TBD | >= TBD |
| Function length (median / p90) | TBD | <= TBD |
| Contract / interface size (median) | TBD | <= TBD |
| Public doc coverage | TBD | >= TBD |

Run the automated auditor:

\`\`\`bash
bun <skill-dir>/scripts/audit-${name}.mjs /path/to/repo --json
\`\`\`

## References & Templates

- Architecture & design: [references/architecture-and-design.md](references/architecture-and-design.md)
- Core mechanics & boundaries: [references/core-mechanics-and-boundaries.md](references/core-mechanics-and-boundaries.md)
- Errors, APIs & testing: [references/errors-apis-and-testing.md](references/errors-apis-and-testing.md)
- Empirical corpus synthesis: [references/corpus-metrics.md](references/corpus-metrics.md)
- Machine-readable baselines: [references/metrics.json](references/metrics.json)
- Design review checklist: [templates/design-review-checklist.md](templates/design-review-checklist.md)
`,
    },
    {
      rel: "references/architecture-and-design.md",
      content: `# Architecture & Design (${title})\n\nDocument enduring module boundaries, dependency direction, type/contract design, and composition patterns observed in the corpus.\n`,
    },
    {
      rel: "references/core-mechanics-and-boundaries.md",
      content: `# Core Mechanics & Boundaries (${title})\n\nDocument lifecycle management, concurrency/async cancellation, resource cleanup, and performance/allocation discipline observed in the corpus.\n`,
    },
    {
      rel: "references/errors-apis-and-testing.md",
      content: `# Errors, APIs & Testing (${title})\n\nDocument error modeling, public API evolvability, testing strategies, and concrete anti-patterns observed in the corpus.\n`,
    },
    {
      rel: "references/corpus-metrics.md",
      content: `# Empirical Corpus Metrics (${title})\n\nSummarize per-repository and aggregate statistics from \`metrics.json\`, including justified domain exceptions.\n`,
    },
    {
      rel: "references/metrics.json",
      content: JSON.stringify(
        {
          schema_version: "1.0.0",
          skill: name,
          target: { name: title, kind, version_agnostic: true },
          generated_at: today,
          corpus: { repositories: [], aggregate: {} },
          thresholds: {},
        },
        null,
        2
      ) + "\n",
    },
    {
      rel: `scripts/audit-${name}.mjs`,
      content: `#!/usr/bin/env node
// Zero-dependency auditor for ${title}. Supports --json and --help.
import { resolve } from "node:path";
import process from "node:process";

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log("Usage: bun audit-${name}.mjs [target-dir] [--json]");
  process.exit(0);
}
const asJson = argv.includes("--json");
const target = resolve(argv.find((a) => !a.startsWith("-")) ?? ".");
const report = { skill: "${name}", target, status: "template", metrics: {} };
if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(\`[${name}] Target: \${target} (implement language/library-specific collectors)\`);
}
`,
    },
    {
      rel: "evals/triggers.json",
      content:
        JSON.stringify(
          {
            should_trigger: [
              `Review this ${title} pull request.`,
              `Design the structure of a new ${title} project.`,
              `Audit this ${title} codebase against good practice.`,
            ],
            should_not_trigger: [
              `Upgrade ${title} to the latest major version.`,
              `Explain what ${title} is.`,
              "Write a commit message for these changes.",
            ],
          },
          null,
          2
        ) + "\n",
    },
    {
      rel: "templates/design-review-checklist.md",
      content: `# ${title} Design Review Checklist\n\n## Architecture & Boundaries\n- [ ] Module and package boundaries isolate domain logic from external dependencies.\n\n## Core Mechanics & Safety\n- [ ] Resource lifecycles, cancellation, and error propagation are explicit.\n\n## Testing & Maintainability\n- [ ] Behavior is verified with deterministic tests proportional to production complexity.\n`,
    },
  ];
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  if (!args.name || !NAME_RE.test(args.name) || args.name.length > 64) {
    throw new Error(`Invalid --name "${args.name}". Must match ${NAME_RE} and be <= 64 chars.`);
  }
  if (!ALLOWED_KINDS.has(args.kind)) {
    throw new Error(`Invalid --kind "${args.kind}". Expected one of: ${[...ALLOWED_KINDS].join(", ")}`);
  }

  const skillDir = resolve(args.out, args.name);
  if (existsSync(skillDir) && !args.dryRun) {
    throw new Error(`Target skill directory already exists: ${skillDir}`);
  }

  const files = buildFiles(args.name, args.kind);
  for (const file of files) {
    const abs = join(skillDir, file.rel);
    if (args.dryRun) {
      console.log(`[dry-run] create ${abs}`);
    } else {
      mkdirSync(resolve(abs, ".."), { recursive: true });
      writeFileSync(abs, file.content, "utf8");
      console.log(`created ${abs}`);
    }
  }
}

try {
  main();
} catch (err) {
  console.error(`error: ${err.message}`);
  process.exit(1);
}
