+++
title = 'RHCE 12 - Git and VS Code'
description = 'Clone a repository, commit and push your playbooks, keep secrets out of Git, and use the Ansible extension for VS Code with a dev container.'
date = '2026-12-29T01:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Git']

[extra]
search_title = "Git and VS Code for the RHCE Ansible exam (EX294)"
keycap = 'git'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Setup and tools'
+++

Playbooks are code, so keep them in Git: get them, change them, and push them back. The objectives only ask for basic operations.

**Exam objectives:** Clone a Git repository, and add files to it. In Visual Studio Code: create playbooks and push them to Git, configure `ansible-navigator`, and run playbooks in an Ansible development container.

## Tell Git who you are

Git puts your name and address on every commit. If you don't set them, it guesses from your user name and the server's name, or refuses to commit. Do this once:

```bash
git config --global user.name 'Lab Admin'
git config --global user.email admin@lab.example.com
```

## Get a repository

```bash
git clone admin@node1:/srv/git/site.git
git clone https://git.example.com/ops/site.git playbooks
cd site
```

The first uses SSH, and your key. The second uses the web, and puts it in a directory called `playbooks`. `git clone` gets every version, and remembers where it came from as `origin`.

If SSH says `Permission denied (publickey)`, the server doesn't have your key. On a server of your own, such as node1, it goes in that user's `~/.ssh/authorized_keys`. On a Git service, it goes in the settings of your account.

## Change, commit, push

```bash
git status
git diff
git add tools.yml
git commit -m 'Install tree everywhere'
git push
```

| Step | What it does |
| --- | --- |
| `git add` | Chooses what goes in the next commit |
| `git commit` | Saves that as a version, on this machine only |
| `git push` | Sends your commits to the server |

If you miss the last one, nobody else has your work. Run `git status` when you think you've finished. It should say `Your branch is up to date with 'origin/main'` and `nothing to commit, working tree clean`.

`git add .` takes everything in the directory. Look at `git status` first, so you don't add something by accident.

## When the push is refused

`rejected … (fetch first)` means that somebody else pushed before you. Get their work, then try again:

```bash
git pull --rebase
git push
```

`--rebase` puts your commits after theirs.

## Undo

| To do this | Use |
| --- | --- |
| Throw away changes to a file | `git restore web.yml` |
| Take a file out of the next commit, and keep the changes | `git restore --staged web.yml` |
| Fix the last commit's message, before you push | `git commit --amend -m 'Better message'` |
| See what's been done | `git log --oneline` |

The first can't be undone. Git has never seen those changes, so it can't give them back.

## Keep secrets out

List files that Git should never add in `.gitignore`:

```text
vault.pass
ansible-navigator.log
*-artifact-*.json
```

An encrypted Vault file can go in. The file with the vault's password can't. Ignoring a file has no effect once it's been committed. If a password has been pushed, change the password, because deleting the file leaves it in the history.

## Set up VS Code

The objectives name Visual Studio Code, so get used to it before the exam. Install the **Ansible** extension, published by Red Hat. It needs `ansible-core` and `ansible-dev-tools`, or a development container. It checks playbooks as you type, completes module names, and shows a module's documentation when you point at it.

It has settings of its own. These two make it use an execution environment, in `.vscode/settings.json`:

```json
{
  "ansible.executionEnvironment.enabled": true,
  "ansible.executionEnvironment.image": "registry.lab.example.com/ee-supported:latest"
}
```

To run a playbook, right-click it in the list of files and choose **Run Ansible Playbook via**, then `ansible-navigator` or `ansible-playbook`. It opens in VS Code's own terminal.

`ansible-navigator.yml` works as it does in [guide 3](@/blog/2026/rhce_navigator.md). Keep it in the directory that VS Code has open.

## Use a development container

A development container is an image with the Ansible tools already in it: `ansible-core`, `ansible-navigator`, `ansible-lint` and more. VS Code opens your project inside it, so all you install on your own machine is VS Code, its **Ansible** and **Dev Containers** extensions, and `podman`.

1. Open your project in VS Code. If you use `podman` and not Docker, change the setting `dev.containers.dockerPath` to `podman`.
2. Make sure that it has a `.devcontainer/devcontainer.json`. If it doesn't, open the Command Palette with `Ctrl+Shift+P` and choose **Ansible: Create a Devcontainer**.
3. In the Command Palette, choose **Dev Containers: Reopen in Container**.
4. Open a terminal. Now it's inside the container, and `ansible-navigator run site.yml` works there.

Your project's files are shared with the container, so changes are saved on your own machine. Anything you install in the container is gone when it's rebuilt.

VS Code can't run on this page, so practice this part on a computer of your own. For Git in VS Code, the **Source Control** panel has a `+` for `git add`, a box for the message, and **Sync Changes** for push and pull. It uses the same repository, so you can mix it with the commands above.

## Practice lab

{{ <rhel_lab id="rhce-git" /> }}

## Test yourself

{{ <quiz id="rhce-git" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Git: [Git reference](https://git-scm.com/docs), [gitignore](https://git-scm.com/docs/gitignore) and [undoing things](https://git-scm.com/book/en/v2/Git-Basics-Undoing-Things)
- Ansible: [Ansible extension for VS Code](https://docs.ansible.com/projects/vscode-ansible/) and [Ansible development containers](https://docs.ansible.com/projects/dev-tools/container/)
- Visual Studio Code: [Developing inside a container](https://code.visualstudio.com/docs/devcontainers/containers), [making a dev container](https://code.visualstudio.com/docs/devcontainers/create-dev-container) and [using podman](https://code.visualstudio.com/remote/advancedcontainers/docker-options)
