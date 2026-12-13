---
name: api-design-review
description: Review a proposed or changed REST, GraphQL, RPC, or tool/function API surface for consistency, evolvability, and misuse resistance, and return concrete findings with proposed shapes. Use when designing a new endpoint or schema, reviewing an OpenAPI/GraphQL/protobuf or tool-schema change before it ships, or deciding whether a change is breaking.
metadata:
  version: "2.0.0"
  tags: "development, api"
---

# When to use

Use this skill before an API surface is published to consumers: a new or changed HTTP endpoint, GraphQL type or mutation, RPC method, webhook payload, or LLM tool/function schema. An API is expensive to change after the first external caller, so the review happens on the contract, not the implementation.

# Workflow

1. **Collect the contract.** Get the schema (OpenAPI, SDL, `.proto`, JSON Schema) or write the request and response examples out by hand. Review examples, not prose.
2. **Find the house style.** Read two or three existing endpoints in the same surface. Consistency with them beats any external convention.
3. **Write the caller's code.** Sketch the three most common calls from the consumer's side, including one failure. Friction you feel here is a finding.
4. **Walk the checks below.**
5. **Classify compatibility** of each change using [`references/evolvability.md`](references/evolvability.md).
6. **Report** each finding with the current shape, the problem it causes for a caller, and the proposed shape.

# Checks

**Naming and shape**
- One casing, one pluralization rule, one ID style across the surface. Names describe the domain, not the storage (`customer`, not `tbl_cust_row`).
- The same concept has the same name and type everywhere (`created_at` is always an RFC 3339 UTC timestamp, never a mix of epoch seconds and strings).
- Units are in the name or the type: `timeout_ms`, `amount_minor` plus `currency`. Money is never a float.
- Booleans that will grow a third state are enums from the start (`status: "active" | "suspended"`, not `is_active`).
- Related fields are grouped into an object so they can be absent together.

**Requests**
- Required fields are the true minimum. Every optional field has a documented default.
- No contradictory combinations are representable. Replace mutually exclusive optional fields with a tagged union (`{ "type": "card", "card": {...} }`).
- Server-owned values (IDs, timestamps, owner, tenant, price) are not accepted from the client.
- Unsafe operations that may be retried accept an idempotency key, and the behavior on replay is specified.
- Partial updates say how to clear a field (explicit `null` versus omitted).

**Responses and errors**
- Errors are machine-readable: a stable `code`, a human `message`, and field-level `details` for validation. Callers must never parse the message.
- Status codes or error types distinguish "fix your request" from "retry later" from "not allowed". Rate-limit and retry guidance is explicit (`Retry-After`).
- Lists are paginated from day one with an opaque cursor, a maximum page size, and a stable order. No endpoint returns an unbounded array.
- A create or update returns the resulting resource, so callers do not need a follow-up read.
- Long-running work returns an operation resource to poll, not a held-open request.

**Misuse resistance**
- For each operation: what is the worst a confused or malicious caller can do with valid credentials? Check object-level authorization (another tenant's ID), mass assignment of fields the caller should not set, and enumeration via error differences.
- Dangerous operations are hard to trigger by accident: bulk delete needs an explicit filter, never "empty filter means everything".
- Limits exist for body size, batch size, page size, query depth or cost, and string lengths, and are documented.

**Tool and function schemas for LLMs**
- The description states when to call the tool and when not to, not only what it does.
- Parameters are flat, few, and typed with enums where the set is closed. Free-text parameters that encode structure are a finding.
- The tool validates its own arguments and returns an error the model can act on. It never trusts the model to respect a description.
- Destructive tools are separate from read tools so they can be permissioned separately.

# Output format

```text
[Breaking | Should fix | Consider] <operation or field>
Current:  POST /refunds { "amount": 12.5 }
Problem:  float money loses cents, and no currency means the amount is ambiguous.
Proposed: POST /refunds { "amount_minor": 1250, "currency": "CAD" }
```

Finish with the compatibility verdict (additive, breaking with a migration path, or breaking without one) and the open questions the designer must answer before publishing.

# Supporting material

Read [`references/evolvability.md`](references/evolvability.md) to classify a change as breaking or safe and to plan a deprecation.
