+++
title = "CCNA Automation 1 - The exam, and Bash"
description = "What the CCNA Automation exam (200-901) covers and how to study for it, plus the Bash commands and scripts it expects you to read."
date = '2026-12-29T05:10:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Bash", "Terminal"]

[extra]
search_title = "CCNA Automation 200-901: the exam and Bash"
keycap = "$"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Code and Git"
+++

CCNA Automation is about using code to look after networks. This guide says what the exam is and what order to learn things in. Then it covers the first skill you need for all the rest, which is the command line.

**Exam topics:** 4.11 Bash commands, and 5.9 reading a Bash script.

## The exam

CCNA Automation used to be called DevNet Associate. It got its new name on 3 February 2026, and the exam is still 200-901.

| | |
| --- | --- |
| Exam | 200-901 CCNAAUTO v1.1, Automating Networks Using Cisco Platforms |
| Time | 120 minutes |
| Price | US$300 |
| Before you start | Nothing is required |
| Lasts | 3 years |
| Kinds of question | Multiple choice, drag and drop, and performance-based |

Cisco splits it into six sections, and says how much of the exam each one is:

| Section | Share | Guides |
| --- | --- | --- |
| 1. Software development and design | 15% | 2, 3 and 4 |
| 2. Understanding and using APIs | 20% | 5 and 6 |
| 3. Cisco platforms and development | 15% | 7, 8 and 9 |
| 4. Application deployment and security | 15% | 1, 3, 10, 11 and 12 |
| 5. Infrastructure and automation | 20% | 1, 4, 6, 7, 8, 9, 11 and 13 |
| 6. Network fundamentals | 15% | 14 and 15 |

A few topics are split between guides, and every topic on Cisco's list is in one of them. Cisco also says that related topics can appear on the exam, so read more widely than any one set of guides. If the networking section is new to you, the [CCNA guides](@/blog/2026/ccna_packets.md) go much further.

You don't need to be a programmer. You do need to read short Python scripts, and to write ones that call an API.

## Find your way around

A shell is a program that runs what you type. Bash is one of them, and it's the one on Cisco's list. You're always "in" a directory, and commands work there unless you say otherwise.

| Command | What it does |
| --- | --- |
| `pwd` | Prints the directory you're in |
| `ls -l` | Lists files with their permissions, owner and size |
| `ls -a` | Lists hidden files too, which start with a full stop |
| `cd netauto` | Moves into a directory |
| `cd ..` | Moves up one level |
| `cd` or `cd ~` | Goes to your home directory |
| `cd -` | Goes back to where you were |

A path that starts with `/` is **absolute**, and works from anywhere. Any other path is **relative** to where you are. `.` is this directory, and `..` is the one above it.

## Manage files

| Command | What it does |
| --- | --- |
| `mkdir -p a/b` | Makes a directory, and any that are missing on the way to it |
| `touch notes.txt` | Makes an empty file, or updates the time on one |
| `cp file copy` | Copies a file. `cp -r` copies a directory. |
| `mv old new` | Moves or renames |
| `rm file` | Deletes a file. `rm -r` deletes a directory and everything in it. |
| `cat file` | Prints a file |
| `head`, `tail -f` | Prints the start, or the end as it grows |
| `grep word file` | Prints the lines that contain a word |
| `chmod +x script.sh` | Lets a script be run |

There's no bin to get things back from after `rm`. Run `ls` with the same path first, so you see what you're about to delete.

Commands join together. `>` saves output in a file, `>>` adds to the end of one, and `|` hands the output to another command:

```bash
grep perth inventory.txt | wc -l
grep perth inventory.txt > perth.txt
```

The first line counts the devices at Perth. The second saves them.

## Environment variables

A variable holds a value under a name. An **environment** variable is one that programs started from this shell can read too. That's how scripts are given settings and secrets without having them written in the code.

```bash
SITE=perth
export API_URL=https://api.lab.example.com/v1
echo $API_URL
env | grep API
```

`SITE` stays in this shell, because it wasn't exported. There are no spaces around `=`.

Both are gone when you close the shell. To set one every time, add the `export` line to `~/.bashrc`. New shells will have it, and `source ~/.bashrc` reads the file again in this one.

`PATH` is the variable you'll meet most. It lists the directories where the shell looks for commands. The current directory isn't one of them, which is why you run a script there as `./backup.sh`.

In Python, the same variables are in `os.environ`.

## Read a script before you run it

One of Cisco's topics is working out what a Bash script automates. Read it from the top, and say what each line changes:

```bash
#!/bin/bash
# Sets up a server for the status page.
set -e

dnf install -y nginx
useradd --system publisher
mkdir -p /srv/status
cd /srv/status
for site in perth sydney; do
  mkdir -p "$site"
  echo "No faults at $site" > "$site/index.html"
done
chown -R publisher /srv/status
systemctl enable --now nginx
```

| Part | What it does |
| --- | --- |
| `#!/bin/bash` | Says which program runs the script |
| `set -e` | Stops at the first command that fails |
| `dnf install -y` | Installs a package without asking. Debian and Ubuntu use `apt-get install -y`. |
| `useradd` | Makes an account |
| `for … do … done` | Repeats the lines between, once for each site |
| `"$site"` | The value of a variable. The quotes keep it in one piece if it has a space. |
| `systemctl enable --now` | Starts a service now, and after every restart |

So it installs a web server, makes an account to own the pages, writes one page for each site, and starts the server.

Three more things to know:

- **`$1`, `$2`** are what was typed after the script's name, and `$#` is how many there were.
- **`$?`** is the exit status of the last command. 0 means it worked, and anything else means it didn't.
- **`if [ -f file ]`** checks that a file exists. `-d` checks for a directory, and `-z` for empty text.

`a && b` runs `b` only if `a` worked. `a || b` runs `b` only if it didn't.

## Practice lab

{{ <rhel_lab id="ccnaauto-bash" /> }}

## Test yourself

{{ <quiz id="ccnaauto-bash" /> }}

## Sources

- Cisco: [exam topics for 200-901 CCNAAUTO v1.1 (PDF)](https://learningcontent.cisco.com/documents/marketing/exam-topics/200-901-CCNAAUTO_v.1.1.pdf)
- Cisco: [the CCNA Automation certification](https://www.cisco.com/site/us/en/learn/training-certifications/certifications/automation/ccna-automation/index.html)
- Cisco: [the kinds of question on the exam](https://learningnetwork.cisco.com/s/ccnaauto-exam-topics) and [the change of name in February 2026](https://learningnetwork.cisco.com/s/a-new-era-for-cisco-certifications)
- GNU: [the Bash manual](https://www.gnu.org/software/bash/manual/bash.html)

Next: [JSON, XML and YAML](@/blog/2026/ccna_automation_data_formats.md).
