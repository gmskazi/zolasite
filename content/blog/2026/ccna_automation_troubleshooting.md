+++
title = "CCNA Automation 15 - Why an app can't connect"
description = "Find out why an app can't connect, from DNS to NAT, blocked ports, proxies and VPNs, and why it might just be slow."
date = '2026-12-29T04:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Network"]
tags = ["CCNA Automation", "Cisco", "Networking"]

[extra]
search_title = "Troubleshoot app connectivity: CCNA Automation"
keycap = "ping"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Networking"
+++

"The app is down" can mean a dozen things. This guide gives you an order to check them in, so that you find the fault and don't guess at it. Then it covers the other complaint, which is that the app works but it's slow.

**Exam topics:** 6.8 finding connection problems, and 6.9 how the network's limits affect apps.

## Check in this order

Each step depends on the one before, so stop at the first that fails:

| | Question | Try | If it fails |
| --- | --- | --- | --- |
| 1 | Do I have an address and a gateway? | `ip addr`, `ip route` | DHCP, the cable or the VLAN |
| 2 | Does the name lead to the right address? | `dig NAME`, `getent hosts NAME` | DNS, or an old line in `/etc/hosts` |
| 3 | Can I reach that address? | `ping ADDRESS`, `traceroute ADDRESS` | Routing, a firewall, or a VPN that isn't up |
| 4 | Is the port open? | `nc -zv ADDRESS 443`, `curl -v URL` | The service, or a firewall |
| 5 | Is something listening on the server? | `ss -tln`, on the server | The app isn't running, or it only listens on 127.0.0.1 |
| 6 | What does the app say? | `curl -i URL`, and its logs | The certificate, authentication or the app itself |

A failed ping doesn't prove much, because many networks block it. Try the port before you give up on an address.

## What the error tells you

| The message | What it means |
| --- | --- |
| `Could not resolve host` | DNS. Nothing was sent to the server. |
| `Connection refused` | You reached the machine, and nothing is listening on that port. A firewall can also be set to answer like this. |
| It hangs, then `timed out` | Nothing answered. A firewall is dropping the packets, or there's no route. |
| `No route to host` | A router or a firewall said no, or nothing answered on the local network |
| `certificate verify failed` | You're connected. The certificate has the wrong name, has run out, or was signed by someone you don't trust. |
| `407 Proxy Authentication Required` | A proxy is in the way, and it wants you to log in |
| `502 Bad Gateway`, `504 Gateway Timeout` | You reached the proxy or load balancer. It got no good answer from the server behind it. |

**Refused is quick, and dropped is slow.** That one difference tells you whether to look at the service or the firewall.

## Four faults on the exam

### NAT

Private addresses don't work on the internet, so something has to translate them.

- **You can reach things inside, but nothing outside:** NAT isn't set up for your subnet, or its inside and outside are the wrong way round.
- **Nobody outside can reach your server:** the server needs its own static translation, or its port forwarded.
- **It works for a while, then new connections fail:** the pool of addresses or ports may be full.
- **The app puts its own IP address inside its messages:** NAT changes the header, not the message, so the other side gets a private address that it can't use.

### A blocked port

- Ping works, but the app doesn't. The network path is fine, and one port is blocked.
- It works from the same subnet, but not from another. Something between them is filtering.
- Check **both ends and everything between**: the server's own firewall, network firewalls, ACLs on routers, and security groups in a cloud.
- Remember the replies. A filter that doesn't keep track of connections has to allow them as well.

### A proxy

A proxy makes requests for you. Browsers often find it by themselves, and scripts don't.

- **The browser works but your script doesn't:** the script isn't using the proxy. `curl` and `requests` read `http_proxy`, `https_proxy` and `no_proxy` from the environment.
- **Inside addresses fail, and outside ones work:** the script is sending inside requests to the proxy. Add them to `no_proxy`.
- **Certificate errors appear on every site:** the proxy opens and re-signs HTTPS traffic, and your script doesn't trust its certificate authority.

### A VPN

- **Nothing inside works:** the tunnel isn't up, or your login has run out.
- **Addresses work and names don't:** you're still using the DNS server from before the VPN.
- **Some subnets work and others don't:** with split tunnelling, only some routes go through the VPN.
- **Small requests work and large ones hang:** packets are too big once the VPN has added its own headers. That's an MTU problem.
- **It fails from one place only:** your home network uses the same private range as the office.

## When it's slow

| Limit | What it is | What users notice | What helps |
| --- | --- | --- | --- |
| Bandwidth | How much can be sent each second | Big downloads and backups are slow | Compression, sending less, a faster link |
| Latency, or delay | How long a packet takes to get there | Every click takes a moment. Apps that ask many small questions suffer most. | Fewer round trips, a cache, a server that's closer |
| Jitter | How much the delay changes | Voice and video break up | A buffer, and quality of service (QoS) |
| Packet loss | Packets that never arrive | TCP slows right down. Calls have gaps. | Fixing the bad link, or the congestion |

More bandwidth doesn't fix latency. If a script makes 200 requests one after another, and each takes 100 ms to go there and back, that's 20 seconds of waiting on any link. One request that returns all 200 answers takes a fraction of a second.

So when you write a script for a slow or distant network:

- Ask for many things at once, if the API lets you.
- Set timeouts, and try again a little later each time.
- Keep copies of things that rarely change.
- Don't assume that a request arrived because you sent it.

## Practice lab

{{ <rhel_lab id="ccnaauto-network" /> }}

## Test yourself

{{ <quiz id="ccnaauto-network" /> }}

## Sources

- Cisco: [verifying and troubleshooting NAT](https://www.cisco.com/c/en/us/support/docs/ip/network-address-translation-nat/8605-13.html)
- Cisco: [MTU, fragmentation and GRE or IPsec tunnels](https://www.cisco.com/c/en/us/support/docs/ip/generic-routing-encapsulation-gre/25885-pmtud-ipfrag.html)
- IETF: [RFC 9293, TCP](https://www.rfc-editor.org/rfc/rfc9293), for what "refused" is
- Requests: [proxies](https://requests.readthedocs.io/en/latest/user/advanced/#proxies)
- curl: [the manual](https://curl.se/docs/manpage.html), for its error messages

That's the last guide. Now take the [practice exam](@/blog/2026/ccna_automation_practice_exam.md).
