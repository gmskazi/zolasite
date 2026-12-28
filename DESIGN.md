# Design

The single source of truth for how NakaTechLabs looks and behaves. The styles live in `sass/main.scss`.

## Idea

The site is a keyboard. The blog is mostly about terminal tools and the shortcuts that drive them, so the home page is a
workbench: a working keyboard as wide as the screen, with every action printed on its key. Everything else borrows from
it: posts, tags and topics are keycaps, and code sits on the same dark panel as the shortcuts below the keyboard.

The keyboard is the loud part. Everything around it stays quiet: plain text on a flat background, lots of space, and no
cards, borders or shadows beyond the keys themselves.

## Colour

Every colour comes from a token, and every token belongs to a keycap set. Never write a hex value outside the three
mixins at the top of `sass/main.scss`. The swatches in the header are the only exception, because they show all three
sets at once.

| Token | Role | Slate | Carbon | Moss |
| --- | --- | --- | --- | --- |
| `--ground` | Page background | `#e3e7ee` | `#2c2e34` | `#dce6db` |
| `--case` | Header, home page side column, small keyboard, inline code, table lines, hover | `#c3cad7` | `#1d1f24` | `#a8bea9` |
| `--key`, `--key-skirt` | Ordinary key and its lower edge | `#fbfcfe`, `#d3d9e3` | `#4a4d56`, `#363941` | `#f8fbf3`, `#cfdacb` |
| `--mod`, `--mod-skirt` | Modifier keys and buttons | `#5a6781`, `#434e66` | `#34373e`, `#25272c` | `#2f5d45`, `#1e4230` |
| `--mod-text` | Text on `--mod` | `#fff` | `#d9dbe0` | `#fff` |
| `--ink` | Text, focus ring | `#212938` | `#f3f2ee` | `#17301f` |
| `--muted` | Secondary text | `#4f5a72` | `#b9bbc2` | `#3f5846` |
| `--lit`, `--lit-skirt` | Lit key, selected app | `#d11f5d`, `#971143` | `#ff8f45`, `#c35e1b` | `#f2b632`, `#b98312` |
| `--lit-text` | Text on `--lit` | `#fff` | `#241303` | `#2b1d00` |
| `--panel` | Shortcut panels, small keyboard display, code blocks, held key | `#212938` | `#101114` | `#17301f` |
| `--panel-text` | Text on `--panel` | `#edf0f6` | `#f3f2ee` | `#edf4ea` |
| `--panel-key` | Small keycaps and button hover on `--panel` | `#2f394c` | `#24262c` | `#264733` |
| `--panel-muted` | Secondary text on `--panel`, comments in code | `#a3adc2` | `#a2a5ae` | `#a5bbab` |

Rules:

- `--lit` means "this key does something". Use it for lit keys, whatever is selected, and the first item in a set of keys.
  In a practice test it also marks the button that moves you forward. It is never a text or link colour.
- Text needs a contrast of at least 4.5:1. `--muted` passes on `--ground` but not on `--case`, so use `--ink` there.
- Carbon is the default for visitors whose system is in dark mode, and Slate is the default for everyone else. A choice
  made in the header is saved in the browser and wins over both.
- To add a set: write a mixin, add its `:root[data-keycaps]` rule and swatch, then add its name to
  `templates/base.html` and `templates/partials/header.html`.

## Type

| Use | Face | Size | Weight |
| --- | --- | --- | --- |
| App name on the home page | Instrument Sans | 44px | 700, tracking -0.03em |
| Action printed on a key | Instrument Sans at 75% width | 12 to 21px | 600 |
| Page and post titles | Instrument Sans | 38 to 64px | 700, tracking -0.035em |
| Section titles | Instrument Sans | 36px | 700 |
| Post headings | Instrument Sans | 32, 24 and 19px | 700 |
| Post text | Instrument Sans | 19px, line height 1.65 | 400 |
| Interface text | Instrument Sans | 15 to 18px | 500 to 700 |
| Code | JetBrains Mono, no ligatures | 16px, line height 1.7 | 400 |

- Monospace is for code only. Keycaps use the sans face, like real ones.
- The condensed width is only for actions printed on keys. It is why this face was chosen.
- Sentence case everywhere. No all-caps labels and no small label above a heading.
- Keep paragraphs to 66 characters wide.

## Components

### Keycap

