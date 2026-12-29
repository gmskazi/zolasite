+++
title = 'RHCE 2 - Playbooks and modules'
description = 'Write a playbook, check it before you run it, read what Ansible prints, and find any module in the documentation without the internet.'
date = '2026-12-29T02:15:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Ansible playbooks and ansible-doc for RHCE (EX294)"
keycap = 'play'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Playbooks'
+++

A playbook says what a server should be like, not how to get it there. Get the shape of the file right and learn to look modules up, and most of the exam is filling in the blanks.

**Exam objectives:** Create plays and playbooks. Work with commonly used modules. Use the documentation to look up modules and commands. Configure systems to a specified state.

## The shape of a playbook

This is a whole playbook, `web.yml`:

```yaml
---
- name: Set up the web servers
  hosts: web
  tasks:
    - name: Install Apache
      ansible.builtin.dnf:
        name: httpd
        state: present

    - name: Start Apache now and at boot
      ansible.builtin.service:
        name: httpd
        state: started
        enabled: true
```

A playbook is a list of **plays**. A play joins some servers to a list of **tasks**. A task calls one module. Each `-` starts a new item in a list, and everything that belongs to it lines up underneath.

`name` is optional, but it's what Ansible prints, so it's how you find the task that failed.

## Get the spaces right

YAML uses spaces to show what belongs to what, and it doesn't allow tabs. Tell `vim` to use two spaces, in `~/.vimrc`:

```vim
autocmd FileType yaml setlocal expandtab shiftwidth=2 tabstop=2 autoindent
```

These catch everyone:

- **A colon and a space inside a value.** `name: Fix: ports` is an error. Put quotes round it.
- **A value that starts with {% raw %}`{{`{% endraw %}.** It needs quotes: {% raw %}`name: "{{ package }}"`{% endraw %}.
- **File modes.** Write `mode: '0644'` in quotes. Without them, YAML reads a number, and leaving off the 0 as well gives you strange permissions.
- **Yes and no.** Use `true` and `false`.

## Check it, then run it

```bash
ansible-playbook --syntax-check web.yml
ansible-playbook --check --diff web.yml
ansible-playbook web.yml
```

`--syntax-check` finds mistakes in the file. `--check` connects to the servers and says what would change, without changing it. `--diff` shows the lines of any file that would. A check can fail where a real run wouldn't, when one task needs something that an earlier one would have installed.

Then read the last line for each server:

```text
node1 : ok=3  changed=2  unreachable=0  failed=0  skipped=0  rescued=0  ignored=0
```

| Word | What it means |
| --- | --- |
| `ok` | It worked. This counts the changed ones too. |
| `changed` | It wasn't right, and now it is |
| `unreachable` | Ansible couldn't log in |
| `failed` | A task went wrong, so the rest were skipped on that server |

Run it a second time. A good playbook says `changed=0`, and that's the quickest test of your work. It means that each task describes a state, and doesn't just do something.

## Choose what to run

```bash
ansible-playbook web.yml --limit node1
ansible-playbook web.yml --list-tasks
ansible-playbook web.yml --start-at-task 'Start Apache now and at boot'
ansible-playbook web.yml --step
ansible-playbook web.yml -v
```

`--step` asks before each task. `-v` shows what each module sent back, and `-vvv` shows much more. Give tasks `tags: config`, and `--tags config` runs only those.

## Look modules up offline

This is the most useful skill for the exam. You don't have to remember any module's options, only how to find them:

```bash
ansible-doc -l
ansible-doc -l | grep -i firewall
ansible-doc ansible.builtin.user
ansible-doc -s ansible.builtin.user
```

Inside a page, type `/EXAMPLES` and press Enter to jump to the examples. Copy one, paste it into your playbook and change it. An `=` in front of an option means that you have to give it. `-s` prints a short version, ready to paste.

Keywords such as `become` and `when` aren't part of any module. They have pages of their own:

```bash
ansible-doc -t keyword -l
ansible-doc -t keyword become
```

## The modules you'll use most

| Job | Module |
| --- | --- |
| Packages | `ansible.builtin.dnf` |
| Repositories | `ansible.builtin.yum_repository`, `ansible.builtin.rpm_key` |
| Services | `ansible.builtin.service`, `ansible.builtin.systemd_service` |
| Users and groups | `ansible.builtin.user`, `ansible.builtin.group` |
| Files | `ansible.builtin.copy`, `ansible.builtin.template`, `ansible.builtin.file`, `ansible.builtin.lineinfile` |
| Downloads | `ansible.builtin.get_url`, `ansible.builtin.unarchive` |
| Tests | `ansible.builtin.uri`, `ansible.builtin.stat`, `ansible.builtin.assert` |
| Anything else | `ansible.builtin.command`, `ansible.builtin.shell` |

Leave the last row until there's nothing better. `command` can't tell whether it needs to run, so it says that something changed every time, unless you give it `creates` or `removes`. It also doesn't understand `|`, `>` or `*`. `shell` does.

The full name is the collection, then the module: `ansible.builtin.dnf`. Plain `dnf` works too, but the full one can't be confused with anything else.

## Put playbooks together

One file can have several plays, each for different servers. You can also keep them apart and make one that runs them all:

```yaml
---
- name: Set up the web servers
  ansible.builtin.import_playbook: web.yml

- name: Set up the database servers
  ansible.builtin.import_playbook: db.yml
```

## Practice lab

{{ <rhel_lab id="rhce-playbooks" /> }}

## Test yourself

{{ <quiz id="rhce-playbooks" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [Ansible playbooks](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_intro.html), [YAML syntax](https://docs.ansible.com/projects/ansible-core/2.16/reference_appendices/YAMLSyntax.html), [check mode and diff mode](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_checkmode.html), [ansible-doc](https://docs.ansible.com/projects/ansible-core/2.16/cli/ansible-doc.html) and [ansible.builtin](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/index.html)
- On the control node: `man ansible-playbook`, `man ansible-doc`
