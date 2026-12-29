+++
title = 'CCNA 2 - IPv4 subnetting'
description = 'Find the network, broadcast and usable addresses for any mask with one short method, then split a block to fit.'
date = '2026-12-28T06:45:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Subnetting']

[extra]
search_title = "How to subnet IPv4, with practice - CCNA 2"
keycap = 'subnets'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Infrastructure'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Router R1 connects to three networks of different sizes, a slash 25, a slash 26 and a slash 27, and to router R2 over a slash 30.'
cols = 3
rows = 2
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router' },
    { id = 'R2', x = 3, y = 1, kind = 'router' },
    { id = 'Staff', x = 1, y = 2, kind = 'host', note = '100 hosts, /25' },
    { id = 'Guests', x = 2, y = 2, kind = 'host', note = '50 hosts, /26' },
    { id = 'Phones', x = 3, y = 2, kind = 'host', note = '25 hosts, /27' },
]
links = [
    { from = 'R1', to = 'R2', label = '/30' },
    { from = 'R1', to = 'Staff' },
    { from = 'R1', to = 'Guests' },
    { from = 'R1', to = 'Phones' },
]
+++

Subnetting is splitting one block of addresses into smaller networks.

There are lots of ways to do it. This guide teaches one, the block size method.

**Exam topics:** 1.3 and 1.6 in v2.0. 1.6, 1.7 and 1.10 in v1.1.

## What the mask does

An IPv4 address is 32 bits. The mask says how many of them name the network. The rest name a host on it.

`192.168.10.77/24` has 24 network bits, so the network is `192.168.10.0`, and the last 8 bits are free for hosts. `/24` and `255.255.255.0` are the same mask written two ways.

Two addresses in each network can't go on a host:

- the **network address**, where every host bit is 0,
- the **broadcast address**, where every host bit is 1.

So a network with `h` host bits has `2^h − 2` usable addresses.

## Learn this table

Everything else comes from it. You can rebuild it in a minute: each mask adds the next value from 128, 64, 32, 16, 8, 4, 2, 1, and each block is half the one before.

| Prefix | Last octet of mask | Block size | Usable hosts |
| --- | --- | --- | --- |
| /24 | 0 | 256 | 254 |
| /25 | 128 | 128 | 126 |
| /26 | 192 | 64 | 62 |
| /27 | 224 | 32 | 30 |
| /28 | 240 | 16 | 14 |
| /29 | 248 | 8 | 6 |
| /30 | 252 | 4 | 2 |
| /31 | 254 | 2 | 2, on point-to-point links only |
| /32 | 255 | 1 | 1, a single host |

A `/31` breaks the "minus 2" rule. A link between two routers has nobody else to broadcast to, so both addresses can be used.

## The block size method

Take `192.168.10.77/27`.

1. **Find the block size.** `/27` is `224`, and 256 − 224 = **32**.
2. **Count up in blocks until you pass the address.** 0, 32, 64, 96. The address ends in 77, so it's in the block that starts at **64**.
3. **The network address is the start of that block**: `192.168.10.64`.
4. **The broadcast address is one less than the next block**: `192.168.10.95`.
5. **Hosts are everything between**: `192.168.10.65` to `192.168.10.94`.

### When the mask ends earlier

The method is the same for shorter prefixes. You just work in a different octet.

Take `10.20.133.7/20`. The mask is `255.255.240.0`, so the third octet is the one to work in, and the block size is 256 − 240 = **16**.

Count up in 16s: 112, 128, 144. The third octet is 133, so the block starts at 128.

| | Address |
| --- | --- |
| Network | 10.20.128.0 |
| First host | 10.20.128.1 |
| Last host | 10.20.143.254 |
| Broadcast | 10.20.143.255 |

## Split a block to fit

Networks don't have to be the same size. Giving each one a mask that fits is called VLSM, for variable length subnet masking.

Say you have `192.168.50.0/24`, and need room for 100 staff, 50 guests, 25 phones and two router links. **Start with the biggest**, and give each one the smallest block that holds it.

