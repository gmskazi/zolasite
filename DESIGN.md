# Design

The single source of truth for how NakaTechLabs looks and behaves. The styles live in `sass/main.scss`.

## Idea

The site is a keyboard. The blog is mostly about terminal tools and the shortcuts that drive them, so the home page is a
workbench: a working keyboard as wide as the screen, with every action printed on its key. Everything else borrows from
it: posts, tags and topics are keycaps, and code sits on the same dark panel as the shortcuts below the keyboard.

The keyboard is the loud part. Around it, colour says what something is about, and everything else stays quiet: plain
text, lots of space, and no cards, borders or shadows beyond the keys themselves.

## Colour

Every colour comes from a token, and every token belongs to a keycap set. Never write a hex value outside the
mixins at the top of `sass/main.scss`. The swatches in the header are the only exception, because they show all three
sets at once.

| Token | Role | Slate | Carbon | Moss |
| --- | --- | --- | --- | --- |
| `--ground` | Page background | `#e3e7ee` | `#2a2d3a` | `#dce6db` |
| `--case` | Header, home page side column, small keyboard, inline code, table lines, hover | `#c3cad7` | `#1b1d28` | `#a8bea9` |
| `--key`, `--key-skirt` | Ordinary key and its lower edge | `#fbfcfe`, `#d3d9e3` | `#474c5f`, `#343848` | `#f8fbf3`, `#cfdacb` |
| `--mod`, `--mod-skirt` | Modifier keys and buttons | `#5a6781`, `#434e66` | `#333849`, `#232735` | `#2f5d45`, `#1e4230` |
| `--mod-text` | Text on `--mod` | `#fff` | `#d9dbe6` | `#fff` |
| `--ink` | Text, focus ring | `#212938` | `#f3f2ee` | `#17301f` |
| `--muted` | Secondary text | `#4f5a72` | `#bbbdc8` | `#3f5846` |
| `--lit`, `--lit-skirt` | Lit key, selected app | `#d11f5d`, `#971143` | `#ff8f45`, `#c35e1b` | `#f2b632`, `#b98312` |
| `--lit-text` | Text on `--lit` | `#fff` | `#241303` | `#2b1d00` |
| `--tone-1` | Network, infrastructure, OmniWM | `#1f62c8` | `#7ab2ff` | `#2f56bd` |
| `--tone-2` | Programming, switching, LazyVim | `#1f7a45` | `#86d67c` | `#00698c` |
| `--tone-3` | Mac, routing, macshot, Ghostty, Raycast, ChatGPT | `#7043c0` | `#b9a0ff` | `#6d46ab` |
| `--tone-4` | Web, services and security, Zen, Raindrop.io | `#ad4a12` | `#ff8fb3` | `#a83a62` |
| `--tone-5` | Linux, operations, Homerow, Yazi, tmux | `#0b7480` | `#58d3cb` | `#a5430f` |
| `--tone-text` | Text on a tone | `#fff` | `#12141c` | `#fff` |
| `--panel` | Shortcut panels, small keyboard display, code blocks, held key | `#212938` | `#0f1119` | `#17301f` |
| `--panel-text` | Text on `--panel` | `#edf0f6` | `#f3f2ee` | `#edf4ea` |
| `--panel-key` | Small keycaps and button hover on `--panel` | `#2f394c` | `#232738` | `#264733` |
| `--panel-muted` | Secondary text on `--panel`, comments in code | `#a3adc2` | `#a2a6b8` | `#a5bbab` |

Rules:

- `--lit` means "this key does something". Use it for lit keys, whatever is selected, and the first item in a set of keys.
  In a practice test it also marks the button that moves you forward. It is never a text or link colour.
- Text needs a contrast of at least 4.5:1, or 3:1 for headings. `--muted` passes on `--ground` but not on `--case` or on
  a title band, so use `--ink` there. `tests/colours.test.js` checks every set.
- Carbon is the default for visitors whose system is in dark mode, and Slate is the default for everyone else. A choice
  made in the header is saved in the browser and wins over both.
