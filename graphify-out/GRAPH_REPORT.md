# Graph Report - zolasite  (2026-12-28)

## Corpus Check
- 56 files · ~773,275 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 892 nodes · 1169 edges · 62 communities
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 53 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `fb260cbf`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 30|Community 30]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 36|Community 36]]
- [[_COMMUNITY_Community 37|Community 37]]
- [[_COMMUNITY_Community 38|Community 38]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 44|Community 44]]
- [[_COMMUNITY_Community 45|Community 45]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 47|Community 47]]
- [[_COMMUNITY_Community 48|Community 48]]
- [[_COMMUNITY_Community 49|Community 49]]
- [[_COMMUNITY_Community 50|Community 50]]
- [[_COMMUNITY_Community 51|Community 51]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 53|Community 53]]
- [[_COMMUNITY_Community 54|Community 54]]
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 57|Community 57]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 59|Community 59]]
- [[_COMMUNITY_Community 60|Community 60]]
- [[_COMMUNITY_Community 61|Community 61]]

## God Nodes (most connected - your core abstractions)
1. `Net` - 54 edges
2. `Shell` - 19 edges
3. `"Vim/Neovim"` - 17 edges
4. `make()` - 16 edges
5. `parse4()` - 15 edges
6. `Essential Tmux features and configuration` - 14 edges
7. `Drawn by templates/macros/diagram.html.` - 14 edges
8. `Drawn by templates/macros/diagram.html.` - 14 edges
9. `finish()` - 13 edges
10. `render()` - 13 edges

## Surprising Connections (you probably didn't know these)
- `Home Content Front Matter` --REFERENCES_IMAGE--> `Image: fun.gif`  [EXTRACTED]
  content/_index.md → static/images/fun.gif
- `Template: base.html` --REFERENCES_IMAGE--> `Image: favicon`  [EXTRACTED]
  templates/base.html → static/images/favicon.png
- `Template: base.html` --LOADS_SCRIPT--> `Client Script: search interactions`  [EXTRACTED]
  templates/base.html → static/js/search.js
- `Design System Guide` --GOVERNS_VISUAL_LANGUAGE--> `Template: base.html`  [INFERRED]
  DESIGN.md → templates/base.html
- `Post: Cheatsheet` --REFERENCES_IMAGE--> `Image: fun.gif`  [EXTRACTED]
  content/blog/2025/cheatsheet.md → static/images/fun.gif

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **hx-template-composition** — tpl-base, partial-header, partial-search-modal, partial-footer, js-header, js-search [EXTRACTED 0.98]
- **hx-homepage-content-pipeline** — tpl-index, content-home, blog-section-index, partial-blog-card [EXTRACTED 0.97]
- **hx-blog-post-image-pattern** — post-cheatsheet, post-python-virtualenv, post-git-worktree, post-cloudflare, post-bat, post-eza, post-zoxide, post-tmux, post-mise, img-fun-gif, img-bat-gif, img-eza-gif, img-zoxide-gif [EXTRACTED 0.96]

## Communities (62 total, 0 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.09
Nodes (36): Agent Instructions, 2024 Archive Index, 2025 Archive Index, 2026 Archive Index, Blog Section Index, Home Content Front Matter, Design System Guide, Image: bat.gif (+28 more)

### Community 1 - "Community 1"
Cohesion: 0.10
Nodes (20): Accessibility, Code block, Colour, Components, Design, Guides, Idea, Keycap (+12 more)

### Community 2 - "Community 2"
Cohesion: 0.08
Nodes (8): Device, maskLen(), Net, parse4(), parse6(), pingIos(), resolve(), vlanList()

### Community 4 - "Community 4"
Cohesion: 0.12
Nodes (16): Build, Colours, Deployment, Editing Content, Graphify (OpenCode) via mise, Keyboard shortcuts, Nakatechlabs site, Post front matter (+8 more)

### Community 5 - "Community 5"
Cohesion: 0.22
Nodes (8): ChatGPT, Custom Shortcuts found in zshrc, General, Raindrop.io, Shortcuts, Shortcuts, Shortcuts, Zen browser

