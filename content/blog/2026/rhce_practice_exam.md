+++
title = 'RHCE practice exam'
description = 'Two practice exams for the RHCE in Ansible (EX294). Write playbooks on a simulated control node, then see them marked on fresh servers.'
date = '2026-12-29T01:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Free RHCE practice exam: Ansible tasks (EX294)"
keycap = 'exam'
author = 'Aito Nakajima'
series = 'RHCE'
+++

In the RHCE exam your work isn't the servers. It's the playbooks. So these two throw the servers away at the end, build new ones, and run what you wrote.

You get a control node and two servers to manage, and the tasks can be done in nearly any order. What you type is kept in this browser, so you can reload the page and carry on, but the clock doesn't stop. If a playbook only works because of something you did by hand, this is where you find out.

If you haven't done the guides yet, start with [guide 1](@/blog/2026/rhce_setup.md). Each one ends with a lab that tells you when a task is done.

For something shorter, fix a [fault ticket](@/labs/rhce-fault-tickets/_index.md). Each one gives you an Ansible project with one thing broken, and doesn't say what.

## Exam 1

{{ <paper id="rhce-paper-1" /> }}

## Exam 2

This one starts with somebody else's project in Git, and a playbook that doesn't work.

{{ <paper id="rhce-paper-2" /> }}

## How close is it to the real one?

These are original tasks, written from Red Hat's list of objectives. They aren't from the exam, which is confidential.

| | Real exam | These |
| --- | --- | --- |
| Time | Red Hat's exam page doesn't say | Two and a half hours |
| What you do | Set up Ansible and write playbooks | The same, for two simulated servers |
| Help | The documentation that ships with the product, for most exams | `ansible-doc` for every module the simulator has, in my own words |
| Marked | Your playbooks are run on freshly installed systems | The same |
| Editor | Visual Studio Code is in the objectives | A simple editor, in the page |
| Result | By email. Red Hat's FAQ says within three US business days, and its certification guide says five. | Straight away, with an answer for every task |

The simulated servers only know what these guides need. If a module or an option that you know is right doesn't work here, try it on a real system before you doubt yourself.

## How to spend the time

1. Do the set-up first, and test it with `ansible all -m ansible.builtin.ping`. Every other task needs it.
2. Install the collections next. Then `ansible-doc` can show you their modules.
3. Write one task at a time, and run the playbook after each. A mistake is easier to find in three new lines than in thirty.
4. Run each finished playbook a second time. It should say `changed=0`.
5. Use the file names from the tasks, exactly. Here, only those are run.

## What your score means

Red Hat doesn't publish a pass mark on its exam page, so there isn't one here. This score can't tell you whether you'd pass the real exam. Treat the score as a list of what to read again. When you can finish both of these with time to spare, do them again on virtual machines, because the servers and the Ansible here are only simulated. You can use the free [no-cost RHEL subscription](https://developers.redhat.com/articles/faqs-no-cost-red-hat-enterprise-linux).

## Sources

- [Red Hat's EX294 page](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux) has the objectives, and says how playbooks are marked.
- [Red Hat's training policies](https://www.redhat.com/en/about/red-hat-training-policies) say that exams are confidential.
- [Red Hat's certification guide](https://docs.redhat.com/en/documentation/red_hat_learning_subscription/1-latest/html-single/red_hat_certification_program_guide/index) says how exams are run and marked.
- [Red Hat's certification FAQ](https://www.redhat.com/en/services/training-and-certification/faq) says when you get your result.