- To add a set: write a mixin with all five tones, add its `:root[data-keycaps]` rule and swatch, then add its name to
  `templates/base.html` and `templates/partials/header.html`.

### What the five tones mean

A tone says what something is about, and it's the same everywhere: a Mac guide has the Mac colour on its keycap, its
tags, its title and its headings. Never pick one because it looks good in a spot.

- Put `data-tone="1"` to `"5"` on an element and style it with `--tone`, `--tone-skirt`, `--on-tone` and `--band`. Don't
  use `--tone-1` to `--tone-5` directly. The network diagram, a finished lab task and the strip below are the exceptions.
- `templates/components/tone.html` picks the number for a guide, topic or tag, from `areas` and `colours` in `zola.toml`.
  Apps set theirs with `colour` in `data/shortcuts.toml`. Rex, the first app, has none, so it keeps the set's `--lit`.
- A study guide's tone is the part of the exam it covers. The list for each series and the Labs page say which is which.
- The set's own `--lit` still marks what's chosen, apart from the home page, where the chosen app lends its tone.
- On `--panel`, which is dark in every set, the tones are always Carbon's.

| Where | How the tone shows |
| --- | --- |
| Keycaps for guides, topics, tags and labs | The whole key |
| Lists with no room for a keycap | A small blank key, `.swatch-key`. It's hidden from screen readers, because the name is beside it |
| Page and post titles | A band behind the title, from edge to edge |
| Guides | Section headings, list markers, link underlines and the line under a table's headings |
| Every keyboard | The lit keys, and on the home page the chosen app |

A page about every subject, such as Guides, has no tone. Its band is `--case` with a strip of all five along the bottom.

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
| Known (`.is-known`) | Lit, with a tick after its letter. Only in the cheatsheet |

Guides, tags, topics and labs use the same shape, in the tone of their subject. A keycap is always a link, a button, or something to press on a real
keyboard. Never use one as decoration.

### Workbench

The home page. `templates/index.html` draws it and `static/js/workbench.js` runs it, from the `keyboard` list of each
app in `data/shortcuts.toml`.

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

### Cheatsheet keyboards

Every app in the cheatsheet has the big keyboard under its heading, on `--case` with a `--panel` display above the keys.
`static/js/board.js` draws it, and `static/js/practice.js` has the rules of a round.

- Looking up works as on the home page: layers above, actions printed on lit keys, and doors. The display lists what the
  chosen key does. With no key chosen, it offers to practice.
- Practicing takes every action and colour off the keys, and the display names an action. A round is 10 shortcuts, or all
  of them if the app has fewer, with the ones you don't know first.
- Keys are pressed one after another, never held, because a browser closes the tab on Cmd+W before the page can stop it.
  A pressed modifier stays down until the next key. Shift can be held. Holding another one says so and costs nothing.
- The first miss says what those keys do instead, and gives another try. The second lights the right keys, one step at a
  time, and you press them to go on.
- 10 points for right first time, 2 more for each one in a row before it, and 5 more within 4 seconds. A second try is 5.
- Right first time makes a shortcut known, and a miss undoes that. Known keys get a tick, and "On this page" shows the
  count beside the app's name.
- The row above the display has a box for each question: `--lit` with a tick for right first time, a plain tick for a
  second try, and a cross if the answer was shown.
- The right keys stay lit for 0.7 seconds, or until the next key. Nothing else moves, and there's no sound.
- Esc stops. Tab leaves the keyboard, unless it's the answer or follows Ctrl, Opt or Cmd.
- Phones have no keyboard here either, so a round is a choice of four sets of keys. The card grows down from its top as
  a round starts, so the question stays on the screen, and it scrolls into view if it was off the top.

### Bottom bar

The menu on phones, drawn by `templates/partials/tab_bar.html`. It has four tabs: Guides, Shortcuts, Labs and Search. The
current one is a raised `--key` key on `--case`, and it moves to Search while the search is open.

Phones open on the guides, at the same address as the workbench. Guides and Shortcuts are both in the home page, and the
tabs switch between them without loading it again: `/` is the guides and `/#shortcuts` is the shortcuts. Never redirect
phones to another page instead, because search engines read the phone version of the home page.

