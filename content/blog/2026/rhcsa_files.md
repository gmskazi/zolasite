+++
title = 'RHCSA 3 - Files, links, archives and Vim'
description = 'Create, copy, move and find files, tell a hard link from a symbolic one, pack directories with tar, and edit text in Vim.'
date = '2026-12-29T03:50:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Vim']

[extra]
search_title = "Files, links, tar and find for RHCSA (RHEL 10)"
keycap = 'tar'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Command line'
+++

Files are where every other topic ends up, since services, users and networks are all set up in them. This guide covers moving files around, linking them, packing them up, and changing them in an editor that's on every system.

**Exam objectives:** Understand and use essential tools: manage files and directories, make hard and soft links, use `tar`, `gzip` and `bzip2`, and edit text files.

## Know where things are

| Directory | What's in it |
| --- | --- |
| `/etc` | Configuration for the system and its services |
| `/home` and `/root` | Home directories, and root's own |
| `/var` | Data that changes: logs, web pages, caches |
| `/usr/bin` and `/usr/sbin` | Commands |
| `/tmp` | Temporary files, which can be cleared |
| `/dev` | Disks and other devices |
| `/srv` | Data a server shares |

A path that starts with `/` is absolute and means the same thing everywhere. Any other path starts from where you are. `.` is this directory, `..` is the one above, and `~` is your home.

## Create, copy, move and delete

```bash
mkdir -p /srv/web/{css,images}
touch /srv/web/index.html
cp -a /etc/ssh /root/ssh-backup
mv /srv/web/css /srv/web/styles
rm -rf /srv/web/images
```

`mkdir -p` makes any missing directories on the way, and doesn't complain if they exist. The braces make one path for each word inside them.

`cp -a` copies directories, and keeps the owner, permissions, times and SELinux context. Plain `cp` skips directories and gives you new files owned by you.

When you're root, `rm`, `cp` and `mv` ask before they delete or replace a file. That's because RHEL gives root aliases, such as `rm='rm -i'`. `rm -rf` doesn't ask. `cp -f` still does, so put a backslash in front to skip the alias: `\cp new.conf old.conf`.

There's no undo for `rm`. Check a pattern with `ls` before you delete with it:

```bash
ls /var/tmp/*.log
rm /var/tmp/*.log
```

`*` stands for any characters, `?` for one, and `[ab]` for either. The shell fills these in before the command runs.

## Find files

`find` looks through a directory and everything below it. Give it where to start, then what to look for:

| Test | Finds |
| --- | --- |
| `-name '*.conf'` | Names that match. Use `-iname` to ignore capitals. |
| `-type f` or `-type d` | Files, or directories |
| `-user kim` and `-group ops` | What they own |
| `-size +10M` | Bigger than 10 MiB |
| `-mtime -7` | Changed in the last seven days |
| `-perm -4000` | Set-user-ID files |

`-exec` runs a command on each result. `{}` stands for the file, and `\;` ends the command. This copies every file that kim owns into one directory. Two files with the same name would overwrite each other there:

```bash
mkdir -p /root/kim-files
find / -user kim -type f -exec cp -a {} /root/kim-files/ \; 2>/dev/null
```

## Link to a file

A name in a directory points to an inode, which holds the file's owner and permissions, and says where its data is. A hard link is a second name for the same inode. A symbolic link is a small file that holds a path.

```bash
ln /srv/report.txt /srv/report-hard
ln -s /srv/report.txt /srv/report-soft
ls -li /srv
```

```text
total 8
9126 -rw-r--r--. 2 root root 14 Feb  8 09:30 report-hard
9127 lrwxrwxrwx. 1 root root 15 Feb  8 09:30 report-soft -> /srv/report.txt
9126 -rw-r--r--. 2 root root 14 Feb  8 09:30 report.txt
```

The first number is the inode, and it's the same for the hard link. The `2` after the permissions counts how many names it has.

| | Hard link | Symbolic link |
| --- | --- | --- |
| If the first name is deleted | The data is still there | The link is broken |
| Across file systems | No | Yes |
| To a directory | No | Yes |

## Pack and compress

`tar` puts many files into one. A letter picks how to compress it:

| Task | Command |
| --- | --- |
| Create, with gzip | `tar -czf /root/etc.tar.gz /etc` |
| Create, with bzip2 | `tar -cjf /root/etc.tar.bz2 /etc` |
| Create, with xz | `tar -cJf /root/etc.tar.xz /etc` |
| List what's inside | `tar -tf /root/etc.tar.gz` |
| Extract here | `tar -xf /root/etc.tar.gz` |
| Extract somewhere else | `tar -xf /root/etc.tar.gz -C /srv/restore` |

`f` has to come last in the group, because the file name follows it. When you list or extract, `tar` works out the compression by itself.

It takes the `/` off the front of each path and says so. That's on purpose: the files come out below where you are, not on top of the real ones, unless you're in `/`.

`gzip` and `bzip2` compress a single file and replace it, adding `.gz` or `.bz2`. `gunzip` and `bunzip2` put it back. Add `-k` to keep the original too. If `bzip2` is missing, install the package with the same name.

## Edit a file in Vim

`vi` is on every RHEL system. `vim` is the fuller version, from the `vim-enhanced` package. Both open in normal mode, where keys are commands and not text.

| Key | What it does |
| --- | --- |
| `i` | Start typing before the cursor. Esc stops. |
| `o` | Add a line below and start typing |
| `x` and `dd` | Delete a character, or a line |
| `u` | Undo |
| `yy` and `p` | Copy a line, and paste it below |
| `/word` | Search, then `n` for the next one |
| `gg` and `G` | Go to the first or last line |
| `:%s/old/new/g` | Swap text everywhere |
| `:wq` | Save and quit |
| `:q!` | Quit without saving |

`nano` is simpler, but it isn't always installed. Install `vim-enhanced` on your practice system and run `vimtutor` once. It takes about half an hour and covers most of this.

In the labs here, an editor opens as a plain text box with a Save button.

## Practice lab

{{ <rhel_lab id="rhcsa-files" /> }}

## Test yourself

{{ <quiz id="rhcsa-files" /> }}

## Sources

- Red Hat: [EX200 objectives](https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam)
- GNU: [the tar manual](https://www.gnu.org/software/tar/manual/tar.html)
- GNU: [the find manual](https://www.gnu.org/software/findutils/manual/find.html)
- On the server: `man hier`, `man ln`, `man tar`, `vimtutor`
