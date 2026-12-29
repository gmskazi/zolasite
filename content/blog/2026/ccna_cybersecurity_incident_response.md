+++
title = "CCNA Cybersecurity 14 - Incident response"
description = "Follow NIST's incident response phases, sort events with the Cyber Kill Chain and Diamond Model, and measure how fast you were."
date = '2026-12-29T05:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "NIST incident response: CCNA Cybersecurity"
keycap = "IR"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Policies and response"
+++

An incident is a bad time to decide who's in charge. A plan settles that beforehand, and gives everyone the same steps to follow. This last guide covers the plan, the steps, and the models that describe an attack.

**Exam topics:** 5.2 to 5.5 incident response, 5.9 protected data, 5.10 the Cyber Kill Chain and the Diamond Model, and 5.11 SOC metrics.

## Which version of the NIST guide?

The exam's topics are built on NIST SP 800-61. NIST withdrew revision 2 in April 2025 and replaced it with revision 3, which is organised around its Cybersecurity Framework. **The exam's topic list still uses the four phases from revision 2**, so learn those for the exam.

| Revision 2 | Where it went in revision 3 |
| --- | --- |
| Preparation | Govern, Identify and Protect |
| Detection and analysis | Detect, and Identify |
| Containment, eradication and recovery | Respond, Recover, and Identify |
| Post-incident activity | Identify, as improvement |

## The four phases

| Phase | What you do | Example |
| --- | --- | --- |
| **Preparation** | Get ready, and stop what you can | Write the plan, train people, collect logs, test backups |
| **Detection and analysis** | Notice it, check that it's real, and find how far it goes | Look into the alert, find every affected computer, set a priority, start a record |
| **Containment, eradication and recovery** | Stop it spreading, remove it, and get back to normal | Isolate the laptop, delete the malware, close the hole, restore from backup, watch closely |
| **Post-incident activity** | Learn from it | Hold a meeting, write the report, fix the plan, decide how long to keep evidence |

It's a circle. You'll go back from containment to analysis when you find another infected computer, and what you learn at the end improves the preparation.

The third phase has three jobs in it, and their order matters:

1. **Contain**: stop it getting worse. Take the computer off the network, but don't turn it off if you need its memory.
2. **Eradicate**: remove the malware, the attacker's accounts and the weakness that let them in.
3. **Recover**: bring systems back, and check that they work as they should.

If you recover before you eradicate, the attacker is still there.

## What goes in a plan

SP 800-61 revision 2 lists these parts of an incident response plan:

- Its mission
- Strategies and goals
- Approval from senior management
- How the organization approaches incident response
- How the team will communicate with the rest of the organization, and with others
- How you'll measure it
- A roadmap for getting better at it
- How it fits into the organization

The plan says **what and why**. **Procedures** are the steps for doing each job. NIST says to review the plan at least once a year.

## Who does what

NIST names the groups that an incident team needs, and gives phases for only one of them, information security. The rest of this table is our own reading:

| Who | Mostly in | What they bring |
| --- | --- | --- |
| **Management** | Preparation, and afterwards | Money, people and approval |
| **SOC analysts** | Detection and analysis | Monitoring and investigation |
| **Information security** | Prevention, containment, eradication and recovery, says NIST | Changes to firewall rules and other controls |
| **IT support** | Containment, eradication and recovery | They know the systems, and can isolate and rebuild them |
| **Legal** | All of them | Evidence, privacy law, and who has to be told |
| **Public affairs** | Containment onwards | What to say to customers and the press |
| **Human resources** | When an employee is involved | Fair process |
| **Business continuity** | Preparation, and recovery | Which systems come back first |
| **Physical security** | When equipment or a building is involved | Doors, cameras and access to offices |

**CMMC** is the United States Department of Defense's program for its contractors. Level 2 asks for incident handling that covers preparation, detection, analysis, containment, recovery and user response. Most of those match NIST's phases. It adds user response, and doesn't name eradication or the work after an incident. It also doesn't say who does each part, so use the table above.

## Protected data

Some data has laws or contracts about it. If it's in the incident, more people have to know, and often quickly.

