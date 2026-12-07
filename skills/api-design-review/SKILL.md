---
name: api-design-review
description: Review a proposed REST, RPC, or tool/function API surface for consistency, evolvability, and misuse resistance.
version: 1.0.0
tags:
  - development
  - api
---

# When to use

Use this skill when reviewing a new or changed API surface (REST, RPC, or
tool/function schema) before it is published to consumers.

# Instructions

1. Check naming and shape consistency against the rest of the surface
   (casing, pluralization, error format, pagination style).
2. Identify fields or parameters that are ambiguous or allow contradictory
   combinations (mutually exclusive options both required, unclear units).
3. Confirm error responses are structured and distinguishable
   programmatically, not just human-readable strings.
4. Check that required fields are the true minimum; prefer optional with
   defaults over required where reasonable.
5. Consider misuse: what does a caller do that breaks the intended
   invariant, and does the API reject or silently accept it?

# Supporting material

Read `references/evolvability.md` before approving anything you expect to
need to change again within a year.
