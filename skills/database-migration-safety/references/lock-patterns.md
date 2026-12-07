# Locking patterns to watch for

- Adding a column with a non-null default can rewrite the whole table on
  older engine versions; check whether the target engine supports a
  metadata-only add.
- Adding a foreign key or check constraint typically validates existing
  rows under a lock unless added as `NOT VALID` and validated separately.
- Creating an index without a concurrent/online option blocks writes for
  the duration of the build.
- Renaming or dropping a column that the currently deployed application
  still reads or writes will break it; use expand-then-contract instead of
  a single-step rename.
- Long-running transactions elsewhere in the system can be blocked by, or
  block, a migration's lock acquisition — check for lock queueing, not just
  the migration in isolation.
