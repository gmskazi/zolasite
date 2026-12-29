+++
title = 'CCNA 16 - VPNs and IPsec'
description = 'Learn what IKE, ESP and AH each do, when to use tunnel or transport mode, and how site-to-site and remote access VPNs differ.'
date = '2026-12-28T05:30:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Security', 'VPN']

[extra]
search_title = "IPsec VPNs: IKE, ESP, AH and tunnel mode - CCNA 16"
keycap = 'VPN'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Services and security'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Router R1 at the head office and router R5 at a branch connect across the internet with an IPsec tunnel. A laptop at home also connects to R1.'
cols = 3
rows = 2
nodes = [
    { id = 'R1', x = 1, y = 1, kind = 'router', note = 'Head office' },
    { id = 'Internet', x = 2, y = 1, kind = 'cloud' },
    { id = 'R5', x = 3, y = 1, kind = 'router', note = 'Branch' },
    { id = 'Laptop', x = 2, y = 2, kind = 'host', note = 'At home' },
]
links = [
    { from = 'R1', to = 'Internet', label = 'IPsec' },
    { from = 'Internet', to = 'R5', label = 'IPsec' },
    { from = 'Laptop', to = 'Internet', label = 'TLS or IPsec' },
]
+++

The internet joins your sites together cheaply, but anyone along the way could read what you send. A VPN wraps the traffic so that only the other end can open it.

You need to describe how VPNs work for this exam. You don't have to configure one.

**Exam topics:** 4.5 in v2.0. 5.5 and 1.2.d in v1.1. v2.0 names the protocols and the modes, so learn those tables well.

## Two kinds of VPN

| | Site-to-site | Remote access |
| --- | --- | --- |
| Joins | Two networks | One device and a network |
| Runs on | A router or firewall at each end | Software on the laptop or phone, and a firewall |
| Do people notice? | No. Their PC just sends packets | Yes. They connect and log in |
| Is it always on? | Usually | When somebody connects |
| Usually uses | IPsec | TLS, or IPsec |

A remote access VPN that uses **TLS** runs over port 443, the same as a secure website. Cisco's client is Cisco Secure Client, which used to be called AnyConnect.

## What a VPN gives you

| Goal | Question it answers | Done with |
| --- | --- | --- |
| Confidentiality | Can anyone read it? | Encryption, such as AES |
| Integrity | Has anyone changed it? | A hash with a key, called an HMAC, such as SHA-256 |
| Authentication | Is it really them? | A pre-shared key or a certificate |
| Anti-replay | Is this an old copy? | Sequence numbers |

**AES** is the one to choose. DES and 3DES are old and shouldn't be used.

AES is **symmetric**, so both ends use the same key. They need a way to agree on it without sending it across the internet. That's the job of **Diffie-Hellman**: each side sends the other a number, and both work out the same secret. Someone watching sees both numbers and still can't.

## The parts of IPsec

IPsec isn't one protocol. It's a set that work together.

| Part | Its job | On the network |
| --- | --- | --- |
| IKE | Checks who's there, and agrees on the keys and settings | UDP 500 |
| ESP | Encrypts the data, and checks it hasn't changed | IP protocol 50 |
| AH | Checks it hasn't changed, but doesn't encrypt | IP protocol 51 |

ESP does everything AH does for the data, and hides it as well. AH never encrypts, so if the traffic must be **encrypted**, AH is the wrong answer.

50 and 51 are IP protocol numbers, like 6 for TCP. They aren't ports. A firewall rule for TCP port 50 doesn't let ESP through.

### NAT gets in the way

PAT tells connections apart by their port numbers, and ESP doesn't have any. So when IKE finds NAT on the way, both ends put ESP inside **UDP port 4500**. This is called NAT traversal. AH can't do it at all, because it protects the addresses that NAT changes.

In short, let UDP 500, UDP 4500 and ESP through your firewall.

## Tunnel mode or transport mode

| | Tunnel mode | Transport mode |
| --- | --- | --- |
| What's encrypted | The whole original packet | Only what's inside it |
| IP header | A new one is added | The original one is kept |
| Can others see the real addresses? | No. They only see the two routers | Yes |
| Used for | Site-to-site and remote access | Between two hosts, or with GRE |

Here's the same packet in each mode, with ESP. Everything in brackets is encrypted:

```text
Original    IP | TCP | Data
Transport   IP | ESP | [ TCP | Data ]
Tunnel      New IP | ESP | [ IP | TCP | Data ]
```

Private addresses can't cross the internet. Tunnel mode hides them inside a packet with public addresses, so two offices with 192.168 networks can reach each other.

## How a tunnel starts

1. A PC sends something to the other site. Traffic that should use the VPN is called **interesting traffic**.
2. The routers use IKE to check each other and build a secure channel for the setup itself.
3. Inside that channel, they agree on the keys and settings for the data.
4. ESP carries the data.
5. The keys are replaced from time to time. If nothing uses the tunnel, it can close.

