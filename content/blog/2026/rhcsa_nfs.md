+++
title = 'RHCSA 15 - NFS shares and autofs'
description = 'Mount a directory from another server with NFS, keep it mounted after a restart, and have autofs mount it only when needed.'
date = '2026-12-29T02:50:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Storage']

[extra]
search_title = "NFS mounts and autofs maps for RHCSA (RHEL 10)"
keycap = 'autofs'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Storage'
+++

NFS lets one server use a directory on another as if it were its own. Mounting one takes a line. `autofs` takes two small files, and people get stuck because the two look so alike.

**Exam objectives:** Mount and unmount network file systems using NFS, and configure `autofs`.

## See what a server shares

Install the client first, then ask:

```bash
dnf install -y nfs-utils
showmount -e serverb
```

```text
Export list for serverb:
/srv/docs  192.168.50.0/24
/srv/homes 192.168.50.0/24
```

Some servers only allow NFS version 4 and don't answer `showmount`. In that case mount the top of the share, look around, and unmount it:

```bash
mount serverb:/ /mnt
ls /mnt/srv
umount /mnt
```

## Mount it

What to mount is the server's name, a colon and the directory:

```bash
mkdir -p /docs
mount -t nfs serverb:/srv/docs /docs
findmnt /docs
```

To mount it at every boot, add this to `/etc/fstab`:

```text
serverb:/srv/docs  /docs  nfs  defaults,_netdev  0 0
```

`_netdev` says that this needs the network. The system works that out for `nfs` by itself, so it's only there to be clear. Then test it the same way as any other line:

```bash
systemctl daemon-reload
mount -a
findmnt /docs
```

| Option | What it does |
| --- | --- |
| `rw` or `ro` | Allows changes, or only reading |
| `sync` | Each write waits until the server has it |
| `vers=4.2` | Picks the NFS version |
| `_netdev` | Marks it as needing the network |

Files keep their owner's number, not the name. If kim is user 2001 on one server and 1005 on another, the permissions won't match. Also, root on your server is treated as `nobody` on theirs, unless they've turned that off.

## Mount it only when it's needed

`autofs` mounts a share the moment somebody uses it, and unmounts it after five minutes without use. So a server that's switched off doesn't hold up yours.

```bash
dnf install -y autofs nfs-utils
```

You need two files. The master map says which directory to look after, and where the details are. The other map has those details.

### Shares under one directory

This is an indirect map. In `/etc/auto.master.d/shares.autofs`:

```text
/shares  /etc/auto.shares
```

In `/etc/auto.shares`:

```text
docs  -rw,sync  serverb:/srv/docs
```

Now `/shares/docs` leads to `serverb:/srv/docs`. The key, `docs`, is only the last part of the path. `autofs` makes the directories itself, so don't create them.

### One exact path

This is a direct map. The master map has `/-` in place of a directory, and the key is the whole path:

```text
/-  /etc/auto.direct
```

```text
/mnt/docs  -rw,sync  serverb:/srv/docs
```

### A home directory for each user

An asterisk matches any name, and `&` puts the same name in on the other side. One line then covers everybody:

```text
*  -rw,sync  serverb:/srv/homes/&
```

If the master map says `/homes  /etc/auto.homes`, then `/homes/kim` mounts `serverb:/srv/homes/kim`.

## Start it and test it

```bash
systemctl enable --now autofs
ls /shares/docs
findmnt /shares/docs
```

`ls /shares` can look empty until something's been used. That's normal, so go to the full path. After you change the master map or a direct map, run `systemctl restart autofs`. Changes in an indirect map are picked up when they're next used.

| Problem | Where to look |
| --- | --- |
| Nothing happens | The file in `/etc/auto.master.d` has to end in `.autofs` |
| `No such file or directory` | The key, or the path on the server |
| It worked, but not after a restart | `systemctl enable autofs` |
| Still stuck | `journalctl -u autofs` |

## Practice lab

{{ <rhel_lab id="rhcsa-nfs" /> }}

## Test yourself

{{ <quiz id="rhcsa-nfs" /> }}

## Sources

- Red Hat: [mounting an NFS share by hand](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-manually_mounting_an_nfs_share) and [at boot](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-mounting_an_nfs_share_automatically_when_the_system_boots)
- Red Hat: [the autofs configuration files](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-the_autofs_configuration_files) and [configuring autofs mount points](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-configuring_autofs_mount_points)
- Red Hat: [mounting home directories with autofs](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-automounting_nfs_server_user_home_directories_with_autofs_service)
- On the server: `man nfs`, `man 5 autofs`, `man auto.master`
