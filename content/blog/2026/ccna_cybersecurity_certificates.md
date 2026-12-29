+++
title = "CCNA Cybersecurity 7 - Certificates, encryption and evasion"
description = "Read an X.509 certificate and a cipher suite, know what crosses the network in TLS, and see how attackers hide their traffic."
date = '2026-12-29T05:55:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Cybersecurity"]
tags = ["CCNA Cybersecurity", "Cisco", "Security"]

[extra]
search_title = "X.509, cipher suites and PKCS: CCNA Cybersecurity"
keycap = "TLS"
author = 'Aito Nakajima'
series = "CCNA Cybersecurity"
area = "Monitoring"
+++

Encryption protects your data, and it also hides an attacker's. This guide covers how certificates work, how to read one, and what attackers do to stay out of sight.

**Exam topics:** 2.9 evasion and obfuscation, 2.10 the impact of certificates, and 2.11 certificate components.

## Two kinds of encryption

| | Symmetric | Asymmetric |
| --- | --- | --- |
| Keys | One secret key, shared by both sides | A pair. The public one is for everyone, and the private one is never shared. |
| Speed | Fast | Slow |
| Used for | The data itself | Proving who you are, and agreeing on a key |
| Examples | AES, ChaCha20 | RSA, elliptic curves |
| The problem | How do you share the key safely? | How do you know whose public key it is? |

TLS uses both. It uses asymmetric keys to prove who the server is and to agree on a secret, then symmetric encryption for everything after that.

A certificate answers the last question in the table. It's a public key and a name, signed by somebody you already trust.

## What crosses the network

| | Does it cross the network? |
| --- | --- |
| The server's certificate, with its public key | Yes. It's safe, because it's signed and public. |
| The server's private key | **Never** |
| A signature made with the private key | Yes. It proves that the server has the key. |
| The key that encrypts the data | Never. Both sides work it out from the key exchange. |

If you see a private key in a capture, something is very wrong.

**PKI**, public key infrastructure, is everything that issues and looks after certificates. A **certificate authority** (CA) checks who's asking, then signs. Your computer comes with a list of root CAs that it trusts. A root signs intermediate CAs, and those sign websites. That's the **chain of trust**.

## Read a certificate

Certificates on the web follow the **X.509** standard. These are the parts to know:

| Field | What it holds |
| --- | --- |
| Version | Nearly always 3 |
| Serial number | The CA's own number for it. It's used to revoke a certificate. |
| Signature algorithm | How the CA signed it, such as ECDSA with SHA-256 |
| Issuer | Who signed it |
| Validity | The first and last date that it's good for |
| Subject | Who it's for |
| Public key | The subject's public key |
| Extensions | Extra rules, such as the other names that it covers |

Browsers check the site's name against the **subject alternative name** extension.

`openssl` shows you any of it:

```bash
openssl x509 -in www.crt -noout -subject -issuer -dates
openssl x509 -in www.crt -noout -ext subjectAltName
openssl verify -CAfile ca.crt www.crt
```

## When a browser complains

| Problem | What it could mean |
| --- | --- |
| Expired | Perhaps somebody forgot to renew it. An old certificate doesn't mean an attack by itself. |
| Self-signed, or from a CA that isn't trusted | A test server, or somebody in the middle |
| Wrong name | The site moved, or you're not where you think you are |
| Revoked | The CA has cancelled it, perhaps because the key was stolen |
| Weak signature or short key | It's old, and could be forged |

A padlock only means that the connection is encrypted, and that the certificate matches the name. A phishing site can have a perfectly good certificate for its own name.

Some companies also decrypt traffic on purpose. A proxy opens each connection, checks inside, then encrypts it again with the company's own certificate. Every computer has to trust the company's CA for that to work.

## Cipher suites, key exchange and versions

A **cipher suite** is the set of methods that the two sides agree on. In TLS 1.2, its name lists all of them:

```text
TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256
```

| Part | Job |
| --- | --- |
| `ECDHE` | **Key exchange**: how both sides get the same secret |
| `RSA` | **Authentication**: the kind of key in the certificate |
| `AES_128_GCM` | **Encryption** of the data |
| `SHA256` | **Hash**, used when making keys |

TLS 1.3 names are shorter, such as `TLS_AES_256_GCM_SHA384`. They have only the encryption and the hash, because the key exchange is chosen separately.

The last **E** in `ECDHE` is for ephemeral, which means that a new secret is made for each connection. If someone records your traffic today and steals the server's key next year, they still can't read it. That's called **forward secrecy**.

