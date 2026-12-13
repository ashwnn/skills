---
name: incident-postmortem
description: Write or review a blameless postmortem for a production outage, degradation, data, or security incident, with an evidence-backed timeline, quantified impact, causal analysis, and owned corrective actions. Use when an incident is resolved and needs a write-up, when turning chat logs, alerts, and deploy history into a timeline, or when reviewing a draft postmortem for gaps.
metadata:
  version: "2.0.0"
  tags: "operations, reliability"
---

# When to use

Use this skill after a production incident is mitigated and a written postmortem is needed, or to review a draft. For active response and evidence handling during a suspected compromise, use the `dfir` skill instead; this skill covers the write-up afterwards.

# Workflow

1. **Gather evidence before writing prose.** Alert and paging history, dashboards and queries (with links and time ranges), deploy and config-change logs, feature-flag changes, the incident chat channel, support tickets, and the commits or PRs involved. Ask for what is missing; do not fill gaps from memory or inference.
2. **Build the timeline first,** in UTC, one event per row, each with its source. Mark anything not backed by a record as "reported by <role>, unverified". Include the events before detection: the triggering change and when the fault actually began.
3. **Quantify impact** from data: who was affected, how many, for how long, and what they experienced. Give the numbers and the query they came from.
4. **Compute the intervals:** time to detect (start to first alert or report), time to acknowledge, time to mitigate, time to resolve. Long intervals point to where to look.
5. **Analyze causes** with the questions below. Stop when you reach something the organization can change.
6. **Write corrective actions** that follow from the causes, each with an owner, a due date, and a tracking link.
7. **Draft with** [`templates/postmortem.md`](templates/postmortem.md), then run the review checklist at the end of this file.

# Rules

**Blameless, and still specific**
- Describe what people saw and why their action made sense with the information they had. Use roles, not names: "the on-call engineer", not a person.
- "Human error" is never a cause. Ask what allowed a single action to cause the incident, and what would have caught it.
- Avoid counterfactual judgment in the narrative ("should have", "failed to", "carelessly"). State what happened.
- Blameless does not mean vague. Name the system, the change, the commit, the config value.

**Causes**
- Separate the *trigger* (the change or event that started it) from the *contributing factors* (what let the trigger have this effect) and the *detection and response gaps* (what made it longer or worse).
- Ask for each: Why was this possible? Why was it not caught before production (review, tests, staging, canary)? Why did it take this long to detect? Why did it take this long to mitigate? Why did it affect this many users (blast radius)?
- Incidents rarely have one root cause. If the analysis ends at a single line, keep asking.
- Mark each causal claim as *confirmed* (reproduced, or shown in logs or code) or *hypothesis*. Do not present a hypothesis as the cause.

**Impact**
- Concrete and bounded: "4.2% of checkout requests (about 3,100) returned 500 between 14:02 and 14:41 UTC", not "some users saw errors".
- Include data loss or corruption, security or privacy exposure, SLO or error-budget consumption, and any contractual or regulatory notification that was triggered. Say "none identified" explicitly where that is the finding, and how it was checked.

**Corrective actions**
- Each action names the cause it addresses. Drop actions that do not trace to a finding.
- Prefer changes to the system over changes to people. In order of strength: remove the hazard, add an automatic guard (validation, canary with automatic rollback, rate limit, constraint), improve detection (alert on the symptom users felt), make recovery faster (tested rollback, runbook), and last, documentation and training.
- "Be more careful", "improve communication", and "add more monitoring" are not actions. Rewrite them as a verifiable change: "Alert when checkout 5xx rate exceeds 1% for 5 minutes, paging the payments on-call".
- Every action has one owner, a due date, a priority, and a ticket link. Separate what is already done from what is planned.
- Keep the list short enough to finish. Three completed actions beat fifteen abandoned ones.

# Review checklist

- Could a reader outside the team follow what happened without asking a question?
- Does every timeline row have a UTC time and a source?
- Are impact numbers present, bounded in time, and reproducible?
- Is the trigger distinguished from contributing factors, and is each cause marked confirmed or hypothesis?
- Is there any sentence that assigns fault to a person? Rewrite it.
- Does each corrective action trace to a cause, and have an owner, date, and ticket?
- Is there an action that would have shortened detection, and one that would have limited blast radius?
- Are open questions listed instead of smoothed over?
- Are secrets, credentials, customer identifiers, and personal data removed?

# Supporting material

Use [`templates/postmortem.md`](templates/postmortem.md) as the document skeleton. It includes a filled-in example row for each table.
