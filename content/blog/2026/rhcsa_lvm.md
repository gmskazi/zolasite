+++
title = 'RHCSA 14 - LVM: volumes you can grow'
description = 'Build physical volumes, volume groups and logical volumes, extend one with its file system while in use, and remove them.'
date = '2026-12-29T02:55:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Storage']

[extra]
search_title = "LVM on RHEL 10: create and extend volumes - RHCSA"
keycap = 'lvm'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Storage'
+++

A partition is hard to make bigger once there's another one after it. A logical volume isn't: you can grow it while people are using it, even onto a second disk. Extending one is on Red Hat's list.

**Exam objectives:** Create and remove physical volumes, assign them to volume groups, create and delete logical volumes, and extend existing ones.

## The three layers

| Layer | What it is | Commands |
| --- | --- | --- |
| Physical volume (PV) | A disk or partition that's been given to LVM | `pvcreate`, `pvs`, `pvremove` |
| Volume group (VG) | One pool of space, made from one or more PVs | `vgcreate`, `vgs`, `vgextend` |
| Logical volume (LV) | A piece of that pool, which you format and mount | `lvcreate`, `lvs`, `lvextend` |

`pvs`, `vgs` and `lvs` print one line each. `pvdisplay`, `vgdisplay` and `lvdisplay` give the details.

## Build one

```bash
pvcreate /dev/vdb /dev/vdc
vgcreate vgdata /dev/vdb /dev/vdc
lvcreate -n lvweb -L 2G vgdata
mkfs.xfs /dev/vgdata/lvweb
```

You can use a whole disk or a partition. The new volume appears as `/dev/vgdata/lvweb`, and also as `/dev/mapper/vgdata-lvweb`. They're the same thing.

If you use a partition for LVM, set its type first with `parted /dev/vdb set 1 lvm on`.

| To ask for | Use |
| --- | --- |
| A size | `-L 2G` or `-L 500M` |
| A number of extents | `-l 60` |
| A share of the group | `-l 50%VG` |
| All the space that's left | `-l 100%FREE` |

## Count in extents when a task does

LVM hands out space in blocks called physical extents, 4 MiB each unless you say otherwise. A task may ask for a different size, and for a volume with a number of extents:

```bash
vgcreate -s 16M vgapp /dev/vdc
lvcreate -n lvapp -l 60 vgapp
vgs -o vg_name,vg_extent_size,vg_free
```

That's 60 extents of 16 MiB, so 960 MiB. The extent size is set when you create the group, so read the whole task first. A size that isn't a whole number of extents is rounded up.

## Mount it at boot

It's the same as any other file system. A logical volume's path doesn't change, so you can use it in `/etc/fstab`, or use the UUID if the task asks for that:

```text
/dev/vgdata/lvweb  /srv/web  xfs  defaults  0 0
```

```bash
mkdir -p /srv/web
systemctl daemon-reload
mount -a
```

## Make it bigger

Check that the group has room. If it doesn't, give it another disk:

```bash
vgs vgdata
vgextend vgdata /dev/vdd
```

`vgextend` prepares the disk for LVM too, so you don't have to run `pvcreate` first. Then grow the volume and its file system together:

```bash
lvextend -r -L +1G /dev/vgdata/lvweb
df -h /srv/web
```

**Don't forget `-r`.** It grows the file system as well as the volume. Without it, `lvs` shows the new size and `df` still shows the old one.

`+1G` adds to the size, and `-L 3G` sets it. Read the task to see which it wants: "extend by 1 GiB" isn't the same as "extend to 3 GiB".

If you did leave out `-r`, finish the job by hand. The command depends on the file system:

| File system | Command | Give it |
| --- | --- | --- |
| XFS | `xfs_growfs /srv/web` | The directory it's mounted on |
| ext4 | `resize2fs /dev/vgdata/lvweb` | The volume |

Both work while it's mounted. For swap, turn it off first, then extend the volume, run `mkswap` again and turn it back on. `mkswap` gives it a new UUID, so change that in `/etc/fstab` if you mount it that way.

XFS can't shrink. ext4 can, with `lvreduce -r`, but it has to be unmounted, so nobody can be using it. Back up first.

## Take it apart

Go in the opposite order. This deletes the data:

```bash
umount /srv/web
lvremove /dev/vgdata/lvweb
vgremove vgdata
pvremove /dev/vdb /dev/vdc
```

Delete its line in `/etc/fstab` as well, or the next boot will wait for a volume that's gone, then stop in emergency mode.

To take one disk out and keep the rest, move its data off first:

```bash
pvmove /dev/vdb
vgreduce vgdata /dev/vdb
pvremove /dev/vdb
```

## Practice lab

{{ <rhel_lab id="rhcsa-lvm" /> }}

## Test yourself

{{ <quiz id="rhcsa-lvm" /> }}

## Sources

- Red Hat: [creating a physical volume](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_an_lvm_physical_volume), [a volume group](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_an_lvm_volume_group) and [a logical volume](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-creating_a_linear_thick_logical_volume)
- Red Hat: [extending a volume group](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-extending_an_lvm_volume_group) and [a logical volume](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-extending_a_linear_logical_volume)
- Red Hat: [removing logical volumes](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-removing_logical_volumes) and [increasing the size of an XFS file system](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/storage-increasing_the_size_of_an_xfs_file_system_with_xfsgrowfs)
- On the server: `man lvm`, `man lvcreate`, `man lvextend`
