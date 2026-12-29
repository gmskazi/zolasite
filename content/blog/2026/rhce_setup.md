+++
title = 'RHCE 1 - The exam, and setting up Ansible'
description = 'What the RHCE exam in Ansible (EX294) is like, then ansible.cfg, inventories, SSH keys and sudo on the servers you manage.'
date = '2026-12-29T02:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "RHCE EX294 study guide: set up Ansible for the exam"
keycap = 'setup'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Setup and tools'
+++

The RHCE exam is about looking after many servers from one place. You write playbooks, and the playbooks do the work. Everything depends on the set-up: if Ansible can't log in and use `sudo`, nothing else you write will run.

**Exam objectives:** Create and modify `ansible.cfg`. Create static inventories and groups of hosts. Create and distribute SSH keys. Configure privilege escalation on managed nodes.

## What the exam is like

This is EX294, for the certification called RHCE in Ansible. The other RHCE, in Enterprise Linux, has a different exam, EX342. [The first RHCSA guide](@/blog/2026/rhcsa_start.md) compares the two.

| Question | Answer |
| --- | --- |
| What do I need first? | RHCSA. EX294 alone makes you a Red Hat Certified Advanced System Administrator in Ansible. You're an RHCE once you have both. |
| What do you do? | Set up Ansible, then write playbooks that do ordinary admin jobs. |
| How is it marked? | Your playbooks are run on freshly installed systems, and the results are checked. |
| Can you use the internet or notes? | No. For most exams, the documentation that ships with the product is there. |
| Which version? | The exam page doesn't say. Red Hat's course for it uses RHEL 10 and `ansible-core` 2.16, in line with Ansible Automation Platform 2.6. |

The marking changes how you should work. Fixing a server by hand earns nothing, because the marker's servers have never seen your fix. If it isn't in a playbook, it didn't happen.

You also need everything from RHCSA. A playbook can only do a job that you could do yourself.

## How Ansible works

The **control node** has Ansible on it. The servers it looks after are **managed nodes**. They don't need Ansible: only SSH, Python and a user who can become root.

When you run a playbook, Ansible logs in to each server with SSH, copies a small program there for each task, runs it, and reads what comes back. Each program is a **module**. Most modules check first and only change what's wrong, so a well-written playbook can run twice and change nothing the second time.

On RHEL, install it from the usual repositories:

```bash
sudo dnf install ansible-core
ansible --version
```

`ansible --version` also says which `ansible.cfg` it's using. Look there first when a setting seems to be ignored.

## Let Ansible log in with a key

Do this as the user who will run the playbooks, not as root:

```bash
ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519
ssh-copy-id admin@node1
ssh admin@node1 hostname
```

`ssh-copy-id` asks for the password one last time. After that, the last line should work without asking for anything. The first connection also asks you to accept the server's own key. Do that for every server now, or Ansible will stop and ask in the middle of a run.

## List your servers in an inventory

An inventory is a file of servers, sorted into groups. This is the INI form:

```ini
[web]
node1

[db]
node2
node3

[prod:children]
web
db

[db:vars]
backup_hour=2
```

`[prod:children]` makes a group out of other groups, and `[db:vars]` sets a variable for everyone in one. A server can be in as many groups as you like. For a run of names, write `node[1:4]`.

Two groups always exist: `all`, and `ungrouped` for servers that aren't in another one. Check that Ansible reads the file the way you meant:

```bash
ansible-inventory -i inventory --graph
ansible-inventory -i inventory --host node2
```

## Write ansible.cfg

Keep one directory for each project, with its own `ansible.cfg`:

```ini
[defaults]
inventory = ./inventory
remote_user = admin
roles_path = ./roles:/usr/share/ansible/roles
collections_path = ./collections:/usr/share/ansible/collections

[privilege_escalation]
become = true
become_method = sudo
become_user = root
become_ask_pass = false
```

Paths that start with `./` are relative to the file itself. Ansible uses the first of these that it finds, and ignores the rest:

1. The file named in `$ANSIBLE_CONFIG`
2. `ansible.cfg` in the directory you're in
3. `~/.ansible.cfg`
4. `/etc/ansible/ansible.cfg`

So run your playbooks from the project's directory. If you're somewhere else, your settings won't apply, and all you get is a warning that the hosts list is empty. Ansible also ignores an `ansible.cfg` in a directory that everyone can write to.

