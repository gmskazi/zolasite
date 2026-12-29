+++
title = "CCNA Cybersecurity 1 - The exam, and how security works"
description = "What the CCNA Cybersecurity exam (200-201) covers, and the ideas behind it: the CIA triad, risk, attack surface and defense in depth."
date = '2026-12-29T06:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "CCNA Cybersecurity 200-201: the exam and first ideas"
keycap = "CIA"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Security concepts"
+++

CCNA Cybersecurity is about watching a network for attacks, and working out what happened when you find one. That's the job of an analyst in a security operations center, or SOC. This guide says what the exam is and what order to learn things in, then covers the words that everything else is built on.

**Exam topics:** 1.1 the CIA triad, 1.4 risk, threat, vulnerability and exploit, 1.5 defense in depth, and 2.1 attack surface and vulnerability.

## The exam

The certification was called Cybersecurity Associate until February 2026. The exam is still 200-201.

| | |
| --- | --- |
| Exam | 200-201 CCNACBR v1.2, Understanding Cisco Cybersecurity Operations Fundamentals |
| Time | 120 minutes |
| Price | US$300 |
| Before you start | Nothing is required |
| Lasts | 3 years |
| Kinds of question | Multiple choice, drag and drop, and performance-based |

Cisco splits it into five sections, and says how much of the exam each one is:

| Section | Share | Guides |
| --- | --- | --- |
| 1. Security concepts | 20% | 1, 2, 3, 4, 5, 9 and 13 |
| 2. Security monitoring | 25% | 1, 5, 6 and 7 |
| 3. Host-based analysis | 20% | 2, 8, 9, 10 and 11 |
| 4. Network intrusion analysis | 20% | 9, 11, 12 and 13 |
| 5. Security policies and procedures | 15% | 4, 8, 10, 13 and 14 |

Every topic on Cisco's list is in one of these guides. Cisco also says that related topics can appear on the exam, so read more widely than any one set of guides.

You need to know how networks work before any of this makes sense. If IP addresses, TCP ports and VLANs are new to you, start with the [CCNA guides](@/blog/2026/ccna_packets.md).

## The CIA triad

Security has three goals. To understand an attack or a control, start with which goal it affects.

| Goal | What it means | An attack on it | A control for it |
| --- | --- | --- | --- |
| **Confidentiality** | Only the right people can read it | Someone copies the customer database | Encryption, access control |
| **Integrity** | It hasn't been changed by the wrong person, or by accident | Someone edits an invoice's bank account | Hashes, digital signatures |
| **Availability** | It's there when people need it | A flood of traffic takes the website down | Backups, spare servers |

One attack can hit more than one. Ransomware that also steals files takes availability **and** confidentiality.

When a question describes something going wrong, ask which of these was lost. A changed file is integrity, even if nobody secret read it.

## Threat, vulnerability, exploit and risk

These four are easy to mix up, and they build on each other.

| Word | What it means | Example |
| --- | --- | --- |
| **Threat** | Something that could cause harm | A criminal group that steals payroll data |
| **Vulnerability** | A weakness that a threat could use | A web server that's missing a patch |
| **Exploit** | The code or method that uses the weakness | A script that runs commands on unpatched servers |
| **Risk** | How likely the harm is, and how bad it would be | High, because that server holds payroll |

A vulnerability is a hole, and an exploit is a way through it. A vulnerability with no known exploit is still a vulnerability.

**Risk** is likelihood and impact together. A serious weakness on a computer that's in a locked room and connected to nothing can be a small risk. A modest one on your payment page can be a large risk.

## What you do about risk

A **risk assessment** lists what could go wrong, how likely it is and what it would cost. Teams then score each one so they can compare them. A score can be in words, such as low, medium and high, or a number, such as 0 to 100. **Weighting** makes some factors count for more than others.

Then there are four choices:

| Choice | What you do |
| --- | --- |
| **Reduce** it, also called mitigate | Add a control, such as a patch or a firewall rule |
| **Avoid** it | Stop doing the risky thing |
| **Transfer** or share it | Buy insurance, or have another company run it |
| **Accept** it | Decide to live with it, and write down who decided |

Reducing a risk rarely takes it to nothing. What's left over is the residual risk, and somebody has to accept it.

## Attack surface

Your **attack surface** is every point where an attacker could try to get in, cause an effect or take data out. Open ports, login pages, email, USB sockets and people all count.

| | Attack surface | Vulnerability |
| --- | --- | --- |
| What it is | All the places that could be tried | A weakness in one of them |
| Example | A server with 12 open ports | One of those 12 services has a bug |
| You make it smaller by | Closing ports, removing software and accounts | Patching, or changing a setting |

A service with no known weakness is still part of the attack surface. Turning off what you don't use protects you from bugs that nobody has found yet.

## Defense in depth

No control works every time. **Defense in depth** means having several layers, so that when one fails another is still there. The layers should be different from each other, and cover people and how they work, not only technology.

Follow one phishing email through the layers:

1. The email filter should block it.
2. If it gets through, training helps the person to spot it.
3. If they click, the web filter should block the site.
4. If they download the file, endpoint protection should stop it from running.
5. If it runs, a normal user account limits what it can do.
6. If it spreads, network segmentation slows it down.
7. Through all of it, logs give an analyst a chance to notice.

Two firewalls of the same model, with the same rules, aren't much depth. The same mistake gets through both.

## Test yourself

{{ <quiz id="ccnacbr-start" /> }}

## Sources

- Cisco: [exam topics for 200-201 CCNACBR v1.2 (PDF)](https://learningcontent.cisco.com/documents/marketing/exam-topics/200-201-CCNACBR-v1.2_02July2025.pdf)
- Cisco: [the CCNA Cybersecurity certification](https://www.cisco.com/site/us/en/learn/training-certifications/certifications/cybersecurity/ccna-cybersecurity/index.html)
- Cisco: [the kinds of question on the exam](https://learningnetwork.cisco.com/s/ccnacbr-exam-topics) and [the change of name in February 2026](https://learningnetwork.cisco.com/s/a-new-era-for-cisco-certifications)
- NIST's glossary: [confidentiality](https://csrc.nist.gov/glossary/term/confidentiality), [integrity](https://csrc.nist.gov/glossary/term/integrity), [availability](https://csrc.nist.gov/glossary/term/availability), [threat](https://csrc.nist.gov/glossary/term/threat), [vulnerability](https://csrc.nist.gov/glossary/term/vulnerability), [risk](https://csrc.nist.gov/glossary/term/risk), [attack surface](https://csrc.nist.gov/glossary/term/attack_surface) and [defense in depth](https://csrc.nist.gov/glossary/term/defense_in_depth)
- NIST: [SP 800-30, conducting risk assessments (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-30r1.pdf)

Next: [security tools](@/blog/2026/ccna_cybersecurity_security_tools.md).