`.key` is a full key and `.cap` is a small one that shows what to press. Both are a flat face with a solid lower edge,
made with one `box-shadow` offset straight down and no blur. `--depth` sets the edge and how far the key travels: 5px,
or 3px on the big keyboard. Small keycaps on `--panel` have no edge.

| State | Look |
| --- | --- |
| Ordinary | `--key` |
| Modifier (`.key--mod`) | `--mod`, smaller label |
| Lit (`.is-lit`) | `--lit`, bold label |
| Door (`.is-door`) | `--mod` with a `--lit` edge. It opens another layer and says how many shortcuts are there |
| Down (`.is-down`) | `--panel`, moved down, edge almost gone |
| Chosen (`.is-chosen`) | Lit, with a 3px `--ink` outline |

Posts, tags and topics use the same shape. A keycap is always a link, a button, or something to press on a real
keyboard. Never use one as decoration.

### Workbench

The home page. `templates/index.html` draws it and `static/js/workbench.js` runs it, from `data/shortcuts.toml`.

- A layer is everything pressed before the last key, such as Ctrl+Space. The row above the keyboard lists each app's
  layers, biggest first, with "Everything" in front. "Everything" also lists all of the app's shortcuts below the
  keyboard, because one key can hold several.
- An app always opens on "Everything" with no key chosen, on the first visit and on every switch.
- Lit keys have the action printed on them. When a key has more than one, it prints the first and adds "+2".
- The keys being held are down. A door leads to another layer: pressing it goes there, as in LazyVim's own menu.
- The line under the app name says how to press the layer and how many keys are still free in it.
- Below the keyboard: what the chosen key does in this app, what it does in the others, and "My sheet".
- "My sheet" holds pinned shortcuts from any app. It is saved in the visitor's browser and copies as a Markdown table.
- With the keyboard focused, arrow keys move between lit keys and typing a character presses its key. Tab leaves the
  keyboard, and combinations with Cmd, Ctrl or Alt are left to the browser.
- Unlit keys are disabled and hidden from screen readers. The line under the app name announces its changes.

### Small keyboard

Sits beside a post title. `templates/macros/keyboard.html` draws it and `static/js/keyboard.js` runs it.

- It has no bottom row and labels only the lit keys.
- Pressing a key shows every shortcut on it in the display and holds down the modifiers that the first one needs.
- It handles typing and arrow keys the same way as the workbench.

### Network diagram

A drawing of the network a guide is about, in the same place as the small keyboard. It's an SVG built from the post's
front matter by `templates/macros/diagram.html`, so it follows the colour set and stays sharp at any size.

- Shape says what a device is: rounded ends for routers, filled boxes for switches, outlined boxes for PCs, servers and
  the internet. They're flat, because keycaps are for things you can press.
- A dashed line is a link that isn't carrying traffic.
- Use three columns at most. Every diagram needs `alt` text that says how things connect.

### On this page

The list of headings in a guide's side column. `static/js/post.js` marks the section being read with `--lit`, the same as
the chosen app on the home page.

- A section counts once its heading is in the top third of the screen. The one you just clicked always wins.
- Only one link is marked. Where a section's own headings sit side by side, it's the section that's marked.
- The mark changes colour only, never weight, so links don't wrap differently as it moves. It doesn't animate.

### Practice test

A timed test that runs like the real exam, at the end of each study guide. `templates/shortcodes/exam.html` draws the
start panel and `static/js/exam.js` runs the test.

- The start panel sits on `--case` and says how many questions there are, how long you get, and the rules. If a test is
  in progress, it offers to carry on.
- On the practice exam page, the start panel also asks which version of the exam you're taking. The choices are keycaps,
  and the chosen one is `--lit`, like a chosen answer.
- In a guide's own test, a question that belongs to one version says so in small `--muted` text above the question.
- The test fills the screen, so nothing else on the page can distract or give an answer away. The bar at the top has
  the question number, the time left and "End test". The bar at the bottom has one button, "Next question".
- On wide screens the question and its exhibit are on the left and the answers are on the right. Below 1261px they stack.
- A chosen answer is `--lit`. The rest are `--key`. Buttons that move you forward are `--lit` too (`.btn--main`).
- In drag-and-drop questions the items are keycaps, because you pick them up, and the places are gaps in `--case`.
  Dragging is for a mouse or pen. Clicking or tapping an item and then its place always works, and so does the keyboard.
