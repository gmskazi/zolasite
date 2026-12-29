+++
title = "CCNA Automation 4 - Git, diffs and code review"
description = "Use Git from clone to push, settle a merge conflict, read a unified diff, and know what makes a code review worth doing."
date = '2026-12-29T04:55:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Git"]

[extra]
search_title = "Git, unified diffs and code review: CCNA Automation"
keycap = "git"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Code and Git"
+++

Git remembers every version of your files, who changed them and why. For automation it does more than that: it's where a change to the network gets checked before anything happens to a real device.

**Exam topics:** 1.7 the advantages of version control, 1.8 Git commands, 5.12 reading a unified diff, and 5.13 code review.

## Why use version control

- **You can go back.** Any earlier version is one command away.
- **You can see who changed what, when and why.**
- **People can work at the same time**, each on their own branch, and join the work up later.
- **You can try things safely**, because the working version is untouched on `main`.
- **Every copy is complete.** Git is distributed, so each clone holds the whole history and works without a network.

## The three places

A change moves through three places before it's shared:

| Place | What's there | How it gets there |
| --- | --- | --- |
| Working directory | The files you edit | You save them |
| Staging area, or index | What will go in the next commit | `git add` |
| Repository | Commits, which are permanent snapshots | `git commit` |

`git push` then sends your commits to a **remote**, such as GitHub. The one you cloned from is called `origin`.

## The commands on the exam

| Command | What it does |
| --- | --- |
| `git clone URL` | Copies a repository, with its history |
| `git status` | Shows what's changed, and what's staged |
| `git add FILE` | Stages a new or changed file |
| `git rm FILE` | Deletes a file, and stages that |
| `git rm --cached FILE` | Stops tracking a file, but leaves it on your disk |
| `git commit -m "Why"` | Saves what's staged |
| `git push` | Sends your commits to the remote |
| `git fetch` | Gets new commits, without changing your files |
| `git pull` | Fetches, then brings the new commits into your branch |
| `git branch NAME` | Makes a branch |
| `git switch NAME` | Moves to a branch. `git switch -c NAME` makes it first. `git checkout` does the same jobs, and is older. |
| `git merge NAME` | Brings another branch into the one you're on |
| `git diff` | Shows changes you haven't staged. `git diff --staged` shows the ones you have. |
| `git log --oneline` | Lists the commits |

A usual day looks like this:

```bash
git switch main
git pull
git switch -c ntp
vim switch.cfg
git diff
git add switch.cfg
git commit -m "Use the new NTP server"
git push -u origin ntp
```

A file called `.gitignore` lists what Git should leave alone. Put anything with a password or a key in it **before** the first commit. Once a secret has been committed it stays in the history, so change the secret as well as deleting the file.

## Read a unified diff

`git diff` prints this:

```diff
diff --git a/switch.cfg b/switch.cfg
index 5cbd0f1..a8e02c7 100644
--- a/switch.cfg
+++ b/switch.cfg
@@ -1,5 +1,5 @@
 hostname SW1
 vlan 10
 vlan 20
-ntp server 10.1.0.5
+ntp server 10.1.0.9
 logging host 10.1.0.8
```

| Part | What it means |
| --- | --- |
| `--- a/switch.cfg` | The file before |
| `+++ b/switch.cfg` | The file after |
| `@@ -1,5 +1,5 @@` | Where this piece is. Before: 5 lines, starting at line 1. After: 5 lines, starting at line 1. |
| A line that starts with `-` | Taken out |
| A line that starts with `+` | Added |
| A line that starts with a space | Not changed. It's there to show where you are. |

A changed line always shows as one `-` and one `+`. If the piece says `@@ -10,4 +10,6 @@`, the new file has two more lines there than the old one.

If the first line after `---` is `/dev/null`, the file is new. If it's after `+++`, the file was deleted.

## Merge, and settle a conflict

If nothing has happened on `main` since you branched, Git just moves `main` forward to your last commit. That's a **fast-forward**. If both have new commits, Git joins them with a **merge commit**.

Git needs help when both sides changed the same lines, or lines right beside each other. It stops and marks the place in the file:

```text
<<<<<<< HEAD
ntp server 10.1.0.9
=======
ntp server 10.1.0.7
>>>>>>> origin/kim-ntp
```

The top half is the branch you're on. The bottom half is the one you're merging in.

1. Open the file. Keep one side, or write something that joins both.
2. Delete all three marker lines.
3. Run `git add` on the file, to say that it's settled.
4. Run `git commit` to finish the merge.

You also get a conflict if one side changed a file and the other deleted it. There are no markers then. Use `git add` to keep the file, or `git rm` to delete it.

`git merge --abort` puts things back as they were before you started. Commit your work before you merge, because it can't always bring back changes that you hadn't committed. Always read the result: Git only checks that the text fits together, not that the config makes sense.

## Code review

Before a branch goes into `main`, someone else reads it. On GitHub you ask with a **pull request**, and on GitLab with a merge request. It shows the diff, people comment on lines, and a team can make the merge wait until it's approved.

### What a team gets from it

- Mistakes are found before they reach the network.
- At least two people know about every change.
- The code stays consistent, and people learn from each other.
- There's a record of what was decided, and why.

### What makes one go well

- The change is small, and does one thing.
- The description says why, and how it was tested.
- Automatic checks run first, so people don't spend time on spacing.
- Comments are about the code, not the person who wrote it.
- The author reads their own diff before asking anyone else.

## Practice lab

{{ <rhel_lab id="ccnaauto-git" /> }}

## Test yourself

{{ <quiz id="ccnaauto-git" /> }}

## Sources

- Git: [the reference manual](https://git-scm.com/docs) and the [Pro Git book](https://git-scm.com/book/en/v2)
- Git: [diff formats](https://git-scm.com/docs/diff-format), including the one for merges
- GNU: [the unified format](https://www.gnu.org/software/diffutils/manual/html_node/Detailed-Unified.html)
- Google: [how to do a code review](https://google.github.io/eng-practices/review/)

Next: [how REST APIs work](@/blog/2026/ccna_automation_rest_apis.md).
