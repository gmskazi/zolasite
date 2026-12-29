+++
title = "CCNA Automation 7 - Cisco's platforms and APIs"
description = "What each Cisco platform manages, how you log in to its API, and which DevNet resource to use when you need help."
date = '2026-12-29T04:40:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Automation"]

[extra]
search_title = "Cisco platforms and their APIs: CCNA Automation"
keycap = "SDN"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "APIs and platforms"
+++

Cisco has a management platform for each part of a network, and every one has an API. You don't need to know them all well. You need to know what each one manages, how you log in, and what it's for.

**Exam topics:** 3.2 network platforms, 3.3 compute, 3.4 collaboration, 3.5 security, 3.7 DevNet resources, and 5.2 managing by controller or by device.

## One device at a time, or a controller?

| | Device by device | Through a controller |
| --- | --- | --- |
| You talk to | Each router and switch | One system that knows them all |
| APIs | NETCONF, RESTCONF, NX-API, gNMI | The controller's own REST API |
| You describe | The settings of one device | What the whole network should do |
| Good for | A few devices, exact settings, or devices that no controller covers | Many devices, the same policy everywhere, and one place to see their health |
| The catch | You keep track of every device yourself | You need the controller, and it only manages what it supports |

A controller has two sides. **Northbound** APIs face you and your scripts. **Southbound** protocols face the devices.

## Network platforms

| Platform | What it manages | How you log in |
| --- | --- | --- |
| Meraki | Switches, access points, cameras and firewalls, from the cloud | Your API key, in `Authorization: Bearer` |
| Catalyst Center (it was Cisco DNA Center) | Campus and branch networks | Basic authentication gets a token, and you send it in `X-Auth-Token` |
| ACI, through its controller, the APIC | Data center networks | `POST /api/aaaLogin.json` gives you a token in a cookie called `APIC-cookie` |
| Catalyst SD-WAN Manager (it was vManage) | WAN connections between sites | A session cookie and an XSRF token, or a JWT in newer versions |
| Crosswork Network Services Orchestrator (NSO) | Services across devices from many makers | A user name and password, over RESTCONF or NETCONF |

What makes each one different:

- **Meraki** goes from organization to network to device. Everything has an ID.
- **Catalyst Center** calls its main REST API the Intent API. Changes run as tasks, so you get an ID and check on it.
- **ACI** is a tree of **managed objects**. Each one has a distinguished name that says where it is, such as `uni/tn-Sales`. A **tenant** is the container for one customer's or team's settings.
- **SD-WAN Manager** separates managing the WAN from the routers that carry the traffic. Most of its API is under `/dataservice/`.
- **NSO** uses YANG models to describe services. A **network element driver** (NED) translates them for each kind of device. If a change fails on one device, NSO rolls all of them back.

## Compute platforms

| Platform | What it manages | Its API |
| --- | --- | --- |
| UCS Manager | One group of UCS servers and the fabric they connect to | XML over HTTP. `aaaLogin` gives you a cookie to put in each request. |
| Intersight | Servers everywhere, from the cloud | REST with JSON. Each request is signed with your private key. |

UCS Manager also keeps its objects in a tree with distinguished names. A **service profile** holds a server's identity and settings, so you can move them to another blade. Its Python library is `ucsmsdk`.

## Collaboration platforms

| Platform | What it does | Its API |
| --- | --- | --- |
| Webex | Messages, meetings and calls | REST, with a bearer token |
| Webex devices | Video units in meeting rooms | The xAPI sends commands and reads status. Macros are small JavaScript programs that run on the device. |
| Unified Communications Manager | The phone system on your own site | **AXL**, which is SOAP, for administrators to set things up. **UDS**, which is REST, for what users can see and change themselves. |

These are the Webex tokens you'll meet. A **personal access token** lasts 12 hours, and is only for trying things out. A **bot** has its own token and identity. An **integration** acts for a user who has given permission. A **service app** has its own machine account, and an administrator approves it.

## Security platforms

