+++
title = 'CCNA 19 - Controllers, REST APIs and JSON'
description = 'Compare ways to manage a network, see what a controller changes, and read a REST request and its JSON reply with confidence.'
date = '2026-12-28T05:15:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Automation']

[extra]
search_title = "SDN controllers, REST APIs and JSON - CCNA 19"
keycap = 'API'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Operations'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'A script talks to a controller through its northbound interface. The controller talks to R1, SW1 and SW2 through its southbound interface.'
cols = 3
rows = 3
nodes = [
    { id = 'Script', x = 2, y = 1, kind = 'host' },
    { id = 'Controller', x = 2, y = 2, kind = 'host' },
    { id = 'R1', x = 1, y = 3, kind = 'router' },
    { id = 'SW1', x = 2, y = 3, kind = 'switch' },
    { id = 'SW2', x = 3, y = 3, kind = 'switch' },
]
links = [
    { from = 'Script', to = 'Controller', label = 'Northbound' },
    { from = 'Controller', to = 'R1' },
    { from = 'Controller', to = 'SW1', label = 'Southbound' },
    { from = 'Controller', to = 'SW2' },
]
+++

Logging in to one switch is fine. Logging in to two hundred, to change the same line, is slow, and it's easy to make a mistake. This guide covers the other ways to do it.

There's no programming here. You need to know what each approach is for, and to read a request and its answer.

**Exam topics:** 5.3 in v2.0. 2.8, 6.1, 6.2, 6.3, 6.5 and 6.7 in v1.1. For v2.0, the next section is the one that matters.

## Five ways to manage a network

| Approach | How it works | Good for | The catch |
| --- | --- | --- | --- |
| Device-based | Log in to each device | A few devices, and finding faults | Slow, and settings drift apart |
| Controller-based | One system on your site sets up every device | A campus or data centre | You have to run and protect the controller |
| Cloud-based | The same, but the provider runs it | Many small sites | You need internet access to make changes, and usually a subscription |
| Automation-based | Tools such as Ansible run the same steps on many devices | Repeated jobs across a mix of equipment | Someone has to write and look after the steps |
| Infrastructure as code | The settings live in files, and a tool makes the network match them | Teams that want a history and a review of every change | Changes made by hand get overwritten |

They overlap. Infrastructure as code is automation, plus a rule: **the files are the truth**. If you want to know how the network should be, read the files. If you want to change it, change the files.

The files are kept in **Git**, so you can see who changed what, when and why, and go back.

### What automation changes

| By hand | Automated |
| --- | --- |
| Each device ends up slightly different | Every device gets the same settings |
| Time grows with the number of devices | Time barely changes |
| A mistake affects one device | A mistake affects all of them at once |

The last row is why you test on one device first.

## Ways in to a device

v1.1 asks you to compare these.

| Method | Encrypted | Notes |
| --- | --- | --- |
| Console | Not needed. It's a direct cable | Works with no address and no network |
| Telnet, TCP 23 | No | Don't use it |
| SSH, TCP 22 | Yes | The normal way in |
| HTTP, TCP 80 | No | A web page for the device. Turn it off |
| HTTPS, TCP 443 | Yes | The same page, protected |
| Cloud managed | Yes | The device calls out to the provider, so you don't open a port |

**TACACS+** and **RADIUS** aren't ways in. They're how the device checks your login, whichever way you came. [Guide 4](@/blog/2026/ccna_first_setup.md) compares them.

## Three planes

Everything a network device does fits in one of three groups.

| Plane | Its job | Examples |
| --- | --- | --- |
| Data | Moves packets | Looking up a route, changing a MAC address, applying an ACL |
| Control | Decides where they should go | OSPF, ARP, spanning tree |
| Management | Lets you look after the device | SSH, SNMP, syslog |

In a **traditional** network, every router has its own control plane. They swap information and each one works out its own answer.

In a **software-defined** network, or SDN, a controller does some or all of that job for everybody. The devices keep the data plane. How much moves depends on the product. Many controllers leave OSPF running on the devices, and take over the settings and policy.

| | Traditional | Controller-based |
| --- | --- | --- |
| Settings | On each device | In one place, pushed out |
| Control plane | On every device | Some or all of it is central |
| A new site | Set up each device | Plug it in, and it's set up for you |
| Seeing the whole network | You put it together yourself | The controller already has it |

### Northbound and southbound

Think of the controller in the middle of the page, with programs above it and devices below.

| Interface | Between | Usually |
| --- | --- | --- |
| Northbound | The controller and your programs | A REST API |
| Southbound | The controller and the devices | NETCONF, RESTCONF, OpenFlow, or even SSH and SNMP |

### Overlay, underlay and fabric

| Term | What it is |
| --- | --- |
| Underlay | The real switches and cables, and the routing that joins them. Its only job is to connect everything |
| Overlay | A virtual network of tunnels on top. People's traffic goes here, often in VXLAN |
| Fabric | The two together, run as one system |

The underlay is kept simple. You can add a network to the overlay without touching it.

### Cisco's controllers

