+++
title = "CCNA Cybersecurity 5 - What your tools can see"
description = "Compare packet captures, NetFlow, firewall logs and alerts, see what NAT and encryption hide, and find a data leak in flow records."
date = '2026-12-29T06:05:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "NetFlow, packets and logs: CCNA Cybersecurity"
keycap = "flow"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Monitoring"
+++

Each monitoring tool sees some things and misses others. An analyst has to know which log could hold the answer, and what might be hiding it.

**Exam topics:** 1.8 challenges of visibility, 1.11 kinds of detection, 2.2 data from each technology, 2.3 what affects visibility, and 2.4 kinds of data.

## Six kinds of data

| Data | What it holds | It's like | Good for |
| --- | --- | --- | --- |
| **Full packet capture** | Every packet, with its contents | A recording of the phone call | Proving exactly what was said or taken |
| **Session data** | Who talked to whom, when, for how long and how much | The phone bill | Finding connections that shouldn't be there |
| **Transaction data** | The requests and replies, such as a web request and its status code | Notes of what was asked and answered | Seeing which page or file was asked for |
| **Statistical data** | Totals and averages over time | Calls each month | Knowing what's normal |
| **Metadata** | Data about data, such as a file's name, size and type, or where an address is | The label on the envelope | Adding context |
| **Alert data** | A tool's judgement that something is wrong | The alarm going off | Knowing where to start |

Full capture tells you the most, and takes by far the most space. So the same disk holds far fewer days of packets than of session data.

## What each technology gives you

| Technology | What you get |
| --- | --- |
| **tcpdump** | Packets, headers and contents both. `-w` saves them in a file. |
| **NetFlow** | One record for each flow: addresses, ports, protocol, packets, bytes and times. No contents. |
| **Traditional stateful firewall** | Connections built, torn down and denied, with addresses, ports, bytes and address translation |
| **Next-generation firewall** | All that, and the application, the user, the kind of website, and what its intrusion and malware checks found |
| **Application visibility and control** | Which app is in use, whatever port it's on, and how much it uses |
| **Web content filtering** | Who asked for which URL, its category and reputation, and whether it was allowed |
| **Email content filtering** | Sender, recipient, subject, attachments, and the verdict on spam and malware |

A router puts packets in the same **flow** when seven things match: both addresses, both ports, the protocol, the type of service and the interface they came in on. A flow goes one way, so a conversation makes two. That's how you can tell who sent the most. Version 5 of NetFlow has a fixed layout, and version 9 uses templates. **IPFIX** is the internet standard that came from version 9.

Read questions like this for what's missing. "Which **user** opened it" needs a next-generation firewall or a web filter, because a basic flow record has addresses, not names. Some devices can add a username to newer kinds of flow record, such as version 9.

## What gets in the way

| Technology | What it does to your view |
| --- | --- |
| **Access control list** | Decides on addresses and ports, not contents. You see a denied packet, and not what was in it. |
| **NAT and PAT** | Many computers share one address. Outside logs show only that, so you need the port and the exact time to find which computer it was. |
| **Tunneling** | One protocol hides in another, and you see only the two ends of the tunnel |
| **Encapsulation** | The real packet is inside another one, so a tool has to unwrap it before it can check it |
| **Encryption** | You can see who's talking and how much, but not what they say |
| **Tor** | Traffic goes through several relays. Your side sees an entry relay, and the website sees an exit relay. |
| **Peer-to-peer** | Every computer is a client and a server, so there's no one server to watch or block |
| **Load balancing** | The connection is to the load balancer, so logs can miss the real client or the real server. The `Forwarded` header can carry the client's address. |

## Blind spots, by place

| Where | What's hard to see |
| --- | --- |
| **Network** | Encrypted traffic, traffic between computers on the same switch, and links that have no sensor |
| **Host** | Devices with no agent, logs that an attacker has deleted, and phones that aren't yours |
| **Cloud** | The provider's own equipment, services that you didn't turn logging on for, and accounts that a team opened without telling anyone |

The answer is to use more than one. If the network can't see inside TLS, the computer at the end of the connection can.

## Rules or behaviour?

| | Rule-based | Behavioral and statistical |
| --- | --- | --- |
| Compares with | Known patterns, or a rule somebody wrote | What's normal here |
| Finds | Things that are known to be bad | Things that are unusual, even if nobody has seen them before |
| Misses | New attacks | Attacks that look normal, or that were there while it was learning |
| False alarms | Fewer | More |
| Needs | New signatures | Time to learn a baseline |

"Alert when a file has this hash" is a rule. "Alert when a computer sends ten times what it usually does" is statistical.

## Work with flow records

Here's one flow, as a line in a file:

```text
start,duration,protocol,source,source_port,destination,destination_port,packets,bytes
2027-02-08T09:14:05,72.0,tcp,10.20.30.31,51522,198.51.100.23,8080,64,48213
```

With thousands of these, let the computer do the adding. `awk` splits each line into columns, and `-F,` says that commas are between them:

```bash
awk -F, '{sent[$4] += $9} END {for (ip in sent) print sent[ip], ip}' flows.csv | sort -n
```

`$4` is the source and `$9` is the bytes. It keeps a total for each source, prints them at the end, and `sort -n` puts the biggest last.

Three shapes are worth learning to spot:

- **A lot of data going out**, above all at night, might be somebody taking it.
- **One source, many ports, one packet each** is a port scan.
- **The same small connection at regular times** might be malware checking in.

## Practice lab

{{ <rhel_lab id="ccnacbr-flows" /> }}

## Test yourself

{{ <quiz id="ccnacbr-flows" /> }}

## Sources

- Cisco: [NetFlow configuration guide (PDF)](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/netflow/configuration/15-mt/nf-15-mt-book.pdf), [firewall connection events](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/admin/770/management-center-admin-77/events-connection-secint.html), [application visibility and control](https://www.cisco.com/c/en/us/td/docs/ios/solutions_docs/avc/guide/avc-user-guide/avc_tech_overview.html), [web logs](https://www.cisco.com/c/en/us/td/docs/security/wsa/wsa-16-0/user-guide/swa-userguide-16-0/m-monitoring-troubleshooting.html) and [email logs](https://www.cisco.com/c/en/us/td/docs/security/esa/esa16-0/user_guide/b_ESA_Admin_Guide_16-0/b_ESA_Admin_Guide_12_1_chapter_0100111.html)
- IETF: [RFC 7011, IPFIX](https://www.rfc-editor.org/rfc/rfc7011), [RFC 6302, logging behind shared addresses](https://www.rfc-editor.org/rfc/rfc6302) and [RFC 7239, the Forwarded header](https://www.rfc-editor.org/rfc/rfc7239)
- [NetFlow version 9, which says that a flow goes one way](https://www.rfc-editor.org/rfc/rfc3954), and Cisco's [ASA flow records, which can hold a username](https://www.cisco.com/c/en/us/td/docs/security/asa/special/netflow/asa_netflow.html)
- NIST: [SP 800-94, intrusion detection (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-94.pdf). Zeek: [kinds of monitoring data](https://docs.zeek.org/en/current/about/monitoring.html). Tor: [what Tor hides](https://support.torproject.org/about-tor/introduction/protections/).
- tcpdump: [its manual](https://www.tcpdump.org/manpages/tcpdump.1.html)

Next: [attacks, from phishing to DDoS](@/blog/2026/ccna_cybersecurity_attacks.md).
