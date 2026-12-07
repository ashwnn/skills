# High-risk change checklist

## Authentication / authorization changes
- Does every new endpoint or code path check identity and permission?
- Are session/token lifetimes and revocation unaffected or improved?
- Is there a test that proves an unauthorized caller is rejected?

## Data migrations
- Is the migration reversible, or is the irreversibility justified?
- Does it run safely against production-sized data (locking, batching)?
- Is there a backfill/rollback plan documented in the PR?

## Public API changes
- Is the change backward compatible for existing clients?
- Are new fields optional with sane defaults?
- Is the change reflected in versioned documentation?
