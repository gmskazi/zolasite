+++
title = 'RHCSA 18 - Open and close ports with firewalld'
description = 'Open a service or a port in firewalld, keep the rule after a restart, and work out which zone a connection belongs to.'
date = '2026-12-29T02:35:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCSA', 'RHEL', 'Security']

[extra]
search_title = "firewall-cmd: zones, services and ports - RHCSA"
keycap = 'firewall'
author = 'Aito Nakajima'
series = 'RHCSA'
area = 'Users and security'
+++

A web server can be running perfectly and still be out of reach. When it works from the server itself and not from anywhere else, look at the firewall.

**Exam objectives:** Restrict network access using `firewall-cmd` and `firewalld`, and configure firewall settings.

## See what's open

```bash
firewall-cmd --state
firewall-cmd --get-active-zones
firewall-cmd --list-all
```

```text
public (default, active)
  target: default
  ingress-priority: 0
  egress-priority: 0
  icmp-block-inversion: no
  interfaces: enp1s0
  sources: 
  services: cockpit dhcpv6-client ssh
  ports: 
```

Anything that isn't listed is turned away, apart from `ping`. The output goes on, but these are the lines you'll use most.

## Open a service

```bash
firewall-cmd --permanent --add-service=http
firewall-cmd --reload
firewall-cmd --list-services
```

There are two sets of rules: the ones in use now, and the ones that are saved. `--permanent` changes only the saved ones, and `--reload` puts those in use. **So you need both commands.**

| You run | Works now | Works after a restart |
| --- | --- | --- |
| `--add-service=http` | Yes | No |
| `--permanent --add-service=http` | No | Yes |
| The second, then `--reload` | Yes | Yes |

If you've tried rules without `--permanent` and they work, `firewall-cmd --runtime-to-permanent` saves them all.

A service is a name for one or more ports. `firewall-cmd --get-services` lists the names, and `firewall-cmd --info-service=nfs` shows what one opens.

## Open a port

If there's no name for it, give the number and `tcp` or `udp`:

```bash
firewall-cmd --permanent --add-port=8080/tcp
firewall-cmd --permanent --add-port=5000-5010/udp
firewall-cmd --reload
```

To close it, use `--remove-port` or `--remove-service` in the same way.

## Use zones

A zone is a set of rules for connections you trust to the same degree. `public` is the default. `trusted` allows everything, `drop` ignores everything, and there are others in between.

Each connection goes to one zone, picked in this order:

1. The zone that has its source address.
2. The zone that has the network card it came in on.
3. The default zone.

So you can give one network its own rules. It gets those instead of the default zone's, not as well as them. Here, only `10.20.0.0/24` can reach the database:

```bash
firewall-cmd --permanent --zone=internal --add-source=10.20.0.0/24
firewall-cmd --permanent --zone=internal --add-service=mysql
firewall-cmd --reload
firewall-cmd --zone=internal --list-all
```

| To do this | Run |
| --- | --- |
| Change the default zone | `firewall-cmd --set-default-zone=home` |
| Move a network card | `firewall-cmd --permanent --zone=home --change-interface=enp1s0` |
| See every zone | `firewall-cmd --list-all-zones` |

Without `--zone`, a command changes the default zone. `--set-default-zone` is the exception to the rule above: it changes both sets at once.

## Allow one address with a rich rule

For more detail than a zone gives, there are rich rules. This one goes in the default zone and lets one address use SSH. It only makes a difference once you've removed the `ssh` service from that zone, because until then everyone can:

```bash
firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="192.168.50.11" service name="ssh" accept'
firewall-cmd --reload
```

`man firewalld.richlanguage` has examples you can copy.

## Test it from the other side

The firewall doesn't stop the server from reaching itself, so `curl localhost` proves nothing. Go to another server and try from there:

```bash
curl -v http://servera
```

`curl` only says `Could not connect to server` when it fails. With `-v`, a line near the top gives the reason:

| What you see | What it means |
| --- | --- |
| The page | It works |
| `No route to host` | If `ping` works, the firewall turned it away. If not, check the address and the network. |
| `Connection refused` | It got through, but nothing is listening |

Check too that it's on at boot with `systemctl is-enabled firewalld`. A task to open a port isn't a reason to turn the firewall off.

## Practice lab

{{ <rhel_lab id="rhcsa-firewall" /> }}

## Test yourself

{{ <quiz id="rhcsa-firewall" /> }}

## Sources

- Red Hat: [firewalld zones](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-firewalld_zones), [working with zones](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-working_with_firewalld_zones) and [controlling traffic with firewalld](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/secure-controlling_network_traffic_using_firewalld)
- On the server: `man firewall-cmd`, `man firewalld.zones`, `man firewalld.richlanguage`
