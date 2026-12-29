+++
title = 'CCNA 15 - Security basics: threats, passwords and people'
description = 'Tell a threat from a vulnerability and an exploit, recognise common attacks, and lock down a router that someone left open.'
date = '2026-12-28T05:35:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Security']

[extra]
search_title = "Threats, exploits and password policy - CCNA 15"
keycap = 'secure'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Services and security'
+++

[Guide 10](@/blog/2026/ccna_acls.md) covers the commands that protect a network. This one covers what you're protecting it from, and the parts that no command can fix.

**Exam topics:** 5.1, 5.2 and 5.4 in v1.1. These aren't on Cisco's v2.0 list, so if you're taking v2.0, read it once and move on.

## Four words people mix up

| Word | What it means | With a house |
| --- | --- | --- |
| Vulnerability | A weakness | A window that doesn't lock |
| Threat | Something or someone that could cause harm | A burglar in the area |
| Exploit | A way to use the weakness | Climbing in through that window |
| Mitigation | Something that makes it less likely or less harmful | Fixing the lock |

**Risk** is how likely it is, and how bad it would be. You can't fix everything, so you start with what's most likely and most harmful.

## What you're protecting

Security has three goals, known as the CIA triad:

| Goal | Means | Broken by |
| --- | --- | --- |
| Confidentiality | Only the right people can read it | Someone capturing traffic |
| Integrity | Nobody has changed it | Someone altering a transfer |
| Availability | It's there when people need it | Someone flooding the server |

## Attacks worth recognising

### On the network

| Attack | What happens | What helps |
| --- | --- | --- |
| Spoofing | Someone fakes an IP or MAC address | Dynamic ARP inspection, IP source guard, port security |
| Denial of service (DoS) | A target is flooded until it stops. When many computers do it, it's a DDoS | Filtering at your provider, rate limits |
| Reflection | The attacker asks someone else's server a question, using your address. The answer goes to you | Blocking fake source addresses |
| Amplification | The same, but the answer is far bigger than the question | The same |
| Man in the middle | Someone passes traffic between two people, and reads or changes it. Also called on-path | Encryption, dynamic ARP inspection |
| Reconnaissance | Looking for a way in, by scanning addresses and ports | Turning off what you don't use |

### On passwords and software

| Attack | What happens | What helps |
| --- | --- | --- |
| Dictionary | Trying words from a list | Long passwords, limits on failed logins |
| Brute force | Trying every combination | The same |
| Buffer overflow | Sending a program more data than it has room for, to make it run something | Updates |

### Harmful software

| Kind | How it spreads |
| --- | --- |
| Virus | Hides inside a program or file, and spreads when someone opens it |
| Worm | Spreads by itself across the network |
| Trojan | Pretends to be something useful |

**Ransomware** describes what it does, not how it spreads. It encrypts your files and asks for money. Backups that it can't reach are the best answer.

### On people

Some attacks trick people, not equipment. This is **social engineering**.

| Trick | How it works |
| --- | --- |
| Phishing | An email that pretends to be from someone you trust |
| Spear phishing | The same, written for one person |
| Whaling | The same, aimed at a director or manager |
| Vishing | By phone |
| Smishing | By text message |
| Pharming | You type the right address and still land on a fake site |
| Watering hole | A website that the targets often visit is infected |
| Tailgating | Following somebody through a locked door |

## A security program

Cisco names three parts. None of them is a device.

| Part | Who it's for | Example |
| --- | --- | --- |
| User awareness | Everyone | A fake phishing email, to see who clicks and help them |
| Training | People with a particular job | A course on the new firewall for the network team |
| Physical access control | The building | Badges, locked racks and cameras |

The last one matters. Unless you turn password recovery off, anyone who can restart a router with a console cable plugged in can get past its password.

## Passwords

A password policy says how passwords are made, kept and changed.

| Element | Common advice |
| --- | --- |
| Length | Longer beats more complicated |
| Complexity | A mix of letters, numbers and symbols |
| Reuse | Never the same one in two places |
| Changing | On a schedule in older policies. Newer advice is to change it when it may have been stolen |
| Storage | In a password manager, not in a file or on a note |
| Defaults | Change them before the device goes on the network |

Advice has moved on. Since 2017, the US standards body NIST has said that length matters more than forced symbols, and that regular changes lead people to pick worse passwords. Cisco's v1.1 list still names complexity, so know both.

### More than a password

