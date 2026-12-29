+++
title = 'CCNA 9 - DHCP, DNS and NAT'
description = 'Hand out addresses, work out why a name won’t resolve, and get private addresses on to the internet.'
date = '2026-12-28T06:10:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'DHCP', 'DNS', 'NAT']

[extra]
search_title = "DHCP, DNS and NAT on Cisco routers - CCNA 9"
keycap = 'NAT'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Services and security'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Staff PCs get their addresses from router R1. R1 connects to R2, which connects to the internet and to server SRV1. NAT happens on R2.'
cols = 3
rows = 3
nodes = [
    { id = 'Internet', x = 3, y = 1, kind = 'cloud', note = '203.0.113.1' },
    { id = 'R1', x = 1, y = 2, kind = 'router', note = 'DHCP server' },
    { id = 'R2', x = 3, y = 2, kind = 'router', note = 'NAT' },
    { id = 'Staff PC', x = 1, y = 3, kind = 'host', note = 'DHCP client' },
    { id = 'SRV1', x = 3, y = 3, kind = 'host', note = 'DNS, DHCP' },
]
links = [
    { from = 'R2', to = 'Internet', label = 'Outside' },
    { from = 'R1', to = 'R2', label = 'Inside' },
    { from = 'R1', to = 'Staff PC' },
    { from = 'R2', to = 'SRV1', label = 'Inside' },
]
+++

A PC needs three things before it can open a web page: an address, a way to turn a name into an address, and a public address to borrow on the internet. DHCP, DNS and NAT provide them.

If any one of them fails, it can look as if the internet is down.

**Exam topics:** 1.7, 4.3 and 4.4 in v2.0. 4.1, 4.3 and 4.6 in v1.1. In v2.0 you troubleshoot DHCP, and a router as the server is new. So is diagnosing DNS records.

## DHCP

A PC gets its address in four messages. Remember them as DORA.

| Message | From | Says |
| --- | --- | --- |
| Discover | PC, to everyone | Is there a DHCP server? |
| Offer | Server | You can have this address |
| Request | PC, to everyone | I'll take that one |
| Acknowledge | Server | It's yours until the lease ends |

The server listens on UDP port 67 and the PC on UDP port 68.

### Make R1 the server

Exclude the addresses you've given out by hand first, so that the server never offers them:

```text
ip dhcp excluded-address 192.168.10.1 192.168.10.20
!
ip dhcp pool STAFF
 network 192.168.10.0 255.255.255.0
 default-router 192.168.10.1
 dns-server 192.168.30.10
 domain-name lab.local
 lease 1
```

R1 knows which pool to use from the interface the request arrives on. The lease here is one day, which is also the default.

### Use a server on another network

A Discover is a broadcast, and routers don't forward those. If the server is somewhere else, tell the router to pass the request on. This goes on the interface **facing the PCs**:

```text
interface g0/0.20
 ip helper-address 192.168.30.10
```

R1 then sends the request straight to the server, along with its own address on that interface, so the server knows which network it came from.

SRV1 has to be a DHCP server with a range for `192.168.20.0/24`. If yours isn't, leave this line out and make a second pool on R1 for the guests instead.

### Make a router a client

An internet provider can give the router its address by DHCP. Use this in place of a fixed address:

```text
interface g0/2
 ip address dhcp
```

### Check it

| Command to run | Shows |
| --- | --- |
| `show ip dhcp binding` | Who has which address |
| `show ip dhcp pool` | How many addresses are in use |
| `show ip dhcp conflict` | Addresses the server skipped because something already had them |
| `show ip interface g0/0.20` | The helper address on that interface |
| `show dhcp lease` | What this router was given, if it's the client |

On a Windows PC, `ipconfig /release` and then `ipconfig /renew` starts the whole process again.

| What you see | Likely cause |
| --- | --- |
| `169.254` address on every PC in one VLAN | No helper address, the server has no pool for that network, or the pool is full |
| `169.254` address on one PC | Its port is in the wrong VLAN, or its cable is faulty |
| `Media disconnected` instead of an address | There's no link. Check the cable and whether the port is shut down |
| The address is right but nothing beyond the network works | `default-router` is missing or wrong |
| Addresses work but names don't | `dns-server` is missing or wrong |
| Addresses from a network you don't recognise | Someone plugged in their own router. [Guide 10](@/blog/2026/ccna_acls.md) stops that |

## DNS

DNS turns names into addresses. Each record has a type, and v2.0 expects you to know which one is at fault.

| Record | Holds | If it's wrong |
| --- | --- | --- |
| A | The IPv4 address for a name | The site doesn't open, or opens the wrong server |
| AAAA | The IPv6 address for a name | It's slow or fails, but only for people with IPv6 |
| CNAME | Another name for the same thing | The nickname fails, but the real name works |
| MX | Which server takes mail for the domain | Mail to the domain bounces |
| NS | Which servers answer for the domain | The whole domain stops working |
| PTR | The name for an address, the other way round | Other mail servers may reject your mail as spam |

An MX record has two rules. It has to point to a **name**, not an address, and that name needs its own A or AAAA record.

### Find out if it's DNS

Ping the address, then the name. If the address works and the name doesn't, it's DNS.

```bash
ping 192.168.30.10
ping srv1.lab.local
```

Then ask for one type of record at a time. On Windows, macOS or Linux:

```bash
nslookup srv1.lab.local
nslookup -type=mx example.com
nslookup 192.168.30.10
```

