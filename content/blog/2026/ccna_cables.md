+++
title = 'CCNA 11 - Cables, devices and network designs'
description = 'Choose between copper and fiber, read light levels, power an access point, and recognise two-tier, three-tier and spine-leaf designs.'
date = '2026-12-28T05:55:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Troubleshooting']

[extra]
search_title = "Copper, fiber, PoE and network designs - CCNA 11"
keycap = 'cables'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Infrastructure'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'A two-tier network. Two core switches, C1 and C2, each connect to three access switches, A1, A2 and A3.'
cols = 3
rows = 2
nodes = [
    { id = 'C1', x = 1.5, y = 1, kind = 'switch', note = 'Core' },
    { id = 'C2', x = 2.5, y = 1, kind = 'switch', note = 'Core' },
    { id = 'A1', x = 1, y = 2, kind = 'switch', note = 'Floor 1' },
    { id = 'A2', x = 2, y = 2, kind = 'switch', note = 'Floor 2' },
    { id = 'A3', x = 3, y = 2, kind = 'switch', note = 'Floor 3' },
]
links = [
    { from = 'C1', to = 'A1' },
    { from = 'C1', to = 'A2' },
    { from = 'C1', to = 'A3' },
    { from = 'C2', to = 'A1' },
    { from = 'C2', to = 'A2' },
    { from = 'C2', to = 'A3' },
]
+++

A network fault can be as simple as a cable: the wrong kind, too long, bent, dirty or half plugged in. This guide covers what each cable can do and how a switch tells you that one is failing.

It also covers the boxes on each end, and the few standard ways to arrange them.

**Exam topics:** 1.1 and 2.2 in v2.0. 1.1 to 1.4 in v1.1. v2.0 wants you to find faults, and v1.1 wants you to compare the options. The network designs are only in v1.1.

## What each device does

| Device | Its job |
| --- | --- |
| Router | Moves packets between networks |
| Layer 2 switch | Moves frames inside a VLAN |
| Layer 3 switch | Does that, and routes between VLANs in hardware |
| Next-generation firewall | Allows or blocks traffic by application and user, not only by port |
| IPS | Sits in the path of traffic and blocks known attacks. An IDS only raises an alert |
| Access point | Joins Wi-Fi clients to the wired network |
| Controller | Sets up and watches many devices from one place |
| Endpoint | A PC, phone, printer, camera or anything else people use |
| Server | Offers something to other devices, such as files, web pages or addresses |

A next-generation firewall has an IPS inside it. It also remembers each connection, so replies are let back in without a rule of their own.

## Copper

Ethernet over copper uses four twisted pairs. Every category has the same limit for normal speeds: **100 metres**, including the patch leads.

| Category | Fastest at 100 metres | Also |
| --- | --- | --- |
| Cat 5e | 2.5 Gbps | 5 Gbps up to about 70 metres. Older equipment stops at 1 Gbps |
| Cat 6 | 5 Gbps | 10 Gbps up to about 55 metres |
| Cat 6a | 10 Gbps | Thicker and harder to bend |

10 and 100 Mbps use two of the four pairs. 1 Gbps and faster use all four. That's why a cable with one broken pair can still come up, but only at 100 Mbps.

### Which pins send

At 10 and 100 Mbps, each device sends on one pair and listens on another.

| Device | Sends on pins | Listens on pins |
| --- | --- | --- |
| PC, router, server | 1 and 2 | 3 and 6 |
| Switch | 3 and 6 | 1 and 2 |

A **straight-through** cable joins pin 1 to pin 1, and so on. It works when the two ends are different, such as a PC and a switch. A **crossover** cable swaps the pairs, for two ends that are the same: switch to switch, router to router, or PC to router.

**Auto-MDIX** works out the pairs by itself, so on most equipment either cable works. It needs speed and duplex set to auto on older switches. In an exam question that says auto-MDIX is off, choose the cable by the table.

A **console** cable, also called a rollover cable, isn't for data. It's for typing commands before the device has an address.

## Fiber

Fiber sends light down glass. It goes further than copper, ignores electrical noise, and can't carry power.

| | Multimode | Single-mode |
| --- | --- | --- |
| Core | 50 or 62.5 microns | About 9 microns |
| Light source | Cheaper LED or laser | Laser |
| Distance at 10 Gbps | Up to about 400 metres | 10 km or more |
| Usual use | Inside a building | Between buildings and cities |
| Usual colour | Orange, aqua or violet | Yellow |

The switch doesn't have a fiber socket built in. You plug in a small **transceiver**, such as an SFP for 1 Gbps or an SFP+ for 10 Gbps, and the cable goes in to that.

| Transceiver | Fiber | Reaches about |
| --- | --- | --- |
| 1000BASE-SX | Multimode | 550 metres |
| 1000BASE-LX | Single-mode | 5 km. Cisco's LX/LH version reaches 10 km |
| 10GBASE-SR | Multimode | 300 to 400 metres |
| 10GBASE-LR | Single-mode | 10 km |

The two ends have to match: the same kind of light, the same speed and the same fiber all the way. With these transceivers, each strand carries light one way, so a link needs two. If they're the wrong way round, each end is sending in to the other's sender, and the link stays down. Swap them at one end.

## Read the light levels

Light is measured in **dBm**. Zero is one milliwatt, and more negative is weaker. Every 3 dB down halves the power, and every 10 dB down leaves a tenth.

Many transceivers can tell you what they're sending and receiving:

```text
SW1# show interfaces te1/1/1 transceiver
                                 Optical   Optical
           Temperature  Voltage  Tx Power  Rx Power
Port       (Celsius)    (Volts)  (dBm)     (dBm)
---------  -----------  -------  --------  --------
Te1/1/1      31.2        3.29      -2.3     -24.8
```

