# Designing for evolvability

## Is this change breaking?

| Change | Request side | Response side |
| --- | --- | --- |
| Add an optional field | Safe | Safe, if clients ignore unknown fields |
| Add a required field | **Breaking** | Safe |
| Remove or rename a field | **Breaking** | **Breaking** |
| Change a field's type, format, or unit | **Breaking** | **Breaking** |
| Narrow accepted values or lower a limit | **Breaking** | Safe |
| Widen accepted values or raise a limit | Safe | **Breaking** if clients switch exhaustively |
| Add an enum value | Safe | **Breaking** for clients with closed enums |
| Change a default | **Breaking** (behavior) | n/a |
| Make an optional field required | **Breaking** | Safe |
| Make a required response field nullable or absent | n/a | **Breaking** |
| Add a new error code for an existing failure | n/a | **Breaking** if clients branch on codes |
| Change ordering, page size default, or timing | Behavioral break; treat as breaking if documented or commonly relied on |

A change that is safe on paper is still breaking if real clients depend on the old behavior. Check logs or usage data before removing anything.

## Rules that keep a surface changeable

- Add new fields as optional; never repurpose an existing field's meaning. Add a new field and deprecate the old one.
- Tell clients, in the docs, to ignore unknown response fields and to treat unknown enum values as a default case. Then adding is always safe.
- On requests, reject unknown fields when a typo could silently change behavior (`dry_rnu: true`); ignore them only where forward-compatible passthrough is a stated goal.
- Keep IDs and pagination cursors opaque strings, so storage and sort implementation can change.
- Return objects, not bare arrays or scalars, at the top level, so metadata can be added later.
- Do not expose internal enums, database column names, or auto-increment IDs. They freeze the implementation.
- Prefer one general filter mechanism over a new query parameter per use case.

## Versioning and deprecation

- Version explicitly (path segment, header, or schema version). Do not rely on consumers reading a changelog.
- A breaking change ships as: add the new shape, run both, announce a removal date, measure remaining usage of the old shape, then remove. Emit a `Deprecation` or `Sunset` signal, or a logged warning, on old usage.
- For protobuf and similar formats: never reuse a field number or name, mark removed ones `reserved`.
- For GraphQL: add fields freely, mark old ones `@deprecated(reason:)`, and remove only after usage reaches zero.
- For tool schemas consumed by models: renaming a tool or parameter invalidates prompts and evals that mention it. Treat names as public API.
