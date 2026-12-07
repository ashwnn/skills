# Designing for evolvability

- Add new fields as optional; never repurpose an existing field's meaning.
- Version breaking changes explicitly (path, header, or schema version) —
  do not rely on consumers reading changelogs.
- Reject unknown fields only when you are certain no client depends on
  forward-compatible passthrough; otherwise ignore unknown fields.
- Keep pagination cursors opaque so the underlying implementation can
  change without breaking clients that store a cursor.
- Prefer additive enums (open string) over closed enums for values a
  caller only needs to echo back, not branch on.
