---
name: database-migration-safety
description: Evaluate a database schema or data migration for lock risk, table rewrites, backfill safety, and compatibility with the application versions running during deploy. Use when writing or reviewing a migration (SQL, Liquibase, Flyway, EF Core, Rails, Prisma, Alembic) that will run against a live production database, or when planning a column rename, type change, or large backfill.
metadata:
  version: "2.0.0"
  tags: "development, database"
---

# When to use

Use this skill when a migration will run against a live, production-sized database: reviewing someone's migration, writing your own, or planning a multi-step schema change. Migrations that pass on a small development database fail in production for two reasons this skill targets: locks held on large or busy tables, and application code that does not match the schema during the deploy window.

# Workflow

1. **Get the SQL that will actually run.** For ORM or changelog tools, render it (`liquibase update-sql`, `dotnet ef migrations script`, `alembic upgrade --sql`, `prisma migrate diff`). Review statements, not the abstraction.
2. **Get the facts about each touched table:** engine and exact version, row count and size, write rate, and whether long transactions or analytics queries run against it. If you cannot get them, say which verdicts depend on them.
3. **Classify every statement** with [`references/lock-patterns.md`](references/lock-patterns.md): which lock it takes, whether it rewrites or scans the table, and how long that takes at production size.
4. **Check deploy compatibility.** During a rolling deploy the old and new application versions both run. Each must work against the schema at every step.
5. **Check the backfill, rollback, and operational guards** below.
6. **Report** a verdict per statement and a rewritten, safe sequence where needed.

# Rules

**Locks**
- Any DDL on a busy table sets a short lock timeout and is retried, so it fails fast instead of queueing. A DDL statement waiting for its lock blocks every later query on that table behind it, so a "fast" metadata change behind one long transaction is an outage.
- Statements that scan or rewrite a large table under a blocking lock are replaced with the online form: concurrent index builds, constraints added unvalidated then validated separately, new column plus backfill instead of an in-place type change.
- One risky operation per migration. Do not mix a concurrent index build, a backfill, and a constraint in one transaction; several of these cannot run in a transaction at all.

**Expand, migrate, contract**
- Never rename or drop a column, table, or enum value in the same release that stops using it. Sequence across releases:
  1. *Expand:* add the new column or table, nullable or with a default.
  2. *Dual-write:* deploy code that writes both and reads the old.
  3. *Backfill* existing rows.
  4. *Switch reads* to the new, and verify.
  5. *Contract:* stop writing the old, then drop it in a later release.
- A new `NOT NULL` column needs a default or must be added nullable first, or the old application's inserts fail.
- A new unique constraint or foreign key can make the old application's writes fail. Check what it still writes.

**Backfills**
- Batched by primary key range (1,000 to 10,000 rows), each batch its own transaction, with a pause and a replication-lag check between batches. Never a single unbounded `UPDATE`.
- Idempotent and resumable: `WHERE new_col IS NULL`, and progress is recorded.
- Run outside the schema migration transaction, ideally as a separate job, so a failure does not hold locks or roll back hours of work.
- Account for rows written during the backfill: dual-write first, or re-run the final pass.

**Rollback and operations**
- State the rollback for each step. "Drop the new column" is a rollback; "restore from backup" is not. If a step is one-way (dropping data, a lossy type change), say so and require a verified backup or a retained copy.
- Destructive steps are separated in time from the release that makes them possible.
- Confirm there is disk headroom for rewrites and index builds (roughly the size of the table or index), and that replicas and change-data-capture consumers tolerate the change.
- Test against a production-sized copy, and time it.

# Output format

```text
Statement 2: ALTER TABLE orders ADD CONSTRAINT fk_customer FOREIGN KEY ... 
Risk: High. Validates all 180M rows while blocking writes to orders and customers.
Safe form:
  ALTER TABLE orders ADD CONSTRAINT fk_customer FOREIGN KEY (...) REFERENCES ... NOT VALID;
  ALTER TABLE orders VALIDATE CONSTRAINT fk_customer;   -- separate migration
Deploy compatibility: OK, old code already writes valid customer_id.
Rollback: DROP CONSTRAINT fk_customer.
```

Finish with: safe to run as is, safe after the listed rewrites, or needs a multi-release plan (and give the plan).

# Supporting material

Read [`references/lock-patterns.md`](references/lock-patterns.md) for per-engine lock and rewrite behavior of common DDL, and the safe alternative for each.
