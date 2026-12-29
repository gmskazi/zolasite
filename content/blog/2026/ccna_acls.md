+++
title = 'CCNA 10 - ACLs and switch security'
description = 'Decide what traffic gets through a router, then stop someone causing trouble from a wall socket.'
date = '2026-12-28T06:05:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Security', 'Switching']

[extra]
search_title = "Cisco ACLs and port security - CCNA 10"
keycap = 'ACLs'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Services and security'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'PC2, a guest, connects to switch SW2, which has security on its ports. SW2 connects to switch SW1, then to router R1, which filters guest traffic before it reaches R2 and server SRV1.'
cols = 3
rows = 3
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = 'ACL, inbound' },
    { id = 'R2', x = 3, y = 1, kind = 'router' },
    { id = 'SW1', x = 1, y = 2, kind = 'switch' },
    { id = 'SRV1', x = 3, y = 2, kind = 'host', note = '192.168.30.10' },
    { id = 'SW2', x = 1, y = 3, kind = 'switch', note = 'Port security' },
    { id = 'PC2', x = 3, y = 3, kind = 'host', note = 'A guest' },
]
links = [
    { from = 'R1', to = 'R2' },
    { from = 'R1', to = 'SW1', label = 'Trusted' },
    { from = 'R2', to = 'SRV1' },
    { from = 'SW1', to = 'SW2', label = 'Trusted' },
    { from = 'SW2', to = 'PC2', label = 'Untrusted' },
]
+++

This guide locks the lab down in two places. Access control lists decide what a router lets through. Port features on the switch stop someone who plugs in from pretending to be the router, the DHCP server or another PC.

**Exam topics:** 4.6 and 4.7 in v2.0. 5.6 and 5.7 in v1.1. Storm control and RA guard are new in v2.0.

## How an ACL is read

An access control list, or ACL, is a list of rules. For each packet, the router:

1. starts at the top,
2. stops at the **first** rule that matches,
3. drops the packet if nothing matches.

That last step is called the implicit deny. You won't see it in the configuration, but it's always there. An ACL with only `deny` rules blocks everything.

So order matters. Put specific rules above general ones.

| | Standard | Extended |
| --- | --- | --- |
| Checks | Source address only | Source, destination, protocol and ports |
| Numbers | 1 to 99, 1300 to 1999 | 100 to 199, 2000 to 2699 |
| Put it | Close to the **destination** | Close to the **source** |

A standard ACL can't see where a packet is going. Near the source, it would block that device from everything. An extended one can be precise, so it's better to drop the traffic before it crosses the network.

## Write one

Use names, not numbers. They say what the list is for, and they're easier to edit. The exam covers the older numbered form too, so know it when you see it:

```text
access-list 10 permit 192.168.99.0 0.0.0.255
!
access-list 110 deny tcp any any eq 23
access-list 110 permit ip any any
```

### Standard: who can log in

This limits SSH on a router or switch to the management network:

```text
ip access-list standard ADMINS
 permit 192.168.99.0 0.0.0.255
!
line vty 0 15
 access-class ADMINS in
```

On remote login lines the command is `access-class`. On an interface it's `ip access-group`.

### Extended: what guests can reach

Guests should be able to use DNS and the internet, and nothing else of ours. This goes on R1:

```text
ip access-list extended GUESTS-IN
 remark Let guests ask for an address
 permit udp any eq bootpc any eq bootps
 remark DNS on SRV1
 permit udp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq domain
 permit tcp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq domain
 remark Nothing else inside
 deny ip any 192.168.0.0 0.0.255.255
 deny ip any 10.0.0.0 0.255.255.255
 remark The internet
 permit ip 192.168.20.0 0.0.0.255 any
!
interface g0/0.20
 ip access-group GUESTS-IN in
```

Without the first rule, guests couldn't get an address. A PC asking for one doesn't have `192.168.20.x` yet, so the later rules wouldn't match it.

`host 192.168.30.10` is short for `192.168.30.10 0.0.0.0`. `any` is short for `0.0.0.0 255.255.255.255`. The wildcard masks are the same ones OSPF uses, from [guide 8](@/blog/2026/ccna_ospf.md).

