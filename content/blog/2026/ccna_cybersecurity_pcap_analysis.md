+++
title = "CCNA Cybersecurity 13 - Work out an attack from a capture"
description = "Judge an alert, compare taps with NetFlow, then use Wireshark filters to follow an attack and save the files it moved."
date = '2026-12-29T05:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Networking"]

[extra]
search_title = "Wireshark PCAP analysis: CCNA Cybersecurity"
keycap = "pcap"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Network analysis"
+++

A capture holds the whole conversation, if you know how to ask. This guide covers where captures come from, how to judge an alert, and how to follow an attack through a file in Wireshark.

**Exam topics:** 1.9 data loss from traffic profiles, 4.2 alert outcomes, 4.3 to 4.5 ways to inspect traffic, 4.6 extracting files, 4.7 key elements in a capture, and 5.7 network profiling.

## Was the alert right?

| | It was an attack | It wasn't an attack |
| --- | --- | --- |
| **There was an alert** | **True positive**. Act on it. | **False positive**. It wastes time, and people start to ignore alerts. |
| **There was no alert** | **False negative**. This is the worst one, because nobody knows. | **True negative**. Nothing to do. |

**Benign** means that the alert was right about what it saw, but no harm was meant. A penetration test that you paid for is the usual example.

To find which it is, ask two questions. Was there an alert? Was it really an attack?

A rule that's too broad gives you more false positives. A rule that's too narrow gives you more false negatives. Fixing one can make the other worse.

Cisco's topic also asks about **impact**, without defining it. Here's a way to think about it:

| Outcome | Could it do harm? |
| --- | --- |
| True positive | Yes. How much depends on what was attacked, and whether it worked. |
| False negative | Yes, and nobody is dealing with it |
| False positive, or benign | Not from an attack. The cost is the time that you spend on it. |
| True negative | No |

## Three ways to inspect traffic

| | Packet filter | Stateful firewall | Deep packet inspection |
| --- | --- | --- | --- |
| Looks at | Each packet's addresses and ports | Those, and whether the packet belongs to a connection it knows | All of that, and the contents |
| Remembers | Nothing | A table of open connections | The connection, and what the app is doing |
| Stops | A port or address | A reply that nobody asked for | A known exploit inside an allowed connection |
| Cost | Very fast | Fast | The slowest, and blind to encrypted contents |

## Inline, or a copy?

| | Inline | Tap or SPAN port |
| --- | --- | --- |
| Where it is | In the path. Every packet goes through it. | Off to the side. It gets a copy. |
| Can it drop packets? | Yes | No. Some can send a TCP reset, which may come too late. |
| If it breaks | Traffic can stop | Traffic carries on |
| Used for | IPS | IDS and captures |

A **tap** is a device in the cable that copies everything. A **SPAN** port is a setting on a switch that copies other ports to one. If the copies add up to more than that port can carry, some are dropped.

| | Packets, from a tap or SPAN | Flow records, from NetFlow |
| --- | --- | --- |
| Has | Headers and contents | Addresses, ports, times and totals |
| Size | Huge | Small |
| How long you can keep it | Not long, because of the size | Much longer |
| Answers | What was in it? | Who talked to whom, and how much? |
| Encryption | Hides the contents | You still see who and how much, but only the two ends of a tunnel |

## Know your network's normal

A **network profile** is a baseline for traffic. Four things go in it:

| Element | What it means | What a change might be |
| --- | --- | --- |
| **Total throughput** | How much data goes past in a given time | A flood, or data being taken |
| **Session duration** | How long connections last | One that's open for days, such as remote control |
| **Ports used** | Which services are normal here | Something new, such as 4444 |
| **Critical asset address space** | The addresses of the systems that matter most | A computer that's never talked to them before |

**Data loss** shows up in the same profile:

- Far more going out than coming in, from a computer that normally downloads.
- Transfers at night, or at the weekend.
- A lot of data in a protocol that shouldn't carry much, such as DNS or ICMP.
- A new outside address that gets a lot, and has never been seen before.

