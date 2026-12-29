+++
title = "CCNA Automation 8 - Scripts for Cisco platforms"
description = "Write short Python scripts that list devices and clients in Meraki and Catalyst Center, and manage spaces in Webex."
date = '2026-12-29T04:35:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Python"]

[extra]
search_title = "Meraki, Catalyst Center and Webex Python scripts"
keycap = "SDK"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "APIs and platforms"
+++

This guide puts it all together: real tasks on three Cisco platforms, with code you can adapt. It uses Meraki, Catalyst Center and Webex, and shows when to use a library and when plain `requests` will do.

**Exam topics:** 3.1 using a Cisco SDK, 3.9 getting devices and clients and managing Webex spaces, and 5.7 working out what a script does.

## Library or requests?

An **SDK** is a library made for one platform. It knows the URLs, logs you in, and often handles pages and rate limits.

| | With an SDK | With `requests` |
| --- | --- | --- |
| Logging in | Done for you | You send the header yourself |
| Pages | Often one argument | A loop that you write |
| Rate limits | Often waits and tries again | You check for 429 |
| New features | When the library is updated | As soon as the API has them |
| Works with | One platform | Anything |

To use an SDK that's new to you, find three things in its documentation: how to make the client object, the method's name, and what it needs.

## Meraki: devices and clients

The API gives you an ID at each level, and you use it to ask for the next one down:

### Organization → network → device or client

```python
import meraki

dashboard = meraki.DashboardAPI(suppress_logging=True)

for organization in dashboard.organizations.getOrganizations():
    print(organization["id"], organization["name"])

    devices = dashboard.organizations.getOrganizationDevices(organization["id"], total_pages="all")
    for device in devices:
        print("  ", device["name"], device["model"], device["serial"])

    for network in dashboard.organizations.getOrganizationNetworks(organization["id"], total_pages="all"):
        clients = dashboard.networks.getNetworkClients(network["id"], total_pages="all")
        for client in clients:
            print("  ", client["mac"], client["ip"], client["description"])
```

- With no key given, the library reads `MERAKI_DASHBOARD_API_KEY` from the environment.
- `total_pages="all"` gets every page.
- The methods are named after the operations in the API's documentation, such as `getOrganizationDevices`.

Without the library, the first request is this:

```python
headers = {"Authorization": f"Bearer {key}"}
response = requests.get("https://api.meraki.com/api/v1/organizations", headers=headers, timeout=10)
```

## Catalyst Center: devices and clients

Catalyst Center used to be called Cisco DNA Center, and `dna` is still in its URLs. There are two steps:

1. `POST` to `/dna/system/api/v1/auth/token` with basic authentication. The answer has a `Token`.
2. Send that in the `X-Auth-Token` header with every other request.

```python
import requests

base = "https://catalyst.lab.example.com"

login = requests.post(f"{base}/dna/system/api/v1/auth/token", auth=(user, password), timeout=10)
login.raise_for_status()
headers = {"X-Auth-Token": login.json()["Token"]}

response = requests.get(f"{base}/dna/intent/api/v1/network-device", headers=headers, timeout=10)
response.raise_for_status()
for device in response.json()["response"]:
    print(device["hostname"], device["managementIpAddress"], device["softwareVersion"])
```

Two details that are easy to get wrong:

- The token is under **`Token`**, with a capital T.
- The list is under **`response`**, not at the top of the answer.

To list clients, use `GET /dna/data/api/v1/clients` with the same header. You can add `startTime` and `endTime`, and set `type` to wired or wireless.

## List devices on the other platforms

Cisco's topic also names ACI, SD-WAN and NSO. You log in differently to each, and then one `GET` lists the devices:

| Platform | Request |
| --- | --- |
| ACI | `/api/class/fabricNode.json` |
| Catalyst SD-WAN Manager | `/dataservice/device` |
| NSO | `/restconf/data/tailf-ncs:devices/device` |

ACI puts its answer in a list called `imdata`, and each item is a `fabricNode` with its `attributes`. The script at the end of this guide reads `imdata` too.

## Webex: spaces, people and messages

What the Webex app calls a **space**, the API calls a **room**.

| To do this | Send |
| --- | --- |
| List your spaces | `GET /v1/rooms` |
| Make one | `POST /v1/rooms` with `title` |
| Add someone | `POST /v1/memberships` with `roomId` and `personEmail` |
| Post a message | `POST /v1/messages` with `roomId` and `text` or `markdown` |
| Send someone a direct message | `POST /v1/messages` with `toPersonEmail` and `text` |
| Read messages | `GET /v1/messages?roomId=…` |
| Remove someone | `DELETE /v1/memberships/{id}` |

