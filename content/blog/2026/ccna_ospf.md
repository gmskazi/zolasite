+++
title = 'CCNA 8 - OSPF in one area'
description = 'Get two routers sharing routes, understand who becomes the DR, and fix the reasons neighbours don’t connect.'
date = '2026-12-28T06:15:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Routing', 'OSPF']

[extra]
search_title = "Single-area OSPF configuration - CCNA 8"
keycap = 'OSPF'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Routing'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Routers R1 and R2 are OSPF neighbours in area 0. R1 announces VLANs 10, 20 and 99. R2 announces the server network.'
cols = 3
rows = 2
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = 'ID 1.1.1.1' },
    { id = 'R2', x = 3, y = 1, kind = 'router', note = 'ID 2.2.2.2' },
    { id = 'SW1', x = 1, y = 2, kind = 'switch', note = '3 VLANs' },
    { id = 'SRV1', x = 3, y = 2, kind = 'host', note = '192.168.30.10' },
]
links = [
    { from = 'R1', to = 'R2', label = 'Area 0' },
    { from = 'R1', to = 'SW1', label = 'Passive' },
    { from = 'R2', to = 'SRV1', label = 'Passive' },
]
+++

With static routes, you tell every router about every network. With OSPF, each router announces the networks it's connected to, and they all work out the best paths for themselves. When a link fails, they do it again.

**Exam topics:** 3.3 in v2.0. 3.4 in v1.1. OSPFv3 for IPv6 is new in v2.0.

## How it works

1. **Find neighbours.** Routers send hello messages out of each OSPF interface. If two agree on the settings, they become neighbours.
2. **Share a map.** Each one describes its own links, and passes on what it hears. Every router in the area ends up with the same database.
3. **Work out the paths.** Each router runs the same calculation on that database, with itself at the centre, and puts the cheapest routes in its table.

An **area** is a group of routers that share one database. The CCNA only covers a single area, and it's normally area 0.

## Set it up

Remove the static routes from the last guide first. They have a lower administrative distance, so they'd hide the ones from OSPF.

```text
router ospf 1
 router-id 1.1.1.1
 network 10.0.12.0 0.0.0.3 area 0
 network 192.168.10.0 0.0.0.255 area 0
 network 192.168.20.0 0.0.0.255 area 0
 network 192.168.99.0 0.0.0.255 area 0
 passive-interface default
 no passive-interface g0/1
```

And on R2:

```text
router ospf 1
 router-id 2.2.2.2
 network 10.0.12.0 0.0.0.3 area 0
 network 192.168.30.0 0.0.0.255 area 0
 passive-interface g0/0
```

- **`router ospf 1`**: the number is a process ID that only matters on this router. It doesn't have to match its neighbour's.
- **`network`** doesn't announce a network directly. It turns OSPF on for every interface whose address matches, and OSPF then announces that interface's network.
- **`passive-interface`** still announces the network but sends no hellos there. Use it wherever there are only PCs or servers.

You can also turn it on from the interface, which is easier to read later:

```text
interface g0/1
 ip ospf 1 area 0
```

### Wildcard masks

OSPF uses a wildcard mask, which is the normal mask turned inside out. A 0 bit means "must match" and a 1 bit means "anything". Subtract each octet from 255.

| Prefix | Mask | Wildcard |
| --- | --- | --- |
| /24 | 255.255.255.0 | 0.0.0.255 |
| /27 | 255.255.255.224 | 0.0.0.31 |
| /30 | 255.255.255.252 | 0.0.0.3 |
| /32 | 255.255.255.255 | 0.0.0.0 |

## Give each router an ID

The router ID looks like an IP address, but it's just a name. It has to be unique. The router chooses it in this order:

1. The one you set with `router-id`.
2. The highest address on a loopback interface.
3. The highest address on any other interface that's up.

Always set it. If you change it later, older software keeps the old one until you run `clear ip ospf process`. From IOS XE 17.13.1a, the new one is used straight away. Either way, every neighbour drops for a moment.

## Check it

Start with the neighbours. If they're missing, nothing else matters yet.

```text
R1# show ip ospf neighbor
Neighbor ID  Pri  State     Dead Time  Address    Interface
2.2.2.2        1  FULL/DR   00:00:36   10.0.12.2  Gi0/1
```

`FULL` means they've finished sharing. The part after the slash is the **neighbour's** role, not yours.

| Command to run | Shows |
| --- | --- |
| `show ip route ospf` | The routes OSPF put in the table |
| `show ip ospf interface brief` | Which interfaces run OSPF, their cost, and how many neighbours |
| `show ip ospf interface g0/1` | Timers, network type, DR and BDR |
| `show ip protocols` | Router ID, networks and passive interfaces |

## What the neighbours have to agree on

If two routers won't become neighbours, go through this list.

| Setting | Has to match? |
| --- | --- |
| Area number | Yes |
| Area type, such as stub | Yes |
| Authentication, if it's used | Yes |
| Network and mask | Yes, except the mask on point-to-point links |
| Hello and dead timers | Yes. 10 and 40 seconds by default on Ethernet |
| Router ID | Has to be **different** |
| MTU | Yes, or they get stuck part way |
| Network type | Should. They can look connected but be missing routes |
| Process ID | No |