In a guide, the reading bar takes its place. It shows the section you're in and how many there are, with Back on its left
and the previous and next section on its right. Pressing the section opens "On this page" above the bar, over a dimmed
page. `static/js/post.js` runs it.

Either bar steps aside while the phone's keyboard is open, so it never covers what you're typing.

### Chips and rows

What phones use in place of the keyboard, the side column and the post keycaps.

- `.chip` is a choice in a row that scrolls sideways (`.strip`): apps, groups of shortcuts, topics, and devices in a lab.
  The chosen one is `--mod`, a `--key` key for the second row on the home page, or `--lit` for an app. The rows stay at the top as you scroll.
- `.list-row` is a line you can tap from edge to edge, at least 52px tall: a shortcut with its keycaps, a guide or a lab.
- `.big-key` is a wide key for the one thing to do next, such as "Carry on reading" or the full practice exam.
  One beside it, such as the fault tickets on the Labs page, takes its subject's tone.
- `.post-series` stands for a whole series of study guides on the Guides page. It's a wide key in the series' tone on big
  screens, and a row on phones. Its guides aren't listed there as well. Related series stay together: the CCNA ones have
  the first row and the Red Hat ones the next, in the order `series` in `zola.toml` gives. Every list uses that order.
- On the Shortcuts tab, tapping a shortcut pins it. Pinned ones have `--lit` keycaps and get their own chip.

### Small keyboard

Sits beside a post title. `templates/components/keyboard.html` draws it and `static/js/keyboard.js` runs it.

- It has no bottom row and labels only the lit keys.
- Pressing a key shows every shortcut on it in the display and holds down the modifiers that the first one needs.
- It handles typing and arrow keys the same way as the workbench.

### Share picture

What shows when someone shares a link, 1200 by 630 pixels. `tools/share-pictures.js` draws one for each page.

- The page's title in Instrument Sans, as big as fits in three lines, on the page's own band colour.
- Its keycap from the lists of guides sits above, in its `--tone`. Lists and labs say what they are instead.
- The logo and address sit below on `--case`. The colours are always the Carbon set.
- After changing the design, run `mise run share -- --all`.

### Network diagram

A drawing of the network a guide is about, in the same place as the small keyboard. It's an SVG built from the post's
front matter by `templates/components/diagram.html`, so it follows the colour set and stays sharp at any size.

- Shape says what a device is: rounded ends for routers, filled boxes for switches, outlined boxes for PCs, servers and
  the internet. Colour repeats it: routers are `--tone-3`, switches `--tone-2` and the outlines `--tone-1`. They're flat,
  because keycaps are for things you can press.
- A dashed line is a link that isn't carrying traffic.
- A label sits on its line. Between two boxes side by side there's no room for one, so it goes just above them.
- Use three columns at most. Every diagram needs `alt` text that says how things connect.

### On this page

The list of headings in a guide's side column. `static/js/post.js` marks the section being read with `--lit`, the same as
the chosen app on the home page.

- A section counts once its heading is in the top third of the screen. The one you just clicked always wins.
- Only one link is marked. Where a section's own headings sit side by side, it's the section that's marked.
- The mark changes colour only, never weight, so links don't wrap differently as it moves. It doesn't animate.

### Practice test

A timed test at the end of each study guide. `templates/components/exam.html` draws the
start panel, `static/js/exam.js` draws the test, and `static/js/exam-sitting.js` has its rules.

- The start panel sits on `--case` and says how many questions there are, how long you get, and the rules. If a test is
  in progress, it offers to carry on.
- If an exam has more than one version, its practice exam page also asks which one you're taking. The choices are
  keycaps, and the chosen one is `--lit`, like a chosen answer.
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

### Practice round

The same questions as a timed test, ten at a time, with the answer after each one. It's in the test's start panel, below
a line. `static/js/rounds.js` draws it, and `static/js/question-round.js` has its rules.

- The panel says how many of the questions you know, with a bar in `--lit`, and your best round. "Practice round" is an
  ordinary button, because "Start the test" is the one in `--lit`. A practice exam also has a table of what you know in
  each guide, closed until you open it.