- You can't go back, so an unfinished answer gets one warning first. Ending the test asks once. Esc does nothing.
- Nothing shows whether an answer was right until the end. The clock turns `--lit` for the last minute, and screen
  readers hear when 5 minutes and 1 minute are left.
- The results give the score, a table for the exam's sections (practice exam only), a table for the guides, then every
  question with your answer, the right one and why. The ones you missed start open.

### Practice lab

Tasks beside a working terminal, in the study guides. `templates/shortcodes/lab.html` draws the tasks and
`static/js/lab.js` adds the terminal.

- It takes the full width. On wide screens the terminal stays in view while the tasks scroll. Below 1261px it's one
  column, and the terminal says what the next task is.
- The next task sits on `--case` with a `--lit` number. A finished one has a tick on `--mod`.
- The terminal is `--panel` in every colour set. Prompts are `--panel-muted`, and what you typed and the output are
  `--panel-text`. Output never wraps, because its columns have to line up.
- Every task has its answer behind "Show the commands", and works without JavaScript.
- Tab completes a word only when there's text on the line, so it never traps keyboard users. The buttons under the line
  do the same jobs as the `?`, Tab and up arrow keys, for phones.
- "Start again" asks once before it clears anything.

### Code block

`--panel` with a Copy button that is always visible. The button reads "Copied" only once the copy has worked and
"Can't copy" if the browser refuses. Colours come from Zola's `tokyo-night` theme, except the background and comments,
which are overridden for contrast.

### Shortcut table

Tables whose first column is headed `Command` get keycaps, with one cap for each step.

### Search

The search field sits in the header on every page, in the same place.

- On the home page it filters in place. The keyboard lights the matching keys, each app shows its number of matches, and
  the panel lists the first 12 shortcuts and up to 4 guides.
- Everywhere else it opens a dialog over a dimmed page that searches guides.
- When nothing matches, it says so and suggests what to try.

## Layout

- Every page uses the full width of the screen. Give extra width something to hold; never stretch a line of text past 66
  characters to fill it.
- Every page has a 248px side column on `--case`: apps and guides on the home page, "On this page" in a guide, topics and
  tags beside a list. Use `--ink` for its text, because `--muted` is too faint on `--case`.
- On a 1080px tall screen, the home page keyboard and the panel below it fit without scrolling for most keys.
- Lists of guides run in as many columns of 620px as fit.
- Everything is left aligned.
- Radii follow size: 14px for the small keyboard, 10px for panels and big keys, 8px for keys and rows, 7px for controls.
- Separate things with space. The only lines are the ones between table rows.

| Width | What changes |
| --- | --- |
| 2200px and above | Text grows by about a fifth on every page. |
| 1400px and below | The side column narrows to 208px, so actions still fit on the keys. |
| 1260px and below | Keys lose their printed actions. Apps move above the keyboard, and guides move below the panels. Guides become one column of text and code. |
| 960px and below | No side column. "On this page" sits above the post and starts closed, and topics and tags follow the list. Search gets its own row. |
| 820px and below | The keyboard becomes a list of the shortcuts in the chosen layer. Keycaps leave the post rows. |
| 620px and below | The small keyboard is hidden, and Copy moves below the code. |

### Guides

`templates/page.html` splits a guide at each h2 and lays out every section by what it holds.

| Section | Layout |
| --- | --- |
| Has code or a table | Text on the left, and its code or table beside it on the right |
| Text only | Two columns of text |
| Has code or a table, in a guide with `layout = "sheet"` | Up to three columns of tables, for reference pages like the cheatsheet |

- The small keyboard, network diagram or demo image sits beside the title. Without one, the description and date do.
- Code of more than 40 lines takes the full width, so it doesn't leave half the screen empty. So does a table or code
  straight after an h2, with no text to go beside it.
- A heading or an introduction such as "You need:" stays in the same column as what follows it.

## Motion

Motion only answers a press: a key travels its own depth in 80ms. Nothing moves on load or scroll, and the key's movement is
instant for visitors who ask for reduced motion.

## Accessibility

- Controls are at least 44px tall. Tags are 36px with space around them.
- The focus ring is 3px of `--ink`, or `--panel-text` inside the shortcut panels.
- Pinning or stepping into a layer redraws the page, so focus goes back to the same control or the one that replaced it.
- Colour is never the only signal. Lit keys are also bold, and the current page is underlined.

## Writing

Plain and specific. Say what a thing does, not how good it is. A post's description says something its title doesn't.
