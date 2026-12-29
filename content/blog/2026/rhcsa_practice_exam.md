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

The RHCSA exam is a list of jobs and some servers to do them on. Nobody tells you which guide a job comes from, and nobody tells you when you've got it right. These two work the same way.

You get two servers, and the tasks can be done in any order. What you type is kept in this browser, so you can reload the page and carry on, but the clock doesn't stop. At the end both servers restart, and then every task is checked. If a change doesn't survive the restart, it scores nothing.

If you haven't done the guides yet, start with [guide 1](@/blog/2026/rhcsa_start.md). Each one ends with a lab that tells you when a task is done.

## Exam 1

{{ <paper id="rhcsa-paper-1" /> }}

## Exam 2

This one starts with a server you can't log in to, so read [guide 9](@/blog/2026/rhcsa_boot.md) first.

{{ <paper id="rhcsa-paper-2" /> }}

## How close is it to the real one?

These are original tasks, written from Red Hat's list of objectives. They aren't from the exam, which is confidential.

| | Real exam | These |
| --- | --- | --- |
| Time | Red Hat's exam page doesn't say, so check your booking | Two hours |
| What you do | Tasks on real servers | Tasks on two simulated servers |
| Help | The documentation that ships with the product, for most exams | Short manual pages, with `man` |
| Marked | On what you set up, which has to still work after a restart | The same, after both restart |
| Result | By email, within three US business days | Straight away, with an answer for every task |

The simulated servers only know what these guides need. If a command that you know is right doesn't work here, try it on a real system before you doubt yourself.

## How to spend the time

1. Read every task before you start. Some depend on others. If you can't log in to a server, fix that first.
2. Do the quick ones early. Leave anything that you're stuck on, and come back.
3. Check each task the way a marker would: log in as the user, open the page from the other server, look at what's mounted.
4. Restart both servers while there's still time to fix what breaks. Do it as soon as you've changed `/etc/fstab`.

## What your score means

Red Hat doesn't publish a pass mark on its exam page, so there isn't one here. Treat the score as a list of what to read again. When you can finish both of these with time to spare, do the same tasks on virtual machines with RHEL or CentOS Stream, because the servers here are only simulated. This score can't tell you whether you'd pass the real exam.

## Sources

- [Red Hat's EX200 page](https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam) has the objectives, the rules about help, and what has to last after a restart.
- [Red Hat's certification FAQ](https://www.redhat.com/en/services/training-and-certification/faq) says when you get your result.
