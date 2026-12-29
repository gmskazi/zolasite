+++
title = 'CCNA 4 - First setup on a Cisco device'
description = 'Find your way around the command line, secure a new router or switch, turn on SSH, and save your work.'
date = '2026-12-28T06:35:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'SSH', 'Security']

[extra]
search_title = "Cisco switch configuration basics and SSH - CCNA 4"
keycap = 'IOS'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Services and security'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'A laptop connects to switch SW1 with SSH. SW1 connects to router R1, which reaches server SRV1 for logins and backups.'
cols = 3
rows = 2
nodes = [
    { id = 'Laptop', x = 1, y = 1, kind = 'host', note = '192.168.99.50' },
    { id = 'SW1', x = 1, y = 2, kind = 'switch', note = '192.168.99.11' },
    { id = 'R1', x = 3, y = 2, kind = 'router', note = '192.168.99.1' },
    { id = 'SRV1', x = 3, y = 1, kind = 'host', note = '192.168.30.10' },
]
links = [
    { from = 'Laptop', to = 'SW1', label = 'SSH' },
    { from = 'SW1', to = 'R1', label = 'VLAN 99' },
    { from = 'R1', to = 'SRV1', label = 'AAA, SCP' },
]
+++

A new switch or router has no password and no way to reach it over the network. This guide takes it from there to a device you can log in to securely, check, and back up.

The same commands work on both, with a few differences for switches.

**Exam topics:** 2.3, 4.1 and 4.2 in v2.0. 2.3, 2.8, 4.8, 5.3 and 5.8 in v1.1.

## Know which mode you're in

Every command belongs to a mode, and the prompt tells you which one you're in. If you get an "invalid input" error, check that you're in the right mode.

| Prompt | Mode | Get there with |
| --- | --- | --- |
| `R1>` | User: look at a few things | Log in |
| `R1#` | Privileged: look at everything, save, restart | `enable` |
| `R1(config)#` | Global configuration | `configure terminal` |
| `R1(config-if)#` | One interface | `interface g0/0` |
| `R1(config-line)#` | Console or remote logins | `line vty 0 4` |

`exit` goes back one level. `end` or `Ctrl+Z` goes straight back to `R1#`.

### Shortcuts that save time

- **`?`** lists what you can type next. `show ip ?` lists everything after `show ip`.
- **`Tab`** finishes a word. You can also shorten any word that's unique, so `sh ip int br` works.
- **`do`** runs a `show` command from inside configuration mode, such as `do show ip interface brief`.
- **`no`** in front of a command removes it.
- **`Ctrl+Shift+6`** stops a ping, a traceroute or a slow name lookup.

To see less output, add a filter: `show running-config | section interface` or `show ip route | include 192.168`.

## Name it and lock it

Connect with a console cable, then go to global configuration mode. Replace `CHANGE-ME` with your own password.

```text
hostname SW1
no ip domain lookup
enable secret CHANGE-ME
username netadmin privilege 15 secret CHANGE-ME
service password-encryption
banner motd # Authorised users only #
!
line console 0
 login local
 logging synchronous
 exec-timeout 10 0
```

| Line | Why |
| --- | --- |
| `no ip domain lookup` | Stops a typo from being treated as a name to look up |
| `enable secret` | Stored as a hash. Never use `enable password`, which isn't |
| `login local` | Asks for a username and password from the local list |
| `logging synchronous` | Stops log messages from landing in the middle of your typing |
| `exec-timeout 10 0` | Logs you out after 10 minutes |

`service password-encryption` only hides plain-text passwords from someone reading over your shoulder. It's easy to reverse, so use `secret` wherever you can.

## Give it an address

A router gets its addresses on its interfaces, as in [guide 2](@/blog/2026/ccna_subnetting.md). A Layer 2 switch doesn't need one to switch frames, but you need one to log in to it. It goes on a virtual interface:

```text
vlan 99
 name Management
!
interface vlan 99
 ip address 192.168.99.11 255.255.255.0
 no shutdown
!
ip default-gateway 192.168.99.1
```