The last one looks up the PTR record. On macOS and Linux, `dig` shows more:

```bash
dig example.com MX +short
dig @192.168.30.10 srv1.lab.local
```

The `@` part asks one server directly. If it gives the right answer and the PC doesn't, the PC is using a different DNS server, or remembering an old answer.

| Answer | Meaning |
| --- | --- |
| `NXDOMAIN` | That name doesn't exist. Check the spelling, then the record |
| Timed out | Nothing answered. Check the way to the server, then that DNS is running on it. It isn't the record |
| An address, but the wrong one | An old record, or an old answer that hasn't expired |

To make the router itself use DNS, set `ip name-server 192.168.30.10` and make sure `ip domain lookup` is on.

## NAT

Private addresses aren't routed on the internet, so R2 swaps them for a public one on the way out and swaps them back on the way in.

The four names are confusing until you split them. **Inside** or **outside** is whose device it is. **Local** or **global** is where you're looking from.

| Name | In this lab |
| --- | --- |
| Inside local | PC1's real address, `192.168.10.10` |
| Inside global | What the internet sees instead, `203.0.113.2` |
| Outside global | The web server's address on the internet |
| Outside local | The web server as seen from inside. Usually the same |

### Mark the two sides

All three kinds of NAT need this first. On R2:

```text
interface g0/2
 description Internet
 ip address 203.0.113.2 255.255.255.252
 ip nat outside
 no shutdown
!
interface g0/1
 ip nat inside
!
interface g0/0
 ip nat inside
!
ip route 0.0.0.0 0.0.0.0 203.0.113.1
```

### Many devices, one address

This is PAT, also called NAT overload, and it's what home routers do. Every device shares the public address, and R2 tells them apart by port number.

The access list says **which addresses to translate**. It isn't blocking anything here. The servers are on it because SRV1 has to look up names on the internet.

```text
ip access-list standard NAT-CLIENTS
 permit 192.168.10.0 0.0.0.255
 permit 192.168.20.0 0.0.0.255
 permit 192.168.30.0 0.0.0.255
!
ip nat inside source list NAT-CLIENTS interface g0/2 overload
```

### One device, one address

Static NAT is for a server that people on the internet need to reach. The mapping is always there, so connections can start from outside. The provider has to route the extra public address to you.

```text
ip nat inside source static 192.168.30.10 198.51.100.10
```

To open only one port, add the protocol and ports:

```text
! HTTPS only
ip nat inside source static tcp 192.168.30.10 443 198.51.100.10 443
```

### A pool of addresses

Each device borrows a public address from a pool. When the pool is empty, the next one can't get out, unless you add `overload` to the end of the last line.

```text
! Six public addresses
ip nat pool PUBLIC 198.51.100.1 198.51.100.6 netmask 255.255.255.240
ip nat inside source list NAT-CLIENTS pool PUBLIC
```

Use this or the interface version for the same access list, not both.

### Check the translations

```text
R2# show ip nat translations
Pro  Inside global      Inside local         Outside global
tcp  203.0.113.2:51514  192.168.10.10:51514  198.51.100.80:443
tcp  203.0.113.2:1024   192.168.20.15:51514  198.51.100.80:443
---  198.51.100.10      192.168.30.10        ---
```

The outside local column is left out here to save space. The first two devices share one public address, and the port tells them apart. Both used port 51514, so R2 kept it for the first and gave the second a new one. That depends on the software. IOS 15.9 keeps the original port if it's free, but IOS XE 17.18.2 can give them both a new one. The last line is the static one, which is there all the time.

| What you see | Likely cause |
| --- | --- |
| No translations at all | `inside` or `outside` is missing or on the wrong interface, or the access list doesn't match |
| Some networks get out and others don't | They're missing from the access list |
| Translations appear but nothing comes back | No default route, or the provider doesn't route that public address to you |
| The first few devices work and the rest don't | `overload` is missing |
| Changes don't seem to work | Old translations. Run `clear ip nat translation *` |

`show ip nat statistics` lists the inside and outside interfaces, so it's the fastest way to spot the first problem.

## Practice lab

Take a PC from no address at all to reaching the internet.

{{ <lab id="dhcp-dns-nat" /> }}

## Test yourself

{{ <exam id="dhcp-dns-nat" /> }}

## Next

Everything can reach everything now, including the guests. [Guide 10, ACLs and switch security](@/blog/2026/ccna_acls.md), puts some limits on that.

## Sources

- Cisco: [a router as a DHCP server](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/ip-addressing/b-ip-addressing/m_config-dhcp-server-xe.html), [DHCP relay](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/ipaddr_dhcp/configuration/xe-16-12/dhcp-xe-16-12-book/dhcp-relay-agent-xe.html), [NAT](https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/ip-addressing/b-ip-addressing/m_iadnat-addr-consv-xe.html) and [NAT questions](https://www.cisco.com/c/en/us/support/docs/ip/network-address-translation-nat/26704-nat-faq-00.html)
- Internet standards: [RFC 2131, DHCP](https://www.rfc-editor.org/rfc/rfc2131.html), [RFC 1035, DNS](https://www.rfc-editor.org/rfc/rfc1035.html), [RFC 5321, mail, and MX records](https://www.rfc-editor.org/rfc/rfc5321.html) and [RFC 3022, NAT](https://www.rfc-editor.org/rfc/rfc3022.html)
- Google: [what it checks on incoming mail](https://support.google.com/a/answer/81126)
