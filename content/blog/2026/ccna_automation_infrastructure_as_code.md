+++
title = "CCNA Automation 13 - Infrastructure as code"
description = "What infrastructure as code means, how Ansible, Terraform and Cisco NSO compare, and how to read an Ansible playbook."
date = '2026-12-29T04:10:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Ansible"]

[extra]
search_title = "Ansible, Terraform and Cisco NSO: CCNA Automation"
keycap = "IaC"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Infrastructure"
+++

Infrastructure as code means that the settings of your network and servers live in files, and a tool makes the real thing match. This guide covers the idea, compares three tools, and shows how to read an Ansible playbook.

**Exam topics:** 5.5 infrastructure as code, 5.6 Ansible, Terraform and Cisco NSO, and 5.8 reading a playbook.

## The principles

- **The files are the truth.** To see how something should be set up, read the file. To change it, change the file.
- **They're kept in Git**, so every change has an author, a reason and a review, and you can go back.
- **Running it twice is safe.** If everything already matches, nothing changes. That's called being **idempotent**.
- **Every place is built the same way.** Test and production come from the same files, with different values.
- **Changes by hand cause drift.** That's when the real thing no longer matches the files. The next run puts it back, or shows you the difference.

There are two ways to write it:

| | Declarative | Imperative |
| --- | --- | --- |
| You say | What it should be like at the end | The steps to get there |
| For example | "VLAN 10 exists and is called STAFF" | "Go into config mode, then type `vlan 10`, then type `name STAFF`" |
| Who works out the steps | The tool | You |
| Tools | Terraform, NSO, and most Ansible modules | Shell scripts |

There are also two ways to replace things. A **mutable** server is updated where it is. An **immutable** one is never changed: you build a new one from a new image and swap it in, as you do with containers.

## Three tools

| | Ansible | Terraform | Cisco NSO |
| --- | --- | --- | --- |
| Best known for | Setting up servers and devices | Making and removing cloud resources | Services across networks with devices from many makers |
| Written in | YAML **playbooks** | HCL, its own language | YANG models for services, with XML templates, and Python or Java if they need logic |
| How it connects | SSH or an API, with **no agent** to install | A **provider** for each platform's API | A **network element driver** for each kind of device |
| Remembers what it made? | No, it looks each time | Yes, in a **state file** | Yes, in its configuration database |
| See changes first | `--check` | `terraform plan` | `commit dry-run` |
| If it fails halfway | Finished tasks stay done | Finished resources stay made | The whole change is **rolled back** |

The usual steps in Terraform are `init` to get the providers, `plan` to see what would change, `apply` to do it, and `destroy` to remove everything.

They aren't rivals so much as neighbours. A team might use Terraform to make the cloud servers, Ansible to set them up, and NSO to run services across the routers of several makers.

## Read an Ansible playbook

One of Cisco's topics is reading a playbook, so here's one to practice on. It's in YAML, and it's read from top to bottom:

{% raw %}

```yaml
---
- name: Set up the monitoring server
  hosts: monitoring
  become: true
  vars:
    monitor_user: netmon
  tasks:
    - name: Install the SNMP service and the web server
      ansible.builtin.package:
        name:
          - net-snmp
          - httpd
        state: present

    - name: Make sure the old agent is gone
      ansible.builtin.package:
        name: old-agent
        state: absent

    - name: Add the account the service runs as
      ansible.builtin.user:
        name: "{{ monitor_user }}"
        shell: /sbin/nologin

    - name: Copy the web server's settings
      ansible.builtin.template:
        src: status.conf.j2
        dest: /etc/httpd/conf.d/status.conf
      notify: Restart the web server

    - name: Start the web server now and after a restart
      ansible.builtin.service:
        name: httpd
        state: started
        enabled: true

  handlers:
    - name: Restart the web server
      ansible.builtin.service:
        name: httpd
        state: restarted
```

{% endraw %}

| Part | What it means |
| --- | --- |
| `hosts` | Which machines from the **inventory** this is for |
| `become: true` | Does the tasks as root |
| `vars` | Values to use later, as {% raw %}`{{ name }}`{% endraw %} |
| `tasks` | The steps, in order. Each one runs a **module**. |
| `state: present`, `absent` | It should be there, or it shouldn't |
| `state: started`, `stopped`, `restarted` | What a service should be doing now |
| `enabled: true` | The service starts when the machine does |
| `notify` | If this task changed something, run that handler at the end |
| `handlers` | Tasks that only run when they're notified, once each, after the others |

So it installs two packages, removes one, adds an account that can't log in, writes a config file, and starts the web server. The web server restarts only if the config file changed.

The recap says what happened on each machine. The first time you run it, on a server that never had the old agent, it looks like this:

```text
PLAY RECAP *********************************************************************
mon1   : ok=7    changed=5    unreachable=0    failed=0    skipped=0    rescued=0    ignored=0
```

`ok` counts Ansible's own first step, which gathers facts, and the handler at the end. `changed` is how many tasks altered something. Run it again and it should be 0. `unreachable` means that Ansible couldn't log in, and `failed` means that a task stopped with an error.

For network devices, the modules come from collections such as `cisco.ios`:

```yaml
- name: VLANs on the access switches
  hosts: access_switches
  gather_facts: false
  tasks:
    - name: Make sure the staff VLAN exists
      cisco.ios.ios_vlans:
        config:
          - vlan_id: 10
            name: STAFF
        state: merged
```

`merged` adds this to what's there. `replaced`, `overridden` and `deleted` are its stronger relatives. Read the module's page before you use those, because they can remove settings that you didn't mention.

If you want to go deeper into Ansible, the [RHCE guides](@/blog/2026/rhce_setup.md) cover it from the beginning.

## Practice lab

{{ <rhel_lab id="ccnaauto-ansible" /> }}

## Test yourself

{{ <quiz id="ccnaauto-iac" /> }}

## Sources

- Ansible: [introduction to playbooks](https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_intro.html), [handlers](https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_handlers.html) and [the ios_vlans module](https://docs.ansible.com/ansible/latest/collections/cisco/ios/ios_vlans_module.html)
- HashiCorp: [introduction to Terraform](https://developer.hashicorp.com/terraform/intro)
- Cisco: [NSO at a glance](https://nso-docs.cisco.com/nso-basics/nso-at-a-glance)

Next: [networking for automation](@/blog/2026/ccna_automation_networking.md).
