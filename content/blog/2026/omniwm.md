+++
title = 'OmniWM - Scrolling window tiling on macOS'
description = 'Set up OmniWM with vim keys, a workspace for each kind of app, and one shortcut that holds everything else.'
date = '2026-12-28T05:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Mac']
tags = ['Tools', 'Window manager', 'OmniWM']

[extra]
search_title = "OmniWM setup guide - Scrolling windows on macOS"
keycap = 'OmniWM'
author = 'Aito Nakajima'

# Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml.
[[extra.keyboard]]
start = 'h'
shortcuts = [
    { key = 'h', press = ['Opt', 'h'], does = 'Focus left' },
    { key = 'h', press = ['Opt', 'Shift', 'h'], does = 'Move window left' },
    { key = 'j', press = ['Opt', 'j'], does = 'Focus down' },
    { key = 'j', press = ['Opt', 'Shift', 'j'], does = 'Move window down' },
    { key = 'k', press = ['Opt', 'k'], does = 'Focus up' },
    { key = 'k', press = ['Opt', 'Shift', 'k'], does = 'Move window up' },
    { key = 'l', press = ['Opt', 'l'], does = 'Focus right' },
    { key = 'l', press = ['Opt', 'Shift', 'l'], does = 'Move window right' },
    { key = 'b', press = ['Opt', 'b'], does = 'Go to Browsers' },
    { key = 'c', press = ['Opt', 'c'], does = 'Go to Chat' },
    { key = 't', press = ['Opt', 't'], does = 'Go to Terminal' },
    { key = 'o', press = ['Opt', 'Shift', 'o'], does = 'Overview' },
    { key = '.', press = ['Opt', '.'], does = 'Next column width' },
    { key = ',', press = ['Opt', ','], does = 'Previous column width' },
    { key = ';', press = ['Opt', 'Shift', ';'], does = 'Service mode' },
    { key = 'f', press = ['Opt', 'Shift', ';', 'f'], does = 'Toggle floating' },
    { key = 'r', press = ['Opt', 'Shift', ';', 'r'], does = 'Balance sizes' },
]
+++

OmniWM arranges your windows for you and gives you shortcuts to move between them. Its default layout puts windows in columns that run off the side of the screen, and the view scrolls along as you move. Opening another window doesn't squeeze the ones you already have.

This guide covers installing it, the shortcuts worth learning first, and the parts of my config I'd set up again on a new Mac. It's written for version 0.9.7.

## Before you install

OmniWM is free and open source. You need:

- a Mac with Apple Silicon, on macOS 26 or later,
- **Displays have separate Spaces** turned on, in System Settings > Desktop & Dock > Mission Control. It's on by default. If you have to change it, log out and back in,
- no other window manager running. OmniWM won't start while AeroSpace, yabai or a similar app is open.

The version in development already asks for macOS 27, so check the requirements if you're reading this later.

