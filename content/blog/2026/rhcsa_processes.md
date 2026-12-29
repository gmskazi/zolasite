+++
title = 'RHCSA 10 - Processes, priority and tuning profiles'
description = 'Find what is using the CPU or memory, stop it cleanly, change how much of a turn it gets, and pick a tuned profile.'
date = '2026-12-29T03:15:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL']

[extra]
search_title = "ps, kill, nice and tuned-adm for RHCSA (RHEL 10)"
keycap = 'kill'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Running systems'
+++

When a server is slow, start by finding out which process is using it. That takes one command. The rest is knowing how to deal with it without making things worse.

**Exam objectives:** Identify CPU and memory intensive processes and kill processes, adjust process scheduling, and manage tuning profiles.

## Find what's busy

`top` shows processes as they run, with the busiest first. Press `M` to sort by memory, `P` to sort by CPU, `k` to stop one, and `q` to leave.

For something you can save or search, use `ps`:

```bash
ps aux --sort=-%cpu | head -n 5
ps -eo pid,ppid,user,ni,%cpu,%mem,comm --sort=-%mem | head
```

The minus sign sorts from high to low. In `ps`, `%cpu` is an average since the process started. `top` shows what it's using now. `-eo` lists every process with only the columns you name.

| Command | What it finds |
| --- | --- |
| `pgrep -l sshd` | Processes by name, with their IDs |
| `pgrep -u kim` | Everything kim is running |
| `ps -fp 1234` | The details of one process |
| `free -h` | How much memory is in use |
| `uptime` | The load over the last 1, 5 and 15 minutes |

Compare the load with the number of CPUs, which `nproc` prints. A load of 4 is fine on 8 CPUs, and too much on 2.

## Stop a process

`kill` sends a signal. Without a name, it sends TERM, which asks the process to finish:

```bash
kill 1234
kill -9 1234
```

| Signal | Number | What it means |
| --- | --- | --- |
| TERM | 15 | Please stop. The process can save its work first. |
| KILL | 9 | Stopped by the kernel, with no chance to clean up |
| HUP | 1 | Many services read their settings again |
| INT | 2 | The same as Ctrl+C |
| STOP and CONT | 19 and 18 | Pause, and carry on |

Try TERM first, and only use KILL if it's ignored. `pkill` and `killall` work by name:

```bash
pkill -u kim sleep
killall httpd
```

If the process belongs to a service, use `systemctl stop`. Kill it by hand and `systemd` may start it again.

## Run something in the background

End a command with `&` and you get your prompt back. `jobs` lists what's running, `fg` brings one to the front, and Ctrl+Z pauses what's in front so that `bg` can carry on with it:

```bash
tar -czf /root/srv.tar.gz /srv &
jobs
fg %1
```

These can stop if your connection drops or the window closes. Put `nohup` in front to keep one going.

## Change its priority

Every process has a nice value from -20 to 19. A higher number is nicer to others, so it gets less of the CPU when the server is busy. The default is 0.

```bash
nice -n 10 tar -czf /root/srv.tar.gz /srv
renice -n 15 -p 1234
```

`nice` starts a command, and `renice` changes one that's running. Anyone can raise the value of their own processes. Only root can lower it.

Check it in the `NI` column:

```bash
ps -o pid,ni,comm -p 1234
```

## Pick a tuning profile

`tuned` adjusts many kernel settings at once to suit what the server does. You choose a profile and it does the rest:

```bash
systemctl enable --now tuned
tuned-adm active
tuned-adm list
tuned-adm profile throughput-performance
tuned-adm verify
```

| Profile | Good for |
| --- | --- |
| `balanced` | A mix of speed and power saving |
| `throughput-performance` | Most servers, when speed matters more than power |
| `latency-performance` | Fast responses, at the cost of power |
| `virtual-guest` | A virtual machine |
| `virtual-host` | A server that runs virtual machines |
| `powersave` | Using as little power as possible |

`tuned-adm recommend` prints the one it thinks fits. A task that says "use the recommended profile" wants exactly that:

```bash
tuned-adm profile $(tuned-adm recommend)
```

The choice is remembered after a restart, as long as the `tuned` service is enabled.

## Practice lab

{{ <rhel_lab id="rhcsa-processes" /> }}

## Test yourself

{{ <quiz id="rhcsa-processes" /> }}

## Sources

- Red Hat: [managing TuneD profiles](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/optimize-managing_tuned_profiles) and [the profiles that come with RHEL](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/optimize-tuned_profiles_distributed_with_rhel)
- On the server: `man ps`, `man 7 signal`, `man nice`, `man tuned-adm`