The gateway is for the switch's own traffic, so that it can answer a laptop on another network. It has nothing to do with the PCs plugged in to it.

The interface stays down until VLAN 99 is in use on a port that's up. [Guide 5](@/blog/2026/ccna_vlans.md) covers that.

## Turn on SSH

SSH needs a hostname, a domain name, a key and a user. You already have the first and last.

```text
ip domain name lab.local
crypto key generate rsa modulus 2048
ip ssh version 2
!
line vty 0 15
 transport input ssh
 login local
 exec-timeout 10 0
```

`transport input ssh` is what turns Telnet off. Telnet sends everything as plain text, including your password.

From IOS XE 17.11.1a, `crypto key generate rsa` belongs at the `SW1#` prompt instead of in configuration mode. IOS XE 17.18 still takes it in configuration mode, but warns you that it's deprecated.

2048 bits is the shortest key those releases accept for SSH by default. Cisco now recommends at least 3072, and IOS XE 17.18.2 logs a warning for anything shorter.

Check it from the device, then from your laptop:

```text
SW1# show ip ssh
SSH Enabled - version 2.0

SW1# show ssh
```

```bash
ssh netadmin@192.168.99.11
```

Keep the console session open until that works. It's your way back in if you've locked yourself out.

**If you're building the lab in order,** the laptop can't connect until [guide 5](@/blog/2026/ccna_vlans.md), and SRV1 can't be reached until [guide 7](@/blog/2026/ccna_static_routes.md). Come back and test SSH then, and leave the next section and the SCP commands until after guide 7.

## Log in with a central server

Local usernames are fine for a few devices. With more, you want one place to add and remove people. That's AAA:

- **Authentication:** who are you?
- **Authorization:** what are you allowed to do?
- **Accounting:** what did you do, and when?

The router or switch is the **client**. It asks a server using one of two protocols.

| | TACACS+ | RADIUS |
| --- | --- | --- |
| Runs on | TCP 49 | UDP 1812 for logins, 1813 for accounting |
| Encrypts | The whole message body | Only the password |
| The three As | Kept separate | Authentication and authorization together |
| Often used for | Managing network devices | Letting people on to Wi-Fi, wired ports and VPNs |

This sets up both, tries TACACS+ first, then RADIUS, then the local username:

```text
aaa new-model
!
tacacs server TAC1
 address ipv4 192.168.30.10
 key CHANGE-ME
!
radius server RAD1
 address ipv4 192.168.30.10 auth-port 1812 acct-port 1813
 key CHANGE-ME
!
aaa authentication login default group tacacs+ group radius local
aaa authorization exec default group tacacs+ group radius local
```

**Know what `local` at the end does.** It's used only when no server answers. If a server answers and says no, the login fails, even if the local username is correct.

`aaa new-model` takes effect straight away. Every line except the console starts asking for a local username, and the `default` login list then covers the console too. Create the local user first, and don't close your session until you've logged in with a second one.

## Save your work

There are two copies of the configuration. The **running** one is in memory, and it's what you've been changing. The **startup** one is what loads after a restart.

```text
copy running-config startup-config
```

If you forget this, a power cut undoes everything since the last save.

## Copy files securely

TFTP and FTP send everything in the clear. SCP and SFTP run over SSH, and they're the two on the v2.0 list.

To back up the configuration from the device to a server:

```text
copy running-config scp://backup@192.168.30.10/r1-config.txt
```

IOS XE can do the same with `sftp:` in place of `scp:`, once `ip ssh source-interface` names the interface to use.

To let your laptop copy files to and from the device instead, turn on its own SCP server. It needs AAA to be on, and a user with privilege level 15:

```text
aaa new-model
aaa authentication login default local
aaa authorization exec default local
ip scp server enable
```

These two `aaa` lines replace the ones in the last section, so use this version only if you don't have a central server.

Before you load new software, check that there's room with `dir flash:`. After copying it, compare its checksum with the one on Cisco's download page:

```text
verify /md5 flash:new-image.bin
```

## Check what's plugged in

CDP and LLDP make each device announce itself to the one on the other end of the cable. They're the quickest way to find out whether a network diagram is right.

