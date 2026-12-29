+++
title = 'CCNA 14 - Virtual machines, containers and the cloud'
description = 'See how a virtual machine differs from a container, connect a VM host to a switch, and split one router in two with VRFs.'
date = '2026-12-28T05:40:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Switching', 'Virtualisation']

[extra]
search_title = "Virtual machines, containers and VRFs - CCNA 14"
keycap = 'VM'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Infrastructure'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Switch SW1 connects to a server, HV1, with a trunk. Inside HV1, a virtual switch connects VM1 in VLAN 10 and VM2 in VLAN 20.'
cols = 3
rows = 3
nodes = [
    { id = 'SW1', x = 2, y = 1, kind = 'switch' },
    { id = 'HV1', x = 2, y = 2, kind = 'switch', note = 'Virtual switch' },
    { id = 'VM1', x = 1, y = 3, kind = 'host', note = 'VLAN 10' },
    { id = 'VM2', x = 3, y = 3, kind = 'host', note = 'VLAN 20' },
]
links = [
    { from = 'SW1', to = 'HV1', label = 'Trunk' },
    { from = 'HV1', to = 'VM1' },
    { from = 'HV1', to = 'VM2' },
]
+++

A server doesn't need a box of its own. It can be virtual, and several can share one physical machine. That changes what's on the end of a switch port: one cable can lead to twenty servers in five VLANs.

**Exam topics:** 1.2 and 2.2.d in v2.0. 1.2.f and 1.12 in v1.1. VRFs and the cloud are only in v1.1.

## Virtual machines

A **virtual machine**, or VM, is a whole computer made of software. It has its own operating system, disk, memory and network card, and it doesn't know that it's sharing.

The program that makes this work is the **hypervisor**. It divides the real hardware between the virtual machines and keeps them apart.

| | Type 1 | Type 2 |
| --- | --- | --- |
| Runs on | The hardware itself | A normal operating system, as a program |
| Used for | Servers and data centres | Testing on your own computer |
| Examples | VMware ESXi, Microsoft Hyper-V, KVM | VirtualBox, VMware Workstation |

| Why people do it | What to watch for |
| --- | --- |
| Hardware that sat idle gets used | If the host fails, every virtual machine on it stops |
| You can add a server without buying hardware | They're easy to make and easy to forget |
| A virtual machine can be copied, saved and moved to another host | They compete for the same memory and disk |

## Containers

A **container** is smaller. It holds one program and the files it needs, and it shares the kernel of the machine it's on. The kernel is the core of the operating system.

| | Virtual machine | Container |
| --- | --- | --- |
| Has its own operating system | Yes | No. It shares the host's kernel |
| Size | Larger. It has a whole operating system | Smaller |
| Starts | Slower. It has to boot | Faster. There's no operating system to boot |
| Kept apart by | The hypervisor. Stronger | The kernel. Lighter |
| Run by | A hypervisor | A container engine, such as Docker |

They can be used together: containers running inside a virtual machine. **Kubernetes** runs containers across many machines.

Some Cisco switches and routers can run containers too, for small tools that need to be close to the network.

## The virtual switch

Virtual machines need a network, so the hypervisor has a **virtual switch**. It works like a real one, with VLANs and a MAC address table.

- Each virtual machine has a virtual network card, with its own MAC address.
- Two virtual machines on the same virtual switch, in the same VLAN, talk through the virtual switch. That traffic never reaches your real switch.
- To reach anything else, traffic leaves through the host's real network ports.

Remember the second point. If two servers on one host, in the same VLAN, can't reach each other, you won't find it by looking at the physical switch.

## Connect a VM host

The host's virtual machines are in several VLANs, so its port is a **trunk**. Allow only the VLANs they use.

```text
interface range f0/17 - 18
 description HV1
 switchport mode trunk
 switchport trunk native vlan 999
 switchport trunk allowed vlan 10,20
 switchport nonegotiate
 channel-group 2 mode active
```

Two links in a bundle keep the host online if one fails. LACP has to be turned on at the server too, and not every virtual switch supports it. If it doesn't, leave the links as two separate trunks and let the server share the load.

VMware's virtual switches don't run spanning tree, so you can skip the wait when the port comes up. On a trunk, the command has an extra word:

```text
interface port-channel 2
 spanning-tree portfast trunk
```

After that, `show mac address-table` shows several addresses on one port. That's normal here. Remember it if you use port security, which allows one address unless you say otherwise.

