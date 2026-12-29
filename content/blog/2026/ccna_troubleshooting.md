+++
title = 'CCNA 21 - Troubleshoot a network step by step'
description = 'Find a fault in order, with show commands, logs, extended ping and packet captures, then fix a network with five things wrong.'
date = '2026-12-28T05:05:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Troubleshooting']

[extra]
search_title = "Network troubleshooting with show commands - CCNA 21"
keycap = 'fix'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Switching'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'PC1 connects to switch SW1, then router R1, then router R2. R2 connects to server SRV1 and to the internet.'
cols = 3
rows = 3
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router' },
    { id = 'R2', x = 2, y = 1, kind = 'router' },
    { id = 'Internet', x = 3, y = 1, kind = 'cloud' },
    { id = 'SW1', x = 1, y = 2, kind = 'switch' },
    { id = 'SRV1', x = 2, y = 2, kind = 'host' },
    { id = 'PC1', x = 1, y = 3, kind = 'host', note = 'Start here' },
]
links = [
    { from = 'PC1', to = 'SW1' },
    { from = 'SW1', to = 'R1' },
    { from = 'R1', to = 'R2' },
    { from = 'R2', to = 'SRV1' },
    { from = 'R2', to = 'Internet' },
]
+++

You've seen a table of faults at the end of every guide. This one is about the part before that: which table to open.

More of the v2.0 topics begin with "troubleshoot" or "diagnose", so give this one extra time if you're taking v2.0.

**Exam topics:** 1.6 and 2.4 in v2.0. 1.4 and 1.10 in v1.1. Packet captures are only named in v2.0.

## Ask before you type

"The internet is down" doesn't tell you much. Ask five questions first:

| Question | What it tells you |
| --- | --- |
| What exactly doesn't work? | One website, or everything? |
| Who else has the problem? | One person points at a cable. A floor points at a switch |
| Did it ever work? | If not, it was never set up right |
| When did it stop? | You can look for that time in the logs |
| What changed? | A recent change is a good place to start looking |

Then change **one thing at a time**, and put it back if it didn't help.

## Pick a direction

| Method | Start at | Good when |
| --- | --- | --- |
| Bottom up | The cable | Nothing works |
| Top down | The application | One program fails and others don't |
| Divide and conquer | The middle, with ping | You don't know. One test rules out half the path |
| Follow the path | One end, moving hop by hop | It crosses many devices |
| Compare | A similar device that works | One of many is broken |

Divide and conquer works because one ping halves the problem. If PC1 can ping its gateway, then the cable, the port, the VLAN and the address are all fine. Look further away. If it can't, look closer.

Try these from the PC, in order:

| Ping | If it fails, look at |
| --- | --- |
| The gateway | Cable, port, VLAN, address |
| A server in another network, by address | Routes in **both** directions, ACLs |
| An internet address | The default route, NAT |
| A name | DNS |

## Which command answers which question?

Start with a question. Then choose the command.

| Question | Command |
| --- | --- |
| Is the port up, and how fast is it? | `show interfaces status` |
| Is it losing packets? | `show interfaces g0/1` |
| Which port is this device on? | `show mac address-table` |
| Is the port in the right VLAN? | `show vlan brief` |
| Which VLANs cross this link? | `show interfaces trunk` |
| Is a port blocked? | `show spanning-tree vlan 10` |
| Did a port turn itself off? | `show interfaces status err-disabled` |
| Does the interface have an address? | `show ip interface brief` |
| Does this device know the gateway's MAC address? | `show arp` |
| Is there a route? | `show ip route 192.168.30.10` |
| Are the OSPF neighbours up? | `show ip ospf neighbor` |
| Is an ACL dropping it? | `show access-lists` |
| Is it being translated? | `show ip nat translations` |
| What changed? | `show logging` |

`show running-config` answers none of these quickly. Use it last, to see why.

## Read the log

`show logging` tells you what happened, in order.

```text
Dec 28 08:31:12.114: %SYS-5-CONFIG_I: Configured from console by netadmin
  on vty0 (192.168.99.50)
Dec 28 08:31:44.902: %SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port Fa0/7
  with BPDU Guard enabled. Disabling port.
Dec 28 08:31:44.903: %PM-4-ERR_DISABLE: bpduguard error detected on Fa0/7,
  putting Fa0/7 in err-disable state
```

