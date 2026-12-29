+++
title = "CCNA Automation 5 - How REST APIs work"
description = "Build a REST request from documentation, read the response, and know what every common HTTP status code wants you to do."
date = '2026-12-29T04:50:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Automation"]

[extra]
search_title = "REST APIs and HTTP status codes: CCNA Automation"
keycap = "API"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "APIs and platforms"
+++

An API is how one program asks another for something. This guide covers how a request is built, what the answer means, and what to do when it isn't the answer you wanted. You'll use `curl`, so that nothing is hidden.

**Exam topics:** 2.1 building a request from documentation, 2.3 limits, 2.4 response codes, 2.6 the parts of a response, and 2.8 styles of API. 2.7, authentication, starts here and carries on in the next guide.

## The parts of a request

```http
POST /v1/devices?notify=no HTTP/1.1
Host: api.lab.example.com
X-API-Key: lab-key-write
Content-Type: application/json
Accept: application/json

{"name": "SW4", "site": "perth", "role": "access", "ip": "10.1.0.14"}
```

| Part | Here | What it does |
| --- | --- | --- |
| Method | `POST` | Says what you want to do |
| Path | `/v1/devices` | Says what you want to do it to |
| Query | `notify=no` | Options and filters, after `?` and joined with `&` |
| Headers | `X-API-Key` and the rest | Facts about the request, such as who you are and what format it's in |
| Body | The JSON | The data you're sending. `GET` and `DELETE` don't usually have one. |

Two headers get mixed up. **`Content-Type` is the format of what you're sending.** **`Accept` is the format you'd like back.**

## REST in one table

REST treats everything as a **resource** with its own URL, and uses the HTTP methods to work on it. The method and URL together say what happens:

| Method | What it does | On `/v1/devices` | On `/v1/devices/3` | Safe to repeat |
| --- | --- | --- | --- | --- |
| `GET` | Read | Lists devices | Shows device 3 | Yes |
| `POST` | Create | Adds a device | | No, you'd get two |
| `PUT` | Replace | | Replaces device 3 with what you send | Yes |
| `PATCH` | Change part | | Changes only the fields you send | Not always |
| `DELETE` | Delete | | Removes device 3 | Yes |

The proper word for "safe to repeat" is **idempotent**: doing it twice leaves things the same as doing it once.

REST is also **stateless**. The server doesn't remember your last request, so each one has to carry everything it needs, including who you are.

## Read the documentation

One of Cisco's topics is building a request from a piece of documentation. Here's the documentation for the made-up API in this guide's labs:

| | |
| --- | --- |
| Base URL | `https://api.lab.example.com/v1` |
| Authentication | Your key in `X-API-Key`, or a token from `POST /token` in `Authorization: Bearer` |
| `GET /devices` | Lists devices. Filters: `site`, `role`, `name`. Pages: `limit` (up to 50) and `offset`. |
| `POST /devices` | Adds one. Needs `name`, `site`, `role` and `ip`. Can have `vlans` and `managed`. |
| `GET /devices/{id}` | Shows one |
| `PUT`, `PATCH /devices/{id}` | Replaces it, or changes part of it |
| `DELETE /devices/{id}` | Removes it. Answers 204. |
| `POST /token` | Send a user name and password with basic authentication. Gives a token that lasts an hour. |
| `site` is one of | `perth`, `sydney` |
| `role` is one of | `access`, `core`, `router`, `firewall` |
| Limit | 10 requests in 10 seconds |

Take it in this order: the base URL, the path, the method, how to prove who you are, then the body.

```bash
curl -H 'X-API-Key: lab-key-read' 'https://api.lab.example.com/v1/devices?site=perth&role=access'
```

The quotes around the URL matter. Without them, the shell sees `&` and splits the line in two.

| curl option | What it does |
| --- | --- |
| `-X METHOD` | Sets the method. It's `GET` if you don't say, or `POST` if there's a body. |
| `-H 'Name: value'` | Adds a header |
| `-d 'text'`, `-d @file` | Sends a body, typed here or from a file |
| `-u user:password` | Basic authentication |
| `-i` | Shows the response headers too |
| `-k` | Accepts a certificate that can't be checked. Only for labs. |

`{id}` in documentation means "put a value here". Don't type the braces.

## The parts of a response

```http
HTTP/1.1 201 Created
Date: Mon, 08 Feb 2027 09:30:07 GMT
Content-Type: application/json
Location: /v1/devices/7

{"id": 7, "name": "SW4", "site": "perth", "role": "access", "ip": "10.1.0.14", "vlans": [], "managed": false}
```

