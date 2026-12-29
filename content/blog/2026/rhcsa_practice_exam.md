+++
title = 'RHCSA practice exam'
description = 'Two practice exams for the RHCSA (EX200) on RHEL 10. Hands-on tasks on two simulated servers, marked after they restart.'
date = '2026-12-29T02:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Red Hat']

[extra]
search_title = "Free RHCSA practice exam for RHEL 10 (EX200)"
keycap = 'exam'
author = 'Aito Nakajima'
series = 'RHCSA'
+++

The RHCSA exam gives you a live system and a series of real tasks. It's marked on how the system ends up, not on the commands you used. These two are marked the same way. They don't say which guide a task comes from, and you find out what you got right at the end.

You get two servers, and the tasks can be done in any order. What you type is kept in this browser, so you can reload the page and carry on, but the clock doesn't stop. At the end both servers restart, and then every task is checked. If a change doesn't survive the restart, it scores nothing.

If you haven't done the guides yet, start with [guide 1](@/blog/2026/rhcsa_start.md). Each one ends with a lab that tells you when a task is done.

For something shorter, fix a [fault ticket](@/labs/rhcsa-fault-tickets/_index.md). Each one gives you two servers with one thing broken, and doesn't say what.

## Exam 1

{{ <paper id="rhcsa-paper-1" /> }}

## Exam 2

This one starts with a server you can't log in to, so read [guide 9](@/blog/2026/rhcsa_boot.md) first.

{{ <paper id="rhcsa-paper-2" /> }}

## How close is it to the real one?

These are original tasks, written from Red Hat's list of objectives. They aren't from the exam, which is confidential.

| | Real exam | These |
| --- | --- | --- |
| Time | Red Hat's exam page doesn't say, so ask before you book | Two hours |
| What you do | Real tasks on a live system | Tasks on two simulated servers |
| Help | The documentation that ships with the product, for most exams | Short manual pages, with `man` |
| Marked | On what you set up, which has to still work after a restart | The same, after both restart |
| Result | By email. Red Hat's FAQ says within three US business days, and its certification guide says five. | Straight away, with an answer for every task |

The simulated servers only know what these guides need. If a command that you know is right doesn't work here, try it on a real system before you doubt yourself.

## How to spend the time

1. Read every task before you start. Some depend on others. If you can't log in to a server, fix that first.
2. Do the quick ones early. Leave anything that you're stuck on, and come back.
3. Check each task from the outside: log in as the user, open the page from the other server, look at what's mounted.
4. Restart both servers while there's still time to fix what breaks. Do it as soon as you've changed `/etc/fstab`.

## What your score means

Red Hat doesn't publish a pass mark on its exam page, so there isn't one here. Treat the score as a list of what to read again. When you can finish both of these with time to spare, do the same tasks on virtual machines with RHEL or CentOS Stream, because the servers here are only simulated. This score can't tell you whether you'd pass the real exam.

## Sources

- [Red Hat's EX200 page](https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam) has the objectives, the rules about help, and what has to last after a restart.
- [Red Hat's training policies](https://www.redhat.com/en/about/red-hat-training-policies) say that exams are confidential.
- [Red Hat's certification guide](https://docs.redhat.com/en/documentation/red_hat_learning_subscription/1-latest/html-single/red_hat_certification_program_guide/index) says how exams are run and marked.
- [Red Hat's certification FAQ](https://www.redhat.com/en/services/training-and-certification/faq) says when you get your result.