They go through several states on the way to `FULL`. Where they stop is a clue.

| Stuck in | Likely cause |
| --- | --- |
| Nothing listed | Different area, timers or network, a passive interface, or an ACL blocking OSPF |
| `INIT` | You hear them, but they don't hear you |
| `2-WAY` | Normal, if neither of you is the DR or BDR |
| `EXSTART` or `EXCHANGE` | The MTU doesn't match |
| `FULL` | Working |

## DR and BDR

On an Ethernet network, OSPF assumes there could be many routers. To avoid every pair of them swapping databases, they elect a **designated router** (DR) and a backup (BDR), and everyone shares with those two.

1. The highest interface priority wins. The default is 1, and 0 means "never".
2. If that ties, the highest router ID wins.

The election **doesn't run again** when a better router turns up. The DR keeps its job until it fails or restarts, so the router you expect to be the DR may not be.

To change the priority on an interface:

```text
interface g0/1
 ip ospf priority 100
```

### Skip it between two routers

A link between two routers doesn't need a DR. Set both ends to point-to-point, and they connect a little faster:

```text
interface g0/1
 ip ospf network point-to-point
```

The state then shows as `FULL/  -`, because there's no DR.

## Cost

Each interface has a cost, and the best path has the lowest total. The formula is a reference speed divided by the interface's speed. The usual default reference is 100 Mbps.

| Speed | Default cost | With a 100 Gbps reference |
| --- | --- | --- |
| 100 Mbps | 1 | 1000 |
| 1 Gbps | 1 | 100 |
| 10 Gbps | 1 | 10 |

By default, anything from 100 Mbps up costs 1, so OSPF can't tell a fast link from a slow one. Raise the reference on **every** router:

```text
router ospf 1
 auto-cost reference-bandwidth 100000
```

To prefer one link over another, set its cost by hand with `ip ospf cost 50` on the interface.

## Share the default route

If R2 is the way to the internet and has a default route, it can pass that on:

```text
ip route 0.0.0.0 0.0.0.0 203.0.113.1
!
router ospf 1
 default-information originate
```

R2 only announces it while the route is in its own table. In this lab that needs `g0/2`, which you set up in [guide 9](@/blog/2026/ccna_dhcp_dns_nat.md). After that, R1 shows it as `O*E2 0.0.0.0/0`.

## OSPFv3 for IPv6

The ideas are the same: neighbours, areas, costs, DR and BDR. Three things are different.

- It's turned on from the interface. There's no `network` command.
- Neighbours talk using their `fe80` addresses.
- The router ID still looks like an IPv4 address. If the router has no IPv4 addresses, you have to set it, or OSPFv3 won't start.

Remove the IPv6 static routes first. Then, on R1:

```text
ipv6 unicast-routing
!
ipv6 router ospf 1
 router-id 1.1.1.1
 passive-interface g0/0.10
 passive-interface g0/0.20
!
interface g0/1
 ipv6 ospf 1 area 0
!
interface g0/0.10
 ipv6 ospf 1 area 0
!
interface g0/0.20
 ipv6 ospf 1 area 0
```

Do the same on R2 with router ID `2.2.2.2`, for `g0/1` and `g0/0`. Make `g0/0` the passive one.

Check it with `show ipv6 ospf neighbor` and `show ipv6 route ospf`.

IOS XE also has a newer way to write it, which can handle IPv4 and IPv6 together. Know both by sight:

```text
router ospfv3 1
 router-id 1.1.1.1
 address-family ipv6 unicast
!
interface g0/1
 ospfv3 1 ipv6 area 0
```

## Practice lab

Bring up a neighbour, find the route it sent, then change the link type.

{{ <lab id="ospf" /> }}

## Test yourself

{{ <exam id="ospf" /> }}

## Next

The network now routes itself. [Guide 9, DHCP, DNS and NAT](@/blog/2026/ccna_dhcp_dns_nat.md), makes it useful to the people on it.

## Sources

- Cisco: [OSPF on IOS XE](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/ip-routing/b-ip-routing/m_iro-cfg-0.html), [the OSPF commands](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/iproute_ospf/command/iro-cr-book/ospf-i1.html), [neighbour states](https://www.cisco.com/c/en/us/support/docs/ip/open-shortest-path-first-ospf/13685-13.html), [neighbour problems](https://www.cisco.com/c/en/us/support/docs/ip/open-shortest-path-first-ospf/13699-29.html), [missing routes](https://www.cisco.com/c/en/us/support/docs/ip/open-shortest-path-first-ospf/7112-26.html) and [OSPFv3](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/ip-routing/b-ip-routing/m_ip6-route-ospfv3-xe.html)
- Internet standards: [RFC 2328, OSPF](https://www.rfc-editor.org/rfc/rfc2328.html) and [RFC 5340, OSPF for IPv6](https://www.rfc-editor.org/rfc/rfc5340.html)
