---
name: dependency-upgrade-safety
description: Assess changelog, breaking changes, and upgrade risk before bumping a library, package, or runtime dependency version.
version: 1.0.0
tags:
  - development
  - maintenance
---

# When to use

Use this skill before merging a dependency version bump (library, framework,
runtime, or base image), especially a major version.

# Instructions

1. Read the dependency's changelog/release notes between the current and
   target version, not just the target version's notes.
2. Classify the bump: patch, minor, or major, and note whether the project
   follows semver strictly.
3. Search the codebase for usages of any API the changelog marks as changed
   or removed.
4. Check transitive dependency changes for conflicts with other pinned
   versions.
5. Recommend a test plan proportional to risk: a patch bump on a small
   utility needs less than a major bump on a core framework.

# Supporting material

Read `references/risk-signals.md` for concrete signals that indicate a
bump needs extra scrutiny.
