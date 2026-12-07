# Standard MCP & Plugin Stack

Catalog of MCP servers and agent plugins to install and connect across harnesses.

---

## 1. `context-mode` (Plugin + Hooks + MCP)

- **Repository:** `https://github.com/mksglu/context-mode`
- **Type:** Plugin + Hooks + MCP bundle (100% local SQLite FTS5, zero telemetry)
- **Scope:** `local`
- **Purpose:** Sandboxes verbose terminal/tool output locally so only concise summaries enter the context window.
- **Prerequisites:**
  - Node.js `>= 24.15.0` (`node -v`)
  - Windows: Git for Windows (Git Bash) available for shell tool execution

### Per-harness setup (prefer native plugin so hooks work)

- **Claude Code** *(in-session slash commands — present to user to run inside Claude Code, then restart)*:
  ```text
  /plugin marketplace add mksglu/context-mode
  /plugin install context-mode@mksglu/context-mode
  ```
- **Codex CLI:**
  ```bash
  codex plugin marketplace add mksglu/context-mode
  codex plugin add context-mode@context-mode
  ```
  *(Alternative helper if global hooks need setup: `npm i -g context-mode && context-mode setup --agents codex`)*
- **OpenCode:**
  ```bash
  opencode plugin add context-mode
  ```
- **Gemini CLI:**
  ```bash
  gemini extensions install https://github.com/mksglu/context-mode
  ```
- **Antigravity (`agy`) / other harnesses:**
  ```bash
  npm i -g context-mode
  context-mode setup
  ```
- **Raw MCP fallback** *(only when a harness does not support plugins/hooks — tools work, but automatic hook routing will not)*:
  - Command: `npx`
  - Args: `["-y", "context-mode"]`
  - Claude CLI fallback: `claude mcp add context-mode -- npx -y context-mode`
  - Codex CLI fallback: `codex mcp add context-mode -- npx -y context-mode`

### Verification
- In-session (Claude Code / supported harnesses): run `/ctx-doctor`.
- CLI check: confirm `context-mode` appears in the harness's MCP/plugin list.

---

## 2. `basic-memory` (Pure MCP Server)

- **Repository:** `https://github.com/basicmachines-co/basic-memory`
- **Type:** Pure stdio MCP server (100% local Markdown vault + SQLite index, zero telemetry)
- **Scope:** `local`
- **Purpose:** Persistent cross-session memory in plain Markdown files. Pointing every local harness to the same Basic Memory installation shares one knowledge base across Claude Code, Codex, OpenCode, and Antigravity.
- **Prerequisites:**
  - `uv` / `uvx` installed (`uv --version`)

### Recommended binary install (faster, offline-safe startup)

```bash
uv tool install basic-memory
```

If installed globally via `uv tool install`, use command `basic-memory` with args `["mcp"]`.
If running ephemerally without installing globally, use command `uvx` with args `["basic-memory", "mcp"]` (add `"--prerelease=allow"` only if `uvx` fails to resolve a FastMCP pre-release dependency).

### Per-harness setup

- **Claude Code:**
  ```bash
  # With global uv tool install (recommended):
  claude mcp add basic-memory -- basic-memory mcp
  # Or ephemeral via uvx:
  claude mcp add basic-memory -- uvx basic-memory mcp
  ```
- **Codex CLI:**
  ```bash
  # With global uv tool install (recommended):
  codex mcp add basic-memory -- basic-memory mcp
  # Or ephemeral via uvx:
  codex mcp add basic-memory -- uvx basic-memory mcp
  ```
  *(Equivalent `~/.codex/config.toml` entry if configuring manually):*
  ```toml
  [mcp_servers.basic-memory]
  command = "basic-memory"
  args = ["mcp"]
  ```
- **OpenCode (`~/.config/opencode/opencode.json` or project `opencode.json`):**
  Merge into the existing JSON without overwriting other keys:
  ```json
  {
    "mcpServers": {
      "basic-memory": {
        "command": "basic-memory",
        "args": ["mcp"]
      }
    }
  }
  ```
- **Antigravity / Cursor / Claude Desktop (JSON `mcpServers` config):**
  Merge into the harness's MCP JSON config:
  ```json
  {
    "mcpServers": {
      "basic-memory": {
        "command": "basic-memory",
        "args": ["mcp"]
      }
    }
  }
  ```

### Verification
- Run `basic-memory status` (or `uvx basic-memory status`) to confirm the local vault and index are healthy.
- Run the harness's MCP list command (e.g., `claude mcp list`, `codex mcp list`) to confirm `basic-memory` is registered.

---

## Harness Quick Reference

Check the harness's own `--help` output first if a CLI subcommand differs in newer versions.

| Harness | Detect CLI | List / Inspect MCPs | Config Fallback Path |
| --- | --- | --- | --- |
| Claude Code | `claude --version` | `claude mcp list` | `~/.claude.json` / `.mcp.json` |
| Codex CLI | `codex --version` | `codex mcp list` | `~/.codex/config.toml` |
| OpenCode | `opencode --version` | inspect config | `~/.config/opencode/opencode.json` |
| Gemini CLI | `gemini --version` | `gemini mcp list` | `~/.gemini/settings.json` |
| Antigravity | `agy --version` | inspect config / CLI help | `~/.gemini/antigravity/mcp_config.json` |