Three kinds of key exchange, from what you might see in a name:

| Kind | How it works | Forward secrecy |
| --- | --- | --- |
| `RSA` | The client makes a secret, and encrypts it with the key in the server's certificate | No. TLS 1.3 removed it. |
| `DHE` | Diffie-Hellman, with new keys for each connection | Yes |
| `ECDHE` | The same idea, on an elliptic curve | Yes |

| Version | Use it? |
| --- | --- |
| SSL 2.0 and 3.0 | No. They're broken. |
| TLS 1.0 and 1.1 | No. They were retired in 2021. |
| TLS 1.2 | Yes, with modern cipher suites |
| TLS 1.3 | Yes. It dropped the old methods, and hides more of the handshake. |

In TLS 1.3 the certificate itself is encrypted. A capture shows the name that the client asked for, and not the certificate that came back. A newer addition, **Encrypted Client Hello**, can hide the name too. In TLS 1.2 you can see both.

## PKCS

PKCS stands for public-key cryptography standards. They say how keys and certificates are stored and sent. Five are worth knowing:

| Standard | What it's for |
| --- | --- |
| PKCS #1 | RSA keys and signatures |
| PKCS #7 | Signed or encrypted messages, and lists of certificates |
| PKCS #8 | Private keys |
| PKCS #10 | A certificate signing request, which you send to a CA |
| PKCS #12 | One file with a certificate and its private key, often ending in `.p12` or `.pfx` |

A `.p12` file that's sent by email should worry you, because the private key is usually in it.

## How attackers hide

| Technique | How it works | What can give it away |
| --- | --- | --- |
| **Encryption** | C2 traffic looks like any other HTTPS | Timing, size, where it goes, and an odd certificate |
| **Tunneling** | One protocol is carried inside another, such as data in DNS queries or anything inside SSH | Very long DNS names, or far too many of them |
| **Proxies** | Traffic goes through another computer, or several, as with Tor | Known relay addresses |
| **Obfuscation** | A script or file is scrambled so that signatures don't match | Long strings of Base64, or a file that unpacks itself |
| **Blending in** | It uses ports and services that you already allow | A program that has no reason to talk to that service |

Encoding isn't encryption. Base64 hides nothing from anyone who recognises it, but it can get past a simple search for a word.

When you can't read the contents, there's still plenty to look at: addresses, names, ports, sizes and times. Malware that checks in every 60 seconds is regular, even if it's encrypted.

## Practice lab

{{ <rhel_lab id="ccnacbr-certificates" /> }}

## Test yourself

{{ <quiz id="ccnacbr-certificates" /> }}

## Sources

- IETF: [RFC 5280, X.509 certificates](https://www.rfc-editor.org/rfc/rfc5280), [RFC 9846, TLS 1.3](https://www.rfc-editor.org/rfc/rfc9846), [RFC 5246, TLS 1.2](https://www.rfc-editor.org/rfc/rfc5246), [RFC 5289, elliptic curve suites with GCM](https://www.rfc-editor.org/rfc/rfc5289) and [RFC 8996, retiring TLS 1.0 and 1.1](https://www.rfc-editor.org/rfc/rfc8996)
- IETF: PKCS [#1](https://www.rfc-editor.org/rfc/rfc8017), [#7](https://www.rfc-editor.org/rfc/rfc2315), [#8](https://www.rfc-editor.org/rfc/rfc5958), [#10](https://www.rfc-editor.org/rfc/rfc2986) and [#12](https://www.rfc-editor.org/rfc/rfc7292)
- IETF: [RFC 9849, Encrypted Client Hello](https://www.rfc-editor.org/rfc/rfc9849), and why not to use [SSL 2.0](https://www.rfc-editor.org/rfc/rfc6176) and [SSL 3.0](https://www.rfc-editor.org/rfc/rfc7568)
- NIST's glossary: [symmetric](https://csrc.nist.gov/glossary/term/symmetric_cryptography) and [asymmetric](https://csrc.nist.gov/glossary/term/asymmetric_cryptography) cryptography, and [PKI](https://csrc.nist.gov/glossary/term/public_key_infrastructure)
- MITRE ATT&CK: [protocol tunneling](https://attack.mitre.org/techniques/T1572/), [proxies](https://attack.mitre.org/techniques/T1090/), [encrypted channels](https://attack.mitre.org/techniques/T1573/) and [obfuscated files](https://attack.mitre.org/techniques/T1027/)

Next: [Windows, Linux and server profiles](@/blog/2026/ccna_cybersecurity_operating_systems.md).
