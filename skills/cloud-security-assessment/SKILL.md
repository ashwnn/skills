---
name: cloud-security-assessment
description: Assessment methodology for authorized cloud environments (AWS, Azure, GCP) - identity and IAM privilege-path analysis, public exposure, metadata-service and SSRF reach, secrets, logging gaps, and evidence-backed reporting. Use when reviewing a cloud account, subscription, or project, when planning or executing an authorized cloud penetration test, or when hardening cloud infrastructure and CI/CD trust.
metadata:
  version: "1.0.0"
  tags: "security, cloud, offensive, defensive"
---

# Cloud Security Assessment

Cloud assessments are mostly identity graph review and exposure triage, not exploitation. The goal is to answer: **from a given starting identity, what can an attacker reach, and would anyone see them do it?**

Read-only first. Prove privilege paths with the least-impacting action that demonstrates access - a read of a canary resource, not a destructive change.

## 1. Authorization and setup

- Work only in accounts/subscriptions/projects the authorizing party owns, inside a written scope: account IDs, regions, excluded services, time window, rate limits, and a contact for deconfliction.
- Prefer read-only or security-audit credentials for discovery. Any credential you hold is a real credential: never paste it, never reuse it elsewhere, and rotate it after the engagement.
- Use canary resources you create for proof (a test bucket, a test object, a test role). Clean them up and record what was created and removed.
- Stop and report immediately on real customer data, live malware, or a public exposure with active exploitation signs. Do not download the data to prove it - a listing or a metadata read is enough.

## 2. Inventory and exposure

Enumerate before you test:

- **Accounts and hierarchy**: organizations, folders, subscriptions, projects, management groups, billing accounts.
- **Identities**: users, groups, roles, service accounts, managed identities, workload identities, CI/CD OIDC trust, external/federated identities, API keys.
- **Public surface**: storage buckets/blobs/containers, static websites, public IPs, load balancers, databases with public endpoints, registries, queues, serverless URLs.
- **Secrets**: secrets managers, key vaults, parameter stores, environment variables of functions/instances, CI secrets, user-data scripts, snapshots and images.
- **Network**: security groups/NSGs/firewall rules open to `0.0.0.0/0`, peering, VPN, private endpoints, egress.
- **Logging**: audit trails, threat detection, data-access logging, retention.

Read the provider's own inventory: `aws cloudtrail`/`config`/`iam` APIs, `az resource list`/`az role assignment list`, `gcloud asset search-all-resources`/`gcloud projects get-iam-policy`. Prefer the provider's records over noisy external scanning.

## 3. IAM privilege paths

The core of the assessment. For each identity, compute not just its listed permissions but what it can *become*:

- Wildcards (`*`, `service:*`, `NotAction` with a permissive resource) hide escalation.
- `PassRole`-style permissions let a low-privilege principal hand a powerful role to a service it controls.
- Role trust policies are the other half: who may assume this role, with what conditions (external ID, source account, OIDC claims)?
- Federation and CI/CD trust: a GitHub/GitLab OIDC trust with an over-broad subject condition is a path from public repo to cloud.
- Chains matter: identity A can modify policy on B, B can attach a role to a function, the function runs as C.

Concrete per-provider permission methods, safe proof actions, detection events, and fixes: `references/iam-privilege-escalation.md`.

## 4. Metadata and SSRF reach

Any SSRF, proxy, webhook, renderer, or URL-fetching feature may reach the instance metadata service. Test from a workload you own:

| Provider | Endpoint | Required header/step |
| -------- | -------- | -------------------- |
| AWS | `http://169.254.169.254/latest/meta-data/` (also `fd00:ec2::254`) | IMDSv2: `PUT /latest/api/token` with `X-aws-ec2-metadata-token-ttl-seconds`, then send the token |
| Azure | `http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=<resource>` | `Metadata: true` |
| GCP | `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token` | `Metadata-Flavor: Google` |

Check IMDSv2 enforcement (AWS), hop limit, and whether pods/containers inherit node metadata access. Fix: require IMDSv2 with hop limit 1, block link-local egress, use workload identity instead of node roles.

## 5. Data plane and storage

- Public access: bucket policies, ACLs, blob public access, signed URLs, object-level vs bucket-level settings.
- Cross-account access and confused-deputy conditions (missing `aws:SourceAccount`, `Principal` wildcards).
- Snapshots, AMIs, disks, and database backups shared publicly or cross-account.
- Encryption at rest and key policy: who can decrypt, and is the key policy wider than the data policy?
- Versioning, logging, object lock, lifecycle - relevant for integrity and recovery.

## 6. Compute, serverless, and CI/CD

- User-data and function environment variables for secrets.
- Container images from public registries, privileged pods, mounted cloud credentials.
- Serverless roles that are over-privileged, event sources that an attacker can trigger.
- CI/CD: long-lived cloud keys in secrets, OIDC trust too permissive, workflow that runs untrusted PR code with deploy credentials, artifact provenance.

## 7. Network exposure

For each public endpoint: intended? authenticated? patched? For each open port: what service, what version, and would you see a login attempt? Internal services reachable from a compromised workload are the interesting part - map egress from a canary instance.

## 8. Logging and detection

Assume breach and ask what would be recorded:

- Control plane audit logs on, in all regions, with retention and integrity (CloudTrail organization trail + S3 protection, Azure Activity Log + resource logs, GCP Cloud Audit Logs with data access).
- Threat detection (GuardDuty, Defender for Cloud, Security Command Center) enabled and its findings reviewed.
- Canary test: perform one benign, clearly logged action and verify it appears, with the request ID and timestamp, in the audit log.
- Identify the blind spots: data-plane reads, secret access, metadata token use, actions from an assumed role.

## 9. Evidence and reporting

Every finding carries: account/subscription/project and region, resource ARN/ID, identity and permission chain, request ID and timestamp from the provider's own logs, observed result, blast radius, and a concrete fix (policy JSON, SCP, role change, network rule).

Severity reflects what the path reaches, not the name of the permission: a chain to organization admin or customer data is Critical; a read-only metadata exposure is lower.

Report unverified leads separately, and state what was not checked (regions, services, data-plane logging).

## Hard limits

No persistence, no credential theft beyond what the authorized scope requires, no data exfiltration, no destructive or billing-impacting actions, no testing of other tenants or the provider's own infrastructure. Respect the provider's acceptable-use and the engagement's rules at all times.
