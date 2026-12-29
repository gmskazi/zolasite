+++
title = "CCNA Cybersecurity 12 - Packet headers"
description = "Read Ethernet, IP, TCP, UDP, ICMP, DNS, email and HTTP headers the way an analyst does, and practice on a capture with tcpdump."
date = '2026-12-29T05:30:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Networking"]

[extra]
search_title = "TCP flags and packet headers: CCNA Cybersecurity"
keycap = "SYN"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Network analysis"
+++

Every packet starts with headers that say where it came from, where it's going and how to read the rest. Attackers fill in the same fields as everyone else, and sometimes they fill them in strangely.

**Exam topic:** 4.8 fields in protocol headers.

## Ethernet and ARP

| Ethernet field | What it holds |
| --- | --- |
| Destination and source | MAC addresses, 6 bytes each |
| Type | What's inside: `0x0800` is IPv4, `0x86DD` is IPv6, `0x0806` is ARP |

A router replaces both MAC addresses. In a capture, traffic from the internet has your **router's** MAC address, and not the attacker's.

**ARP** asks "who has 10.20.30.1?" and gets a MAC address back. Operation 1 is a request, and 2 is a reply. A reply that nobody asked for, or two MAC addresses claiming one IP address, points to ARP spoofing.

## IPv4 and IPv6

| IPv4 field | What it tells you |
| --- | --- |
| Version | 4 |
| Type of service | How the packet should be treated. It now holds DSCP and ECN. |
| Header length, total length | How big it is |
| Identification, flags and fragment offset | How a big packet was split into pieces. Attackers can split packets oddly to get past a sensor. |
| **Time to live** (TTL) | Drops by 1 at each router. Systems start from different numbers, often 64 or 128. |
| **Protocol** | What's inside: 1 is ICMP, 6 is TCP, 17 is UDP |
| Header checksum | Finds damage in the header, and isn't there for security |
| Source and destination | The addresses. The source can be faked. |
| Options | Extras, such as a timestamp |

If one address usually arrives with a TTL of 57, and a packet from it has 118, it might not be from the same computer.

IPv6 has a simpler header:

| IPv6 field | The same job in IPv4 |
| --- | --- |
| Traffic class | Type of service |
| Flow label | None |
| Payload length | Total length, but without the header |
| **Next header** | Protocol. ICMPv6 is 58. |
| **Hop limit** | Time to live |

It has no checksum. Routers don't split IPv6 packets, so the fields for that are in an extra header that only the sender adds.

## TCP

| Field | What it tells you |
| --- | --- |
| Source and destination port | Which service, and which conversation |
| Sequence and acknowledgment numbers | The order of the bytes, and what's arrived |
| **Flags** | What this packet is for |
| Data offset | How long the header is, so where the data starts |
| Window | How much more the sender of this packet can take |
| Checksum | Finds damage in the header and the data |
| Urgent pointer | Where urgent data ends, if URG is set |

The flags tell you what's happening:

| Flag | Meaning | In tcpdump |
| --- | --- | --- |
| SYN | Start a connection | `[S]` |
| SYN and ACK | Yes, and I'm ready | `[S.]` |
| ACK | I got it | `[.]` |
| PSH | Pass this to the app now | `[P.]`, with ACK |
| FIN | I'm finished | `[F.]`, with ACK |
| RST | Stop, or nothing's here | `[R]` or `[R.]` |
| URG | Some of this is urgent | `[U]` |
| ECE, CWR | The network is congested, and I've slowed down | `[E]`, `[W]` |

A normal connection opens with **SYN, SYN-ACK, ACK**. These patterns aren't normal:

| Pattern | What it means |
| --- | --- |
| SYN to many ports from one address | A port scan |
| SYN, SYN-ACK, then RST | That port is open, and the scanner has hung up |
| SYN, then RST and ACK | That port is closed |
| SYN, and no answer | Perhaps a firewall dropped it, or the computer is off |
| Thousands of SYNs to one port, never finished | A SYN flood |
| No flags at all, or FIN, PSH and URG together | A **null** or **Xmas** scan. Real software doesn't do this. |

## UDP and ICMP

**UDP** has four fields: source port, destination port, length and checksum. It has no flags and no handshake, so the source is easy to fake.

**ICMP** has a type and a code:

| Type | Meaning | Look twice if |
| --- | --- | --- |
| 8 and 0 | Echo request and reply, which is ping | The payload is big, or changes each time. Data can be hidden there. |
| 3 | Unreachable. Code 3 is for a port. | There are many, from one computer. Someone may be scanning UDP ports. |
| 5 | Redirect | You see one at all |
| 11 | Time exceeded | Somebody's running traceroute |

## DNS

DNS uses port 53, over UDP or TCP.

| Field | What it holds |
| --- | --- |
| ID | A number that matches a reply to its question |
| Query or response | One bit says which |
| Response code | 0 is no error, and 3 means that the name doesn't exist |
| Counts | How many records are in each part |
| Question | The name, and the type of record |
| Answer | The records |

