+++
title = 'CCNA 20 - Ansible, Terraform and AI'
description = 'Run an Ansible playbook on two switches, see how Terraform differs, write a safe AI prompt, and judge what an AI agent suggests.'
date = '2026-12-28T05:10:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Automation', 'AI']

[extra]
search_title = "Ansible, Terraform and AI in networking - CCNA 20"
keycap = 'ansible'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Operations'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'CTRL, a Linux machine with Ansible, connects to SW1. SW1 connects to SW2. CTRL manages both switches with SSH.'
cols = 3
rows = 1
nodes = [
    { id = 'CTRL', x = 1, y = 1, kind = 'host', note = 'Ansible' },
    { id = 'SW1', x = 2, y = 1, kind = 'switch', note = '192.168.99.11' },
    { id = 'SW2', x = 3, y = 1, kind = 'switch', note = '192.168.99.12' },
]
links = [
    { from = 'CTRL', to = 'SW1', label = 'f0/15' },
    { from = 'SW1', to = 'SW2', label = 'f0/24' },
]
+++

This guide is about handing work over: first to a tool that does exactly what you wrote, then to one that might not. The first needs careful instructions. The second needs checking.

**Exam topics:** 5.1, 5.2 and 5.5 in v2.0. 6.4 and 6.6 in v1.1. Agents and prompts are only in v2.0. Terraform is only named in v1.1.

## Ansible

Ansible logs in to your devices and makes them match a file that you wrote. It runs on one Linux machine, called the **control node**. Nothing is installed on the switches: it uses SSH, just as you would. For Cisco devices, the control node also needs the `cisco.ios` collection and an SSH library. `ansible-pylibssh` is the one to choose.

| Word | What it is |
| --- | --- |
| Inventory | The list of devices, in groups |
| Playbook | A YAML file that says what to do, and to which group |
| Play | One part of a playbook, for one group |
| Task | One step, such as "this VLAN exists" |
| Module | The code that does the step. `cisco.ios.ios_config` changes Cisco IOS settings |

### The inventory

```text
[switches]
SW1 ansible_host=192.168.99.11
SW2 ansible_host=192.168.99.12

[switches:vars]
ansible_network_os=cisco.ios.ios
ansible_connection=ansible.netcommon.network_cli
ansible_user=automation
```

`[switches]` is a group. The second part is settings for everything in it.

There's no password in the file, on purpose. Use an SSH key, or keep it in **Ansible Vault**, which encrypts it.

### The playbook

```yaml
---
- name: Set up the voice VLAN
  hosts: switches
  gather_facts: false
  tasks:
    - name: VLAN 30 exists and has the right name
      cisco.ios.ios_config:
        parents: vlan 30
        lines:
          - name Voice
```

`hosts` is the group. `parents` is the line you'd type first, and `lines` go under it. YAML uses spaces to show what belongs to what, so the indents matter. Never use tabs.

### Run it

```text
ansible-playbook -i inventory.ini vlans.yml --check
ansible-playbook -i inventory.ini vlans.yml
```

`--check` says which switches would change, without changing them. Add `-v` to see the lines it would send. Read that first.

```text
PLAY RECAP *****************************************************
SW1         : ok=1    changed=1    unreachable=0    failed=0
SW2         : ok=1    changed=0    unreachable=0    failed=0
```

| Word | Means |
| --- | --- |
| `ok` | Steps that finished. It includes the ones that changed something |
| `changed` | Steps that had to change something |
| `unreachable` | Ansible couldn't connect |
| `failed` | A step didn't work. On Cisco devices, a failed login can count here too |

Here, SW1 needed the VLAN and SW2 already had it. Run it again and both say `changed=0`. That's called being **idempotent**: running it twice does no more than running it once.

VLANs have a catch. `ios_config` compares your lines with the running configuration, and a switch only keeps VLANs there in VTP transparent mode. That isn't the default. Run `vtp mode transparent` on the switches first, or this playbook says `changed=1` every time.

### One command, no playbook

To run something once on every switch, use `ansible` with a module:

```text
ansible switches -i inventory.ini -m cisco.ios.ios_command -a "commands='show clock'"
```

`ios_command` runs commands and shows the result. `ios_config` changes settings.

## Terraform

This part is for v1.1. Terraform also makes things match a file, but it began as a way to **build** cloud servers and networks.

```text
resource "iosxe_vlan" "voice" {
  vlan_id = 30
  name    = "Voice"
}
```

| Command | What it does |
| --- | --- |
| `terraform init` | Downloads the **provider**, which is the code for that kind of device |
| `terraform plan` | Shows what would be added, changed or removed |
| `terraform apply` | Does it |
| `terraform destroy` | Removes everything it made |

| | Ansible | Terraform |
| --- | --- | --- |
| Best at | Configuring what's already there | Creating and removing things |
| Written in | YAML | HCL, its own language |
| You describe | Steps, in order | The end result. It works out the order |
| Remembers what it made | No | Yes, in a **state file** |
| Agent on the device | No | No |

The state file can have passwords in it, and Terraform is lost without it. Keep it somewhere safe and shared, never in a public repository.

Older material also mentions **Puppet** and **Chef**. They usually need an agent on each device, which checks in with a server and pulls its settings. Ansible pushes.

## AI in network operations

