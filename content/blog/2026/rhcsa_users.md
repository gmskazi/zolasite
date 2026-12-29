+++
title = 'RHCSA 4 - Users, groups, passwords and sudo'
description = 'Create and change accounts and groups, set when passwords expire, and give people exactly the root access they need with sudo.'
date = '2026-12-29T03:45:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Security']

[extra]
search_title = "useradd, chage and sudo for RHCSA (RHEL 10)"
keycap = 'users'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Users and security'
+++

Account tasks are quick marks if you know the options, because every one comes down to a single command. The danger is in the small print, such as the option that quietly takes someone out of all their groups.

**Exam objectives:** Manage users and groups: local accounts, passwords and their ageing, groups, and privileged access.

## See who's who

Accounts are lines in text files. You rarely edit them by hand, but you'll read them all the time:

```bash
getent passwd kim
id kim
```

```text
kim:x:1001:1001:Kim Lee:/home/kim:/bin/bash
uid=1001(kim) gid=1001(kim) groups=1001(kim),10(wheel)
```

The fields are the name, a placeholder for the password, the user ID, the main group's ID, a comment, the home directory and the login shell.

| File | What's in it |
| --- | --- |
| `/etc/passwd` | Accounts |
| `/etc/shadow` | Password hashes, and when they expire. Only root can read it. |
| `/etc/group` | Groups and their extra members |
| `/etc/login.defs` | Defaults for new accounts |
| `/etc/skel` | Files that are copied into each new home |

## Create an account

```bash
useradd -u 2001 -c 'Kim Lee' -G wheel kim
passwd kim
```

| Option | What it sets |
| --- | --- |
| `-u 2001` | The user ID |
| `-g staff` | The main group. Without it, the user gets a group of their own. |
| `-G ops,web` | Extra groups |
| `-c 'Kim Lee'` | The comment |
| `-d /srv/kim` | The home directory |
| `-s /sbin/nologin` | The login shell |
| `-r` | A system account, for a service |

A new account has no password, so nobody can log in to it with one until you set it. `/sbin/nologin` is the shell for an account that should own files or run a service, but never log in.

When you're root, `passwd` warns about a weak password but still accepts it.

## Change or delete an account

`usermod` uses many of the same letters as `useradd`:

```bash
usermod -aG ops kim
usermod -L kim
usermod -U kim
userdel -r kim
```

**Always use `-a` with `-G`.** `-aG` adds to the user's groups. `-G` on its own replaces them, so they lose every other extra group.

`-L` locks the password and `-U` unlocks it. `userdel -r` also deletes the home directory. Without `-r` the files stay, owned by a number that no longer has a name.

A new group only counts from the next login. If `id` looks right but access doesn't work, log out and in again.

## Create a group

```bash
groupadd -g 5000 ops
groupmod -n operations ops
groupdel operations
```

`-n` gives it a new name. You can't delete a group while it's somebody's main group, unless you force it with `-f`.

## Set when a password expires

`chage` controls ageing. List what's set first:

```bash
chage -l kim
```

```text
Last password change  : Feb 08, 2027
Password expires      : Nov 23, 2300
Password inactive     : never
Account expires       : never
```

Three more lines give the numbers behind those dates: the fewest days between changes, the most, and how many days of warning there are.

A password that lasts 99999 days never really expires. Newer versions, including the one in RHEL 10, work out the date anyway and show one in the year 2300.

| Option | What it sets |
| --- | --- |
| `-M 90` | The password lasts 90 days |
| `-m 2` | Two days before it can be changed again |
| `-W 14` | Warnings start 14 days before |
| `-I 7` | The account is locked 7 days after the password expires |
| `-E 2027-12-31` | The account itself stops working from this date |
| `-d 0` | The user has to choose a new password at the next login |

`-M` is about the password, and `-E` is about the whole account. Read which one a task wants.

These only change one person. To set the defaults for accounts made from now on, edit `PASS_MAX_DAYS`, `PASS_MIN_DAYS` and `PASS_WARN_AGE` in `/etc/login.defs`. Accounts that already exist don't change.

## Switch to another user

```bash
su - kim
sudo -i
```

`su - kim` asks for kim's password, or nothing at all if you're root. The `-` gives you a full login, with their home and settings. `sudo -i` opens a root shell and asks for your own password.

## Give someone root access with sudo

On RHEL, everyone in the `wheel` group can run any command with `sudo`. For anything narrower, put a rule in its own file in `/etc/sudoers.d`:

```bash
visudo -f /etc/sudoers.d/ops
```

```text
%ops ALL=(root) /usr/bin/systemctl restart httpd
kim  ALL=(ALL)  NOPASSWD: ALL
```

A rule says who, on which hosts, as whom, and which commands. `%` means a group. `NOPASSWD:` skips the password, so anyone who gets in as kim is root straight away. Leave it out unless you need it. Always write the whole path of a command.

Use `visudo`, because it checks for mistakes before it saves. `sudo` ignores a line that it can't read, so a rule with a mistake in it does nothing. You can check every file again afterwards:

```bash
chmod 440 /etc/sudoers.d/ops
visudo -c
sudo -l -U kim
```

`visudo -c` wants each file to have the mode 0440, and complains about any that don't, even one that `visudo` made. `sudo` still reads them, so it's only tidying up. The last command lists what kim may run. `sudo` skips files in that directory whose names have a full stop in them, so don't call one `ops.conf`.

## Practice lab

{{ <rhel_lab id="rhcsa-users" /> }}

## Test yourself

{{ <quiz id="rhcsa-users" /> }}

## Sources

- Red Hat: [granting sudo access to a user](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-granting_sudo_access_to_a_user)
- Red Hat: [enabling unprivileged users to run certain commands](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-enabling_unprivileged_users_to_run_certain_commands)
- Red Hat: [user authorizations in sudoers](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-user_authorizations_in_sudoers)
- On the server: `man useradd`, `man usermod`, `man chage`, `man sudoers`
