# Upgrade risk signals

## Signals that raise risk

**About the change**
- A major version bump, or a pre-1.0 minor bump (pre-1.0 minors are allowed to break).
- No changelog, or one that is only generated commit titles.
- Release notes mention a rewrite, a new default, a new minimum runtime, a module-format change (CommonJS to ESM), or dropped platform support.
- The dependency sits on a critical path: authentication, cryptography, serialization, database driver or ORM, HTTP server or client, build toolchain.
- It has native bindings or downloads prebuilt binaries at install time.
- It persists data or speaks a wire format (cache, queue, session, migration tooling): old and new versions may need to coexist.

**About this codebase**
- Many call sites, or use of internals, undocumented behavior, monkey-patching, or a fork.
- Tests do not cover the code paths that use the dependency.
- It is a transitive dependency of many direct dependencies, so the blast radius is larger than direct usage suggests.
- The lockfile diff changes resolution for unrelated packages.
- Peer-dependency warnings, or two major versions of the same package after the bump.

**About the release (supply chain)**
- Published within the last few days, with low download counts for that version.
- A new maintainer or publisher, a transferred repository, or a registry package whose contents do not match the tagged source.
- New install or post-install scripts, new network or filesystem access, or a new dependency that is itself new or obscure.
- A package name that differs slightly from the one intended (typosquatting), or a scope change.
- The version was yanked, deprecated, or followed by a quick fix release.
- A license change.

## Signals that lower risk

- A patch release with specific, readable notes, several weeks old, widely adopted.
- A written migration guide or codemod, and deprecation warnings already cleared on the current version.
- The dependency is used through a thin local wrapper, so call sites are few.
- Tests exercise the integration against the real dependency, not a mock of it.
- Development-only tooling whose failure shows up in CI, not production.

## Deciding

| Situation | Action |
| --- | --- |
| Reachable, exploited vulnerability | Upgrade now to the smallest fixed version; verify the affected path |
| Low risk, clear notes | Upgrade, normal verification |
| High-risk signals, no urgency | Defer a short time, or upgrade behind extra verification and a staged rollout |
| Supply-chain signals | Do not upgrade; inspect the published artifact and wait for the ecosystem |
| Major with many applicable breaks | Plan it as its own task, stepping through majors |
