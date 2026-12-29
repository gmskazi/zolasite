+++
title = 'CCNA 12 - Wi-Fi: channels, signal and security'
description = "Choose channels that don't overlap, read signal and noise, compare WPA2 with WPA3, and find out why a laptop won't connect."
date = '2026-12-28T05:50:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Network']
tags = ['CCNA', 'Cisco', 'Wireless', 'Security']

[extra]
search_title = "Wi-Fi channels, RSSI, SNR, WPA2 and WPA3 - CCNA 12"
keycap = 'wifi'
author = 'Aito Nakajima'
series = 'CCNA'
area = 'Infrastructure'

# Drawn by templates/components/diagram.html.
[extra.diagram]
alt = 'Three access points, AP1, AP2 and AP3, connect to switch SW1. They use channels 1, 6 and 11, which do not overlap.'
cols = 3
rows = 2
nodes = [
    { id = 'SW1', x = 2, y = 1, kind = 'switch' },
    { id = 'AP1', x = 1, y = 2, kind = 'host', note = 'Channel 1' },
    { id = 'AP2', x = 2, y = 2, kind = 'host', note = 'Channel 6' },
    { id = 'AP3', x = 3, y = 2, kind = 'host', note = 'Channel 11' },
]
links = [
    { from = 'SW1', to = 'AP1' },
    { from = 'SW1', to = 'AP2' },
    { from = 'SW1', to = 'AP3' },
]
+++

On a cable, each device has a link to itself. On Wi-Fi, everyone on the same channel shares the air, including the people next door.

This guide covers how the air is divided, what weakens a signal, and how to keep strangers out.

**Exam topics:** 1.5 and 1.6 in v2.0. 1.10, 1.11 and 5.9 in v1.1.

## The names you'll see

| Name | What it is |
| --- | --- |
| SSID | The network name people choose from a list |
| BSS | One access point's radio and the clients connected to it |
| BSSID | The MAC address that identifies that BSS |
| ESS | Several access points offering the same SSID, so people can move between them |
| DS | The distribution system: the wired network behind the access points |

Six access points can all offer an SSID called Staff. A laptop sees one network, and chooses between six BSSIDs. Moving from one to another is called **roaming**, and the laptop decides when to do it.

An access point can offer several SSIDs, each with its own VLAN. Keep the number small, because every SSID has to announce itself all the time.

## Bands and channels

| | 2.4 GHz | 5 GHz | 6 GHz |
| --- | --- | --- | --- |
| Reach | Furthest | Shorter | Shortest |
| 20 MHz channels that don't overlap | 3 | Up to about 25, depending on the country | Up to 59, depending on the country |
| Interference | Bluetooth, microwave ovens, neighbours | Less. Some channels are shared with radar | Least |
| Security | Any | Any | WPA3 or Enhanced Open only |

In 2.4 GHz, channel numbers are 5 MHz apart, but a channel can be up to 22 MHz wide. Neighbouring numbers overlap. Only **1, 6 and 11** leave enough room between them.

In 5 GHz, the 20 MHz channels are numbered 36, 40, 44, 48 and so on, and none of them overlap.

### Wider channels

Two channels can be joined to make one of 40 MHz, and those can be joined again to make 80 or 160. A wider channel is faster, but there are fewer to go round. In 2.4 GHz, stay on 20 MHz. In a busy office, 20 or 40 MHz in 5 GHz leaves more channels to share out, so access points overlap less.

### Radar channels

Some 5 GHz channels are shared with weather and military radar. An access point has to listen before it uses one, and leave if it hears radar. This is called dynamic frequency selection, or DFS. If clients are all dropped at once and the channel changes, it's a likely reason.

### Wi-Fi generations

| Name | Standard | Bands |
| --- | --- | --- |
| Wi-Fi 4 | 802.11n | 2.4 and 5 GHz |
| Wi-Fi 5 | 802.11ac | 5 GHz |
| Wi-Fi 6 and 6E | 802.11ax | 2.4 and 5 GHz. 6E adds 6 GHz |
| Wi-Fi 7 | 802.11be | 2.4, 5 and 6 GHz |

## Signal and noise

**RSSI** is how strong the signal is when it arrives. It's in dBm, so it's a negative number, and closer to zero is stronger.

**SNR**, the signal-to-noise ratio, is how far the signal is above the background noise. Take one from the other:

```text
Signal  -62 dBm
Noise   -90 dBm
SNR      28 dB      (-62) - (-90) = 28
```

| | For voice | For data |
| --- | --- | --- |
| RSSI | -67 dBm or stronger | Depends on the device |
| SNR | 25 dB or more | 20 dB or more |

These are Cisco's targets, not limits. A strong signal with a lot of noise is still a bad connection, so look at both.

Every 3 dB doubles or halves the power, and every 10 dB is ten times more or less.

### What weakens it

| Effect | What happens | Example |
| --- | --- | --- |
| Free space loss | The signal spreads out and weakens with distance | A car park |
| Absorption | A material soaks it up | Brick, concrete, people, water |
| Reflection | It bounces off | Metal, mirrors, lift doors |
| Refraction | It bends as it passes through something | Glass, layers of air |
| Diffraction | It bends around an edge | The corner of a building |
| Scattering | It breaks up in many directions | Leaves, rough walls |

