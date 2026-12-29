+++
title = 'RHCSA 19 - SELinux without turning it off'
description = 'Read an SELinux denial, fix the label, port or Boolean behind it, and keep the server in enforcing mode after a restart.'
date = '2026-12-29T02:30:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Security']

[extra]
search_title = "SELinux contexts, ports and Booleans for RHCSA"
keycap = 'selinux'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Users and security'
+++

File permissions decide what a user can do. SELinux decides what a program can do, whoever is running it. So a web server that's been broken into still can't read people's home directories.

Turning it off removes that protection. This guide shows how to find what's wrong and fix it.

**Exam objectives:** Set enforcing and permissive modes, list and identify file and process contexts, restore default file contexts, manage port labels, and use Booleans.

## Check and change the mode

```bash
getenforce
setenforce 0
setenforce 1
```

| Mode | What it does |
| --- | --- |
| Enforcing | Blocks what isn't allowed, and logs it |
| Permissive | Only logs it |
| Disabled | Off |

`setenforce` lasts until the next restart. For good, edit `/etc/selinux/config`:

```ini
SELINUX=enforcing
```

Permissive is useful as a test. If a problem goes away with `setenforce 0`, it's SELinux. Turn it back on, then fix the cause.

If a server has been running with SELinux disabled, its files may have no labels. Go to permissive first, and run `fixfiles -F onboot` before the restart. That labels everything.

## Read a context

Add `-Z` to the commands you know:

```bash
ls -Z /var/www/html
ps -eZ | grep httpd
id -Z
```

```text
unconfined_u:object_r:httpd_sys_content_t:s0 /var/www/html/index.html
```

There are four parts: user, role, type and level. **The type is the one that matters**, and it ends in `_t`. A web server runs as `httpd_t`, and may read files that are `httpd_sys_content_t`. It may not read `user_home_t`.

## Fix a file's label

A new file gets its type from the directory it's made in. A file that's moved with `mv` keeps its old one, so it can end up with the wrong one:

```bash
mv /root/index.html /var/www/html/
ls -Z /var/www/html/index.html
restorecon -v /var/www/html/index.html
```

`restorecon` puts back the type that the rules say a path should have. Add `-R` for a whole directory.

For a directory the rules don't know, add a rule first and then apply it:

```bash
semanage fcontext -a -t httpd_sys_content_t '/srv/site(/.*)?'
restorecon -Rv /srv/site
```

**You need both.** `semanage` writes the rule and changes no files. `(/.*)?` means the directory and everything in it.

`chcon` changes a label without a rule, so the next `restorecon` undoes it. Use it to test, and `semanage` for the real fix.

| To do this | Run |
| --- | --- |
| See the rules you've added | `semanage fcontext -lC` |
| See what a path should be | `matchpathcon /srv/site/index.html` |
| Copy the rules from another path | `semanage fcontext -a -e /var/www /srv/site` |
| Remove a rule | `semanage fcontext -d '/srv/site(/.*)?'` |

## Let a service use another port

SELinux knows which ports each service may use. Tell Apache to listen on 82 and it won't start, until you add the port:

```bash
semanage port -l | grep http
semanage port -a -t http_port_t -p tcp 82
systemctl restart httpd
```

If the port already belongs to another type, use `-m` to change it. On RHEL 10, `-a` does that too, and says `already defined, modifying instead`.

## Turn on a Boolean

Booleans are switches for things that some servers need and others don't, such as a web server that uses a database on another machine:

```bash
getsebool -a | grep httpd
semanage boolean -l | grep httpd_can_network_connect_db
setsebool -P httpd_can_network_connect_db on
```

**`-P` makes it last.** Without it, the change is gone after a restart. `semanage boolean -l` has a short description of each.

## Find out what was blocked

Do the thing that fails, then look for it:

```bash
ausearch -m AVC -ts recent
```

```text
type=AVC msg=audit(...): avc:  denied  { getattr } for  pid=4120 comm="httpd"
  path="/srv/site/index.html" scontext=system_u:system_r:httpd_t:s0
  tcontext=unconfined_u:object_r:var_t:s0 tclass=file permissive=0
```

Read it as a sentence. `httpd`, running as `httpd_t`, was denied `getattr` on a file that's `var_t`. So the file has the wrong type.

If `setroubleshoot-server` is installed, `journalctl -t setroubleshoot` suggests a command. Read it first. If the file has the wrong label, `restorecon` or `semanage` is a better answer than a new policy from `audit2allow`.

| What you find | What to do |
| --- | --- |
| A file with the wrong type, in a standard place | `restorecon` |
| Files in a new place | `semanage fcontext`, then `restorecon` |
| `name_bind` on a port | `semanage port` |
| Something the service needs a switch for | `setsebool -P` |

## Practice lab

{{ <rhel_lab id="rhcsa-selinux" /> }}

## Test yourself

{{ <quiz id="rhcsa-selinux" /> }}

## Sources

- Red Hat: [SELinux states and modes](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-selinux_states_and_modes) and [changing the mode at boot](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-changing_selinux_modes_at_boot_time)
- Red Hat: [SELinux for a web server in a non-standard place](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-customizing_the_selinux_policy_for_the_apache_http_server_in_a_non_standard_configuration)
- Red Hat: [identifying denials](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-identifying_selinux_denials) and [fixing them](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-fixing_analyzed_selinux_denials)
- On the server: `man semanage-fcontext`, `man semanage-port`, `man booleans`, `man restorecon`