```text
SW1# show mac address-table dynamic
Vlan    Mac Address       Type        Ports
----    -----------       --------    -----
  10    0050.56a1.0001    DYNAMIC     Po2
  20    0050.56a1.0002    DYNAMIC     Po2
```

Addresses that start with `0050.56` belong to VMware, so they're a clue that you're looking at virtual machines.

## Split a router with VRFs

This part is only in v1.1.

A hypervisor makes one server act like several. A **VRF**, which stands for virtual routing and forwarding, does that for a router. Each VRF has its own routing table and its own interfaces, and traffic doesn't cross between them.

A provider can connect two customers who both use `10.0.0.0/24`, because each has a table of its own. A company can keep guests or cameras completely apart from everything else.

```text
vrf definition GUEST
 address-family ipv4
 exit-address-family
!
interface g0/2
 vrf forwarding GUEST
 ip address 10.0.0.1 255.255.255.0
 no shutdown
```

Run `vrf forwarding` before you set the address. If the interface already has one, the router removes it.

Interfaces that you don't put in a VRF stay in the **global** routing table. From then on, say which table you mean:

```text
show ip route vrf GUEST
ping vrf GUEST 10.0.0.20
```

If `show ip route` doesn't show a network that you know is connected, it may be in a VRF. The practice terminal in these guides doesn't have VRFs, so try this one in Packet Tracer or on a real router.

| | Splits | At layer |
| --- | --- | --- |
| VLAN | A switch | 2 |
| VRF | A router | 3 |
| Virtual machine | A server | All of it |

## The cloud

This part is only in v1.1. **On-premises** means the equipment is yours and in your building. **Cloud** means you rent it from someone else. The US standards body NIST lists five things that make something a cloud:

| Characteristic | In plain words |
| --- | --- |
| On-demand self-service | You can start a server yourself, with no phone call |
| Broad network access | You reach it over a network from ordinary devices |
| Resource pooling | Customers share the hardware without seeing each other |
| Rapid elasticity | It grows and shrinks as you need it |
| Measured service | Use is counted, and you can be charged for it |

### Who looks after what

| Model | You look after | They look after | Example |
| --- | --- | --- | --- |
| IaaS, infrastructure | The operating system and everything on it | Hardware and hypervisor | A virtual machine on AWS |
| PaaS, platform | Your program and its data | All that, and the operating system | A managed web app |
| SaaS, software | Your settings, users and data | Everything else | Webmail |

A cloud can be **public** (shared with other customers), **private** (for one company), or **hybrid** (some of each). NIST also lists **community**, which a group of organisations shares. You reach it over the internet, through a VPN, or through a private link that you rent.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| No virtual machine on the host can reach anything | The port is an access port, or the bundle is down |
| Only one VLAN's virtual machines are cut off | That VLAN isn't allowed on the trunk, or doesn't exist on the switch |
| A virtual machine stopped working after it moved | The new host's port doesn't carry its VLAN |
| The port is `err-disabled` | Port security counted more addresses than it allows, or BPDU guard saw a BPDU from a virtual machine |
| `show ip route` is missing a connected network | It's in a VRF |

## Practice lab

{{ <lab id="virtual-machines" /> }}

## Test yourself

{{ <exam id="virtual-machines" /> }}

## Next

[Guide 15, security basics](@/blog/2026/ccna_security.md), covers what all of this has to be protected from.

## Sources

- NIST: [what counts as a cloud](https://csrc.nist.gov/pubs/sp/800/145/final)
- Red Hat: [type 1 and type 2 hypervisors](https://www.redhat.com/en/topics/virtualization/what-is-a-hypervisor)
- Docker: [what a container is](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/)
- Kubernetes: [overview](https://kubernetes.io/docs/concepts/overview/)
- Cisco: [VRFs](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/mp_l3_vpns/configuration/xe-3s/mp-l3-vpns-xe-3s-book/mp-vpn-ipv4-ipv6.html) and [PortFast on a trunk](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/26-x/configuration_guide/lyr2/b_26x_lyr2_9300_cg/configuring_optional_spanning_tree_features.html)
- VMware: [BPDUs from a virtual machine](https://techdocs.broadcom.com/us/en/vmware-cis/vsphere/vsphere/8-0/vsphere-networking/troubleshooting-networking-configurations/bpdu-frames-from-a-virtual-machine-cause-denial-of-service-across-the-cluster.html)