| Kind | What it is | Example |
| --- | --- | --- |
| **PII**, personally identifiable information | Anything that identifies a person, alone or with other data | A name with a date of birth |
| **PHI**, protected health information | Health information that can be tied to a person | A test result with a patient number |
| **Intellectual property** | Things that somebody thought up and owns | Source code, a design, a formula |

Cisco's list also has **PSI**, without saying what the letters stand for. This guide won't guess. Payment card data is worth knowing too: the card number, and above all the security code and PIN.

## The Cyber Kill Chain

Lockheed Martin's model has seven steps. The attacker has to finish them all, so stopping any one breaks the chain.

| Step | What the attacker does | Example |
| --- | --- | --- |
| 1. **Reconnaissance** | Learns about you | Collects staff names from a website |
| 2. **Weaponization** | Makes the thing they'll send | Puts an exploit in a document |
| 3. **Delivery** | Gets it to you | Sends the email |
| 4. **Exploitation** | Their code runs | Someone opens the document, and it uses a bug |
| 5. **Installation** | Makes sure they can come back | Adds a service or a scheduled task |
| 6. **Command and control** | Talks to the computer | It beacons to their server |
| 7. **Actions on objectives** | Does what they came for | Copies or encrypts files |

You can't see weaponization as it happens, because it's on the attacker's own computer. You can sometimes work it out later, from the malware. The earlier you stop an attack, the less there is to clean up.

## The Diamond Model

This model says that every event has four corners, and that each is linked to the others:

| Corner | Question | Example |
| --- | --- | --- |
| **Adversary** | Who? | A criminal group |
| **Capability** | With what? | The malware |
| **Infrastructure** | Through what? | Their server, domain and email account |
| **Victim** | Against whom? | Your payroll clerk, and the laptop |

It helps you to find out more from what you know. If you have the domain, that's infrastructure. Look for what else uses it, and you may find more victims or another piece of malware.

The two work together. The Kill Chain says **when** in the attack, and the Diamond Model says **who and what** at that moment.

## How fast was it?

| Metric | From | To |
| --- | --- | --- |
| **Time to detect** | The attack begins | You notice it |
| **Time to contain** | You notice it. NIST measures from the start of the incident. | It can't spread any more |
| **Time to respond** | You notice it, or it's reported | You act on it |
| **Time to control** | Cisco's list doesn't define this one | Say what you mean by it when you report it |

NIST suggests measuring times like these, but doesn't fix a definition for each. Before you compare two teams' numbers, check that they start and stop the clock in the same places. An average is often called a mean, so MTTD is the mean time to detect.

They matter because of **scope**. Scope analysis finds which computers, accounts and data are affected. The longer an attacker has before you detect them, the further they can go, and the more you have to check. A slow time to contain means that the scope can still be growing while you work.

## Test yourself

{{ <quiz id="ccnacbr-response" /> }}

## Sources

- NIST: [SP 800-61 revision 2 (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-61r2.pdf), [its replacement, revision 3 (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-61r3.pdf) and [when revision 2 was withdrawn](https://csrc.nist.gov/pubs/sp/800/61/r2/final)
- CMMC: [the levels](https://www.law.cornell.edu/cfr/text/32/170.14) and [the requirements that level 2 uses (PDF)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-171r2.pdf)
- [PII](https://csrc.nist.gov/glossary/term/personally_identifiable_information) and [intellectual property](https://csrc.nist.gov/glossary/term/intellectual_property) at NIST, [PHI](https://www.law.cornell.edu/cfr/text/45/160.103) in United States law, and [the PCI glossary](https://www.pcisecuritystandards.org/glossary/)
- Lockheed Martin: [the Cyber Kill Chain (PDF)](https://www.lockheedmartin.com/content/dam/lockheed-martin/rms/documents/cyber/LM-White-Paper-Intel-Driven-Defense.pdf), and [what defenders can see at each step (PDF)](https://www.lockheedmartin.com/content/dam/lockheed-martin/rms/documents/cyber/Gaining_the_Advantage_Cyber_Kill_Chain.pdf)
- Caltagirone, Pendergast and Betz: [the Diamond Model (PDF)](https://www.activeresponse.org/wp-content/uploads/2013/07/diamond.pdf)

That's the last guide. Try the [CCNA Cybersecurity practice exam](@/blog/2026/ccna_cybersecurity_practice_exam.md) next.