### Community 6 - "Community 6"
Cohesion: 0.13
Nodes (21): Autoload tmux at startup, Configuration Reload, Copy Mode Configuration (VI-style), Create a .tmux.conf file in your home directory, Essential Tmux features and configuration, Final Thoughts, Focus and Escape Timing, How to apply this configuration (+13 more)

### Community 7 - "Community 7"
Cohesion: 0.22
Nodes (9): Config location, "Layout and size", "Moving windows", "Navigation", OmniWM, "Service Mode", Shortcuts, "Tools" (+1 more)

### Community 8 - "Community 8"
Cohesion: 0.14
Nodes (28): say(), build(), buildButton(), buildHeading(), buildLine(), buildLines(), clearSearch(), copySheet() (+20 more)

### Community 9 - "Community 9"
Cohesion: 0.11
Nodes (18): 1) Create a feature worktree, 1) Create the folder and clone as bare into `.git`, 2) Add your main working tree, 2) Work and commit normally, 3) See all active worktrees, 4) Remove a worktree after merge, Better review and testing isolation, Cleaner day-to-day flow (+10 more)

### Community 10 - "Community 10"
Cohesion: 0.11
Nodes (18): 1) Open logs from a directory, 2) Navigate errors first, 3) Search and filter noise, 4) Pretty-print structured logs, Better correlation across services, Common mistakes to avoid, Conclusion, Fast incident triage (+10 more)

### Community 11 - "Community 11"
Cohesion: 0.06
Nodes (34): "Arrows", "bufferline.nvim", "Changing Case", "Command Mode", Config Location, "Copy and Paste", "Deletion", "Diagnostics" (+26 more)

### Community 12 - "Community 12"
Cohesion: 0.12
Nodes (16): Conclusion, Customizable Styles, Git Integration, Installing `bat`, Key Features of `bat`, Line Numbers, Links, On Linux (+8 more)

### Community 13 - "Community 13"
Cohesion: 0.08
Nodes (19): aclEntry(), add(), clockOf(), expand(), filterLines(), follow(), openAcl(), parts() (+11 more)

### Community 14 - "Community 14"
Cohesion: 0.14
Nodes (13): 1) Install `mise` on macOS, 2) How I use `mise` in this repo, 3) Separate Python workflow (`mise` + `uv`), After, Before, Before vs after, Common beginner gotchas, Final thoughts (+5 more)

### Community 15 - "Community 15"
Cohesion: 0.18
Nodes (10): extends, rules, alpha-value-notation, color-function-notation, color-hex-length, font-family-name-quotes, import-notation, media-feature-range-notation (+2 more)

### Community 16 - "Community 16"
Cohesion: 0.20
Nodes (9): Cloudflare DNS, Cloudflare Pages, Cloudflare Tunnel (Argo Tunnel), Cloudflare Workers, Conclusion, Email Forwarding, Links, SSL Certificates (+1 more)

### Community 17 - "Community 17"
Cohesion: 0.20
Nodes (9): Advanced Usage, Basic Usage, Conclusion, Installing Zoxide, Interactive Search with `zi`, Link, Tips and Tricks, Weighted Learning (+1 more)

### Community 18 - "Community 18"
Cohesion: 0.22
Nodes (9): Config location, "Copy paths", "File Operations", "Navigation", "Search", "Selection", Shortcuts, "Sorting" (+1 more)

### Community 19 - "Community 19"
Cohesion: 0.47
Nodes (3): centre(), litKeys(), neighbour()

### Community 20 - "Community 20"
Cohesion: 0.22
Nodes (8): devDependencies, markdownlint-cli2, stylelint, stylelint-config-standard-scss, name, overrides, smol-toml, private

### Community 22 - "Community 22"
Cohesion: 0.29
Nodes (6): Conclusion, Example Commands, Getting Started with Eza, Key Features of Eza, So what is Eza?, Why Use Eza Over `ls`?

### Community 24 - "Community 24"
Cohesion: 0.29
Nodes (6): Automate it with tox, Poetry and pyenv, Create and activate a virtual environment, Files that are needed at the top level of your repository, Install packages in it, Poetry Notes, Running tox

### Community 30 - "Community 30"
Cohesion: 0.22
Nodes (9): "Added in my config", "Finding things", "Panes", Rex config location, Rex Terminal, "Sessions and windows", Shortcuts, "Tabs" (+1 more)

