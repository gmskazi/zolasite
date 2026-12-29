+++
title = 'CCNA 6 - Spanning tree and EtherChannel'
description = 'Work out which port gets blocked and why, protect the ports people plug in to, and bundle links so none go to waste.'
date = '2026-12-28T06:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Switching', 'Spanning tree']

[extra]
search_title = "Spanning tree protocol and EtherChannel - CCNA 6"
keycap = 'STP'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Switching'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Switches SW1, SW2 and SW3 are connected in a triangle. SW1 is the root. The link between SW2 and SW3 is blocked at the SW3 end.'
cols = 3
rows = 2
nodes = [
    { id = 'SW1', x = 2, y = 1, kind = 'switch', note = 'Root bridge' },
    { id = 'SW2', x = 1, y = 2, kind = 'switch', note = 'Secondary' },
    { id = 'SW3', x = 3, y = 2, kind = 'switch', note = 'Default' },
]
links = [
    { from = 'SW1', to = 'SW2', label = 'Forwarding' },
    { from = 'SW1', to = 'SW3', label = 'Forwarding' },
    { from = 'SW2', to = 'SW3', label = 'Blocked', blocked = true },
]
+++

Two cables between switches are safer than one, until a broadcast goes round them forever. Spanning tree lets you have the spare cable without the loop, by blocking one port until it's needed.

EtherChannel solves the other half of the problem: it makes several cables act as one, so none of them sit idle.

**Exam topics:** 2.1 and 2.5 in v2.0. 2.4 and 2.5 in v1.1. In v2.0 you're asked to configure spanning tree, not only read its output.

## Why a loop is so bad

An IP packet has a TTL, so a routing loop ends by itself. An Ethernet frame doesn't. A broadcast in a loop is copied again on every pass, and within seconds:

- the links are full,
- every switch is busy,
- the MAC address table keeps changing, because the same address turns up on different ports.

This is a broadcast storm, and it takes down the whole VLAN.

## How it picks what to block

Cisco switches run a separate spanning tree for each VLAN. The current version is **Rapid PVST+**. For each VLAN, the switches agree on four things in order.

1. **One root bridge.** The switch with the lowest bridge ID wins. The ID is the priority followed by the MAC address, so the MAC address only settles a tie.
2. **One root port on every other switch.** It's the port with the cheapest path to the root.
3. **One designated port on every link.** It belongs to the switch with the cheapest path to the root. Every port on the root itself is designated.
4. **Everything left is blocked.**

If two paths cost the same, the lowest neighbour bridge ID wins, then the lowest neighbour port priority, then the lowest neighbour port number.

| Link speed | Cost (short) | Cost (long) |
| --- | --- | --- |
| 100 Mbps | 19 | 200,000 |
| 1 Gbps | 4 | 20,000 |
| 10 Gbps | 2 | 2,000 |

Add up the cost of each link on the way to the root. Older switches use the short values by default. Catalyst 9000 switches use the long ones from IOS XE 17.6. Use the same method on every switch. `show spanning-tree summary` tells you which method yours uses.

## Port roles and states

| Role | Meaning | State |
| --- | --- | --- |
| Root | This switch's best way to the root | Forwarding |
| Designated | The best way to the root for this link | Forwarding |
| Alternate | A spare for the root port | Discarding |
| Backup | A spare for a designated port on the same shared link | Discarding |

A port moves through three states: **discarding**, **learning**, then **forwarding**. Cisco's output shows the first as `BLK`.

Older spanning tree took 30 to 50 seconds to recover from a failure. Rapid PVST+ can do it in less than a second, because an alternate port can take over straight away.

## Choose the root yourself

All switches start with the same priority, 32768. If you leave it there, the lowest MAC address wins, whichever switch that happens to be.

Pick a switch near the middle of the network. On SW1:

```text
spanning-tree mode rapid-pvst
spanning-tree vlan 10,20,99 root primary
```

And on SW2, as the one to take over:

```text
spanning-tree mode rapid-pvst
spanning-tree vlan 10,20,99 root secondary
```

`root primary` normally sets the priority to 24576, and `root secondary` sets it to 28672. You can also set it by hand, in steps of 4096:

```text
spanning-tree vlan 10,20,99 priority 4096
```

The priority you see in the output has the VLAN number added. In VLAN 10, 24576 shows as 24586.

## Work through the triangle

This example adds a third switch, SW3. SW1 is the root, SW2 has priority 28672, and SW3 still has the default. Every link is 1 Gbps.

| Step | Answer |
| --- | --- |
| Root bridge | SW1, with the lowest priority |
| SW2's root port | Its link to SW1. Cost 4, against 8 through SW3 |
| SW3's root port | Its link to SW1. Cost 4, against 8 through SW2 |
| Designated port between SW2 and SW3 | Both are 4 away from the root, so the lower bridge ID wins: SW2 |
| Blocked port | SW3's port to SW2 |

This is what SW3 shows:

```text
SW3# show spanning-tree vlan 10
VLAN0010
  Spanning tree enabled protocol rstp
  Root ID    Priority    24586
             Address     0011.2233.0001
             Cost        4
             Port        25 (GigabitEthernet0/1)

Interface   Role Sts Cost      Prio.Nbr Type
----------- ---- --- --------- -------- ----
Gi0/1       Root FWD 4         128.25   P2p
Gi0/2       Altn BLK 4         128.26   P2p
```

