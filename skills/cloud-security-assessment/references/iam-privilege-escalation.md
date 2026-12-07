# IAM privilege escalation reference

A permission list is not a risk statement. These are the permission shapes that let an identity **become** something more powerful. For each: prove it with a read-only or canary action, cite the audit-log event, and fix at the root.

## How to use this

1. Collect the identity's effective permissions (direct + groups + roles + resource policies + permission boundaries + SCPs/org policies).
2. Match against the tables below.
3. For a match, write the chain: `starting identity -> permission -> intermediate principal/resource -> final privilege`.
4. Prove it safely: assume the role and call a read-only API on a canary resource, or attach the policy to a canary you created. Never take over a production principal.
5. Record the audit event you generated, so the defender can confirm it is visible.

## AWS

| Permission shape | What it enables | Safe proof | Audit event | Root-cause fix |
| ---------------- | --------------- | ---------- | ----------- | -------------- |
| `iam:CreatePolicyVersion` / `iam:SetDefaultPolicyVersion` | Rewrite a policy attached to a principal you can use | Create a new version on a canary policy granting a read action | `CreatePolicyVersion`, `SetDefaultPolicyVersion` | Restrict to a policy-admin role; SCP deny |
| `iam:AttachUserPolicy` / `AttachGroupPolicy` / `AttachRolePolicy` | Attach AdministratorAccess to yourself or a group | Attach a read-only canary policy to a canary user | `Attach*Policy` | Break-glass only; approval; SCP |
| `iam:PutUserPolicy` / `PutGroupPolicy` / `PutRolePolicy` | Inline policy injection | Inline a read-only statement on a canary | `Put*Policy` | Deny inline policy writes except a tiny admin set |
| `iam:CreateAccessKey` | Mint keys for another user | Create a key for a canary user, then delete | `CreateAccessKey` | Deny for others; key hygiene |
| `iam:CreateLoginProfile` / `UpdateLoginProfile` | Set console password for another user | On a canary user only | `CreateLoginProfile` | Restrict; MFA |
| `iam:AddUserToGroup` | Join a more privileged group | Add canary user to a canary group | `AddUserToGroup` | Deny outside admin flow |
| `iam:UpdateAssumeRolePolicy` + `sts:AssumeRole` | Change who can assume a powerful role | Modify a canary role's trust, assume it | `UpdateAssumeRolePolicy`, `AssumeRole` | Restrict trust edits |
| `iam:PassRole` + `ec2:RunInstances` | Launch an instance with a powerful role | Launch a canary instance with a read-only role | `RunInstances` (userData) | PassRole constrained by `iam:PassedToService` and role allowlist |
| `iam:PassRole` + `lambda:CreateFunction` + `InvokeFunction` | Run code as a powerful role | Create a canary function with a read-only role | `CreateFunction`, `InvokeFunction` | Same PassRole constraint |
| `iam:PassRole` + `cloudformation:CreateStack` | Create resources as a role | Canary stack with a read-only role | `CreateStack` | Same |
| `iam:PassRole` + `glue:CreateDevEndpoint` | Code execution as a role | Canary endpoint | `CreateDevEndpoint` | Same |
| `lambda:UpdateFunctionCode` | Replace code of a function running a powerful role | On a canary function | `UpdateFunctionCode` | Separate code-deploy from role |
| `sts:AssumeRole` chain | Hop A -> B -> admin | Record each hop with a read call | `AssumeRole` per hop | Minimize chains; external ID; source conditions |

Services that turn "PassRole + create" into execution: EC2, Lambda, CloudFormation, Glue, Data Pipeline, SageMaker, CodeBuild, ECS, Step Functions. Enumerate the ones present in the account.

## Azure

| Permission shape | What it enables | Safe proof | Audit event | Fix |
| ---------------- | --------------- | ---------- | ----------- | --- |
| `Microsoft.Authorization/roleAssignments/write` (Owner, User Access Administrator) | Grant yourself any role at that scope | Assign a read-only role to a canary principal | Role assignment write in Activity Log | Restrict UAA to PIM/approval; conditional access |
| Managed identity on a VM/function/app | Get a token as that identity | Request a token, call a read API on a canary | IMDS token request is not in Activity Log - the API call is | Least-privilege MI; block IMDS from pods |
| App registration / service principal secret (`Application.ReadWrite.All`, `AppRoleAssignment`) | Become a privileged app or add credentials | Add a client secret to a canary app, read | `Add service principal credentials` | Tight directory roles; app governance |
| Directory role assignment (`Privileged Role Administrator`, `Global Administrator`) | Full control of identity | Assign a canary principal a read role | `Add member to role` | PIM, break-glass, MFA |
| Key Vault access policy / `Key Vault Secrets User` | Read secrets | Read a canary secret | Key Vault data-plane logs | Data-plane logging; access review |
| Automation account runbook with a powerful identity | Run code as that identity | Canary runbook | `Runbook publish/start` | Separate identities; review runbooks |
| Azure DevOps service connection | Deploy to production | Read-only list on canary | Azure DevOps audit | Scope connections; approvals |

## GCP

| Permission shape | What it enables | Safe proof | Audit event | Fix |
| ---------------- | --------------- | ---------- | ----------- | --- |
| `resourcemanager.projects.setIamPolicy` (or folder/org) | Grant yourself Owner | Bind a read-only role to a canary principal | `SetIamPolicy` | Restrict to a tightly held admin group |
| `iam.serviceAccounts.actAs` + `compute.instances.create` | Create an instance running as a powerful SA | Canary instance with a read-only SA | `compute.instances.insert` | Deny actAs broadly; separate SA per workload |
| `iam.serviceAccounts.actAs` + `cloudfunctions.functions.create` | Run code as an SA | Canary function | `cloudfunctions.functions.create` | Same |
| `iam.serviceAccountKeys.create` | Mint a long-lived key | Create and delete a key for a canary SA | `CreateServiceAccountKey` | Disable key creation; workload identity |
| `iam.serviceAccounts.getAccessToken` / `generateAccessToken` (Token Creator) | Impersonate an SA | Token, then a read API | `GenerateAccessToken` | Constrain impersonation |
| `iam.serviceAccounts.setIamPolicy` | Grant yourself impersonation | On a canary SA | `SetIamPolicy` | Review SA admin |
| `compute.instances.setMetadata` | Add SSH keys to an instance | Canary instance | `compute.instances.setMetadata` | Restrict; OS Login |
| `deploymentmanager.deployments.create` | Deploy as the DM SA | Canary deployment | `deploymentmanager.deployments.create` | Constrain |
| `storage.buckets.setIamPolicy` | Open or read a bucket | On a canary bucket | `storage.setIamPermissions` | Bucket IAM review |

## Metadata-service notes

- AWS IMDSv2 requires a `PUT` for a token; if an SSRF can only `GET`, IMDSv2 alone blocks it. Enforce IMDSv2 with hop limit 1.
- Azure and GCP require a custom header - a naive SSRF cannot set headers, but many fetchers can follow attacker-controlled headers or the app itself sets them.
- Kubernetes pods using IMDS often inherit the node's instance role unless blocked by a NetworkPolicy or IRSA/workload identity is used.

## Cross-cutting checks

- Wildcard principals in trust policies, and missing `Condition` blocks (external ID, source account, OIDC subject).
- CI/CD OIDC trust with a broad subject (`repo:org/*` or `pull_request`).
- Long-lived keys where federation is possible.
- Permission boundaries and SCPs that are supposed to cap a role - verify they actually do.
- Every escalation path you find: re-check it after the fix, and report the retest.
