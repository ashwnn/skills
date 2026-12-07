---
name: database-migration-safety
description: Evaluate a database schema migration for lock risk, backfill safety, and zero-downtime compatibility in production.
version: 1.0.0
tags:
  - development
  - database
---

# When to use

Use this skill when reviewing a database schema migration intended to run
against a live, production-sized database.

# Instructions

1. Identify every statement that takes a table lock, and estimate how long
   it would hold that lock at production table size.
2. Check whether adding a column, index, or constraint is done in a way
   that avoids a full-table rewrite where the database engine supports it.
3. For a backfill, confirm it runs in batches with a delay, not a single
   unbounded UPDATE.
4. Confirm the migration is safe to run concurrently with the old
   application code (expand-then-contract pattern for renames/removals).
5. Confirm there is a rollback path, or that the migration is intentionally
   one-way for a stated reason.

# Supporting material

Read `references/lock-patterns.md` for engine-specific locking behavior to
watch for.
