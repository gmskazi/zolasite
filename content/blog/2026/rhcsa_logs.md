+++
title = 'RHCSA 11 - Logs, journals and the clock'
description = 'Search the systemd journal, keep it across restarts, find the right file in /var/log, and set up time with chrony.'
date = '2026-12-29T03:10:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'systemd']

[extra]
search_title = "journalctl, persistent journals and chrony - RHCSA"
keycap = 'journalctl'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Running systems'
+++

When something fails without saying why, the answer is nearly always in a log. The skill is narrowing thousands of lines down to the five that matter.

**Exam objectives:** Locate and interpret log files and journals, preserve system journals, and configure time service clients.

## Search the journal

`systemd` collects messages from the kernel and every service in the journal. `journalctl` reads it. On its own it prints everything, so narrow it down:

| Command | What it shows |
| --- | --- |
| `journalctl -u sshd` | One service |
| `journalctl -p err` | Errors and worse |
| `journalctl -b` | Since the last start |
| `journalctl -b -1` | The start before that |
| `journalctl --since "1 hour ago"` | From a time onwards |
| `journalctl --since 09:00 --until 10:00` | Between two times |
| `journalctl -k` | Kernel messages |
| `journalctl -f` | New messages as they arrive |
| `journalctl -n 20` | The last 20 lines |

You can combine them:

```bash
journalctl -u httpd -p warning --since today
```

The levels run from 0 for `emerg` to 7 for `debug`. `-p warning` means that level and anything more serious.

## Keep the journal after a restart

By default, RHEL keeps the journal in `/run/log/journal`. That's in memory, so it's lost when the server restarts. If `/var/log/journal` exists, the journal goes there instead and stays:

```bash
mkdir -p /var/log/journal
systemctl restart systemd-journald
journalctl --flush
```

You can also say so in the settings. Put this in `/etc/systemd/journald.conf.d/persistent.conf`, then restart the same service:

```ini
[Journal]
Storage=persistent
```

After the next restart, `journalctl --list-boots` shows more than one line. `SystemMaxUse=500M` in the same file limits how much space it takes.

## Read the files in /var/log

`rsyslog` also writes messages to text files, sorted by subject. The audit log is the exception, because `auditd` writes that one:

| File | What's in it |
| --- | --- |
| `/var/log/messages` | Most of what happens on the system |
| `/var/log/secure` | Logins, `sudo` and other security events |
| `/var/log/cron` | Scheduled jobs |
| `/var/log/audit/audit.log` | SELinux denials and audit events, from `auditd` |
| `/var/log/boot.log` | What the services said as the server started |

Some programs keep their own, such as `/var/log/httpd`. Ordinary commands work on all of these:

```bash
grep 'Failed password' /var/log/secure
tail -f /var/log/messages
```

What goes where is decided by rules in `/etc/rsyslog.conf` and `/etc/rsyslog.d`. A rule has a facility and a level, then a file. You may also see the longer form, `action(type="omfile" file="/var/log/secure")`, which does the same:

```text
authpriv.*    /var/log/secure
*.err         /var/log/errors
```

After a change, restart `rsyslog` and send a test message:

```bash
systemctl restart rsyslog
logger -p user.err 'This is a test'
```

`logrotate` renames old logs once a week and deletes them after a few, so the disk doesn't fill up.

## Set the time zone and the clock

```bash
timedatectl
timedatectl list-timezones | grep Brisbane
timedatectl set-timezone Australia/Brisbane
```

Log entries, certificates and many logins depend on the right time, so servers get it from the network. On RHEL that's the job of `chronyd`.

## Point chrony at a time server

Edit `/etc/chrony.conf`. Put a `#` in front of any `pool` or `server` lines that you don't want, and add yours. It can also get servers from DHCP, through the `sourcedir /run/chrony-dhcp` line:

```text
server classroom.lab.example.com iburst
```

`iburst` sends a few requests at the start, so the clock is right within seconds. Then restart it and check:

```bash
systemctl enable --now chronyd
systemctl restart chronyd
chronyc sources
```

```text
MS Name/IP address         Stratum Poll Reach LastRx Last sample
===============================================================================
^* classroom.lab.example.com     3   6    17     4    +12us[  +31us] +/-   14ms
```

`^` means it's a server, and `*` means it's the one in use. `^?` means it can't be used yet, because there's been no answer or too few. Wait a few seconds, then check the name.

`timedatectl` should now say `System clock synchronized: yes` and `NTP service: active`. If the service is off, `timedatectl set-ntp true` turns it on.

## Practice lab

{{ <rhel_lab id="rhcsa-logs" /> }}

## Test yourself

{{ <quiz id="rhcsa-logs" /> }}

## Sources

- Red Hat: [commands for viewing logs](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/observe-commands_for_viewing_logs) and [services that handle log messages](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/observe-services_handling_syslog_messages)
- Red Hat: [managing chrony](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-managing_chrony) and [checking that it's synchronised](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-checking_if_chrony_is_synchronized)
- systemd: [journald.conf](https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html)
- On the server: `man journalctl`, `man journald.conf`, `man chrony.conf`
