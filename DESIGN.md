# Design

The single source of truth for how NakaTechLabs looks and behaves. The styles live in `sass/main.scss`.

## Idea

The site is a keyboard. The blog is mostly about terminal tools and the shortcuts that drive them, so the home page
opens with a working keyboard and everything else borrows from it: posts, tags and topics are keycaps, and code sits on
the same dark panel as the keyboard's display.

The keyboard is the loud part. Everything around it stays quiet: plain text on a flat background, lots of space, and no
cards, borders or shadows beyond the keys themselves.

## Colour

Every colour comes from a token, and every token belongs to a keycap set. Never write a hex value outside the three
mixins at the top of `sass/main.scss`. The swatches in the header are the only exception, because they show all three
sets at once.

| Token | Role | Slate | Carbon | Moss |
| --- | --- | --- | --- | --- |
| `--ground` | Page background | `#e3e7ee` | `#2c2e34` | `#dce6db` |
| `--case` | Keyboard case, inline code, table lines, hover | `#c3cad7` | `#1d1f24` | `#a8bea9` |
| `--key`, `--key-skirt` | Ordinary key and its lower edge | `#fbfcfe`, `#d3d9e3` | `#4a4d56`, `#363941` | `#f8fbf3`, `#cfdacb` |
| `--mod`, `--mod-skirt` | Modifier keys and buttons | `#5a6781`, `#434e66` | `#34373e`, `#25272c` | `#2f5d45`, `#1e4230` |
| `--mod-text` | Text on `--mod` | `#fff` | `#d9dbe0` | `#fff` |
| `--ink` | Text, focus ring | `#212938` | `#f3f2ee` | `#17301f` |
| `--muted` | Secondary text | `#4f5a72` | `#b9bbc2` | `#3f5846` |
| `--lit`, `--lit-skirt` | Lit key, selected app | `#d11f5d`, `#971143` | `#ff8f45`, `#c35e1b` | `#f2b632`, `#b98312` |
| `--lit-text` | Text on `--lit` | `#fff` | `#241303` | `#2b1d00` |
| `--panel` | Display, code blocks, pressed key | `#212938` | `#101114` | `#17301f` |
| `--panel-text` | Text on `--panel` | `#edf0f6` | `#f3f2ee` | `#edf4ea` |
| `--code-comment` | Comments in code | `#a3adc2` | `#a2a5ae` | `#a5bbab` |

Rules:

- `--lit` means "this key does something". Use it for lit keys, the selected app and the first item in a set of keys. It
  is never a text or link colour.
- Text needs a contrast of at least 4.5:1. `--muted` passes on `--ground` but not on `--case`, so use `--ink` there.
- Carbon is the default for visitors whose system is in dark mode, and Slate is the default for everyone else. A choice
  made in the header is saved in the browser and wins over both.
- To add a set: write a mixin, add its `:root[data-keycaps]` rule and swatch, then add its name to
  `templates/base.html` and `templates/partials/header.html`.

## Type

| Use | Face | Size | Weight |
| --- | --- | --- | --- |
| Home headline | Schibsted Grotesk | 38 to 72px | 800, tracking -0.035em |
| Page and post titles | Schibsted Grotesk | 38 to 64px | 800, tracking -0.035em |
| Section titles | Schibsted Grotesk | 36px | 800 |
| Post headings | Schibsted Grotesk | 32, 24 and 19px | 800, 700, 700 |
| Post text | Schibsted Grotesk | 19px, line height 1.65 | 400 |
| Interface text | Schibsted Grotesk | 15 to 18px | 500 to 700 |
| Code | JetBrains Mono, no ligatures | 16px, line height 1.7 | 400 |

- Monospace is for code only. Keycaps use the sans face, like real ones.
- Sentence case everywhere. No all-caps labels and no small label above a heading.
- Keep paragraphs to 66 characters wide.

## Components

### Keycap

`.key` is a full key and `.cap` is a small one that shows what to press. Both are a flat face with a solid lower edge,
made with one `box-shadow` offset straight down and no blur.

| State | Look |
| --- | --- |
| Ordinary | `--key` |
| Modifier (`.key--mod`) | `--mod`, smaller label |
| Lit (`.is-lit`) | `--lit`, bold label |
| Down (`.is-down`) | `--panel`, moved down 4px, edge almost gone |

Posts, tags and topics use the same shape. A keycap is always a link, a button, or something to press on a real
keyboard. Never use one as decoration.

### Keyboard

`templates/macros/keyboard.html` draws it and `static/js/keyboard.js` runs it.

- Keys with a shortcut are lit. Pressing one shows every shortcut on that key in the display and holds down the
  modifiers that the first one needs. The display has room for four, so its height never changes.
- App tabs sit in their own row above the display and wrap when there are more than fit.
- With the keyboard focused, arrow keys move between lit keys and typing a character presses its key. Tab leaves the
  keyboard, and combinations with Cmd, Ctrl or Alt are left to the browser.
- Unlit keys are disabled and hidden from screen readers. The display announces its changes.
- The small version beside a post title has no app tabs or bottom row, and labels only the lit keys.

### Code block

`--panel` with a Copy button that is always visible. The button reads "Copied" only once the copy has worked and
"Can't copy" if the browser refuses. Colours come from Zola's `tokyo-night` theme, except the background and comments,
which are overridden for contrast.

### Shortcut table

Tables whose first column is headed `Command` get keycaps, with one cap for each step.

### Search

A dialog over a dimmed page. When nothing matches, it says so and suggests what to try.

## Layout

- The content is at most 1240px wide with 20 to 40px at the sides, and everything is left aligned.
- The home page, lists and posts share one grid: the main column and a 270px side column.
- Radii follow size: 18px for the keyboard case, 10px for panels, 8px for keys, 7px for controls.
- Separate things with space. The only lines are the ones between table rows.

| Width | What changes |
| --- | --- |
| 1080px and below | The keyboard display uses smaller text and keycaps. |
| 960px and below | One column. "On this page" sits above the post and starts closed. |
| 820px and below | The keyboard becomes a list of shortcuts for the chosen app. Keycaps leave the post rows. |
| 620px and below | The small keyboard is hidden, and Copy moves below the code. |

## Motion

Motion only answers a press: a key travels 4px in 80ms. Nothing moves on load or scroll, and the key's movement is
instant for visitors who ask for reduced motion.

## Accessibility

- Controls are at least 44px tall. Tags are 36px with space around them.
- The focus ring is 3px of `--ink`, or `--panel-text` inside the keyboard display.
- Colour is never the only signal. Lit keys are also bold, and the current page is underlined.

## Writing

Plain and specific. Say what a thing does, not how good it is. A post's description says something its title doesn't.
