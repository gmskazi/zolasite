+++
title = 'RHCSA 12 - Schedule jobs with at, cron and timers'
description = 'Run a job once with at, repeat it with cron, or give it a systemd timer, and check that it really did run.'
date = '2026-12-29T03:05:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'systemd']

[extra]
search_title = "at, cron and systemd timers for RHCSA (RHEL 10)"
keycap = 'cron'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Running systems'
+++

There are three ways to run something later, and all three are on Red Hat's list. `at` is for once, `cron` is for a regular time, and a timer does the same with more control.

**Exam objectives:** Schedule tasks using `at`, `cron` and `systemd` timer units.

## Run something once with at

```bash
echo '/usr/local/bin/backup.sh' | at 23:30
at now + 10 minutes -f /root/job.sh
atq
atrm 2
```

Without a file or a pipe, `at` asks for the commands. Press Ctrl+D on an empty line to finish. `atq` lists what's waiting, `at -c 2` shows what job 2 will run, and `atrm 2` deletes it.

It understands times such as `noon tomorrow`, `4pm + 3 days` and `09:00 2027-03-01`. The `atd` service has to be running.

## Repeat something with cron

Each user has a table of jobs. Edit your own with `crontab -e`, or someone else's as root:

```bash
crontab -e
crontab -e -u kim
crontab -l -u kim
```

A line has five fields for the time, then the command:

```text
# minute  hour  day of month  month  day of week  command
30 2 * * 1-5 /usr/local/bin/backup.sh
*/10 * * * * logger 'still here'
```

The first runs at 02:30, Monday to Friday. The second runs every 10 minutes.

| Write | To mean |
| --- | --- |
| `*` | Every one |
| `5` | Only this one |
| `1-5` | A range |
| `1,15` | A list |
| `*/15` | Every 15th |

Sunday is 0 or 7. If you set both the day of the month and the day of the week, the job runs when either one matches.

`crontab -r` deletes the whole table without asking, and the `r` is next to the `e`. Take care.

## Schedule for the whole system

Files in `/etc/cron.d`, and `/etc/crontab` itself, have one more field, the user to run as:

```text
0 4 * * 0 root /usr/local/sbin/weekly-report
```

Leaving out the user is the usual mistake here. For a script that can run at any time of day, put it in `/etc/cron.hourly`, `cron.daily`, `cron.weekly` or `cron.monthly`, and make it executable.

## Decide who can use them

If `/etc/cron.allow` exists, only the users in it can use `crontab`. Otherwise, everyone can except those in `/etc/cron.deny`. `at` has the same pair, `/etc/at.allow` and `/etc/at.deny`. Root always can.

## Use a systemd timer

A timer starts a service. So you need two files with the same name in `/etc/systemd/system`. The service says what to run:

```ini
[Unit]
Description=Back up the website

[Service]
Type=oneshot
ExecStart=/usr/local/bin/backup.sh
```

The timer says when:

```ini
[Unit]
Description=Back up the website every night

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true

[Install]
WantedBy=timers.target
```

Call them `backup.service` and `backup.timer`. Then enable the timer, not the service:

```bash
systemctl daemon-reload
systemctl enable --now backup.timer
systemctl list-timers
```

| Setting | When it runs |
| --- | --- |
| `OnCalendar=daily` | At midnight |
| `OnCalendar=Mon..Fri 08:00` | At 8 on weekdays |
| `OnCalendar=*:0/15` | Every 15 minutes |
| `OnBootSec=5min` | 5 minutes after the server starts |
| `OnUnitActiveSec=1h` | An hour after it last ran |

`Persistent=true` runs a job that was missed because the server was off. Check that a time means what you think:

```bash
systemd-analyze calendar 'Mon..Fri 08:00'
```

## Check that it worked

Don't wait until 2:30 in the morning. Run the job yourself, then look at the logs:

```bash
systemctl start backup.service
journalctl -u backup.service
grep CROND /var/log/cron
```

A job runs with very little set up around it, so use whole paths for commands and files. `cron` mails anything a job prints to its owner, or sends it to the system log if there's no mail program. To keep it in a file instead, end the line with `>> /var/log/backup.log 2>&1`.

## Practice lab

{{ <rhel_lab id="rhcsa-scheduling" /> }}

## Test yourself

{{ <quiz id="rhcsa-scheduling" /> }}

## Sources

- Red Hat: [EX200 objectives](https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam)
- systemd: [systemd.timer](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html) and [systemd.time](https://www.freedesktop.org/software/systemd/man/latest/systemd.time.html)
- On the server: `man at`, `man 5 crontab`, `man crontab`, `man systemd.timer`, `man systemd.time`