**Tx** is what this end sends, and **Rx** is what arrives. Add `detail` to see the limits for that transceiver.

| What you see | What it suggests |
| --- | --- |
| Tx normal, Rx normal | The light is fine. Look elsewhere |
| Tx normal, Rx far too low | Loss on the way (a dirty connector, a sharp bend, too much distance), or a weak transceiver at the other end. Check its Tx |
| Tx very low or missing | This end's transceiver has failed, or the port is shut down |
| Rx too high | Not enough distance for a long-range transceiver. It needs an attenuator |

Clean the connectors first. Cisco calls dirty connectors a common source of light loss. Never look in to a fiber or a port, because the light can be invisible and still hurt your eyes.

## Read the counters

[Guide 1](@/blog/2026/ccna_packets.md) covers `show interfaces` in full. These are the clues that point at the cable:

| Clue | Likely cause |
| --- | --- |
| CRC and input errors keep rising | Damaged cable, bad connector, electrical noise, or a duplex mismatch |
| Late collisions | Duplex mismatch, or a cable that's too long |
| Any collisions on a full-duplex link | Shouldn't happen. Check the duplex on both ends |
| `a-100` where you expected 1 Gbps | A broken pair, or one end that can't go faster |
| `notconnect` | Unplugged, broken, wrong cable, or the other end is off |

Look at the numbers twice, a minute apart. A counter that isn't moving is old news.

### Shared or point-to-point

Old networks used **hubs**, which send everything to everyone. All the devices share one link, so only one can talk at a time, and collisions are normal. That's half duplex.

A switch gives each device its own **point-to-point** link. Both ends can talk at once, which is full duplex, and there's nothing to collide with. Wi-Fi is still shared, and that's why it takes turns.

## Power over Ethernet

A switch can power a phone, camera or access point through its data cable. The device asks for what it needs, and the switch decides whether it has enough.

| Standard | Also called | Power at the port | Reaches the device |
| --- | --- | --- | --- |
| 802.3af | PoE | 15.4 W | 12.95 W |
| 802.3at | PoE+ | 30 W | 25.5 W |
| 802.3bt | Type 3 | 60 W | 51 W |
| 802.3bt | Type 4 | 90 W | 71.3 W |

The switch also has a total for all its ports. When that runs out, the next device gets nothing, even though its own port is fine. `show power inline` shows both.

## Network designs

This part is only in v1.1.

### Three-tier

| Layer | What's there |
| --- | --- |
| Access | The switches that people plug in to |
| Distribution | Joins the access switches, routes between VLANs, and applies policy |
| Core | Moves traffic between buildings as fast as possible, and does little else |

It suits a campus with several buildings.

### Two-tier

This combines the core and distribution layers in one pair of switches, so it's also called a **collapsed core**. The diagram at the top of this page is one. It can be enough for a single building.

### Spine-leaf

This is for data centres, where servers send traffic to each other as well as to users.

- Every leaf switch connects to every spine switch.
- Leaf switches don't connect to each other, and neither do spine switches.
- Servers only connect to leaf switches.

Any two servers on different leaf switches are the same distance apart: leaf, spine, leaf. If you need more capacity, add another spine.

### WAN, home office, on-premises and cloud

| Design | In short |
| --- | --- |
| WAN | Joins sites that are far apart, usually over a provider's network. [Guide 16](@/blog/2026/ccna_vpns.md) covers the choices |
| Small office or home office (SOHO) | One box that's the router, switch, access point and firewall |
| On-premises | You own the equipment, and it's in your building |
| Cloud | You rent it from a provider. [Guide 14](@/blog/2026/ccna_virtual_machines.md) covers the kinds |

## When it doesn't work

| What you see | Try first |
| --- | --- |
| The link is down on a new copper cable | Test it with a cable that you know works |
| The link is down on a new fiber | Swap the two strands at one end, then check both transceivers match |
| The link is up but slow | `show interfaces status` for speed and duplex on both ends |
| It worked for months, then errors started | Clean or replace the cable before you change any settings |
| An access point restarts when it's busy | `show power inline`, for how much power it gets |

## Test yourself

There's no lab in this guide, because you can't unplug a cable in a web page.

{{ <exam id="cables" /> }}

## Next

[Guide 12, Wi-Fi](@/blog/2026/ccna_wireless.md), covers the one kind of link with no cable at all.

## Sources

- Cisco: [copper speeds and distances](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst3650/hardware/installation/guide/Cat3650hig_book/HIGINSTL.html), [SFP modules](https://www.cisco.com/c/en/us/products/collateral/interfaces-modules/gigabit-ethernet-gbic-sfp-modules/datasheet-c78-366584.html), [SFP+ modules](https://www.cisco.com/c/en_in/products/collateral/interfaces-modules/transceiver-modules/data_sheet_c78-455693.html), [Power over Ethernet](https://www.cisco.com/c/en/us/solutions/collateral/enterprise-networks/nb-06-upoe-plus-it-ot-wp-cte-en.html), [cleaning fiber](https://www.cisco.com/c/en/us/support/docs/optical/synchronous-digital-hierarchy-sdh/51834-cleanfiber2.html), [campus designs](https://www.cisco.com/c/en/us/td/docs/solutions/CVD/Campus/cisco-campus-lan-wlan-design-guide.html) and [spine and leaf](https://www.cisco.com/c/en/us/products/collateral/switches/nexus-9000-series-switches/white-paper-c11-743245.html)
- Fiber Optic Association: [cable colours](https://www.thefoa.org/tech/ColCodes.htm)
