+++
title = 'RHCSA 1 - The exam, and how to practice for it'
description = 'What the RHCSA exam (EX200) is like on RHEL 10, how to build a practice system for free, and how to find help offline.'
date = '2026-12-29T04:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Red Hat']

[extra]
search_title = "RHCSA EX200 on RHEL 10: study guide and free labs"
keycap = 'start'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Command line'
+++

The RHCSA exam doesn't ask questions. It gives you Linux servers and a list of jobs, and what counts is how the servers work afterwards. These guides let you practice each job until you don't have to look it up.

**Exam objectives:** Understand and use essential tools: find and read `man`, `info` and `/usr/share/doc`.

## What the exam is like

The exam code is EX200, and it's based on Red Hat Enterprise Linux 10. These are the facts Red Hat publishes:

| Question | Answer |
| --- | --- |
| What do you do? | Real tasks on running systems. There's no multiple choice. |
| How long is it? | Red Hat's exam page doesn't say, so ask Red Hat before you book. |
| Can you use the internet or notes? | No internet, books or notes of any kind. |
| Is there any help? | For most exams, yes: the documentation that ships with the product. |
| What makes a task count? | The server has to end up right, and still be right after a restart. Which commands you used doesn't matter. |
| How long does it last? | Your certification is current for three years. |

Red Hat's exam page doesn't give a pass mark, so aim to finish everything.

## Pick the right RHCE before you go on

Two RHCE certifications start with RHCSA. Red Hat has others, for OpenShift and cloud-native applications, that don't. Check which one your employer means before you book the second exam.

| Certification | Exams | What it's about |
| --- | --- | --- |
| RHCE in Ansible | EX200 and EX294 | Writing playbooks that manage many servers |
| RHCE in Enterprise Linux | EX200 and EX342 | Finding and fixing faults on servers |

The RHCE guides here cover the Ansible one, EX294. Passing it also gives you a certification of its own, with a longer name: Red Hat Certified Advanced System Administrator in Ansible. Together with RHCSA, that makes you an RHCE in Ansible.

## Build a practice system for free

The labs in these guides are simulated in your browser. They only know what the guides cover, so they're for learning the commands. Before the exam, do everything again on a real system. Red Hat's no-cost developer subscription covers up to 16 systems for one person, and CentOS Stream 10 is close enough to practice on without an account.

Make two virtual machines, so you can test from one to the other:

| | servera | serverb |
| --- | --- | --- |
| Memory | 2 GB | 2 GB |
| System disk | 20 GB | 20 GB |
| Extra disks | Two, 5 GB or more | None |
| What it's for | Doing the tasks | Sharing files, and testing access |

Take a snapshot when they're fresh. You can then break one, go back, and start again in seconds.

## Find a command when you've forgotten it

You can't look anything up online in the exam, so get used to the manual now. Use `man -k` when you don't know the command's name. It prints every page with the word in its name or its one-line description. For `passwd`, these are the two that matter:

```bash
man -k passwd
```

```text
passwd (1)           - change user password
passwd (5)           - password file
```

The number is the section of the manual. The same name can be in more than one, so say which you want:

```bash
man 5 passwd
```

| Section | What's in it |
| --- | --- |
| 1 | Commands anyone can run |
| 5 | The format of configuration files |
| 7 | Background, such as how the system starts |
| 8 | Commands for administrators |

If `man -k` finds nothing on a new system, its index hasn't been built yet. Run `mandb` as root, then search again.

## Get to the useful part of a manual page

Most pages are long. Press `/`, type a word and press Enter to search. Press `n` for the next match, `G` for the end of the page and `q` to leave. Many pages have an EXAMPLES section near the end, and `nmcli-examples` is a whole page of them.

When you only need to check an option, this is quicker:

```bash
useradd --help
```

Some packages also bring example files and longer notes. They're in a directory named after the package:

```bash
ls /usr/share/doc
rpm -qd chrony
```

`rpm -qd` lists the documentation that came with a package. `info coreutils` opens a longer manual for the basic commands, which you move around with the arrow keys and leave with `q`.

## Work so the marks count

Practice these three habits:

1. **Read the whole task first.** Names, sizes and paths have to match exactly.
2. **Check the result, not the command.** After `useradd`, run `id`. After a mount, run `findmnt`.
3. **Restart before you finish.** A restart shows up a service you started but didn't enable, or a mistake in `/etc/fstab`. Leave yourself time to fix it.

## The guides

| Guide | Red Hat's objectives |
| --- | --- |
| 1 to 3 | Essential tools |
| 4 and 5 | Users and groups, permissions, privileged access |
| 6 | Simple shell scripts |
| 7 | RPM packages, repositories and Flatpak |
| 8 to 12 | Services, starting up, processes, logs, time and scheduling |
| 13 to 15 | Partitions, file systems, LVM, NFS and autofs |
| 16 to 18 | Networking, SSH and firewalld |
| 19 | SELinux |

When you've done them all, take the [practice exams](@/blog/2026/rhcsa_practice_exam.md). They're hands-on, like the real one: a list of tasks, a clock, and servers that have to still work after a restart.

## Practice lab

{{ <rhel_lab id="rhcsa-start" /> }}

## Test yourself

{{ <quiz id="rhcsa-start" /> }}

## Sources

- Red Hat: [EX200 exam page and objectives](https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam)
- Red Hat: [the certification guide](https://docs.redhat.com/en/documentation/red_hat_learning_subscription/1-latest/html-single/red_hat_certification_program_guide/index), which says how exams are run and marked
- Red Hat: [all certifications, and the exams each one needs](https://www.redhat.com/en/services/certifications)
- Red Hat: [training and certification questions](https://www.redhat.com/en/services/training-and-certification/faq)
- Red Hat: [RHCE in Ansible](https://www.redhat.com/en/services/certification/red-hat-certified-engineer-in-ansible) and [RHCE in Enterprise Linux](https://www.redhat.com/en/services/certification/red-hat-certified-engineer-in-enterprise-linux)
- Red Hat: [the no-cost developer subscription](https://developers.redhat.com/articles/faqs-no-cost-red-hat-enterprise-linux)
