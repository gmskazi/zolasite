+++
title = 'CCNA 7 - Routing tables and static routes'
description = 'Read a routing table line by line, predict which route a packet takes, and add your own routes with a backup.'
date = '2026-12-28T06:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Routing']

[extra]
search_title = "Routing tables and floating static routes - CCNA 7"
keycap = 'routes'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Routing'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Router R1 reaches router R2 directly over 10.0.12.0/30, or through router R3 as a backup. Server SRV1 is behind R2.'
cols = 3
rows = 2
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = '3 VLANs' },
    { id = 'R2', x = 3, y = 1, kind = 'router', note = 'Servers' },
    { id = 'R3', x = 1, y = 2, kind = 'router', note = 'Backup path' },
    { id = 'SRV1', x = 3, y = 2, kind = 'host', note = '192.168.30.10' },
]
links = [
    { from = 'R1', to = 'R2', label = '10.0.12.0/30' },
    { from = 'R1', to = 'R3', label = '10.0.13.0/30' },
    { from = 'R3', to = 'R2', label = '10.0.23.0/30' },
    { from = 'R2', to = 'SRV1' },
]
+++

A router does one thing with every packet: it looks up the destination in its routing table and sends the packet to the next hop. If you can read that table, you can predict what any router will do.

**Exam topics:** 3.1, 3.2 and 3.4 in v2.0. 3.1, 3.2, 3.3 and 3.5 in v1.1.

## Read a routing table

```text
R1# show ip route
Gateway of last resort is 10.0.12.2 to network 0.0.0.0

S*    0.0.0.0/0 [1/0] via 10.0.12.2
C     10.0.12.0/30 is directly connected, Gi0/1
L     10.0.12.1/32 is directly connected, Gi0/1
C     192.168.10.0/24 is directly connected, Gi0/0.10
L     192.168.10.1/32 is directly connected, Gi0/0.10
O     192.168.30.0/24 [110/2] via 10.0.12.2, 00:12:41, Gi0/1
```

This one is shortened to fit. A real table spells out the interface names and adds a heading line above each group of routes.

Take the last line apart:

| Part | Meaning |
| --- | --- |
| `O` | Where the route came from: OSPF |
| `192.168.30.0/24` | The network it leads to |
| `110` | Administrative distance: how far to trust the source |
| `2` | Metric: how far away it is, according to OSPF |
| `via 10.0.12.2` | The next hop |
| `00:12:41` | How long ago it was learned |
| `Gi0/1` | The interface it leaves from |

The codes to know are `C` for a connected network, `L` for the router's own address, `S` for static, `O` for OSPF, `D` for EIGRP, `R` for RIP and `B` for BGP. A `*` marks the default route.

**Gateway of last resort** is where packets go when nothing else matches. If it says `is not set`, those packets are dropped.

## How the router chooses

There are three rules.

1. **Longest match.** The most specific route that covers the destination wins, wherever it came from.
2. **Lowest administrative distance.** This decides which source to believe when two of them offer the **same prefix and length**.
3. **Lowest metric.** This decides between two routes from the same source. If they tie, the router uses both.

Rules 2 and 3 decide which routes get into the table. Rule 1 decides which one a packet uses.

| Source | Administrative distance |
| --- | --- |
| Connected | 0 |
| Static | 1 |
| BGP, from another network | 20 |
| EIGRP | 90 |
| OSPF | 110 |
| RIP | 120 |
| BGP, from your own network | 200 |

### Try it

A router has these three routes. Where does a packet for `10.1.1.130` go?

| Route | Next hop |
| --- | --- |
| `O 10.1.0.0/16 [110/20]` | A |
| `S 10.1.1.0/24 [1/0]` | B |
| `O 10.1.1.128/25 [110/30]` | C |

It goes to **C**. All three cover the address, and `/25` is the longest. The static route's lower distance doesn't matter, because it's a different prefix.

## Add static routes

The pattern is always destination, mask, next hop. On R1:

```text
ip route 192.168.30.0 255.255.255.0 10.0.12.2
```

R2 needs a route back, or the replies have nowhere to go:

```text
ip route 192.168.10.0 255.255.255.0 10.0.12.1
ip route 192.168.20.0 255.255.255.0 10.0.12.1
ip route 192.168.99.0 255.255.255.0 10.0.12.1
```

There are four kinds, and only the numbers change.

| Kind | Covers | Example |
| --- | --- | --- |
| Network | One network | `ip route 192.168.30.0 255.255.255.0 10.0.12.2` |
| Host | One address | `ip route 192.168.30.10 255.255.255.255 10.0.12.2` |
| Default | Everything else | `ip route 0.0.0.0 0.0.0.0 10.0.12.2` |
| Floating | A backup | `ip route 192.168.30.0 255.255.255.0 10.0.13.2 200` |

### Floating routes

The `200` at the end of the last one is its administrative distance. While a better route to the same network exists, this one stays out of the table. When the better one goes, it appears.

R3 has to know the way to the servers too, and R2 needs a matching backup for the way home.

To back up a route from OSPF, the number has to be above 110. To back up another static route, it only has to be above 1.

