+++
title = 'RHCE 7 - Protect secrets with Vault'
description = 'Encrypt passwords with ansible-vault, use them in a playbook, set a password on a user, and change the vault password later.'
date = '2026-12-29T01:50:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Security']

[extra]
search_title = "Ansible Vault for RHCE: create, edit, rekey and use"
keycap = 'vault'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Templates and secrets'
+++

Playbooks end up in Git, where everyone on the team can read them. Vault encrypts the few files that have secrets in them, and Ansible decrypts them in memory while it runs.

**Exam objectives:** Use Ansible Vault in playbooks to protect sensitive data.

## Encrypt a file

```bash
ansible-vault create secret.yml
```

It asks for a new vault password twice, then opens your editor. Write ordinary variables:

```yaml
---
user_password: Harbour-22
```

What's saved starts with `$ANSIBLE_VAULT;1.1;AES256`, followed by lines of numbers. These are the other commands:

| Command | What it does |
| --- | --- |
| `ansible-vault view secret.yml` | Shows what's inside |
| `ansible-vault edit secret.yml` | Opens it, and encrypts it again when you save |
| `ansible-vault encrypt vars.yml` | Encrypts a file that already exists |
| `ansible-vault decrypt vars.yml` | Turns it back into ordinary text, for good |
| `ansible-vault rekey secret.yml` | Changes its password |

Use `view` to check a file, not `decrypt`. It's easy to forget to encrypt it again.

## Use it in a playbook

{% raw %}

```yaml
---
- name: Make the accounts
  hosts: all
  vars_files:
    - secret.yml
  tasks:
    - name: Make kim
      ansible.builtin.user:
        name: kim
        password: "{{ user_password | password_hash('sha512') }}"
        update_password: on_create
      no_log: true
```

{% endraw %}

You don't have to say that the file is encrypted. You only have to give the password when you run it:

```bash
ansible-playbook accounts.yml --ask-vault-pass
ansible-playbook accounts.yml --vault-password-file vault.pass
```

Without either, it stops with `Attempting to decrypt but no vault secrets found`.

Vault protects the file, not the output. `no_log: true` stops the task from printing the secret when somebody runs it with `-v`.

## Set a user's password

The `user` module wants a hash, the same as `/etc/shadow` has, not the password itself. `password_hash('sha512')` makes one. If you give it plain text, it saves that as the hash, and then nobody can log in.

The filter makes a different hash each time, so every run would count as a change. There are two ways to stop that:

- `update_password: on_create` only sets it for a new user.
- `password_hash('sha512', 65534 | random(seed=inventory_hostname) | string)` uses the same salt each time, and a different one for each server. That keeps the password right as well.

## Stop typing the vault password

Put it in a file on one line, and make sure that nobody else can read it:

```bash
vim vault.pass
chmod 600 vault.pass
```

Then name the file in `ansible.cfg`:

```ini
[defaults]
vault_password_file = ./vault.pass
```

Never put that file in Git. Add its name to `.gitignore` as soon as you make it. If a task names a password file, use exactly that name, because whoever runs your playbook needs it too.

With `ansible-navigator`, a password file is the easy way. To be asked instead, add `--ep --ask-vault-pass`.

## Encrypt one value

A whole encrypted file hides even the names of its variables. To keep the names readable, encrypt just the value:

```bash
ansible-vault encrypt_string --name db_password 'Quarry-91'
```

It prints something to paste into a normal file of variables:

```yaml
db_password: !vault |
          $ANSIBLE_VAULT;1.1;AES256
          6238…
```

Don't type a real secret on the command line, because your shell remembers it. Put `--stdin-name db_password` in place of `--name` and the value, and it waits for you to type the secret. Don't press Enter after it, or that's encrypted too. Press Ctrl+D twice.

A common pattern does both jobs. Keep a readable file that says {% raw %}`db_password: "{{ vault_db_password }}"`{% endraw %}, and an encrypted one that sets `vault_db_password`.

## Change the password

```bash
ansible-vault rekey secret.yml
ansible-vault rekey --new-vault-password-file new.pass secret.yml
```

The first asks for the old password, then the new one twice. But if `ansible.cfg` names a password file, it takes both from there, so nothing changes. Then you need the second one. Put the new password in the file that `ansible.cfg` names straight afterwards.

## When it doesn't work

| Message | What's wrong |
| --- | --- |
| `Attempting to decrypt but no vault secrets found` | You didn't give a password at all |
| `Decryption failed (no vault secrets were found that could decrypt)` | It's the wrong one |
| `input is not vault encrypted data` | The file isn't encrypted |
| `input is already encrypted` | It is, so use `edit` or `rekey` |

## Practice lab

{{ <rhel_lab id="rhce-vault" /> }}

## Test yourself

{{ <quiz id="rhce-vault" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [Ansible Vault](https://docs.ansible.com/projects/ansible-core/2.16/vault_guide/index.html), [ansible-vault](https://docs.ansible.com/projects/ansible-core/2.16/cli/ansible-vault.html), [password_hash](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_filters.html#hashing-and-encrypting-strings-and-passwords) and [the user module](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/user_module.html)
- Ansible: [encrypting one value](https://docs.ansible.com/projects/ansible-core/2.16/vault_guide/vault_encrypting_content.html), and [keeping the names of secrets readable](https://docs.ansible.com/projects/ansible-core/2.16/tips_tricks/ansible_tips_tricks.html)
- On the control node: `man ansible-vault`, `ansible-doc ansible.builtin.user`
