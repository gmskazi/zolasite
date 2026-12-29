+++
title = 'CCNA 5 - VLANs and trunks'
description = 'Split one switch into separate networks, carry them all over one cable, and route between them.'
date = '2026-12-28T06:30:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'VLANs', 'Switching']

[extra]
search_title = "VLANs, trunks and router on a stick - CCNA 5"
keycap = 'VLANs'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Switching'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'PC1 in VLAN 10 connects to switch SW1. PC2 in VLAN 20 connects to switch SW2. The switches share a trunk, and SW1 has a trunk to router R1.'
cols = 3
rows = 3
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = 'Gateway' },
    { id = 'SW1', x = 1, y = 2, kind = 'switch' },
    { id = 'SW2', x = 3, y = 2, kind = 'switch' },
    { id = 'PC1', x = 1, y = 3, kind = 'host', note = 'VLAN 10' },
    { id = 'PC2', x = 3, y = 3, kind = 'host', note = 'VLAN 20' },
]
links = [
    { from = 'R1', to = 'SW1', label = 'Trunk' },
    { from = 'SW1', to = 'SW2', label = 'Trunk' },
    { from = 'SW1', to = 'PC1', label = 'Access' },
    { from = 'SW2', to = 'PC2', label = 'Access' },
]
+++

A VLAN splits a switch into separate networks. Devices in different VLANs can't talk to each other without a router, even when they're plugged in side by side.

That gives you smaller broadcast domains, and a place to put rules between groups such as staff and guests.

**Exam topics:** 2.1 and 2.2 in v2.0. 2.1 and 2.2 in v1.1.

## Two kinds of port

| | Access port | Trunk port |
| --- | --- | --- |
| Carries | One VLAN, plus an optional voice VLAN | Many VLANs |
| Connects to | PCs, printers, phones | Switches, routers, access points, virtual machine hosts |
| Frames are | Untagged | Tagged with the VLAN number |

The tag is a standard called **802.1Q**. It adds 4 bytes to the frame, 12 bits of which are the VLAN number. The switch adds it when a frame goes on to a trunk and removes it before the frame reaches a PC, so PCs never know that VLANs exist.

## Create the VLANs

Do this on both switches. A switch doesn't forward traffic for a VLAN it doesn't have.

```text
vlan 10
 name Staff
vlan 20
 name Guests
vlan 99
 name Management
vlan 999
 name Unused
```

VLAN 1 always exists, and every port starts in it. Move your own devices out of it, and don't use it for management.

## Set up the access ports

This puts the first twelve ports of SW1 in the Staff VLAN:

```text
interface range f0/1 - 12
 description Staff
 switchport mode access
 switchport access vlan 10
```

The laptop from the last guide goes in the Management VLAN, on SW1:

```text
interface f0/14
 description Admin laptop
 switchport mode access
 switchport access vlan 99
```

And PC2 goes in the Guests VLAN, on SW2:

```text
interface f0/1
 description PC2
 switchport mode access
 switchport access vlan 20
```

### A desk with a phone

One cable can carry a phone and the PC plugged in to it. The phone tags its traffic with the voice VLAN, and the PC's stays untagged. If your lab has phones, create a VLAN for them first:

```text
vlan 30
 name Voice
!
interface f0/13
 switchport mode access
 switchport access vlan 10
 switchport voice vlan 30
```

### Ports that supply power

Phones, cameras and access points can get their power from the switch over the same cable. That's PoE. It's on by default on switches that support it, with `power inline auto`.

`show power inline` lists what each port is supplying and how much is left. If a phone won't start, look there first.

### Other devices at the edge

| Device | Port |
| --- | --- |
| Desktop, printer, sensor | Access |
| Phone with a PC behind it | Access, with a voice VLAN |
| Access point that works alone, with several networks | Trunk |
| Access point run by a central controller | Access, because traffic is tunnelled to the controller. In FlexConnect mode it can need a trunk |
| Server running virtual machines | Trunk. It can be an EtherChannel |
| Firewall or load balancer | Trunk if it serves several VLANs, and it can be an EtherChannel. Access if it's only in one |

## Set up the trunks

Do the same on both ends. This is SW1's port to SW2:

```text
interface f0/24
 description Trunk to SW2
 switchport mode trunk
 switchport trunk native vlan 999
 switchport trunk allowed vlan 10,20,99
 switchport nonegotiate
```

Some older switches reject `switchport mode trunk` until you run `switchport trunk encapsulation dot1q`.

- The **native VLAN** is the one that travels without a tag. It's VLAN 1 unless you change it, and it has to match on both ends. An unused VLAN is the safest choice.
- **`allowed vlan`** limits which VLANs can cross. By default, all of them can.
- **`nonegotiate`** turns off DTP, which lets ports decide for themselves whether to be trunks. Set them by hand instead.

**Watch out for this one.** To allow another VLAN later, use `add`:

```text
switchport trunk allowed vlan add 30
```

Without `add`, the command replaces the whole list, and every other VLAN stops working on that trunk.

SW1's port to R1, `g0/1`, needs the same trunk settings.

## Route between VLANs

PC1 and PC2 are in different networks now, so they need a router. There are two ways to do it.

