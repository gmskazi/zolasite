+++
title = "CCNA Automation 6 - APIs with Python"
description = "Call an API with Python's requests library, log in three ways, find out why a request failed, and see how webhooks work."
date = '2026-12-29T04:45:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Python"]

[extra]
search_title = "Python requests and webhooks: CCNA Automation"
keycap = "req"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "APIs and platforms"
+++

Now the same requests from Python, with the `requests` library. It's the one the exam names. You'll also see how to log in to an API, how to work out what went wrong, and what a webhook is.

**Exam topics:** 2.9 calling an API with `requests`, 2.7 authentication, 2.5 troubleshooting, 2.2 webhooks, and 5.14 reading a sequence diagram.

## A request in Python

```python
import os

import requests

url = "https://api.lab.example.com/v1/devices"
headers = {"X-API-Key": os.environ["API_KEY"]}

response = requests.get(url, headers=headers, params={"site": "perth"}, timeout=5)
response.raise_for_status()

for device in response.json()["devices"]:
    print(device["name"], device["ip"])
```

There's one function for each method: `requests.get`, `post`, `put`, `patch` and `delete`. They take the same arguments:

| Argument | What it does |
| --- | --- |
| `headers={…}` | Adds headers |
| `params={…}` | Builds the query, and escapes anything that needs it |
| `json={…}` | Turns a dictionary into JSON, and sets `Content-Type: application/json` |
| `data=…` | Sends text as it is, or a dictionary as a web form. It **doesn't** say that it's JSON. |
| `auth=(user, password)` | Basic authentication |
| `timeout=5` | Gives up after 5 seconds without an answer. There's no limit unless you set one. |
| `verify=False` | Skips the certificate check. Only for labs. |

And this is what comes back:

| | |
| --- | --- |
| `response.status_code` | The number, such as `200` |
| `response.ok` | `True` for anything under 400 |
| `response.json()` | The body, as Python data |
| `response.text` | The body, as text |
| `response.headers["Retry-After"]` | A header. Capitals don't matter. |
| `response.raise_for_status()` | Stops with an error if the code is 4xx or 5xx |

`requests` **doesn't** stop by itself when it gets a 404 or a 500. If you don't check, your script carries on with an error message in place of the data.

## Three ways to say who you are

| | How it's sent | In Python |
| --- | --- | --- |
| Basic | `Authorization: Basic` and then `user:password` in Base64 | `auth=("dev", "practice")` |
| API key | A header or a query parameter that the API chooses | `headers={"X-API-Key": key}` |
| Token | Often `Authorization: Bearer` and the token, or a header of the API's own | `headers={"Authorization": f"Bearer {token}"}` |

**Base64 isn't encryption.** Anyone who sees it can turn it back into the password, so basic authentication is only safe inside HTTPS.

A **custom token** takes two steps. You log in once, then send what you got with every request until it runs out:

```python
base = "https://api.lab.example.com/v1"

login = requests.post(f"{base}/token", auth=("dev", "practice"), timeout=5)
login.raise_for_status()
token = login.json()["token"]

headers = {"Authorization": f"Bearer {token}"}
response = requests.get(f"{base}/devices", headers=headers, timeout=5)
```

Tokens are better than sending a password each time. They run out, they can be cancelled one at a time, and they can be limited to what a script needs.

Keep keys, passwords and tokens out of your code. Read them from environment variables, or from a tool made for storing secrets.

## Work out what went wrong

Start with the status code, then compare your request with the documentation:

| You get | Look at |
| --- | --- |
| A connection error, with no code at all | The host name, DNS, a firewall, or whether you have a route |
| A certificate error | The host name, the date, and who signed the certificate |
| 400 | The body. Read the message, then check each field's name and type. |
| 401 | The key or token. Is it there, is it spelt right, has it run out, and is it in the header the documentation names? |
| 403 | What that account is allowed to do |
| 404 | The path, the version and the ID |
| 405 | The method |
| 415 | `Content-Type`. Did you use `data=` when you meant `json=`? |
| 429 | How often you call it. Wait for `Retry-After`. |
| 500 or 503 | Try again later. If it keeps happening, tell whoever runs the API. |

