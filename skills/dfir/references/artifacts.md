# Artifact map

Where to look, what each artifact answers, and the tool that reads it. Collect on a copy; hash everything.

## Windows - filesystem

| Artifact | Path | Answers | Tool |
| -------- | ---- | ------- | ---- |
| MFT | `$MFT` | File creation/modification/access (4 timestamps), deleted entries | MFTECmd |
| USN journal | `$UsnJrnl:$J` | Recent file creates/renames/deletes, supersedes MFT | MFTECmd |
| $LogFile | `$LogFile` | Metadata operations, transaction history | MFTECmd / parse scripts |
| Prefetch | `C:\Windows\Prefetch\*.pf` | Execution count and last-run times | PECmd |
| Amcache | `Amcache.hve` | Program execution, paths, first-run, hashes | AmcacheParser |
| ShimCache | `SYSTEM` hive `AppCompatCache` | Executables seen by the loader (no run count) | AppCompatCacheParser |
| UserAssist | `NTUSER.DAT\...\Explorer\UserAssist` | GUI-launched programs, ROT13 paths | Registry Explorer |
| BAM/DAM | `SYSTEM\...\Services\bam\State\UserSettings` | Background activity, last execution per user | RECmd |
| SRUM | `C:\Windows\System32\sru\SRUDB.dat` | Per-app network bytes and user, per 60 min | SrumECmd |
| Shellbags | `UsrClass.dat\...\Shell\BagMRU` | Folders browsed | SBECmd |
| Recent / JumpLists | `...\Windows\Recent`, `AutomaticDestinations` | Files opened, app usage | LECmd / JLECmd |
| Recycle Bin | `$Recycle.Bin\$I` / `$R` | Deleted file name, path, size, time | RBCmd |
| Scheduled tasks | `C:\Windows\System32\Tasks` + registry | Persistence | Registry Explorer / schtasks |
| WMI repository | `C:\Windows\System32\wbem\Repository` | WMI persistence | WMI parsers |
| PowerShell history | `%APPDATA%\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt` | Typed commands | Text |
| Web shell / IIS | `C:\inetpub\wwwroot`, `C:\Windows\System32\LogFiles\W3SVC*` | Entry vector, access log | Text |
| Pagefile / hiberfil / crash dumps | `pagefile.sys`, `hiberfil.sys`, `C:\Windows\Minidump` | Memory remnants, keys | Volatility / strings |

## Windows - event logs

| ID | Log | Meaning |
| -- | --- | ------- |
| 4624 | Security | Logon success. Type: 2 interactive, 3 network, 5 service, 7 unlock, 9 runas, 10 RDP, 11 cached |
| 4625 | Security | Logon failure (look for bursts across accounts = spray) |
| 4648 | Security | Explicit credentials used (runas, PsExec-style) |
| 4672 | Security | Special privileges assigned (admin logon) |
| 4688 | Security | Process creation (needs audit + command line policy) |
| 4698/4699/4702 | Security | Scheduled task created/deleted/updated |
| 4720/4722/4724/4726 | Security | User created/enabled/password reset/deleted |
| 4728/4732/4756 | Security | Member added to global/local/universal group |
| 4768/4769/4770/4771 | Security | Kerberos TGT/TGS/renewal/pre-auth failure |
| 4776 | Security | NTLM credential validation |
| 4662/5136 | Security | Directory service access / object modified |
| 5140/5145 | Security | Share access / detailed share object |
| 1102 | Security | Audit log cleared (also 104 in System) |
| 7045 | System | Service installed |
| 4103/4104 | PowerShell | Module logging / script block |
| 1-26 | Sysmon | Process create (1), network (3), driver (6), remote thread (8), process access (10), file (11), registry (13), WMI (19-21), DNS (22), tampering (25) |

## Windows - registry persistence

`NTUSER.DAT\...\CurrentVersion\Run` and `RunOnce`; `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Run`; `SYSTEM\CurrentControlSet\Services`; Winlogon `Userinit`/`Shell`; `Image File Execution Options`; COM hijacks (`CLSID` `InprocServer32`); AppInit_DLLs; Defender exclusions (`SOFTWARE\Microsoft\Windows Defender\Exclusions`); `WDigest\UseLogonCredential`; RDP backdoors; LSA packages.

