---
name: dfir
description: Digital forensics and incident response - volatile-order evidence acquisition, chain of custody, hypothesis-driven analysis and timeline reconstruction, containment and credential rotation, ransomware and cloud-incident handling, and incident reporting. Use when responding to a suspected compromise, acquiring and analyzing host, memory, network, or cloud evidence, or building the IR plan and post-incident review.
metadata:
  version: "1.0.0"
  tags: "security, forensics, incident-response, defensive"
---

# Digital Forensics and Incident Response

Two jobs with one rule: **preserve before you touch, and record before you conclude.** In an incident you are accountable for every action on a live system; in forensics you are accountable for every claim against the evidence.

Related skills: `malware-analysis` for a sample in an isolated VM, `detection-engineering` for the rules the incident should produce, `active-directory-security` for identity incidents, `cloud-security-assessment` for cloud context.

## 1. Preparation (before anything happens)

- Written IR plan: roles (incident commander, comms, legal, technical), call tree, severity levels, and decision authority for isolation and shutdown.
- Tooling staged and tested: memory acquisition, disk imaging with a write blocker, triage collector, timeline tools, an isolated analysis VM, and hash verification.
- Logging and backups that would survive an attacker: offsite, immutable, tested restore.
- Legal and privacy: retention, data-handling, and notification obligations; who decides them.
- A case folder per incident: intake notes, evidence register, hashes, chain-of-custody forms, and a decision log.

## 2. Identify and triage

1. **Intake:** what was reported, by whom, when, and from what source (EDR alert, user, SIEM, threat intel, customer). Record verbatim.
2. **Validate:** is this a true positive? Which host, account, and time window? What evidence exists right now, before anyone "cleans up"?
3. **Scope hypothesis:** one host, one account, one tenant, or wider? List what would confirm or refute each.
4. **Severity and containment decision:** business impact, data sensitivity, active attacker or not. Isolation is usually right for active compromise; observe-only is sometimes right to map scope, but it needs a named decision-maker and a time limit.
5. **Do not** power off a machine to contain it. Isolate the network (EDR isolate, switch ACL, unplug cable) and keep it powered for memory capture.

## 3. Acquire evidence

Follow the order of volatility (RFC 3227):

1. **Memory and running state** - RAM image, process list, network connections, logged-on users, loaded modules.
2. **Network and transient** - current connections, ARP/DNS cache, firewall state, active sessions.
3. **Temporary and volatile files** - temp dirs, pagefiles, unlinked files.
4. **Disk** - a forensic image, never the original.
5. **Remote logs and monitoring** - SIEM, EDR, cloud audit logs, proxy, DNS, VPN.
6. **Backups and archival media.**

Rules:

- Record the system time and timezone before acquisition; clock skew changes the timeline.
- Hash every image at acquisition and re-verify at analysis (`SHA-256`).
- Work on copies. Write-block the source; document the tool, version, serial, and operator.
- Chain of custody: who handled what, when, where, and the hash at each transfer.
- In the cloud, logs expire: export the relevant audit, sign-in, and network logs to an evidence bucket before retention deletes them; snapshot disks and memory where the provider supports it.
- Sensitive data: collect only what the case needs, and keep it encrypted and access-limited.

Full artifact map: `references/artifacts.md`.

## 4. Analyze

- **Hypothesis-driven, not tool-driven.** State the question ("how did they get in?", "did they exfiltrate?"), the evidence that would answer it, and the result.
- **Build a timeline.** Super-timeline from disk metadata, event logs, memory, and network; normalize to UTC; note source and confidence per entry.
- **Pivot on entities:** process, user, host, hash, IP, domain, file path, scheduled task, service. Each pivot is a recorded step.
- **Cross-host correlation** beats a single-host story: same hash, same C2, same credential, same time.
- **Separate observation, inference, and unknown.** An EDR alert is an observation; "the attacker used phishing" is an inference.
- **Map behavior** to MITRE ATT&CK only where evidence supports it.
- **Malware handoff:** hash and package the sample, then analyze it in an isolated VM with `malware-analysis`. Never run it on the responding host.
- **Keep the negative results:** "no evidence of lateral movement in logs X-Y" is a finding.

## 5. Contain, eradicate, recover

- Contain: isolate affected hosts, disable compromised accounts, revoke tokens and sessions (not just reset the password), block C2 indicators at egress, and segment.
- Preserve evidence before remediation wherever practical; an image of the compromised host is worth more than a fast rebuild.
- Eradicate: remove persistence (services, scheduled tasks, WMI subscriptions, startup keys, web shells, cloud app consents, mailbox rules, OAuth tokens), patch the entry vector, and rotate every credential the attacker could have touched (assume all secrets on the host are burned).
- Recover: rebuild rather than clean when the attacker had admin; restore data from a backup that predates the intrusion and verify it; monitor closely after return.
- Decide on regulatory and contractual clocks with legal, not alone.

## 6. Ransomware specifics

- Contain the spread first: isolate segments, disable accounts, revoke VPN sessions, check backups are offline and unmodified.
- Preserve: ransom note, encrypted sample pairs, the malware, logs, and the initial-access evidence. Do not delete decryptor remnants.
- Identify the family and check public decryptors before any payment discussion; payment is an organizational decision, not a technical one.
- Hunt for pre-encryption exfiltration - many groups steal first and threaten disclosure later.
- Rebuild from known-good backups; audit for the initial access (VPN, phishing, exposed RDP, third-party MSP) before restoring.

## 7. Cloud and identity incidents

- Preserve audit logs early (CloudTrail, Activity Log, Entra sign-in, O365 unified audit, GCP audit).
- Enumerate new: users, roles, app registrations and consents, API keys, access keys, federation changes, mailbox rules, OAuth tokens, MFA changes.
- Revoke sessions and refresh tokens, not just passwords.
- Check for data access and exfiltration from storage, mail, and databases; use provider logs, not guesses.

## 8. Report and review

Use `templates/incident-report.md`. Then run a blameless post-incident review: what detection failed, what response step was slow, what control would have prevented it, and who owns each fix with a date.

## Anti-patterns

- Shutting the host down or "cleaning" it before acquisition.
- Running tools that modify timestamps or write to the evidence disk.
- Working on the original instead of a verified copy.
- Concluding from a single artifact, or from a tool's default output.
- Chasing the malware while ignoring the initial access and the stolen data.
- Unbounded scope - define what is in and out of the case.

## Hard limits

Only systems and data you are responsible for or explicitly authorized to investigate. Do not interact with attacker infrastructure without legal authorization. Preserve privacy and legal obligations; redact when the evidence allows it.