A static route disappears when its exit interface goes down. If the link stays up but the router beyond it fails, nothing tells R1, and it keeps sending packets into a hole.

## The same in IPv6

Turn on IPv6 routing first. The rest is the same idea with prefix lengths instead of masks:

```text
ipv6 unicast-routing
!
ipv6 route 2001:db8:30::/64 2001:db8:12::2
ipv6 route ::/0 2001:db8:12::2
ipv6 route 2001:db8:30::10/128 2001:db8:12::2
```

R2 needs routes back here too:

```text
ipv6 route 2001:db8:10::/64 2001:db8:12::1
ipv6 route 2001:db8:20::/64 2001:db8:12::1
```

If the next hop is a link-local address, add the interface, because the same `fe80` address can exist on every link:

```text
ipv6 route ::/0 g0/1 fe80::2
```

Check it with `show ipv6 route static`.

## A gateway that doesn't fail

A PC has one default gateway. If that router dies, the PC is cut off, however many other routers there are. First hop redundancy protocols fix this: two routers share a **virtual IP address**, and PCs use that as their gateway.

Suppose R3 is also plugged in to VLAN 10. R1 gives up `.1` and takes `.2`, R3 takes `.3`, and they share `192.168.10.1`. The PCs don't need changing.

| | HSRP | VRRP |
| --- | --- | --- |
| Made by | Cisco | An open standard |
| The router doing the work | Active | Master |
| The one waiting | Standby | Backup |
| Highest priority wins, default | 100 | 100 |
| Takes over again after recovering | Only with `preempt` | Yes, by default |
| Virtual MAC address | `0000.0c07.acXX` (version 1) | `0000.5e00.01XX` |

`XX` is the group number in hexadecimal. In v2.0 you're asked to read the status, so this is the command to know:

```text
R1# show standby brief
             P indicates configured to preempt.
Interface  Grp Pri P State   Active  Standby       Virtual IP
Gi0/0.10   10  110 P Active  local   192.168.10.3  192.168.10.1
```

R1 is active, its priority is 110, and `local` means "this router". R3 is ready to take over. A router can also be in one of these states:

| HSRP state | Means |
| --- | --- |
| Init | HSRP isn't running, such as when the interface is down |
| Learn | It doesn't know the virtual address yet |
| Listen | It knows the address, but it's neither active nor standby |
| Speak | It's taking part in the election |

Learn and Speak should pass in seconds. With three routers, the third one stays in Listen.

VRRP has only Init, Backup and Master. The current standard calls the master the **active router**, but Cisco's output still says Master. The columns differ a little between versions:

```text
R1# show vrrp brief
Interface   Grp Pri Time  Own Pre State   Master addr   Group addr
Gi0/0.10    10  110 3570      Y   Master  192.168.10.2  192.168.10.1
```

**Master addr** is the router doing the work, and **Group addr** is the gateway that PCs use.

This is the configuration behind it, on R1:

```text
interface g0/0.10
 ip address 192.168.10.2 255.255.255.0
 standby 10 ip 192.168.10.1
 standby 10 priority 110
 standby 10 preempt
```

If **both** routers say they're active, they can't hear each other. Look for a problem between them at Layer 2, such as a VLAN missing from a trunk.

The rest of this series keeps R1 on `192.168.10.1` without HSRP.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| The route isn't in the table | The next hop can't be reached, the exit interface is down, or a better route exists |
| The route is there, but pings fail | No route back |
| Packets go the wrong way | A longer match somewhere. Check with `show ip route 192.168.30.10` |
| Traceroute shows the same two routers over and over | A loop: each one thinks the other is the way there |
| A backup route is always in use | Its distance is lower than the main route's |
| An IPv6 route is accepted but nothing is forwarded | `ipv6 unicast-routing` is missing |

`show ip route` followed by an address tells you exactly which route the router would use.

## Practice lab

Add a route in each direction, then a backup that only appears when the main link fails.

{{ <lab id="static-routes" /> }}

## Test yourself

{{ <exam id="static-routes" /> }}

## Next

Static routes are fine for a few networks. Beyond that, let the routers tell each other. That's [guide 8, OSPF in one area](@/blog/2026/ccna_ospf.md).

## Sources

- Cisco: [how a router chooses a route](https://www.cisco.com/c/en/us/support/docs/ip/enhanced-interior-gateway-routing-protocol-eigrp/8651-21.html), [administrative distance](https://www.cisco.com/c/en/us/support/docs/ip/border-gateway-protocol-bgp/15986-admin-distance.html), [next hops and floating routes](https://www.cisco.com/c/en/us/support/docs/dial-access/floating-static-route/118263-technote-nexthop-00.html), [IPv6 routes](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-13/configuration_guide/rtng/b_1713_rtng_9300_cg/configuring_ipv6_unicast_routing.html), [HSRP](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/ntw-servs/b-network-services/m_fhp-hsrp-0.html) and [VRRP](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipapp_fhrp/configuration/xe-16-12/fhp-xe-16-12-book/fhp-vrrp.html)
- Internet standards: [RFC 9568, VRRP](https://www.rfc-editor.org/rfc/rfc9568.html)
