+++
title = 'RHCSA 17 - SSH keys and copying files'
description = 'Log in to another server with a key and no password, lock down sshd, and copy files safely with scp, sftp and rsync.'
date = '2026-12-29T02:40:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'SSH']

[extra]
search_title = "SSH keys, scp and rsync for RHCSA (RHEL 10)"
keycap = 'ssh'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Networking'
+++

SSH is how you reach a server that isn't in front of you, and it's on Red Hat's list. It's also what Ansible builds on later.

**Exam objectives:** Access remote systems using SSH, securely transfer files between systems, and configure key-based authentication for SSH.

## Log in to another server

```bash
ssh kim@serverb
ssh kim@serverb uptime
```

The second runs one command and comes back. If you leave out the user, it's the same name as you have here.

The first time, SSH shows the server's fingerprint and asks if it's right. Your answer is kept in `~/.ssh/known_hosts`. If a server was installed again, SSH refuses to connect because the fingerprint has changed. Once you're sure that's the reason, remove the old one:

```bash
ssh-keygen -R serverb
```

`ssh -v` shows each step, which helps when a login fails.

## Use a key and not a password

A key comes in two parts. The private one stays with you, and the public one goes to every server you want to log in to.

```bash
ssh-keygen
ssh-copy-id kim@serverb
ssh kim@serverb
```

`ssh-keygen` asks where to save it and for a passphrase. Press Enter for the usual place, `~/.ssh/id_ed25519`. The file that ends in `.pub` is the one you can share. `ssh-keygen -N '' -f ~/.ssh/id_ed25519` does the same without asking. A passphrase protects the key if somebody copies it, but leave it empty if a script has to use it.

`ssh-copy-id` asks for the password one last time, and adds the key to `~/.ssh/authorized_keys` on the other server. It matters which user you are on each side: the key belongs to who you are here, and works for who you log in as there.

If the server still asks for a password, look at the permissions on it:

| What | Mode |
| --- | --- |
| The home directory | Not writable by the group or anyone else |
| `~/.ssh` | `700` |
| `~/.ssh/authorized_keys` | `600` |

SSH ignores the key if other people could have changed it. If you copied the file there by hand, run `restorecon -R ~/.ssh` as well.

## Choose what the server allows

The settings are in `/etc/ssh/sshd_config`. On RHEL, put your own in a file in `/etc/ssh/sshd_config.d`. For most settings the first value found is the one that counts, and those files are read first, in order of their names. So start the name with a low number:

```bash
cat > /etc/ssh/sshd_config.d/10-lab.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
EOF
sshd -t
systemctl reload sshd
```

| Setting | What it does |
| --- | --- |
| `PermitRootLogin no` | Root can't log in with SSH |
| `PermitRootLogin prohibit-password` | Root can, but only with a key. This is the default. |
| `PasswordAuthentication no` | Passwords don't work |
| `AllowUsers kim lee` | Nobody else can log in |

`sshd -t` checks the file and says nothing if it's fine. **Keep your session open and test a new login in another window**, so a mistake doesn't lock you out.

`sshd -T | grep -i permitroot` shows the value that's really in use. It prints `prohibit-password` as `without-password`, which is its old name. If it isn't the value you set, another file came first. The installer can leave one called `01-permitrootlogin.conf`, if you let root log in with a password.

## Copy files

`scp` works like `cp`, with a server and a colon in front of the path:

```bash
scp report.txt kim@serverb:/tmp/
scp kim@serverb:/etc/hosts ./hosts.serverb
scp -r /srv/web kim@serverb:
```

A path without a slash at the start begins in the home directory, so nothing after the colon means the home directory itself. You can only write where that user can. Forget the colon and you'll make a local file called `kim@serverb`.

`sftp` lets you look around first. Use `ls`, `cd`, `get` and `put`, and `bye` to finish:

```bash
sftp kim@serverb
```

`rsync` only sends what's different, so it's best for copying the same directory again. It has to be installed on both servers:

```bash
rsync -av /srv/web/ kim@serverb:web/
```

`-a` keeps permissions, times and symbolic links. The slash at the end of the first path means what's in the directory. Without it, you'd get `web/web`. Add `--delete` to remove files that are gone from the source, and `-n` to see what would happen without doing it.

All three go over SSH, so your key works for them too.

## Practice lab

{{ <rhel_lab id="rhcsa-ssh" /> }}

## Test yourself

{{ <quiz id="rhcsa-ssh" /> }}

## Sources

- Red Hat: [configuring OpenSSH authentication](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-configure_openssh_authentication) and [making OpenSSH more secure](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-making_openssh_more_secure)
- On the server: `man ssh-keygen`, `man ssh-copy-id`, `man sshd_config`, `man rsync`
