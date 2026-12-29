+++
title = 'RHCE 11 - Storage, SELinux and archives'
description = 'Use Ansible to partition disks, make LVM volumes and swap, mount file systems, set SELinux types and ports, and pack up files.'
date = '2026-12-29T01:30:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Storage']

[extra]
search_title = "Ansible storage and SELinux: LVM, mount, sefcontext"
keycap = 'disk'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Everyday RHEL jobs'
+++

These are the jobs where a wrong playbook can lose data, so check first and change second. Almost everything here needs `ansible.posix` or `community.general`. [Guide 9](@/blog/2026/rhce_collections.md) installs them.

**Exam objectives:** Use Ansible modules for file systems, storage devices, archiving, and security.

## Look at the disks first

```bash
ansible db -m ansible.builtin.command -a lsblk
ansible db -m ansible.builtin.setup -a 'filter=ansible_devices'
```

In a playbook, the same facts let you skip a server that doesn't have the disk:

```yaml
    - name: Make the volume group
      community.general.lvg:
        vg: store
        pvs: /dev/vdb
      when: "'vdb' in ansible_facts['devices']"
```

## Partitions

```yaml
    - name: Make a partition
      community.general.parted:
        device: /dev/vdb
        label: gpt
        number: 1
        part_start: 1MiB
        part_end: 1GiB
        flags: [lvm]
        state: present
```

`number` is the partition's number, and you always have to give it. The next one starts where this ends. Without `part_start` and `part_end`, it uses the whole disk. `label: gpt` matters, because the module makes an MBR table, `msdos`, if you leave it out. If the disk already has the other kind of table, this replaces it, and **its partitions are lost**. `state` matters even more: the default is `info`, which only looks.

## LVM

```yaml
    - name: Make the volume group
      community.general.lvg:
        vg: store
        pvs: /dev/vdb1
        pesize: 8M

    - name: Make the logical volume
      community.general.lvol:
        vg: store
        lv: reports
        size: 600m
```

`lvg` makes the physical volumes for you. To add a disk later, list all of them again: `pvs: /dev/vdb1,/dev/vdc`. Any you leave out are taken away.

`size` is a number with a unit, or a share, such as `50%VG` or `100%FREE`. To make a volume bigger and its file system with it:

```yaml
    - name: Grow it
      community.general.lvol:
        vg: store
        lv: reports
        size: 1g
        resizefs: true
```

It refuses to make one smaller unless you add `force: true`, because that can destroy what's on it.

## A volume that might not fit

Servers with different disks can still share a playbook. Put the first try in a `block`, and what to do instead in `rescue`:

```yaml
    - name: Make the volume, or a smaller one
      block:
        - name: Try 4 GiB
          community.general.lvol:
            vg: store
            lv: scans
            size: 4g
      rescue:
        - name: Use half of what's free
          community.general.lvol:
            vg: store
            lv: scans
            size: 50%FREE
            shrink: false
```

`shrink: false` matters on the second run. By then there's less free, so half of it is smaller than the volume, and without that line the task would stop.

## File systems and mounts

```yaml
    - name: Put a file system on it
      community.general.filesystem:
        fstype: xfs
        dev: /dev/store/reports

    - name: Mount it now and at boot
      ansible.posix.mount:
        path: /reports
        src: /dev/store/reports
        fstype: xfs
        state: mounted
```

`filesystem` leaves a disk alone if it already has that file system, and stops if it has a different one. The states of `mount` are easy to mix up:

| State | Mounted now | In `/etc/fstab` |
| --- | --- | --- |
| `mounted` | Yes | Yes |
| `present` | No change | Yes |
| `ephemeral` | Yes | No change |
| `unmounted` | No | No change |
| `absent` | No | No, and the directory is deleted |

`mounted` makes the directory for you. For NFS it's the same, with `src: serverb:/srv/share` and `fstype: nfs`.

## Swap

There isn't a module that turns swap on, though the `storage` system role can. Without the role, make it and add it to `/etc/fstab` with modules, then use one command:

```yaml
    - name: Make swap
      community.general.filesystem:
        fstype: swap
        dev: /dev/vdb2

    - name: Use it at every boot
      ansible.posix.mount:
        path: none
        src: /dev/vdb2
        fstype: swap
        opts: defaults
        state: present

    - name: See what swap is in use
      ansible.builtin.command: swapon --noheadings --show=NAME
      register: swaps
      changed_when: false

    - name: Use it now
      ansible.builtin.command: swapon /dev/vdb2
      when: "'/dev/vdb2' not in swaps.stdout_lines"
```

The third task is what makes it safe to run twice. `swapon` on its own fails when the swap is already in use.

## SELinux

| By hand | Module |
| --- | --- |
| `setenforce` and `/etc/selinux/config` | `ansible.posix.selinux` |
| `setsebool -P` | `ansible.posix.seboolean`, with `persistent: true` |
| `semanage port` | `community.general.seport` |
| `semanage fcontext` | `community.general.sefcontext` |
| `restorecon` | Not in the version used here, so use `ansible.builtin.command`. Newer versions of the collection, from 13.5.0, have `community.general.serestorecon`. |

```yaml
  tasks:
    - name: Say what type it should have
      community.general.sefcontext:
        target: '/srv/site(/.*)?'
        setype: httpd_sys_content_t
        state: present
      notify: Apply the rule

  handlers:
    - name: Apply the rule
      ansible.builtin.command: restorecon -R /srv/site
```

`sefcontext` only saves the rule. Files that are already there don't change until `restorecon` runs. Making that a handler means it only runs when the rule is new.

These modules need `policycoreutils-python-utils` on the managed node, so install that first.

## Archives

```yaml
    - name: Pack up a directory
      community.general.archive:
        path: /etc/ssh
        dest: /root/ssh.tar.gz
        format: gz
        mode: '0600'

    - name: Unpack one that's on the control node
      ansible.builtin.unarchive:
        src: files/site.tar.gz
        dest: /srv/site

    - name: Unpack one from the web
      ansible.builtin.unarchive:
        src: http://content.lab.example.com/site.tar.gz
        dest: /srv/site
        remote_src: true
```

`dest` has to exist before you unpack into it. `format` can be `gz`, `bz2`, `xz`, `zip` or `tar`.

## Practice lab

{{ <rhel_lab id="rhce-storage" /> }}

## Test yourself

{{ <quiz id="rhce-storage" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [parted](https://docs.ansible.com/projects/ansible/latest/collections/community/general/parted_module.html), [lvg](https://docs.ansible.com/projects/ansible/latest/collections/community/general/lvg_module.html), [lvol](https://docs.ansible.com/projects/ansible/latest/collections/community/general/lvol_module.html), [mount](https://docs.ansible.com/projects/ansible/latest/collections/ansible/posix/mount_module.html), [sefcontext](https://docs.ansible.com/projects/ansible/latest/collections/community/general/sefcontext_module.html) and [unarchive](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/unarchive_module.html)
- Ansible's pages describe the newest version of `community.general`. The labs copy version 8.6.8.
- On the control node: `ansible-doc community.general.lvol`, `ansible-doc ansible.posix.mount`