### With a router and one cable

This is called router on a stick. R1's port is split into subinterfaces, one for each VLAN, and each is the gateway for its network. The `ipv6` lines use the addresses from [guide 3](@/blog/2026/ccna_ipv6.md).

```text
interface g0/0
 no shutdown
!
interface g0/0.10
 encapsulation dot1q 10
 ip address 192.168.10.1 255.255.255.0
 ipv6 address 2001:db8:10::1/64
!
interface g0/0.20
 encapsulation dot1q 20
 ip address 192.168.20.1 255.255.255.0
 ipv6 address 2001:db8:20::1/64
!
interface g0/0.99
 encapsulation dot1q 99
 ip address 192.168.99.1 255.255.255.0
```

The number after the dot can be anything. The number after `dot1q` is the one that has to match the VLAN. Using the same number for both saves confusion.

### With a Layer 3 switch

A Layer 3 switch routes by itself, which is faster and doesn't depend on one cable. Each VLAN gets a switch virtual interface, or SVI:

```text
ip routing
!
interface vlan 10
 ip address 192.168.10.1 255.255.255.0
 no shutdown
!
interface vlan 20
 ip address 192.168.20.1 255.255.255.0
 no shutdown
```

To turn one of its ports into a routed port, like one on a router, use `no switchport`:

```text
interface g1/0/24
 no switchport
 ip address 10.0.12.1 255.255.255.252
```

Use one method or the other. If R1 and the switch both have `192.168.10.1`, they'll fight over it.

## Check it

Start with which port is in which VLAN:

```text
SW1# show vlan brief
VLAN Name        Status  Ports
---- ----------- ------- ------------------------------
1    default     active  Fa0/13, Fa0/15, Fa0/16, Fa0/17
                         Fa0/18, Fa0/19, Fa0/20, Fa0/21
                         Fa0/22, Fa0/23, Gi0/2
10   Staff       active  Fa0/1, Fa0/2, Fa0/3, Fa0/4
                         Fa0/5, Fa0/6, Fa0/7, Fa0/8
                         Fa0/9, Fa0/10, Fa0/11, Fa0/12
20   Guests      active
99   Management  active  Fa0/14
999  Unused      active
```

This is without a phone on `f0/13`. A real switch also lists VLANs 1002 to 1005, which you can ignore.

Trunk ports don't appear in that list. They have their own command:

```text
SW1# show interfaces trunk
Port     Mode   Encapsulation  Status     Native vlan
Fa0/24   on     802.1q         trunking   999
Gi0/1    on     802.1q         trunking   999

Port     Vlans allowed on trunk
Fa0/24   10,20,99
Gi0/1    10,20,99

Port     Vlans allowed and active in management domain
Fa0/24   10,20,99
Gi0/1    10,20,99

Port     Vlans in spanning tree forwarding state and not pruned
Fa0/24   10,20,99
Gi0/1    10,20,99
```

Read it from top to bottom. A VLAN that's in the first list but missing from the second hasn't been created on this switch, or it's shut down. If it's only missing from the third, look at spanning tree, which is the next guide.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| Two PCs in the same VLAN and on the same switch can't talk | One port is in the wrong VLAN, or a PC has the wrong mask |
| The same VLAN works on one switch but not across both | It's missing from the trunk's allowed list, or not created on one switch |
| Nothing crosses between the switches | One end is a trunk and the other is an access port |
| Log messages about a native VLAN mismatch | The two ends have different native VLANs |
| A PC reaches its own VLAN but no others | Wrong gateway on the PC, or a wrong `dot1q` number on the router |
| An SVI doesn't come up | The VLAN doesn't exist or has no active port, or the SVI needs `no shutdown` |

`show interfaces f0/1 switchport` shows everything about one port. Compare **Administrative Mode**, which is what you set, with **Operational Mode**, which is what it's doing.

## Practice lab

Build the VLANs, the trunks and the router side, then prove they work with one ping.

{{ <lab id="vlans" /> }}

## Test yourself

{{ <exam id="vlans" /> }}

## Next

The two switches have one cable between them. Adding a second for safety would create a loop, unless something stops it. That's [guide 6, spanning tree and EtherChannel](@/blog/2026/ccna_spanning_tree.md).

## Sources

- Cisco: [VLANs](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-13/configuration_guide/vlan/b_1713_vlan_9300_cg/configuring_vlans.html), [trunks](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-13/configuration_guide/vlan/b_1713_vlan_9300_cg/configuring_vlan_trunks.html), [voice VLANs](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-13/configuration_guide/vlan/b_1713_vlan_9300_cg/configuring_voice_vlans.html), [Power over Ethernet](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-11/configuration_guide/int_hw/b_1711_int_and_hw_9300_cg/configuring_poe.html), [routing between VLANs on a router](https://www.cisco.com/c/en/us/td/docs/routers/ios-xe/lan-wan/lan-wan/m_lsw-conf-rout-vlan.html), [and on a switch](https://www.cisco.com/c/en/us/support/docs/lan-switching/inter-vlan-routing/41260-189.html) and [FlexConnect](https://www.cisco.com/c/en/us/td/docs/wireless/controller/8-10/config-guide/b_cg810/flexconnect.html)
