+++
title = 'Rex - Panes and tabs without tmux'
description = 'Install Rex, learn its built-in shortcuts, then add vim keys to move between panes and resize them.'
date = '2026-12-28T06:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Mac']
tags = ['Tools', 'Terminal', 'Rex']

[extra]
search_title = "Rex terminal guide - Panes and tabs without tmux"
keycap = 'Rex'
author = 'Aito Nakajima'

# Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml.
[[extra.keyboard]]
start = 'h'
shortcuts = [
    { key = 'h', press = ['Ctrl', 'Cmd', 'h'], does = 'Focus pane left' },
    { key = 'j', press = ['Ctrl', 'Cmd', 'j'], does = 'Focus pane down' },
    { key = 'k', press = ['Ctrl', 'Cmd', 'k'], does = 'Focus pane up' },
    { key = 'l', press = ['Ctrl', 'Cmd', 'l'], does = 'Focus pane right' },
    { key = 'h', press = ['Ctrl', 'Shift', 'Cmd', 'h'], does = 'Resize pane left' },
    { key = 'j', press = ['Ctrl', 'Shift', 'Cmd', 'j'], does = 'Resize pane down' },
    { key = 'k', press = ['Ctrl', 'Shift', 'Cmd', 'k'], does = 'Resize pane up' },
    { key = 'l', press = ['Ctrl', 'Shift', 'Cmd', 'l'], does = 'Resize pane right' },
    { key = 'd', press = ['Cmd', 'd'], does = 'Split pane right' },
    { key = 'd', press = ['Shift', 'Cmd', 'd'], does = 'Split pane down' },
    { key = 't', press = ['Cmd', 't'], does = 'New tab' },
    { key = 'w', press = ['Cmd', 'w'], does = 'Close pane' },
    { key = 'return', press = ['Shift', 'Cmd', 'Return'], does = 'Zoom pane' },
    { key = 'p', press = ['Shift', 'Cmd', 'p'], does = 'Command palette' },
]
+++

Rex is a macOS terminal from the team behind Ghostty, with tabs, panes and sessions built in. It does the job I used `tmux` for: quit the app, open it again, and your panes and the programs in them are still there.

This guide covers installing it, the shortcuts it comes with, and the eight keys I add for moving between panes and resizing them.

## What is Rex?

Rex has two parts:

- the **app**, which shows your windows and reads your keys,
- the **server**, which runs your shells in the background.

The server owns the shells, so quitting the app doesn't stop them. If the server itself restarts, after a reboot for example, Rex brings back your tabs and panes and opens a shell in the folder each one was in. It can restart some programs too. The [session restore docs](https://www.superlogical.com/rex/docs/features/session-restore) list which ones.

## Install it

Rex is free and needs macOS 15 or later.

```bash
brew install --cask rex-app
```

Use the full name. `brew install rex` installs a different tool.

You can also [download it from the Rex site](https://www.superlogical.com/rex/download). The Homebrew version makes the `rex` command available in every terminal. With the download, use `rex` from inside Rex.

Check that it works:

```bash
rex version
```

## Learn the built-in shortcuts first

These work before you configure anything, and they keep working after you add your own.

|      Command      | Description                  |
| :---------------: | ---------------------------- |
|       Cmd+T       | New tab                      |
|      Cmd+1–9      | Go to a tab                  |
|       Cmd+D       | Split pane right             |
|    Shift+Cmd+D    | Split pane down              |
| Option+Cmd+Arrows | Focus the next pane that way |
|  Shift+Cmd+Enter  | Zoom the current pane        |
|       Cmd+W       | Close pane                   |
|       Cmd+K       | Change session               |
|    Shift+Cmd+P    | Command palette              |

If you're happy using the arrow keys, you could stop here.

### tmux still works inside Rex

Rex's built-in shortcuts don't use `Ctrl` with a letter, except in copy mode. If you still run `tmux` on a server, its prefix gets there as normal, and so do your shell and Neovim keys. My [tmux guide](@/blog/2024/tmux.md) covers that side.

## Create the config file

Your own shortcuts go in one Lua file:

```bash
mkdir -p ~/.config/rex
nvim ~/.config/rex/init.lua
```

Rex doesn't watch this file, so run these after each change:

```bash
rex config check
rex config reload
```

`check` reports mistakes without applying anything. If you reload a file with a syntax error, Rex keeps using the last version that worked.

Themes and fonts aren't in this file. Change those in Settings, with `Cmd+,`.

## Add vim keys for panes

Rex moves between panes with `Option+Cmd` and the arrow keys, and it has no built-in shortcut for resizing them. Add this to `init.lua` to do both with `h`, `j`, `k` and `l`:

```lua
local directions = {
  h = "left", j = "down", k = "up", l = "right",
}

for key, direction in pairs(directions) do
  rex.bind("ctrl+cmd+" .. key, "pane.focus", {
    direction = direction,
  })
  rex.bind("ctrl+shift+cmd+" .. key, "pane.resize", {
    direction = direction,
    amount = 5,
  })
end
```

Check it, then reload. You now have:

|        Command         | Description                            |
| :--------------------: | -------------------------------------- |
|    Ctrl+Cmd+H/J/K/L    | Focus the pane left, down, up or right |
| Ctrl+Shift+Cmd+H/J/K/L | Resize the pane in that direction      |

`rex.bind` takes the keys, an action, and any options. The loop saves writing eight lines that are nearly the same. A bigger `amount` resizes further with each press.

## Choose keys nothing else needs

Rex handles its own shortcuts before the program in the pane sees them. Before you bind a key, check what you'd lose:

- **`Ctrl` with a letter** is usually taken. `Ctrl+S` saves in LazyVim, `Ctrl+P` is the previous command in many shells, and `fzf` finds files with `Ctrl+T`.
- **`Option` with a letter** may never reach Rex if you use a window manager. [OmniWM](@/blog/2026/omniwm.md) can use those keys for windows and workspaces.
- **`Shift+Cmd` with a letter** is popular with screenshot tools, which also get the key first.

`Ctrl+Cmd` avoids most of that.

## If something doesn't work

**Nothing changed after an edit.** Run `rex config reload`. Rex doesn't pick up changes by itself.

**A shortcut does the wrong thing.** Run `rex keymap` to see what your config binds. A shortcut you changed in Rex's own settings wins over the config file.

**A shortcut does nothing in Rex.** Another app may be taking it first. Change it in that app, or bind a different key.

## Links

- [Rex](https://www.superlogical.com/rex)
- [Rex documentation](https://www.superlogical.com/rex/docs/)
- [Every action you can bind](https://www.superlogical.com/rex/docs/reference/mac-actions)
- [All my Rex shortcuts](@/blog/2025/cheatsheet.md#rex-terminal)