| Message | What it points to |
| --- | --- |
| `%LINK-5-CHANGED … administratively down` | A person typed `shutdown` |
| `%LINK-3-UPDOWN … down` | The cable or the other end |
| `%SYS-5-CONFIG_I` | Somebody changed something. It says who, and from where |
| `%SPANTREE-2-BLOCK_BPDUGUARD` | Something sent a BPDU in to a port for PCs, such as a switch |
| `%PORT_SECURITY-2-PSECURE_VIOLATION` | A device that isn't allowed on that port |
| `%CDP-4-DUPLEX_MISMATCH` | The two ends have different duplex settings |
| `%CDP-4-NATIVE_VLAN_MISMATCH` | The two ends of a trunk have different native VLANs |
| `%OSPF-5-ADJCHG … to DOWN` | An OSPF neighbour was lost |

Check the clock first. A `*` before the time means the clock isn't set. [Guide 17](@/blog/2026/ccna_ntp_syslog_snmp.md) covers that.

## Check the device

Sometimes the network is fine, and the switch or router is the one struggling.

| Question | Command |
| --- | --- |
| Did it restart by itself? | `show version` has the uptime and the reason for the last restart |
| Is it too busy? | `show processes cpu sorted` |
| Is it running out of memory? | `show processes memory sorted` |
| Is it too hot, or has a fan or power supply failed? | `show environment all` |

The first line about the CPU says the most:

```text
SW1# show processes cpu sorted
CPU utilization for five seconds: 94%/71%; one minute: 91%; five minutes: 88%
```

The first number is how busy it is in total. The second is the part spent handling packets. A high one means a lot of traffic, and a loop is one cause. If only the first is high, the list below it names the process.

A `debug` that someone left on can do it too. `undebug all` turns them all off.

## Ping, properly

### From the right place

A router pings from the interface nearest the target. That tests the router's own path, not your users' path.

```text
R1# ping 192.168.30.10
!!!!!
R1# ping 192.168.30.10 source 192.168.10.1
.....
```

The first works and the second doesn't, so R1 can reach the server, but the server's replies don't get back to 192.168.10.0. The fault is a **return route** further on.

### What the characters mean

| Character | Meaning |
| --- | --- |
| `!` | A reply came back |
| `.` | No reply in time |
| `U` | A device said it can't be reached |
| `M` | The packet was too big, and wasn't allowed to be split |

One `.` and then `!!!!` can just mean that ARP hadn't found the MAC address yet. Ping again to check.

### Is it the size?

```text
ping 10.0.50.2 size 1500 df-bit
```

`df-bit` means "don't fragment", so routers can't split it. If 1400 works and 1500 doesn't, a link on the way has a smaller MTU. VPNs can cause it.

Type `ping` by itself for **extended ping**. It asks for each setting in turn. Answer `y` at `Extended commands` to choose the source or set the DF bit. If you press Enter there, it never asks.

## Traceroute

Traceroute shows each router on the way. Windows calls it `tracert`.

| What you see | What it suggests |
| --- | --- |
| It stops after one router | That router, or the next one, has no route |
| The same two addresses, over and over | A routing loop |
| `* * *`, then more routers | That router doesn't answer traceroute. It isn't a fault |
| `* * *` to the end | A firewall, or no way back |
| `!H`, `!N` or `!A` | Host unreachable, network unreachable, or blocked by an ACL |

## Read a packet capture

This part is for v2.0. A capture shows what was really sent. You don't need to know every field. Look for a **question with no answer**.

A normal connection looks like this:

```text
No.  Source          Destination     Protocol  Info
1    192.168.10.10   192.168.30.10   TCP       50112 > 443 [SYN]
2    192.168.30.10   192.168.10.10   TCP       443 > 50112 [SYN, ACK]
3    192.168.10.10   192.168.30.10   TCP       50112 > 443 [ACK]
```

And these are the ones that aren't:

| In the capture | What it means | Look at |
| --- | --- | --- |
| "Who has 192.168.10.1?", again and again | Nobody answers ARP for the gateway | VLAN, trunk, gateway's address |
| SYN, SYN, SYN | Something is dropping it, or the reply is lost | ACLs, routes both ways |
| SYN, then RST | The server is there, but nothing listens on that port | The program on the server |
| Discover, Discover, Discover | No DHCP server heard, or it has nothing to give | VLAN, relay, pool |
| Discover, Offer, then nothing | The offer didn't reach the client, or the client didn't take it | The path back to the client |
| Offers from two servers | One of them may not be yours | Who sent each offer |
| A DNS reply with "No such name" | DNS works, but the name doesn't exist | The spelling, then the record |
| Many "Retransmission" lines | Packets are being lost | Errors, duplex, a full link |

**Silence** and **refusal** are different. A refusal proves that packets get there and back. Silence proves nothing except that something is missing.

Where you capture matters. If the SYN shows on the PC but not on the server, the problem is between them.

## Check the client

Rule out the PC before you log in to a switch.

| Look for | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Address, mask and gateway | `ipconfig /all` | `ifconfig` and `netstat -rn` | `ip addr` and `ip route` |
| Name lookups | `nslookup` | `dig` | `dig` |
| Path | `tracert` | `traceroute` | `traceroute` or `tracepath` |
| A new address | `ipconfig /renew` | `sudo ipconfig set en0 DHCP` | `nmcli con up`, with the connection's name |

| The address is | It means |
| --- | --- |
| Missing, with `Media disconnected` | There's no link. Check the cable and the switch port |
| 169.254.x.x | It asked for one and nobody answered |
| Right network, wrong gateway | It works locally and nowhere else |
| Wrong network | The port is in the wrong VLAN, or somebody typed it in |

## Finish the job

- Test the thing that was broken, from where it was broken.
- Save the configuration, or it comes back at the next restart.
- Write down what it was. You'll see it again.

## Practice lab

This is the hardest lab in the set. It has five faults, and each one hides the next. Try to say what's wrong before you open an answer.

{{ <lab id="troubleshooting" /> }}

## Test yourself

{{ <exam id="troubleshooting" /> }}

## Where to go from here

That's every topic on Cisco's lists for both versions. Before you book:

1. Take the [practice exam](@/blog/2026/ccna_practice_exam.md) for your version, and read the guides it points you to.
2. Redo the labs without opening the answers.
3. Fix a [fault ticket](@/labs/ccna-fault-tickets/_index.md) without a hint. Each one breaks something at random in a simulated network, and doesn't say what.
4. Break the network on purpose. Change one mask, one VLAN or one route, leave it for a day, and find it again with `show` commands only.
5. Go through Cisco's list for [v2.0](https://learningcontent.cisco.com/documents/marketing/exam-topics/200-301_CCNA_v2.0_Exam_Topics_PDF.pdf) or [v1.1](https://learningcontent.cisco.com/documents/marketing/exam-topics/200-301-CCNA-v1.1.pdf), and say each topic out loud in your own words.

These guides are short on purpose. If one topic won't stick, read a longer source on it, such as Cisco's own documentation. The labs here are simulated, so practice on real equipment or in Packet Tracer as well.

## Sources

- Cisco: [ping and traceroute](https://www.cisco.com/c/en/us/support/docs/ios-nx-os-software/ios-software-releases-121-mainline/12778-ping-traceroute.html), [the extended versions](https://www.cisco.com/c/en/us/support/docs/ip/routing-information-protocol-rip/13730-ext-ping-trace.html), [high CPU use](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst3750/software/troubleshooting/cpu_util.html), [BPDU guard](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/26-x/configuration_guide/lyr2/b_26x_lyr2_9300_cg/configuring_optional_spanning_tree_features.html), [port and duplex messages](https://www.cisco.com/c/en/us/support/docs/lan-switching/ethernet/10561-3.html) and [packets that are too big](https://www.cisco.com/c/en/us/support/docs/ip/generic-routing-encapsulation-gre/25885-pmtud-ipfrag.html)
- Internet standards: [RFC 9293, TCP](https://www.rfc-editor.org/rfc/rfc9293.html)