## Linux

| Artifact | Path | Answers |
| -------- | ---- | ------- |
| Auth logs | `/var/log/auth.log`, `/var/log/secure`, `journalctl -u ssh` | Logins, sudo, SSH attempts |
| System logs | `journalctl`, `/var/log/syslog`, `messages`, `kern.log` | Services, kernel modules, errors |
| Shell history | `~/.bash_history`, `.zsh_history`, `/root/...` | Commands (may be disabled or tampered) |
| Persistence | `/etc/cron*`, `/var/spool/cron`, `/etc/systemd/system`, `/etc/init.d`, `/etc/rc.local`, `~/.config/autostart`, `~/.ssh/authorized_keys`, `/etc/ld.so.preload` | How it survives |
| Accounts | `/etc/passwd`, `/etc/shadow`, `/etc/sudoers*`, `/etc/group` | New users, sudo grants |
| Audit | `/var/log/audit/audit.log` | Execve, file access, if auditd was configured |
| Login records | `last`, `lastb`, `wtmp`, `btmp`, `/var/log/lastlog` | Sessions, failed logins |
| Packages | `/var/log/dpkg.log`, `yum history`, `rpm -qa --last` | Installed tools |
| Web | `/var/log/nginx`, `/var/log/apache2`, app logs | Web shell, exploitation |
| Live state | `/proc/<pid>/{exe,cmdline,maps,environ,fd}` | Running processes, deleted binaries |
| Staging | `/tmp`, `/dev/shm`, hidden files, world-writable dirs | Implants, tooling |
| Rootkit signals | `lsmod` vs `/proc/modules`, `ps` vs `/proc`, `.so` in `/etc/ld.so.preload` | Hiding |

Timestamps: `mtime` (content), `ctime` (inode change - hard to forge without clock changes), `atime` (may be disabled), `btime` (birth, where supported).

## macOS

`log show` (unified log), `/var/log/system.log`; launchd `LaunchAgents`/`LaunchDaemons`; login items; `~/Library/QuarantineEventsV2`; `TCC.db`; keychain; FSEvents; shell history; Gatekeeper and installed apps. Full memory capture is constrained by SIP - record what you could not collect.

## Network

PCAP, Zeek logs (`conn`, `dns`, `http`, `ssl`, `files`), firewall, DNS server, proxy, NetFlow, VPN, IDS alerts, DHCP leases (IP -> MAC -> host). Reconstruct streams before analyzing one.

## Cloud

| Provider | Sources |
| -------- | ------- |
| AWS | CloudTrail (management + S3 data events), VPC Flow Logs, GuardDuty, EKS audit, S3 access logs |
| Azure | Activity Log, Entra sign-in and audit logs, Microsoft 365 Unified Audit Log, Defender alerts |
| GCP | Cloud Audit Logs, VPC Flow Logs, Security Command Center, GKE audit |
| Kubernetes | API-server audit log, kubelet logs, container runtime logs |

Export before retention deletes them. Identity logs are usually the richest: new app consents, MFA changes, inbox rules, role assignments.

## Memory (Volatility 3)

Obtain symbols first (Windows PDBs / Linux ISF). Core plugins: `windows.pslist`, `pstree`, `cmdline`, `netscan`, `dlllist`, `malfind`, `handles`, `hashdump`, `registry.printkey`, `filescan`, `yarascan`; `linux.pslist`, `linux.bash`, `linux.malfind`, `linux.netstat`. Memory answers what disk cannot: injected code, decrypted config, in-memory only tooling, network state at capture time.

## Timeline

Normalize all sources to UTC, keep the source and confidence per row, and explain clock offsets before drawing conclusions. Common trap: `$SI` timestamps are attacker-controllable, `$FN` and `$UsnJrnl` are harder to forge - when they disagree, trust the journal and say why.

## Anti-forensics to look for

Log clearing (1102, gaps), timestomping, deleted USN entries, disabled history, modified `/etc/ld.so.preload`, wiped MFT entries, disabled auditd, volume shadow copy deletion, and `wevtutil` usage. Absence of logs is itself evidence - record the gap.