This only checks IPv4. If guests have IPv6 as well, as they do in this lab, they need an IPv6 access list too, applied with `ipv6 traffic-filter`.

**In or out?** Think of yourself standing in the router. `in` checks packets arriving on that interface, and `out` checks packets leaving by it. Each interface can have one IPv4 ACL in each direction.

An outbound ACL doesn't check traffic the router sends itself, so a ping from the router doesn't test it.

### Read a port rule

Where `eq` goes changes what it means:

```text
permit tcp any host 192.168.30.10 eq 443
permit tcp host 192.168.30.10 eq 443 any
```

The first is traffic **to** the web server. The port comes after the destination. The second is its replies, with the port after the source.

## Change it later

Every rule has a number, normally going up in tens. That leaves gaps to add rules in between.

```text
R1# show access-lists GUESTS-IN
Extended IP access list GUESTS-IN
    10 permit udp any eq bootpc any eq bootps (6 matches)
    20 permit udp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq domain (41 matches)
    30 permit tcp 192.168.20.0 0.0.0.255 host 192.168.30.10 eq domain
    40 deny ip any 192.168.0.0 0.0.255.255 (12 matches)
    50 deny ip any 10.0.0.0 0.255.255.255
    60 permit ip 192.168.20.0 0.0.0.255 any (388 matches)
```

To let guests use a printer at `192.168.10.50`, the rule has to go above line 40:

```text
ip access-list extended GUESTS-IN
 35 permit tcp 192.168.20.0 0.0.0.255 host 192.168.10.50 eq 631
```

To remove it, use `no 35` in the same place.

Use the match counts to test an ACL. Try the traffic, look again, and see which line went up. The implicit deny has no counter, so add `deny ip any any log` at the end if you want to see what it drops.

## Port security

This limits which devices can use a port, by MAC address. The port can't be left to choose its own mode, so set it to access first.

```text
interface f0/5
 switchport mode access
 switchport access vlan 10
 switchport port-security
 switchport port-security maximum 2
 switchport port-security mac-address sticky
 switchport port-security violation restrict
```

The fourth line is the one that turns it on. Without it, the others do nothing.

`sticky` learns addresses as devices connect and writes them in the running configuration. Save it, or they're forgotten after a restart.

| Violation mode | Extra devices | Logs and counts it? | Port stays up? |
| --- | --- | --- | --- |
| `protect` | Dropped | No | Yes |
| `restrict` | Dropped | Yes | Yes |
| `shutdown`, the default | Everything stops | Yes | No, it goes to `err-disabled` |

Check it with `show port-security interface f0/5`.

## DHCP snooping

Anyone can plug in a home router, and it may start answering DHCP requests. PCs that take its offer send their traffic to it.

DHCP snooping sorts ports into two kinds. **Trusted** ports lead to the real DHCP server. Every other port is untrusted, and the switch drops any DHCP server messages that arrive there.

```text
ip dhcp snooping
ip dhcp snooping vlan 10,20
no ip dhcp snooping information option
!
interface g0/1
 ip dhcp snooping trust
!
interface port-channel 1
 ip dhcp snooping trust
!
interface range f0/1 - 12
 ip dhcp snooping limit rate 10
```

You need both of the first two lines: one turns it on, and the other says where.

This is SW1. The server is through `g0/1`, so that port has to be trusted. `port-channel 1` goes to SW2, and it's trusted because SW2 should run the same checks on its own ports. Set them up there too, with only `port-channel 1` trusted.

The trust goes on the bundle from [guide 6](@/blog/2026/ccna_spanning_tree.md), not on the ports inside it. If you didn't build one, or Packet Tracer won't accept it, use `f0/24`.

The third line stops the switch from adding extra information, called option 82, to requests. A router acting as the DHCP server can reject requests that have it.

While it watches, the switch builds a table of which address was given to which device on which port. See it with `show ip dhcp snooping binding`. The next feature depends on that table.

## Dynamic ARP inspection

ARP believes whatever it's told. A PC can claim to be the gateway, and the others will send it their traffic.

Dynamic ARP inspection (DAI) checks each ARP message on an untrusted port against the snooping table, and drops it if the addresses don't match.