If this were the root, it would say `This bridge is the root` near the top, and every port would be `Desg FWD`.

## Protect the edge

Ports with PCs on them can't cause a loop unless someone plugs in a switch. These two commands make them start faster, and shut down if that happens:

```text
interface range f0/1 - 12
 spanning-tree portfast
 spanning-tree bpduguard enable
```

**PortFast** skips the waiting, so a PC gets a DHCP address as soon as it's plugged in. **BPDU guard** turns the port off if it hears another switch. Never use PortFast on a normal link between switches. Some switches save it as `portfast edge`.

Four features sound alike. Each one answers a different question.

| Feature | Use it on | If it's triggered |
| --- | --- | --- |
| BPDU guard | Ports for PCs | Port goes to `err-disabled` |
| Root guard | Ports to switches that must never become the root | Port is blocked until the better BPDUs stop |
| Loop guard | Root and alternate ports | Port is blocked if BPDUs stop arriving |
| BPDU filter (v1.1 only) | Ports that shouldn't send BPDUs | Stops BPDUs, which can hide a loop |

A BPDU is the message switches send each other to run spanning tree.

Root guard goes on ports that face **away** from the root. Never put it on a root port, or you cut off your own way to the root. Loop guard goes on ports that should keep hearing BPDUs. In the triangle, that looks like this:

```text
! On SW1, the port to SW3
interface g0/2
 spanning-tree guard root
!
! On SW3, the port to SW2
interface g0/2
 spanning-tree guard loop
```

You can't have both on one port, and they clear by themselves once the problem goes away. BPDU guard doesn't. Fix the cause, then run `shutdown` and `no shutdown` on the port.

## Bundle links with EtherChannel

With two cables between SW1 and SW2, spanning tree blocks one. Put them in an EtherChannel and it sees a single link, so both carry traffic. If one fails, the other carries on.

Use LACP, the open standard. `f0/24` is already a trunk from the last guide, so give both ports the same settings **before** you bundle them. A port that doesn't match gets suspended. Run this on both switches:

```text
interface range f0/23 - 24
 switchport mode trunk
 switchport trunk native vlan 999
 switchport trunk allowed vlan 10,20,99
 switchport nonegotiate
 channel-group 1 mode active
```

The switch creates `port-channel 1` with those settings. After that, make changes there, and they're copied to the ports in it.

| This side | Other side | Works? |
| --- | --- | --- |
| Active | Active | Yes |
| Active | Passive | Yes |
| Passive | Passive | No. Neither one starts |
| On | On | Yes, but with no LACP to spot a mistake |
| On | Active or passive | No |

The ports in a bundle have to match: the same speed, duplex, port type and VLAN settings.

One connection only ever uses one cable, so two 1 Gbps links don't make a single download go at 2 Gbps. The switch shares out different conversations between them.

### Layer 3 EtherChannel

Between two Layer 3 switches, the bundle can have an IP address. Make the ports routed first:

```text
interface range g1/0/23 - 24
 no switchport
 channel-group 2 mode active
!
interface port-channel 2
 ip address 10.0.12.1 255.255.255.252
```

### Check the bundle

```text
SW1# show etherchannel summary
Group  Port-channel  Protocol    Ports
------+-------------+-----------+--------------------
1      Po1(SU)         LACP      Fa0/23(P)  Fa0/24(P)
```

| Flag | Meaning |
| --- | --- |
| `S` or `R` | Layer 2 or Layer 3 |
| `U` | In use. This is what you want |
| `D` | Down |
| `P` | This port is in the bundle |
| `w` | Waiting to join. Look again in a few seconds |
| `s` | Suspended, because its settings don't match |
| `I` | Working alone. The other side isn't running LACP |

`Po1(SU)` with every port marked `(P)` means it's working.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| The wrong switch is the root | Nobody set the priority, so the lowest MAC address won |
| A port is `err-disabled` after someone plugged something in | BPDU guard heard a switch |
| A port is `*ROOT_Inc` | Root guard heard a better root |
| A port is `*LOOP_Inc` | Loop guard stopped hearing BPDUs |
| A PC takes about 30 seconds to get online | No PortFast on its port |
| `Po1(SD)` | The modes don't work together, or the ports don't match |

## Practice lab

There are two labs here: one for spanning tree, and one for EtherChannel.

{{ <lab id="spanning-tree" /> }}

{{ <lab id="etherchannel" /> }}

## Test yourself

{{ <exam id="spanning-tree" /> }}

## Next

That's switching done. [Guide 7, routing tables and static routes](@/blog/2026/ccna_static_routes.md), covers how a router chooses where to send a packet.

## Sources

- Cisco: [Rapid Spanning Tree](https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/24062-146.html), [spanning tree design](https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/10556-16.html), [loops on Catalyst 9000 switches](https://www.cisco.com/c/en/us/support/docs/switches/catalyst-9200-series-switches/221191-troubleshoot-layer-2-loops.html), [root guard](https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/10588-74.html), [loop guard](https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol-stp-8021d/218321-configure-stp-with-loop-guard-and-bpdu-s.html), [bringing back an err-disabled port](https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/69980-errdisable-recovery.html) and [EtherChannels](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/lyr2/b_179_lyr2_9300_cg/configuring_etherchannels.html)