| Platform | What it does | Its API |
| --- | --- | --- |
| Cisco XDR | Brings together alerts from many products, and helps you respond | An API client logs in with OAuth, and gets a short-lived token |
| Secure Firewall Management Center (it was Firepower) | Sets the rules on many firewalls | Basic authentication gets a token, sent in `X-auth-access-token` |
| Secure Endpoint (it was AMP for Endpoints) | Watches computers for malware | REST, with a client ID and key, or a bearer token |
| Identity Services Engine (ISE) | Decides who and what can join the network | ERS, a REST API that's turned off until you enable it. pxGrid shares what ISE knows with other products. |
| Secure Malware Analytics (it was Threat Grid) | Opens suspicious files in a sandbox and reports what they do | REST. You send a file, then read the report. |
| Secure Connect | Joins remote users and sites to apps safely, from the cloud | REST, as part of the Meraki Dashboard API. Cisco marks those operations as beta. You can also use the dashboard. |

The exam's list still uses the name Firepower. The product is now called Secure Firewall.

## On-device APIs, side by side

| | IOS XE | NX-OS |
| --- | --- | --- |
| NETCONF | `netconf-yang` | `feature netconf` |
| RESTCONF | `restconf`, and `ip http secure-server` | `feature restconf`, and `feature nxapi` |
| Commands over HTTPS | | NX-API CLI, with `feature nxapi`. It takes `show` and configuration commands, and answers in JSON or XML. |
| gNMI | Yes | Yes |
| Python on the device | In Guest Shell, a small Linux container | `python3`, with `cli()` and `clid()` to run commands |

The [YANG guide](@/blog/2026/ccna_automation_yang_restconf.md) covers NETCONF and RESTCONF properly.

## Where to get help: Cisco DevNet

| You want to | Use |
| --- | --- |
| Try an API without owning the equipment | **Sandbox**. Always-on sandboxes are shared, with limited rights. On-demand ones are yours alone for a while. You reserve both kinds, and they're free. |
| Find code that somebody has already written | **Code Exchange** |
| Learn step by step | **Learning Labs** |
| Look up an operation, its parameters and its answers | **API documentation** |
| Ask a question, or get support | The **community forums** |

Match the need to the resource. "I don't have a Catalyst Center to test my script on" means Sandbox, not Code Exchange.

## Test yourself

{{ <quiz id="ccnaauto-platforms" /> }}

## Sources

- Cisco: [Meraki](https://developer.cisco.com/meraki/api-v1/authorization/), [Catalyst Center](https://developer.cisco.com/docs/catalyst-center/), [ACI](https://developer.cisco.com/docs/aci/), [SD-WAN Manager](https://developer.cisco.com/docs/sdwan/) and [NSO](https://nso-docs.cisco.com/nso-basics/nso-at-a-glance)
- Cisco: [UCS Manager's XML API](https://www.cisco.com/c/en/us/td/docs/unified_computing/ucs/sw/api/UCSM_API_Guide/b_UCSM_API_Guide_3_1_chapter_01.html) and [Intersight](https://developer.cisco.com/docs/intersight/)
- Webex: [access tokens](https://developer.webex.com/admin/docs/getting-your-personal-access-token), [bots](https://developer.webex.com/messaging/docs/bots), [service apps](https://developer.webex.com/admin/docs/service-apps) and [the xAPI](https://developer.webex.com/devices/docs/api/v1/xapi). Cisco: [AXL](https://developer.cisco.com/docs/axl/axl-developer-guide/) and [UDS](https://developer.cisco.com/docs/user-data-services/).
- Cisco: [XDR](https://developer.cisco.com/docs/cisco-xdr/authentication/), [Firewall Management Center (PDF)](https://www.cisco.com/c/en/us/td/docs/security/firepower/10-0/API/REST/firepower_management_center_rest_api_quick_start_guide_10_0/Connecting_With_A_Client.pdf), [Secure Endpoint](https://developer.cisco.com/docs/secure-endpoint/), [ISE](https://developer.cisco.com/docs/identity-services-engine/v1/cisco-ise-api-framework), [Malware Analytics](https://developer.cisco.com/threat-grid/) and Secure Connect's [data sheet](https://www.cisco.com/c/en/us/products/collateral/plus-as-a-service/secure-connect-now-ds.html) and [API](https://developer.cisco.com/meraki/api-v1/get-organization-secure-connect-sites/)
- Cisco DevNet: [Sandbox](https://developer.cisco.com/docs/sandbox/) and [Code Exchange](https://developer.cisco.com/codeexchange/)

Next: [scripts for Cisco platforms](@/blog/2026/ccna_automation_scripts.md).
