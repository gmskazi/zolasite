+++
title = "CCNA Cybersecurity 8 - Windows, Linux and server profiles"
description = "Learn the parts of Windows and Linux that investigations turn on, then compare a server with a profile of what's normal."
date = '2026-12-29T05:50:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Linux"]

[extra]
search_title = "Windows event IDs and profiles: CCNA Cybersecurity"
keycap = "PID"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Host analysis"
+++

To notice what's wrong on a computer, you have to know what's supposed to be there. This guide covers the parts of Windows and Linux that turn up in investigations, then how to write down what's normal for a server.

**Exam topics:** 3.2 components of an operating system, and 5.8 server profiling.

## Processes, threads and services

| Word | What it means |
| --- | --- |
| **Process** | A running program, with its own memory. It has at least one thread. |
| **Thread** | A piece of work inside a process. Threads in one process share its memory. |
| **Service** (Windows) or **daemon** (Linux) | A process that runs in the background. It can start with the computer, before anyone logs in. |
| **Parent process** | The one that started this one |

The parent is often the best clue. Word starting PowerShell is strange. PowerShell started by an administrator isn't.

## Windows

| Part | What it is | Why an analyst cares |
| --- | --- | --- |
| **Registry** | A database of settings, in keys and values | Malware adds itself here so that it starts again |
| **Handle** | A number that a program uses to reach something, such as a file | Shows what a process has open |
| **WMI** | A way to ask Windows about itself and to manage it, also from another computer | Attackers use it to run commands without bringing a file |
| **Task Scheduler** | Runs programs at a time, or when something happens | Another way for malware to stay |
| **NTFS permissions** | A list on each file of who's allowed and who's denied | Shows who could have opened or changed it |

The registry has five root keys:

| Key | Holds |
| --- | --- |
| `HKEY_LOCAL_MACHINE` (HKLM) | Settings for the whole computer |
| `HKEY_CURRENT_USER` (HKCU) | Settings for the person who's logged in |
| `HKEY_USERS` (HKU) | Settings for every profile that's loaded |
| `HKEY_CLASSES_ROOT` (HKCR) | Which program opens which kind of file |
| `HKEY_CURRENT_CONFIG` (HKCC) | The hardware in use now |

Programs listed under `Software\Microsoft\Windows\CurrentVersion\Run` start when somebody logs in. It's in both `HKLM` and `HKCU`, so check both.

## Event IDs worth knowing

| ID | What happened |
| --- | --- |
| 4624 | A login worked |
| 4625 | A login failed |
| 4634 | A session ended |
| 4648 | Someone used a different account's name and password |
| 4672 | An account with powerful rights logged in |
| 4688 | A process started |
| 4720 | An account was made |
| 4732 | An account was added to a local security group |
| 7045 | A service was installed |
| 1102 | The security log was **cleared** |

A login also has a type. **2** is at the keyboard, **3** is over the network, **5** is a service, and **10** is Remote Desktop.

All but one of these are in the **Security** log. 7045 is in the **System** log, and the Security log's version of it is 4697.

Read them together. Many 4625s, then a 4624 of type 10, then 4720 and 4732, is somebody guessing a password over Remote Desktop and making themselves an administrator.

## Linux

| Part | What it is |
| --- | --- |
| **Inode** | Where Linux keeps facts about a file: its type, size, owner, permissions and times. The name isn't in it. |
| **Symbolic link** | A small file that holds the path to another one |
| **Permissions** | Read, write and execute, for the owner, the group and everyone else |
| **`/etc/passwd`** | The accounts. Anyone with user ID **0** is root, whatever their name is. |
| **`/etc/shadow`** | The hashed passwords |
| **`/var/log`** | The logs |
| **cron** | Runs commands on a schedule, from `/etc/crontab`, `/etc/cron.d` and each user's own table |

Permissions are often written as numbers. Read is 4, write is 2 and execute is 1, and you add them up:

