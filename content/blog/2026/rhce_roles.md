+++
title = 'RHCE 8 - Roles'
description = 'Make a role with ansible-galaxy, know what goes in each of its directories, use it in a play, and install one from a requirements file.'
date = '2026-12-29T01:45:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Ansible roles for RHCE: create, use and install them"
keycap = 'role'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Roles and collections'
+++

A role is a playbook taken apart and put in labelled boxes. Everything for one job, such as a web server, is in one directory, so any play can use it with a single line.

**Exam objectives:** Create and work with roles. Install roles and use them in playbooks.

## Start one

```bash
ansible-galaxy role init --init-path roles apache
```

That makes every directory you're likely to need. You don't need them all, and you can delete the ones you don't use.

| Path in the role | What goes in it |
| --- | --- |
| `tasks/main.yml` | The tasks. This is where it starts. |
| `handlers/main.yml` | Handlers |
| `templates/` | Templates. `src: index.html.j2` finds them here. |
| `files/` | Files for `copy` |
| `defaults/main.yml` | Variables that are easy to override |
| `vars/main.yml` | Variables that aren't |
| `meta/main.yml` | Who wrote it, and which other roles it needs |

The files in `tasks` and `handlers` are only a list of tasks. There's no `hosts:` and no `tasks:` line, because the play that uses the role has those:

```yaml
---
- name: Install Apache
  ansible.builtin.dnf:
    name: httpd
    state: present

- name: Write the home page
  ansible.builtin.template:
    src: index.html.j2
    dest: /var/www/html/index.html
    mode: '0644'

- name: Start Apache now and at boot
  ansible.builtin.service:
    name: httpd
    state: started
    enabled: true
```

## Choose between defaults and vars

Put anything that a user of your role might change in `defaults`. It's the weakest place for a variable, so an inventory or a play can override it. `vars` beats both of those, so it's only for values that shouldn't change.

Start each name with the role's name, such as `apache_port`. Two roles that both use `port` would get in each other's way.

## Use it in a play

```yaml
---
- name: Set up the web servers
  hosts: web
  pre_tasks:
    - name: Make the group
      ansible.builtin.group:
        name: ops
  roles:
    - role: apache
      vars:
        apache_port: 8080
  tasks:
    - name: Check that the site answers
      ansible.builtin.uri:
        url: http://localhost:8080/
```

The order isn't the order in the file. A play always runs in this one:

1. `pre_tasks`, and any handlers they notified
2. `roles`
3. `tasks`, and any handlers that the roles or tasks notified
4. `post_tasks`, and any handlers they notified

So a task that has to run before a role goes in `pre_tasks`. Writing it in `tasks` above `roles` makes no difference.

You can also call a role from the middle of your tasks:

```yaml
    - name: Set up Apache on the big servers
      ansible.builtin.include_role:
        name: apache
      when: ansible_facts['memtotal_mb'] > 1024
```

`include_role` is read when the play gets to it. `import_role` is read at the start, before anything runs.

## Tell Ansible where they are

Ansible looks in a `roles` directory beside the playbook, then in each place in `roles_path` from `ansible.cfg`:

```ini
[defaults]
roles_path = ./roles:/usr/share/ansible/roles:/etc/ansible/roles
```

If a role isn't found, the error lists everywhere it looked. `ansible-galaxy role list` shows what it can find.

## Install somebody else's

List what you need in `roles/requirements.yml`:

```yaml
---
- src: http://content.lab.example.com/roles/motd.tar.gz
  name: motd

- src: https://github.com/example/ansible-role-chrony.git
  scm: git
  version: 1.2.0
  name: chrony
```

```bash
ansible-galaxy role install -r roles/requirements.yml -p roles
```

`src` can be a name on Ansible Galaxy, a web address of an archive, or a Git repository. Always give a `name` with a web address, or the role is called after the file. `-p` says where to put it. Without that, it goes in the first directory in `roles_path` that you can write to.

Add `--force` to install it again over the top.

Read a role before you run it as root on your servers. `defaults/main.yml` tells you what you can set, and `tasks/main.yml` is what it will do.

## Practice lab

{{ <rhel_lab id="rhce-roles" /> }}

## Test yourself

{{ <quiz id="rhce-roles" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [Roles](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_reuse_roles.html), [Galaxy user guide](https://docs.ansible.com/projects/ansible-core/2.16/galaxy/user_guide.html) and [ansible-galaxy](https://docs.ansible.com/projects/ansible-core/2.16/cli/ansible-galaxy.html)
- On the control node: `man ansible-galaxy`, `ansible-doc ansible.builtin.include_role`