### Community 31 - "Community 31"
Cohesion: 0.11
Nodes (17): Change it later, DHCP snooping, Drawn by templates/macros/diagram.html., Dynamic ARP inspection, Extended: what guests can reach, How an ACL is read, Next, Port security (+9 more)

### Community 32 - "Community 32"
Cohesion: 0.15
Nodes (12): Add vim keys, Before you install, Give each kind of app a workspace, How the columns work, If something doesn't work, Install it, Keep the rest behind one shortcut, Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml. (+4 more)

### Community 33 - "Community 33"
Cohesion: 0.18
Nodes (10): Add vim keys for panes, Choose keys nothing else needs, Create the config file, If something doesn't work, Install it, Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml., Learn the built-in shortcuts first, Links (+2 more)

### Community 34 - "Community 34"
Cohesion: 0.11
Nodes (17): A pool of addresses, Check it, Check the translations, DHCP, DNS, Drawn by templates/macros/diagram.html., Find out if it's DNS, Make a router a client (+9 more)

### Community 35 - "Community 35"
Cohesion: 0.12
Nodes (16): A desk with a phone, Check it, Create the VLANs, Drawn by templates/macros/diagram.html., Next, Other devices at the edge, Ports that supply power, Practice lab (+8 more)

### Community 36 - "Community 36"
Cohesion: 0.12
Nodes (15): Check it, Cost, DR and BDR, Drawn by templates/macros/diagram.html., Give each router an ID, How it works, Next, OSPFv3 for IPv6 (+7 more)

### Community 37 - "Community 37"
Cohesion: 0.12
Nodes (15): Can it reach the next device?, Drawn by templates/macros/diagram.html., Follow one packet, How a switch learns, Is the link clean?, Is the link up?, Next, Practice lab (+7 more)

### Community 38 - "Community 38"
Cohesion: 0.13
Nodes (14): Check what's plugged in, Copy files securely, Drawn by templates/macros/diagram.html., Give it an address, Know which mode you're in, Log in with a central server, Name it and lock it, Next (+6 more)

### Community 39 - "Community 39"
Cohesion: 0.13
Nodes (14): Bundle links with EtherChannel, Check the bundle, Choose the root yourself, Drawn by templates/macros/diagram.html., How it picks what to block, Layer 3 EtherChannel, Next, Port roles and states (+6 more)

### Community 40 - "Community 40"
Cohesion: 0.14
Nodes (13): Check the client, Drawn by templates/macros/diagram.html., Learn this table, Next, Practice lab, Private and special ranges, Put an address on a router, Split a block to fit (+5 more)

### Community 41 - "Community 41"
Cohesion: 0.18
Nodes (27): ask(), begin(), button(), choice(), chooser(), clock(), draw(), exhibit() (+19 more)

### Community 42 - "Community 42"
Cohesion: 0.15
Nodes (12): Choose a prefix length, Drawn by templates/macros/diagram.html., How a PC gets an address, Know the types by their first digits, Modified EUI-64, Multicast groups to remember, Next, Practice lab (+4 more)

### Community 43 - "Community 43"
Cohesion: 0.15
Nodes (12): A gateway that doesn't fail, Add static routes, Drawn by templates/macros/diagram.html., Floating routes, How the router chooses, Next, Practice lab, Read a routing table (+4 more)

### Community 44 - "Community 44"
Cohesion: 0.25
Nodes (8): "Configurations", "Font Size", Ghostty config location, Ghostty Terminal, "List Ghostty keybindings", Shortcuts, "Tab Management", "Window Management"

### Community 45 - "Community 45"
Cohesion: 0.33
Nodes (6): Config, Config Location, General, Panes and Navigation, Shortcuts, Tmux

### Community 46 - "Community 46"
Cohesion: 0.50
Nodes (4): General, Homerow, Scrolling mode, Shortcuts

### Community 47 - "Community 47"
Cohesion: 0.67
Nodes (3): General, macshot, Shortcuts

### Community 48 - "Community 48"
Cohesion: 0.33
Nodes (5): How close is it to the real one?, Take the exam, What your score means, Where this comes from, Which version?

### Community 49 - "Community 49"
Cohesion: 0.67
Nodes (3): General, Raycast, Shortcuts

