+++
title = 'CCNA 17 - NTP, syslog and SNMP'
description = 'Give every device the right time, read a syslog message and its severity, and let monitoring software watch your network.'
date = '2026-12-28T05:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Monitoring', 'Troubleshooting']

[extra]
search_title = "NTP, syslog severity levels and SNMP - CCNA 17"
keycap = 'logs'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Operations'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'SW1 gets its time from R1. R1 gets its time from SRV1, through R2. SRV1 also collects log messages and SNMP traps.'
cols = 3
rows = 2
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = 'Stratum 2' },
    { id = 'R2', x = 3, y = 1, kind = 'router' },
    { id = 'SW1', x = 1, y = 2, kind = 'switch', note = 'Stratum 3' },
    { id = 'SRV1', x = 3, y = 2, kind = 'host', note = 'Stratum 1' },
]
links = [
    { from = 'R1', to = 'R2' },
    { from = 'R1', to = 'SW1' },
    { from = 'R2', to = 'SRV1' },
]
+++

When something breaks at 3 in the morning, you want three things: a log of what happened, clocks that agree on when, and a system that noticed. Those are syslog, NTP and SNMP.

**Exam topics:** 5.4 and 5.6 in v2.0. 4.2, 4.4 and 4.5 in v1.1. NTP is only on the v1.1 list, but logs are hard to use without it.

## NTP: the right time

NTP copies the time from one device to another, over **UDP port 123**. Without it, every device has its own idea of the time, and you can't line up their logs. Certificates also fail when a clock is badly wrong.

**Stratum** is how far a device is from a real clock, such as an atomic clock or GPS receiver.

| Stratum | What it is |
| --- | --- |
| 0 | The real clock itself. It isn't on the network |
| 1 | A server with that clock attached |
| 2, 3 and so on | Each step further away adds one |
| 16 | Not synchronised |

A lower stratum is closer to the source.

### Set it up

R1 gets the time from a server, and SW1 gets it from R1.

```text
! On R1
ntp server 192.168.30.10
clock timezone AEST 10
!
! On SW1
ntp server 192.168.99.1
clock timezone AEST 10
```

A router that gets its time with `ntp server` also gives it to anyone who asks. That makes R1 a client and a server at once.

NTP always sends UTC. The time zone only changes what's shown on this device, so set it on each one.

If there's no server to ask, a router can use its own clock and act as the source:

```text
ntp master 5
```

Use a fairly high stratum, so that devices prefer a real server when there is one. Point important devices at more than one server, and add `prefer` to the best.

### Check it

```text
R1# show ntp associations
  address         ref clock       st   when  poll  reach  delay   offset   disp
*~192.168.30.10   .GPS.           1    12    64    377    1.000   0.500    1.204
 * sys.peer, # selected, + candidate, - outlyer, x falseticker, ~ configured

R1# show ntp status
Clock is synchronized, stratum 2, reference is 192.168.30.10
```

| Look at | It means |
| --- | --- |
| `*` | This is the server in use |
| `~` | You configured it |
| `st` | The server's stratum. R1 is one more than this |
| `reach` | The last eight tries. `377` means all of them worked, and `0` means none did |

In `show clock`, a `*` at the start means the time can't be trusted. A `.` means it was synchronised once, but not now. A new device can take several minutes to trust a server, so wait before you change anything.

`clock set` sets the time by hand, from privileged EXEC mode. `ntp server` replaces it later.

## Syslog: what happened

A device writes a message whenever something changes. Learn to take one apart:

```text
Dec 28 09:14:02.118: %LINEPROTO-5-UPDOWN: Line protocol on Interface
GigabitEthernet0/1, changed state to down
```

| Part | Here | What it is |
| --- | --- | --- |
| Time | `Dec 28 09:14:02.118` | When it happened. A `*` in front means the clock wasn't set |
| Facility | `LINEPROTO` | Which part of the device it's about |
| Severity | `5` | How serious it is |
| Mnemonic | `UPDOWN` | A short code for this message |
| Description | `Line protocol on…` | What happened |

### Severity levels

| Number | Name | Example |
| --- | --- | --- |
| 0 | Emergency | The system can't be used |
| 1 | Alert | Act immediately |
| 2 | Critical | A serious fault |
| 3 | Error | An interface went down or came up: `%LINK-3-UPDOWN` |
| 4 | Warning | A port was turned off to protect the network |
| 5 | Notification | Normal, but worth knowing: `%SYS-5-CONFIG_I` |
| 6 | Informational | An access list matched something |
| 7 | Debugging | Output from a `debug` command |

**Lower is more serious.** One way to remember the order is "every awesome Cisco engineer will need ice cream daily".

Setting a level means that level **and everything more serious**. `logging trap 4` sends 0, 1, 2, 3 and 4.

### Where messages go

| Place | Command | Notes |
| --- | --- | --- |
| Console | `logging console` | On by default. It can slow a busy router |
| SSH and Telnet sessions | `logging monitor`, then `terminal monitor` in each session | You see nothing until you type the second one |
| Memory | `logging buffered` | Read it with `show logging`. It's lost when the device restarts |
| A server | `logging host` | Uses UDP 514. It's still there after a restart |