| Need | Smallest fit | Network | Broadcast |
| --- | --- | --- | --- |
| 100 hosts | /25, 126 usable | 192.168.50.0 | 192.168.50.127 |
| 50 hosts | /26, 62 usable | 192.168.50.128 | 192.168.50.191 |
| 25 hosts | /27, 30 usable | 192.168.50.192 | 192.168.50.223 |
| Link 1 | /30, 2 usable | 192.168.50.224 | 192.168.50.227 |
| Link 2 | /30, 2 usable | 192.168.50.228 | 192.168.50.231 |

Starting with the biggest keeps every network on a valid boundary. If you start with the small ones, a `/25` can only begin at 0 or 128, and you may have used both.

Remember that the router's own address counts as a host. A `/27` has room for 30 devices, but one of them is the gateway.

## Private and special ranges

Know these by sight.

| Range | Used for |
| --- | --- |
| 10.0.0.0/8 | Private |
| 172.16.0.0/12 | Private, `172.16.x.x` to `172.31.x.x` |
| 192.168.0.0/16 | Private |
| 169.254.0.0/16 | Self-assigned when DHCP fails |
| 127.0.0.0/8 | Loopback, the device itself |
| 224.0.0.0/4 | Multicast |

Private addresses aren't routed on the internet. They need NAT to get there, which is in [guide 9](@/blog/2026/ccna_dhcp_dns_nat.md).

## Put an address on a router

Router interfaces are shut down by default, so don't leave out the last line. This is the R1 side of the link to R2:

```text
interface g0/1
 description Link to R2
 ip address 10.0.12.1 255.255.255.252
 no shutdown
```

R2 needs the other end of that link, and an address for the server network:

```text
interface g0/1
 description Link to R1
 ip address 10.0.12.2 255.255.255.252
 no shutdown
!
interface g0/0
 description Servers
 ip address 192.168.30.1 255.255.255.0
 no shutdown
```

Then check R1:

```text
R1# show ip interface brief
Interface          IP-Address OK? Method Status      Protocol
GigabitEthernet0/0 unassigned YES unset  administratively down down
GigabitEthernet0/1 10.0.12.1  YES manual up          up
```

You want `up` in both columns. `administratively down` means it still needs `no shutdown`. Here that's `g0/0`, which you set up in [guide 5](@/blog/2026/ccna_vlans.md).

## Check the client

Cisco's topics list all three systems, so know where to find these settings on each.

| System | Address and mask | Gateway |
| --- | --- | --- |
| Windows | `ipconfig /all` | `ipconfig /all` |
| macOS | `ifconfig en0` | `route -n get default` |
| Linux | `ip addr` | `ip route` |

macOS shows the mask in hexadecimal, so `/24` appears as `0xffffff00`.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| The router says `Bad mask /27 for address 192.168.10.96` | That's a network or broadcast address, not a host |
| The router says the network `overlaps with` another interface | Two interfaces have addresses in the same range |
| Local devices work, but nothing beyond the gateway does | Wrong gateway, or a gateway outside the PC's own network |
| Some devices on the same network can't be reached | One of them has the wrong mask |
| The address starts with `169.254` | The PC asked for an address and no DHCP server answered |
| The connection comes and goes | Two devices have the same address |

A wrong mask is easy to miss, because half the network still works. A PC with a `/25` on a `/24` network thinks the other half is somewhere else, and sends that traffic to the gateway. The gateway can pass it back, so it can seem fine until the gateway is down, or is in the other half itself.

## Practice lab

Put addresses on a simulated router's interfaces.

{{ <lab id="subnetting" /> }}

## Test yourself

{{ <exam id="subnetting" /> }}

## Next

IPv6 has far more addresses and much less arithmetic. That's [guide 3, IPv6 addressing](@/blog/2026/ccna_ipv6.md).

## Sources

- Cisco: [IP addresses and subnets](https://www.cisco.com/c/en/us/support/docs/ip/routing-information-protocol-rip/13788-3.html)
- Internet standards: [RFC 1918, private addresses](https://www.rfc-editor.org/rfc/rfc1918.html), [RFC 3021, /31 links](https://www.rfc-editor.org/rfc/rfc3021.html), [RFC 3927, 169.254 addresses](https://www.rfc-editor.org/rfc/rfc3927.html) and [RFC 4632, prefix lengths](https://www.rfc-editor.org/rfc/rfc4632.html)
