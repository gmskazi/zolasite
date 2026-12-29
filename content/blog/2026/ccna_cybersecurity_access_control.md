+++
title = "CCNA Cybersecurity 3 - Access control and security terms"
description = "Tell seven access control models apart by what makes the decision, and learn the words for threat hunting and running a SOC."
date = '2026-12-29T06:15:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "DAC, MAC, RBAC and ABAC: CCNA Cybersecurity"
keycap = "AAA"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Security concepts"
+++

Access control decides who can do what. Cisco's topics list seven models, and authentication, authorization and accounting with them. To tell the models apart, look for **what makes the decision**: an owner, a label, a job, a rule, a clock or a set of facts.

**Exam topics:** 1.3 security terms, and 1.6 access control models.

## Access control models

| Model | What decides | Example |
| --- | --- | --- |
| **Discretionary** (DAC) | The owner of the file or folder | You share your own document with a colleague |
| **Mandatory** (MAC) | Labels set by a central authority | A file marked Secret, and a person cleared for Secret |
| **Nondiscretionary** | An administrator, and never the owner | Any system where users can't pass on their access |
| **Role-based** (RBAC) | Your job | Everyone in payroll can open the payroll system |
| **Rule-based** | Rules set in advance, which every request is checked against | An access list on a router |
| **Time-based** | The clock | Contractors can log in from 8 am to 6 pm |
| **Attribute-based** (ABAC) | Facts about the person, the thing and the moment | Nurses can open records for their own ward, from a hospital computer, on shift |

**Nondiscretionary** is a family, not one method. It means anything that isn't left to the owner, so mandatory and role-based are both in it.

Two pairs are easy to mix up:

- **Role or rule?** A role is about who you are at work. A rule is a condition that's checked on each request. A firewall that blocks Telnet doesn't care about your job.
- **Role or attribute?** If your job is enough to decide, it's role-based. If it also needs your location, device or the time, it's attribute-based.

On Linux, ordinary file permissions are discretionary, because the owner can run `chmod`. SELinux is mandatory, because the policy wins even if the owner disagrees.

## Authentication, authorization and accounting

| | It answers | Example |
| --- | --- | --- |
| **Authentication** | Who are you? | A password and a code from your phone |
| **Authorization** | What are you allowed to do? | You can read the configuration but not change it |
| **Accounting** | What did you do? | A record of each command and when you ran it |

They happen in that order. RADIUS and TACACS+ are two protocols that do all three for network devices.

For an analyst, accounting is the useful one. It's the log that says which account made a change, and when.

**Least privilege** means giving each account only what its work needs. It limits the damage when an account is stolen.

## The words of threat work

| Term | What it means |
| --- | --- |
| **Threat actor** | The person or group behind an attack. They might be a criminal, a government, an activist or an employee. |
| **Threat intelligence** | Information about threats that's been checked and put in context, so you can act on it. A list of addresses is only data. |
| **Threat hunting** | Going looking for an attacker that your tools haven't noticed. It starts with an idea, not with an alert. |
| **Threat modeling** | Thinking through how a system could be attacked and how you'd defend it, often before it's built |
| **Malware analysis** | Finding out what a malicious file does. **Static** analysis looks at it without running it. **Dynamic** analysis runs it somewhere safe and watches. |
| **Reverse engineering** | Taking a program apart to see how it works when you don't have its source code. Analysts do it to malware. Attackers do it to products. |

Hunting and monitoring are different. Monitoring waits for an alert. Hunting assumes that something has already been missed.

## The words of running a SOC

| Term | What it means |
| --- | --- |
| **Run book automation** | A run book is the written steps for a task that comes up often. Automating it lets software follow the steps, such as looking up an address and adding it to a ticket. |
| **DevSecOps** | Building security into the way software is made and run, with checks in the pipeline, and not leaving it all to the end |
| **Sliding window anomaly detection** | Comparing what's happening now with a recent stretch of time, such as the last hour or 30 days. As time goes on, new data joins the window and old data drops out. |

Here's a sliding window at work. A server usually sends 2 GB an hour. The window holds the last 30 days, so if the business grows slowly, normal grows with it. One night the server sends 90 GB in an hour. That's far outside the window, and it raises an alert.

There's a weakness in that. An attacker who increases traffic very slowly can become part of what's normal.

## Test yourself

{{ <quiz id="ccnacbr-access" /> }}

## Sources

- NIST: [IR 7316, access control systems (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir7316.pdf) and [attribute-based access control](https://csrc.nist.gov/glossary/term/attribute_based_access_control)
- NIST's glossary: [authentication](https://csrc.nist.gov/glossary/term/authentication), [authorization](https://csrc.nist.gov/glossary/term/authorization), [threat actor](https://csrc.nist.gov/glossary/term/threat_actor) and [threat modeling](https://csrc.nist.gov/glossary/term/threat_modeling). IETF: [RFC 2975, accounting](https://www.rfc-editor.org/rfc/rfc2975).
- NIST: [SP 800-150, sharing threat information (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-150.pdf), [SP 800-53, for threat hunting (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-53r5.pdf) and [SP 800-204C, DevSecOps (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-204C.pdf)
- IETF: RADIUS, for [logins](https://www.rfc-editor.org/rfc/rfc2865) and [accounting](https://www.rfc-editor.org/rfc/rfc2866), and [TACACS+](https://www.rfc-editor.org/rfc/rfc8907)
- Microsoft: [how anomaly detection uses a sliding window](https://learn.microsoft.com/en-us/azure/stream-analytics/stream-analytics-machine-learning-anomaly-detection)

Next: [CVSS, assets and patches](@/blog/2026/ccna_cybersecurity_cvss.md).
