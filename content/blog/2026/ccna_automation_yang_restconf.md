+++
title = "CCNA Automation 9 - YANG, NETCONF and RESTCONF"
description = "Read a YANG model and its tree, compare NETCONF with RESTCONF, and change a router's interfaces with curl and Python."
date = '2026-12-29T04:30:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Automation"]

[extra]
search_title = "YANG, NETCONF and RESTCONF explained: CCNA Automation"
keycap = "YANG"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Infrastructure"
+++

Reading a device's `show` output with a script is fragile, because it was written for people. Model-driven programmability gives you the same facts as proper data. This guide covers the model language, YANG, and two ways to use it: NETCONF and RESTCONF.

**Exam topics:** 3.6 device-level APIs, 3.8 and 5.1 model-driven programmability, 5.10 reading a NETCONF or RESTCONF answer, and 5.11 reading YANG.

## Why models help

| With the command line | With a model |
| --- | --- |
| Output is text, laid out for people | Data has names and types |
| A new software version can move a column and break your script | The model says exactly what's there |
| You find a mistake when the device rejects a line | A value can be checked against the model before it's sent |
| Every maker's commands are different | Standard models work across makers |
| A change can stop halfway | NETCONF can apply all of it, or none |

There are three layers, and it helps to keep them apart:

| Layer | What it's for | Examples |
| --- | --- | --- |
| Model | Says what the data looks like | YANG |
| Encoding | Writes the data as text | XML, JSON |
| Protocol | Carries it to the device and back | NETCONF, RESTCONF, gNMI |

## Read a YANG model

YANG describes data. It doesn't hold any. Here's a small module made for this guide:

```yang
module lab-interfaces {
  namespace "urn:example:lab-interfaces";
  prefix lab;

  container interfaces {
    list interface {
      key "name";

      leaf name {
        type string;
      }
      leaf description {
        type string;
      }
      leaf enabled {
        type boolean;
        default "true";
      }
      leaf-list allowed-vlan {
        type uint16 {
          range "1..4094";
        }
      }
      leaf oper-status {
        type enumeration {
          enum up;
          enum down;
        }
        config false;
      }
    }
  }
}
```

| Statement | What it means |
| --- | --- |
| `module` | One file of definitions. Its `namespace` makes its names unique. |
| `container` | Groups things together. It has no value of its own. |
| `list` | Many entries, each found by its `key` |
| `leaf` | One value, with a type |
| `leaf-list` | Many values of the same type |
| `type`, `range`, `default` | What's allowed, and what it is if you don't say |
| `config false` | It can be read but not set, such as a counter or a state |
| `import` | Uses definitions from another module |
| `augment` | Adds to another module's tree |

The tool `pyang` draws the same module as a tree, which is quicker to read:

```text
module: lab-interfaces
  +--rw interfaces
     +--rw interface* [name]
        +--rw name            string
        +--rw description?    string
        +--rw enabled?        boolean
        +--rw allowed-vlan*   uint16
        +--ro oper-status?    enumeration
```

| Symbol | Meaning |
| --- | --- |
| `rw` | Can be read and set |
| `ro` | Can only be read |
| `*` | A list, or a leaf-list |
| `[name]` | The list's key |
| `?` | Optional |

There are three families of model. **IETF** models are standards, such as `ietf-interfaces`. **OpenConfig** models are written by a group of network operators. **Native** models come from the maker, such as `Cisco-IOS-XE-native`, and cover features that the others don't.

## NETCONF

NETCONF runs over SSH, on TCP port 830. Each message is a remote procedure call in XML, and gets a reply.

| Operation | What it does |
| --- | --- |
| `<get-config>` | Reads configuration from a datastore |
| `<get>` | Reads the running configuration and the state |
| `<edit-config>` | Changes configuration. It can merge, replace, create, delete or remove. |
| `<copy-config>`, `<delete-config>` | Copies or deletes a whole datastore |
| `<lock>`, `<unlock>` | Stops others changing it while you work |
| `<commit>` | Makes the candidate configuration the running one |
| `<close-session>`, `<kill-session>` | Ends your session, or somebody else's |

A **datastore** is a complete set of configuration. `running` is in use now, `startup` is loaded when the device starts, and `candidate` is a draft that you can check and then commit. Not every device has all three.

This asks for one interface:

```xml
<rpc message-id="101" xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <get-config>
    <source><running/></source>
    <filter>
      <interfaces xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces">
        <interface><name>GigabitEthernet2</name></interface>
      </interfaces>
    </filter>
  </get-config>
</rpc>
```

And this is an answer:

```xml
<rpc-reply message-id="101" xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <data>
    <interfaces xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces">
      <interface>
        <name>GigabitEthernet2</name>
        <description>To the switches</description>
        <type xmlns:ianaift="urn:ietf:params:xml:ns:yang:iana-if-type">ianaift:ethernetCsmacd</type>
        <enabled>true</enabled>
        <ipv4 xmlns="urn:ietf:params:xml:ns:yang:ietf-ip">
          <address>
            <ip>10.1.10.1</ip>
            <netmask>255.255.255.0</netmask>
          </address>
        </ipv4>
      </interface>
    </interfaces>
  </data>
</rpc-reply>
```