| Number | Letters | Who can do what |
| --- | --- | --- |
| `644` | `rw-r--r--` | The owner can change it, and everyone can read it |
| `755` | `rwxr-xr-x` | Everyone can run it |
| `600` | `rw-------` | Only the owner can read it. Private keys should look like this. |
| `777` | `rwxrwxrwx` | Anyone can change it, so avoid it |

Where the logins are logged depends on the system. Red Hat's family uses `/var/log/secure`, and Ubuntu uses `/var/log/auth.log`. Debian 12 and later keep them in the systemd journal unless you install rsyslog, so use `journalctl` there.

## Profile a server

A **profile**, or baseline, is a note of what's normal, taken when you believe the server is clean. Later you compare. These five make a good one:

| Element | On Linux | On Windows | What you're looking for |
| --- | --- | --- | --- |
| **Listening ports** | `ss -tlnp` | `netstat -ano` | A port that nobody can explain |
| **Users and service accounts** | `who`, `/etc/passwd` | `net user` | A new account, or a service account that logs in |
| **Running processes** | `ps aux` | `tasklist` | A name that's nearly right, or a program running from a temporary folder |
| **Scheduled tasks** | `ls /etc/cron.d`, `crontab -l` | `schtasks /query` | A job that nobody added |
| **Applications** | `dnf list --installed` | `winget list` | Software that isn't on the list |

The scenario decides which one to check. "It's sending data every five minutes" points at scheduled tasks. "Someone can connect on 4444" points at listening ports.

This finds every account that's really root:

```bash
awk -F: '$3 == 0' /etc/passwd
```

There should be one line. The third column is the user ID, and the kernel looks at that, not at the name.

## Practice lab

{{ <rhel_lab id="ccnacbr-profile" /> }}

## Test yourself

{{ <quiz id="ccnacbr-profile" /> }}

## Sources

- Microsoft: [processes and threads](https://learn.microsoft.com/en-us/windows/win32/procthread/about-processes-and-threads), [services](https://learn.microsoft.com/en-us/windows/win32/services/services), [handles](https://learn.microsoft.com/en-us/windows/win32/sysinfo/handles-and-objects), [WMI](https://learn.microsoft.com/en-us/windows/win32/wmisdk/wmi-start-page), [the registry](https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/windows-registry-advanced-users), [Run keys](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys) and [Task Scheduler](https://learn.microsoft.com/en-us/windows/win32/taskschd/about-the-task-scheduler)
- Microsoft: events [4624](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-4624), [4625](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-4625), [4688](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-4688), [4732](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-4732) and [1102](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-1102)
- Microsoft: [netstat](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/netstat), [net user](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/net-user), [tasklist](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/tasklist), [schtasks](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/schtasks-query) and [winget](https://learn.microsoft.com/en-us/windows/package-manager/winget/list), and event [4697](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-4697)
- Linux manual pages: [inode](https://man7.org/linux/man-pages/man7/inode.7.html), [symlink](https://man7.org/linux/man-pages/man7/symlink.7.html), [daemon](https://man7.org/linux/man-pages/man7/daemon.7.html) and [chmod](https://man7.org/linux/man-pages/man1/chmod.1.html)
- NIST: [SP 800-86, forensics in incident response (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-86.pdf). Ubuntu: [log files](https://ubuntu.com/tutorials/viewing-and-monitoring-log-files).
- Red Hat: [which log holds what](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/8/html/configuring_basic_system_settings/assembly_troubleshooting-problems-using-log-files_configuring-basic-system-settings). Debian: [the change to the journal in version 12](https://www.debian.org/releases/bookworm/amd64/release-notes.en.txt). DNF: [the list command](https://dnf5.readthedocs.io/en/latest/commands/list.8.html).

Next: [logs, the 5-tuple and regular expressions](@/blog/2026/ccna_cybersecurity_logs.md).
