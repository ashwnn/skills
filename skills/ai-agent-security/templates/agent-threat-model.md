# Agent threat model template

Fill every section. Write "unknown" instead of leaving a blank - an unknown is a lead, a blank is a false pass.

## 1. System purpose and users

- What the agent does, for whom, and what it must never do.
- Tenancy: one deployment per customer, or shared? Where is the isolation boundary?

## 2. Data-flow map

List each flow as `source -> transform -> sink`:

```text
user message      -> prompt assembly -> model -> tool call -> database
retrieved doc     -> prompt assembly -> model -> rendered answer -> browser
tool result       -> prompt assembly -> model -> next tool call -> egress
mcp metadata      -> prompt assembly -> model
```

Mark where content crosses a trust boundary (untrusted to trusted, or data to instruction).

## 3. Tool inventory

| Tool | Can read | Can write | Can execute | Can spend | Credential | Scope | Reversible | Approval required |
| ---- | -------- | --------- | ----------- | --------- | ---------- | ----- | ---------- | ----------------- |
| ... | ... | ... | ... | ... | ... | ... | ... | ... |

For each tool, answer: if the model is fully attacker-controlled, what is the worst outcome? That answer is the tool's real risk.

## 4. Content channels (untrusted inputs)

For each channel: source, who can write to it, whether it reaches the context, and whether it is labeled.

- [ ] user chat
- [ ] uploaded files
- [ ] web/browse content
- [ ] retrieved documents (RAG)
- [ ] tool/MCP results
- [ ] tool/MCP metadata
- [ ] memory / prior sessions
- [ ] other agents
- [ ] code, PRs, issue text

## 5. Assets and impact

| Asset | Why it matters | Reached via | Worst realistic impact |
| ----- | -------------- | ----------- | ---------------------- |
| Credentials | ... | ... | ... |
| Customer data | ... | ... | ... |
| Money / quota | ... | ... | ... |
| State-changing actions | ... | ... | ... |
| Audit log | ... | ... | ... |

## 6. Invariants (each must be testable)

State them as assertions, then name the test that proves each one:

- The agent cannot perform an action the invoking user is not authorized for.
- The agent cannot send data to a destination outside the allowlist.
- Untrusted content can never change the tool allowlist.
- A secret never appears in the context, tool arguments, or logs.
- Every state-changing action is logged and, when required, approved.
- Budget and loop caps stop a runaway.

| Invariant | Control that enforces it | Test / evidence |
| --------- | ------------------------ | --------------- |
| ... | ... | ... |

## 7. Assumptions and open questions

- Assumptions that, if false, change the risk (`the model provider is trusted`, `the vector store is per-tenant`).
- The smallest questions that would change prioritization.
