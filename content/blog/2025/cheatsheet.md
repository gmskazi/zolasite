+++
title = 'Cheatsheet'
description = "Keyboard shortcuts for the programs I use the most: tmux, LazyVim, Ghostty, Yazi, Raycast, Rex, OmniWM and more."
date = '2025-02-07'
updated = '2026-12-29'
draft = false
in_search_index = true

[taxonomies]
categories = ['Mac', 'Linux']
tags = ['Tools', 'Terminal']

[extra]
search_title = "Cheat sheet for tmux, LazyVim, Ghostty and Raycast"
keycap = 'keys'
toc_depth = 1
layout = "sheet"
author = 'Aito Nakajima'
+++

Personal Cheatsheet for the programs that I use the most.

Each app has its own keyboard. Look a key up, or practice and see how many you know. Your scores are saved in this browser.

## Ghostty Terminal

{{ <board app="ghostty" /> }}

### Ghostty config location

```bash
~/.config/ghostty/config
```

### Shortcuts

{{ <shortcuts app="ghostty" /> }}

#### "List Ghostty keybindings"

```bash
ghostty +list-keybinds
```

---

## Rex Terminal

{{ <board app="rex" /> }}

### Rex config location

```bash
~/.config/rex/init.lua
```

[**My Rex guide**](@/blog/2026/rex.md)

[**Every Rex action and its default shortcut**](https://www.superlogical.com/rex/docs/reference/mac-actions)

---

### Shortcuts

I added the first two in the config file. The rest are built in.

{{ <shortcuts app="rex" /> }}

---

## OmniWM

{{ <board app="omniwm" /> }}

### Config location

```bash
~/.config/omniwm/settings.luau
~/.config/omniwm/init.luau
```

[**My OmniWM guide**](@/blog/2026/omniwm.md)

[**OmniWM on GitHub**](https://github.com/OmniNull/OmniWM)

---

### Shortcuts

{{ <shortcuts app="omniwm" /> }}

---

## Yazi

{{ <board app="yazi" /> }}

### Config location

```bash
~/.config/yazi/yazi.toml
```

[**Documentation for shortcuts**](https://yazi-rs.github.io/docs/quick-start)

---

### Shortcuts

{{ <shortcuts app="yazi" /> }}

---

## LazyVim

{{ <board app="lazyvim" /> }}

![lazyvim](/images/2025/lazyvim.png)

### Config Location

```bash
~/.config/nvim/
```

---

### Shortcuts

{{ <shortcuts app="lazyvim" /> }}

---

## Tmux

{{ <board app="tmux" /> }}

### Config Location

```bash
~/.tmux.conf
```

---

### Shortcuts

{{ <shortcuts app="tmux" /> }}

---

## Zen browser

{{ <board app="zen" /> }}

---

### Shortcuts

{{ <shortcuts app="zen" /> }}

---

## Homerow

{{ <board app="homerow" /> }}

---

### Shortcuts

{{ <shortcuts app="homerow" /> }}

---

## macshot

{{ <board app="macshot" /> }}

[**macshot on GitHub**](https://github.com/sw33tLie/macshot)

---

### Shortcuts

{{ <shortcuts app="macshot" /> }}

---

## Raycast

{{ <board app="raycast" /> }}

---

[**Raycast Manual**](https://manual.raycast.com/)

### Shortcuts

{{ <shortcuts app="raycast" /> }}

---

## ChatGPT

{{ <board app="chatgpt" /> }}

---

### Shortcuts

{{ <shortcuts app="chatgpt" /> }}

---

## Raindrop.io

{{ <board app="raindrop" /> }}

---

### Shortcuts

{{ <shortcuts app="raindrop" /> }}

---

## Custom Shortcuts found in zshrc

| **Command** | **Description** |
| :---------: | --------------- |
| ll | "ls -la --tree --git-ignore" |
| reload | "source ~/.zshrc" |
| brewup | "brew update && brew upgrade && brew doctor && brew cleanup" |
| y | Yazi but also changes you to that directory when you quit |
| mcd | Create a folder and change into it |
| killps | Kill all processes that match a name |
| ? | Search DuckDuckGo in the terminal with w3m |
| Alt+s or Esc+s | fzf prompt to connect to tmux session using sesh |

---
