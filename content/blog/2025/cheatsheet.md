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

#### "Added in my config"

|         Command          | Description                    |
| :----------------------: | ------------------------------ |
|    Ctrl+Cmd+[h,j,k,l]    | Focus pane left/down/up/right  |
| Ctrl+Shift+Cmd+[h,j,k,l] | Resize pane left/down/up/right |

#### "Panes"

|         Command         | Description                  |
| :---------------------: | ---------------------------- |
|          Cmd+d          | Split pane right             |
|       Shift+Cmd+d       | Split pane down              |
|        Cmd+enter        | Split wherever fits best     |
|      Cmd+] / Cmd+[      | Focus next/previous pane     |
|    Option+Cmd+arrows    | Focus pane in that direction |
| Option+Shift+Cmd+arrows | Move pane in that direction  |
|     Shift+Cmd+enter     | Zoom pane                    |
|     Option+Cmd+enter    | Float pane                   |
|          Cmd+w          | Close pane                   |

#### "Tabs"

|             Command             | Description               |
| :-----------------------------: | ------------------------- |
|              Cmd+t              | New tab                   |
|            Cmd+[1~9]            | Jump to tab               |
|    Shift+Cmd+] / Shift+Cmd+[    | Next/previous tab         |
|    Ctrl+tab / Ctrl+Shift+tab    | Next/previous tab         |
| Ctrl+Shift+up / Ctrl+Shift+down | Move tab backward/forward |
|           Option+Cmd+f          | Filter tabs               |
|           Option+Cmd+u          | Mark tab as unread        |
|           Option+Cmd+w          | Close tab                 |

#### "Sessions and windows"

|   Command    | Description           |
| :----------: | --------------------- |
|    Cmd+n     | New session           |
| Option+Cmd+n | New session on a host |
|    Cmd+k     | Change session        |
| Shift+Cmd+n  | New window            |
|  Ctrl+Cmd+f  | Toggle full screen    |
| Shift+Cmd+w  | Close window          |

#### "Finding things"

|      Command      | Description                      |
| :---------------: | -------------------------------- |
|       Cmd+p       | Go to anything                   |
|    Shift+Cmd+p    | Command palette                  |
|       Cmd+f       | Find                             |
|       Cmd+g       | Find next                        |
| Cmd+up / Cmd+down | Jump to the previous/next prompt |
|    Shift+Cmd+c    | Copy mode                        |
|       Cmd+y       | Quick Look                       |

#### "View"

|    Command    | Description                 |
| :-----------: | --------------------------- |
|     Cmd+/     | Toggle sidebar              |
|     Cmd+.     | Toggle activity             |
| Cmd+= / Cmd+- | Increase/decrease font size |
|     Cmd+0     | Reset font size             |
|     Cmd+,     | Settings                    |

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

#### "Navigation"

|         Command         | Description                         |
| :---------------------: | ----------------------------------- |
|   alt-number or letter  | Switch to workspace                 |
| alt-[h,j,k,l] or arrows | Focus left/down/up/right            |
|      ctrl-alt-[1~9]     | Focus column by number              |
|    alt-home / alt-end   | Focus first/last column             |
|         alt-tab         | Window switcher (all workspaces)    |
|         cmd-tab         | Window switcher (current workspace) |
|       ctrl-alt-tab      | Go to the last workspace            |
|       ctrl-cmd-tab      | Focus next monitor                  |
|        ctrl-cmd-`       | Focus last monitor                  |
|       alt-shift-o       | Overview                            |

#### "Workspaces"

|  Command  | Description      |
| :-------: | ---------------- |
| alt-[1~4] | Main monitor     |
| alt-[5~7] | Second monitor   |
| alt-[8~9] | Third monitor    |
|   alt-a   | AI apps          |
|   alt-b   | Browsers         |
|   alt-c   | Chat             |
|   alt-e   | Finder           |
|   alt-m   | Music            |
|   alt-n   | Notes            |
|   alt-p   | iPhone Mirroring |
|   alt-t   | Terminal         |

#### "Moving windows"

|            Command             | Description                              |
| :----------------------------: | ---------------------------------------- |
|   alt-shift-number or letter   | Move window to workspace                 |
| alt-shift-[h,j,k,l] or arrows  | Move window left/down/up/right           |
|   ctrl-alt-shift-left/right    | Move column left/right                   |
|  ctrl-alt-home / ctrl-alt-end  | Move column to first/last                |
|     ctrl-alt-shift-up/down     | Move window to the workspace above/below |
| ctrl-alt-shift-pageup/pagedown | Move column to the workspace above/below |

#### "Layout and size"

|           Command           | Description                          |
| :-------------------------: | ------------------------------------ |
|          alt-enter          | Toggle fullscreen                    |
|         alt-shift-f         | Toggle full-width column             |
|          ctrl-alt-f         | Expand column to the available width |
|        alt-. / alt-,        | Next/previous column width           |
|        alt-- / alt-=        | Shrink/grow column width             |
|  alt-shift-- / alt-shift-=  | Shrink/grow window height            |
|          ctrl-alt-r         | Reset window height                  |
| alt-cmd-z / alt-shift-cmd-z | Undo/redo                            |

#### "Tools"

|    Command     | Description                  |
| :------------: | ---------------------------- |
| ctrl-alt-space | Command palette              |
|     alt-`      | Drop-down terminal (Ghostty) |
|   ctrl-alt-m   | Open the app's menu anywhere |
|  alt-shift-r   | Raise all floating windows   |

#### "Service Mode"

|         Command          | Description                              |
| :----------------------: | ---------------------------------------- |
|       alt-shift-;        | Enter service mode                       |
|     alt-shift-; => f     | Toggle floating                          |
|     alt-shift-; => r     | Balance sizes                            |
|     alt-shift-; => t     | Toggle tabbed column                     |
|     alt-shift-; => l     | Switch layout                            |
| alt-shift-; => backspace | Close the other windows on the workspace |
|    alt-shift-; => esc    | Cancel                                   |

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

#### "Lazyvim"

##### "Diagnostics"

| **Command**  | **Description**             |
| :----------: | --------------------------- |
| :checkhealth | Check the health of lazyvim |
|    :Mason    | Check or update LSPs        |

[keymaps](https://www.lazyvim.org/keymap)

##### "General"

| **Command** | **Description**            |
| :---------: | -------------------------- |
|    Space    | Leader key                 |
|     jj      | Exit insert mode           |
|  space+bb   | Switch to other buffer     |
|  space+bd   | Delete buffer              |
|  space+bo   | Delete Other Buffers       |
|      n      | Next Search Result         |
|      N      | Prev Search Result         |
|   Ctrl+s    | Save file                  |
|     gco     | Add Comment Below          |
|     gcO     | Add Comment Above          |
|   space+l   | Lazy                       |
|  space+fn   | New file                   |
|  space+xl   | Location List              |
|  space+xq   | Quickfix List              |
|     [q      | Previous Quickfix          |
|     ]q      | Next Quickfix              |
|  space+cf   | Format                     |
|     [e      | Previous Error             |
|     ]e      | Next Error                 |
|     [w      | Previous Warning           |
|     ]w      | Next Warning               |
|  space+uf   | Toggle Auto format(Global) |
|  space+uF   | Toggle Auto format(Buffer) |
|  space+fT   | Terminal (cwd)             |
|  space+ft   | Terminal (root dir)        |
|   ctrl+/    | Terminal (root dir)        |
|   space+-   | Split window below         |
|  space+\|   | Split window Right         |
|  space+wd   | Delete Window              |

##### "snacks.nvim"

| **Command** | **Description**                     |
| :---------: | ----------------------------------- |
| space+space | Find Files (Root Dir)               |
|   space+,   | Buffers                             |
|   space+/   | Grep (Root Dir)                     |
|   space+:   | Command History                     |
|  space+fb   | Buffers                             |
|  space+fB   | Buffers (all)                       |
|  space+fc   | Find Config File                    |
|  space+ff   | Find Files (Root Dir)               |
|  space+fF   | Find Files (cwd)                    |
|  space+fg   | Find Files (git-files)              |
|  space+fp   | Projects                            |
|  space+fr   | Recent                              |
|  space+fR   | Recent (cwd)                        |
|  space+gD   | Git Diff (origin)                   |
|  space+gs   | Git Status                          |
|  space+gS   | Git Stash                           |
|   space+n   | Notification History                |
|  space+s"   | Registers                           |
|  space+s/   | Search History                      |
|  space+sa   | Autocmds                            |
|  space+sb   | Buffer Lines                        |
|  space+sB   | Grep Open Buffers                   |
|  space+sc   | Command History                     |
|  space+sC   | Commands                            |
|  space+sd   | Diagnostics                         |
|  space+sD   | Buffer Diagnostics                  |
|  space+sg   | Grep (Root Dir)                     |
|  space+sG   | Grep (cwd)                          |
|  space+sh   | Help Pages                          |
|  space+sH   | Highlights                          |
|  space+si   | Icons                               |
|  space+sj   | Jumps                               |
|  space+sk   | Keymaps                             |
|  space+sl   | Location List                       |
|  space+sm   | Marks                               |
|  space+sM   | Man Pages                           |
|  space+sp   | Search for Plugin Spec              |
|  space+sq   | Quickfix List                       |
|  space+sr   | Search and replace                  |
|  space+sR   | Resume                              |
|  space+su   | Undotree                            |
|  space+sw   | Visual selection or word (Root Dir) |
|  space+sW   | Visual selection or word (cwd)      |
|  space+uC   | Colorschemes                        |

##### "LSP"

| **Command** | **Description**            |
| :---------: | -------------------------- |
|  space+cl   | Lsp Info                   |
|     gd      | Goto Definition            |
|     gr      | References                 |
|     gI      | Goto Implementation        |
|     gy      | Goto T[y]pe Definition     |
|     gD      | Goto Declaration           |
|      K      | Hover                      |
|     gK      | Signature Help             |
|     c-k     | Signature Help             |
|  space+ca   | Code Action n,             |
|  space+cc   | Run Codelens n,            |
|  space+cC   | Refresh & Display Codelens |
|  space+cR   | Rename File                |
|  space+cr   | Rename                     |
|  space+cA   | Source Action              |
|     ]]      | Next Reference             |
|     [[      | Prev Reference             |
|  space+ul   | Toggle lsp_lines           |

##### "bufferline.nvim"

| **Command** | **Description**             |
| :---------: | --------------------------- |
|  space+bl   | Delete Buffers to the Left  |
|  space+bp   | Toggle Pin                  |
|  space+bP   | Delete Non-Pinned Buffers   |
|  space+br   | Delete Buffers to the Right |
|     [b      | Prev Buffer                 |
|     [B      | Move buffer prev            |
|     ]b      | Next Buffer                 |
|     ]B      | Move buffer next            |
|     S-h     | Prev Buffer                 |
|     S-l     | Next Buffer                 |

##### "todo-comments.nvim"

| **Command** | **Description** |
| :---------: | --------------- |
|  space+st   | Todo            |
|  space+sT   | Todo/Fix/Fixme  |

##### "markdown-preview.nvim"

| **Command** | **Description**  |
| :---------: | ---------------- |
|  space+cp   | Markdown preview |

##### "Git"

| **Command** | **Description**  |
| :---------: | ---------------- |
|  space+gg   | Open lazygit     |
|  space+gl   | Git Log          |
|  space+gs   | Git Status       |
|  space+gb   | Git Blame Line   |
|  space+gB   | Git Browser Open |

##### "Spelling"

| **Command** | **Description**               |
| :---------: | ----------------------------- |
|     z=      | Spelling suggestions          |
|     ]s      | Go to next spelling error     |
|     [s      | Go to previous spelling error |

##### "inc-rename.nvim"

| **Command** | **Description**                     |
| :---------: | ----------------------------------- |
|  space+cr   | Rename variables in multiple files. |

##### "git-worktree.nvim"

| **Command** | **Description**     |
| :---------: | ------------------- |
|  space+gw   | List Git Worktrees  |
|  space+gW   | Create Git Worktree |
|  space+gd   | Delete Git Worktree |

##### "opencode.nvim"

| **Command**  | **Description**        |
| :----------: | ---------------------- |
|   space+oa   | Ask about this         |
|   space+o+   | Add this to the prompt |
|   space+os   | Select prompt          |
|   space+ot   | Toggle opencode        |
|   space+oc   | Select command         |
|   space+on   | New session            |
|   space+oi   | Interrupt session      |
|   space+oA   | Cycle agent            |
| Ctrl+Shift+u | Scroll messages up     |
| Ctrl+Shift+d | Scroll messages down   |

#### "Vim/Neovim"

##### "Vim Modes"

| **Command** | **Description**                    |
| :---------: | ---------------------------------- |
|      i      | Insert mode                        |
|      a      | Insert mode after the cursor       |
|      A      | Insert mode at the end of the line |
|      o      | Open a new line below the cursor   |
|      O      | Open a new line above the cursor   |
|      v      | Visual mode                        |
|   ctrl+v    | Visual mode Multiline              |
|      :      | Command line mode                  |
|      R      | Replace mode                       |
|     esc     | Go back to normal mode             |

##### "Command Mode"

|   **Command**   | **Description**                      |
| :-------------: | ------------------------------------ |
|  :w or ctrl+s   | Write (Save) file                    |
|       :wa       | Write (Save) all file                |
|       :q!       | Quit and discard changes             |
| :wq or :x or ZZ | Quit and save changes                |
|      :wqa       | Write and Quit on all open files     |
|   :e filename   | Create a new file in the current dir |

##### "Arrows"

| **Command** | **Description** |
| :---------: | --------------- |
|      h      | left            |
|      j      | down            |
|      k      | up              |
|      l      | right           |

##### "Movements within a line"

| **Command** | **Description**                                                        |
| :---------: | ---------------------------------------------------------------------- |
|      $      | Move cursor to the end of the line                                     |
|      0      | Move cursor to the beginning of the line                               |
|      ^      | Move cursor to first non-blank character in line                       |
|     fx      | Find next occurrence of character ‘x’                                  |
|     Fx      | Find previous occurrence of character ‘x’                              |
|     tx      | Go towards next occurrence of character ‘x’ (stops right before it)    |
|     Tx      | Go towards previous occurence of character ‘x’ (stops right before it) |
|      ;      | Repeat previous f, F, t, or T movement forwards                        |
|      ,      | Repeat previous f, F, t, or T movement backwards                       |

###### "Word Movements"

| **Command** | **Description**                                                                                                |
| :---------: | -------------------------------------------------------------------------------------------------------------- |
|      w      | Move cursor forwards to start of word (sequence of letters, digits, underscores OR sequence of other symbols)  |
|      W      | Move cursor forwards to start of WORD (any sequence of non-blank characters)                                   |
|      b      | Move cursor backwards to start of word (sequence of letters, digits, underscores OR sequence of other symbols) |
|      B      | Move cursor backwards to start of WORD (any sequence of non-blank characters)                                  |
|      e      | Move cursor forwards to end of word (sequence of letters, digits, underscores OR sequence of other symbols)    |
|      E      | Move cursor forwards to end of WORD (any sequence of non-blank characters)                                     |
|     ge      | Move cursor backwards to end of word (sequence of letters, digits, underscores OR sequence of other symbols)   |
|     gE      | Move cursor backwards to end of WORD (any sequence of non-blank characters)                                    |

##### "Sentence/Paragraph Movements"

| **Command** | **Description**                                                          |
| :---------: | ------------------------------------------------------------------------ |
|      )      | Move cursor to next sentence                                             |
|      (      | Move cursor to previous sentence                                         |
|      }      | Move cursor to next paragraph (block of consecutive non-empty lines)     |
|      {      | Move cursor to previous paragraph (block of consecutive non-empty lines) |

##### "Moving To Specific Lines"

| **Command** | **Description**                                     |
| :---------: | --------------------------------------------------- |
|     gg      | Move cursor to first line of document               |
|      G      | Move cursor to last line of document                |
|  {number}G  | Move cursor to line {number}                        |
|  {number}j  | Go {number} lines down                              |
|  {number}k  | Go {number} lines up                                |
|      H      | Move cursor to line at the top of the window        |
|      M      | Move cursor to the line at the middle of the window |
|      L      | Move cursor to the line at the bottom of the window |

##### "Screen Related Cursor Movements"

| **Command** | **Description**                       |
| :---------: | ------------------------------------- |
|   Ctrl-F    | Move cursor forwards one full screen  |
|   Ctrl-B    | Move cursor backwards one full screen |
|   Ctrl-D    | Move cursor down half a screen        |
|   Ctrl-U    | Move cursor up half a screen          |

##### "Scrolling While Leaving Cursor In Place"

| **Command** | **Description**                                       |
| :---------: | ----------------------------------------------------- |
|     zz      | Place current cursor line in the middle of the window |
|     zt      | Place current cursor line at the top of the window    |
|     zb      | Place current cursor line at the bottom of the window |
|   Ctrl-E    | Scroll down a single line, leaving cursor in place    |
|   Ctrl-Y    | Scroll up a single line, leaving cursor in place      |

##### "Deletion"

| **Command** | **Description**                                                                                                                         |
| :---------: | --------------------------------------------------------------------------------------------------------------------------------------- |
|  d{motion}  | Delete the text that the {motion} command moves over and copy into register.                                                            |
|     dd      | Delete whole current line and copy into register.                                                                                       |
|      D      | Delete from under the cursor to the end of the line and copy into register.                                                             |
|     dw      | Delete from cursors current position to start of next word                                                                              |
|     de      | Delete from cursors current position to end of word                                                                                     |
|     dG      | Delete from cursors current position to end of file                                                                                     |
|     d]}     | Delete from cursors current position to next unmatched }                                                                                |
|     2dd     | Delete whole line under cursor and line below it.                                                                                       |
|  c{motion}  | Delete the text that the {motion} command moves over, copy into register and enter insert mode.                                         |
|     cc      | Delete whole current line, copy into register and enter insert mode.                                                                    |
|      C      | Delete from under the cursor to the end of the line, copy into register and enter insert mode.                                          |
|     diw     | Delete word that cursor is in, keeping surrounding whitespace (Think: delete inside word)                                               |
|     daw     | Delete word that cursor is in as well as surrounding whitespace (Think: delete around word)                                             |
|     di(     | Delete everything within parenthesis surrounding cursor, keeping the surrounding parenthesis (Think: delete inside parenthesis)         |
|     da(     | Delete everything within parenthesis surrounding cursor as well as the surrounding parenthesis (Think: delete around parenthesis)       |
|     di"     | Delete everything within double quotes surrounding cursor, keeping the surrounding double quotes (Think: delete inside double quotes)   |
|     da"     | Delete everything within double quotes surrounding cursor as well as the surrounding double quotes (Think: delete around double quotes) |
|    dit"     | Delete everything within tags surrounding cursor, keeping the surrounding tags (Think: delete inside tags)                              |
|     dat     | Delete everything within tags surrounding cursor as well as the surrounding tags (Think: delete around tags)                            |

##### "Undo & Redo"

| **Command** | **Description**                             |
| :---------: | ------------------------------------------- |
|      u      | Undo last change                            |
|   Ctrl-R    | Redo changes that have been undone with "u" |

##### "Repeating a change"

| **Command** | **Description**                                                      |
| :---------: | -------------------------------------------------------------------- |
|      .      | Repeat the last change you made to the file                          |
|  {number}.  | Repeat the last change you made to the file {number} amount of times |

##### "Replacing & Deleting Characters"

| **Command**  | **Description**                                                                  |
| :----------: | -------------------------------------------------------------------------------- |
| r{character} | Replace current character under cursor with {character}                          |
|      R       | Enter replace mode and start replacing characters by typing until ESC is pressed |
|      x       | Delete current character under the cursor and copy into register                 |

##### "Copy and Paste"

| **Command** | **Description**                                                         |
| :---------: | ----------------------------------------------------------------------- |
|  y{motion}  | Yank or copy text that the motion command moves over into register      |
|     yy      | Yank or copy whole current line into register                           |
|      Y      | Yank or copy from under the cursor to the end of the line into register |
|      p      | Put or paste the text found in register (register x) after the cursor   |
|      P      | Put or paste the text found in register (register x) before the cursor  |

##### "Changing Case"

| **Command** | **Description**                                                    |
| :---------: | ------------------------------------------------------------------ |
|      ~      | Switch case of character under cursor and move cursor to the right |
|  ~{motion}  | Switch the case of the text that the {motion} command moves over   |
| gu{motion}  | Change the text that the {motion} command moves over to lowercase  |
|     guu     | Make whole current line lower case                                 |
| gU{motion}  | Change the text that the {motion} command moves over to uppercase  |
|     gUU     | Make whole current line upper case                                 |

##### "Search/Replace"

|  **Command**   | **Description**                                                                |
| :------------: | ------------------------------------------------------------------------------ |
| :%s/old/new/g  | Replace all occurrences of old with new in whole file                          |
| :%s/old/new/gc | Replace all occurrences of old with new in whole file, asking for confirmation |
| :%s/old/new/gi | Replace all occurrences of old with new in whole file, ignoring case           |

##### "Indentation"

| **Command** | **Description**                        |
| :---------: | -------------------------------------- |
|     >>      | Indent whole current line to the right |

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

#### General

|   **Command**   | **Description**                       |
| :-------------: | ------------------------------------- |
| Cmd+Shift+Space | UI click activation through shortcuts |
|       Esc       | Esc                                   |

#### Scrolling mode

|             **Command**             | **Description**         |
| :---------------------------------: | ----------------------- |
|             Cmd+Shift+j             | Activate scrolling mode |
|        Scrolling-mode=>[j,k]        | Scroll up and down      |
|    Scrolling-mode=>Tab or Ctrl+n    | Next scroll Area        |
| Scrolling-mode=>Shift+Tab or Ctrl+p | Previous scroll Area    |

---

## macshot

[**macshot on GitHub**](https://github.com/sw33tLie/macshot)

---

### Shortcuts

#### General

| **Command** | **Description**      |
| :---------: | -------------------- |
| Cmd+Shift+x | Capture area         |
| Cmd+Shift+f | Capture screen       |
| Cmd+Shift+s | Quick capture        |
| Cmd+Shift+t | Capture OCR and QR   |
| Cmd+Shift+r | Record area          |
| Cmd+Shift+h | History              |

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
