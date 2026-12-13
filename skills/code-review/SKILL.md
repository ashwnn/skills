---
name: code-review
description: Review code changes, diffs, or pull requests for correctness, security, and maintainability, and report findings ranked by severity with evidence. Use when asked to review a diff, PR, branch, or commit range, to self-review changes before opening a PR, or to give a second opinion on someone else's review.
metadata:
  version: "2.0.0"
  tags: "development, review"
---

# When to use

Use this skill to review a diff, pull request, branch, or commit range before merge, including your own changes before you open a PR. For a language-specific deep dive, pair it with the matching `idiomatic-*` skill; for schema changes pair it with `database-migration-safety`; for a new public surface pair it with `api-design-review`.

# Workflow

1. **Establish intent before reading code.** Read the PR description, linked issue, and commit messages. Write down in one sentence what the change is supposed to do. If you cannot, that is the first finding.
2. **Get the real diff.** Use `git diff --merge-base <base>` (or the PR's "files changed"), not the last commit. Note files that are generated, vendored, or lockfiles and skim them only for surprises (a lockfile that changes unrelated packages is a finding).
3. **Read outward from every changed function.** For each changed signature, default, or behavior, find its callers (`rg`/LSP references) and check they still hold. Most missed bugs live in code the diff does not show.
4. **Trace the unhappy paths.** For each new branch, ask what happens on: empty/null input, the second call (idempotency), a concurrent call, a partial failure halfway through, a timeout, and a retry.
5. **Check what is absent.** Missing tests for the risky path, missing migration, missing authorization check on a new route, missing cleanup/rollback, missing docs for a changed contract.
6. **Verify claims you are about to make.** Before reporting a bug, confirm it: read the called function, run the test, or write a three-line repro. If you could not verify, say so and label it a question.
7. **Report** using the format below, then stop. Do not rewrite the PR unless asked.

# What to look for, in priority order

1. **Correctness:** wrong condition or boundary, inverted flag, stale variable after refactor, error swallowed or converted to a success, resource not released on the error path, time zones and integer/float money, ordering assumptions on unordered collections.
2. **Security:** a new entry point without authentication or object-level authorization (can user A pass user B's ID?), untrusted input reaching SQL, shell, file paths, templates, deserializers, or outbound URLs, secrets in code, logs, or error messages, weakened validation or crypto defaults.
3. **Data and compatibility:** schema or serialized-format changes that old code or old data cannot read, changed defaults, removed or renamed public fields, behavior changes behind an unchanged function name.
4. **Concurrency and failure:** check-then-act races, shared mutable state, non-atomic multi-step writes, unbounded retries, missing timeouts on network calls.
5. **Performance, only when it is structural:** a query inside a loop, an unbounded result set loaded into memory, work moved onto a hot path, an accidental O(n²).
6. **Tests:** they fail without the change, they assert behavior and not implementation, and they cover the failure path that motivated the change.
7. **Maintainability, only when load-bearing:** a name that states the opposite of the behavior, duplicated logic that must now be changed in two places, dead code left reachable.

Do not report: formatting, import order, or anything a linter or formatter owns; personal style preferences; speculative "what if requirements change" redesigns; praise padding.

# Severity and output format

Rank each finding and lead with the highest:

- **Blocker:** will cause incorrect behavior, data loss, a security hole, or an outage. Must be fixed before merge.
- **Should fix:** a real defect or risk with limited blast radius, or a missing test for a risky path.
- **Consider:** a suggestion the author may reasonably decline.
- **Question:** you could not determine the behavior and the answer changes the verdict.

For each finding give: `path:line`, one sentence stating what goes wrong and under which input or sequence, the evidence (the caller, the failing case, the doc), and the smallest fix. Example:

```text
Blocker — src/billing/refund.ts:88
`amount > order.total` lets a refund equal to the total through twice: the
check runs before the first refund is committed, so two concurrent requests
both pass. Evidence: `refundOrder` has no transaction or row lock, and
`POST /refunds` is not idempotent. Fix: lock the order row
(`SELECT ... FOR UPDATE`) and compare against `total - refunded_total`.
```

End with a one-line verdict: approve, approve after the listed fixes, or request changes, plus anything you did not review (files skipped, paths you could not run).

# Supporting material

Read [`references/checklist.md`](references/checklist.md) when the change touches authentication or authorization, data migrations, public APIs, concurrency, or dependency versions. It has a narrower checklist for each.