First the **status code**, then the **headers**, then an empty line and the **body**. Look at them in that order. The code tells you whether it worked, and the body usually tells you why it didn't.

## Status codes

The first digit says who has the next move:

| Range | Meaning |
| --- | --- |
| 2xx | It worked |
| 3xx | Look somewhere else |
| 4xx | You made a mistake, so change the request |
| 5xx | The server has a problem. The same request might work later. |

| Code | Name | What to do about it |
| --- | --- | --- |
| 200 | OK | Read the body |
| 201 | Created | The new resource's address is often in `Location` |
| 202 | Accepted | It's started, but it isn't finished. Check again later. |
| 204 | No Content | It worked, and there's no body. Don't try to parse one. |
| 301 | Moved Permanently | Use the address in `Location` from now on |
| 304 | Not Modified | Your saved copy is still right |
| 400 | Bad Request | Something in the request is wrong. Check the body and the field names. |
| 401 | Unauthorized | It doesn't know who you are. Check the key or token. |
| 403 | Forbidden | It understood, and it won't do it. Perhaps your account isn't allowed to. |
| 404 | Not Found | Check the path and the ID |
| 405 | Method Not Allowed | The path is right, but not with that method. `Allow` lists the ones that work. |
| 409 | Conflict | It clashes with something that's there, such as a name that's taken |
| 415 | Unsupported Media Type | Check `Content-Type` |
| 429 | Too Many Requests | Slow down. `Retry-After` may say how long to wait. |
| 500 | Internal Server Error | The server broke. It isn't your request, unless it always happens with this one. |
| 502 | Bad Gateway | A proxy got a bad answer from the server behind it |
| 503 | Service Unavailable | Overloaded, or down for maintenance |
| 504 | Gateway Timeout | A proxy got no answer in time |

**401 or 403?** 401 means "who are you?", and 403 means "I know who you are, and no". Its name is misleading: 401 is about authentication, not permission. A 403 can have other reasons, so read the body.

## Limits you have to work with

| Limit | What it means for you |
| --- | --- |
| Rate limits | Only so many requests in a set time. After that you get 429. Wait, then try again. |
| Pages | Long lists come in pieces. Keep asking for the next page until there isn't one. |
| Timeouts | Slow requests are cut off. Set your own timeout too, so that your script doesn't wait forever. |
| Permissions | A key can be read-only, or cover only some of the data |
| Versions | `/v1` can be retired. Read the notes when a new one comes out. |
| Size | Very large bodies are refused |
| Cost | Some APIs charge for each request |

Pages are done in different ways. Some use `limit` and `offset`, some give you a token for the next page, and Meraki puts the next address in a header called `Link`.

## Other styles of API

| Style | How it thinks | Examples |
| --- | --- | --- |
| REST | Resources with URLs, and HTTP methods | Meraki, Catalyst Center, Webex |
| RPC | Actions. You call a named procedure and pass it values. | NETCONF, gRPC, JSON-RPC, XML-RPC |

SOAP is an older style that wraps XML messages in an envelope. Cisco Unified Communications Manager still uses it for its AXL API.

There's a second question, about waiting:

- **Synchronous:** you ask, and the connection stays open until the answer comes. It's simple, and good for quick jobs.
- **Asynchronous:** you ask, and get "I've started" straight away, usually with a 202 and an ID. You check on it later, or it tells you when it's done. It's better for slow jobs, because your program can do other things while it waits.

Catalyst Center works like that when it changes something. It answers with a task ID, and you ask about the task until it's finished.

## Practice lab

{{ <rhel_lab id="ccnaauto-apis" /> }}

## Test yourself

{{ <quiz id="ccnaauto-apis" /> }}

## Sources

- IETF: [RFC 9110, HTTP semantics](https://www.rfc-editor.org/rfc/rfc9110), for methods and status codes
- IETF: [RFC 5789, PATCH](https://www.rfc-editor.org/rfc/rfc5789), and [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585), for 429
- Roy Fielding: [the dissertation that described REST](https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)
- curl: [the manual](https://curl.se/docs/manpage.html)
- Cisco: [rate limits](https://developer.cisco.com/meraki/api-v1/rate-limit/) and [pages](https://developer.cisco.com/meraki/api-v1/pagination/) in the Meraki API

Next: [calling APIs from Python](@/blog/2026/ccna_automation_python_requests.md).
