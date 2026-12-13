# Lock and rewrite patterns by engine

Behavior depends on the exact engine version. Confirm against the documentation for the version in production before relying on a row in this file.

## PostgreSQL

Most `ALTER TABLE` forms take `ACCESS EXCLUSIVE`, which blocks reads and writes. The lock is held to the end of the transaction, and a waiting `ALTER` blocks all queries that arrive after it. Always set `lock_timeout` (for example `SET lock_timeout = '3s'`) and retry.

| Operation | Behavior | Safe form |
| --- | --- | --- |
| `ADD COLUMN` nullable, no default | Metadata only | As is, with `lock_timeout` |
| `ADD COLUMN ... DEFAULT <constant>` | Metadata only on 11+; full rewrite before 11 | On old versions: add nullable, backfill, then set default |
| `ADD COLUMN ... DEFAULT <volatile>` (`random()`, `clock_timestamp()`) | Full table rewrite | Add nullable, backfill in batches |
| `ALTER COLUMN ... TYPE` | Usually a full rewrite plus index rebuilds. Exceptions include `varchar(n)` to a longer `varchar` or to `text` | New column, dual-write, backfill, swap |
| `SET NOT NULL` | Full table scan under `ACCESS EXCLUSIVE` | Add `CHECK (col IS NOT NULL) NOT VALID`, `VALIDATE CONSTRAINT`, then `SET NOT NULL` (12+ uses the validated check to skip the scan), then drop the check |
| `ADD CONSTRAINT ... CHECK` / `FOREIGN KEY` | Scans existing rows while holding its lock; a foreign key also locks the referenced table | Add `NOT VALID`, then `VALIDATE CONSTRAINT` separately (validation allows reads and writes) |
| `ADD CONSTRAINT ... UNIQUE` / `PRIMARY KEY` | Builds an index while blocking writes | `CREATE UNIQUE INDEX CONCURRENTLY`, then `ADD CONSTRAINT ... USING INDEX` |
| `CREATE INDEX` | Blocks writes for the whole build | `CREATE INDEX CONCURRENTLY` |
| `DROP INDEX` | `ACCESS EXCLUSIVE` on the table | `DROP INDEX CONCURRENTLY` |
| `DROP COLUMN` | Metadata only, but breaks any code still referencing it | Contract step, after code stops using it |
| `RENAME COLUMN` / `RENAME TABLE` | Metadata only, breaks running code immediately | Expand and contract; never in one release |
| `VACUUM FULL`, `CLUSTER` | Full rewrite under `ACCESS EXCLUSIVE` | Avoid on live tables; use an online repack tool |

Notes:
- `CREATE INDEX CONCURRENTLY` cannot run inside a transaction block. Mark the migration as non-transactional in the migration tool. If it fails it leaves an `INVALID` index that must be dropped before retrying.
- Adding a value to an enum is fast; removing or reordering values is not supported in place.
- Foreign keys need an index on the referencing column, or deletes and updates on the parent scan the child.

## MySQL (InnoDB)

Online DDL is controlled per statement. State the algorithm and lock explicitly so the statement fails instead of silently falling back to a blocking copy: `ALTER TABLE ... , ALGORITHM=INPLACE, LOCK=NONE` (or `ALGORITHM=INSTANT`).

| Operation | Behavior |
| --- | --- |
| Add a column | `INSTANT` on 8.0.12+ (as the last column; any position on 8.0.29+). Otherwise a rebuild |
| Drop a column | `INSTANT` on 8.0.29+, otherwise a rebuild |
| Add a secondary index | In place, allows concurrent writes |
| Change a column's type | Table copy that blocks writes, with few exceptions (for example extending `VARCHAR` within the same length-byte size) |
| Add a foreign key | In place only with `foreign_key_checks=0`; otherwise a copy |
| Change the primary key | Table rebuild |

Notes:
- Every DDL needs a brief exclusive metadata lock at start and end. A long-running transaction on the table makes the DDL wait, and everything else queues behind it. Check for long transactions first and set `lock_wait_timeout`.
- A long in-place rebuild on the primary still replays as one long operation on replicas, which causes replica lag.
- For large tables or operations without an online form, use an online schema change tool (`gh-ost`, `pt-online-schema-change`) that copies to a shadow table and swaps.

## SQL Server

- Index create and rebuild support `WITH (ONLINE = ON)` only on editions that include online index operations; elsewhere they block.
- Adding a nullable column is metadata only. Adding a `NOT NULL` column with a constant default is metadata only on editions that support it, and a size-of-data operation otherwise.
- Changing a column type is usually a size-of-data operation under a schema modification lock.
- Schema modification (`Sch-M`) locks queue behind running queries and block new ones; set `LOCK_TIMEOUT` or use `WAIT_AT_LOW_PRIORITY` where available.

## Engine-independent hazards

- Long-running transactions and analytics queries turn any brief exclusive lock into an outage through lock queueing. Check for them before running DDL.
- Triggers, generated columns, views, and replication or change-data-capture consumers may reference the column being changed.
- ORMs that select columns by name or cache prepared statements can fail on a dropped or retyped column even when the code "no longer uses it".
- Rewrites and index builds need free disk roughly equal to the object's size and generate write-ahead or binary log volume of the same order.
