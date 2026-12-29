+++
title = 'CCNA 18 - QoS, TFTP and FTP'
description = 'Keep calls clear on a busy link with marking, queuing and shaping, then copy a configuration to a server with TFTP and FTP.'
date = '2026-12-28T05:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'QoS']

[extra]
search_title = "QoS marking, queuing and shaping, TFTP - CCNA 18"
keycap = 'QoS'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Services and security'
+++

When a link is full, something has to wait. Without QoS, a phone call waits behind a backup. QoS, or quality of service, decides who goes first.

TFTP and FTP are a separate and shorter topic, and they're at the end.

**Exam topics:** 4.7 and 4.9 in v1.1. Neither is on Cisco's v2.0 list.

## What goes wrong on a busy link

| Problem | What it is | A common limit for calls |
| --- | --- | --- |
| Delay, or latency | How long a packet takes to arrive | 150 ms one way |
| Jitter | How much the delay changes from packet to packet | 30 ms |
| Loss | Packets that never arrive | 1% |
| Bandwidth | How much the link can carry | Depends on the call |

A download doesn't mind any of these much. TCP sends lost data again and carries on. A call can't do that, because a word that arrives late is no use.

QoS doesn't make a link faster. It only matters when there's a queue, so on a link that's never full, it does nothing.

## The steps

What each router does with a packet is called its **per-hop behaviour**. The same tools come up in the same order:

1. **Classify.** What is this packet?
2. **Mark.** Write the answer on it.
3. **Police.** Is this kind of traffic over its limit?
4. **Queue.** Which line does it wait in, and who goes next?
5. **Shape.** Send it no faster than an agreed rate.

## Classify and mark

A router can recognise traffic by address and port, or look deeper with **NBAR**, which recognises the application.

Looking closely at every packet on every router would be slow, so do it once, near the edge. Write a mark in the header, and every device after that just reads it.

| Mark | Where it is | Size | How far it goes |
| --- | --- | --- | --- |
| CoS (also called PCP) | The 802.1Q tag on a frame | 3 bits, 0 to 7 | Only while the frame has a tag |
| DSCP | The IP header | 6 bits, 0 to 63 | All the way |

Marks worth remembering:

| DSCP | Number | Usually for |
| --- | --- | --- |
| EF | 46 | Voice |
| AF41 | 34 | Video calls |
| CS3 | 24 | Setting up calls |
| AF31, AF21, AF11 | 26, 18, 10 | Streaming video, quick transactions, large transfers |
| DF, or CS0 | 0 | Everything else |

In a name like **AF41**, the first number is the class, and each router decides how to treat each class. The second is how willing the router is to drop it, and higher is worse. So AF41 is safer than AF43. To get the number, use 8 × first + 2 × second: 8 × 4 + 2 × 1 = 34.

### The trust boundary

Anyone could mark their own traffic as voice. The **trust boundary** is the point where you start to believe the marks. Put it close to the edge: at the access switch, or the IP phone on a desk. Marks from a PC behind the phone are ignored and set again.

## Queue

When packets arrive faster than they can leave, they wait. The scheduler decides who's next.

| Method | How it works | The catch |
| --- | --- | --- |
| FIFO | First in, first out. One queue | A call waits behind a backup |
| CBWFQ | A queue for each class, each with a guaranteed share | Good for data, but voice can still wait |
| LLQ | The same, plus one priority queue that always goes first | The priority queue has a limit, so it can't starve the others |

**LLQ**, low-latency queuing, is the answer for voice.

## Avoid a full queue

When a queue is completely full, everything that arrives is dropped. That's **tail drop**. Many TCP connections lose packets at the same moment, slow down together, then speed up together, and the link swings between full and empty.

**WRED** drops a few packets early, before the queue is full. It starts with the ones marked as less important. A few connections slow down at a time, so the queue rarely fills.

It only works on TCP. UDP senders such as calls don't slow down, so don't use it on voice.

## Police or shape

Both hold traffic to a rate. They treat the extra differently.

| | Policing | Shaping |
| --- | --- | --- |
| Extra packets are | Dropped, or marked down | Held in a queue and sent later |
| Adds delay | No | Yes |
| Direction | In or out | Out only |
| In the example below | The provider does it | You do it, before the provider sees it |

They can work as a pair. You buy 50 Mbps on a 1 Gbps port, and the provider **polices** at 50. If you send faster, they drop packets without caring which ones. So you **shape** to 50, and your own router chooses what waits.

