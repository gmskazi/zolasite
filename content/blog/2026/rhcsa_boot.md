+++
title = 'RHCSA 9 - The bootloader, and a lost root password'
description = 'Interrupt the boot to reset a lost root password on RHEL 10, start in rescue mode, and change kernel options so they last.'
date = '2026-12-29T03:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'systemd']

[extra]
search_title = "Reset the root password on RHEL 10 - RHCSA"
keycap = 'boot'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Running systems'
+++

If you can't log in, you can't do anything else, so practice this one until you don't need the notes. It's only a few commands, and leaving one out can lock you out again.

**Exam objectives:** Interrupt the boot process to gain access to a system, boot into different targets manually, and modify the system bootloader.

## How RHEL starts

1. The firmware finds the bootloader, GRUB.
2. GRUB shows a menu, then loads a kernel and a small temporary file system called the initramfs.
3. The initramfs finds the real root file system and mounts it at `/sysroot`.
4. `systemd` starts from the real root file system and brings up the default target.

You can step in at the menu and change step 3 or 4 for one boot.

## Change one boot from the menu

Some cloud images never show the menu, because they're set to wait 0 seconds. If your practice server is one of those, [change how long the menu waits](#change-the-menu-itself) first.

Restart, and press an arrow key when the menu appears, to stop the countdown. Then:

1. Choose an entry. If one of them has `rescue` in its name, leave that one alone unless the others don't work.
2. Press `e` to edit it.
3. Find the line that starts with `linux`, and go to the end of it with Ctrl+E.
4. Add a space and one of these.
5. Press Ctrl+X to start.

| Add this | What you get |
| --- | --- |
| `systemd.unit=rescue.target` | A root shell with local file systems mounted. Asks for root's password. |
| `systemd.unit=emergency.target` | A root shell with only `/`, and read-only. Asks for root's password. |
| `rd.break` | A shell inside the initramfs, before the real system starts |
| `init=/bin/bash` | A shell in place of `systemd` |

Nothing here is saved. The next boot is normal again.

## Reset root's password

You've lost root's password, so you need a way in that doesn't ask for it. Add this to the end of the `linux` line, then press Ctrl+X:

```text
init=/bin/bash
```

The root file system is there, but read-only. Make it writable, set the password, and leave a note for SELinux:

```bash
mount -o remount,rw /
passwd root
touch /.autorelabel
exec /usr/lib/systemd/systemd
```

`passwd` writes a new `/etc/shadow`, and SELinux isn't running yet to give it the right label. The empty file `/.autorelabel` tells the system to fix every label during the next boot. Leave it out and logins can fail, even with the right password. The relabel takes a few minutes, and the server restarts by itself afterwards.

`exec /usr/lib/systemd/systemd` carries on with a normal start.

## The other way, with rd.break

`rd.break` stops one step earlier, when the real root file system is still at `/sysroot`. So there's one more command, to move into it:

```bash
mount -o remount,rw /sysroot
chroot /sysroot
passwd root
touch /.autorelabel
exit
exit
```

The first `exit` leaves the real system, and the second carries on with the boot.

If it says `Press Enter for maintenance`, press Enter to get the shell. If it asks for a password you don't have, restart and use `init=/bin/bash` instead. Learn both, and try both on your practice system.

## Change kernel options for good

`grubby` changes the boot entries. Look before and after:

```bash
grubby --info=ALL
grubby --default-kernel
```

| Task | Command |
| --- | --- |
| Add an option to every kernel | `grubby --update-kernel=ALL --args="quiet"` |
| Remove one | `grubby --update-kernel=ALL --remove-args="rhgb"` |
| Only the default kernel | `grubby --update-kernel=DEFAULT --args="quiet"` |
| Only the one that's running | `grubby --update-kernel=/boot/vmlinuz-$(uname -r) --args="quiet"` |
| Boot another kernel by default | `grubby --set-default=/boot/vmlinuz-VERSION` |

After a restart, `cat /proc/cmdline` shows the options the kernel really started with.

## Change the menu itself

How long the menu waits is set in `/etc/default/grub`:

```bash
sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=10/' /etc/default/grub
grub2-mkconfig -o /boot/grub2/grub.cfg
```

That file does nothing by itself. `grub2-mkconfig` reads it and writes the one GRUB uses. It's the same command whether the server starts with BIOS or UEFI.

## Practice lab

{{ <rhel_lab id="rhcsa-boot" /> }}

## Test yourself

{{ <quiz id="rhcsa-boot" /> }}

## Sources

- Red Hat: [changing kernel options for one boot](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-changing_kernel_command_line_parameters_temporarily_at_boot_time) and [for every boot entry](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-changing_kernel_command_line_parameters_for_all_boot_entries)
- Red Hat: [booting to rescue mode](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/administer-booting_to_rescue_mode)
- Red Hat: [resetting a forgotten root password with `rd.break`](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/configuring_basic_system_settings/managing-users-and-groups_configuring-basic-system-settings#resetting-the-forgotten-root-password-on-boot_changing-and-resetting-the-root-password-from-the-command-line), from the RHEL 9 documentation
- Linux kernel: [the `init=` option](https://docs.kernel.org/admin-guide/kernel-parameters.html)
- Both ways to reset the password were tried on CentOS Stream 10, the system RHEL 10 is built from.
- On the server: `man bootup`, `man dracut.cmdline`, `man grubby`
