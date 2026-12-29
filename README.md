# NakaTechLabs site

[![CI](https://github.com/gmskazi/zolasite/actions/workflows/ci.yml/badge.svg)](https://github.com/gmskazi/zolasite/actions/workflows/ci.yml)
[![Zola](https://img.shields.io/badge/Zola-0.23.6-0f766e?style=flat)](https://www.getzola.org/)
[![Node](https://img.shields.io/badge/Node-26-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org/)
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
- `data/` - shortcuts and key layout for the keyboards, the labs and tests in the study guides, and the fault tickets
- `templates/` - Zola templates, partials and components
- `sass/` - compiled stylesheet source (`sass/main.scss`)
- `static/` - static assets served as-is (images, favicon, etc.)
- `static/python/` - the Python that runs in the CCNA Automation labs, with its licences
- `tests/` - tests that read the built site
- `tools/` - `captures.py`, which makes the packet captures for the CCNA Cybersecurity labs, and `share-pictures.js`,
  which draws the pictures for shared links
- `docs/agents/` - how the agent skills use this repo's issues, labels and glossary

## Run Locally

```bash
zola serve --drafts --open
```

## Editing Content

### Keyboard shortcuts

`data/shortcuts.toml` holds every app's shortcuts. The home page keyboard, the keyboards and tables in the cheatsheet,
and the small keyboards in the Rex and OmniWM guides are all drawn from it, so change a shortcut there and nowhere else.
The comment at the top explains each field.

- To add a shortcut, add a row to one of the app's `groups`. It's then in the cheatsheet's tables. To put it on the
  app's keyboard too, add what you press to its `keyboard` list.
- An app with `home = false` is only in the cheatsheet. Take that line out to put it on the home page as well.
- In the cheatsheet, `{{ <board app="rex" /> }}` shows an app's keyboard and goes straight after its h2.
  `{{ <shortcuts app="rex" /> }}` shows its tables. A new app needs both, and its `anchor` is the id of that h2.
- The commands from `zshrc` are typed words, not shortcuts, so they have no keyboard. They're written in
  `content/blog/2025/cheatsheet.md`.
- The tmux guide keeps its own list, because it teaches a simpler config than the one in the cheatsheet.
- `data/keyboard.toml` is the physical layout of the keys. It rarely needs to change.

The build stops if a keyboard names a shortcut or a key that isn't in these files.

Phones open on the guides instead of the keyboard. Their Shortcuts tab, at `/#shortcuts`, lists every shortcut in the
app's `groups`. The guides on the home page and the Guides page share `templates/partials/guide_list.html`.
`static/js/shortcuts.js` reads the data for the home page and the phone search. A link such as `/#app=rex&group=Panes`
opens one app and group on a phone.

Shortcuts a visitor pins to "My sheet" are saved in their own browser, not on the site.

Each keyboard in the cheatsheet has a practice round. It names an action, and the visitor presses the keys for it.
`static/js/practice.js` has the rules: what's asked, the points, and when a shortcut counts as known. `static/js/board.js`
draws it. Each app's best score and known shortcuts are saved in the visitor's browser, by the text on the key, so
changing `does` makes that shortcut unknown again.

`zola serve` does not notice changes in `data/`, so restart it to see them.

In the cheatsheet, any table whose first column is headed `Command` is drawn with keycaps. Write `=>` between steps
(`Ctrl+space=>g`), and ` or ` or ` / ` between alternatives.

### Post front matter

These optional fields go under `[extra]`:

| Field | What it does |
| --- | --- |
| `search_title` | The title search engines show, up to about 54 characters. Falls back to `title`, which is always what the page shows. |
| `share_image` | Picture for shared links, 1200 by 630 pixels. Falls back to the one that `mise run share` draws. |
| `keycap` | Short label on the post's keycap in lists, such as `tmux`. Falls back to the first tag. |
| `image` | Demo image or GIF shown beside the title. Use it only for something the post is about. |
| `toc_depth` | Set to `1` to list only top-level headings under "On this page". |
| `layout` | Set to `"sheet"` to run tables in columns, as in the cheatsheet. Leave it out for a normal guide. |
| `keyboard` | Adds a small keyboard beside the title. See `content/blog/2026/rex.md` for an example that uses `data/shortcuts.toml`, and `content/blog/2024/tmux.md` for one with its own list. |
| `diagram` | Adds a network diagram beside the title. See `content/blog/2026/ccna_packets.md` for an example, and `templates/components/diagram.html` for the options. |
| `area` | The part of the exam a study guide covers, from `areas` in `zola.toml`. It sets the guide's colour. |
| `series` | Groups posts in the lists of guides, so a series takes one key or row. Set it to a tag that all of the posts share, such as `CCNA`, and add a new one to `series` in `zola.toml`, which sets the order. CCNA guides load the Cisco simulator, and every other series loads the Linux one. |

To hide something until it's clicked, use `<details>` and `<summary>`, with a blank line around what's inside. For the
study guides' questions, see "Practice tests" and the sections after it.

On wide screens, code and tables sit beside the text just before them, so put each explanation above its code. Start
sections with an h2 (`##`), because each one is laid out on its own. `templates/components/sections.html` makes every layout
choice, and `sass/main.scss` only draws them.

### Facts in the study guides

Every study guide ends with a "Sources" list. Check each claim, question and answer against an official source (the exam's owner, a standard, or the tool's own documentation) and add it to that list. Leave out anything you can't back up, such as how popular something is, what the exam will ask, or whether a score means someone will pass. A Cisco page can still open after Cisco retires it, then send readers to a notice, so read the page and not just its status.

### Search engines and sharing

`templates/partials/seo.html` writes the title, description, canonical address, share tags and structured data for every
page. It builds them from the front matter, so a new post needs:

- `description` - one sentence of about 100 to 155 characters. It's shown in search results and under the title.
- `search_title` under `[extra]`, if people would search for different words than the title uses.
- `updated = 'YYYY-MM-DD'` when you make a real change to an old post. The page shows it next to the date.
- a link to or from a related guide, written as `[text](@/blog/2026/rex.md)`.

Every page has its own picture for shared links, in `static/images/share/`, with its title and keycap on it. After adding
a guide or changing a title or keycap, run:

```bash
mise run share
```

It only draws what's missing or out of date, and it needs Google Chrome. The tests fail if you forget. Tags take the
colour of their newest guide, so a new guide can redraw a few of those too. The home page keeps `static/images/share.png`.

The lists for each year have `noindex = true`, which keeps them out of search results and `sitemap.xml`, because they
only repeat the guides list. Tags with fewer than three guides are kept out of search results and `sitemap.xml`. They
join on their own once a third guide uses the tag. The feeds, such as `/atom.xml`, carry summaries rather than whole
guides.

The Made Easy IT link in the footer comes from `business` in `zola.toml`. The one in "About this place" is in
`content/_index.md`.

### Practice labs

The labs and practice exams are simulations. Say so wherever they're named, and never describe them as real Cisco or Red
Hat systems.

The CCNA guides have a simulated Cisco terminal with tasks that tick themselves off. Show one in a post with
`{{ <lab id="vlans" /> }}`, under its own h2.

- `data/labs.toml` holds every lab: the devices, the cables, what's set up at the start, and the tasks with their
  answers. The comment at the top explains each field.
- `static/js/ios.js` simulates the network, `static/js/ios-shell.js` handles the commands, `static/js/ios-ansible.js` runs
  playbooks on a simulated Linux machine. `static/js/lab-session.js` runs one lab from start to finish, including which
  tasks are done, and `static/js/lab.js` draws it. They load only on pages with a lab.
- The Labs page, `/labs/`, has a group for each entry in `tracks` in `content/labs/_index.md`. It finds every post in
  that series that shows a lab, so a new one is listed by itself. The page is in the menu, which is `main_nav` in `zola.toml`, and in the bottom bar on phones.
- On phones a command is built by tapping words and numbers. `offers` in `lab-session.js` works out what fits next from the
  simulator's own `?` help, so a command added with `add(...)` can be tapped too.
- The simulator knows the commands in these guides, not all of IOS. To teach it another one, add a line with
  `add(...)` in `ios-shell.js`.
- After changing a lab, run `mise run test`. It does every lab with its own answers, and fails if a task doesn't tick or a
  command can't be tapped on a phone.
  Restart `zola serve` to see the change.

### Practice tests

Each CCNA guide ends with a timed test. Show one in a post with `{{ <exam id="vlans" /> }}`,
under its own h2. `{{ <exam id="all" /> }}` is the full practice exam. The visitor chooses v1.1 or v2.0, and it draws 100
questions in proportion to that version's sections.

- `data/exams.toml` holds the questions and the exam labs. The comment at the top explains the three kinds of question.
- `v20` and `v11` say which section of each exam version a question belongs to, and `0` means it isn't in that version.
  When Cisco changes the exam, update `[[versions]]` in the same file.
- A guide's test shows `short` questions. Add more than that and it picks a different set each time.
- Write your own questions. Cisco's are confidential, so never copy real ones.
- An exam lab works like a practice lab, but it's marked at the end on how the devices are set up. Its tasks use
  `config` and `state`, never `ran`.
- The time comes from the number of questions, at `seconds` each. That's 100 questions in the real exam's 120 minutes.
- `static/js/exam-sitting.js` has the rules: which questions are drawn, the clock and the score. `static/js/exam.js`
  draws the test, using the terminal from `static/js/lab.js`. The test in progress and the last score are kept in the
  visitor's browser, and nothing is sent anywhere.
- After changing a question, run `mise run test`, which checks every question and draws hundreds of tests. Restart
  `zola serve` to see the change. Anyone partway through that test starts again.
- Beside each timed test is a practice round: ten of the same questions, with the answer after each one, for points.
  `static/js/question-round.js` has its rules, `static/js/rounds.js` draws it, and both kinds of test share
  `static/js/exam-questions.js`. It's made from the same questions, so there's nothing extra to write.

### Fault tickets

Each series has a game that breaks one thing in a simulated network, server or project, and the visitor finds and fixes
it for points. A game is a page in `content/labs/`, such as `content/labs/ccna-fault-tickets/_index.md`. Its `data` names
the file with the faults, and `templates/tickets.html` draws it.

| Page | Data | What's broken |
| --- | --- | --- |
| `/labs/ccna-fault-tickets/` | `data/tickets.toml` | A network of switches and routers |
| `/labs/ccna-automation-fault-tickets/` | `data/ccnaauto-tickets.toml` | A project with Python, an API, Git and Docker |
| `/labs/ccna-cybersecurity-fault-tickets/` | `data/ccnacbr-tickets.toml` | A web server that somebody got into |
| `/labs/rhcsa-fault-tickets/` | `data/rhcsa-tickets.toml` | Two Linux servers |
| `/labs/rhce-fault-tickets/` | `data/rhce-tickets.toml` | An Ansible project |

- A data file holds the network or servers, what has to work, the faults and the words on the page. The comments at the
  top of `data/tickets.toml` and `data/rhcsa-tickets.toml` explain each field. To add a fault, copy one and change it.
- Run a new fault, its hints and its fix on a real system too, such as CentOS Stream 10. The simulator only knows what
  it's been taught, so it can agree with a mistake.
- `breaks` lists exactly which services a fault stops. A ticket is fixed when all of them work again, whichever way it
  was done.
- `static/js/ticket-desk.js` has the rules: which fault comes up, the points and the check. `static/js/tickets.js` draws
  it, using the terminal from `static/js/lab.js`. The open ticket and the best tries are kept in the visitor's browser.
- Linux servers restart before a fix is checked, so it has to last. With `grade`, the project is run again as well.
- After changing a fault, run `mise run test`. It breaks the network with each one, checks that it stops what `breaks`
  says and nothing else, then fixes it. It also fails if a hint names a command the simulator doesn't know. Restart
  `zola serve` to see the change. Anyone partway through a ticket loses it, but keeps their points.
- The Labs page links to each game from `game` in `content/labs/_index.md`.

### Red Hat labs and exams

The RHCSA and RHCE guides have simulated Linux servers instead of Cisco ones, and so do the CCNA Automation and CCNA
Cybersecurity guides. In a post:

- `{{ <rhel_lab id="rhcsa-users" /> }}` shows a lab, with tasks that tick themselves off.
- `{{ <quiz id="rhcsa-users" /> }}` shows a guide's short test.
- `{{ <paper id="rhcsa-paper-1" /> }}` shows a hands-on practice exam, with tasks against the clock.

The start of the ID says which file it's in, such as `data/rhcsa.toml` or `data/rhce.toml`. The comments at the top of the
first one explain every field.

- A task has an `answer`, which is what you'd type, and a `check`, which is commands that all have to succeed. `@node1` at the
  start of a line runs it on another server. In an answer, `:wq` saves the file that an editor has open.
- In a task's `text`, the first line says what to do. Each line after it is one thing that's needed, and is drawn as a
  point. Put anything the visitor has to type exactly in backquotes.
- When a practice exam ends, every server restarts before the tasks are checked. With `grade`, as in the RHCE exams, the
  managed servers are built again and the visitor's playbooks are run on them.
- `static/js/rhel-*.js` simulates the servers. `rhel-shell.js` is Bash, `rhel-session.js` runs a lab from start to
  finish, and the others are named after what they do. `templates/page.html` loads them, and the order matters. The ones
  for Ansible and Git load in the RHCE guides, and in a lab with `needs`.
- `static/js/paper-sitting.js` has a practice exam's rules, and `static/js/paper.js` draws it. What was typed is kept in the
  visitor's browser and typed again after a reload, so nobody loses their place.
- To teach the servers a command, add it with `add(...)` in the file it belongs to. Compare it with a real CentOS Stream 10
  or RHEL 10 system first, because the messages are meant to be the same.
- The objectives are Red Hat's, for EX200 and EX294 on RHEL 10. Write your own tasks and questions. The real ones are
  confidential.

### CCNA Automation and Cybersecurity labs

These use the same terminal and components as the Red Hat labs, from `data/ccnaauto.toml` and `data/ccnacbr.toml`. The
comments at the top of each file explain the extra fields. `{{ <full_exam track="ccnaauto" /> }}` draws a practice exam
from every short test in a file, with Cisco's share of questions for each section.

- **What a lab loads:** `needs` in the lab says which parts it uses. A page only loads those.
- **Simulated APIs:** `static/js/dev-web.js` has `curl` and the web APIs, `dev-restconf.js` has the RESTCONF switch, and
  `dev-docker.js` has Docker. They're made up for the labs, and nothing leaves the visitor's browser.
- **Python:** `static/js/dev-python.js` runs real Python with Pyodide, from `static/python/`. It loads only when the
  visitor chooses "Load Python", and its network is the simulated one. `static/python/README.txt` says what each file
  is, whose it is, and how to use a newer version.
- **Packet captures:** `static/js/soc-packets.js` has `tcpdump`, `tshark` and `openssl`. What they print comes from
  `static/js/soc-captures.js`, which `tools/captures.py` writes by asking the real tools. Don't edit it by hand. The
  comment at the top of the tool says how to run it.
- **Addresses and names:** use only the ranges and names that are reserved for documentation, such as `203.0.113.0/24`
  and `example.com`. Never put real malware or a real person's data in a lab.
- When Cisco changes an exam, update `[[versions]]`, and `section` on each test.

### Colours

Visitors choose between three keycap sets: Slate, Carbon and Moss. Until they choose, the site shows Carbon if their
system is in dark mode and Slate otherwise. See `DESIGN.md` before changing any colours.

Each set also has five subject colours, so a Mac guide is always the Mac colour. You choose who gets which:

- **Topics and tags:** `colours` in `zola.toml`, as a number from 1 to 5. A guide takes the colour of the last topic in
  its `categories`, so give a new topic a number there. A tag that isn't listed takes the colour of its newest guide.
- **Study guides:** `area` in the guide's front matter. The areas for each series are under `[extra.areas]` in `zola.toml`.
- **Apps on the home page:** `colour` in `data/shortcuts.toml`.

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
mise run test
mise run share
```

`mise run test` builds the site, then runs the files in `tests/` against it. They do every lab, check and draw the
practice tests, fix every fault ticket, and check the shortcuts, section layouts, page titles and descriptions. They don't open a browser, so
look at a page yourself after changing how it's drawn, on a wide screen and at phone size.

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

Cloudflare builds the site with the Zola version in its own `ZOLA_VERSION` setting, under Workers & Pages, the project,
then Settings. It has to match `zola` in `mise.toml`. The templates need Zola 0.23 or later, so an older version there
fails to build, and the site stays as it was.

Browsers keep stylesheets and scripts for up to four hours. `templates/base.html` links to them with `cachebust=true`, so
a changed file gets a new address and visitors see it straight away. Do the same for any new stylesheet or script.

## Security

- Secret scanning is part of local and CI checks via `mise run scan:secrets`
