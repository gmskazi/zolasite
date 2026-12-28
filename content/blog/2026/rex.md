+++
title = 'Rex - Panes and tabs without tmux'
description = 'Install Rex, learn its default shortcuts, then add a tmux prefix and pane and tab modes in one Lua file.'
date = '2026-12-28T06:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Mac']
tags = ['Tools', 'Terminal', 'Rex']

[extra]
keycap = 'Rex'
author = 'Aito Nakajima'

# Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml.
[[extra.keyboard]]
start = '\'
shortcuts = [
    { key = '\', press = ['Ctrl', 'Space', '|'], does = 'Split pane right' },
    { key = '-', press = ['Ctrl', 'Space', '-'], does = 'Split pane down' },
    { key = 'g', press = ['Ctrl', 'Space', 'g'], does = 'New tab' },
    { key = 'm', press = ['Ctrl', 'Space', 'm'], does = 'Zoom pane' },
    { key = 'x', press = ['Ctrl', 'Space', 'x'], does = 'Close pane' },
    { key = 'r', press = ['Ctrl', 'Space', 'r'], does = 'Reload config' },
    { key = 'h', press = ['Ctrl', 'Space', 'h'], does = 'Resize pane left' },
    { key = 'j', press = ['Ctrl', 'Space', 'j'], does = 'Resize pane down' },
    { key = 'k', press = ['Ctrl', 'Space', 'k'], does = 'Resize pane up' },
    { key = 'l', press = ['Ctrl', 'Space', 'l'], does = 'Resize pane right' },
    { key = 'p', press = ['Ctrl', 'p'], does = 'Pane mode' },
    { key = 't', press = ['Ctrl', 't'], does = 'Tab mode' },
]
+++

Rex is a macOS terminal from the team behind Ghostty, with tabs, panes and sessions built in. It does the job I used `tmux` for: quit the app, open it again, and your panes and the programs in them are still there.

This guide covers installing it, the shortcuts it comes with, and the config I use to keep the keys from my [tmux guide](@/blog/2024/tmux.md).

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

## Learn the default shortcuts first

These work before you configure anything, and they keep working after you add your own.

|         Command         | Description           |
| :---------------------: | --------------------- |
|          Cmd+T          | New tab               |
|          Cmd+D          | Split pane right      |
|       Shift+Cmd+D       | Split pane down       |
|     Shift+Cmd+Enter     | Zoom the current pane |
|          Cmd+W          | Close pane            |
|         Cmd+1–9         | Go to a tab           |
|          Cmd+K          | Change session        |
|       Shift+Cmd+P       | Command palette       |

If you don't have `tmux` habits to keep, you could stop here.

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

## Add a tmux prefix

`rex.bind` takes the keys, an action, and any options. A `>` means "then", so `ctrl+space>g` is `Ctrl+Space`, then `g`.

```lua
-- Panes
rex.bind("ctrl+space>shift+\\", "pane.split", { direction = "right" })
rex.bind("ctrl+space>-", "pane.split", { direction = "down" })
rex.bind("ctrl+space>m", "pane.zoom")
rex.bind("ctrl+space>x", "pane.close")

-- Tabs and config
rex.bind("ctrl+space>g", "client.tab.new")
rex.bind("ctrl+space>r", "client.config.reload")

-- Press Ctrl+Space twice to send it to the program in the pane
rex.bind("ctrl+space>ctrl+space", "pane.send_key", { key = "ctrl+space" })
```

The first line is the `|` key. Rex wants the key without its shifted symbol, so `|` is written as `shift+\`, and Lua needs the backslash doubled.

The last line matters if you still use `tmux` on a server. Without it, `Ctrl+Space` never gets past Rex.

## Resize without repeating the prefix

Pressing `Ctrl+Space` before every resize step gets old quickly. A **mode** fixes that: it changes what your keys do until you leave it.

```lua
local directions = { h = "left", j = "down", k = "up", l = "right" }

rex.mode("repeat", { exclusive = true })
rex.bind("ctrl+space>ctrl+r", "client.mode.enter", { name = "repeat" })
rex.bind("repeat/enter", "client.mode.exit")

for key, direction in pairs(directions) do
  rex.bind("ctrl+space>" .. key, "pane.resize", { direction = direction, amount = 5 })
  rex.bind("repeat/" .. key, "pane.resize", { direction = direction, amount = 5 })
end
```

`Ctrl+Space`, then `h` resizes once. `Ctrl+Space`, then `Ctrl+R` turns on repeat mode, where `h`, `j`, `k` and `l` keep resizing until you press `Enter` or `Esc`.

`repeat/h` means "`h`, while in repeat mode". `exclusive` makes every other key do nothing, so a stray letter doesn't end up in your shell.

## Add pane and tab modes

This part is borrowed from Zellij. `Ctrl+P` opens pane mode and `Ctrl+T` opens tab mode, and then single letters do the work.

Moving between panes should keep the mode on, so you can press `h` a few times. Splitting or closing should turn it off. Rex can leave a mode after one shortcut, but only for every key in it, so this small action does it per key. It runs another action, then leaves the mode:

```lua
rex.action{
  name  = "then_normal",
  title = "Run an action and return to normal mode",
  args  = { action = "string", args = "object?" },
  run   = function(ctx, args)
    rex.client.queue(args.action, args.args or {})
    rex.client.queue("client.mode.exit_all")
  end,
}
```

Then the two modes. This uses `directions` from the last section, so keep it in the same file:

```lua
-- Pane mode
rex.mode("pane", { exclusive = true })
rex.bind("ctrl+p", "client.mode.enter", { name = "pane" })
for key, direction in pairs(directions) do
  rex.bind("pane/" .. key, "pane.focus", { direction = direction })
end
rex.bind("pane/r", "then_normal", { action = "pane.split", args = { direction = "right" } })
rex.bind("pane/d", "then_normal", { action = "pane.split", args = { direction = "down" } })
rex.bind("pane/f", "then_normal", { action = "pane.zoom" })
rex.bind("pane/x", "then_normal", { action = "pane.close" })

-- Tab mode
rex.mode("tab", { exclusive = true })
rex.bind("ctrl+t", "client.mode.enter", { name = "tab" })
rex.bind("tab/h", "client.tab.previous")
rex.bind("tab/l", "client.tab.next")
rex.bind("tab/n", "then_normal", { action = "client.tab.new" })
rex.bind("tab/r", "then_normal", { action = "client.tab.rename" })
rex.bind("tab/x", "then_normal", { action = "client.tab.close" })
for index = 1, 9 do
  rex.bind("tab/" .. index, "then_normal", { action = "client.tab.goto", args = { index = index } })
end
```

### Your shell loses those two keys

Many shells use `Ctrl+P` for the previous command, and `fzf` uses `Ctrl+T` to find files. Once Rex has them, they stop reaching your shell.

These two lines let you press the key twice to send it through:

```lua
rex.bind("pane/ctrl+p", "then_normal", { action = "pane.send_key", args = { key = "ctrl+p" } })
rex.bind("tab/ctrl+t", "then_normal", { action = "pane.send_key", args = { key = "ctrl+t" } })
```

If you use either key all day, pick a different one for the mode.

## If something doesn't work

**Nothing changed after an edit.** Run `rex config reload`. Rex doesn't pick up changes by itself.

**A shortcut does the wrong thing.** Run `rex keymap` to see what your config binds. A shortcut you changed in Rex's own settings wins over the config file.

**`Ctrl+Space` switches your keyboard language.** macOS uses it for that when you have more than one input source. Turn it off in System Settings > Keyboard > Keyboard Shortcuts > Input Sources.

## Links

- [Rex](https://www.superlogical.com/rex)
- [Rex documentation](https://www.superlogical.com/rex/docs/)
- [Every action you can bind](https://www.superlogical.com/rex/docs/reference/mac-actions)
- [All my Rex shortcuts](@/blog/2025/cheatsheet.md#rex-terminal)
