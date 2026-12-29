+++
title = "CCNA Automation 12 - Security for apps"
description = "Stop SQL injection, XSS and CSRF, keep secrets out of code, and place firewalls, DNS, proxies and load balancers."
date = '2026-12-29T04:15:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Security"]

[extra]
search_title = "OWASP Top 10, XSS and SQL injection: CCNA Automation"
keycap = "lock"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Apps and security"
+++

A break-in doesn't need genius. A password that was left in the code can be enough, or a form that trusts whatever is typed into it. This guide covers the holes on Cisco's list, how to close them, and what sits between users and your app.

**Exam topics:** 4.8 protecting secrets and data, 4.9 firewalls, DNS, load balancers and reverse proxies, and 4.10 the top OWASP threats.

## Keep secrets out of code

A secret is anything that lets somebody in: a password, an API key, a token or a private key. Once one is in Git, it's in the history of every copy, even after you delete the line.

| Where to keep it | Good for |
| --- | --- |
| An environment variable | Your own scripts, and trying things out. It's simple, but it can leak into logs and to other programs. OWASP says to avoid it where you can. |
| A `.env` file that Git ignores, and only you can read | Your own computer |
| An encrypted file, such as an Ansible vault | Playbooks |
| A secrets manager, such as HashiCorp Vault or your cloud's own | Production. It controls who can read each secret, records who did, and can change them for you. |
| Your CI/CD tool's secret store | Pipelines |

If a secret leaks, **change it first**. Tidying the Git history comes second, because you can't know who has already copied it.

Give each script its own key, with only the permissions it needs. Then you can cancel one without breaking the rest.

## Encrypt data on the move and at rest

| | In transit | At rest |
| --- | --- | --- |
| What it is | Data crossing a network | Data on a disk, in a database or in a backup |
| How it's protected | TLS, which is the S in HTTPS, or SSH | Disk or database encryption, often with AES |
| What goes wrong | Plain HTTP, or a script that skips the certificate check | The key is stored beside the data it protects |

**Passwords are a special case. They're hashed, not encrypted.** A hash can't be turned back, so even the owner of the database can't read them. Use a slow one that's made for passwords, such as Argon2id or scrypt, with a different random **salt** for each user. The salt means that two people with the same password don't have the same hash.

`verify=False` in a script turns off the check that you're talking to the right server. The traffic is still encrypted, but you don't know who's at the other end.

Take extra care with **personal data**: names, addresses, health records and card numbers. Collect only what you need, and don't put it in logs.

## The threats to know

OWASP is a non-profit group that publishes a list of the ten biggest risks to web apps. The current one is from 2025:

| | |
| --- | --- |
| 1 | Broken access control |
| 2 | Security misconfiguration |
| 3 | Software supply chain failures |
| 4 | Cryptographic failures |
| 5 | Injection |
| 6 | Insecure design |
| 7 | Authentication failures |
| 8 | Software or data integrity failures |
| 9 | Security logging and alerting failures |
| 10 | Mishandling of exceptional conditions |

You don't need to memorise the order, because it changes with each edition. SQL injection and XSS are both under **injection**. CSRF is under **broken access control**.

### SQL injection

The app builds a database query out of what the user typed:

```python
query = f"SELECT name, ip FROM devices WHERE name = '{name}'"
```

If `name` is `' OR '1'='1`, the query becomes this, and it's true for every row:

```sql
SELECT name, ip FROM devices WHERE name = '' OR '1'='1'
```

The fix is a **parameterised query**. The database gets the query and the value separately, so the value can never become part of the command:

```python
db.execute("SELECT name, ip FROM devices WHERE name = ?", (name,))
```

Command injection is the same mistake with a shell. Never build a command line out of what somebody typed.

### Cross-site scripting (XSS)

The app puts what a user typed into a page, and the next visitor's browser runs it as part of that page. A script like that can read what the visitor sees, and act as them.

| Kind | Where the script comes from |
| --- | --- |
| Stored | It's saved on the server, such as in a comment, and sent to everybody who opens the page |
| Reflected | It's in a link. The server puts it straight into the answer. |
| DOM-based | The page's own JavaScript puts it there. The server may never see it. |

The fix is to **escape output**, so that `<` becomes `&lt;` and is shown, not run. Text inside an attribute, a script or a URL has to be escaped in its own way. Most web frameworks do this unless you turn it off. A Content Security Policy header adds a second layer.

### Cross-site request forgery (CSRF)

You're logged in to a site. You then open a bad page in another tab, and it makes your browser send a request to the first site. Your browser adds your cookie, so the request looks like yours.

The fix is a **CSRF token**: a random value in each real form, which the bad page can't know. Setting cookies to `SameSite=Strict` helps too, because the browser then leaves them out of requests that come from other sites. `Lax` still sends them when somebody follows a link.

**The difference between the last two:** XSS runs a script inside the site you trust. CSRF makes your browser send a request that you didn't mean to.

### Which fix goes with which threat

| Threat | What it abuses | Main fix |
| --- | --- | --- |
| SQL injection | A query built from text | Parameterised queries |
| XSS | A page built from text | Escaping output |
| CSRF | A cookie that's sent automatically | CSRF tokens, and `SameSite` cookies |
| Broken access control | A check that's missing on the server | Checking every request, not only hiding the button |

## What stands in front of your app

```text
 1. User --> DNS, to ask for the address
 2. User --> Firewall --> Reverse proxy or load balancer --> App servers --> Database
```

| Part | Its job | What it means for a deployment |
| --- | --- | --- |
| DNS | Turns the app's name into an address | Changes take time to be seen, because answers are kept for their TTL. Lower the TTL before you move. |
| Firewall | Allows only the traffic you expect | Every new port needs a rule. The database should only accept the app servers. |
| Load balancer | Spreads requests over several servers, and checks that each one is healthy | You can update servers one at a time, with no downtime |
| Reverse proxy | Takes requests for the app, and passes them on | It can handle TLS, keep copies of answers, compress them, and hide the servers behind it |

A **web application firewall** (WAF) is a firewall that reads HTTP requests, so it can block things that look like SQL injection or XSS. It buys you time. It doesn't replace fixing the code.

**Forward or reverse?** A **forward** proxy stands in front of users, and makes requests to the internet for them. A **reverse** proxy stands in front of servers, and takes requests from the internet for them.

## Practice lab

{{ <rhel_lab id="ccnaauto-security" /> }}

## Test yourself

{{ <quiz id="ccnaauto-security" /> }}

## Sources

- OWASP: [the Top 10](https://owasp.org/www-project-top-ten/), and its cheat sheets on [SQL injection](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html), [XSS](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html), [CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), [storing passwords](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [secrets](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- Python: [placeholders in sqlite3 queries](https://docs.python.org/3/library/sqlite3.html#sqlite3-placeholders)
- MDN: [SameSite cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)

Next: [infrastructure as code](@/blog/2026/ccna_automation_infrastructure_as_code.md).
