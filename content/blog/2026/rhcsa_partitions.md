+++
title = 'RHCSA 13 - Partitions, file systems and swap'
description = 'Partition a GPT disk, format it as XFS, ext4 or VFAT, add swap, and mount it all at boot by UUID or label.'
date = '2026-12-29T03:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Storage']

[extra]
search_title = "Partitions, fstab and swap for RHCSA (RHEL 10)"
keycap = 'fstab'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Storage'
+++

Storage tasks follow the same steps every time: make the space, format it, mount it, and make that last. The one real danger is `/etc/fstab`, where a typing mistake can stop the server from starting.

**Exam objectives:** List, create and delete partitions on GPT disks, create and mount VFAT, ext4 and XFS file systems, mount them at boot by UUID or label, and add swap without harming what's there.

## Look before you change anything

List the disks, what's on each one, and where it's mounted:

```bash
lsblk -o NAME,SIZE,FSTYPE,MOUNTPOINTS
```

```text
NAME          SIZE FSTYPE      MOUNTPOINTS
vda            20G
├─vda1        600M vfat        /boot/efi
├─vda2          1G xfs         /boot
└─vda3       18.4G LVM2_member
  ├─rhel-swap   2G swap        [SWAP]
  └─rhel-root 16.4G xfs         /
vdb            10G
```

`vdb` has nothing on it, so it's safe to use. Virtual disks are usually called `vda`, `vdb` and so on. Others are `sda` or `nvme0n1`.

| Command | What it shows |
| --- | --- |
| `lsblk` | Disks, their partitions and where they're mounted |
| `lsblk -f` or `blkid` | File systems, labels and UUIDs |
| `parted /dev/vdb print` | The partition table of one disk |
| `df -h` | How full each file system is |
| `findmnt` | Everything that's mounted |

## Create a partition

A new disk needs a partition table first. Use GPT. **`mklabel` erases what's on the disk**, so only run it on an empty one:

```bash
parted /dev/vdb mklabel gpt
parted /dev/vdb mkpart data xfs 1MiB 1GiB
parted /dev/vdb mkpart docs ext4 1GiB 1536MiB
parted /dev/vdb print
```

`mkpart` takes a name, a file system type, a start and an end. The type is only a note for other tools, because `parted` doesn't format anything. Starting at `1MiB` keeps the partition in line with the disk.

The end is a position, not a size. For a 500 MiB partition that starts at 1024 MiB, the end is 1524 MiB.

If a new partition doesn't show up in `lsblk`, run `udevadm settle`, or `partprobe /dev/vdb`.

`fdisk /dev/vdb` does the same job with questions. On a new disk, press `g` first for a GPT table, because the default is the older MBR. Then use `n` for new, `p` to print, `t` for the type and `w` to save. There you can give a size, such as `+500M`, and nothing changes until you press `w`.

To delete partition 2:

```bash
parted /dev/vdb rm 2
```

## Format it

| File system | Command | Good to know |
| --- | --- | --- |
| XFS | `mkfs.xfs /dev/vdb1` | RHEL's default. It can grow, but never shrink. |
| ext4 | `mkfs.ext4 /dev/vdb2` | It can do both, though only while unmounted to shrink. |
| VFAT | `mkfs.vfat /dev/vdb3` | For sharing with Windows and firmware. It has no owners or permissions. |

Give it a label at the same time if you want to mount it by name. The option is different for each: `-L` for XFS and ext4, and `-n` for VFAT.

```bash
mkfs.ext4 -L docs /dev/vdb2
```

To label one that's already there, use `xfs_admin -L` while it's unmounted, `e2label` or `fatlabel`.

## Mount it now

```bash
mkdir -p /data
mount /dev/vdb1 /data
findmnt /data
umount /data
```

If `umount` says the target is busy, somebody's using it. That may be your own shell, if you're in that directory. `lsof +f -- /data` or `fuser -vm /data` lists who it is.

## Mount it at every boot

A line in `/etc/fstab` has six fields:

```text
UUID=5f0c7c1e-3f55-4a0e-8b0c-6f2f3d1b9a77  /data  xfs   defaults  0 0
LABEL=docs                                 /docs  ext4  defaults  0 0
```

They are what to mount, where, the type, the options, and two numbers for old backup and checking tools. `0 0` is fine for both.

Use the UUID or a label, not `/dev/vdb1`. Disk names can change when you add a disk, and these don't. This adds the line without any copying by hand:

```bash
echo "UUID=$(blkid -s UUID -o value /dev/vdb1) /data xfs defaults 0 0" >> /etc/fstab
```

**Test it before you restart.** `mount -a` mounts everything in the file that isn't mounted yet, so a mistake shows up now and not at boot:

```bash
systemctl daemon-reload
findmnt --verify
mount -a
findmnt /data
```

If a server does stop in emergency mode because of this file, log in with root's password and fix the line, or put a `#` in front of it. Then run `systemctl reboot`. The option `nofail` lets a server start even when a disk is missing.

## Add swap

Swap is disk space the kernel uses when memory runs short. You can use a partition or a file:

```bash
parted /dev/vdb mkpart swap linux-swap 1536MiB 2GiB
mkswap /dev/vdb3
swapon /dev/vdb3
swapon --show
```

`free -h` shows the new total. For every boot, add it to `/etc/fstab` too. Swap isn't mounted anywhere, so the second field is `none`:

```text
UUID=0c1d2e3f-1111-2222-3333-444455556666  none  swap  defaults  0 0
```

`swapon -a` turns on everything in the file, so it's the test for these lines. To take swap away, run `swapoff`, then delete the line.

Adding more swap doesn't touch what's already there. That's what a task means by "non-destructively": the old swap, partitions and data are all still there afterwards.

## Practice lab

{{ <rhel_lab id="rhcsa-partitions" /> }}

## Test yourself

{{ <quiz id="rhcsa-partitions" /> }}

## Sources

- Red Hat: [creating a partition with parted](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_a_partition_with_parted) and [a partition table](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_a_partition_table_on_a_disk_with_parted)
- Red Hat: [creating an XFS file system](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_an_xfs_file_system_with_mkfs_xfs) and [adding a file system to /etc/fstab](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-adding_a_file_system_to__etc_fstab)
- Red Hat: [creating a swap partition](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_and_managing_a_standard_swap_partition) and [a swap file](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_a_swap_file)
- On the server: `man parted`, `man fstab`, `man mkfs.xfs`, `man mkswap`
