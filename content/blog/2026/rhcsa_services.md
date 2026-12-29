+++
title = 'RHCSA 8 - Services and targets with systemd'
description = 'Start, stop and enable services, read what went wrong when one fails, and choose which target a server boots into.'
date = '2026-12-29T03:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'systemd']

[extra]
search_title = "systemctl services and targets for RHCSA (RHEL 10)"
keycap = 'systemctl'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Running systems'
+++

The word that's easiest to forget is `enable`. A service you only start is gone after a restart, and Red Hat says that what you set up has to still be there after one.

**Exam objectives:** Start, stop and check services, start them at boot, boot into different targets, and boot, restart and shut down normally.

## Control a service

`systemd` starts everything on RHEL. The things it manages are called units, and a unit's name ends in its type, such as `httpd.service`. You can leave `.service` off.

```bash
systemctl enable --now httpd
systemctl status httpd
```

```text
● httpd.service - The Apache HTTP Server
     Loaded: loaded (/usr/lib/systemd/system/httpd.service; enabled; preset: disabled)
     Active: active (running) since Mon 2027-02-08 09:30:12 UTC; 4s ago
```

There are two separate things to read here. `enabled` means it starts at boot. `active (running)` means it's running now.

| Command | Now | At boot |
| --- | --- | --- |
| `systemctl start httpd` | Starts | No change |
| `systemctl stop httpd` | Stops | No change |
| `systemctl enable httpd` | No change | Will start |
| `systemctl disable httpd` | No change | Won't start |
| `systemctl enable --now httpd` | Starts | Will start |
| `systemctl disable --now httpd` | Stops | Won't start |

After you change a service's configuration, run `systemctl restart` on it. `reload` also reads the new settings, without dropping anyone who's connected, but not every service can do it.

These answer one question each, which makes them good for a quick check or a script:

```bash
systemctl is-active httpd
systemctl is-enabled httpd
systemctl list-units --type=service --state=failed
```

## Stop a service from ever starting

`disable` only means "not at boot". Another service can still start it. `mask` blocks it completely. It doesn't stop one that's already running, so add `--now` to do both:

```bash
systemctl mask --now cups
systemctl unmask cups
```

## Find out why a service failed

```bash
systemctl status httpd
journalctl -xeu httpd
```

`status` shows the last few lines of the log. `journalctl -u` has all of them. The usual causes are a mistake in a configuration file, a port that's already taken, or SELinux. Many services can check their own files, such as `httpd -t` and `sshd -t`.

## Change how a service runs

Units that come with packages are in `/usr/lib/systemd/system`. Don't edit those, because an update replaces them. Your own go in `/etc/systemd/system`, and they win.

To change one setting, add a small file on top:

```bash
systemctl edit httpd
```

That opens an editor with two comments near the top. Write between them, because anything below the second is thrown away. For example:

```ini
### Anything between here and the comment below will become the contents of the drop-in file

[Service]
Restart=always

### Edits below this comment will be discarded
```

It's saved as `override.conf`, in `/etc/systemd/system/httpd.service.d`. If you create or change unit files in any other way, tell `systemd` to read them again:

```bash
systemctl daemon-reload
```

`systemctl cat httpd` shows the unit with every change to it.

## Choose what the server boots into

A target is a group of units, used as a state for the whole system.

| Target | What you get |
| --- | --- |
| `multi-user.target` | Text logins and the network. Usual for servers. |
| `graphical.target` | The same, plus a desktop |
| `rescue.target` | One root shell, with local file systems mounted |
| `emergency.target` | One root shell and almost nothing else |

```bash
systemctl get-default
systemctl set-default multi-user.target
```

`set-default` is for the next boot, and it lasts. To change now, without a restart:

```bash
systemctl isolate multi-user.target
```

`isolate` stops everything the new target doesn't need. On a server you're reaching over SSH, `isolate rescue.target` will cut you off.

To use another target for one boot only, add `systemd.unit=rescue.target` to the kernel's line in the boot menu. The next guide covers that menu.

## Restart and shut down

```bash
systemctl reboot
systemctl poweroff
shutdown -r +10 'Restarting for updates'
shutdown -c
```

`shutdown -r` restarts after a delay in minutes and warns everyone who's logged in. `-h` turns the server off instead, and `-c` cancels.

## Practice lab

{{ <rhel_lab id="rhcsa-services" /> }}

## Test yourself

{{ <quiz id="rhcsa-services" /> }}

## Sources

- Red Hat: [changing the default target](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-changing_the_default_target_to_boot_into) and [the current target](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-changing_the_current_target)
- systemd: [the systemctl manual page](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html)
- On the server: `man systemctl`, `man systemd.service`, `man bootup`
