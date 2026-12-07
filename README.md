# Skills

A personal, central repository of [Agent Skills](https://agentskills.io) (`SKILL.md`) synced natively into local AI coding clients (Claude Code, Codex, OpenCode, Antigravity, etc.).

## Layout

| Path | Purpose |
| --- | --- |
| `AGENTS.md` | Setup, sync, and direct-read instructions for cloud and local agents |
| `skills/<name>/SKILL.md` | YAML frontmatter (`name`, `description`, optional metadata) + instructions |
| `skills/<name>/references/`, `templates/` | Supporting Markdown, text, JSON, or YAML files |
| `skills/<name>/scripts/` | Optional helper scripts (`.sh`, `.py`, `.js`, `.mjs`, `.ts`, `.rb`, `.ps1`) |
| `skills.config.json` | Validation rules and default client target directories |
| `scripts/validate-skills.mjs` | Validates frontmatter, naming, extensions, and file sizes |
| `scripts/sync-skills.mjs` | Symlinks (or copies) skills into local client directories |

## Quickstart

```bash
bun install
bun run validate
bun run test
```

## Syncing to local clients

`bun run sync` links skills from `skills/` into your local AI client directories (using directory junctions on Windows so no admin privileges are needed, and standard symlinks on macOS/Linux).

```bash
# Default: sync to ~/.agents/skills
bun run sync

# Sync to specific clients
bun run sync --target claude
bun run sync --target claude,codex,opencode

# Sync to all configured targets (agents, claude, codex, opencode)
bun run sync --all

# Sync to a custom path
bun run sync --target /path/to/project/.claude/skills

# Copy instead of symlinking
bun run sync --target claude --copy

# Remove skills previously synced by this repo that were removed or excluded
bun run sync --target claude --prune

# Preview changes without touching disk
bun run sync --all --dry-run
```

Unmanaged skill directories already present in a target folder are never overwritten or pruned.

### Zero Data Retention (`required_zdr`)

If a skill contains workflow details that should only be exposed to Zero-Data-Retention-cleared providers, add `required_zdr: true` to its frontmatter. `bun run sync` excludes `required_zdr: true` skills by default; pass `--zdr` only when syncing to a ZDR-cleared client:

```bash
bun run sync --target claude --zdr
```

## Cloud agents

Paste this prompt into a cloud coding agent (Claude Code on the web, Codex Cloud, OpenCode, Antigravity, etc.) to bootstrap this repository in its sandbox:

```text
Clone https://github.com/ashwnn/skills.git (or pull if already cloned), read its AGENTS.md, and set up its skills for this environment. Sync the skills to your skill directory (or read matching skills/*/SKILL.md files directly if your runtime doesn't reload skills mid-session), and respect the required_zdr policy.
```

See [AGENTS.md](AGENTS.md) for the full agent setup guide, including Node.js usage (`node scripts/sync-skills.mjs`) when Bun isn't installed and direct-read fallbacks for ephemeral sandboxes.

## Authoring a skill

1. Create `skills/<name>/SKILL.md` where `<name>` is a lowercase kebab-case slug matching the directory name:

   ```yaml
   ---
   name: your-skill-name
   description: Concise description of what this skill does and when to use it.
   version: 1.0.0
   tags:
     - development
   ---

   # When to use
   ...

   # Instructions
   ...
   ```

2. Keep `SKILL.md` concise and put deep reference material in `references/`, templates in `templates/`, and helper scripts in `scripts/`.
3. Run `bun run validate` before committing, then `bun run sync` to update your local clients.