When you can't see what's wrong, print what was really sent:

```python
print(response.request.method, response.request.url)
print(response.request.headers)
print(response.request.body)
print(response.status_code, response.text)
```

To wait and try again after a 429:

```python
import time

response = requests.get(url, headers=headers, timeout=5)
while response.status_code == 429:
    time.sleep(int(response.headers["Retry-After"]))
    response = requests.get(url, headers=headers, timeout=5)
```

This works for an API that always sends a number of seconds. The header is optional, and it can also be a date, so check the documentation.

## Webhooks

With an ordinary API, you ask. If you want to know the moment something happens, you'd have to keep asking, and almost every answer would be "nothing yet". That's **polling**.

A **webhook** turns it around. You give a service the address of your own web server. When something happens, the service sends **you** a `POST` with the details.

Setting one up in Webex looks like this:

```python
requests.post(
    "https://webexapis.com/v1/webhooks",
    headers={"Authorization": f"Bearer {token}"},
    json={
        "name": "New messages",
        "targetUrl": "https://hooks.example.com/webex",
        "resource": "messages",
        "event": "created",
        "secret": secret,
    },
    timeout=10,
)
```

From then on, each new message makes Webex send a `POST` to `targetUrl`. Because there's a secret, Webex signs each one, and puts the signature in a header. Your server works out the same signature from the body and compares them.

Meraki does it another way. It puts the shared secret inside the JSON body, and only sends to HTTPS addresses.

Whoever knows the address could send fake events to it. So your server should:

- Use HTTPS.
- **Check that it came from the service**, with a secret that only you and the service know.
- Answer quickly with a 2xx code, and do any slow work afterwards. Many services send an event again if you don't answer in time.
- Cope with the same event arriving twice.

## Read a sequence diagram

A sequence diagram shows who says what to whom, and in what order. Time runs down the page. A solid arrow is usually a request, and a dashed one is the answer.

```text
 Script              Catalyst Center          Webex
   |                        |                   |
   | POST /auth/token       |                   |
   |----------------------->|                   |
   |        200 and a token |                   |
   |<- - - - - - - - - - - -|                   |
   | GET /network-device    |                   |
   | X-Auth-Token: ...      |                   |
   |----------------------->|                   |
   |     200 and the devices|                   |
   |<- - - - - - - - - - - -|                   |
   |                        |                   |
   | POST /messages                             |
   | Authorization: Bearer ...                  |
   |------------------------------------------->|
   |                           200 and a message|
   |<- - - - - - - - - - - - - - - - - - - - - -|
```

Read it from the top. The script logs in to Catalyst Center, and uses the token to get the devices. Then it posts to Webex, with a different token. If the first request failed, the second couldn't happen, because it needs the token.

When a question shows one, ask these for each arrow: who sends it, what method is it, does it need something from an earlier answer, and does anything wait for it?

## Practice lab

{{ <rhel_lab id="ccnaauto-requests" /> }}

## Test yourself

{{ <quiz id="ccnaauto-requests" /> }}

## Sources

- Requests: [the quickstart](https://requests.readthedocs.io/en/latest/user/quickstart/) and [authentication](https://requests.readthedocs.io/en/latest/user/authentication/)
- IETF: [RFC 7617, basic authentication](https://www.rfc-editor.org/rfc/rfc7617) and [RFC 6750, bearer tokens](https://www.rfc-editor.org/rfc/rfc6750)
- Webex: [creating a webhook](https://developer.webex.com/docs/api/v1/webhooks/create-a-webhook) and [checking its signature](https://developer.webex.com/admin/docs/receive-and-verify-webhooks). Cisco: [Meraki webhooks](https://developer.cisco.com/meraki/webhooks/introduction).

Next: [Cisco's platforms and their APIs](@/blog/2026/ccna_automation_cisco_platforms.md).
