+++
title = 'Cheatsheet'
description = "Keyboard shortcuts for the programs I use the most: tmux, LazyVim, Ghostty, Yazi, Raycast, Rex, OmniWM and more."
date = '2025-02-07'
updated = '2026-12-28'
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

## Ghostty Terminal

### Ghostty config location

```bash
~/.config/ghostty/config
```

### Shortcuts

---

#### "Window Management"

| Command | Description      |
| :-----: | ---------------- |
|  cmd+`  | Quick Terminal   |
|  cmd+n  | New Terminal     |
|  cmd+q  | Quit Application |

#### "Tab Management"

|   Command   | Description          |
| :---------: | -------------------- |
|    cmd+t    | New tab              |
|    cmd+w    | Close split or tab   |
|  cmd+[1~8]  | Jump to another tab  |
|    cmd+9    | Jump to the last tab |
| cmd+shift+[ | Previous tab         |
| cmd+shift+] | Next tab             |

#### "Font Size"

| Command | Description        |
| :-----: | ------------------ |
|  cmd++  | Increase font size |
|  cmd+-  | Decrease font size |
|  cmd+0  | Reset text size    |

#### "Configurations"

|   Command   | Description   |
| :---------: | ------------- |
|    cmd+,    | Open Config   |
| cmd+shift+, | Reload config |

#### "List Ghostty keybindings"

```bash
ghostty +list-keybinds
```

---

## Rex Terminal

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

### Config location

```bash
~/.config/yazi/yazi.toml
```

[**Documentation for shortcuts**](https://yazi-rs.github.io/docs/quick-start)

---

### Shortcuts

#### "Navigation"

| Command | Description                                     |
| :-----: | ----------------------------------------------- |
|    h    | Leave the current directory and into its parent |
|    j    | Move the cursor down                            |
|    k    | Move the cursor up                              |
|    l    | Enter hovered directory                         |
|    K    | Seek up 5 units in the preview                  |
|    J    | Seek down 5 units in the preview                |
|  g=>g   | Move cursor to the top                          |
|    G    | Move cursor to the bottom                       |
|    z    | Jump to a file or directory using fzf           |
|    Z    | Jump to a directory using zoxide                |

#### "Selection"

| Command | Description                        |
| :-----: | ---------------------------------- |
|  Space  | Select single files/dir            |
| ctrl-a  | Select all files/dir               |
| ctrl-r  | Inverse selection of all files/dir |
|   esc   | Cancel                             |

#### "File Operations"

|  Command   | Description                                         |
| :--------: | --------------------------------------------------- |
| o or enter | Open selected files                                 |
|     O      | Open selected files interactively                   |
|    tab     | Show file information                               |
|     y      | Yank selected files (copy)                          |
|     x      | Yank selected files (cut)                           |
|     p      | Paste yanked files                                  |
|     P      | Paste yanked files (Overwrite files if they exists) |
|     d      | Trash selected files                                |
|     D      | Permanently Delete selected files                   |
|     a      | Create a file (ends with / for directories)         |
|     r      | Rename selected files                               |
|     .      | Toggle the visibility of hidden files               |

#### "Copy paths"

| Command | Description             |
| :-----: | ----------------------- |
|  c=>c   | Copy the file path      |
|  c=>d   | Copy the directory path |
|  c=>f   | Copy the filename       |

#### "Search"

| Command | Description                           |
| :-----: | ------------------------------------- |
|    s    | Search files by name using fd         |
|    S    | Search files by content using ripgrep |
| ctrl+s  | Cancel the search                     |

#### "Sorting"

| Command | Description                    |
| :-----: | ------------------------------ |
|  ,=>a   | Sort Alphabetically            |
|  ,=>A   | Sort Alphabetically reversed   |
|  ,=>m   | Sort by modified time          |
|  ,=>M   | Sort by modified time reversed |

---

## Lazyvim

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

### Config Location

```bash
~/.tmux.conf
```

---

### Shortcuts

#### General

| **Command** | **Description** |
| :---------: | --------------- |
| Ctrl+space=>d | Detach from session |
| Ctrl+space=>f | Sesh Session Manager |
| Ctrl+space=>s | Sessionx Session Manager |
| Ctrl+space=>L | Last session |
| Ctrl+space=>9 | Root session of the current project |
| Ctrl+space=>R | Pick a session within the current root |
| Ctrl+space=>g | Open lazygit in a new window |
| Ctrl+space=>p | Toggle floating pane (Floax) |
| Ctrl+space=>P | Floax menu |
| Ctrl+space=>w | Session and Window Preview |
| Ctrl+space=>( | Move to previous session |
| Ctrl+space=>) | Move to Next session |
| Ctrl+space=>c | Create Window |
| Ctrl+space=>w | List Windows |
| Ctrl+space=>n | Next Window |
| Ctrl+space=>1~8 | Switch/select window by number |
| Ctrl+space=>[ | Enter vi mode |

#### Panes and Navigation

|  **Command**   | **Description**             |
| :------------: | --------------------------- |
| Ctrl+space=>\| | Split windows horizontal    |
| Ctrl+space=>-  | Split windows vertical      |
|     Ctrl+h     | Navigate to the left pane   |
|     Ctrl+j     | Navigate to the bottom pane |
|     Ctrl+k     | Navigate to the top pane    |
|     Ctrl+l     | Navigate to the right pane  |
| Ctrl+space=>h  | Resize pane left            |
| Ctrl+space=>j  | Resize pane Down            |
| Ctrl+space=>k  | Resize pane Up              |
| Ctrl+space=>l  | Resize pane Right           |
| Ctrl+space=>m  | Focus on one pane           |
| Ctrl+space=>x  | Close pane                  |

#### Config

|  **Command**  | **Description**           |
| :-----------: | ------------------------- |
| Ctrl+space=>r | Reload configurations     |
| Ctrl+space=>: | Enter command mode        |
| Ctrl+space=>? | List Keybindings          |
| Ctrl+space=>I | Reload or install plugins |

---

## Zen browser

---

### Shortcuts

| **Command**  | **Description**           |
| :----------: | ------------------------- |
| Option+Cmd+c | Toggle Compact Mode       |
|    Cmd+t     | New tab                   |
|    Cmd+n     | New Window                |
|    Cmd+w     | Close Tab                 |
|    Cmd+r     | Reload page               |
| Shift+Cmd+h  | Go to history             |
|    Cmd+k     | Focus Search              |
|    Cmd+f     | Find on Page              |
|    Cmd+d     | Bookmark this page        |
| Shift+Cmd+c  | Copy current URL          |
|    Ctrl+x    | Toggle AI Chatbot Sidebar |
|    Cmd+j     | Open Downloads            |

---

## Homerow

---

### Shortcuts

{{ <shortcuts app="homerow" /> }}

---

## macshot

[**macshot on GitHub**](https://github.com/sw33tLie/macshot)

---

### Shortcuts

{{ <shortcuts app="macshot" /> }}

---

## Raycast

---

[**Raycast Manual**](https://manual.raycast.com/)

### Shortcuts

#### General

|      **Command**       | **Description**                          |
| :--------------------: | ---------------------------------------- |
|       Cmd+space        | Open Raycast                             |
|     Cmd+space=>sf      | Search files                             |
|         Cmd+[          | Go Back one                              |
|         Cmd+]          | Go Forward one                           |
|    Cmd+space=>Cmd+k    | Action Panal                             |
| Cmd+space=>My Schedule | Check your schedule through calandar app |
|    Cmd+space=>Store    | Raycast Store                            |
|   Cmd+space=>Snippet   | Search and create snippets               |

---

## ChatGPT

---

### Shortcuts

#### General

| **Command** | **Description**         |
| :---------: | ----------------------- |
|  Alt+Space  | Quick Access to ChatGPT |

---

## Raindrop.io

---

### Shortcuts

| **Command** | **Description**                                |
| :---------: | ---------------------------------------------- |
| Ctrl+Alt+s  | Search for bookmark through Raycast            |
| Ctrl+Alt+a  | Save a bookmark through Raycast                |
| Ctrl+Alt+l  | browse latests saved bookmarks through Raycast |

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