| Product | Looks after |
| --- | --- |
| Catalyst Center (it used to be DNA Center) | Campus networks |
| APIC, the controller for ACI | Data centres |
| Catalyst SD-WAN Manager (it used to be vManage) | Links between sites |
| Meraki dashboard | Cloud-managed networks |

Older study material uses the older names.

## REST APIs

An **API** is a way for one program to ask another to do something. **REST** is a style of API that uses HTTP, just like a browser.

It's **stateless**: the server doesn't remember your last request. Each one has to carry everything it needs, including proof of who you are.

### What you want to do

**CRUD** is the four things you can do with data. Each one has an HTTP method.

| CRUD | HTTP method | What it does |
| --- | --- | --- |
| Create | `POST` | Makes something new |
| Read | `GET` | Fetches it. Changes nothing |
| Update | `PUT` | Replaces all of it |
| Update | `PATCH` | Changes part of it |
| Delete | `DELETE` | Removes it |

### What it looks like

```text
GET /dna/intent/api/v1/network-device?hostname=SW1 HTTP/1.1
Host: controller.lab.local
Accept: application/json
X-Auth-Token: eyJhbGciOi...
```

| Part | Here |
| --- | --- |
| Method | `GET` |
| Path to what you want | `/dna/intent/api/v1/network-device` |
| Filter | `hostname=SW1`, after the `?` |
| Headers | The format you'd like back, and your token |

### What comes back

The first digit tells you who has to fix it.

| Code | Means | Common ones |
| --- | --- | --- |
| 2xx | It worked | 200 OK, 201 Created, 204 No Content |
| 3xx | Look somewhere else | 301 Moved Permanently |
| 4xx | Your request is wrong | 400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found |
| 5xx | The server has a problem | 500 Internal Server Error, 503 Service Unavailable |

401 means "I don't know who you are". 403 means "I know who you are, and you're not allowed".

### Proving who you are

| Type | How it works |
| --- | --- |
| Basic | A username and password with every request. Only safe over HTTPS |
| API key | A long secret that identifies your program |
| Token, also called bearer | You log in once and get a token that expires |
| OAuth 2.0 | Another system checks you, and gives your program limited access |

Treat keys and tokens like passwords. Never put them in a script that you share.

## JSON

JSON is a way to write data as text. The request above asks for it. This describes one router:

```json
{
  "hostname": "R1",
  "uptimeDays": 41,
  "managed": true,
  "location": null,
  "interfaces": [
    { "name": "g0/0", "vlans": [10, 20], "up": true },
    { "name": "g0/1", "vlans": [], "up": false }
  ]
}
```

| You see | It's called | Rules |
| --- | --- | --- |
| `{ }` | An object | A set of names and values |
| `[ ]` | An array | A list, in order |
| `"hostname": "R1"` | A key and its value | The key always has double quotes |
| `"R1"` | A string | Text. Double quotes, never single |
| `41` | A number | No quotes |
| `true` or `false` | A boolean | No quotes, and lower case |
| `null` | Nothing | No quotes |

Commas go **between** items, never after the last one. `"10"` is text and `10` is a number, so look for the quotes.

To find a value, follow the path. The second interface's name is `interfaces`, then item 1, then `name`. Lists count from 0, so item 1 is the second.

### Two other formats

| Format | Looks like | Used by |
| --- | --- | --- |
| JSON | `{"vlan": 10}` | REST APIs |
| XML | `<vlan>10</vlan>` | NETCONF |
| YAML | `vlan: 10` | Ansible |

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| 401 | The token is missing, wrong or expired |
| 403 | Your account isn't allowed to do that |
| 404 | The path is wrong, or that item doesn't exist |
| 400 | The JSON has a mistake. Check commas and quotes |
| Nothing at all | The controller can't be reached. Start with ping, as always |

## Test yourself

There's no lab in this guide. The next one has you change two switches from a script.

{{ <exam id="controllers" /> }}

## Next

[Guide 20, Ansible, Terraform and AI](@/blog/2026/ccna_ansible_terraform_ai.md), puts automation to work on the switches from earlier guides.

## Sources

- Internet standards: [RFC 9110, HTTP](https://www.rfc-editor.org/rfc/rfc9110.html), [RFC 5789, PATCH](https://www.rfc-editor.org/rfc/rfc5789.html), [RFC 8259, JSON](https://www.rfc-editor.org/rfc/rfc8259.html) and [RFC 6241, NETCONF](https://www.rfc-editor.org/rfc/rfc6241.html)
- Cisco: [northbound and southbound](https://developer.cisco.com/docs/nx-os/controller-layer/), [SD-Access](https://www.cisco.com/c/en/us/td/docs/solutions/CVD/Campus/cisco-sda-design-guide.html), [the Catalyst Center request](https://developer.cisco.com/docs/catalyst-center/get-device-list/), [SD-WAN Manager's new name](https://www.cisco.com/c/en/us/td/docs/routers/sdwan/release/notes/controllers-20-12/rel-notes-controllers-20-12.html) and [and Catalyst Center's](https://blogs.cisco.com/developer/cisco-dna-center-has-a-new-name-and-new-features)
