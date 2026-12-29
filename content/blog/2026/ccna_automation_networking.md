+++
title = "CCNA Automation 14 - Networking basics"
description = "MAC addresses, VLANs, subnets, routes, planes, services and port numbers: the networking that CCNA Automation expects."
date = '2026-12-29T04:05:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Network"]
tags = ["CCNA Automation", "Cisco", "Networking"]

[extra]
search_title = "Network fundamentals for CCNA Automation 200-901"
keycap = "/24"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Networking"
+++

You can't automate a network you don't understand. This guide is a quick tour of the parts on Cisco's list: addresses, devices, planes, services and port numbers. The [CCNA guides](@/blog/2026/ccna_packets.md) have the longer version of every part.

**Exam topics:** 6.1 to 6.7.

## MAC addresses and VLANs

A **MAC address** is 48 bits long and belongs to a network card. It's written as 12 hexadecimal digits, such as `00:1b:54:aa:10:01`. It only matters on the local network. A switch learns which addresses are behind which port, and sends each frame only where it needs to go.

A **VLAN** splits one switch into several separate networks. Devices in different VLANs can't talk unless something routes between them.

| Reason to use VLANs | What you get |
| --- | --- |
| Security | Guests can't reach the servers directly |
| Fewer broadcasts | A broadcast only reaches its own VLAN |
| Flexibility | People are grouped by what they do, not where they sit |

- An **access port** carries one VLAN, for a computer or a printer.
- A **trunk** carries many VLANs between switches. Frames have an 802.1Q tag that says which VLAN they're in. The one exception is the **native VLAN**, which has no tag, so both ends must agree on which one it is.
- VLAN numbers go from 1 to 4094.

## IP addresses, masks, routes and gateways

An **IP address** says where a device is, so it changes when the device moves to another network. An IPv4 address is 32 bits, and an IPv6 address is 128.

The **subnet mask**, or **prefix**, says how much of the address is the network. `255.255.255.0` and `/24` are the same thing: the first 24 bits are the network, and the last 8 are the host.

| Prefix | Mask | Usable hosts |
| --- | --- | --- |
| /24 | 255.255.255.0 | 254 |
| /25 | 255.255.255.128 | 126 |
| /26 | 255.255.255.192 | 62 |
| /27 | 255.255.255.224 | 30 |
| /28 | 255.255.255.240 | 14 |
| /30 | 255.255.255.252 | 2 |

These IPv4 ranges are **private**, so anyone can use them inside their network, and they aren't routed on the internet:

- `10.0.0.0/8`
- `172.16.0.0/12`
- `192.168.0.0/16`

To send a packet, a device asks one question: is the destination in my own subnet? If it is, it sends it straight there. If it isn't, it sends it to its **default gateway**, which is a router.

A router looks in its **routing table** and picks the route that matches the most bits of the address. `10.1.5.0/24` beats `10.0.0.0/8`. The route `0.0.0.0/0` matches everything, so it's only used when nothing else does.

## What each device does

| Device | What it does | It mostly looks at |
| --- | --- | --- |
| Switch | Connects devices in one network | MAC addresses (layer 2) |
| Router | Connects networks, and picks the path between them | IP addresses (layer 3) |
| Firewall | Allows or blocks traffic by rules | Addresses, ports and connections, and often the app itself |
| Load balancer | Spreads requests over several servers, and stops using ones that fail | Ports, or the HTTP request |

## Read a topology diagram

```text
                    Internet
                       |
                 [ Firewall ]
                       |  outside: 203.0.113.2/30
                       |  inside:  10.1.0.1/24
                       |
                  [ Switch ]
                       |
              [ Load balancer ]
                 VIP 10.1.0.10 :443
                  /          \
        [ Web 1 ]            [ Web 2 ]
      10.1.0.11 :8443      10.1.0.12 :8443
```

Work through it with these questions:

1. **Which address does the user connect to?** Here it's one that the firewall translates to the load balancer's **virtual IP** (VIP), `10.1.0.10`.
2. **Which port, at each step?** Users come in on 443. The load balancer talks to the servers on 8443.
3. **What has to be allowed?** The firewall allows 443 to the VIP. It doesn't need to know about 8443.
4. **What's shared?** If the switch fails, everything stops, so it's a single point of failure.

## Three planes

The work inside a network device is split into three:

| Plane | What it does | Examples |
| --- | --- | --- |
| Data | Forwards the traffic that passes through | Switching frames, routing packets, applying an ACL |
| Control | Decides where that traffic should go | OSPF, BGP, spanning tree, ARP |
| Management | Lets you set the device up and watch it | SSH, SNMP, NETCONF, RESTCONF, syslog |

A controller such as Catalyst Center does its work through the management plane. If the management plane stops, traffic keeps flowing.

## Services

| Service | What it does |
| --- | --- |
| DHCP | Lends devices an address, a mask, a gateway and DNS servers |
| DNS | Turns names into addresses. An `A` record holds an IPv4 address, `AAAA` holds an IPv6 one, and `CNAME` is another name. |
| NAT | Changes addresses as packets pass. **PAT** lets many devices share one public address, and tells them apart by port. |
| SNMP | Reads counters and settings from devices. The manager asks, and a device can also send a **trap** without being asked. |
| NTP | Keeps clocks the same, so that logs line up and certificates work |

SNMPv3 has authentication and encryption. Versions 1 and 2c send their password, the community string, as plain text.

## Ports to know

| Port | Protocol | |
| --- | --- | --- |
| 20 and 21 | FTP | TCP |
| 22 | SSH, SFTP and SCP | TCP |
| 23 | Telnet, which isn't encrypted | TCP |
| 25 | SMTP | TCP |
| 53 | DNS | UDP and TCP |
| 67 and 68 | DHCP: server and client | UDP |
| 80 | HTTP | TCP |
| 123 | NTP | UDP |
| 161 and 162 | SNMP, and its traps | UDP |
| 443 | HTTPS, and RESTCONF with it | TCP |
| 514 | Syslog | UDP |
| 830 | NETCONF over SSH | TCP |

**TCP** sets up a connection, checks that everything arrives, and keeps it in order. **UDP** just sends, which is quicker and suits voice, video and short questions such as DNS.

## Test yourself

{{ <quiz id="ccnaauto-networking" /> }}

## Sources

- IETF: [RFC 1918, private addresses](https://www.rfc-editor.org/rfc/rfc1918), [RFC 2131, DHCP](https://www.rfc-editor.org/rfc/rfc2131), [RFC 1035, DNS](https://www.rfc-editor.org/rfc/rfc1035) and [RFC 3022, NAT](https://www.rfc-editor.org/rfc/rfc3022)
- IETF: [RFC 7426, the planes of a network device](https://www.rfc-editor.org/rfc/rfc7426)
- IANA: [the port number registry](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml)
- IETF: [RFC 3411, SNMP](https://www.rfc-editor.org/rfc/rfc3411) and [RFC 5905, NTP](https://www.rfc-editor.org/rfc/rfc5905). Cisco: [802.1Q and the native VLAN](https://www.cisco.com/c/en/us/support/docs/lan-switching/8021q/17056-741-4.html).
- IEEE: [802.1Q, VLANs](https://standards.ieee.org/ieee/802.1Q/10323/)

Next: [why an app can't connect](@/blog/2026/ccna_automation_troubleshooting.md).
