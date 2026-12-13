# Incident: <short description of what users experienced>

| | |
| --- | --- |
| **Date** | <YYYY-MM-DD> |
| **Severity** | <level and the criterion that set it> |
| **Status** | <Draft / In review / Final> |
| **Authors** | <roles or names of the authors, not of those involved> |
| **Incident channel / ticket** | <link> |

## Summary

<Three to five sentences: what happened, who was affected and for how long, what triggered it, how it was mitigated, and the current state. Readable on its own.>

## Impact

- **Users affected:** <count or percentage, and which segment>
- **User experience:** <what they saw: errors, latency, wrong data>
- **Duration:** <start UTC> to <end UTC> (<total>)
- **Data loss or corruption:** <details, or "none identified", and how this was checked>
- **Security or privacy exposure:** <details, or "none identified">
- **SLO / error budget:** <consumed>
- **Notifications required:** <customer, contractual, regulatory, or "none">
- **Source of these numbers:** <query or dashboard link>

## Key intervals

| Interval | Duration |
| --- | --- |
| Fault began to detection | <e.g. 11 min> |
| Detection to acknowledgement | |
| Acknowledgement to mitigation | |
| Mitigation to full resolution | |

## Timeline (UTC)

| Time | Event | Source |
| --- | --- | --- |
| 13:58 | Deploy `a1b2c3d` to production begins | Deploy log <link> |
| 14:02 | Checkout 5xx rate rises from 0.1% to 4% | Dashboard <link> |
| 14:13 | High-error-rate alert pages the payments on-call | Pager <link> |
| | | |

## What happened

<Narrative that connects the timeline rows. Describe what responders saw and why each action was reasonable at the time. Roles, not names.>

## Causes

**Trigger**
<The change or event that started the incident.> — <confirmed / hypothesis>

**Contributing factors**
- <What allowed the trigger to have this effect.> — <confirmed / hypothesis>

**Detection and response gaps**
- <What delayed detection, diagnosis, or mitigation, or widened the blast radius.>

## What went well

- <Things that limited the impact and should be kept.>

## What went poorly

- <Things that made it worse, stated as system or process behavior.>

## Where we got lucky

- <Conditions that limited impact by chance and cannot be relied on.>

## Corrective actions

| Action | Addresses | Type | Owner | Due | Ticket | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Alert when checkout 5xx > 1% for 5 min | 11 min detection gap | Detect | Payments team lead | <date> | <link> | Planned |
| | | Prevent / Detect / Mitigate / Process | | | | |

## Open questions

- <What is still unknown, and who is finding out.>

## Appendix

<Links to graphs, logs, queries, related incidents, and the PRs involved.>
