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
- `data/` - shortcuts and key layout for the home page keyboard
- `templates/` - Zola templates, partials and macros
- `sass/` - compiled stylesheet source (`sass/main.scss`)
- `static/` - static assets served as-is (images, favicon, etc.)
- `docs/migration-checklist.md` - migration progress checklist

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
| `keycap` | Short label on the post's keycap in lists, such as `tmux`. Falls back to the first tag. |
| `image` | Demo image or GIF shown beside the title. Use it only for something the post is about. |
| `toc_depth` | Set to `1` to list only top-level headings under "On this page". |
| `layout` | Set to `"sheet"` to run tables in columns, as in the cheatsheet. Leave it out for a normal guide. |
| `keyboard` | Adds a small keyboard beside the title. See `content/blog/2024/tmux.md` for an example. |

On wide screens, code and tables sit beside the text just before them, so put each explanation above its code. Start
sections with an h2 (`##`), because each one is laid out on its own.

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