```python
import os

import requests

base = "https://webexapis.com/v1"
headers = {"Authorization": f"Bearer {os.environ['WEBEX_ACCESS_TOKEN']}"}

room = requests.post(f"{base}/rooms", headers=headers, json={"title": "Change window"}, timeout=10)
room.raise_for_status()
room_id = room.json()["id"]

for path, body in [
    ("memberships", {"roomId": room_id, "personEmail": "kim@lab.example.com"}),
    ("messages", {"roomId": room_id, "markdown": "**SW1** restarts at 22:00"}),
]:
    response = requests.post(f"{base}/{path}", headers=headers, json=body, timeout=10)
    response.raise_for_status()
```

Lists come back under `items`, as in `response.json()["items"]`.

The community library `webexpythonsdk` does the same in fewer lines:

```python
from webexpythonsdk import WebexAPI

api = WebexAPI()
room = api.rooms.create("Change window")
api.memberships.create(roomId=room.id, personEmail="kim@lab.example.com")
api.messages.create(roomId=room.id, markdown="**SW1** restarts at 22:00")
```

## Work out what a script does

One of Cisco's topics is working out what a script automates. Look for these, in this order:

1. **The host name or base URL.** It tells you the platform.
2. **The login.** `X-Auth-Token` means Catalyst Center. `/api/aaaLogin.json` with classes such as `fvTenant` or `fabricNode` means ACI. A Nexus switch and UCS Manager use `aaaLogin` too, so check what comes after it. `/restconf/` means a device, or NSO.
3. **The methods.** All `GET` means that it only reads. A `POST` to log in doesn't change any settings either. Look for a `POST`, `PUT`, `PATCH` or `DELETE` after that.
4. **What moves from one request to the next**, such as a token or an ID.
5. **What's in the loop**, and what's printed or saved.

Here's one to try:

```python
session = requests.Session()
session.post(f"{apic}/api/aaaLogin.json", json={"aaaUser": {"attributes": {"name": user, "pwd": password}}})

tenants = session.get(f"{apic}/api/class/fvTenant.json").json()
for item in tenants["imdata"]:
    name = item["fvTenant"]["attributes"]["name"]
    if name not in ("common", "infra", "mgmt"):
        print(name)
```

It logs in to an ACI controller, gets every tenant, and prints the ones that aren't built in. The `Session` keeps the login cookie, so the second request has it too. Nothing is changed.

## Practice lab

{{ <rhel_lab id="ccnaauto-scripts" /> }}

## Test yourself

{{ <quiz id="ccnaauto-scripts" /> }}

## Sources

- Cisco: [the Meraki Dashboard API](https://developer.cisco.com/meraki/api-v1/), and its [Python library](https://github.com/meraki/dashboard-api-python)
- Cisco: [getting started with Catalyst Center's API](https://developer.cisco.com/docs/catalyst-center/)
- Cisco: [SD-WAN Manager's device list](https://developer.cisco.com/docs/sdwan/device-inventory/), [NSO's RESTCONF API](https://nso-docs.cisco.com/guides/development/core-concepts/northbound-apis/restconf-api.md), with [its device list on Cisco's forum](https://community.cisco.com/t5/nso-developer-hub-discussions/nso-restconf-request-of-devices-list/td-p/4453925), and [logging in to a Nexus switch](https://developer.cisco.com/docs/nx-os-n3k-n9k-api-ref-7-x/logging-in/)
- Webex: [the REST API](https://developer.webex.com/docs/getting-started)
- [webexpythonsdk](https://github.com/WebexCommunity/WebexPythonSDK), from the Webex community
- Cisco: [listing devices](https://developer.cisco.com/meraki/api-v1/get-organization-devices/) and [clients](https://developer.cisco.com/meraki/api-v1/get-network-clients/) in Meraki, and [the APIC's REST API](https://www.cisco.com/c/en/us/td/docs/dcn/aci/apic/all/apic-rest-api-configuration-guide/cisco-apic-rest-api-configuration-guide-42x-and-later/m_using_the_rest_api.html)

Next: [YANG, NETCONF and RESTCONF](@/blog/2026/ccna_automation_yang_restconf.md).