### Two kinds of interference between access points

**Co-channel** interference is two access points on the same channel. They can understand each other, so they take turns, and everyone waits longer.

**Adjacent-channel** interference is two access points on channels that overlap, such as 1 and 3. They can't understand each other, so they talk at the same time and damage each other's frames. It's worse, and it's why you don't use channel 3.

More power isn't the answer. A phone's radio is weak, so if the access point shouts, the phone hears it but can't reply. Turn the power down and use more access points.

## Security

| Standard | Encryption | Personal login | Use it? |
| --- | --- | --- | --- |
| WEP | RC4 | A shared key | No. Broken |
| WPA | TKIP, based on RC4 | Pre-shared key | No |
| WPA2 | AES-CCMP | Pre-shared key | Yes, if WPA3 isn't possible |
| WPA3 | AES-CCMP, or the stronger AES-GCMP | SAE | Yes |

### Personal or enterprise

**Personal** uses one password for everybody. It's simple, but when somebody leaves, you have to change it on every device.

**Enterprise** gives each person their own login. The device logs in with **802.1X**, and the access point or its controller checks the login with a **RADIUS** server. That's the same RADIUS as in [guide 4](@/blog/2026/ccna_first_setup.md).

### What WPA3 fixes

In WPA2-Personal, someone can record a device joining and take the recording home. They can then try millions of passwords against it.

WPA3-Personal uses **SAE**, simultaneous authentication of equals. Every guess has to be made against the live network, so a recording is no help. It also means that somebody who learns the password later can't read traffic they recorded earlier.

WPA3 also requires protected management frames, which stop a stranger from sending fake "disconnect" messages.

**Transition mode** accepts WPA2 and WPA3 on one SSID, for the years when you have old and new devices. 6 GHz only allows the WPA3 half.

An open network has no encryption. **Enhanced Open** adds encryption with no password, but doesn't prove whose network it is.

## Check a client

Work up in the same order every time: is it connected, is the signal good, does it have an address, and can it reach the gateway?

On Windows:

```text
C:\> netsh wlan show interfaces
    SSID                   : Staff
    BSSID                  : 00:11:22:33:44:51
    Radio type             : 802.11ax
    Authentication         : WPA2-Personal
    Channel                : 44
    Signal                 : 88%
    State                  : connected

C:\> ipconfig /all
```

| To see | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Signal, channel and security | `netsh wlan show interfaces` | Hold Option and click the Wi-Fi icon | `nmcli dev wifi` |
| IP address and mask | `ipconfig /all` | `ifconfig en0` | `ip addr` |
| Gateway | `ipconfig` | `netstat -rn` | `ip route` |
| DNS server | `ipconfig /all` | `scutil --dns` | `resolvectl status` |

Interface names differ. On a Mac, Wi-Fi is often `en0`, and on Linux it's often `wlan0` or starts with `wl`.

## When it doesn't work

| What you see | Likely cause |
| --- | --- |
| The network isn't in the list | Out of range, a hidden SSID, or a band the device doesn't have |
| It's in the list, but the device can't join | Wrong password, or a WPA3-only network and an old device |
| Connected, but the address starts with 169.254 | No DHCP server answered. Check the VLAN behind the SSID |
| Strong signal, but slow | A busy channel, or interference |
| Works near the access point and not at a desk | Weak signal. Check the RSSI at the desk |
| Drops while walking around | Gaps between access points, or a different VLAN on some of them |

## Test yourself

There's no lab here, because the simulator doesn't have any air. [Guide 13](@/blog/2026/ccna_wireless_controllers.md) has one for the wired side.

{{ <exam id="wireless" /> }}

## Next

[Guide 13, wireless controllers](@/blog/2026/ccna_wireless_controllers.md), connects the access points to a switch and sets up a Wi-Fi network from start to finish.

## Sources

- Cisco: [the radio guide (PDF)](https://www.cisco.com/c/en/us/td/docs/wireless/controller/9800/technical-reference/wireless-rf-reference-guide.pdf), [the WPA3 guide (PDF)](https://www.cisco.com/c/en/us/td/docs/wireless/controller/9800/technical-reference/wpa3-dg.pdf), [signal targets for voice](https://www.cisco.com/c/en/us/support/docs/wireless/5500-series-wireless-controllers/116057-site-survey-guidelines-wlan-00.html) and [signal-to-noise ratio](https://documentation.meraki.com/Wireless/Design_and_Configure/Architecture_and_Best_Practices/Signal-to-Noise_Ratio_%28SNR%29_and_Wireless_Signal_Strength)
- Wi-Fi Alliance: [Wi-Fi 4, 5 and 6](https://www.wi-fi.org/news-events/newsroom/wi-fi-alliance-introduces-wi-fi-6) and [Wi-Fi 7](https://www.wi-fi.org/discover-wi-fi/wi-fi-certified-7)