```text
ip arp inspection vlan 10,20
!
interface g0/1
 ip arp inspection trust
!
interface port-channel 1
 ip arp inspection trust
```

**This breaks devices with fixed addresses**, because they never used DHCP and aren't in the table. PC1 in this lab is one. Either let it use DHCP, or list it by hand with its real MAC address:

```text
arp access-list FIXED-STAFF
 permit ip host 192.168.10.10 mac host 0050.7966.6801
!
ip arp inspection filter FIXED-STAFF vlan 10
```

Turn on DHCP snooping first, and give PCs time to renew their addresses, before you turn on DAI.

## Storm control

This limits how much broadcast traffic a port will accept, so that one broken device can't drown the rest:

```text
interface range f0/1 - 12
 storm-control broadcast level 5.00
 storm-control action trap
```

The switch drops broadcasts on the port once they pass 5% of its speed. `action trap` also sends an alert, and `action shutdown` turns the port off instead. You can set limits for `multicast` and `unicast` in the same way. Check it with `show storm-control`.

## RA guard

This is DHCP snooping's idea applied to IPv6. PCs trust any Router Advertisement they hear, so someone could announce themselves as the router. RA guard drops those messages on ports where there should only be PCs:

```text
ipv6 nd raguard policy PCS
 device-role host
!
interface range f0/1 - 12
 ipv6 nd raguard attach-policy PCS
```

It matters even if you don't use IPv6 yet, because most PCs have it on anyway.

## Which one stops what?

| Attack | Defence |
| --- | --- |
| Filling the MAC table so the switch floods everything | Port security |
| A fake DHCP server | DHCP snooping |
| Pretending to be the gateway with ARP | Dynamic ARP inspection |
| Pretending to be the router with IPv6 | RA guard |
| A flood of broadcasts | Storm control |
| Plugging in a switch to change the spanning tree | BPDU guard, from [guide 6](@/blog/2026/ccna_spanning_tree.md) |

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| Everything stopped after you added an ACL | Nothing permits the rest, so the implicit deny drops it |
| A rule never gets any matches | A rule above it matches first, or the ACL is on the wrong interface or direction |
| The ACL exists but does nothing | It isn't applied. Check with `show ip interface g0/0.20` |
| A port is `err-disabled` | Port security, BPDU guard, storm control, or too many DHCP or ARP packets |
| Nobody gets an address after you turn on snooping | The port towards the server isn't trusted, or option 82 is being rejected |
| One device with a fixed address drops off | DAI doesn't have it in the table |

For an `err-disabled` port, run `show interfaces status err-disabled` to see why. Fix the cause, then run `shutdown` and `no shutdown` on it.

## Practice lab

Write the guest ACL, prove what it blocks and what it lets through, then lock a port.

{{ <lab id="acls" /> }}

## Test yourself

{{ <exam id="acls" /> }}

## Next

You've built a network with two switches and two routers that hands out addresses, routes itself, reaches the internet, and keeps guests out. The next guides cover what's around it.

[Guide 11, cables, devices and network designs](@/blog/2026/ccna_cables.md), starts at the bottom, with what's plugged in to what.

## Sources

- Cisco: [how access lists work](https://www.cisco.com/c/en/us/td/docs/routers/ios-xe/security-vpn/security-vpn/m_sec-access-list-ov-0.html), [configuring them](https://www.cisco.com/c/en/us/support/docs/security/ios-firewall/23602-confaccesslists.html), [port security](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-12/configuration_guide/sec/b_1712_sec_9300_cg/port_security.html), [DHCP snooping](https://www.cisco.com/c/en/us/support/docs/ip/dynamic-host-configuration-protocol-dhcp-dhcpv6/217055-operate-and-troubleshoot-dhcp-snooping.html), [dynamic ARP inspection](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg/configuring_dynamic_arp_inspection.html), [storm control](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-6/configuration_guide/sec/b_176_sec_9300_cg/configuring_port_based_traffic_control.html) and [RA guard](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/sec-vpn/b-security-vpn/m_ip6-ra-guard.html)
- Internet standards: [RFC 7123, IPv6 risks on IPv4 networks](https://www.rfc-editor.org/rfc/rfc7123.html)
