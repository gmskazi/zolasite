+++
title = 'CCNA 1 - How a packet crosses a network'
description = 'Follow one packet from a PC to a server, and learn what the switch, the router and ARP each do along the way.'
date = '2026-12-28T06:50:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Troubleshooting']

[extra]
search_title = "How ARP, switches and routers move a packet - CCNA 1"
keycap = 'packets'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Switching'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'PC1 connects to switch SW1, then router R1, then router R2, then server SRV1.'
cols = 3
rows = 3
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = '192.168.10.1' },
    { id = 'R2', x = 3, y = 1, kind = 'router', note = '192.168.30.1' },
    { id = 'SW1', x = 1, y = 2, kind = 'switch', note = 'VLAN 10' },
    { id = 'SRV1', x = 3, y = 2, kind = 'host', note = '192.168.30.10' },
    { id = 'PC1', x = 1, y = 3, kind = 'host', note = '192.168.10.10' },
]
links = [
    { from = 'PC1', to = 'SW1', label = 'f0/1' },
    { from = 'SW1', to = 'R1', label = 'g0/1' },
    { from = 'R1', to = 'R2', label = '10.0.12.0/30' },
    { from = 'R2', to = 'SRV1', label = 'g0/0' },
]
+++

This guide follows one packet as it leaves a PC, crosses some switches and routers, and arrives somewhere else. The other guides each look at one part of that trip.

This is the first of 21 study guides. They share one small network, so each guide builds on the one before. Each one ends with a short timed test, and the [practice exam](@/blog/2026/ccna_practice_exam.md) covers all of them.

**Exam topics:** 1.1 and 2.4 in v2.0. 1.4, 1.5 and 1.13 in v1.1.

## Which exam are you studying for?

Cisco is changing the CCNA. The last day to take v1.1 is 2 February 2027, and v2.0 starts the next day. Both are called 200-301, so check which version a book or course was written for.

These guides cover both. The table shows where each one fits, and a dash means it isn't on that version's list. Cisco says that related topics can come up too.

| Guide | v2.0 topics | v1.1 topics |
| --- | --- | --- |
| 1. How a packet crosses a network | 1.1, 2.4 | 1.4, 1.5, 1.13 |
| [2. IPv4 subnetting](@/blog/2026/ccna_subnetting.md) | 1.3, 1.6 | 1.6, 1.7, 1.10 |
| [3. IPv6 addressing](@/blog/2026/ccna_ipv6.md) | 1.4 | 1.8, 1.9 |
| [4. First setup on a Cisco device](@/blog/2026/ccna_first_setup.md) | 2.3, 4.1, 4.2 | 2.3, 2.8, 4.8, 5.3, 5.8 |
| [5. VLANs and trunks](@/blog/2026/ccna_vlans.md) | 2.1, 2.2 | 2.1, 2.2 |
| [6. Spanning tree and EtherChannel](@/blog/2026/ccna_spanning_tree.md) | 2.1, 2.5 | 2.4, 2.5 |
| [7. Routing tables and static routes](@/blog/2026/ccna_static_routes.md) | 3.1, 3.2, 3.4 | 3.1, 3.2, 3.3, 3.5 |
| [8. OSPF in one area](@/blog/2026/ccna_ospf.md) | 3.3 | 3.4 |
| [9. DHCP, DNS and NAT](@/blog/2026/ccna_dhcp_dns_nat.md) | 1.7, 4.3, 4.4 | 4.1, 4.3, 4.6 |
| [10. ACLs and switch security](@/blog/2026/ccna_acls.md) | 4.6, 4.7 | 5.6, 5.7 |
| [11. Cables, devices and network designs](@/blog/2026/ccna_cables.md) | 1.1 | 1.1, 1.2, 1.3 |
| [12. Wi-Fi: channels, signal and security](@/blog/2026/ccna_wireless.md) | 1.5, 1.6 | 1.10, 1.11, 5.9 |
| [13. Wireless controllers](@/blog/2026/ccna_wireless_controllers.md) | 2.2 | 2.6, 2.7, 2.9, 5.10 |
| [14. Virtual machines, containers and the cloud](@/blog/2026/ccna_virtual_machines.md) | 1.2, 2.2 | 1.2, 1.12 |
| [15. Security basics](@/blog/2026/ccna_security.md) | – | 5.1, 5.2, 5.4 |
| [16. VPNs and IPsec](@/blog/2026/ccna_vpns.md) | 4.5 | 1.2, 5.5 |
| [17. NTP, syslog and SNMP](@/blog/2026/ccna_ntp_syslog_snmp.md) | 5.4, 5.6 | 4.2, 4.4, 4.5 |
| [18. QoS, TFTP and FTP](@/blog/2026/ccna_qos.md) | – | 4.7, 4.9 |
| [19. Controllers, REST APIs and JSON](@/blog/2026/ccna_controllers_apis.md) | 5.3 | 2.8, 6.1, 6.2, 6.3, 6.5, 6.7 |
| [20. Ansible, Terraform and AI](@/blog/2026/ccna_ansible_terraform_ai.md) | 5.1, 5.2, 5.5 | 6.4, 6.6 |
| [21. Troubleshooting](@/blog/2026/ccna_troubleshooting.md) | 1.6, 2.4 | 1.4, 1.10 |