Each agreement is called a **security association**, or SA. The ones for data only go one way, so there are always two.

IKE has two versions. Older material describes IKEv1 as phase 1 and phase 2, which are steps 2 and 3 here. IKEv2 needs fewer messages, and it's the one to use now.

## GRE over IPsec

A simple IPsec tunnel only carries unicast IP packets. OSPF's hellos are multicast, so OSPF can't use it.

**GRE** makes a tunnel that carries almost anything, but it doesn't encrypt. Put the two together: GRE wraps the traffic, then IPsec encrypts the GRE packet.

| | GRE | IPsec | GRE over IPsec |
| --- | --- | --- | --- |
| Encrypts | No | Yes | Yes |
| Carries OSPF | Yes | Not by itself | Yes |

Cisco routers can also use a virtual tunnel interface, or VTI. It's an IPsec tunnel that acts like a normal interface, so it carries OSPF without GRE.

Every header takes up room. A full 1500-byte packet no longer fits once these are added, so a VPN can need a smaller MTU, such as 1400. If small pings work across a VPN and web pages hang, look there first.

## Reading a VPN's status

You may be shown output like this:

```text
R1# show crypto ikev2 sa
Tunnel-id Local                 Remote                fvrf/ivrf   Status
1         203.0.113.2/500       198.51.100.9/500      none/none   READY

R1# show crypto ipsec sa
interface: GigabitEthernet0/2
   local  ident (addr/mask/prot/port): (192.168.10.0/255.255.255.0/0/0)
   remote ident (addr/mask/prot/port): (172.16.5.0/255.255.255.0/0/0)
    #pkts encaps: 418, #pkts encrypt: 418, #pkts digest: 418
    #pkts decaps: 402, #pkts decrypt: 402, #pkts verify: 402
```

`READY` means the two routers trust each other. **Encaps** counts packets going in to the tunnel, and **decaps** counts packets coming out of it.

| Encaps | Decaps | What it means |
| --- | --- | --- |
| Rising | Rising | It's working |
| Rising | 0 | You're sending, but nothing comes back. Look at the other end |
| 0 | Rising | They're sending. Your replies aren't using the tunnel |
| 0 | 0 | Nothing matches the VPN, or it isn't up |

## Other ways to join sites

This table is for v1.1, which asks about WANs.

| Option | What it is | Encrypted? |
| --- | --- | --- |
| Leased line | A private link between two places, always yours | No, but nobody shares it |
| MPLS | A provider's private network that joins all your sites | No, but it's kept apart from other customers |
| Metro Ethernet | An Ethernet link from a provider, across a city or further | No |
| Broadband, fiber or 5G | An ordinary internet connection | Not until you add a VPN |
| SD-WAN | A controller that uses several of these and picks the best one | Yes. It builds IPsec tunnels for you |

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| The tunnel never comes up | UDP 500 is blocked, the keys don't match, or the two ends have different settings or networks |
| It works, but not through one hotel or office | NAT, with UDP 4500 blocked |
| It's up, but only one side counts packets | A missing route, or an ACL at the other end |
| Traffic to the other site goes out unencrypted | This router's list of VPN traffic doesn't include it, or NAT changed the address first |
| Ping works and large transfers hang | The packets are too big. Lower the MTU |

## Test yourself

There's no lab here, because neither exam asks you to configure a VPN.

{{ <exam id="vpns" /> }}

## Next

[Guide 17, NTP, syslog and SNMP](@/blog/2026/ccna_ntp_syslog_snmp.md), covers how you find out that something broke before people tell you.

## Sources

- Internet standards: [RFC 4301, IPsec](https://www.rfc-editor.org/rfc/rfc4301.html), [RFC 4303, ESP](https://www.rfc-editor.org/rfc/rfc4303.html), [RFC 4302, AH](https://www.rfc-editor.org/rfc/rfc4302.html), [RFC 3948, ESP through NAT](https://www.rfc-editor.org/rfc/rfc3948.html) and [RFC 7296, IKEv2](https://www.rfc-editor.org/rfc/rfc7296.html)
- Cisco: [GRE, IPsec and packet sizes](https://www.cisco.com/c/en/us/support/docs/ip/generic-routing-encapsulation-gre/25885-pmtud-ipfrag.html), [checking a tunnel](https://www.cisco.com/c/en/us/support/docs/security-vpn/ipsec-negotiation-ike-protocols/5409-ipsec-debug-00.html), [Secure Client](https://www.cisco.com/c/en/us/td/docs/security/vpn_client/anyconnect/Cisco-Secure-Client-5/admin/guide/b-cisco-secure-client-admin-guide-5-0/deploy-anyconnect.html) and [SD-WAN security](https://www.cisco.com/c/en/us/td/docs/routers/sdwan/configuration/security/ios-xe-17/security-book-xe/configure-security-param.html)
