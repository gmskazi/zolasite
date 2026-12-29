+++
title = "CCNA Cybersecurity 4 - CVSS, assets and patches"
description = "Read a CVSS vector, see what makes a score go up or down, and know how asset, patch and vulnerability management differ."
date = '2026-12-29T06:10:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "CVSS metrics explained: CCNA Cybersecurity"
keycap = "9.8"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Security concepts"
+++

New weaknesses are published every day, and nobody can fix them all at once. CVSS gives each one a score, so that you can compare them. The rest of this guide is about knowing what you have, so that you can fix it.

**Exam topics:** 1.7 terms from CVSS, and 5.1 management concepts.

## What a CVSS score says

The Common Vulnerability Scoring System gives a weakness a number from 0 to 10.

| Score | Rating |
| --- | --- |
| 0.0 | None |
| 0.1 to 3.9 | Low |
| 4.0 to 6.9 | Medium |
| 7.0 to 8.9 | High |
| 9.0 to 10.0 | Critical |

The score says how **severe** a weakness is. It doesn't say how much **risk** it is to you, because it doesn't know where you run the software or what's on it.

## The base metrics

These describe the weakness itself, and don't change over time or between companies. The first four say how hard it is to use:

| Metric | Values | Worst for you |
| --- | --- | --- |
| **Attack vector** (AV) | Network, adjacent, local, physical | Network, because it can come from anywhere |
| **Attack complexity** (AC) | Low, high | Low, because it works every time |
| **Privileges required** (PR) | None, low, high | None, because no account is needed |
| **User interaction** (UI) | None, required | None, because nobody has to click |

**Adjacent** means the attacker has to be on the same local network, or somewhere just as close, such as Bluetooth range. **High complexity** means that something outside the attacker's control has to be right, such as winning a race or being in the path of the traffic.

**Scope** (S) is unchanged or changed. It's **changed** when the damage crosses into something that a different authority looks after. Breaking out of a virtual machine and into the host is the usual example.

The last three are the CIA triad: how badly confidentiality, integrity and availability are hurt, as high, low or none.

## Read a vector

A score often comes with a line that lists every metric:

```text
CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H
```

Read it from the left. It's over the network, it's easy, no account is needed, and nobody has to click. The scope is unchanged, and all three goals are lost completely. That scores 9.8, which is critical.

Change one part, and think about which way the score goes. `AV:P` means the attacker has to touch the computer, so it's lower. `S:C` reaches further, so it's higher.

## Scores that change

| Group | What it covers | Changes with |
| --- | --- | --- |
| **Base** | The weakness itself | Nothing |
| **Temporal** | How good the known exploits are, whether there's a fix, and how sure people are of the report | Time |
| **Environmental** | How much this system matters to you, and what you've already done to protect it | Where you run it |

The metrics in the last two have names:

| Group | Metrics |
| --- | --- |
| **Temporal** | Exploit code maturity, remediation level and report confidence |
| **Environmental** | Confidentiality, integrity and availability **requirements**, and a modified copy of each base metric |

A score can go up when working exploit code is published, and down when a patch comes out. Those are temporal. "That server is on its own network with no way out" is environmental.

The exam's words fit CVSS version 3. Version 4.0 is newer, and changes some of them:

| Version 3.1 | Version 4.0 |
| --- | --- |
| Scope | Gone. Impact is rated twice, once for the system with the weakness and once for the systems after it. |
| Temporal metrics | Threat metrics, with only exploit maturity left |
| User interaction: none or required | None, passive or active |
| | A new metric, attack requirements |

## Know what you have

You can't protect what you don't know about. These five jobs depend on each other:

| Job | What it does | It answers |
| --- | --- | --- |
| **Asset management** | Keeps a list of hardware, software, services and data, with an owner for each | What do we have, and whose is it? |
| **Configuration management** | Sets a known good configuration, and controls changes to it | Is it set up the way we agreed? |
| **Mobile device management** (MDM) | Sets rules on phones and tablets, such as a screen lock, and can wipe a lost one | Is this phone safe to let in? |
| **Patch management** | Finds, tests, installs and checks updates | Is it up to date? |
| **Vulnerability management** | Finds weaknesses, decides which matter most, and follows them until they're dealt with | Where are we weak? |

**Patch or vulnerability management?** Patching is one way to fix a weakness. Vulnerability management also covers the ones with no patch, where you might change a setting, block a port or turn something off.

## Patch in the right order

NIST describes patching as five steps:

1. **Identify** what needs a patch.
2. **Prioritize**, by severity and by how much each system matters.
3. **Acquire** the patch, from the real source.
4. **Install** it, after trying it on something less important.
5. **Verify** that it's really there.

Don't skip the last one. A computer that was turned off that night, or hasn't been restarted since, is still open to attack.

Some systems can't be patched, because the maker no longer supports them or because they can't be stopped. Protect those in another way, such as putting them on their own network and letting only what they need reach them.

## Test yourself

{{ <quiz id="ccnacbr-cvss" /> }}

## Sources

- FIRST: [the CVSS 3.1 specification](https://www.first.org/cvss/v3.1/specification-document) and [the CVSS 4.0 user guide](https://www.first.org/cvss/v4.0/user-guide)
- NIST: [SP 800-40, patch management (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-40r4.pdf), [SP 800-128, configuration management (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-128.pdf) and [SP 800-124, mobile devices (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-124r2.pdf)
- NIST: [what vulnerability management means](https://csrc.nist.gov/glossary/term/vulnerability_management)

Next: [what your tools can see](@/blog/2026/ccna_cybersecurity_monitoring_data.md).
