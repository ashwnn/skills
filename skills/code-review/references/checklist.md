# High-risk change checklists

Use the section that matches what the diff touches. Each item is a question whose answer you should be able to point to in the code.

## Authentication and authorization

- Does every new route, resolver, job, or tool check identity *and* permission on the specific object, not just "is logged in"?
- Is the tenant or owner filter applied in the query itself, not after loading the row?
- Are IDs taken from the session where possible, not from the request body?
- Do session and token lifetime, rotation, and revocation still work for the new path?
- Is there a test proving an unauthenticated caller and a wrong-tenant caller are both rejected?
- Do error messages avoid revealing whether a record or account exists?

## Data migrations

- Can the previous application version run against the new schema, and the new version against the old schema, for the duration of the deploy?
- Is the migration reversible, or is the irreversibility stated and justified?
- Does it avoid long locks and full-table rewrites at production size? (See the `database-migration-safety` skill.)
- Is any backfill batched, resumable, and safe to run twice?

## Public API changes

- Is the change additive? If not, where is the version bump and deprecation notice?
- Are new request fields optional with a default that preserves old behavior?
- Did any error code, status, or response shape change for existing callers?
- Is the contract change reflected in the schema or docs in the same PR?

## Concurrency and background work

- Is every check-then-write protected by a transaction, lock, unique constraint, or compare-and-swap?
- Is the job or handler idempotent when delivered twice or retried after a partial failure?
- Do external calls have a timeout, and is the retry bounded with backoff?
- Is anything held (lock, connection, file handle) across a network call?

## Dependency changes

- Does the lockfile diff change only the packages the PR claims to change?
- Did a major version move? If so, was the changelog read and were the affected call sites touched? (See the `dependency-upgrade-safety` skill.)
- Is a new dependency maintained, appropriately licensed, and actually needed over a few lines of local code?
- Were install scripts, native bindings, or new network access introduced?

## Logging, errors, and configuration

- Do new logs avoid secrets, tokens, and personal data?
- Does a new config value have a safe default, and does the app fail at startup instead of at first use when it is missing?
- Are feature flags defaulted off, and is the off path still tested?
