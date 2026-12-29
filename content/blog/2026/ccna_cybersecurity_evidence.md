+++
title = "CCNA Cybersecurity 10 - Evidence and attribution"
description = "Collect evidence in the right order, prove that it hasn't changed, and know how indicators of attack and compromise differ."
date = '2026-12-29T05:40:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "Evidence order and chain of custody: CCNA Cybersecurity"
keycap = "hash"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Host analysis"
+++

An investigation might end with a new firewall rule, or with somebody in court. You don't know which on the first day, so collect evidence as if it'll be questioned later.

**Exam topics:** 3.3 attribution, 3.4 kinds of evidence, and 5.6 the ideas in NIST SP 800-86.

## Kinds of evidence

| Kind | What it is | Example |
| --- | --- | --- |
| **Best evidence** | The original, or an exact copy that can be proved | The disk, or an image of it with a matching hash |
| **Corroborative** | Supports something that you already have | A firewall log that agrees with the server's log |
| **Indirect**, or circumstantial | Suggests something, but you have to join the dots | The person's badge was used at that door ten minutes before |

The same log can be any of these, so think about what it's being used **for**. If one log shows the login, and a second one from another system shows the same thing, the second is corroborative.

## Attribution

**Attribution** is working out who did it. It has five parts on the exam's list:

| Part | What it means | Example |
| --- | --- | --- |
| **Assets** | What was attacked, and why it matters | The payroll server |
| **Threat actor** | Who's behind it | A known criminal group |
| **Indicators of compromise** (IoC) | Something that's left behind by an attack | A file's hash, a bad address, a registry key |
| **Indicators of attack** (IoA) | Behaviour that shows what somebody's trying to do | Word starts PowerShell, which reads passwords from memory |
| **Chain of custody** | A record of who's held the evidence | A signed form that goes with the disk |

An IoC is about **what was found**. An IoA is about **what's being done**. Attackers can change an address or a hash in minutes, but it's harder to change how they work.

Be slow to name anyone. Addresses can be borrowed, and tools are shared between groups. Someone might even leave another group's marks on purpose.

## Four phases of forensics

NIST's guide to forensics, SP 800-86, splits the work into four:

1. **Collection**: find the data, label it, record it and copy it.
2. **Examination**: pull out the parts that matter.
3. **Analysis**: work out what they mean.
4. **Reporting**: say what you found, how, and what you're not sure of.

## Collect what disappears first

**Volatile** data is gone when the power goes. So don't turn the computer off before you've thought about what's in its memory.

For the operating system, SP 800-86 suggests this order:

1. Network connections
2. Login sessions
3. Contents of memory
4. Running processes
5. Open files
6. Network configuration
7. The operating system's time

Another document, RFC 3227, has a longer list with a different order. It starts with the processor's registers and cache, then the routing table, ARP cache, process table and memory, then temporary files, the disk, remote logs and archives. The idea is the same in both: **the shortest-lived first**. The exam's topic list names SP 800-86.

After that, copy what isn't volatile, such as the disk.

Everything you do changes the computer a little. Run as few commands as you can, use tools that you brought with you, and write down each one with the time.

## Show that nothing changed

| Idea | How |
| --- | --- |
| **Data integrity** | Take a hash of the original and of the copy. If they match, the copy is exact. |
| **Data preservation** | Work on a copy, and lock the original away. A **write blocker** lets you read a disk without changing it. |
| **Chain of custody** | Write down who had it, when, where it was kept and what they did |

A **hash** is a short fingerprint of a file. Change one letter, and the whole hash is different. SHA-256 is a good choice. Don't rely on MD5 or SHA-1 alone, because people have made pairs of different files with the same hash.

```bash
sha256sum usb.img > usb.img.sha256
sha256sum -c usb.img.sha256
```

The first line saves the hash. The second works it out again, and says `OK` if nothing has changed.

A hash can't tell you who changed a file or when. It only tells you that it isn't the same.

A copy of the files isn't a full copy of the disk. A **bit-for-bit image** also gets the deleted files and the empty space, where old data can still be.

## Practice lab

{{ <rhel_lab id="ccnacbr-evidence" /> }}

## Test yourself

{{ <quiz id="ccnacbr-evidence" /> }}

## Sources

- NIST: [SP 800-86, forensics in incident response (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-86.pdf) and [SP 800-150, for indicators (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-150.pdf)
- IETF: [RFC 3227, collecting and keeping evidence](https://www.rfc-editor.org/rfc/rfc3227)
- Cornell Law School, on the rules in the United States: [the original document](https://www.law.cornell.edu/rules/fre/rule_1002), [corroborating evidence](https://www.law.cornell.edu/wex/corroborating_evidence) and [circumstantial evidence](https://www.law.cornell.edu/wex/circumstantial_evidence)
- CrowdStrike: [indicators of attack and of compromise](https://www.crowdstrike.com/en-us/cybersecurity-101/threat-intelligence/ioa-vs-ioc/)

Next: [malware reports](@/blog/2026/ccna_cybersecurity_malware_reports.md).
