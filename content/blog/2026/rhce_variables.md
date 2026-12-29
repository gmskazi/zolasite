+++
title = 'RHCE 4 - Variables, facts and results'
description = 'Where to put Ansible variables and which one wins, how to use facts about each server, and how to keep the result of a task.'
date = '2026-12-29T02:05:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Ansible variables, facts and register for RHCE"
keycap = 'vars'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Playbooks'
+++

A playbook that only works on one server isn't much use. Move what's different into variables, and let Ansible find out the rest, and the same few lines can run everywhere.

**Exam objectives:** Variables. Facts. Use variables to retrieve the results of running a command.

## Set a variable and use it

{% raw %}

```yaml
---
- name: Set up the web servers
  hosts: web
  vars:
    site_port: 8080
    site_admin: web@lab.example.com
  tasks:
    - name: Install {{ web_package | default('httpd') }}
      ansible.builtin.dnf:
        name: "{{ web_package | default('httpd') }}"
        state: present
```

{% endraw %}

{% raw %}`{{ }}`{% endraw %} puts a value in. If a value starts with it, quote the whole thing. Names can have letters, numbers and underscores, and can't start with a number. A hyphen isn't allowed.

`default()` gives a value to use when nobody has set one. Without it, an undefined variable stops the task.

## Keep them out of the playbook

Ansible reads these by itself, from beside the inventory or the playbook:

```text
ansible/
├── ansible.cfg
├── inventory
├── group_vars/
│   ├── all.yml
│   └── web.yml
├── host_vars/
│   └── node2.yml
└── site.yml
```

The file has the name of the group or the server. Inside, it's just variables:

```yaml
---
site_port: 8080
site_users:
  - kim
  - lee
```

To load any other file, name it in the play:

```yaml
  vars_files:
    - vars/users.yml
```

## Know which one wins

The same name can be set in several places. From weakest to strongest, the ones you'll meet are:

1. A role's `defaults`
2. `group_vars/all`
3. `group_vars` for a named group
4. `host_vars`
5. Facts
6. `vars` in the play
7. `vars_files`
8. A role's `vars`
9. `vars` on a task
10. `set_fact` and registered results
11. `-e` on the command line

So one server beats its group, the play beats both, and `-e` beats everything:

```bash
ansible-playbook site.yml -e site_port=9090
```

If a value isn't what you expect, ask what the inventory gives that server, and then print it from inside the play:

```bash
ansible-inventory --host node2
```

## Lists and dictionaries

```yaml
site_users:
  - name: kim
    uid: 2001
  - name: lee
    uid: 2002
site_ports:
  http: 80
  https: 443
```

Use a number for a list, counting from 0, and a name for a dictionary: {% raw %}`{{ site_users[0]['name'] }}`{% endraw %} is kim, and {% raw %}`{{ site_ports['https'] }}`{% endraw %} is 443. You can also write `site_ports.https`, but the brackets always work.

## Use facts

Each play starts by asking every server about itself. What it finds goes into `ansible_facts`:

| Fact | Example |
| --- | --- |
| `ansible_facts['hostname']` | `node1` |
| `ansible_facts['fqdn']` | `node1.lab.example.com` |
| `ansible_facts['distribution']` | `RedHat` |
| `ansible_facts['distribution_major_version']` | `10` |
| `ansible_facts['default_ipv4']['address']` | `192.168.50.21` |
| `ansible_facts['memtotal_mb']` | `1750` |
| `ansible_facts['devices']` | Every disk |
| `ansible_facts['lvm']['vgs']` | Every volume group |

Don't try to remember these. Print them and search:

```bash
ansible node1 -m ansible.builtin.setup | less
ansible node1 -m ansible.builtin.setup -a 'filter=ansible_mem*'
```

That output has an older name for each, with `ansible_` in front, so `memtotal_mb` is listed as `ansible_memtotal_mb`. Both names work in a playbook.

`gather_facts: false` in a play skips all this, which is faster when you don't need them.

## Give a server facts of its own

Put an INI file ending in `.fact` in `/etc/ansible/facts.d` on the managed node:

```ini
[site]
role=shop
```

If the file is `local.fact`, the value is {% raw %}`{{ ansible_facts['ansible_local']['local']['site']['role'] }}`{% endraw %}: the file's name, the section, then the key. A play that puts the file there has to run `ansible.builtin.setup` again before it can use it.

## Keep the result of a task

`register` saves whatever a module sends back:

```yaml
    - name: Ask which kernel is running
      ansible.builtin.command: uname -r
      register: kernel
      changed_when: false

    - name: Show it
      ansible.builtin.debug:
        var: kernel.stdout
```

| Part | What it has |
| --- | --- |
| `kernel.stdout` | What it printed |
| `kernel.stdout_lines` | The same, as a list of lines |
| `kernel.rc` | The exit status. 0 is success. |
| `kernel.changed` | Whether it counted as a change |

`command` counts as a change every time it runs. `changed_when: false` says that this one only looks.

To see everything a module sent back, print the whole variable, or run with `-v`. Each module's documentation ends with a list of what it returns.

## Use what you know about other servers

`hostvars` has every server's variables, and `groups` has the members of each group:

{% raw %}

```yaml
    - name: Show the first web server's address
      ansible.builtin.debug:
        msg: "{{ hostvars[groups['web'][0]]['ansible_facts']['default_ipv4']['address'] }}"
```

{% endraw %}

It only knows facts for servers that a play has already visited. `inventory_hostname` is the current server's name in the inventory, and `group_names` is the list of groups it's in.

## Practice lab

{{ <rhel_lab id="rhce-variables" /> }}

## Test yourself

{{ <quiz id="rhce-variables" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [Using variables](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_variables.html), [facts and magic variables](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_vars_facts.html), [special variables](https://docs.ansible.com/projects/ansible-core/2.16/reference_appendices/special_variables.html) and [common return values](https://docs.ansible.com/projects/ansible-core/2.16/reference_appendices/common_return_values.html)
- On the control node: `ansible-doc ansible.builtin.setup`, `ansible-doc -t keyword register`