- A round fills the screen, like the test. The bar at the top has your points, how many you've had right in a row, and a
  mark for each question. A mark is `--lit` with a tick for right first time, a plain tick for the second try, and a
  cross for missed. On phones the marks get a row to themselves. With the phone on its side, a question and its answers
  are side by side, in the timed test too.
- A first wrong answer is crossed out, and you try again for half the points. After that the right one turns `--lit`,
  with the reason under the question. The words at the bottom always say it too, so nothing depends on colour.
- There's no clock, and stopping costs nothing. What you know is kept in the visitor's browser.
- The results give the points, then the questions you didn't get first time with their answers.

### Practice lab

Tasks beside a working terminal, in the study guides. `templates/components/lab.html` draws the tasks and
`static/js/lab.js` adds the terminal, which follows `static/js/lab-session.js`.

- It takes the full width. On wide screens the terminal stays in view while the tasks scroll. Below 1261px it's one
  column, and the terminal says what the next task is.
- The next task sits on `--case` with a `--lit` number. A finished one has a tick on `--tone-2`.
- The terminal is `--panel` in every colour set. Prompts are `--panel-muted`, and what you typed and the output are
  `--panel-text`. Output never wraps, because its columns have to line up. On phones a single sentence does.
- Every task has its answer behind "Show the commands", and works without JavaScript.
- Tab completes a word only when there's text on the line, so it never traps keyboard users. The buttons under the line
  do the same jobs as the `?`, Tab and up arrow keys, for tablets.
- "Start again" asks once before it clears anything.

On phones the guide has a button, "Open the lab", and the lab fills the screen:

- From the top: the task and "Show me" for its answer, the devices, the output, the line, then keys to tap.
- The keys are the words that can come next, the ones this lab uses first, or a number pad where a number or an address
  goes. They're keycaps because pressing them types. They come from `offers` in `static/js/lab-session.js`.
- The phone's own keyboard opens only when you tap the line or "abc", for names and passwords. The keys then make way.
- "Run" turns `--lit` once the line is a whole command.
- Finishing a task says so in the output and moves on to the next one. Close, or the phone's Back, returns to the guide
  with everything kept.
- The latest output stays in view when the phone's keyboard opens or the keys change height.
- On its side, the task and the output go on the left, and the line and the keys on the right. While you type, only the
  output and the line are left.
- A lab in a practice test gets the same keys, but stays inside the test and never says when a task is done. While you
  type, "Start again" and "Next question" step aside.

The Red Hat guides have the same lab with Linux servers in it. `templates/components/rhel_lab.html` draws the tasks.

- A task is one line that says what it's about, then a point for each thing that's needed. What has to be typed exactly
  is code. `templates/components/task_text.html` draws it, and `describe` in `static/js/lab.js` does for the parts that
  need JavaScript. Change both together.
- A command that opens an editor, such as `vim`, puts a text box in place of the line, with "Save and close" and "Close
  without saving". Long lines scroll instead of wrapping, because YAML depends on its indents, and Enter keeps the indent.
- On phones the text box also takes the output's place. While you type, it takes the task's too.

A lab that runs Python has a "Load Python" button above the terminal, with the size of the download beside it. While it
loads, the text says so and the rest of the terminal still works. Then both go away. If it fails, the text says what to do.

The Labs page has a group for each exam, and a button at the top that jumps to each one.

### Hands-on practice exam

Tasks on simulated servers against a clock, for the exams that are done that way. `templates/components/paper.html` draws the
start panel, `static/js/paper.js` draws the exam, and `static/js/paper-sitting.js` has its rules.

- It fills the screen, like a practice test. The tasks are a row of number keys, with the open one in `--lit` and those
  marked as finished in `--mod` with a tick. The task is on the left and the terminal on the right.
- You can do the tasks in any order. "Mark as finished" is only for keeping track, and the page never says whether a
  task is right before the end.
- The results give the score, a table of subjects, then every task with one way to do it. Those that weren't done
  start open. An RHCE exam also shows what each playbook printed on the new servers, with the ones that stopped open.

