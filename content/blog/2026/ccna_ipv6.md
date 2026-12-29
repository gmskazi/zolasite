+++
title = 'CCNA 3 - IPv6 addressing'
description = 'Read and shorten IPv6 addresses, tell the types apart, and see how a device gives itself an address without DHCP.'
date = '2026-12-28T06:40:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'IPv6']

[extra]
search_title = "IPv6 addressing, SLAAC and EUI-64 - CCNA 3"
keycap = 'IPv6'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Infrastructure'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'PC1 is on 2001:db8:10::/64 behind router R1. Server SRV1 is on 2001:db8:30::/64 behind router R2. The routers share 2001:db8:12::/64.'
cols = 3
rows = 2
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = 'fe80::1' },
    { id = 'R2', x = 3, y = 1, kind = 'router', note = 'fe80::2' },
    { id = 'PC1', x = 1, y = 2, kind = 'host', note = 'Makes its own' },
    { id = 'SRV1', x = 3, y = 2, kind = 'host', note = '2001:db8:30::10' },
]
links = [
    { from = 'R1', to = 'R2', label = '2001:db8:12::/64' },
    { from = 'R1', to = 'PC1', label = '2001:db8:10::/64' },
    { from = 'R2', to = 'SRV1' },
]
+++

IPv6 looks harder than IPv4 and is mostly simpler. Nearly every network is a `/64`, so there's little subnetting to do. What takes practice is reading the addresses and knowing which type you're looking at.

**Exam topics:** 1.4 in v2.0. 1.8 and 1.9 in v1.1.

## Shorten an address

An IPv6 address is 128 bits, written as eight groups of four hexadecimal digits. Two rules make it shorter:

1. **Drop leading zeros in each group.** `0db8` becomes `db8`, and `0000` becomes `0`.
2. **Replace one run of all-zero groups with `::`.** You can only do this once, or nobody could tell how long each gap was.

| Step | Address |
| --- | --- |
| Full | 2001:0db8:0010:0000:0000:0000:0000:0001 |
| No leading zeros | 2001:db8:10:0:0:0:0:1 |
| Zeros replaced | 2001:db8:10::1 |

Only drop zeros at the **start** of a group. `0010` becomes `10`, never `1`.

To go back, count the groups you can see and fill the gap with zeros until there are eight.

## Know the types by their first digits

There's no broadcast in IPv6. Multicast does that job, so only the devices that care have to listen.

| Type | Starts with | What it's for |
| --- | --- | --- |
| Global unicast | `2` or `3` (2000::/3) | Internet addresses |
| Unique local | `fc` or `fd` (fc00::/7) | Private, like 192.168. In practice, always `fd` |
| Link-local | `fe80` (fe80::/10) | This link only, never routed |
| Multicast | `ff` (ff00::/8) | A group of devices |
| Loopback | `::1` | The device itself |

Anycast and multicast are named on the v1.1 list, but not on v2.0's.

**Anycast** doesn't have its own range. It's an ordinary unicast address given to several devices, and routers deliver to the nearest one.

Every interface with IPv6 has a link-local address, even when it has nothing else. Routers use them as next hops, and OSPFv3 uses them to talk to its neighbours. The same one can exist on every link, so when you ping one you also have to say which interface to use.

### Multicast groups to remember

| Address | Who listens |
| --- | --- |
| ff02::1 | All devices on the link |
| ff02::2 | All routers on the link |
| ff02::5 and ff02::6 | OSPFv3 routers |
| ff02::1:ffxx:xxxx | Solicited-node. The last six digits come from the address being looked for |

## Choose a prefix length

| Prefix | Use it for |
| --- | --- |
| /48 | A whole site. Holds 65,536 networks of /64 |
| /56 | A small site. Holds 256 networks of /64 |
| /64 | Any network with PCs, phones or servers on it |
| /127 | A link between two routers |
| /128 | A single address, such as a loopback |

Use a `/64` for hosts even if there are only three of them. Devices can only build their own address when the network is a `/64`.

## Set it up on a router

The first line turns on IPv6 routing. Without it, the router can have addresses but won't forward IPv6 or tell PCs which network they're on. This goes on R1:

```text
ipv6 unicast-routing
!
interface g0/1
 ipv6 address 2001:db8:12::1/64
 ipv6 address fe80::1 link-local
 no shutdown
```

Setting the link-local address by hand is optional. It's worth doing on routers, because `fe80::1` is much easier to recognise in a routing table than one built from a MAC address.

R2 is the other end, and the gateway for the servers:

```text
ipv6 unicast-routing
!
interface g0/1
 ipv6 address 2001:db8:12::2/64
 ipv6 address fe80::2 link-local
 no shutdown
!
interface g0/0
 ipv6 address 2001:db8:30::1/64
 no shutdown
```

