---
name: code-review
description: Review code changes, diffs, or pull requests for correctness, security, and maintainability.
version: 1.0.0
tags:
  - development
  - review
---

# When to use

Use this skill when asked to review a diff, pull request, or set of code
changes before merge.

# Instructions

1. Read the full diff, not just the hunks with the largest changes.
2. Identify correctness bugs first: wrong logic, unhandled edge cases,
   off-by-one errors, race conditions.
3. Check security implications: input validation, injection, authZ/authN,
   secret handling.
4. Flag maintainability issues only if they are load-bearing (confusing
   naming that will cause a future bug, missing test coverage for a risky
   path) — do not nitpick style covered by a linter.
5. Separate "must fix" from "consider" in your findings.

# Supporting material

Read `references/checklist.md` when the change touches authentication,
data migrations, or public APIs — it has a narrower checklist for those.