### Fault tickets

A broken network, server or project to fix for points, one game for each series. `templates/tickets.html` draws the page, `static/js/tickets.js` draws a ticket, and
`static/js/ticket-desk.js` has the rules.

- The page starts with a panel on `--case`: a button for each level, with `--lit` on the first one that has a fault left,
  then a table of what's been fixed. An open ticket swaps the levels for "Carry on" and "Give up".
- A ticket fills the screen, like a practice exam. What somebody noticed is on the left, with "Close the ticket", the
  hints and the network, and the terminal is on the right. The clock counts up and never changes colour.
- The top says what the ticket is worth now, and the hint button says what a hint costs, so no points go by surprise.
- Closing a ticket that isn't fixed says what still doesn't work, and what has stopped working since. It never says why.
- The results give the points and how they add up, then what was wrong, one way to find it and one way to fix it. Giving
  up shows the same without the points.
- A game takes its series' tone, on its page and on the Labs page. Its own words come from `page` in its data file.
- A game that runs Python says how big the download is, and fetches it when you take a ticket.
- The page never names a fault that hasn't been fixed. It says how many are left at each level.
- There's no streak, no leaderboard and nothing that moves by itself.

### Code block

`--panel` with a Copy button that is always visible. The button reads "Copied" only once the copy has worked and
"Can't copy" if the browser refuses. Colours come from Zola's `tokyo-night` theme, except the background, comments
and a few colours that were too dark to read, which are overridden for contrast.

### Shortcut table

Tables whose first column is headed `Command` get keycaps, with one cap for each step. On phones each row says what it does
first, with the keycaps on the right, as on the home page.

Other tables become a list on phones: each row starts with its first cell in bold, and the rest carry their column's
heading. Nothing has to be scrolled sideways.

### Search

The search field sits in the header on every page, in the same place, except on phones.

- On the home page it filters in place. The keyboard lights the matching keys, each app shows its number of matches, and
  the panel lists the first 12 shortcuts and up to 4 guides.
- Everywhere else it opens a dialog over a dimmed page that searches guides.
- On phones it's a tab, or an icon in the header of a guide. It fills the screen above the bar, with the field at the
  bottom near your thumb, and finds shortcuts as well as guides.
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
| 820px and below, or a phone on its side | The phone layout: the bottom bar replaces the menu, the home page opens on the guides, the keyboard becomes a list of every shortcut, practicing in the cheatsheet becomes a choice of four, guides are one line each, tables become lists, and labs fill the screen. |
| 620px and below | The small keyboard is hidden. |

A phone on its side is up to 960px wide and no more than 480px high. `static/js/phone.js` holds the same query for
scripts, as `phone.query`. Change it in both places; `mise run test` checks that they match.

`static/js/phone.js` also measures the space left when the phone's keyboard is open (`--view-height`) and marks the page
with `data-typing`, so the lab, a test and the search never sit behind the keyboard. The page behind them is hidden on
phones, because an iPhone shows it in the gap above the keyboard, and it's held still, because an iPhone scrolls it to
reach the line and moves the lab as well.

### Guides

`templates/components/sections.html` splits a guide at each h2 and names a layout for every section by what it holds. It's the
only place that decides. `sass/main.scss` draws the layout it's given, so don't add rules there that look at what a
section contains to choose its width.

| Section | Layout |
| --- | --- |
| Has code or a table | Text on the left, and its code or table beside it on the right |
| Text only | Two columns of text |
| Has a practice lab or a test | The full width |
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
- On phones, text you type is at least 16px, because iPhones zoom in on anything smaller. The bars keep clear of the
  notch and the home indicator with `env(safe-area-inset-*)`.
- The focus ring is 3px of `--ink`, or `--panel-text` inside the shortcut panels.
- Pinning or stepping into a layer redraws the page, so focus goes back to the same control or the one that replaced it.
- Colour is never the only signal. A tone always sits beside the name of what it stands for. Lit keys are also bold, and the current page is underlined.

## Writing

Plain and specific. Say what a thing does, not how good it is. A post's description says something its title doesn't.
