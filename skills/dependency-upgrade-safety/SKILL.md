---
name: dependency-upgrade-safety
description: Assess changelog, breaking changes, transitive impact, and supply-chain risk before bumping a library, package, framework, or runtime version, then upgrade in verifiable steps. Use when asked to upgrade or bump a dependency, review a Dependabot or Renovate PR, respond to a security advisory, or plan a major-version or runtime migration.
metadata:
  version: "2.0.0"
  tags: "development, maintenance"
---

# When to use

Use this skill before changing a dependency version: a single package bump, a bot-generated upgrade PR, a security fix, a framework major version, or a language runtime upgrade. The goal is a decision (upgrade now, upgrade with changes, defer) backed by what actually changed between the two versions and where this codebase touches it.

# Workflow

1. **Pin down the facts.** Current resolved version (from the lockfile, not the manifest range), target version, whether the dependency is direct or transitive, and why the upgrade is wanted (security fix, bug fix, feature, staying current).
2. **Find how the codebase uses it.** Search for imports and call sites, configuration keys, CLI invocations, and plugins that extend it. A dependency used through two functions has a different risk than a framework.
3. **Read what changed between the exact versions.** In order of reliability: the migration or upgrade guide, release notes for every version in the range (not only the target), the changelog, then the commit diff or compare view. For a major bump with no notes, read the diff of the public API.
4. **Map each breaking or behavioral change to a call site** or state that the codebase does not use it. This list is the core of the assessment.
5. **Check the dependency tree.** Run the package manager's "why" command (`npm ls <pkg>`, `pnpm why`, `cargo tree -i`, `go mod why`, `pip show`, `dotnet list package --include-transitive`). Look for peer-dependency conflicts, duplicate major versions, and required minimum runtime or toolchain versions.
6. **Check the release itself** using [`references/risk-signals.md`](references/risk-signals.md): age, maintainer changes, install scripts, yanked or deprecated versions.
7. **Upgrade in the smallest verifiable step,** then verify as below.
8. **Report** the decision, the required code changes, what was verified, and the rollback.

# Rules

- **One dependency (or one tightly coupled group) per change.** A PR that bumps twenty packages cannot be bisected or reverted cleanly. Framework families that must move together are one group.
- **Step through majors.** Going from v2 to v5, stop at the last minor of each major, clear deprecation warnings, then cross. Deprecation warnings in the old version are the migration guide.
- **Do not trust semver alone.** Patch releases do break things. Read the notes for any dependency on a critical path (auth, crypto, serialization, database driver, build toolchain).
- **Read the lockfile diff.** It should change the target and its required transitive packages only. Unrelated movement means the resolver re-resolved more than intended; restrict the update to the one package.
- **Do not take a version published in the last few days** unless it fixes an actively exploited vulnerability. Recently published versions are where compromised and yanked releases are found.
- **For a security advisory,** first confirm the vulnerable code path is reachable in this codebase, then take the smallest version that contains the fix. If the fix is only in a new major, check for a backport before accepting the migration.
- **Never loosen a version range or delete the lockfile to make an install pass.** Resolve the conflict that the failure reports.
- **Runtime and toolchain upgrades** (Node, Python, .NET, Go, Rust, JDK) also change CI images, Dockerfiles, version files, and the minimum supported version for consumers. Update them in the same change.

# Verification

- Clean install from the lockfile, then full build, type check, and lint. New deprecation warnings are findings.
- Run the full test suite. Then name the call sites from step 4 that tests do not cover and exercise them directly.
- For serialization, database, HTTP, and crypto libraries, check wire and storage compatibility: data written by the old version is readable by the new one, and the reverse if a rollback is possible.
- For build tools and bundlers, compare output (bundle size, emitted targets, generated files) before and after.
- State what you could not verify.

# Output format

```text
Upgrade: express 4.19.2 -> 5.1.0 (direct, 14 call sites)
Decision: upgrade with changes
Breaking changes that apply here:
  - `req.query` is now read-only: src/middleware/normalize.ts:22 assigns to it.
  - Rejected promises in handlers now reach the error middleware:
    removes the need for wrapAsync in src/routes/*.ts (optional cleanup).
Breaking changes that do not apply: path-to-regexp syntax (no wildcard routes).
Tree: no peer conflicts; requires Node 18+ (project is on 22).
Verified: build, 412 tests, manual check of the upload route.
Not verified: behavior behind the production proxy.
Rollback: revert this commit; no data format change.
```

# Supporting material

Read [`references/risk-signals.md`](references/risk-signals.md) for the signals that raise or lower upgrade risk, including supply-chain checks on the release itself.