**Machine learning** finds patterns in data without being told the rules. The kinds of AI below are built on it.

| Kind | What it does | In a network |
| --- | --- | --- |
| Predictive | Estimates what comes next, from what happened before | "This link will be full in three weeks" |
| Generative | Makes something new, such as text or code | Drafts an access list, or explains an error |
| Agentic | Works towards a goal in steps, using tools | Reads the logs, runs `show` commands, and suggests a fix |

A common job for predictive AI is a **baseline**: it learns what's normal for each hour of the week, and tells you when something isn't. That's better than a fixed limit, because Monday at 9 is always busy.

## Agentic AI

This part is only in v2.0.

A chatbot answers a question. An **agent** is given a goal and works out the steps: look, think, act, check, and go again until it's done.

Say you ask an agent why the Staff VLAN is slow. It might:

1. read the monitoring data and see errors on one link,
2. run `show interfaces` on both ends,
3. notice a duplex mismatch,
4. suggest a command to fix it,
5. ask you to approve it.

### How far to trust it

| Let it do this alone | Make it ask first |
| --- | --- |
| Read logs and counters | Change a setting |
| Run `show` commands | Restart anything |
| Open a ticket with what it found | Touch a firewall or a login |

Give an agent its own account with only the access it needs, and log everything it does. A person stays responsible for the change, whoever suggested it.

### Check what it suggests

Cisco says you may be asked to judge an agent's recommendation. Ask four things:

| Question | Example of a bad answer |
| --- | --- |
| Does it fit the evidence? | It blames DNS, but ping by address fails too |
| Is the command real, and in the right place? | It uses a command from another vendor |
| What else would it affect? | `switchport trunk allowed vlan 30` **replaces** the list. It needs `add` |
| Can it be undone? | It reloads the core switch in the middle of the day |

AI can be wrong and sound certain. Watch for a fix that removes a protection: turning off spanning tree to free a blocked port, or `permit ip any any` to make an application work. Each one makes the symptom go away.

## Write a good prompt

This part is only in v2.0. Cisco names four components:

| Component | Question | Example |
| --- | --- | --- |
| Persona | Who should it be? | "You're a senior network engineer." |
| Instructions | What should it do? | "Find why R1 and R2 aren't OSPF neighbours." |
| Output format | How should it answer? | "A table: cause, how to check, how to fix." |
| Data classification | What am I allowed to share? | "Internal. Names and addresses are changed." |

Put together:

```text
You're a senior network engineer who helps with Cisco IOS XE.

R1 and R2 are connected on 10.0.12.0/30 and don't become OSPF
neighbours. Ping between them works. The interface and OSPF
settings of both are below. Names and addresses are changed.

List the likely causes, most likely first, in a table with three
columns: cause, a show command to check it, and the fix. If you
need something I haven't given you, ask. Don't guess.
```

It has the facts, a clear job, and permission to say "I don't know".

### What not to paste

Decide what the data is **before** you decide what to ask.

| Class | Examples | In a public AI service? |
| --- | --- | --- |
| Public | A question about how OSPF works | Yes |
| Internal | Addresses, device names, diagrams | Only with details changed, and if your company allows it |
| Confidential | Passwords, keys, SNMP strings, customer data | Never |

A running configuration has all three in it. Remove the secrets, even the hashed ones, before it goes anywhere.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| `failed=1` or `unreachable=1` | Ansible couldn't connect (no route, SSH is off, wrong login), or the device refused the command. The message above says which |
| `changed=1` every single time | The line isn't written the way the device stores it, such as `int` for `interface`. For VLANs, the switch isn't in VTP transparent mode |
| A YAML error before anything runs | Indents that don't line up, or a tab |
| Someone's change keeps disappearing | They're editing the device, not the file |

## Practice lab

The switches are simulated, and so is Ansible. It has the parts that this guide covers.

{{ <lab id="ansible" /> }}

## Test yourself

{{ <exam id="automation-ai" /> }}

## Next

[Guide 21, troubleshooting](@/blog/2026/ccna_troubleshooting.md), brings everything together: one network, five faults, and nobody to tell you where to look.

## Sources

- Ansible: [ios_config](https://docs.ansible.com/projects/ansible/latest/collections/cisco/ios/ios_config_module.html), [connecting with SSH](https://docs.ansible.com/projects/ansible/latest/collections/ansible/netcommon/network_cli_connection.html) and [network problems](https://docs.ansible.com/projects/ansible/latest/network/user_guide/network_debug_troubleshooting.html)
- Terraform: [introduction](https://developer.hashicorp.com/terraform/intro), [secrets in the state file](https://developer.hashicorp.com/terraform/language/state/sensitive-data) and [how it began](https://www.hashicorp.com/en/resources/the-story-of-hashicorp-terraform-with-mitchell-hashimoto)
- Puppet: [its agent](https://www.puppet.com/docs/puppet/7/services_agent_unix.html)
- Chef: [overview](https://docs.chef.io/client/19/overview/chef_overview/)
- Cisco: [VLANs in the running configuration](https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-15/configuration_guide/vlan/b_1715_vlan_9300_cg/configuring_vlans.html) and [AI agents in operations](https://www.cisco.com/site/us/en/learn/topics/artificial-intelligence/what-is-agentic-operations-agenticops.html)