| | CDP | LLDP |
| --- | --- | --- |
| Made by | Cisco | An open standard |
| On by default on Cisco devices | Usually | Usually not. Turn it on with `lldp run` |
| Sent every | 60 seconds | 30 seconds |
| Forgotten after | 180 seconds | 120 seconds |

```text
SW1# show cdp neighbors
Device ID   Local Intrfce  Holdtme  Capability  Platform  Port ID
R1          Gig 0/1        142      R B         CISCO2911 Gig 0/0
SW2         Fas 0/24       155      S I         WS-C2960  Fas 0/24
```

Read a row as "my port `Gig 0/1` goes to R1's port `Gig 0/0`". **Local Intrfce** is this device, and **Port ID** is the other one.

For LLDP, the command is `show lldp neighbors`. The columns are nearly the same, and it finds other makers' devices too. To check a diagram, compare three things in each row: the device, your port and its port.

Add `detail` to see the neighbour's IP address and software version. For the same reason, turn it off on ports that face people you don't trust, with `no cdp enable`.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| `% Invalid input detected at '^' marker` | Wrong mode, or a typo where the `^` points |
| `% Incomplete command` | There's more to type. Add `?` to see what |
| SSH connection refused | No key generated, or `transport input` doesn't include `ssh` |
| `no matching key exchange method found` | The device's software is old, and your computer's SSH no longer trusts the methods it offers. Update the device if you can |
| SSH times out | No route to the device. On a switch, check `ip default-gateway` |
| The password is right but the login fails | `login` is set instead of `login local`, or the AAA server is refusing you |
| Everything disappeared after a restart | It was never saved |
| No CDP neighbours | The link is down, or CDP is off on one side |

## Practice lab

Set up a new switch until you can log in to it over the network.

{{ <lab id="first-setup" /> }}

## Test yourself

{{ <exam id="first-setup" /> }}

## Next

The switch now has a management VLAN. [Guide 5, VLANs and trunks](@/blog/2026/ccna_vlans.md), adds the rest.

## Sources

- Cisco: [using the command line](https://www.cisco.com/c/en/us/td/docs/ios/fundamentals/configuration/guide/TIPs_Conversion/cf_15_1s_book/cf_cli-basics.html), [SSH](https://www.cisco.com/c/en/us/support/docs/security-vpn/secure-shell-ssh/4145-ssh.html), [where the key command goes](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/security/a1/sec-a1-cr-book/sec-cr-c4.html), [the 2048-bit minimum](https://www.cisco.com/c/en/us/support/docs/field-notices/725/fn72511.html), [the 3072-bit warning](https://www.cisco.com/site/us/en/about/trust-center/resilient-infrastructure-ios-xe-security-warnings-reference.html), [the default login list](https://www.cisco.com/c/en/us/support/docs/security-vpn/terminal-access-controller-access-control-system-tacacs-/200606-aaa-authentication-login-default-local.html), [hardening a device](https://www.cisco.com/c/en/us/support/docs/ip/access-lists/13608-21.html), [SCP](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/sec-vpn/b-security-vpn/m_sec-usr-ssh-sec-copy-0.html), [SFTP](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9400/software/release/17-14/configuration_guide/sec/b_1714_sec_9400_cg/configuring_sftp.html), [CDP](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9500/software/release/17-17/configuration_guide/nmgmt/b_1717_nmgmt_9500_cg/configuring_the_cisco_discovery_protocol.html) and [LLDP](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9500/software/release/17-15/configuration_guide/int_hw/b_1715_int_and_hw_9500_cg/configuring_lldp__lldp_med__and_wired_location_service.html)
- OpenSSH: [connecting to older devices](https://www.openssh.com/legacy.html)
- Internet standards: [RFC 8907, TACACS+](https://www.rfc-editor.org/rfc/rfc8907.html), [RFC 2865, RADIUS](https://www.rfc-editor.org/rfc/rfc2865.html) and [RFC 2866, RADIUS accounting](https://www.rfc-editor.org/rfc/rfc2866.html)