```text
service timestamps log datetime msec localtime show-timezone
logging host 192.168.30.10
logging trap notifications
logging buffered 16384
```

You can use the name or the number, so `logging trap 5` is the same.

### Two meanings of facility

In a message, the facility is the part of the device, such as `OSPF` or `SYS`. On a syslog **server**, a facility is a label for sorting messages by where they came from. Cisco devices send theirs as `local7`, and `logging facility` changes that.

## SNMP: watching the network

Syslog tells you what a device decided to say. SNMP lets a server **ask**: how busy is this link, how hot is that switch, how many errors since yesterday?

| Part | What it is |
| --- | --- |
| Manager | The monitoring server. Also called an NMS |
| Agent | The software on the router or switch that answers |
| OID | The number of one value, such as `1.3.6.1.2.1.1.5.0` for the device's name |
| MIB | The list that says what each OID means |

| Message | From | What it does |
| --- | --- | --- |
| Get, GetNext, GetBulk | Manager | Asks for one value, the next one, or many |
| Set | Manager | Changes a value |
| Response | Agent | Answers |
| Trap | Agent | Reports a problem, once. No reply |
| Inform | Agent | Reports a problem, and tries a few more times if the manager doesn't confirm |

The agent listens on **UDP 161**. Traps and informs go to the manager on **UDP 162**.

### Three versions

| Version | How it checks who's asking | Encrypts? |
| --- | --- | --- |
| 1 | A community string, sent as plain text | No |
| 2c | The same. Adds GetBulk and informs | No |
| 3 | A username, with optional password and encryption | Optional |

Version 3 has three levels:

| Level | In a command | Checks the password | Encrypts |
| --- | --- | --- | --- |
| noAuthNoPriv | `noauth` | No | No |
| authNoPriv | `auth` | Yes | No |
| authPriv | `priv` | Yes | Yes |

### Set it up

Version 2c, read-only, and only from the monitoring server:

```text
access-list 10 permit host 192.168.30.10
snmp-server community LabReadOnly ro 10
snmp-server enable traps
snmp-server host 192.168.30.10 version 2c LabReadOnly
```

`ro` is read-only. `rw` lets the manager change settings with a password that's sent as plain text, so avoid it. From IOS XE 26.1.1, Catalyst 9000 switches [refuse new version 1 and 2c settings](https://www.cisco.com/c/en/us/products/collateral/networking/switches/catalyst-9000-switches/c9000-ios-xe-resilient-infra-pb.html) unless you turn on `system mode insecure`.

Version 3, with a password and encryption:

```text
snmp-server group NMS v3 priv
snmp-server user monitor NMS v3 auth sha MadeUpAuth1 priv aes 128 MadeUpPriv1
snmp-server host 192.168.30.10 version 3 priv monitor
```

On most versions, SNMPv3 users with a password don't appear in `show running-config`. Use `show snmp user`.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| Log times are years wrong | The clock was never set. Check `show ntp status` |
| Log times are exactly some hours out | The time zone is missing, or timestamps don't use `localtime` |
| `reach` stays at 0 | No route to the server, or UDP 123 is blocked |
| You see no messages over SSH | You haven't typed `terminal monitor` |
| The server gets some messages, but not others | `logging trap` is set to a more serious level |
| Monitoring gets no answer | A wrong community string, or an ACL that doesn't list the server |

## Practice lab

{{ <lab id="monitoring" /> }}

## Test yourself

{{ <exam id="monitoring" /> }}

## Next

[Guide 18, QoS, TFTP and FTP](@/blog/2026/ccna_qos.md), covers what happens when a link is full. It's only for v1.1, so for v2.0 go on to [guide 19](@/blog/2026/ccna_controllers_apis.md).

## Sources

- Cisco: [NTP](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/syst-mgmt/b-system-management/m_bsm-time-calendar-set.html), [the NTP commands](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/bsm/command/bsm-cr-book/bsm-cr-n1.html), [system messages](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-15/configuration_guide/sys_mgmt/b_1715_sys_mgmt_9300_cg/configuring_system_message_logs.html), [SNMP](https://www.cisco.com/c/en/us/td/docs/switches/lan/c9000/mgmt/management-configuration-guide/snmp-configuration.html) and [what IOS XE 26.1.1 stops accepting](https://www.cisco.com/c/en/us/products/collateral/networking/switches/catalyst-9000-switches/c9000-ios-xe-resilient-infra-pb.html)
- Internet standards: [RFC 5905, NTP](https://www.rfc-editor.org/rfc/rfc5905.html), [RFC 5424, syslog](https://www.rfc-editor.org/rfc/rfc5424.html), [RFC 5426, syslog over UDP](https://www.rfc-editor.org/rfc/rfc5426.html) and [RFC 3416, SNMP](https://www.rfc-editor.org/rfc/rfc3416.html)
