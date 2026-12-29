+++
title = 'CCNA 13 - Wireless controllers and setting up a WLAN'
description = 'Connect access points and a controller to a switch, choose an AP mode, and create a WPA2 network in the controller GUI.'
date = '2026-12-28T05:45:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Wireless', 'Switching']

[extra]
search_title = "Cisco WLC, AP modes and WLAN setup - CCNA 13"
keycap = 'WLC'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Switching'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Access point AP1 connects to switch SW1 with an access port. The wireless controller, WLC, connects to SW1 with a trunk made of two links.'
cols = 3
rows = 2
nodes = [
    { id = 'SW1', x = 2, y = 1, kind = 'switch' },
    { id = 'AP1', x = 1, y = 2, kind = 'host', note = '192.168.99.30' },
    { id = 'WLC', x = 3, y = 2, kind = 'host', note = '192.168.99.5' },
]
links = [
    { from = 'SW1', to = 'AP1', label = 'Access' },
    { from = 'SW1', to = 'WLC', label = 'Trunk x2' },
]
+++

One access point is easy to look after. With fifty, you don't want to log in to each one to change a password. A wireless controller sets them all up from one place.

This guide connects the wires, then creates the Wi-Fi network in the controller's web page.

**Exam topics:** 2.2.b in v2.0. 2.6, 2.7, 2.9 and 5.10 in v1.1. For v2.0, the switch ports are the part that matters. AP modes and the controller's web page are only in v1.1.

## Three ways to run access points

| Architecture | Where the settings live | Suits |
| --- | --- | --- |
| Autonomous | On each access point | One or two access points |
| Cloud-based | In a provider's service, such as Cisco Meraki | Many small sites with no technical staff |
| Controller-based | On a wireless LAN controller, or WLC | A campus or a large office |

A controller can be a box, a virtual machine, or software inside a switch.

### Split-MAC

With a controller, the work is split in two. Jobs that can't wait stay on the access point. Jobs that need to see the whole network go to the controller.

| Access point | Controller |
| --- | --- |
| Sends beacons and answers probes | Lets clients join and roam |
| Encrypts and decrypts frames on the air | Checks logins |
| Acknowledges and resends frames | Chooses channels and power for every access point |

### CAPWAP

The access point and the controller talk through a tunnel called **CAPWAP**. It has two parts:

| | UDP port | Carries |
| --- | --- | --- |
| Control | 5246 | Settings and status. Encrypted, apart from the first discovery messages |
| Data | 5247 | Clients' traffic. Encryption is optional |

The tunnel crosses routers, so the access point and the controller can be in different networks. The access point finds the controller with a broadcast, DHCP option 43, a DNS name, or an address it remembers from last time.

## Which kind of switch port?

Both exams cover this. The answer depends on where the client's traffic leaves the access point.

| Device | Port | Why |
| --- | --- | --- |
| AP that tunnels everything to a controller | Access | The switch only sees one thing: the access point talking to the controller |
| AP that sends traffic straight to the switch (FlexConnect with local switching) | Trunk | Each SSID's VLAN comes out here |
| Autonomous AP with several SSIDs | Trunk | The same reason |
| Controller | Trunk | Every client VLAN comes out here |

For an access point that tunnels to a controller:

```text
interface f0/2
 description AP1
 switchport mode access
 switchport access vlan 99
 spanning-tree portfast
 power inline auto
```

`power inline auto` is the default. It gives power to a device that asks for it.

FlexConnect and autonomous access points can use a trunk. Here, the management VLAN is the native one:

```text
interface f0/3
 switchport mode trunk
 switchport trunk native vlan 99
 switchport trunk allowed vlan 10,20,99
```

### Connect the controller

A controller can have several links in one bundle, called a **LAG**.

```text
interface range f0/21 - 22
 description WLC
 switchport mode trunk
 switchport trunk native vlan 999
 switchport trunk allowed vlan 10,20,99
 channel-group 1 mode on
```

Older controllers, which run **AireOS**, don't use LACP, so the switch has to use `mode on`. Newer ones, the **Catalyst 9800** series, can use LACP too, so the switch can use `mode active`.

### Ports and interfaces on the controller

On AireOS, a **port** is a real socket. An **interface** is a setting inside the controller.

| Interface | What it's for |
| --- | --- |
| Management | Logging in, and talking to access points |
| Dynamic | One for each client VLAN. You make these yourself |
| Virtual | Web logins and roaming. The same address on every controller |
| Service port | Managing the box when the network is down |

A WLAN is tied to an interface, and that decides which VLAN its clients join.

## AP modes

This part is only in v1.1. The mode decides what the access point's radio does.

