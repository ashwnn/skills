# Incident report template

```markdown
# Incident <ID> - <short title>

- **Status:** active | contained | eradicated | recovered | closed
- **Severity:** critical | high | medium | low  (rationale: ...)
- **Incident commander:** ...
- **Start / detected / contained / recovered:** <UTC timestamps>

## Executive summary

<3-6 sentences: what happened, what was affected, what was done, what remains.>

## Impact

- Systems / accounts / tenants affected:
- Data affected: <categories, volume, sensitivity - not the data itself>
- Business impact: downtime, cost, regulatory exposure
- Confirmed vs suspected:

## Timeline

| Time (UTC) | Event | Source | Confidence |
| ---------- | ----- | ------ | ---------- |
| ... | initial access suspected | proxy log | observed |

## Detection

<What alerted, when, and what the detection saw. What did NOT fire that should have.>

## Root cause and entry vector

<Evidence-backed. Separate "confirmed" from "most likely".>

## Attacker activity

<Mapped to ATT&CK only where evidenced. Include persistence, credential access,
lateral movement, collection, exfiltration, impact.>

## Evidence

| Evidence | Source host/account | Hash (SHA-256) | Location | Custody |
| -------- | ------------------- | -------------- | -------- | ------- |
| ... | ... | ... | ... | ... |

## Containment and eradication

<Actions taken, with timestamps and who approved. Credentials rotated (list, without values).
Persistence removed. Rebuilds. What was preserved before cleanup.>

## Recovery

<Restore source, verification steps, monitoring window.>

## Open questions and gaps

- <What is still unknown, and what evidence would resolve it.>

## Recommendations

| Recommendation | Owner | Priority | Status |
| -------------- | ----- | -------- | ------ |
| ... | ... | ... | ... |
```
