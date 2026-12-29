+++
title = 'RHCE 3 - ansible-navigator'
description = 'Run playbooks, read module documentation and check inventories with ansible-navigator, and set it up with ansible-navigator.yml.'
date = '2026-12-29T02:10:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "ansible-navigator for RHCE: settings, run and doc"
keycap = 'nav'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Setup and tools'
+++

`ansible-navigator` is Red Hat's newer way to run Ansible. It does the same jobs as `ansible-playbook`, `ansible-doc` and `ansible-inventory`, and it can do them inside a container. Red Hat lists both ways in the objectives, so you need to be able to use either.

**Exam objectives:** Run playbooks with `ansible-navigator` and `ansible-playbook`. Use `ansible-navigator` to find new modules, create inventories and configure the Ansible environment. Modify `ansible-navigator.yml`.

## What's different about it

An **execution environment** is a container image with Ansible, Python and a set of collections inside. When you use one, your playbook runs in the container, not with what's installed on the control node. So it behaves the same on every machine that has the image.

That explains two surprises:

- A collection can be there with `ansible-navigator` and missing with `ansible-playbook`, or the other way round.
- Your project's directory and your SSH keys are shared with the container. Most other files on the control node aren't.

It needs `podman` or `docker`. Without either, turn the execution environment off, and it uses the Ansible that's installed.

## Two modes

On its own it fills the screen, and you move around with the keyboard:

```bash
ansible-navigator
ansible-navigator run site.yml
```

Type the number of a play or a task to open it, and press `Esc` to go back. `:help` lists the keys, and `:q` leaves.

With `-m stdout` it prints ordinary text, exactly like the older commands:

```bash
ansible-navigator run site.yml -m stdout
```

## The same jobs, both ways

| Job | Older command | ansible-navigator |
| --- | --- | --- |
| Run a playbook | `ansible-playbook site.yml` | `ansible-navigator run site.yml` |
| Check its syntax | `ansible-playbook --syntax-check site.yml` | `ansible-navigator run site.yml --syntax-check` |
| Read about a module | `ansible-doc ansible.builtin.user` | `ansible-navigator doc ansible.builtin.user` |
| List modules | `ansible-doc -l` | `ansible-navigator doc -l` |
| Show the inventory | `ansible-inventory --graph` | `ansible-navigator inventory --graph` |
| Show the settings | `ansible-config dump` | `ansible-navigator config dump` |
| See which collections there are | `ansible-galaxy collection list` | `ansible-navigator collections` |

Add `-m stdout` to the right-hand column, unless it's in your settings. Options such as `--limit`, `-e` and `--check` pass straight through.

## Save your settings

Put them in `ansible-navigator.yml`, in the project's directory:

```yaml
---
ansible-navigator:
  ansible:
    inventory:
      entries:
        - ./inventory
  execution-environment:
    enabled: true
    image: registry.lab.example.com/ee-supported:latest
    pull:
      policy: missing
  mode: stdout
  playbook-artifact:
    enable: false
```

| Setting | What it does |
| --- | --- |
| `execution-environment: enabled` | Whether to use a container |
| `image` | Which image to use |
| `pull: policy` | `missing` only downloads an image that isn't here. `always`, `never` and `tag` are the others. |
| `mode` | `interactive` or `stdout` |
| `playbook-artifact: enable` | Whether to save a record of each run, as `site-artifact-….json` |

One of these says `enabled` and the other says `enable`. It isn't consistent, so check rather than guess:

```bash
ansible-navigator settings --sample -m stdout
```

It looks for the file in this order, and uses only the first:

1. The file named in `$ANSIBLE_NAVIGATOR_CONFIG`
2. `ansible-navigator.yml` in the directory you're in
3. `~/.ansible-navigator.yml`, with a dot in front

`ansible.cfg` still matters. `ansible-navigator` reads that as well, for everything to do with Ansible itself.

## Find a module you've never used

The objectives ask for this one by name. Start with a list, then read the page:

```bash
ansible-navigator collections
ansible-navigator doc -l ansible.posix -m stdout
ansible-navigator doc ansible.posix.mount -m stdout
```

On the full screen, `:collections` lets you open a collection, then a module, then its examples.

## Inventories in YAML

An inventory can be YAML instead of INI. This one has the same shape as in [guide 1](@/blog/2026/rhce_setup.md):

```yaml
---
web:
  hosts:
    node1:
db:
  hosts:
    node2:
    node3:
  vars:
    backup_hour: 2
prod:
  children:
    web:
    db:
```

Every name ends in a colon, even when there's nothing after it. Check it the same way as any other, with `-i`:

```bash
ansible-navigator inventory -i test.yml --graph -m stdout
```

## When it doesn't work

| What you see | What to do |
| --- | --- |
| `No container engine could be found` | Install `podman`, or set `enabled: false` |
| It tries to download an image and can't | Set `pull: policy: missing`, and check the image's name with `podman images` |
| `couldn't resolve module/action` | Check the module's name. If it's right, the collection isn't in the image or the project. [Guide 9](@/blog/2026/rhce_collections.md) installs them. |
| It never asks for a password that it needs | Add `--ep --ask-vault-pass`, or `--ep -K` for the `sudo` password. `--ep` allows prompts, by printing plain text and not saving an artifact. |

## Practice lab

{{ <rhel_lab id="rhce-navigator" /> }}

## Test yourself

{{ <quiz id="rhce-navigator" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [ansible-navigator settings](https://docs.ansible.com/projects/navigator/settings/), [subcommands](https://docs.ansible.com/projects/navigator/subcommands/) and [FAQ](https://docs.ansible.com/projects/navigator/faq/)
- On the control node: `ansible-navigator --help`, `ansible-navigator run --help`
