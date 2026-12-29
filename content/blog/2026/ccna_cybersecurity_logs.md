+++
title = "CCNA Cybersecurity 9 - Logs, the 5-tuple and regular expressions"
description = "Tell which tool wrote a log line, follow one connection through three logs with the 5-tuple, and read regular expressions."
date = '2026-12-29T05:45:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "The 5-tuple, logs and regex: CCNA Cybersecurity"
keycap = ".*"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Host analysis"
+++

Logs are how you find out what happened. The skill is finding the few lines that belong together, in files that were written by different systems with different clocks and different names for the same computer.

**Exam topics:** 1.10 the 5-tuple, 3.5 interpreting logs, 4.1 matching events to their source, and 4.10 regular expressions.

## The 5-tuple

Five values identify one connection:

1. Source IP address
2. Source port
3. Destination IP address
4. Destination port
5. Protocol, such as TCP or UDP

If those five and the time match in two logs, they're about the same connection. That's how you join a firewall's log to an IPS alert, and how you find one infected computer among many.

Address translation makes it harder. Outside the firewall, every computer seems to have the same address. The **source port** is what tells them apart, and the firewall's log has both sides.

Ports get used again, so always check the time as well. And an IP address can move from one computer to another, so check the DHCP log before you name one.

## Which log is it?

| Clue in the line | It came from |
| --- | --- |
| A signature or rule number, a priority, and "attempt" or "detected" | IDS or IPS |
| `Built`, `Teardown`, `Deny`, an access list, or a translated address | Firewall |
| The name of an app, such as `BitTorrent`, whatever port it's on | Network application control |
| A full URL, a method, a status code and a user agent | Proxy |
| A file path, the name of some malware, and "quarantined" | Antivirus |
| Addresses, ports, packets and bytes, with no message at all | NetFlow |

## Seven lines to read

**A firewall.** `302013` is a connection being built, and `302014` is the end of one. This is from a Cisco ASA:

```text
Feb 08 2027 09:14:05 fw1 : %ASA-6-302013: Built outbound TCP connection 88215 for outside:198.51.100.23/8080 (198.51.100.23/8080) to inside:10.20.30.31/51522 (203.0.113.10/51522)
```

The computer inside is 10.20.30.31, and everyone outside sees it as 203.0.113.10. The number after `ASA-` is the severity, from 0 for an emergency to 7 for debugging.

**A denied packet.** An outside address tried port 3389, which is Remote Desktop, and an access list stopped it:

```text
%ASA-4-106023: Deny tcp src outside:192.0.2.50/40123 dst inside:10.20.40.80/3389 by access-group "OUTSIDE-IN"
```

**A web server.** The parts are the client's address, the time, the request, the status code, the size and the browser:

```text
203.0.113.45 - - [08/Feb/2027:09:21:10 +0000] "GET /products?id=7%27 HTTP/1.1" 500 611 "-" "sqlmap/1.9"
```

`%27` is a quote, `500` means that it broke something, and the client says that it's an SQL injection tool.

**A Linux login.**

```text
Feb  8 09:11:57 web1 sshd-session[7435]: Accepted password for backup from 198.51.100.99 port 41288 ssh2
```

**A command line.** This Windows process hides its window and its real command:

```text
powershell.exe -WindowStyle Hidden -EncodedCommand SQBFAFgA
```

**A SIEM.** One line stands for many events, from more than one place. This layout is made up, because each product has its own:

```text
rule="Guessed password, then a login" severity=high host=web1 user=backup source=198.51.100.99 events=39 first=09:10:00 last=09:11:57
```

The rule joined 38 failures to one success, so look at the first and last times, then go to the original log for the detail.

**A SOAR platform.** This one is made up too. It says what was done about an alert, not only that there was one:

```text
playbook=block-address step=3 action=add-to-blocklist target=198.51.100.23 result=success ticket=INC-2041
```

## Get the times right

Before you put lines from two logs in order, check three things:

- **The time zone.** One log could be in UTC and the other in local time.
- **The clock.** All your devices should use NTP. If one is four minutes slow, its lines are in the wrong place.
- **What the time means.** A proxy might write its line when the request ends, not when it starts.

## Regular expressions

A **regular expression**, or regex, is a pattern for text. Analysts use them to search logs and to write detection rules.

| Pattern | Matches |
| --- | --- |
| `.` | Any one character |
| `[abc]`, `[0-9]` | One character from the list or range |
| `[^0-9]` | One character that isn't in it |
| `*` | The thing before it, any number of times, or not at all |
| `+` | The thing before it, once or more |
| `?` | The thing before it, once or not at all |
| `{1,3}` | The thing before it, 1 to 3 times |
| `^` and `$` | The start and end of the line |
| `cat` or `(cat\|dog)` | The word, or either word |
| `\.` | A real full stop |

This finds something that looks like an IPv4 address:

```text
([0-9]{1,3}\.){3}[0-9]{1,3}
```

Read it in pieces. `[0-9]{1,3}` is one to three digits. `\.` is a full stop. The brackets make those one group, and `{3}` asks for it three times. Then come one to three more digits. It also matches 999.999.999.999, because it checks the shape and not the value.

Don't forget the backslash. `10.2.3.4` as a pattern also matches `10a2b3c4`, because a full stop means any character.

Some tools also have `\d` for a digit, `\w` for a letter, digit or underscore, and `\b` for the edge of a word. On Linux, `grep -E` doesn't know `\d`, so use `[0-9]` there.

## Practice lab

{{ <rhel_lab id="ccnacbr-logs" /> }}

## Test yourself

{{ <quiz id="ccnacbr-logs" /> }}

## Sources

- Cisco: ASA messages [302013 and 302014](https://www.cisco.com/c/en/us/td/docs/security/asa/syslog/asa-syslog/syslog-messages-302003-to-342008.html) and [106023](https://www.cisco.com/c/en/us/td/docs/security/asa/syslog/asa-syslog/syslog-messages-101001-to-199021.html), and [firewall connection events](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/admin/770/management-center-admin-77/events-connection-secint.html)
- IETF: [RFC 6146, for the 5-tuple](https://www.rfc-editor.org/rfc/rfc6146) and [RFC 6302, logging behind shared addresses](https://www.rfc-editor.org/rfc/rfc6302)
- The Open Group: [regular expressions in POSIX](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/V1_chap09.html). Linux manual pages: [grep](https://man7.org/linux/man-pages/man1/grep.1.html).
- NIST: [SP 800-92, log management (PDF)](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-92.pdf)

Next: [evidence and attribution](@/blog/2026/ccna_cybersecurity_evidence.md).
