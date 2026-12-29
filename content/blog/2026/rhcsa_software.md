+++
title = 'RHCSA 7 - Software: dnf, repositories and Flatpak'
description = 'Point a server at a package repository, install, update and remove software with dnf and rpm, and add desktop apps with Flatpak.'
date = '2026-12-29T03:30:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Red Hat']

[extra]
search_title = "dnf repositories and Flatpak for RHCSA (RHEL 10)"
keycap = 'dnf'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Running systems'
+++

Nothing installs from a repository until its file is right. So set that up before anything that needs a package.

**Exam objectives:** Manage software: configure RPM and Flatpak repositories, and install, update and remove packages from the network or a local file.

## Find and install a package

```bash
dnf search web server
dnf info httpd
dnf install httpd
```

| Command | What it does |
| --- | --- |
| `dnf list --installed` | Lists what's installed |
| `dnf provides '*/semanage'` | Finds the package a file or command comes from |
| `dnf install -y httpd` | Installs it, and what it needs, without asking |
| `dnf install ./tools.rpm` | Installs a file you already have |
| `dnf update` | Updates everything |
| `dnf update httpd` | Updates one package |
| `dnf remove httpd` | Removes it, anything that needs it, and anything only it needed |
| `dnf history` | Lists past changes |
| `dnf history undo last` | Reverses the last one |

When a command is missing, `dnf provides` tells you which package to install.

After a kernel update, restart to use the new one. The old kernel stays installed, in case you need to go back.

## Look inside a package with rpm

`dnf` works with repositories. `rpm` answers questions about what's already on the server:

| Command | What it tells you |
| --- | --- |
| `rpm -q httpd` | Which version is installed |
| `rpm -ql httpd` | Every file it put on the system |
| `rpm -qc httpd` | Only its configuration files |
| `rpm -qf /etc/crontab` | Which package a file came from |
| `rpm -V httpd` | Which of its files have changed |

Install with `dnf`, even when you have the file. `rpm -i` doesn't fetch the other packages it needs.

## Add a repository

A repository is a web address with packages and an index. On a registered RHEL server, the main ones are BaseOS, with the core system, and AppStream, with most applications. They come from Red Hat's Content Delivery Network once you register:

```bash
subscription-manager register
```

For any other repository, write a file in `/etc/yum.repos.d`. The name has to end in `.repo`:

```ini
[lab]
name=Lab packages
baseurl=http://content.lab.example.com/lab
enabled=1
gpgcheck=1
gpgkey=http://content.lab.example.com/RPM-GPG-KEY-lab
```

| Line | What it means |
| --- | --- |
| `[lab]` | The repository's ID, which has to be unique |
| `name` | What people see |
| `baseurl` | The directory that contains `repodata` |
| `enabled` | `0` turns it off |
| `gpgcheck` | `1` refuses packages from this repository that aren't signed by a key you trust |
| `gpgkey` | Where to get that key |

Then check that it works. A repository can be listed and still be wrong, so make `dnf` read it:

```bash
dnf repolist
dnf repository-packages lab list
```

`dnf` asks before it trusts a new key. To import it yourself, run `rpm --import` with the address of the key. Only turn `gpgcheck` off if a task tells you to.

`dnf config-manager --add-repo` with an address writes the file for you, but it doesn't add a key. You'd still have to edit the file.

## Install applications with Flatpak

Flatpak packages bring an application and everything it needs, kept apart from the rest of the system. RHEL 10 uses it for many desktop applications. Install the tool, add a remote, then install from it:

```bash
dnf install -y flatpak
flatpak remote-add --if-not-exists lab http://content.lab.example.com/lab.flatpakrepo
flatpak remotes
flatpak remote-ls lab --app
flatpak install -y lab org.example.Notes
```

A remote is Flatpak's word for a repository. Applications have long names, such as `org.example.Notes`, so that two makers can't clash.

| Command | What it does |
| --- | --- |
| `flatpak list` | Lists what's installed |
| `flatpak info org.example.Notes` | Shows where it came from |
| `flatpak update` | Updates everything |
| `flatpak uninstall org.example.Notes` | Removes it |
| `flatpak uninstall --unused` | Removes shared parts nothing needs now |
| `flatpak remote-delete lab` | Removes the remote |

There are two lists: one for the whole system, and one for each user. Without an option, `remote-add` and `install` use the system's. Add `--user` to install only for yourself. `list`, `remotes` and `update` look at both, unless you add `--system` or `--user`.

Red Hat's own applications are in a remote called `rhel`. Install the `redhat-flatpak-repo` package, or add the remote yourself. Then a system with a Red Hat subscription can use it without logging in. Without one, you have to log in to Red Hat's registry first.

## Practice lab

{{ <rhel_lab id="rhcsa-software" /> }}

## Test yourself

{{ <quiz id="rhcsa-software" /> }}

## Sources

- Red Hat: [adding and configuring custom software repositories](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-add_and_configure_custom_software_repositories)
- Red Hat: [installing packages](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-installing_packages) and [searching for packages](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-searching_for_software_packages)
- Red Hat: [setting up Flatpak](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-setting_up_flatpak) and [adding Red Hat's Flatpak remote](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-enabling_the_red_hat_flatpak_remote_on_an_unsubscribed_system), [installing Flatpak applications](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-installing_flatpak_applications)
- On the server: `man dnf`, `man dnf.conf`, `man flatpak`
