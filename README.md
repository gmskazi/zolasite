# Nakatechlabs site

[![CI](https://github.com/gmskazi/zolasite/actions/workflows/ci.yml/badge.svg)](https://github.com/gmskazi/zolasite/actions/workflows/ci.yml)
[![Zola](https://img.shields.io/badge/Zola-0.22.1-0f766e?style=flat)](https://www.getzola.org/)
[![Node](https://img.shields.io/badge/Node-22-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat)](LICENSE)
[![Secrets](https://img.shields.io/badge/secrets-gitleaks-success?style=flat)](mise.toml)

Custom Zola implementation for `https://nakatechlabs.com` migrated from Hugo.

I switched from Hugo to Zola because I wanted a simpler, more stable setup that was easier to maintain.
Hugo updates were regularly breaking parts of my site, while Zola gives me a cleaner workflow with the modern features
I need without as much overhead.

## Prerequisites

- [Zola](https://www.getzola.org/documentation/getting-started/installation/) installed locally
- [mise](https://mise.jdx.dev/) installed for local tooling and checks

## Project Layout

- `content/` - site pages and blog posts
- `data/` - shortcuts and key layout for the home page keyboard, and the CCNA labs and practice tests
- `templates/` - Zola templates, partials and macros
- `sass/` - compiled stylesheet source (`sass/main.scss`)
- `static/` - static assets served as-is (images, favicon, etc.)

## Run Locally

```bash
zola serve --drafts --open
```

## Editing Content

### Keyboard shortcuts

The home page is built from two files:

- `data/shortcuts.toml` - the apps and their shortcuts. The comment at the top explains each field.
- `data/keyboard.toml` - the physical layout of the keys. It rarely needs to change.

The full list for every app lives in `content/blog/2025/cheatsheet.md`. The two are separate, so update both when a
shortcut changes.

Shortcuts a visitor pins to "My sheet" are saved in their own browser, not on the site.

`zola serve` does not notice changes in `data/`, so restart it to see them.

In the cheatsheet, any table whose first column is headed `Command` is drawn with keycaps. Write `=>` between steps
(`Ctrl+space=>g`), and ` or ` or ` / ` between alternatives.

### Post front matter

These optional fields go under `[extra]`:

| Field | What it does |
| --- | --- |
| `search_title` | The title search engines show, up to about 54 characters. Falls back to `title`, which is always what the page shows. |
| `share_image` | Picture for shared links, 1200 by 630 pixels. Falls back to `share_image` in `zola.toml`. |
| `keycap` | Short label on the post's keycap in lists, such as `tmux`. Falls back to the first tag. |
| `image` | Demo image or GIF shown beside the title. Use it only for something the post is about. |
| `toc_depth` | Set to `1` to list only top-level headings under "On this page". |
| `layout` | Set to `"sheet"` to run tables in columns, as in the cheatsheet. Leave it out for a normal guide. |
| `keyboard` | Adds a small keyboard beside the title. See `content/blog/2024/tmux.md` for an example. |
| `diagram` | Adds a network diagram beside the title. See `content/blog/2026/ccna_packets.md` for an example, and `templates/macros/diagram.html` for the options. |
| `series` | Groups posts in the home page's guide list, so a series takes one row. Set it to a tag that all of the posts share, such as `CCNA`. |

To hide something until it's clicked, use `<details>` and `<summary>`, with a blank line around what's inside. For the CCNA
questions, see "Practice tests" below.

On wide screens, code and tables sit beside the text just before them, so put each explanation above its code. Start
sections with an h2 (`##`), because each one is laid out on its own.

### Search engines and sharing

`templates/partials/seo.html` writes the title, description, canonical address, share tags and structured data for every
page. It builds them from the front matter, so a new post needs:

- `description` - one sentence of about 100 to 155 characters. It's shown in search results and under the title.
- `search_title` under `[extra]`, if people would search for different words than the title uses.
- `updated = 'YYYY-MM-DD'` when you make a real change to an old post. The page shows it next to the date.
- a link to or from a related guide, written as `[text](@/blog/2026/rex.md)`.

Tags with fewer than three guides are kept out of search results and `sitemap.xml`. They join on their own once a third
guide uses the tag. The feeds, such as `/atom.xml`, carry summaries rather than whole guides.

The Made Easy IT link in the footer comes from `business` in `zola.toml`. The one in "About this place" is in
`content/_index.md`.

### Practice labs

The CCNA guides have a simulated Cisco terminal with tasks that tick themselves off. Show one in a post with
`{{ lab(id="vlans") }}`, under its own h2.

- `data/labs.toml` holds every lab: the devices, the cables, what's set up at the start, and the tasks with their
  answers. The comment at the top explains each field.
- `static/js/ios.js` simulates the network, `static/js/ios-shell.js` handles the commands, `static/js/ios-ansible.js` runs
  playbooks on a simulated Linux machine, and `static/js/lab.js` draws the terminal. They load only on pages with a lab.
- The simulator knows the commands in these guides, not all of IOS. To teach it another one, add a line with
  `add(...)` in `ios-shell.js`.
- After changing a lab, restart `zola serve`, then do the lab with its own answers to check that every task ticks.

### Practice tests

Each CCNA guide ends with a timed test that runs like the real exam. Show one in a post with `{{ exam(id="vlans") }}`,
under its own h2. `{{ exam(id="all") }}` is the full practice exam. The visitor chooses v1.1 or v2.0, and it draws 100
questions in proportion to that version's sections.

- `data/exams.toml` holds the questions and the exam labs. The comment at the top explains the three kinds of question.
- `v20` and `v11` say which section of each exam version a question belongs to, and `0` means it isn't in that version.
  When Cisco changes the exam, update `[[versions]]` in the same file.
- A guide's test shows `short` questions. Add more than that and it picks a different set each time.
- Write your own questions. Cisco's are confidential, so never copy real ones.
- An exam lab works like a practice lab, but it's marked at the end on how the devices are set up. Its tasks use
  `config` and `state`, never `ran`.
- The time comes from the number of questions, at `seconds` each. That's 100 questions in the real exam's 120 minutes.
- `static/js/exam.js` runs the test, using the terminal from `static/js/lab.js`. The test in progress and the last score
  are kept in the visitor's browser, and nothing is sent anywhere.
- After changing a question, restart `zola serve`. If you remove one, anyone partway through that test starts again.

### Colours

Visitors choose between three keycap sets: Slate, Carbon and Moss. Until they choose, the site shows Carbon if their
system is in dark mode and Slate otherwise. See `DESIGN.md` before changing any colours.

## Tooling and Checks (mise)

Install project tools and local lint dependencies:

```bash
mise install
```

Run all strict checks (fails on any warning/error):

```bash
mise run check
```

Run checks individually:

```bash
mise run scan:secrets
mise run lint:md
mise run lint:scss
mise run build
```

## Graphify (OpenCode) via mise

Initialize Graphify, install OpenCode integration, and enable commit hooks:

```bash
mise run graphify:init
```

Build or update the project knowledge graph:

```bash
mise run graphify:build
mise run graphify:update
```

Graphify hooks are installed during init and refresh graph data after commits and branch switches.

## Build

```bash
zola build
```

## Deployment

This site is deployed to Cloudflare Pages. The `main` branch is configured to automatically deploy on push.

Browsers keep stylesheets and scripts for up to four hours. `templates/base.html` links to them with `cachebust=true`, so
a changed file gets a new address and visitors see it straight away. Do the same for any new stylesheet or script.

## Security

- Secret scanning is part of local and CI checks via `mise run scan:secrets`