## Filters in Wireshark

Wireshark has two kinds, and they're written differently.

| | Capture filter | Display filter |
| --- | --- | --- |
| Decides | What's saved | What's shown |
| When | Before you start | Any time |
| Example | `tcp port 80 and host 10.0.0.5` | `tcp.port == 80 && ip.addr == 10.0.0.5` |

These display filters cover most of what you'll need:

| Filter | Shows |
| --- | --- |
| `ip.addr == 10.20.30.15` | Packets to or from an address |
| `ip.src == 10.20.30.15` | Only from it |
| `tcp.port == 443` | Either side is on this port |
| `http.request` | Every HTTP request |
| `http.request.method == "POST"` | Only the ones that send something |
| `dns.flags.response == 0` | DNS questions |
| `tcp.flags.syn == 1 && tcp.flags.ack == 0` | The first packet of each connection |
| `http.request.uri contains "login"` | Paths with a word in them |

## Follow the attack

Work from the big picture to the small one:

1. **Statistics > Conversations.** Who talked, and who sent the most? Note the addresses, ports and protocol.
2. **DNS.** Which names were looked up just before?
3. **HTTP requests.** What was asked for, and what was sent?
4. **Follow > TCP Stream.** Read one conversation from start to end. The client is in red, and the server is in blue.
5. **File > Export Objects > HTTP.** Save the files that crossed the network. Then take their hashes, and look at their first bytes.

You can only export what isn't encrypted. And treat what you export as dangerous, because it might be real malware.

Without a window, `tshark` does the same jobs:

```bash
tshark -r incident.pcap -q -z conv,ip
tshark -r incident.pcap -Y http.request -T fields -e http.host -e http.request.uri
tshark -r incident.pcap -q -z follow,tcp,ascii,1
tshark -r incident.pcap -q --export-objects http,files
```

`-Y` takes a display filter. `-T fields` prints only the columns that you name with `-e`.

## Say what you found

For each connection that matters, write down seven things: the source and destination addresses, the source and destination ports, the protocol, the time, and what was in the payload. For example:

> At 09:10:42, 10.20.30.15, from port 50864, asked 203.0.113.66 for `/img/beach.jpg` over HTTP on port 80. The reply said that it was a picture. Its first bytes say that it's a Windows program.

That's enough for somebody else to find it, check it and block it.

## Practice lab

{{ <rhel_lab id="ccnacbr-pcap" /> }}

## Test yourself

{{ <quiz id="ccnacbr-pcap" /> }}

## Sources

- Wireshark: [display filters](https://www.wireshark.org/docs/wsug_html_chunked/ChWorkBuildDisplayFilterSection.html), [capture filters](https://www.wireshark.org/docs/wsug_html_chunked/ChCapCaptureFilterSection.html), [following a stream](https://www.wireshark.org/docs/wsug_html_chunked/ChAdvFollowStreamSection.html), [exporting files](https://www.wireshark.org/docs/wsug_html_chunked/ChIOExportSection.html) and [tshark](https://www.wireshark.org/docs/man-pages/tshark.html)
- NIST: [SP 800-94, intrusion detection (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-94.pdf), [SP 800-41, firewalls (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-41r1.pdf), and what [false positive](https://csrc.nist.gov/glossary/term/false_positive) and [false negative](https://csrc.nist.gov/glossary/term/false_negative) mean
- Cisco: [SPAN on Catalyst switches](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9200/software/release/17-15/configuration_guide/nmgmt/b_1715_nmgmt_9200_cg/configuring_span_and_rspan.html) and [NetFlow (PDF)](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/netflow/configuration/15-mt/nf-15-mt-book.pdf)
- Microsoft: [true, benign and false positives](https://learn.microsoft.com/en-us/defender-for-identity/understanding-security-alerts). MITRE ATT&CK: [exfiltration over another protocol](https://attack.mitre.org/techniques/T1048/).

Next: [incident response](@/blog/2026/ccna_cybersecurity_incident_response.md).
