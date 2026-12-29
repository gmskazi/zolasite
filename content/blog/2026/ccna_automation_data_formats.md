+++
title = "CCNA Automation 2 - JSON, XML and YAML"
description = "Compare JSON, XML and YAML side by side, learn the rules that are easy to miss, and turn each one into Python data."
date = '2026-12-29T05:05:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Python"]

[extra]
search_title = "JSON, XML and YAML in Python for CCNA Automation"
keycap = "{}"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Code and Git"
+++

Programs swap data as text, and Cisco's list names three formats for it. This guide shows the same data in each, so you can compare them. Then it turns each one into something Python can use.

**Exam topics:** 1.1 comparing XML, JSON and YAML, and 1.2 parsing them into Python data.

## The same data three ways

Here's one switch in JSON:

```json
{
  "device": {
    "name": "SW1",
    "ip": "10.1.0.11",
    "vlans": [10, 20],
    "managed": true,
    "notes": null
  }
}
```

In YAML:

```yaml
# The access switch in Perth
device:
  name: SW1
  ip: 10.1.0.11
  vlans:
    - 10
    - 20
  managed: true
  notes: null
```

And in XML:

```xml
<!-- The access switch in Perth -->
<device>
  <name>SW1</name>
  <ip>10.1.0.11</ip>
  <vlans>
    <vlan>10</vlan>
    <vlan>20</vlan>
  </vlans>
  <managed>true</managed>
  <notes/>
</device>
```

| | JSON | YAML | XML |
| --- | --- | --- | --- |
| Structure comes from | `{}`, `[]`, commas and quotes | Indentation, `-` and `:` | Opening and closing tags |
| Comments | No | `#` | `<!-- -->` |
| Knows numbers and true or false | Yes | Yes | No, everything is text unless a schema says otherwise |
| Attributes and namespaces | No | No | Yes |
| Where you'll meet it | REST APIs, RESTCONF | Ansible, Docker Compose, CI/CD pipelines | NETCONF, SOAP APIs, RESTCONF |

YAML 1.2 was designed so that JSON is valid YAML too. That's handy when you're stuck: a YAML file can hold JSON-style lists such as `[10, 20]`.

## Rules that are easy to miss

### JSON

- Names and text use double quotes. Single quotes aren't allowed.
- There's no comma after the last item.
- It's `true`, `false` and `null`, in lower case.

### YAML

- Indent with spaces. Tabs aren't allowed.
- There's a space after `:` and after `-`.
- Text that looks like something else needs quotes. Without them, `version: 1.10` is the number 1.1, and many tools read `no` as false.

### XML

- There's exactly one element at the top, the root.
- Every tag is closed, in the right order, and case matters.

## What they turn into in Python

**Parsing** means turning text into data. **Serialising** is the way back. JSON and YAML have the same shapes as Python's own types:

| JSON | Python |
| --- | --- |
| Object `{}` | `dict` |
| Array `[]` | `list` |
| String | `str` |
| Number | `int` or `float` |
| `true`, `false` | `True`, `False` |
| `null` | `None` |

### JSON

```python
import json

with open("device.json") as file:
    data = json.load(file)

print(data["device"]["vlans"][0])
data["device"]["managed"] = False

with open("device.json", "w") as file:
    json.dump(data, file, indent=2)
```

It prints `10`. Read a path like that from left to right: the value of `device`, then the value of `vlans` in it, then the first item of that list. Lists count from 0.

`load` and `dump` work with files. **`loads` and `dumps` work with strings**, and the `s` is how to remember it.

### YAML

Python doesn't come with a YAML library. This guide uses PyYAML, which you install as `pyyaml` and import as `yaml`:

```python
import yaml

with open("device.yaml") as file:
    data = yaml.safe_load(file)

print(data["device"]["name"])
```

Use `safe_load`. `yaml.load` makes you choose a loader, and the unsafe ones can build any Python object. A file from somebody else could then run code on your computer.

### XML

XML doesn't match Python's types, because an element can have attributes, text and children all at once. You walk through it as a tree:

```python
import xml.etree.ElementTree as ET

root = ET.parse("device.xml").getroot()

print(root.tag)
print(root.find("name").text)
for vlan in root.findall("./vlans/vlan"):
    print(int(vlan.text))
```

It prints `device`, `SW1`, `10` and `20`. Three things to know:

- `find` gives the first match, and `findall` gives a list.
- `.text` is a string, so turn it into a number yourself. For an empty element, such as `<notes/>`, it's `None`.
- An attribute, as in `<device type="switch">`, comes from `device.get("type")`.

Another library, `xmltodict`, turns XML into dictionaries. It works with NETCONF's answers, which are XML.

NETCONF answers also have a **namespace**, such as `xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces"`. ElementTree makes it part of the tag's name, so a plain `find("interface")` finds nothing. Give it the namespace as well:

```python
ns = {"if": "urn:ietf:params:xml:ns:yang:ietf-interfaces"}
root.findall("if:interface", ns)
```

## Practice lab

{{ <rhel_lab id="ccnaauto-data" /> }}

## Test yourself

{{ <quiz id="ccnaauto-data" /> }}

## Sources

- IETF: [RFC 8259, the JSON format](https://www.rfc-editor.org/rfc/rfc8259)
- YAML: [version 1.2.2 of the specification](https://yaml.org/spec/1.2.2/)
- W3C: [XML 1.0](https://www.w3.org/TR/xml/)
- Python: [the json module](https://docs.python.org/3/library/json.html) and [ElementTree](https://docs.python.org/3/library/xml.etree.elementtree.html)
- PyYAML: [its documentation](https://pyyaml.org/wiki/PyYAMLDocumentation)

Next: [functions, classes and tests](@/blog/2026/ccna_automation_python_tests.md).