This is what those pieces look like together. The exam asks you to explain it, not to type it:

```text
class-map match-all VOICE
 match dscp ef
!
policy-map WAN-OUT
 class VOICE
  priority percent 20
 class class-default
  fair-queue
!
interface g0/1
 service-policy output WAN-OUT
```

A class map classifies, a policy map says what to do, and a service policy puts it on an interface.

## TFTP and FTP

Both copy files between a device and a server. That's how you back up a configuration, or fetch new software.

| | TFTP | FTP |
| --- | --- | --- |
| Transport | UDP 69 | TCP 21 for commands, and a second connection for data |
| Login | None | Username and password |
| Encrypted | No | No |
| Can list files | No | Yes |
| Good for | Small, simple jobs on a trusted network | Larger files |

FTP's second connection is what makes it awkward for firewalls. In **active** mode, the server opens it from port 20 to the client. In **passive** mode, the client opens it, which gets through NAT and firewalls more easily.

Neither one is encrypted. FTP sends its password as plain text, so use SCP or SFTP when you can. [Guide 4](@/blog/2026/ccna_first_setup.md) covers those.

Cisco is phasing both out. From IOS XE 26.1.1, Catalyst 9000 switches [refuse new TFTP and FTP settings](https://www.cisco.com/c/en/us/products/collateral/networking/switches/catalyst-9000-switches/c9000-ios-xe-resilient-infra-pb.html) unless you turn on `system mode insecure`.

### Copy a file

Back up the running configuration with TFTP:

```text
R1# copy running-config tftp:
Address or name of remote host []? 192.168.30.10
Destination filename [r1-confg]? r1.txt
!!
```

FTP needs a login first:

```text
ip ftp username backup
ip ftp password MadeUpFtp1
```

You can put everything on one line, and swap the order to bring a file back:

```text
copy running-config ftp://192.168.30.10/r1.txt
copy tftp://192.168.30.10/r1.txt running-config
```

Copying **to** `running-config` merges. It adds and changes lines, but doesn't remove what's already there.

### Before you upgrade

```text
show version
show flash:
copy tftp: flash:
verify /md5 flash:new-image.bin
```

Check that there's room for the file, and that its hash matches the one on Cisco's website. Then tell the router which file to start from with `boot system`, save, and reload.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| Calls break up only when the link is busy | No priority queue, or the voice isn't marked |
| Voice is marked at the phone but not at the router | CoS was lost with the tag, or the switch doesn't trust the phone |
| `%Error opening tftp://… (Timed out)` | The server can't be reached, or UDP 69 is blocked |
| `Incorrect Login/Password` | The FTP username or password on the router is missing or wrong |
| FTP logs in, then hangs | The data connection is blocked. Try passive mode, with `ip ftp passive` |

## Practice lab

The simulator doesn't have a busy link to test QoS on, so this lab is about copying files.

{{ <lab id="file-copies" /> }}

## Test yourself

{{ <exam id="qos" /> }}

## Next

[Guide 19, controllers and APIs](@/blog/2026/ccna_controllers_apis.md), covers how to manage a hundred devices without logging in to each one.

## Sources

- Cisco: [DSCP values](https://www.cisco.com/c/en/us/support/docs/quality-of-service-qos/qos-packet-marking/10103-dscpvalues.html), [marks for voice and video](https://www.cisco.com/c/en/us/td/docs/voice_ip_comm/hcs/14_0/HCS_Solution/SRND/hcs_14_0_srnd/chcs_m_quality-of-service-considerations.html), [limits for calls (PDF)](https://www.cisco.com/en/US/solutions/ns340/ns414/ns742/ns656/net_design_guidance0900aecd80488134.pdf), [policing and shaping](https://www.cisco.com/c/en/us/support/docs/quality-of-service-qos/qos-policing/19645-policevsshape.html), [queuing](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/qos_conmgt/configuration/xe-17/qos-conmgt-xe-17-book/qos-conmgt-oview.html) and [tail drop and WRED](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/qos_conavd/configuration/15-mt/qos-conavd-15-mt-book/qos-conavd-oview.html)
- Internet standards: [RFC 2597, AF classes](https://www.rfc-editor.org/rfc/rfc2597.html), [RFC 4594, which mark for which traffic](https://www.rfc-editor.org/rfc/rfc4594.html), [RFC 1350, TFTP](https://www.rfc-editor.org/rfc/rfc1350.html) and [RFC 959, FTP](https://www.rfc-editor.org/rfc/rfc959.html)
