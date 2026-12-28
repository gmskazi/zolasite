# Graph Report - zolasite  (2026-12-28)

## Corpus Check
- 27 files · ~633,456 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 344 nodes · 349 edges · 34 communities
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 20 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `56d75b11`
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
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 30|Community 30]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 33|Community 33]]

## God Nodes (most connected - your core abstractions)
1. `"Vim/Neovim"` - 18 edges
2. `Essential Tmux features and configuration` - 14 edges
3. `"Lazyvim"` - 13 edges
4. `Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml.` - 12 edges
5. `Blog Section Index` - 11 edges
6. `Template: base.html` - 11 edges
7. `Nakatechlabs site` - 10 edges
8. `Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml.` - 10 edges
9. `rules` - 9 edges
10. `Design` - 9 edges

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

## Communities (34 total, 0 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.16
Nodes (18): Agent Instructions, Home Content Front Matter, Design System Guide, Image: favicon, Image: logo darkmode, Client Script: search interactions, Partial: blog card, Partial: breadcrumbs (+10 more)

### Community 1 - "Community 1"
Cohesion: 0.13
Nodes (14): Accessibility, Code block, Colour, Components, Design, Idea, Keyboard, Keycap (+6 more)

### Community 2 - "Community 2"
Cohesion: 0.18
Nodes (18): 2024 Archive Index, 2025 Archive Index, 2026 Archive Index, Blog Section Index, Image: bat.gif, Image: eza.gif, Image: fun.gif, Image: lazyvim screenshot (+10 more)

### Community 4 - "Community 4"
Cohesion: 0.14
Nodes (13): Build, Colours, Deployment, Editing Content, Graphify (OpenCode) via mise, Keyboard shortcuts, Nakatechlabs site, Post front matter (+5 more)

### Community 5 - "Community 5"
Cohesion: 0.07
Nodes (30): ChatGPT, Config location, Config Location, "Copy paths", Custom Shortcuts found in zshrc, "File Operations", General, General (+22 more)

### Community 6 - "Community 6"
Cohesion: 0.13
Nodes (21): Autoload tmux at startup, Configuration Reload, Copy Mode Configuration (VI-style), Create a .tmux.conf file in your home directory, Essential Tmux features and configuration, Final Thoughts, Focus and Escape Timing, How to apply this configuration (+13 more)

### Community 7 - "Community 7"
Cohesion: 0.22
Nodes (9): Config location, "Layout and size", "Moving windows", "Navigation", OmniWM, "Service Mode", Shortcuts, "Tools" (+1 more)

### Community 9 - "Community 9"
Cohesion: 0.11
Nodes (18): 1) Create a feature worktree, 1) Create the folder and clone as bare into `.git`, 2) Add your main working tree, 2) Work and commit normally, 3) See all active worktrees, 4) Remove a worktree after merge, Better review and testing isolation, Cleaner day-to-day flow (+10 more)

### Community 10 - "Community 10"
Cohesion: 0.11
Nodes (18): 1) Open logs from a directory, 2) Navigate errors first, 3) Search and filter noise, 4) Pretty-print structured logs, Better correlation across services, Common mistakes to avoid, Conclusion, Fast incident triage (+10 more)

### Community 11 - "Community 11"
Cohesion: 0.11
Nodes (18): "Arrows", "Changing Case", "Command Mode", "Copy and Paste", "Deletion", "Indentation", "Movements within a line", "Moving To Specific Lines" (+10 more)

### Community 12 - "Community 12"
Cohesion: 0.12
Nodes (16): Conclusion, Customizable Styles, Git Integration, Installing `bat`, Key Features of `bat`, Line Numbers, Links, On Linux (+8 more)

### Community 13 - "Community 13"
Cohesion: 0.15
Nodes (13): "bufferline.nvim", "Diagnostics", "General", "Git", "git-worktree.nvim", "inc-rename.nvim", "Lazyvim", "LSP" (+5 more)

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
Cohesion: 0.29
Nodes (7): "Inside a mode", "Modes", "Prefix (same as tmux)", Rex config location, Rex Terminal, Shortcuts, "Tabs"

### Community 20 - "Community 20"
Cohesion: 0.22
Nodes (8): devDependencies, markdownlint-cli2, stylelint, stylelint-config-standard-scss, name, overrides, smol-toml, private

### Community 22 - "Community 22"
Cohesion: 0.29
Nodes (6): Conclusion, Example Commands, Getting Started with Eza, Key Features of Eza, So what is Eza?, Why Use Eza Over `ls`?

### Community 24 - "Community 24"
Cohesion: 0.33
Nodes (5): Files that are needed at the top level of your repository, Manual process for creating a Virtual Environment, Poetry Notes, Running tox, Tools that will be used and needed to be installed on your Mac

### Community 30 - "Community 30"
Cohesion: 0.25
Nodes (8): "Configurations", "Font Size", Ghostty config location, Ghostty Terminal, "List Ghostty keybindings", Shortcuts, "Tab Management", "Window Management"

### Community 31 - "Community 31"
Cohesion: 0.33
Nodes (6): Config, Config Location, General, Panes and Navigation, Shortcuts, Tmux

### Community 32 - "Community 32"
Cohesion: 0.15
Nodes (12): Add vim keys, Before you install, Give each kind of app a workspace, How the columns work, If something doesn't work, Install it, Keep the rest behind one shortcut, Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml. (+4 more)

### Community 33 - "Community 33"
Cohesion: 0.17
Nodes (11): Add a tmux prefix, Add pane and tab modes, Create the config file, If something doesn't work, Install it, Keys lit on the keyboard at the top of the guide. Same shape as data/shortcuts.toml., Learn the default shortcuts first, Links (+3 more)

## Ambiguous Edges - Review These
- `Template: taxonomy_list.html` → `Partial: sidebar widgets`  [AMBIGUOUS]
  templates/partials/sidebar_widgets.html · relation: RELATED_TAXONOMY_NAV

## Knowledge Gaps
- **228 isolated node(s):** `extends`, `alpha-value-notation`, `color-function-notation`, `selector-class-pattern`, `import-notation` (+223 more)
  These have ≤1 connection - possible missing edges or undocumented components.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Template: taxonomy_list.html` and `Partial: sidebar widgets`?**
  _Edge tagged AMBIGUOUS (relation: RELATED_TAXONOMY_NAV) - confidence is low._
- **Why does `"Vim/Neovim"` connect `Community 11` to `Community 5`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Why does `Shortcuts` connect `Community 5` to `Community 11`, `Community 13`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `Blog Section Index` (e.g. with `Post: Bat Better Cat` and `Post: Cheatsheet`) actually correct?**
  _`Blog Section Index` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `extends`, `alpha-value-notation`, `color-function-notation` to the rest of the system?**
  _228 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Should `Community 4` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._