The project also warns about fake accounts using its name. Get it from Homebrew or from [the official repository](https://github.com/OmniNull/OmniWM).

## Install it

```bash
brew install --cask omniwm
```

Then open OmniWM and work through its setup:

1. Allow **Accessibility**, which lets it move and resize windows.
2. Allow **Input Monitoring**, which it needs for shortcuts.
3. Allow **Screen Recording** if you want window previews in the overview. Everything else works without it.
4. Click **Start OmniWM**, or **Continue Without Screen Recording**.
5. Choose **Skip Setup** on the welcome screen to start with the defaults this guide uses.

OmniWM lives in the menu bar. To open it when you log in, turn on **Start at Login** in Settings > General.

## Learn the default shortcuts first

Try these for a day before you change anything.

|          Command           | Description                         |
| :------------------------: | ----------------------------------- |
|         Option+1–9         | Switch to a workspace               |
|      Option+Shift+1–9      | Move the window to a workspace      |
|       Option+Arrows        | Focus the next window that way      |
|    Option+Shift+Arrows     | Move the window that way            |
|   Option+. or Option+,     | Next or previous column width       |
|       Option+Return        | Fill the screen, and back again     |
|       Option+Shift+O       | Overview of every window            |
|    Ctrl+Option+Space       | Command palette                     |

A workspace is OmniWM's own version of a macOS desktop. Keep one macOS desktop per screen and use workspaces instead, because OmniWM only arranges the desktop you're looking at.

## How the columns work

A new window opens in its own column, half the screen wide. `Option+.` steps through a third, a half and two thirds.

I open every window at full width, so I see one at a time and the next is one key away. That's this value in `settings.luau`, inside the `niri` table that's already there:

```lua
defaultContainerPrimarySpan = 1,
```

If scrolling isn't for you, each workspace can use the Dwindle layout instead. It splits the screen into tiles, like Hyprland. `Option+Shift+L` switches the current workspace.

## Two config files

Both files are in `~/.config/omniwm/`, and OmniWM reloads them when you save.

- **`settings.luau`** holds the same settings as the Settings window, and OmniWM creates it for you.
- **`init.luau`** is for your own shortcuts. Create it when you need it.

If you save a mistake, OmniWM keeps the last version that worked and shows you which line to fix.

## Add vim keys

Put this in `init.luau`. The arrow keys keep working too.

```lua
-- Focus
omniwm.keymap.set("Option+H", omniwm.cmd.focus("left"))
omniwm.keymap.set("Option+J", omniwm.cmd.focus("down"))
omniwm.keymap.set("Option+K", omniwm.cmd.focus("up"))
omniwm.keymap.set("Option+L", omniwm.cmd.focus("right"))

-- Move
omniwm.keymap.set("Option+Shift+H", omniwm.cmd.move("left"))
omniwm.keymap.set("Option+Shift+J", omniwm.cmd.move("down"))
omniwm.keymap.set("Option+Shift+K", omniwm.cmd.move("up"))
omniwm.keymap.set("Option+Shift+L", omniwm.cmd.move("right"))
```

`Option+Shift+L` used to switch the layout. Your own shortcuts win over the defaults, so that one needs a new home. It gets one in [service mode](#keep-the-rest-behind-one-shortcut).

## Give each kind of app a workspace

`Option+B` for browsers is easier to remember than `Option+4`, so I use letters for the apps that are always open.

Workspaces are numbered, and only 1 to 9 have shortcuts. The letters use workspaces from 10 up:

1. Open Settings > Workspaces and click **Add workspace**.
2. Set its **Display Name** to the letter, so the bar shows `B` and not `10`.
3. Add the shortcuts to `init.luau`.

```lua
omniwm.keymap.set("Option+B", omniwm.cmd.switchWorkspace(10)) -- Browsers
omniwm.keymap.set("Option+C", omniwm.cmd.switchWorkspace(11)) -- Chat
omniwm.keymap.set("Option+T", omniwm.cmd.switchWorkspace(12)) -- Terminal

omniwm.keymap.set("Option+Shift+B", omniwm.cmd.moveToWorkspace(10))
omniwm.keymap.set("Option+Shift+C", omniwm.cmd.moveToWorkspace(11))
omniwm.keymap.set("Option+Shift+T", omniwm.cmd.moveToWorkspace(12))
```

On a Mac, Option with a letter normally types a symbol or an accent, such as `Option+E`, then `E`, for é. Any letter you use here stops doing that, so skip the ones you type with.

If you have more than one screen, each workspace also has a **Home Monitor** in the same place. I keep 1 to 4 on the main screen, 5 to 7 on the second, and 8 and 9 on the third.

## Open apps in the right workspace

App rules send an app to its workspace when it opens:

1. Click a window of the app, then open **App Rules** from OmniWM's menu bar icon.
2. Click **Refresh**, then **New Rule from Focused Window**.
3. Remove the title matcher if there is one, so the rule covers every window of the app.
4. Set **Assign to Workspace**, turn on **Apply to Every New Matching Window**, and save.

Without that last option, only the app's first window goes there.

You can also add rules to the `appRules` list in `settings.luau`. This one sends Rex to the terminal workspace:

```lua
{
    bundleId = "com.superlogical.rex",
    assignToWorkspace = "12",
    assignToWorkspaceForAllWindows = true,
},
```

To find an app's bundle ID, use its name in this command:

```bash
osascript -e 'id of app "Rex"'
```

## Keep the rest behind one shortcut

The letters replaced three defaults: `Option+T` made a column tabbed, `Option+Shift+B` evened out the sizes, and `Option+Shift+L` switched the layout. I don't use those often enough to give each one a new shortcut.

They share one instead. Press `Option+Shift+;`, then a single letter:

```lua
local service = omniwm.keymap.mode("service", { oneShot = true })
omniwm.keymap.set("Option+Shift+Semicolon", service)

omniwm.keymap.set("F", omniwm.cmd.toggleFocusedWindowFloating(), { mode = "service", label = "Toggle floating" })
omniwm.keymap.set("R", omniwm.cmd.balanceSizes(), { mode = "service", label = "Balance sizes" })
omniwm.keymap.set("T", omniwm.cmd.toggleColumnTabbed(), { mode = "service", label = "Toggle tabbed column" })
omniwm.keymap.set("L", omniwm.cmd.toggleWorkspaceLayout(), { mode = "service", label = "Switch layout" })
```

`oneShot` turns the mode off after one key, and `Esc` cancels it. While it's on, OmniWM lists the keys and their labels on screen, so you don't have to remember them.

Floating has no shortcut by default, so it's worth adding even if you skip the rest. It lifts a window out of the columns, which suits small windows like a calculator.

## If something doesn't work

**Windows aren't being arranged.** Check that **Displays have separate Spaces** is on, and that no other window manager is running.

**One shortcut does nothing.** Look it up in Settings > Keyboard Shortcuts, which warns you about conflicts. Raycast and similar apps may already be using it.

**Shortcuts stop while you type a password.** macOS blocks some of them in password fields. They come back when you leave the field.

**Your settings went back to the defaults.** That happens if OmniWM starts while `settings.luau` has a mistake in it. Fix the line it shows you and save.

## Links

- [OmniWM on GitHub](https://github.com/OmniNull/OmniWM)
- [OmniWM documentation](https://omniwm.app)
- [Every default shortcut](https://omniwm.app/guides/keyboard-shortcuts/)
- [All my OmniWM shortcuts](@/blog/2025/cheatsheet.md#omniwm)
- [My Rex guide](@/blog/2026/rex.md)
