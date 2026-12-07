# Signals that raise upgrade risk

- The package has no changelog, or the changelog is generated commit titles
  with no summary.
- The major version bump touches a dependency with native bindings
  (compiled/binary artifacts).
- The package is a transitive dependency of many other direct dependencies,
  so the effective blast radius is larger than the direct usage suggests.
- CI for the project does not currently cover the code paths that use this
  dependency.
- The upgrade also changes a lockfile's resolution for unrelated packages
  (indicates a broader dependency-tree shift, not an isolated bump).