Some guides have a section that only one version lists. Cisco can change its topics, so keep its own lists as your checklist: [v2.0](https://learningcontent.cisco.com/documents/marketing/exam-topics/200-301_CCNA_v2.0_Exam_Topics_PDF.pdf) and [v1.1](https://learningcontent.cisco.com/documents/marketing/exam-topics/200-301-CCNA-v1.1.pdf).

## The lab

Most guides have a practice lab near the end: a simulated Cisco terminal on the page, with tasks that tick themselves off as you do them. Each lab starts with what it needs already set up, so you can do them in any order.

To build the whole network and keep it from one guide to the next, use [Cisco Packet Tracer](https://www.netacad.com/cisco-packet-tracer). It's free, but you need a Cisco Networking Academy account. Your interface names may differ, and Packet Tracer doesn't support every command. Each guide says which part of the network it uses.

| Network | IPv4 | IPv6 | Gateway |
| --- | --- | --- | --- |
| VLAN 10, Staff | 192.168.10.0/24 | 2001:db8:10::/64 | R1, `.1` |
| VLAN 20, Guests | 192.168.20.0/24 | 2001:db8:20::/64 | R1, `.1` |
| VLAN 99, Management | 192.168.99.0/24 | None | R1, `.1` |
| Servers | 192.168.30.0/24 | 2001:db8:30::/64 | R2, `.1` |
| R1 to R2 | 10.0.12.0/30 | 2001:db8:12::/64 | None |
| R2 to the internet | 203.0.113.0/30 | None | ISP, `.1` |

R1 uses `g0/0` for the switches and `g0/1` for R2. R2 uses `g0/1` for R1, `g0/0` for the servers and `g0/2` for the internet. On SW1, `g0/1` goes to R1 and `f0/24` goes to a second switch, SW2.

## Two addresses, two jobs

Every packet on an Ethernet network carries two kinds of address:

- The **IP address** says where the packet is going in the end. It stays the same for the whole trip, unless NAT changes it.
- The **MAC address** says who should pick it up next. It's rewritten at every router.

That gives each layer one job. When something breaks, ask which address is wrong. That points to a layer, and to the kind of device that reads it.

| Layer | Address | Unit | Device that reads it |
| --- | --- | --- | --- |
| 4, Transport | Port | Segment (TCP) or datagram (UDP) | The PC or server |
| 3, Network | IP | Packet | Router, Layer 3 switch |
| 2, Data link | MAC | Frame | Switch |
| 1, Physical | None | Bits | Cable, radio |

## Follow one packet

PC1 (`192.168.10.10/24`) opens a page on SRV1 (`192.168.30.10`).

1. **PC1 compares networks.** Its mask says anything starting `192.168.10` is local. SRV1 isn't, so the packet has to go to the default gateway, `192.168.10.1`.
2. **PC1 finds the gateway's MAC address.** If it isn't in the ARP table, PC1 sends an ARP request to everyone in its VLAN: "who has 192.168.10.1?" R1 answers with its MAC address.
3. **PC1 sends the frame.** The destination MAC is R1's. The destination IP is SRV1's.
4. **SW1 forwards the frame.** It reads only the MAC addresses, and sends the frame out of the port where it last saw R1.
5. **R1 routes the packet.** It removes the frame, looks up `192.168.30.10` in its routing table, takes 1 off the TTL, and builds a new frame addressed to R2.
6. **R2 does the same.** SRV1 is on a network it's connected to, so it uses ARP to find SRV1's MAC address and delivers the packet.

The reply makes the same trip backwards, and nothing guarantees that it works just because the first half did. If the far side has no route back, the ping fails even though it arrived.

## How a switch learns

A switch builds its MAC address table by reading the **source** address of each frame that arrives. It decides where to send the frame by looking up the **destination**.

| Destination | What the switch does |
| --- | --- |
| In the table | Sends it out of that one port |
| Not in the table | Floods it out of every other port in the VLAN |
| Broadcast, `ffff.ffff.ffff` | Floods it out of every other port in the VLAN |
| On the port it arrived on | Drops it |

By default, entries are removed after 300 seconds without traffic. This is how SW1's table looks after one ping:

```text
SW1# show mac address-table dynamic
Vlan    Mac Address       Type        Ports
----    -----------       --------    -----
  10    0050.7966.6801    DYNAMIC     Fa0/1
  10    0c1a.2b3c.0100    DYNAMIC     Gi0/1
```

If a PC is missing from this table, the switch hasn't heard from it in the last five minutes. Ping something from the PC and look again. If it's still missing, check the cable, the port and the VLAN before you look at any IP settings.

## TCP and UDP

This topic is only on the v1.1 list.

Both use port numbers to reach the right program. They differ in what they promise.

| | TCP | UDP |
| --- | --- | --- |
| Before sending | Three-way handshake: SYN, SYN-ACK, ACK | Nothing |
| Lost data | Sent again | Not noticed |
| Order | Put back in order | As it arrives |
| Slows down for the receiver | Yes | No |
| Used by | HTTPS 443, SSH 22, SMTP 25 | DHCP 67 and 68, TFTP 69, SNMP 161, voice |

DNS uses both on port 53: UDP for most lookups, and TCP for large answers and zone transfers.

## When it doesn't work

Work from the bottom up. Each step rules out a layer.

### Is the link up?

```text
SW1# show interfaces status
Port      Name     Status       Vlan    Duplex  Speed
Fa0/1              connected    10      a-full  a-100
Fa0/2              notconnect   1       auto    auto
Fa0/3              disabled     1       auto    auto
Fa0/4              err-disabled 10      auto    auto
```

`notconnect` means no signal: a bad cable, the wrong port, or a device that's off. `disabled` means someone ran `shutdown`. `err-disabled` means the switch found a problem and turned the port off itself. Port security and BPDU guard do that, and so can a duplex mismatch or a link that keeps going up and down. [Guide 10](@/blog/2026/ccna_acls.md) covers how to bring a port back.

### Is the link clean?

A link can be up and still lose data. Run `show interfaces f0/1` and read the error counters. Run it twice, because only a counter that's still going up matters.

| Counter | Likely cause |
| --- | --- |
| CRC errors | Damaged cable, interference, or a bad connector or transceiver |
| Late collisions | Duplex mismatch, and this side is running at half duplex |
| Runts | Can be a duplex mismatch, with this side running at full duplex |
| Output drops | More traffic than the link can carry |

A **duplex mismatch** happens when one side is set by hand and the other is left on auto. The auto side can't negotiate, so on a 10 or 100 Mbps link it falls back to half duplex. Set both sides the same way.

With fiber, also check that both ends use the same type (single-mode or multimode) and wavelength, that transmit goes to receive, and that the run isn't too long for the transceiver.

### Can it reach the next device?

Ping outwards one step at a time: the PC's own gateway, then the far router, then the server. The first one that fails tells you where to look.

```text
R1# ping 192.168.30.10 source 192.168.10.1
Sending 5, 100-byte ICMP Echos to 192.168.30.10
Packet sent with a source address of 192.168.10.1
.!!!!
Success rate is 80 percent (4/5)
```

| Symbol | Meaning |
| --- | --- |
| `!` | A reply came back |
| `.` | Nothing came back in time |
| `U` | A router said the destination is unreachable |

One dot at the start can just mean that ARP hadn't finished. Ping again, and it should be gone.

The `source` part matters. Without it, R1 pings from the address on its exit interface, `10.0.12.1`. That can work while PC1 still fails, because R2 may know the way back to R1 but not to VLAN 10.

### Where does it stop?

`traceroute` lists each router on the way. It sends packets with a TTL of 1, then 2, then 3, and each router that takes the TTL down to zero reports back.

```text
R1# traceroute 192.168.30.10
  1 10.0.12.2 1 msec 1 msec 1 msec
  2 192.168.30.10 2 msec 1 msec 1 msec
```

Start looking at the last router that answers, and the one after it. A row of stars isn't always a fault, because some devices don't reply to traceroute. Press `Ctrl+Shift+6` to stop it.

## Practice lab

Follow one ping through every device on the way, then break the network on purpose.

{{ <lab id="packets" /> }}

## Test yourself

{{ <exam id="packets" /> }}

## Next

Step 1 depended on PC1 working out which addresses are local. [Guide 2, IPv4 subnetting](@/blog/2026/ccna_subnetting.md), covers how it does that.

## Sources

- Cisco: [the CCNA page](https://www.cisco.com/site/us/en/learn/training-certifications/certifications/enterprise/ccna/index.html), [how a switch learns MAC addresses](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-12/configuration_guide/sys_mgmt/b_1712_sys_mgmt_9300_cg/administering_the_device.html), [speed and duplex](https://www.cisco.com/c/en/us/support/docs/lan-switching/ethernet/10561-3.html), [what causes err-disabled](https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/69980-errdisable-recovery.html) and [ping and traceroute](https://www.cisco.com/c/en/us/support/docs/ios-nx-os-software/ios-software-releases-121-mainline/12778-ping-traceroute.html)
- Internet standards: [RFC 826, ARP](https://www.rfc-editor.org/rfc/rfc826.html), [RFC 1812, what a router does](https://www.rfc-editor.org/rfc/rfc1812.html), [RFC 9293, TCP](https://www.rfc-editor.org/rfc/rfc9293.html), [RFC 768, UDP](https://www.rfc-editor.org/rfc/rfc768.html) and [RFC 7766, DNS over TCP](https://www.rfc-editor.org/rfc/rfc7766.html)