PC1's network gets its IPv6 address in [guide 5](@/blog/2026/ccna_vlans.md), along with the rest of R1's VLANs.

Then check R1:

```text
R1# show ipv6 interface brief
GigabitEthernet0/1     [up/up]
    FE80::1
    2001:DB8:12::1
```

You should see two addresses: one link-local, one global.

## How a PC gets an address

Neighbor Discovery replaces ARP, and also lets a PC find its router. It has four messages worth knowing.

| Message | Says |
| --- | --- |
| Router Solicitation (RS) | Is there a router here? |
| Router Advertisement (RA) | Yes, and this is the network prefix |
| Neighbor Solicitation (NS) | Who has this address? |
| Neighbor Advertisement (NA) | I do, and this is my MAC address |

The router's advertisement also tells the PC which of these methods to use.

| Method | Address from | DNS server from |
| --- | --- | --- |
| SLAAC | The PC makes its own, from the prefix | The RA, if the router includes it |
| SLAAC with stateless DHCPv6 | The PC makes its own | DHCPv6 |
| Stateful DHCPv6 | DHCPv6 | DHCPv6 |

In all three, the **default gateway comes from the RA**. DHCPv6 has no option for it, which is different from IPv4.

Before using an address, the PC sends a Neighbor Solicitation for it. If anyone answers, it's taken. This is called duplicate address detection.

## Modified EUI-64

This is one way to turn a 48-bit MAC address into the 64-bit second half of an IPv6 address. Take the MAC address `001a.2b3c.4d5e`:

1. **Split it in half** and put `fffe` in the middle: `001a:2bff:fe3c:4d5e`.
2. **Flip the seventh bit** of the first byte. `00` becomes `02`: `021a:2bff:fe3c:4d5e`.

On the network `2001:db8:10::/64`, that gives `2001:db8:10:0:21a:2bff:fe3c:4d5e`.

The quick way to flip the bit is to look at the second digit and add 2 or take away 2: 0 and 2 swap, 4 and 6 swap, 8 and a swap, c and e swap. So a MAC address starting `02` becomes `00`.

A router does it for you with this command:

```text
interface g0/1
 ipv6 address 2001:db8:12::/64 eui-64
```

An address with `ff:fe` in the middle of its second half was almost certainly made this way. Windows and Apple devices don't do this by default, so that they can't be tracked by their MAC address.

## When it doesn't work

| What you see | Check |
| --- | --- |
| The PC only has an `fe80` address | Is `ipv6 unicast-routing` on, and is the router's interface up? |
| The PC has an address but can't leave its network | Does it have a default gateway? It should be the router's `fe80` address |
| The PC won't make its own address | Is the router's prefix a `/64`? |
| Two routers can't ping each other's global address | Same prefix and length on both ends? |
| Pinging an `fe80` address asks for an interface | That's normal. Type the full name, such as `GigabitEthernet0/1` |

These are the commands to run on the router:

| Command to run | Shows |
| --- | --- |
| `show ipv6 interface g0/1` | Every address on it, the multicast groups it joined, and any duplicate |
| `show ipv6 neighbors` | IPv6's version of the ARP table |
| `show ipv6 route` | The IPv6 routing table |

## Practice lab

Set up both routers from the examples above, and check what the PC does.

{{ <lab id="ipv6" /> }}

## Test yourself

{{ <exam id="ipv6" /> }}

## Next

You've now seen a few router commands. [Guide 4, first setup on a Cisco device](@/blog/2026/ccna_first_setup.md), goes back to the beginning: getting in, securing it, and saving your work.

## Sources

- Cisco: [IPv6 addresses on IOS XE](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/ip-addressing/b-ip-addressing/m_ip6-add-basic-conn-xe.html)
- Internet standards: [RFC 4291, address types and EUI-64](https://www.rfc-editor.org/rfc/rfc4291.html), [RFC 5952, how to write an address](https://www.rfc-editor.org/rfc/rfc5952.html), [RFC 4861, Neighbor Discovery](https://www.rfc-editor.org/rfc/rfc4861.html), [RFC 4862, SLAAC](https://www.rfc-editor.org/rfc/rfc4862.html), [RFC 4193, unique local addresses](https://www.rfc-editor.org/rfc/rfc4193.html), [RFC 6164, /127 links](https://www.rfc-editor.org/rfc/rfc6164.html) and [RFC 7421, why a network is a /64](https://www.rfc-editor.org/rfc/rfc7421.html)
- Microsoft and Apple: [random addresses in Windows](https://learn.microsoft.com/en-us/powershell/module/nettcpip/set-netipv6protocol) and [IPv6 on Apple devices](https://support.apple.com/guide/security/ipv6-security-seccb625dcd9/web)
