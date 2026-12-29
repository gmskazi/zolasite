+++
title = "CCNA Cybersecurity 2 - Security tools"
description = "Compare network, endpoint and application security, agents and agentless tools, SIEM and SOAR, and what changes in the cloud."
date = '2026-12-29T06:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "SIEM, SOAR, IDS and antivirus: CCNA Cybersecurity"
keycap = "SIEM"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Security concepts"
+++

A SOC has a lot of tools, and their names overlap. Sort them by where they sit and what they do, and they're easier to tell apart.

**Exam topics:** 1.2 comparing security deployments, and 3.1 endpoint technologies.

## Network, endpoint and application

| | Network security | Endpoint security | Application security |
| --- | --- | --- | --- |
| Where it sits | On the path between computers | On each computer or phone | In front of an app, or in its code |
| Examples | Firewall, network IPS, web proxy | Antivirus, host firewall, host IPS | Web application firewall, code scanning |
| Sees | Traffic from every device, even ones you don't manage | Files, processes, memory and logins | Requests to one app, and what they ask for |
| Misses | What's inside encrypted traffic, and what happens on a computer | Devices that don't have it installed | Everything outside that app |

You need all three. A network sensor can see a laptop talking to a strange address. Only something on the laptop can say which program did it.

## On the endpoint

| Tool | What it does | What to remember |
| --- | --- | --- |
| **Host-based intrusion detection** (HIDS) | Watches one computer's logs, files, processes and traffic, and raises alerts | It can see traffic after it's been decrypted. Checking files for changes only finds the change afterwards. |
| **Antimalware and antivirus** | Scans files when they're opened and on a schedule, then cleans or quarantines them | It needs new signatures all the time |
| **Host-based firewall** | Allows or blocks traffic in and out of one computer | It still works when the laptop leaves the office, and can stop malware from spreading to its neighbours |

They decide what's bad in three ways:

| Method | How it works | Good at | Weak at |
| --- | --- | --- | --- |
| **Signatures** | Compares with patterns of known malware | Known threats, with few mistakes | Anything new or changed |
| **Rules** | Somebody writes a condition, such as "Word must not start PowerShell" | Behaviour that you know is wrong | Things nobody wrote a rule for |
| **Predictive AI** | A model that's been trained on many good and bad files gives a new one a score | Malware that nobody has seen before | It can be wrong, and it can be hard to say why |

**Legacy antivirus** mostly used signatures. Newer endpoint protection adds rules, behaviour and machine learning, and records what happened so that you can investigate it.

**Allowlisting** turns the idea around. Only known good programs can run, and the rest are blocked. **Blocklisting** stops known bad ones, and lets the rest run.

A **sandbox** runs something with very few rights, so that it can't hurt the rest of the computer. Web browsers run each page's code in one.

## Agents, or no agents

| | Agent-based | Agentless |
| --- | --- | --- |
| How it works | A small program on each device collects data and sends it | A server connects to the device, or the device sends its own logs |
| Good for | Detail, taking action, and laptops that are away from the office | Printers, switches and other things you can't install software on |
| The catch | It has to be installed, updated and supported everywhere | It sees less, and often only now and then |

## Logs, SIEM and SOAR

| | Log management | SIEM | SOAR |
| --- | --- | --- | --- |
| Its job | Collects logs, stores them and lets you search | Brings together events from many sources and raises alerts | Runs a playbook when there's an alert |
| It answers | What happened on this server on Tuesday? | Do these five events add up to an attack? | What should we do about it? |
| Example | Keeps firewall logs for a year | Ten failed logins, then one that worked, then a new admin account | Looks up the address, blocks it, and opens a ticket |

SIEM is security information and event management. SOAR is security orchestration, automation and response. They're used together: the SIEM finds it, and the SOAR platform deals with it.

## Containers and virtual machines

| | Virtual machine | Container |
| --- | --- | --- |
| What it has | Its own operating system | Shares the host's kernel |
| Protect | Each guest, and the hypervisor under them all | The image, the host's kernel, and the system that runs them |
| Main worry | A break-out from a guest to the hypervisor | A bug in the shared kernel, or an old image with known holes |

Traffic between two virtual machines on the same host might never cross a physical switch. A sensor on the network won't see it, so you need one inside the virtual network.

You don't patch a running container. You fix the image, and start new containers from it.

## Security in the cloud

Who protects what depends on what you rent:

| | You look after | The provider looks after |
| --- | --- | --- |
| **IaaS**, such as virtual machines | Operating system, apps, data and accounts | Buildings, hardware and hypervisor |
| **PaaS**, such as a managed database | Your app, data and accounts | All that, and the operating system and platform |
| **SaaS**, such as web email | Your data and accounts | Nearly everything else |

Your data and who can log in are always yours. The security tools can be in the cloud too. A firewall, a web filter or a malware sandbox can all be a service that your traffic or files are sent to, which helps when people don't work in the office.

**Zero trust** fits this well. Being inside the network isn't a reason to trust anyone, so each request is checked for who's asking, from what device, and whether they need it.

## Test yourself

{{ <quiz id="ccnacbr-tools" /> }}

## Sources

- NIST: [SP 800-94, intrusion detection and prevention systems (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-94.pdf), [SP 800-83, malware on desktops and laptops (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-83r1.pdf) and [SP 800-41, firewalls (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-41r1.pdf)
- NIST: [SP 800-92, log management (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-92.pdf), [SP 800-167, allowlisting (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-167.pdf) and [the definition of a SIEM](https://csrc.nist.gov/glossary/term/security_information_and_event_management_tool)
- NIST: [SP 800-190, containers (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-190.pdf), [SP 800-145, cloud computing (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-145.pdf) and [SP 800-207, zero trust (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-207.pdf)
- Microsoft: [how Defender uses machine learning](https://learn.microsoft.com/en-us/defender-endpoint/next-generation-protection). Chromium: [its sandbox](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/design/sandbox.md).

Next: [access control and security terms](@/blog/2026/ccna_cybersecurity_access_control.md).