| Record | Holds |
| --- | --- |
| A, AAAA | An IPv4 or IPv6 address |
| CNAME | Another name |
| MX | A mail server |
| TXT | Text |
| NS | A name server |

Two things to look for. **Long, random names under one domain** can be data on its way out. **Many answers with code 3** can be malware trying a list of names until one works.

## Email

| Protocol | Port | Job |
| --- | --- | --- |
| **SMTP** | 25 between servers. Mail apps send on 587, or 465 with TLS. | Sends mail |
| **POP3** | 110, or 995 with TLS | Downloads mail, and can then delete it from the server |
| **IMAP** | 143, or 993 with TLS | Reads mail that stays on the server |

Without TLS, you can read the commands in a capture:

| Protocol | Commands to know |
| --- | --- |
| SMTP | `MAIL FROM`, `RCPT TO` and `DATA` |
| POP3 | `USER`, `PASS`, `RETR` to read a message and `DELE` to delete it |
| IMAP | `LOGIN`, `SELECT` to open a folder and `FETCH` to read a message |

In SMTP, the envelope and the letter have separate names. `MAIL FROM` is what the client tells the server. The `From:` line is what the person sees. They don't have to match, and phishing often makes use of that.

## HTTP, HTTPS and HTTP/2

| Part of a request | Look for |
| --- | --- |
| Method | A `POST` that sends a lot out |
| Path | Characters such as `'`, `;` and `<` |
| `Host` | An address in place of a name |
| `User-Agent` | A tool's name, or a program that says it's a browser |

| Part of a response | Look for |
| --- | --- |
| Status code | `200` after a run of `404`s |
| `Content-Type` | `image/jpeg` on something that isn't a picture |

**HTTPS** is HTTP inside TLS, usually on port 443. You see the addresses, the size and often the name, but none of the parts above.

**HTTP/2** sends binary frames in place of lines of text, and carries several requests at once in one connection, each in its own **stream**. You can't read it with a simple text search.

## Read headers with tcpdump

```bash
tcpdump -nn -r morning.pcap port 80
tcpdump -nn -r morning.pcap 'tcp[tcpflags] == tcp-syn'
tcpdump -nn -A -r morning.pcap port 25
```

| Option | What it does |
| --- | --- |
| `-r` | Reads a file, and not the network |
| `-nn` | Shows numbers in place of names |
| `-e` | Shows the MAC addresses too |
| `-v` | Shows more fields, such as the TTL |
| `-A`, `-X` | Shows the contents as text, or as hex and text |

The words after the options are a filter: `host`, `port`, `tcp`, `udp`, `icmp` and `arp`, joined with `and`, `or` and `not`. A line looks like this:

```text
09:02:20.701033 IP 10.20.30.99.41873 > 10.20.40.80.22: Flags [S], seq 3255554040, win 1024, options [mss 1460], length 0
```

The number after the last full stop in each address is the port. So this is 10.20.30.99, from port 41873, asking to open a connection to port 22.

## Practice lab

{{ <rhel_lab id="ccnacbr-headers" /> }}

## Test yourself

{{ <quiz id="ccnacbr-headers" /> }}

## Sources

- IETF: [ARP](https://www.rfc-editor.org/rfc/rfc826), [IPv4](https://www.rfc-editor.org/rfc/rfc791), [IPv6](https://www.rfc-editor.org/rfc/rfc8200), [TCP](https://www.rfc-editor.org/rfc/rfc9293), [UDP](https://www.rfc-editor.org/rfc/rfc768), [ICMP](https://www.rfc-editor.org/rfc/rfc792) and [DNS](https://www.rfc-editor.org/rfc/rfc1035)
- IETF: [SMTP](https://www.rfc-editor.org/rfc/rfc5321), [POP3](https://www.rfc-editor.org/rfc/rfc1939), [IMAP](https://www.rfc-editor.org/rfc/rfc9051), [mail over TLS](https://www.rfc-editor.org/rfc/rfc8314), [DNS](https://www.rfc-editor.org/rfc/rfc1035), [HTTP](https://www.rfc-editor.org/rfc/rfc9110) and [HTTP/2](https://www.rfc-editor.org/rfc/rfc9113)
- IANA: [protocol numbers](https://www.iana.org/assignments/protocol-numbers/protocol-numbers.xhtml), [EtherTypes](https://www.iana.org/assignments/ieee-802-numbers/ieee-802-numbers.xhtml), [ICMP types](https://www.iana.org/assignments/icmp-parameters/icmp-parameters.xhtml) and [DNS parameters](https://www.iana.org/assignments/dns-parameters/dns-parameters.xhtml)
- tcpdump: [its manual](https://www.tcpdump.org/manpages/tcpdump.1.html). Nmap: [scan types](https://nmap.org/book/man-port-scanning-techniques.html).

Next: [work out an attack from a capture](@/blog/2026/ccna_cybersecurity_pcap_analysis.md).
