+++
title = 'RHCSA 6 - Simple shell scripts'
description = 'Write short Bash scripts that check conditions, loop over files and lists, take arguments, and use the output of other commands.'
date = '2026-12-29T03:35:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Bash']

[extra]
search_title = "Bash scripting for RHCSA: if, for and arguments"
keycap = 'bash'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Command line'
+++

Red Hat asks for simple scripts: a condition, a loop, an argument, and the output of a command. You don't need to be a programmer. You need the shape of `if` and `for` in your fingers, with the spaces in the right places.

**Exam objectives:** Create simple shell scripts: `if`, `test` and `[ ]`, loops, script inputs such as `$1`, and the output of commands.

## Make a script you can run

```bash
cat > /usr/local/bin/hello <<'EOF'
#!/bin/bash
echo "Hello from $(hostname)"
EOF
chmod +x /usr/local/bin/hello
hello
```

The first line says which program reads the rest. The file needs execute permission, and `/usr/local/bin` is on the path, so you can run it by name. With `sudo`, give the whole path, because `sudo` doesn't look in `/usr/local/bin`. For a script anywhere else, give the path too, as in `./hello`.

The quotes around `'EOF'` matter. Without them, your shell fills in `$1` and `$(...)` now, instead of when the script runs.

## Use variables and command output

```bash
#!/bin/bash
name=servera
today=$(date +%F)
count=$(wc -l < /etc/passwd)
echo "$name has $count accounts on $today"
```

There are no spaces around `=`. `$( )` runs a command and puts its output there. Put double quotes around variables when you use them, so that a value with a space in it stays in one piece.

## Take arguments

| Variable | What it holds |
| --- | --- |
| `$1`, `$2` | The first and second argument |
| `$#` | How many there are |
| `"$@"` | All of them, one by one |
| `$0` | The name of the script |
| `$?` | The exit status of the last command |

Every command ends with a status: 0 for success, and anything else for failure. End your own scripts with `exit 1` when something is wrong, so whoever runs them can tell.

## Make a decision with if

```bash
#!/bin/bash
if [ $# -ne 1 ]; then
  echo "Usage: $0 USER" >&2
  exit 1
fi

if id "$1" &> /dev/null; then
  echo "$1 exists"
elif [ -d "/home/$1" ]; then
  echo "$1 has gone, but left a home directory"
else
  echo "$1 doesn't exist"
fi
```

`if` runs a command and looks at its status. It can be any command, such as `id`, or a test in `[ ]`. The brackets need a space on each side. `>&2` sends the message to the error stream.

| Test | True when |
| --- | --- |
| `-f path` and `-d path` | It's a file, or a directory |
| `-e path` | It exists |
| `-r`, `-w`, `-x path` | You can read, write or run it |
| `-z "$a"` and `-n "$a"` | It's empty, or it isn't |
| `"$a" = "$b"` and `!=` | The text is the same, or differs |
| `$a -eq $b` | The numbers are equal |
| `-ne`, `-lt`, `-le`, `-gt`, `-ge` | Not equal, less, less or equal, greater, greater or equal |
| `! test` | The test is false |

Text uses `=` and numbers use `-eq`. Join two tests with `&&` for "and" or `||` for "or".

`case` is tidier when one value has several possible answers:

```bash
case "$1" in
  start) echo "Starting" ;;
  stop)  echo "Stopping" ;;
  *)     echo "Usage: $0 start|stop" >&2; exit 1 ;;
esac
```

## Repeat with a loop

`for` goes through a list. The list can be words, files, arguments, or the output of a command:

```bash
for user in kim lee sam; do
  useradd "$user"
done

for file in /etc/ssh/*.conf; do
  echo "$file: $(wc -l < "$file") lines"
done
```

To go through a file line by line, use `while read`. `IFS=:` splits each line where there's a colon:

```bash
while IFS=: read -r name role; do
  echo "$name works in $role"
done < /root/staff.txt
```

`for i in {1..5}` counts from 1 to 5.

## Find a mistake

Check that the script makes sense before you run it, then watch it work:

```bash
bash -n /usr/local/bin/report
bash -x /usr/local/bin/report
```

`-n` only looks for syntax errors. `-x` prints each command as it runs, with the variables filled in. The usual mistakes are a missing `then`, `do`, `fi` or `done`, a missing space inside `[ ]`, and spaces around `=`.

## Practice lab

{{ <rhel_lab id="rhcsa-scripts" /> }}

## Test yourself

{{ <quiz id="rhcsa-scripts" /> }}

## Sources

- Red Hat: [EX200 objectives](https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam)
- GNU: [conditional constructs in Bash](https://www.gnu.org/software/bash/manual/html_node/Conditional-Constructs.html) and [looping constructs](https://www.gnu.org/software/bash/manual/html_node/Looping-Constructs.html)
- On the server: `man bash`, `man test`, `help if`, `help for`
