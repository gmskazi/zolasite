+++
title = 'RHCE 9 - Collections and RHEL system roles'
description = 'Install Ansible collections from a file or a web address, find what is in them, and use RHEL system roles for time, SELinux and storage.'
date = '2026-12-29T01:40:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Ansible collections and RHEL system roles for RHCE"
keycap = 'col'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Roles and collections'
+++

`ansible-core` comes with about 70 modules, and there's nothing for firewalld, LVM or SELinux Booleans among them. Those are in collections, and installing one is an exam objective.

**Exam objectives:** Install Ansible content collections and use them in playbooks. Obtain a set of related roles, supplementary modules and other content from content collections, and use them.

## What a collection is

A collection is a package of modules, roles and plugins. Its name has two parts, the author and the collection: `ansible.posix`. A module inside adds a third: `ansible.posix.firewalld`.

| Collection | What you'd want it for |
| --- | --- |
| `ansible.builtin` | Everything in `ansible-core`. It's always there. |
| `ansible.posix` | `firewalld`, `selinux`, `seboolean`, `mount`, `authorized_key`, `at` |
| `community.general` | `lvg`, `lvol`, `parted`, `filesystem`, `sefcontext`, `seport`, `archive`, `flatpak` |
| `redhat.rhel_system_roles` | Roles for SELinux, time, storage, the firewall and more |

The first question about any module is where it lives. If the name you write isn't found, Ansible says `couldn't resolve module/action`. Check the spelling first. If that's right, the collection isn't installed where Ansible is looking.

## Install one

```bash
ansible-galaxy collection install ansible.posix -p collections
ansible-galaxy collection install ansible-posix-1.6.2.tar.gz -p collections
ansible-galaxy collection install http://content.lab.example.com/collections/ansible-posix-1.6.2.tar.gz -p collections
```

The first gets it from a Galaxy server. The other two install a file, from this machine or a web server, so they work without the internet. There's no internet in the exam, so you'd need a file or an address there.

`-p collections` puts it in your project. For Ansible to look there, `ansible.cfg` needs this:

```ini
[defaults]
collections_path = ./collections:/usr/share/ansible/collections
```

To install several at once, list them in `collections/requirements.yml`:

```yaml
---
collections:
  - name: ansible.posix
    version: 1.6.2
  - name: http://content.lab.example.com/collections/community-general-8.6.8.tar.gz
    type: url
```

```bash
ansible-galaxy collection install -r collections/requirements.yml -p collections
```

This file has the word `collections:` at the top. A file for roles is only a list. You can also have one file with both, under `roles:` and `collections:`.

## See what's in it

```bash
ansible-galaxy collection list
ansible-doc -l ansible.posix
ansible-doc ansible.posix.firewalld
```

If `ansible-doc` can show you the page, a playbook in the same directory can use the module.

If you use `ansible-navigator` with an execution environment, the image has collections of its own, and `ansible-navigator collections` lists what it can see.

## Use it in a playbook

Write the module's full name:

```yaml
---
- name: Let people reach the web servers
  hosts: web
  tasks:
    - name: Allow HTTP
      ansible.posix.firewalld:
        service: http
        permanent: true
        immediate: true
        state: enabled
```

You may see `collections: [ansible.posix]` in a play, so that the tasks can use short names. The full name is safer, and it's what the documentation uses.

## RHEL system roles

These are Red Hat's own roles for settings that differ between RHEL versions. You set a few variables, and the role works out the rest. Install them on the control node:

```bash
sudo dnf install rhel-system-roles
```

You get the same roles in two forms. Use either:

| How it's packaged | Name in a playbook |
| --- | --- |
| As roles, in `/usr/share/ansible/roles` | `rhel-system-roles.timesync` |
| As a collection | `redhat.rhel_system_roles.timesync` |

If you changed `roles_path`, keep `/usr/share/ansible/roles` in it, or the first name isn't found.

Each role has a `README.md` with its variables, and examples you can copy:

```bash
less /usr/share/ansible/roles/rhel-system-roles.timesync/README.md
ls /usr/share/doc/rhel-system-roles
```

## Set the time

```yaml
---
- name: Set the time
  hosts: all
  vars:
    timesync_ntp_servers:
      - hostname: time.lab.example.com
        iburst: true
  roles:
    - rhel-system-roles.timesync
```

## Set up SELinux

```yaml
---
- name: Set up SELinux
  hosts: web
  vars:
    selinux_policy: targeted
    selinux_state: enforcing
    selinux_booleans:
      - name: httpd_can_network_connect
        state: true
        persistent: true
    selinux_ports:
      - ports: 82
        proto: tcp
        setype: http_port_t
        state: present
    selinux_fcontexts:
      - target: '/srv/site(/.*)?'
        setype: httpd_sys_content_t
        state: present
    selinux_restore_dirs:
      - /srv/site
  roles:
    - rhel-system-roles.selinux
```

`selinux_restore_dirs` runs `restorecon` for you. Going from disabled to enabled needs a restart. The role then stops with `selinux_reboot_required` set, for your playbook to deal with.

## Set up storage

```yaml
---
- name: Make room for the reports
  hosts: db
  vars:
    storage_pools:
      - name: store
        disks:
          - vdb
        volumes:
          - name: reports
            size: 600 MiB
            fs_type: xfs
            mount_point: /reports
  roles:
    - rhel-system-roles.storage
```

A pool is a volume group. This one variable does the work of four modules: the volume group, the volume, the file system and the mount.

The role won't erase a disk that already has something on it, unless you set `storage_safe_mode: false`. Be sure which disk you've named before you do.

## Practice lab

{{ <rhel_lab id="rhce-collections" /> }}

## Test yourself

{{ <quiz id="rhce-collections" /> }}

## Sources

- Red Hat: [Introduction to RHEL system roles](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-introduction_to_rhel_system_roles), [preparing a control node](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-preparing_a_control_node_and_managed_nodes_to_use_rhel_system_roles) and [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [Installing collections](https://docs.ansible.com/projects/ansible-core/2.16/collections_guide/collections_installing.html) and [using collections in a playbook](https://docs.ansible.com/projects/ansible-core/2.16/collections_guide/collections_using_playbooks.html)
- Linux system roles, where the RHEL ones come from: [timesync](https://github.com/linux-system-roles/timesync), [selinux](https://github.com/linux-system-roles/selinux) and [storage](https://github.com/linux-system-roles/storage)