### Community 50 - "Community 50"
Cohesion: 0.11
Nodes (18): Cisco's controllers, Drawn by templates/macros/diagram.html., Five ways to manage a network, JSON, Next, Northbound and southbound, Overlay, underlay and fabric, Proving who you are (+10 more)

### Community 51 - "Community 51"
Cohesion: 0.11
Nodes (17): Agentic AI, AI in network operations, Ansible, Check what it suggests, Drawn by templates/macros/diagram.html., How far to trust it, Next, One command, no playbook (+9 more)

### Community 52 - "Community 52"
Cohesion: 0.11
Nodes (17): Copper, Drawn by templates/macros/diagram.html., Fiber, Network designs, Next, Power over Ethernet, Read the counters, Read the light levels (+9 more)

### Community 53 - "Community 53"
Cohesion: 0.12
Nodes (16): A security program, Attacks worth recognising, Four words people mix up, Harmful software, How a router stores them, Lock down a router, More than a password, Next (+8 more)

### Community 54 - "Community 54"
Cohesion: 0.11
Nodes (17): Ask before you type, Check the client, Check the device, Drawn by templates/macros/diagram.html., Finish the job, From the right place, Is it the size?, Pick a direction (+9 more)

### Community 55 - "Community 55"
Cohesion: 0.12
Nodes (16): Bands and channels, Check a client, Drawn by templates/macros/diagram.html., Next, Personal or enterprise, Radar channels, Security, Signal and noise (+8 more)

### Community 56 - "Community 56"
Cohesion: 0.12
Nodes (16): Advanced settings worth knowing, AP modes, CAPWAP, Connect the controller, Create a WLAN in the GUI, Drawn by templates/macros/diagram.html., Next, Ports and interfaces on the controller (+8 more)

### Community 57 - "Community 57"
Cohesion: 0.12
Nodes (15): Check it, Drawn by templates/macros/diagram.html., Next, NTP: the right time, Practice lab, Set it up, Set it up, Severity levels (+7 more)

### Community 58 - "Community 58"
Cohesion: 0.13
Nodes (14): Avoid a full queue, Before you upgrade, Classify and mark, Copy a file, Next, Police or shape, Practice lab, Queue (+6 more)

### Community 59 - "Community 59"
Cohesion: 0.14
Nodes (13): Drawn by templates/macros/diagram.html., GRE over IPsec, How a tunnel starts, NAT gets in the way, Next, Other ways to join sites, Reading a VPN's status, Test yourself (+5 more)

### Community 60 - "Community 60"
Cohesion: 0.15
Nodes (12): Connect a VM host, Containers, Drawn by templates/macros/diagram.html., Next, Practice lab, Split a router with VRFs, Test yourself, The cloud (+4 more)

### Community 61 - "Community 61"
Cohesion: 0.20
Nodes (4): config(), connect(), play(), parseIf()

## Ambiguous Edges - Review These
- `Template: taxonomy_list.html` → `Partial: sidebar widgets`  [AMBIGUOUS]
  templates/partials/sidebar_widgets.html · relation: RELATED_TAXONOMY_NAV

## Knowledge Gaps
- **499 isolated node(s):** `extends`, `alpha-value-notation`, `color-function-notation`, `selector-class-pattern`, `import-notation` (+494 more)
  These have ≤1 connection - possible missing edges or undocumented components.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Template: taxonomy_list.html` and `Partial: sidebar widgets`?**
  _Edge tagged AMBIGUOUS (relation: RELATED_TAXONOMY_NAV) - confidence is low._
- **Why does `show()` connect `Community 41` to `Community 2`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Why does `draw()` connect `Community 41` to `Community 8`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **Are the 14 inferred relationships involving `make()` (e.g. with `ask()` and `button()`) actually correct?**
  _`make()` has 14 INFERRED edges - model-reasoned connections that need verification._
- **Are the 4 inferred relationships involving `parse4()` (e.g. with `connect()` and `pingIos()`) actually correct?**
  _`parse4()` has 4 INFERRED edges - model-reasoned connections that need verification._
- **What connects `extends`, `alpha-value-notation`, `color-function-notation` to the rest of the system?**
  _499 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.08571428571428572 - nodes in this community are weakly interconnected._