# Agent Setup & Usage Guide

This repository is a central collection of [Agent Skills](https://agentskills.io) (`skills/<name>/SKILL.md`). Both local and cloud coding agents can sync these skills into their runtime skill directory or read them directly.

## Cloud & Ephemeral Agent Setup

If you were pointed to this repository to load skills in a cloud sandbox or ephemeral container:

1. **Clone or update the repository** (e.g. to `~/skills` or a temporary workspace outside the user's target project):

   ```bash
   git clone https://github.com/ashwnn/skills.git ~/skills
   # or, if already cloned:
   git -C ~/skills pull --ff-only
   ```

2. **Install dependencies** (use `bun` if available, otherwise `npm`):

   ```bash
   cd ~/skills
   bun install   # or: npm install
   ```

3. **Sync skills into your agent runtime's skill directory**:

   `scripts/sync-skills.mjs` runs under both Bun and Node.js. Pick the target that matches your environment:

   ```bash
   # Sync to all standard client directories (~/.agents/skills, ~/.claude/skills, ~/.codex/skills, ~/.config/opencode/skills)
   bun run sync --all
   # or with Node:
   node scripts/sync-skills.mjs --all

   # Sync to a single client or a project-local skill directory
   node scripts/sync-skills.mjs --target claude
   node scripts/sync-skills.mjs --target /path/to/workspace/.claude/skills

   # Use --copy if your container/client does not follow symlinks
   node scripts/sync-skills.mjs --all --copy
   ```

4. **Direct-read fallback (no session restart, no auto-discovery, or offline sandbox)**:

   Many cloud agents only scan skill directories at session startup, or run in sandboxes where installing npm/bun dependencies is blocked. If synced skills are not automatically loaded:
   - List `skills/*/SKILL.md` and read the YAML frontmatter (`name`, `description`) of each skill to identify which skills apply to the user's task.
   - Read the full `skills/<name>/SKILL.md` for relevant skills.
   - Load supporting files under `skills/<name>/references/`, `templates/`, or `scripts/` only when referenced by `SKILL.md` and needed for the task.

5. **Zero Data Retention (`required_zdr`) policy**:

   Skills with `required_zdr: true` in their frontmatter are excluded by default. **Do not** pass `--zdr` and **do not** load `required_zdr: true` skills unless the user explicitly confirms the current environment is ZDR-cleared.

## Repository Layout

- `skills/<name>/SKILL.md` — skill entry point with YAML frontmatter (`name`, `description`, optional metadata) and concise instructions
- `skills/<name>/references/`, `templates/`, `scripts/` — optional supporting material
- `skills.config.json` — validation schema, allowed extensions, size limits, and default sync targets
- `scripts/sync-skills.mjs` — syncs skills into local/cloud client directories (tracks managed entries via `.skills-sync-manifest.json` and never overwrites unmanaged directories)
- `scripts/validate-skills.mjs` — validates every skill against `skills.config.json`

## Authoring or Modifying Skills

When asked to add or edit skills in this repository:

- Ensure `skills/<name>/SKILL.md` has a lowercase kebab-case `name` matching its directory name and a concise `description`.
- Respect limits and allowed file extensions in `skills.config.json`.
- Before finishing, run:

  ```bash
  bun run validate   # or: node scripts/validate-skills.mjs
  bun run test
  ```