**Multifactor authentication** asks for two different **kinds** of proof:

| Kind | Examples |
| --- | --- |
| Something you know | A password or PIN |
| Something you have | A phone, a smart card or a security key |
| Something you are | A fingerprint or a face |

A password and a PIN are both things you know, so that's still one factor.

A **digital certificate** proves who somebody is without a password. It ties a name to a key, and it's signed by a certificate authority that both sides trust. Your browser checks one every time you open a secure website.

**Biometrics** are convenient, but you can't change your fingerprint if someone copies it. They're best as one factor out of two.

### How a router stores them

| In the configuration | What it is | Safe? |
| --- | --- | --- |
| `password cisco` or `password 0 cisco` | Plain text | No |
| `password 7 0822455D0A16` | Hidden, but anyone can turn it back | No |
| `secret 5 $1$...` | An MD5 hash | Weak now |
| `secret 8 $8$...` | A SHA-256 hash | Yes |
| `secret 9 $9$...` | A scrypt hash | Yes |

`service password-encryption` makes type 7. It stops someone reading over your shoulder, and that's all. Always choose `secret` when there's a choice.

## Lock down a router

[Guide 4](@/blog/2026/ccna_first_setup.md) set up SSH and local users. These lines add a policy on top:

```text
security passwords min-length 12
login block-for 120 attempts 3 within 60
!
line vty 0 15
 login local
 transport input ssh
 exec-timeout 5 0
!
no ip http server
```

| Line | What it does |
| --- | --- |
| `security passwords min-length 12` | Refuses new passwords that are shorter |
| `login block-for 120 attempts 3 within 60` | After 3 failures in 60 seconds, refuses logins for 120 seconds |
| `transport input ssh` | Turns off Telnet, which sends passwords as plain text |
| `exec-timeout 5 0` | Logs you out after 5 minutes of doing nothing |
| `no ip http server` | Turns off the web page that isn't encrypted |

The first line is only for routers. Catalyst switches don't have it. Some virtual routers don't either: IOS XE 17.18.2 in Cisco Modeling Labs rejects it.

`login block-for` also stops **you** from getting in while it's active, except on the console. Add `login quiet-mode access-class` with an ACL that lists your management network, so you can still log in from there.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| `Invalid Password length` or `Password too short` | The password is shorter than your minimum. IOS 15.9 also refuses secrets over 25 characters. The wording depends on the software |
| SSH is refused for everyone, then works again | `login block-for` was triggered. Check the log for who was guessing |
| You're logged out while reading output | `exec-timeout` is short |
| A new user can log in but can't configure | They need `privilege 15`, or the enable secret |

## Practice lab

{{ <lab id="security" /> }}

## Test yourself

{{ <exam id="security" /> }}

## Next

[Guide 16, VPNs](@/blog/2026/ccna_vpns.md), protects traffic after it leaves your building.

## Sources

- NIST: [password advice](https://pages.nist.gov/800-63-3/sp800-63b.html), [and why](https://pages.nist.gov/800-63-FAQ/), [multifactor authentication](https://csrc.nist.gov/glossary/term/multi_factor_authentication), [vulnerability](https://csrc.nist.gov/glossary/term/vulnerability), [phishing](https://csrc.nist.gov/glossary/term/phishing), [pharming](https://csrc.nist.gov/glossary/term/pharming), [watering hole](https://csrc.nist.gov/glossary/term/watering_hole_attack), [man in the middle](https://csrc.nist.gov/glossary/term/man_in_the_middle_attack), [buffer overflow](https://csrc.nist.gov/glossary/term/buffer_overflow), [worm](https://csrc.nist.gov/glossary/term/worm) and [trojan](https://csrc.nist.gov/glossary/term/trojan_horse)
- CISA: [denial of service](https://www.cisa.gov/news-events/news/understanding-denial-service-attacks) and [reflection and amplification](https://www.cisa.gov/news-events/alerts/2014/01/17/udp-based-amplification-attacks)
- Cisco: [hardening a device](https://www.cisco.com/c/en/us/support/docs/ip/access-lists/13608-21.html), [blocking repeated logins](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/sec_usr_cfg/configuration/xe-16-12/sec-usr-cfg-xe-16-12-book/sec-login-enhance.html), [minimum password length](https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/security/s1/sec-s1-cr-book/sec-cr-s1.html) and [which devices have it](https://netascode.cisco.com/docs/data_models/iosxe/device/system/)
