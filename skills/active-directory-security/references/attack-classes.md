# AD attack classes

Each class: what it requires, what it yields, how to prove it safely, what detects it, and how to fix it. Proving is read-only or canary-based unless the engagement explicitly authorizes more.

## ACL edges

An ACL edge is a permission on an object that lets you change that object in a way that increases your access. Enumerate with BloodHound or native tools, then reason about the target's role.

| Edge | Target object | What it enables | Detection | Fix |
| ---- | ------------- | --------------- | --------- | --- |
| `GenericAll` | user | Reset password, set SPN, write shadow credentials | 4724 (password reset), 5136 (attribute change) | Remove ACE or scope to a Tier-0-controlled group |
| `GenericAll` | computer | RBCD, shadow credentials, LAPS read | 5136 `msDS-AllowedToActOnBehalfOfOtherIdentity` | Same |
| `GenericAll` | group | Add yourself or a canary | 4728/4732/4756 | Same |
| `GenericWrite` | user | Set SPN (targeted kerberoast), logon script | 5136 `servicePrincipalName` | Same |
| `WriteDACL` | any | Grant yourself full control | 5136 `nTSecurityDescriptor` | Same |
| `WriteOwner` | any | Take ownership, then DACL | 5136 `nTSecurityDescriptor` owner | Same |
| `ForceChangePassword` | user | Change password without the old one | 4724 | Same |
| `AddMember` | group | Join the group | 4728/4732/4756 | Same |
| `AllExtendedRights` | user/domain | Password reset; on the domain object, replication | 4724 / 4662 | Same |
| `AddKeyCredentialLink` | user/computer | Shadow credentials (cert-based login) | 5136 `msDS-KeyCredentialLink` | Remove; monitor the attribute |
| `ReadLAPSPassword` / `ReadGMSAPassword` | computer/service | Local or service account password | 4662 attribute read | Restrict ACEs |

## Kerberos

| Class | Prerequisite | Yields | Safe proof | Detection | Fix |
| ----- | ------------ | ------ | ---------- | --------- | --- |
| Kerberoasting | Any authenticated user; an account with an SPN | Offline crack of a service ticket | Request one ticket, record the RC4 etype, do not crack production | 4769 with RC4 (0x17), unusual SPN volume | gMSA, long random service passwords, AES-only, alert on RC4 |
| AS-REP roasting | Account with pre-auth disabled | Offline crack of the AS-REP | Request one AS-REP for a canary account | 4768 with pre-auth flag clear | Require pre-auth; strong passwords |
| Unconstrained delegation | A host/account with the flag; a Tier-0 login | Capture of Tier-0 TGTs | Enumerate flag; do not coerce production | 4768/4624 unusual host; TGT in memory | Remove the flag; Protected Users; tiering |
| Constrained delegation | `msDS-AllowedToDelegateTo`; S4U rights | Impersonation to listed services | Enumerate; demonstrate on canary service | 4769 for the delegated SPN, 4624 type 3 | Restrict delegation; protocol transition off |
| RBCD | Write on the target computer object + a controlled computer account | Impersonation to the target | Write on a canary computer only | 5136 on `msDS-AllowedToActOnBehalfOfOtherIdentity` | Restrict the ACE; monitor the attribute |
| Golden/Silver ticket | `krbtgt` or service key | Forge tickets | **Lab only**. Never on production | Anomalous TGT lifetime, encryption, no 4768 | Rotate `krbtgt` twice; protect DCs |

## Credential access

| Class | Prerequisite | Yields | Safe proof | Detection | Fix |
| ----- | ------------ | ------ | ---------- | --------- | --- |
| Password spray | Valid usernames; lockout policy known | One valid password | One attempt per account per window against canary accounts | 4625 burst across accounts from one source | Lockout threshold, banned-password list, MFA |
| NTLM relay | SMB/LDAP signing or channel binding off; coercion | Auth to a target | Lab only; check signing settings and report | 4624 type 3 NTLM, 4776 | SMB signing, LDAP signing + channel binding, EPA |
| Coercion | Host RPC reachable | Machine auth to a relay | Enumerate exposure; do not coerce production | 4624 on attacker host | Patch, disable spooler on DCs, firewall, restrict RPC |
| `lsass` access | Local admin or debug privilege | Cached credentials | Lab; use a canary process | Sysmon 10 (`lsass` access), 4656, Defender | Credential Guard, LSA protection, EDR |
| DCSync | Replication rights | All hashes | Show the right; read a canary attribute | 4662 with replication GUIDs | Restrict to DCs and backup; monitor |
| Shadow credentials | `AddKeyCredentialLink` | PKINIT login as the target | Canary user | 5136 `msDS-KeyCredentialLink` | Remove ACE; monitor |

## AD CS

Certificate Services turns a template misconfiguration into a durable identity.

| Class | Misconfiguration | Yields | Detection | Fix |
| ----- | ----------------- | ------ | --------- | --- |
| ESC1 | Enrollee supplies subject + client-auth EKU + low-priv enroll | Cert as any user | Request with SAN; issuance event | Remove `ENROLLEE_SUPPLIES_SUBJECT`, manager approval |
| ESC2 | Any-Purpose or no EKU | Cert usable for anything | Unusual template request | Restrict EKU |
| ESC3 | Enrollment agent template abuse | Cert on behalf of another | Enrollment agent requests | Restrict enrollment agent |
| ESC4 | Write access to a template | Alter a template to ESC1 | Template object 5136 | Tighten template ACLs |
| ESC5 | Write access to CA/PKI objects | CA control | CA object changes | Tighten PKI ACLs |
| ESC6 | `EDITF_ATTRIBUTESUBJECTALTNAME2` on the CA | SAN in any request | SAN in request | Remove the flag |
| ESC7 | CA management rights (`ManageCA`/`ManageCertificates`) | Approve own request, issue | CA management events | Restrict CA roles |
| ESC8 | NTLM relay to HTTP enrollment | Cert as a relayed machine/user | HTTP enrollment auth from odd hosts | EPA, disable NTLM, HTTPS-only |

Later ESC numbers exist and the list evolves; check the current published research rather than trusting a fixed list. Treat every template as guilty until reviewed.

## GPO and SYSVOL

| Class | Prerequisite | Yields | Detection | Fix |
| ----- | ------------ | ------ | --------- | --- |
| GPO edit | Write on a GPO linked to a privileged OU | Code execution as privileged users | 5136 GPO object; file changes in SYSVOL | Restrict GPO ACLs |
| `cpassword` | `Groups.xml` in SYSVOL | Local admin password | File read in SYSVOL | Remove; LAPS |
| Logon scripts | Write on a script | Execution on login | Script file change | Restrict SYSVOL write |

## Trusts and hybrid

| Class | Prerequisite | Yields | Detection | Fix |
| ----- | ------------ | ------ | --------- | --- |
| SID history | Trust + SID filtering off | Across-forest privilege | 4675? (SID mapping), 4624 unusual SID | SID filtering, quarantine |
| Trust key | Trust password | Forge inter-forest referrals | 4769 cross-realm | Rotate trust keys, selective auth |
| Entra Connect | Local admin on the sync server | Cloud + on-prem admin | 4624 on the host | Tier 0 treatment, PHS vs PTA review |
| Entra Global Admin | Cloud role | Takeover of hybrid | Cloud audit | MFA, PIM, conditional access |

## Prioritization

Rank paths by: number of edges, whether each edge is already satisfied, whether the final asset is Tier 0, and whether the path is detectable. A 2-edge undetected path to Domain Admin outranks a 6-edge noisy one every time.
