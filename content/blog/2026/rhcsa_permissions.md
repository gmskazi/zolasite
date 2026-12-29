+++
title = 'RHCSA 5 - Permissions, umask and shared directories'
description = 'Read and set rwx permissions, build a directory that a team can share, change the default with umask, and fix access problems.'
date = '2026-12-29T03:40:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Security']

[extra]
search_title = "chmod, umask and setgid directories for RHCSA"
keycap = 'chmod'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Users and security'
+++

When someone can't open a file, the reason is nearly always in one line of `ls -l`. Learn to read that line properly and you can fix most access problems in a few seconds.

**Exam objectives:** Set standard ugo/rwx permissions, manage default file permissions, and diagnose and correct file permission problems.

## Read the permissions

```bash
ls -ld /srv/project /srv/project/plan.txt
```

```text
drwxrwx---. 2 root ops   22 Feb  8 09:30 /srv/project
-rw-r-----. 1 kim  ops 1204 Feb  8 09:30 /srv/project/plan.txt
```

The first letter is the type: `-` for a file, `d` for a directory, `l` for a link. Then come three groups of three: the owner, the group, and everyone else. The `.` at the end says the file has an SELinux context.

Linux uses the first group that fits you, and stops there. If you own a file, only the owner's permissions count, even if the group's are wider. Root skips these checks, except that a file still needs an `x` somewhere before root can run it.

| Letter | On a file | On a directory |
| --- | --- | --- |
| `r` | Read it | List the names inside |
| `w` | Change it | Add, rename and delete files inside |
| `x` | Run it | Go into it, and reach what's inside |

So deleting a file depends on the directory, not the file. To open a file you need `x` on every directory in its path.

## Change permissions

Numbers set all of them at once. Add up 4 for read, 2 for write and 1 for execute:

```bash
chmod 640 /srv/project/plan.txt
chmod 750 /usr/local/bin/backup.sh
```

`640` is `rw-` for the owner, `r--` for the group and nothing for others. Letters change only what you name:

```bash
chmod g+w,o-rwx /srv/project/plan.txt
chmod -R u=rwX,g=rX,o= /srv/project
```

`u`, `g`, `o` and `a` are the owner, group, others and all. A capital `X` adds execute to directories, and to files that already have it for someone. That makes it safe with `-R`, where a small `x` would make every file a program.

## Change the owner

```bash
chown kim /srv/project/plan.txt
chown kim:ops /srv/project/plan.txt
chgrp -R ops /srv/project
```

Only root can give a file to somebody else.

## Share a directory with a team

By default, a new file belongs to the main group of whoever made it, so the rest of the team may not be able to open it. Set-group-ID on the directory fixes that. New files take the directory's group instead:

```bash
mkdir /srv/ops
chgrp ops /srv/ops
chmod 2770 /srv/ops
ls -ld /srv/ops
```

```text
drwxrws---. 2 root ops 6 Feb  8 09:30 /srv/ops
```

The leading `2` is set-group-ID, and it shows as an `s` in the group's place. It only sets the group. Whether the team can change each other's files still depends on the group having `w`, which comes from the umask below.

These are the three special ones:

| Number | Name | What it does |
| --- | --- | --- |
| `4000`, `u+s` | Set-user-ID | A program runs as the file's owner |
| `2000`, `g+s` | Set-group-ID | New files in a directory take its group |
| `1000`, `+t` | Sticky | In a shared directory, you can only delete your own files |

`/tmp` uses the sticky one, which is why it's `drwxrwxrwt`. A capital `S` or `T` means the execute permission below it is missing, which is usually a mistake.

## Change the default with umask

New files start from 666 and new directories from 777. The umask is what gets taken away:

| umask | New files | New directories |
| --- | --- | --- |
| `0022` | 644 | 755 |
| `0027` | 640 | 750 |
| `0077` | 600 | 700 |

A new, empty file is never executable, whatever the umask is. A copy can be, because `cp` starts from the original's permissions.

```bash
umask
umask 027
```

That only lasts until you log out. To keep it for one user, add the line to their `~/.bashrc`. To change it for everyone who logs in, put it in a file in `/etc/profile.d`:

```bash
echo 'umask 027' > /etc/profile.d/umask.sh
```

Check it with a new login, not in the shell you're in: `su - kim -c umask`.

## Work out why access fails

Go through these in order:

1. **Who are they?** Run `id kim`. If you've just added a group, they have to log in again.
2. **What's on the whole path?** `namei -l /srv/project/plan.txt` lists the permissions of every directory on the way.
3. **Which group of three applies?** Owner first, then group, then others.
4. **Still no luck?** It may be SELinux, which guide 19 covers. Permissions are checked first, and both have to say yes.

Test it as that person instead of guessing:

```bash
sudo -u kim cat /srv/project/plan.txt
```

## Practice lab

{{ <rhel_lab id="rhcsa-permissions" /> }}

## Test yourself

{{ <quiz id="rhcsa-permissions" /> }}

## Sources

- Red Hat: [controlling how users and processes interact with files](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-control_how_users_and_processes_interact_with_files)
- GNU: [the coreutils manual on file permissions](https://www.gnu.org/software/coreutils/manual/html_node/File-permissions.html)
- On the server: `man chmod`, `man umask`, `man namei`