```bash
ansible-config dump --only-changed
ansible-config init --disabled -t all > example.cfg
```

The first lists what you've changed. The second writes a file with every setting in it and a comment for each, so you can look up a name without the internet.

## Give it root on the managed nodes

`become` makes Ansible use `sudo` after it logs in, so admin needs a `sudo` rule on each managed node. Red Hat's documentation shows two, and one of them asks for admin's password.

**On real servers, ask for the password unless you have a reason not to.** If you do leave it out, give Ansible an account of its own, and guard its key as you'd guard root's password.

You can't make the rule safer by listing a few commands. Ansible runs its modules from temporary files, and their names change every time.

| | Asks for a password | Doesn't ask |
| --- | --- | --- |
| The rule | `admin ALL=(ALL) ALL` | `admin ALL=(ALL) NOPASSWD: ALL` |
| In `ansible.cfg` | `become_ask_pass = true` | `become_ask_pass = false` |
| If someone gets admin's key | They still need the password to become root | They're root on every server |
| With nobody there to type | Needs the password from a [vault](@/blog/2026/rhce_vault.md) | Works |

These guides don't ask, because the servers are only for practice. The rule goes in a file called `admin.sudo`:

```text
admin ALL=(ALL) NOPASSWD: ALL
```

You don't have to log in to each server to put it there. Use Ansible itself, and let it ask for the `sudo` password this once with `-K`:

```bash
ansible all -b -K -m ansible.builtin.copy -a "src=admin.sudo \
  dest=/etc/sudoers.d/admin mode=0440 \
  validate='/usr/sbin/visudo -cf %s'"
```

`validate` has `visudo` check the file before it's put in place. If there's a mistake in it, the task fails and the server keeps the rules it had.

## Run one module without a playbook

That was an ad hoc command: one module, straight away, on the servers you name.

```bash
ansible all -m ansible.builtin.ping
ansible web -m ansible.builtin.command -a 'uptime'
ansible 'prod:!db' -m ansible.builtin.dnf -a 'name=tree state=present'
```

| Part | What it means |
| --- | --- |
| `all`, `web`, `node1` | Which servers. `web:db` is both groups, `prod:!db` leaves one out, `prod:&web` is only those in both. |
| `-m` | The module |
| `-a` | Its arguments |
| `-b` | Become root |
| `-K` | Ask for the `sudo` password |
| `-u admin` | Log in as someone else |

Ansible's `ping` isn't a network ping. It logs in and checks that Python works, so a `pong` from every server means that you're ready.

## When it can't connect

| Message | What to check |
| --- | --- |
| `UNREACHABLE` … `Permission denied` | The key isn't on that server, or `remote_user` is wrong |
| `UNREACHABLE` … `Could not resolve hostname` | The name in the inventory |
| `Missing sudo password` | `sudo` wants a password there. Use `-K`, or change the rule |
| `provided hosts list is empty` | You aren't in the project's directory, or `inventory` is wrong |

`UNREACHABLE` is about SSH. `FAILED` means that it logged in and then the module had a problem.

## Practice lab

{{ <rhel_lab id="rhce-setup" /> }}

## Test yourself

{{ <quiz id="rhce-setup" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux), [the course that goes with it](https://www.redhat.com/en/services/training/au294-red-hat-linux-automation-with-ansible), [RHCE in Ansible](https://www.redhat.com/en/services/certification/red-hat-certified-engineer-in-ansible), [the exams each certification needs](https://www.redhat.com/en/services/certifications), [preparing a managed node](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-preparing_a_managed_node) and [exam objectives by version](https://training-lms.redhat.com/public_content/redhat/training/Red%20Hat%20Certification%20Exam%20Objectives%20by%20Version.pdf)
- Ansible: [Configuration settings](https://docs.ansible.com/projects/ansible-core/2.16/reference_appendices/config.html), [building an inventory](https://docs.ansible.com/projects/ansible-core/2.16/inventory_guide/intro_inventory.html), [patterns](https://docs.ansible.com/projects/ansible-core/2.16/inventory_guide/intro_patterns.html), [ad hoc commands](https://docs.ansible.com/projects/ansible-core/2.16/command_guide/intro_adhoc.html) and [privilege escalation](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_privilege_escalation.html)
- On the control node: `man ansible`, `man ansible-config`, `man ansible-inventory`
