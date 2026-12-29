+++
title = 'RHCSA 16 - Networking with nmcli'
description = 'Give a server IPv4 and IPv6 addresses, DNS and a hostname with nmcli, make them last, and find out why it is offline.'
date = '2026-12-29T02:45:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Networking']

[extra]
search_title = "nmcli, static IP and hostname for RHCSA (RHEL 10)"
keycap = 'nmcli'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Networking'
+++

A server that isn't on the network can't get packages, shares or the time, so set this up first and check it twice. On RHEL it's all done with one command, `nmcli`, which changes the settings and saves them.

**Exam objectives:** Configure IPv4 and IPv6 addresses, configure hostname resolution, and configure network services to start automatically at boot.

## See what's there

```bash
ip -br addr
ip route
nmcli device status
nmcli connection show
```

A device is the network card, such as `enp1s0`. A connection is a set of settings for it. One device can have several connections saved, but only one is active at a time.

| To see | Run |
| --- | --- |
| Addresses | `ip addr` or `ip -br addr` |
| The gateway | `ip route`, the line that starts with `default` |
| DNS servers | `cat /etc/resolv.conf` |
| Everything about a connection | `nmcli connection show enp1s0` |

## Set an IPv4 address

Change the connection, then activate it:

```bash
nmcli con mod enp1s0 ipv4.method manual ipv4.addresses 192.168.50.20/24 \
  ipv4.gateway 192.168.50.1 ipv4.dns 192.168.50.1 ipv4.dns-search lab.example.com
nmcli con up enp1s0
```

**Set the address and `ipv4.method manual` in the same command.** Without the method, the server still asks for an address by DHCP and has both.

Nothing changes until `nmcli con up`. If you're connected with SSH and you change the address, you'll lose the connection, so do it from the console.

To make a new connection and not change the old one:

```bash
nmcli con add con-name office ifname enp1s0 type ethernet \
  ipv4.method manual ipv4.addresses 192.168.50.20/24 ipv4.gateway 192.168.50.1
```

`+ipv4.addresses` adds a second address, and `-ipv4.addresses` takes one away:

```bash
nmcli con mod enp1s0 +ipv4.addresses 10.0.0.20/24
```

`nmtui` does the same with menus, which is handy if you forget a name. Pressing Tab after `nmcli con mod enp1s0 ipv4.` lists the settings too.

## Set an IPv6 address

It works the same way, with `ipv6` in front:

```bash
nmcli con mod enp1s0 ipv6.method manual ipv6.addresses 2001:db8:50::20/64 \
  ipv6.gateway 2001:db8:50::1
nmcli con up enp1s0
ip -6 addr show enp1s0
```

An address that starts with `fe80::` is there whenever IPv6 is on. It only works on the local network, and isn't the one a task is asking for.

## Set the hostname

```bash
hostnamectl hostname web1.lab.example.com
hostnamectl
```

`hostnamectl set-hostname` is the older way to write it, and still works.

It takes effect at once and lasts. Your prompt shows the new name the next time you log in.

## Look up names

A server looks for a name in `/etc/hosts` first, and then asks a DNS server. That order is in `/etc/nsswitch.conf`, on the line that starts with `hosts:`.

```text
192.168.50.11  serverb.lab.example.com  serverb
```

One line in `/etc/hosts` gives an address as many names as you like. Test both ways:

```bash
getent hosts serverb
dig +short serverb.lab.example.com
```

`getent` uses the same order as other programs. `dig` only asks DNS, so it never sees `/etc/hosts`.

Don't edit `/etc/resolv.conf`. NetworkManager writes it, and your change would be lost. Set `ipv4.dns` on the connection.

## Make it last

`nmcli` saves connections in `/etc/NetworkManager/system-connections`, so they're there after a restart. Two things have to be on:

```bash
nmcli con mod enp1s0 connection.autoconnect yes
systemctl is-enabled NetworkManager
```

The same goes for any service that uses the network: `systemctl enable --now` it, and open the firewall if others need to reach it.

## Find what's wrong

Work outwards from the server:

| Check | If it fails |
| --- | --- |
| `ip -br addr` | No address, or the device is down: look at the connection |
| `ping -c 2 192.168.50.1` | The address or the prefix is wrong |
| `ping -c 2 192.168.60.5` | The gateway is wrong |
| `getent hosts serverb` | DNS or `/etc/hosts` is wrong |
| `ss -tlnp` | The service isn't listening |

`ss -tlnp` lists the TCP ports that are open and the program behind each. `127.0.0.1:631` only answers the server itself, and `0.0.0.0:22` or `*:80` answers everybody.

## Practice lab

{{ <rhel_lab id="rhcsa-networking" /> }}

## Test yourself

{{ <quiz id="rhcsa-networking" /> }}

## Sources

- Red Hat: [configuring an Ethernet connection](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/network-configuring_an_ethernet_connection)
- Red Hat: [changing a hostname](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/network-changing_a_hostname_by_using_hostnamectl)
- On the server: `man nmcli-examples`, `man nm-settings-nmcli`, `man 5 hosts`