- `message-id` matches the answer to the question.
- `<data>` holds what you asked for.
- A change that works gives `<ok/>`, and one that doesn't gives `<rpc-error>` with the reason.

In Python, one library for this is `ncclient`.

## RESTCONF

RESTCONF gives you the same models over HTTPS, in the style of a REST API. You can use `curl` and `requests`, and ask for JSON or XML.

```text
https://router1.lab.example.com/restconf/data/ietf-interfaces:interfaces/interface=GigabitEthernet2
        |                       |             |                           |
        the device              the root      module:container            list=key
```

A `/` inside a name has to be written as `%2F`, so `GigabitEthernet0/0/1` becomes `GigabitEthernet0%2F0%2F1`.

| Method | What it does | Close to, in NETCONF | When it works |
| --- | --- | --- | --- |
| `GET` | Reads | `<get>`, `<get-config>` | 200 |
| `POST` | Creates. It's an error if it's there already. | `create` | 201 |
| `PUT` | Creates or replaces | `create`, `replace` | 201 or 204 |
| `PATCH` | Merges your changes in | `merge` | 200 or 204 |
| `DELETE` | Deletes | `delete` | 204 |

The headers have their own media types: `application/yang-data+json` and `application/yang-data+xml`. The first is for JSON. Cisco's NX-OS examples write them with a dot, as in `application/yang.data+json`.

```bash
curl -k -u dev:practice -H 'Accept: application/yang-data+json' \
  https://router1.lab.example.com/restconf/data/ietf-interfaces:interfaces/interface=GigabitEthernet2
```

```json
{
  "ietf-interfaces:interface": {
    "name": "GigabitEthernet2",
    "description": "To the switches",
    "type": "iana-if-type:ethernetCsmacd",
    "enabled": true,
    "ietf-ip:ipv4": {
      "address": [
        {
          "ip": "10.1.10.1",
          "netmask": "255.255.255.0"
        }
      ]
    },
    "ietf-ip:ipv6": {}
  }
}
```

The part before each colon is the module that the name comes from. `ietf-ip` appears because that module **augments** `ietf-interfaces`: it adds addresses to interfaces that another module describes.

Be careful with `PUT` on something that exists. It replaces all of it, so anything you leave out is removed. `PATCH` is safer for a small change.

| | NETCONF | RESTCONF |
| --- | --- | --- |
| Runs over | SSH, port 830 | HTTPS, usually port 443 |
| Data | XML | JSON or XML |
| Can choose a datastore | Yes | Not in the basic standard. The device works that out. |
| Can lock | Yes | No |
| Several changes as one | Yes, over many requests, with a candidate datastore and `<commit>` | Only what fits in one request |
| Good for | Careful changes to many settings | Quick scripts and web tools |

## On Cisco devices

| Platform | Turn on NETCONF | Turn on RESTCONF |
| --- | --- | --- |
| IOS XE | `netconf-yang` | `restconf`, and `ip http secure-server` |
| NX-OS | `feature netconf` | `feature restconf`, and `feature nxapi` |

On IOS XE you also need a user with privilege level 15. NX-OS uses roles, and `network-admin` can do everything.

NX-OS has two more ways in, both under the name **NX-API**. NX-API CLI takes ordinary commands over HTTPS, and answers in JSON or XML. NX-API REST works on the switch's own tree of objects.

Both systems also have **gNMI**, which carries YANG data over gRPC. One use is **streaming telemetry**, where a device sends its counters as they change and nobody has to ask.

## Practice lab

{{ <rhel_lab id="ccnaauto-restconf" /> }}

## Test yourself

{{ <quiz id="ccnaauto-restconf" /> }}

## Sources

- IETF: [RFC 7950, YANG](https://www.rfc-editor.org/rfc/rfc7950), and [RFC 8340, tree diagrams](https://www.rfc-editor.org/rfc/rfc8340)
- IETF: [RFC 6241, NETCONF](https://www.rfc-editor.org/rfc/rfc6241), and [RFC 6242, NETCONF over SSH](https://www.rfc-editor.org/rfc/rfc6242)
- IETF: [RFC 8040, RESTCONF](https://www.rfc-editor.org/rfc/rfc8040)
- Cisco: IOS XE [NETCONF](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/prog/configuration/26x/26x-programmability-cg/netconf_protocol.html) and [RESTCONF](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/prog/configuration/26x/26x-programmability-cg/restconf_protocol.html), and NX-OS [NX-API CLI](https://www.cisco.com/c/en/us/td/docs/dcn/nx-os/nexus9000/105x/programmability/cisco-nexus-9000-series-nx-os-programmability-guide-105x/m-nx-api-cli.html), [NETCONF](https://www.cisco.com/c/en/us/td/docs/dcn/nx-os/nexus9000/106x/programmability/cisco-nexus-9000-series-nx-os-programmability-guide-106x/m-netconf-agent.html) and [RESTCONF](https://www.cisco.com/c/en/us/td/docs/dcn/nx-os/nexus9000/106x/programmability/cisco-nexus-9000-series-nx-os-programmability-guide-106x/chapter-2.html)

Next: [where apps run, and Docker](@/blog/2026/ccna_automation_docker.md).
