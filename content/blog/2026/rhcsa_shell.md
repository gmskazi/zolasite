+++
title = 'RHCSA 2 - The shell, redirection and grep'
description = 'Send output where you want it with >, >> and 2>, join commands with pipes, and search text with grep and regular expressions.'
date = '2026-12-29T03:55:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Bash']

[extra]
search_title = "Shell redirection, pipes and grep for RHCSA (RHEL 10)"
keycap = 'grep'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Command line'
+++

Redirecting output and searching text are both on Red Hat's list. The commands are short, but one wrong character empties the file or leaves out the errors. This guide covers where output goes and how to pick out the lines you want.

**Exam objectives:** Understand and use essential tools: use a shell, redirect input and output, and use `grep` with regular expressions.

## Read a command

A command has a name, then options that change what it does, then what to do it to:

```text
[root@servera ~]# ls -l --all /etc/ssh
```

Here `ls` is the command, `-l` and `--all` are options, and `/etc/ssh` is the argument. The `#` at the end of the prompt means you're root. An ordinary user gets `$`.

Spaces separate the parts, so put quotes around anything with a space in it. Single quotes keep everything as it is. Double quotes still fill in variables:

```bash
echo 'Home is $HOME'
echo "Home is $HOME"
```

```text
Home is $HOME
Home is /root
```

Press Tab to finish a command or a path, and Up to bring back the last command. Both are faster than typing, and Tab proves that a path exists.

## Send output to a file

Every command has two output streams: normal output (1) and errors (2). They both appear on the screen, but you can send them to different places.

| Write this | What happens |
| --- | --- |
| `> file` | Output replaces what's in the file |
| `>> file` | Output is added to the end |
| `2> file` | Errors replace what's in the file |
| `&> file` | Output and errors both go to the file |
| `2>/dev/null` | Errors are thrown away |
| `< file` | The command reads the file as its input |

This lists two paths, one of which doesn't exist. The good line goes to one file and the error to another:

```bash
ls /etc/hosts /nosuch > /root/found 2> /root/errors
cat /root/found /root/errors
```

```text
/etc/hosts
ls: cannot access '/nosuch': No such file or directory
```

`>` empties the file before the command starts. If a task says "add", use `>>`.

To write several lines at once, use a here document. The shell reads until it sees the end word on a line of its own:

```bash
cat > /root/notes <<'EOF'
First line
Second line
EOF
```

## Join commands with a pipe

A pipe sends the output of one command into the next, so small tools can work together:

```bash
cut -d: -f7 /etc/passwd | sort | uniq -c
```

That takes field 7 of every line in `/etc/passwd`, sorts them, and counts how often each one appears. These are the tools worth knowing well:

| Command | What it does |
| --- | --- |
| `head -n 5` and `tail -n 5` | The first or last five lines |
| `wc -l` | Counts lines |
| `sort` and `sort -n` | Sorts by letters, or by number |
| `uniq -c` | Counts repeated lines, once they're sorted |
| `cut -d: -f1` | Takes field 1, where `:` separates fields |
| `awk '{print $2}'` | Takes the second word of each line |
| `sed 's/old/new/g'` | Swaps text |
| `tee file` | Saves the output and still shows it |

`tee` also solves a common problem. `sudo echo text > /etc/file` fails, because your own shell opens the file and not root's. This works:

```bash
echo '192.168.50.11 serverb' | sudo tee -a /etc/hosts
```

## Find lines with grep

`grep` prints the lines that match a pattern:

```bash
grep -i 'permit' /etc/ssh/sshd_config
```

| Option | What it does |
| --- | --- |
| `-i` | Ignores capitals |
| `-v` | Shows lines that don't match |
| `-n` | Adds line numbers |
| `-c` | Counts matching lines |
| `-r` | Searches every file in a directory |
| `-l` | Only names the files |
| `-w` | Matches whole words |
| `-A 3` and `-B 3` | Adds three lines after or before |
| `-E` | Turns on extended patterns |

## Describe text with a pattern

The pattern is a regular expression. Always put it in single quotes, or the shell may change it first.

| Pattern | Matches |
| --- | --- |
| `^root` | Lines that start with root |
| `bash$` | Lines that end with bash |
| `^$` | Empty lines |
| `.` | Any one character |
| `[0-9]` | Any one digit |
| `[^#]` | Any character except `#` |
| `ab*` | An a, then any number of b's, or none |
| `\.` | A real full stop |

With `-E` you also get `+` for one or more, `?` for optional, `a|b` for either, and `{3}` for exactly three.

The most useful one to remember shows a configuration file without its comments and empty lines:

```bash
grep -Ev '^\s*(#|$)' /etc/ssh/sshd_config
```

`\s*` allows for spaces at the start, and `(#|$)` means either a comment or the end of the line. `-v` then leaves those lines out.

## Change text in a file

`sed` can edit a file where it is. Run it without `-i` first, so you can see what would change:

```bash
sed 's/port=8080/port=9090/' /srv/site.conf
sed -i 's/port=8080/port=9090/' /srv/site.conf
```

It changes the first match on each line. Add `g` at the end, after the last `/`, to change every match.

## Practice lab

{{ <rhel_lab id="rhcsa-shell" /> }}

## Test yourself

{{ <quiz id="rhcsa-shell" /> }}

## Sources

- Red Hat: [EX200 objectives](https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam)
- GNU: [the Bash manual on redirection](https://www.gnu.org/software/bash/manual/html_node/Redirections.html)
- GNU: [the grep manual](https://www.gnu.org/software/grep/manual/grep.html)
- On the server: `man bash`, `man grep`, `man 7 regex`
