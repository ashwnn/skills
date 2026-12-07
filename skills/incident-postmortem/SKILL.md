---
name: incident-postmortem
description: Write a blameless postmortem with a factual timeline and root cause analysis for a production outage or incident.
version: 1.0.0
tags:
  - operations
  - reliability
---

# When to use

Use this skill after a production incident is resolved and a written
postmortem is needed.

# Instructions

1. Build a factual timeline first, in UTC, before writing any narrative:
   detection time, escalation, mitigating actions, resolution time.
2. Separate the proximate cause (what directly triggered the incident) from
   contributing factors (what made it possible, worse, or slower to detect).
3. Write it blamelessly: describe actions and system behavior, not
   individual performance judgments.
4. Every corrective action needs an owner and a target date, or it will not
   happen.
5. State the actual customer/business impact in concrete terms (duration,
   scope, magnitude), not just "some users were affected."

# Supporting material

Use `templates/postmortem.md` as the document skeleton.
