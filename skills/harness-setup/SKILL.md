---
name: harness-setup
description: Set up, connect, verify, and maintain MCP servers and agent plugins (such as context-mode and basic-memory) across AI coding harnesses (Claude Code, Codex, OpenCode, Antigravity, Gemini CLI, Cursor). Use when bootstrapping a machine or harness, connecting the default MCP/plugin stack, adding a new MCP or plugin to the catalog, or troubleshooting MCP/plugin connections.
metadata:
  version: "1.0.0"
  tags: "setup, mcp, plugins, harness, tooling"
---

# Harness Setup (MCPs & Plugins)

Use this skill to install, connect, and verify your standard MCP servers and agent plugins across local AI coding harnesses without hand-configuring each client from scratch.

## Core rules

1. **Prefer first-party CLIs over hand-editing config files.** Use each harness's own CLI (`claude mcp add`, `codex mcp add`, `opencode plugin add`, `gemini extensions install`, `context-mode setup`, etc.) whenever available. Only edit JSON/TOML config files directly when a harness lacks a CLI, and always merge non-destructively without clobbering unrelated settings or unmanaged entries.
2. **Distinguish plugin+hook bundles from pure MCP servers.**
   - **Plugin + hook bundles** (e.g., `context-mode`) require native plugin/extension installation so hooks and auto-routing work; raw MCP registration is a fallback only.
   - **Pure MCP servers** (e.g., `basic-memory`) use the same stdio/HTTP server definition across harnesses.
3. **Never store secrets in this skill or repository.** Reference environment variables (e.g., `${GITHUB_TOKEN}`) or guide the user through interactive auth/OAuth flows. Never commit tokens, API keys, or local credentials.
4. **Respect environment scope.** Skip `local`-only tools (local vaults, OS-specific hooks) in ephemeral cloud sandboxes unless explicitly requested. Respect `required_zdr` boundaries for any tool that sends data externally.
5. **Be idempotent and honest about verification.** Check what is already installed before modifying config. Never claim an MCP or plugin is working unless you actually verified it; clearly list any manual in-session steps (such as slash commands or client restarts) that cannot be run non-interactively.

## Workflow

1. **Inspect the environment and installed harnesses.**
   - Check OS/shell (note Windows vs macOS/Linux) and whether this is a local machine or an ephemeral cloud sandbox.
   - Detect which harnesses are installed (`claude`, `codex`, `opencode`, `agy`, `gemini`, Cursor, etc.) and ask the user if they want all detected harnesses configured or only specific ones.
   - Check required runtimes (`node -v`, `uv --version` / `uvx --version`, `git --version`).

2. **Load the stack catalog.**
   - Read `references/stack.md` for the current list of MCPs, plugins, prerequisites, per-harness install commands, and verification checks.

3. **Verify and satisfy prerequisites.**
   - Check version requirements (e.g., Node >= 24.15 and Git Bash on Windows for `context-mode`; `uv`/`uvx` for `basic-memory`).
   - If a system runtime is missing or outdated, explain what is needed and confirm with the user before installing or upgrading it.

4. **Install and connect per harness.**
   - For **pure MCPs**: check if the server is already registered in each target harness (`mcp list` or config inspection). If missing, register it via the harness CLI (or merge into its JSON/TOML config if no CLI exists).
   - For **plugins**: run the harness's native plugin/extension installer. If a harness requires an in-session slash command (e.g., Claude Code `/plugin marketplace add` / `/plugin install`), provide the exact copy-ready commands and flag them as pending user action.
   - Where a tool maintains local state (such as `basic-memory`'s Markdown vault), point all local harnesses at the same default project/vault so memory is shared across harnesses.

5. **Verify and report.**
   - Run non-interactive verification checks (`mcp list`, tool CLI status checks, etc.) for each configured harness.
   - Summarize per harness: what was installed/already present, what passed verification, and any required restart or in-session check (e.g., `/ctx-doctor`).

## Adding a new MCP or plugin to the catalog

When the user asks to add a new MCP server or plugin to their standard setup:

1. Update `references/stack.md` with:
   - **Type:** `plugin` (hooks/extensions + optional MCP fallback) or `mcp` (pure stdio/HTTP server)
   - **Scope:** `local` or `cloud-safe` (and `required_zdr` if applicable)
   - **Prerequisites:** required runtimes, minimum versions, or OS notes
   - **Env vars / Auth:** variable names only (never values)
   - **Per-harness install & verification commands**
2. Keep `SKILL.md` concise; all tool-specific details belong in `references/stack.md`.
3. Validate the repository (`bun run validate`) if editing inside the `skills` repo.
