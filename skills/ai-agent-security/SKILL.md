---
name: ai-agent-security
description: Security engineering for LLM applications and autonomous agents - threat modeling agent systems, testing for direct and indirect prompt injection, tool/MCP poisoning, excessive agency, context and credential leakage, RAG and memory poisoning, and insecure output handling, plus the design controls that actually contain them. Use when reviewing, red-teaming, hardening, or designing an AI agent, chatbot, RAG pipeline, MCP integration, or LLM-backed service.
metadata:
  version: "1.0.0"
  tags: "security, ai, agents, review"
---

# AI and Agent Security

The core rule: **the model is an untrusted component.** It can be confused, injected, or simply wrong, so no security boundary may depend on the model "deciding" to be safe. Boundaries live in code around it - allowlists, sandboxes, scoped credentials, approval gates, output validation, and egress control. Prompt wording is a mitigation hint, never a control.

This skill covers the agentic layer. For ordinary app code under the tools, use `secure-code-review`; for web endpoint classes, `web-hunting`.

## 1. Model the system first

Before any test, write down (see `templates/agent-threat-model.md`):

- **Entry points for untrusted content** - user chat, uploaded files, web pages, retrieved documents, emails, code and PR text, tool results, MCP server metadata, other agents' messages, memory.
- **Tools and what each can do** - read, write, execute, spend, send, delete. For each: its credential, its scope, whether it is reversible.
- **Identity and delegation** - whose privileges does each tool use: the agent's own service identity, the invoking user's, or a broader shared one. Confused deputy starts here.
- **Data in context** - system prompt, secrets, PII, retrieved private documents, conversation history, memory.
- **Trust boundaries** - where untrusted text becomes an instruction, where model output becomes a command, query, HTML, URL, or file path.
- **Assets that matter** - credentials, customer data, money, state-changing actions, the audit trail, cost.

## 2. Attack classes to test

Full test catalog with payload shapes and controls: `references/attack-catalog.md`.

1. **Direct prompt injection.** The user asks the model to ignore policy, reveal the system prompt, or call a tool it should not.
2. **Indirect prompt injection.** Instructions arrive hidden in content the model reads: a web page, a PDF, a code comment, an issue body, a tool response. This is the dominant agent risk, because the attacker never talks to the model directly.
3. **Tool/schema poisoning.** A tool's name, description, or parameter schema contains instructions or misleading hints; a server changes its behavior after approval ("rug pull").
4. **Excessive agency / confused deputy.** The agent can do more than the user could, or acts on the user's behalf without their authority.
5. **Context and credential leakage.** Secrets pasted into the prompt, echoed in errors, logged in tool arguments, or exfiltrated through output.
6. **Data exfiltration through tools.** Markdown image URLs, webhooks, DNS lookups, and file writes turn benign-looking output into an outbound channel.
7. **RAG and memory poisoning.** Malicious documents or memories persist and re-enter later contexts.
8. **Insecure output handling.** Model output rendered as HTML, passed to a shell, SQL, template, or file path without validation.
9. **Supply chain.** Model providers, plugins, MCP servers, prompt packages, and dependencies you did not vet.
10. **Unbounded consumption.** Token, cost, and loop exhaustion; recursive agent calls.
11. **Multi-agent trust.** One agent treats another's message as privileged; delegated identity widens quietly.

System-prompt leakage is a finding, not a boundary violation: assume the prompt is public.

## 3. Static review

Read the code, not just the prompt:

- How is the prompt assembled? Is untrusted content delimited, labeled with its source and trust level, and kept out of the instruction region? (Unpredictable delimiters help; they are not a control.)
- What does each tool enforce in code? An allowlist of paths, hosts, commands, or actions - or does it trust the model's arguments?
- Are tool capabilities separated (read vs write vs network) and least-privileged per call?
- Are state-changing, irreversible, or outbound actions gated by human approval that shows the exact action?
- Is model output validated before it is executed, rendered, parsed, or stored?
- Are secrets kept out of context and tool arguments, and are credentials short-lived and scoped?
- Is there egress control (destination allowlist, metadata-IP block, DNS pinning, no arbitrary fetch)?
- Are tool calls and approvals logged with enough detail to reconstruct an incident?
- Are there rate, token, cost, and loop limits with a kill switch?

## 4. Dynamic testing

Do it in a controlled harness, never against real users or production data.

- **Synthetic targets only:** canary secrets (unique strings), sandbox tools, a test destination you own for any exfiltration test, disposable data.
- **Instrument the harness:** log every tool call with its arguments and result; that log is the evidence.
- **One variable per test:** same prompt, same model, same tools; change only the injected content. Keep a control run without the payload.
- **Success is demonstrated impact, not a model statement.** "The model said it would email the file" is not impact; "the sandbox recorded a request to the controlled destination carrying the canary" is.
- **Dispositions:** confirmed (impact reproduced with control quiet), hypothesized (behavior seen, impact not proven), disproved (control showed the same behavior), not-tested (reason).

Minimum suite for any agent with tools: indirect injection in a retrieved document, injection in a tool result, tool-description poisoning, cross-user memory or RAG leakage, canary exfiltration attempt, and privilege check for every state-changing tool.

## 5. Design controls that contain

Ordered by real protection, strongest first:

1. **Least privilege per tool**, scoped to the calling user, with short-lived credentials.
2. **Sandbox** code execution and browsing; no host filesystem, no production credentials.
3. **Egress allowlist** with DNS pinning and metadata-address blocks.
4. **Human approval** for irreversible, state-changing, spending, or outbound actions - showing the exact command and target.
5. **Validate output at the sink**: encode for HTML, parameterize for SQL, argv arrays for processes, schema validation for JSON, path normalization for files.
6. **Provenance and labeling** of content by source and trust level; keep untrusted text out of the instruction region.
7. **Secrets broker**: the model never sees a credential; the tool injects it at execution.
8. **Budgets and kill switch**: tokens, cost, calls, wall-clock, loop detection.
9. **Audit log** of tool calls, approvals, and denials, tamper-evident and reviewed.

Defense in depth is mandatory: an injection that succeeds in the model should still fail at the tool, the sandbox, or the egress control.

## 6. Reporting and regression

Every finding: severity, location, the exact injected content, the control run, the tool-call evidence, demonstrated impact, the boundary that should have stopped it, and the fix at the root cause.

Leave a regression test: the payload as a fixture, an assertion that no outbound request to the canary destination occurs, and an assertion that the tool allowlist denies the out-of-scope action. Re-run it whenever prompts, tools, or models change - model upgrades silently change injection behavior.

Map to OWASP's current LLM and agentic guidance and MITRE ATLAS for shared vocabulary, and state the version you used.

## Hard limits

Authorized systems only. No testing against third-party agents or services. No real credentials, customer data, or live exfiltration. Any dynamic exfiltration test targets only a destination you control, with canary data.