| Mode | What it does | Serves clients? |
| --- | --- | --- |
| Local | The default. Tunnels all traffic to the controller | Yes |
| FlexConnect | For branches. Can send traffic straight to the local switch, and keeps going if the controller is out of reach | Yes |
| Bridge or mesh | Links to another access point by radio, where there's no cable | Yes |
| Monitor | Scans for problems and attacks | No |
| Sniffer | Captures one channel and sends it to a PC with Wireshark | No |
| Rogue detector | Listens on the wire for access points that shouldn't be there. Only on older models | No |
| SE-Connect | Sends a picture of the radio spectrum to an analysis tool | No |

## Create a WLAN in the GUI

v1.1 expects you to recognise these screens. The names below are from AireOS. A Catalyst 9800 uses different ones.

**First, make the interface.** Go to **Controller > Interfaces > New**. Give it a name, such as `staff`, and VLAN ID 10. Then add its IP address, mask and gateway, and a DHCP server.

**Then make the WLAN.** Go to **WLANs > Create New > Go**. Add a profile name and the SSID, and choose **Apply**. Four of its tabs matter here.

| Tab | Set this | Watch out for |
| --- | --- | --- |
| General | Status: Enabled. Interface: `staff` | A new WLAN is disabled. Check the interface too, because it decides the VLAN |
| Security | Layer 2 Security: WPA+WPA2. WPA2 Policy with AES. PSK: Enable, and the password | 802.1X is on by default. Turn it off if you use a PSK |
| QoS | Silver for normal use | Platinum is only for voice |
| Advanced | Leave most of it | See the table below |

A PSK in ASCII is 8 to 63 characters. In hex, it's exactly 64.

### QoS profiles

| Profile | For |
| --- | --- |
| Platinum | Voice |
| Gold | Video |
| Silver | Everything else. The default |
| Bronze | Background traffic, such as guests' downloads |

### Advanced settings worth knowing

| Setting | What it does |
| --- | --- |
| Session timeout | Makes clients log in again after this many seconds |
| Allow AAA override | Lets the RADIUS server choose the client's VLAN |
| Client exclusion | Blocks a client for a while after several failed tries |
| P2P blocking | Stops clients on this WLAN from reaching each other. Good for guests |
| FlexConnect local switching | Sends this WLAN's traffic straight to the local switch |

### The same job on a Catalyst 9800

The steps are split up differently. Go to **Configuration > Tags & Profiles**.

| Piece | Holds |
| --- | --- |
| WLAN profile | The SSID and the security settings |
| Policy profile | The VLAN, QoS and timeouts |
| Policy tag | Pairs a WLAN profile with a policy profile |

Then you put the policy tag on the access points. If a new SSID doesn't appear, check the tag first.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| The access point has no lights | No PoE on the port, or not enough left. Check `show power inline` |
| It has power but never joins the controller | Wrong VLAN, no address, or UDP 5246 and 5247 are blocked |
| The bundle to an older controller stays down | The switch is using LACP. Change it to `mode on` |
| The SSID doesn't appear | The WLAN is disabled, or on a 9800, the policy tag is missing |
| Clients get addresses from the wrong network | The WLAN is still on the management interface |
| Clients connect but get no address | The trunk to the controller doesn't allow their VLAN |

## Practice lab

This lab is the wired side: the access point's port, and the bundle to the controller.

{{ <lab id="wireless-ports" /> }}

## Test yourself

{{ <exam id="wireless-controllers" /> }}

## Next

[Guide 14, virtual machines](@/blog/2026/ccna_virtual_machines.md), connects another device that carries several VLANs on one cable: a server full of virtual ones.

## Sources

- Cisco: [AP modes](https://www.cisco.com/c/en/us/td/docs/wireless/controller/8-5/config-guide/b_cg85/managing_aps.html), [ports and interfaces](https://www.cisco.com/c/en/us/td/docs/wireless/controller/8-10/config-guide/b_cg810/ports_and_interfaces.html), [WLANs](https://www.cisco.com/c/en/us/td/docs/wireless/controller/8-10/config-guide/b_cg810/wlans.html), [WLAN security](https://www.cisco.com/c/en/us/td/docs/wireless/controller/8-10/config-guide/b_cg810/wlan_security.html), [wireless QoS](https://www.cisco.com/c/en/us/td/docs/wireless/controller/8-10/config-guide/b_cg810/wireless_quality_of_service.html), [VLANs on a controller](https://www.cisco.com/c/en/us/support/docs/wireless-mobility/wireless-vlan/68100-wlan-controllers-vlans.html) and [Catalyst 9800 best practices](https://www.cisco.com/c/en/us/td/docs/wireless/controller/9800/technical-reference/c9800-best-practices.html)
- Internet standards: [RFC 5415, CAPWAP](https://www.rfc-editor.org/rfc/rfc5415.html)
