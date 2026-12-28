// Runs the home page: the big keyboard, the shortcut search and the visitor's own sheet. On phones, a list
// takes their place, behind the guides. templates/index.html draws the parts that never change.
(function () {
  const bench = document.querySelector(".bench");
  if (!bench) return;

  const RESULT_LIMIT = 12;
  const MODIFIERS = ["Ctrl", "Opt", "Cmd", "Shift"];

  const phone = window.phone;
  const apps = Shortcuts.read(bench.querySelector("[data-shortcuts]").textContent);
  const search = document.getElementById("bench-search");
  const appButtons = Array.from(bench.querySelectorAll("[data-app]"));
  const title = bench.querySelector("[data-title]");
  const hint = bench.querySelector("[data-hint]");
  const more = bench.querySelector("[data-more]");
  const layerRow = bench.querySelector("[data-layers]");
  const keyArea = bench.querySelector("[data-keys]");
  const keys = Array.from(keyArea.querySelectorAll("[data-key]"));
  const pocket = bench.querySelector(".pocket");
  const groupRow = bench.querySelector("[data-groups]");
  const pocketList = bench.querySelector("[data-pocket]");
  const panels = {};
  bench.querySelectorAll("[data-panel]").forEach(function (panel) {
    panels[panel.dataset.panel] = panel;
  });

  const allShortcuts = apps.flatMap(function (app) {
    return app.shortcuts;
  });

  // The ones that aren't on the keyboard too, which phones can pin.
  const everyShortcut = new Set(allShortcuts.concat(apps.flatMap(function (app) {
    return app.groups.flatMap(function (group) {
      return group.shortcuts;
    });
  })));

  // Finds the physical key for a label, so "|" is the \ key.
  const keyIds = {};
  keys.forEach(function (key) {
    keyIds[key.dataset.key] = key.dataset.key;
    if (key.dataset.shift) keyIds[key.dataset.shift] = key.dataset.key;
  });

  function idFor(label) {
    return keyIds[label.toLowerCase()];
  }

  // `layer` is null when every shortcut shows at once, and `key` is empty until one is chosen. `group` is for
  // phones: the name of a group, PINNED, or empty for all of them.
  const PINNED = "Pinned";
  const state = { app: null, layer: null, key: "", group: "", words: [], sheet: loadSheet() };

  function loadSheet() {
    try {
      const saved = JSON.parse(localStorage.getItem("sheet")) || [];
      return Array.from(everyShortcut).filter(function (shortcut) {
        return saved.includes(shortcut.id);
      }).sort(function (a, b) {
        return saved.indexOf(a.id) - saved.indexOf(b.id);
      });
    } catch (error) {
      return [];
    }
  }

  function saveSheet() {
    try {
      localStorage.setItem("sheet", JSON.stringify(state.sheet.map(function (shortcut) {
        return shortcut.id;
      })));
    } catch (error) {
      // Storage is blocked: the sheet lasts until the page closes.
    }
  }

  // ["Ctrl", "Space", "g"] is pressed as Ctrl+Space, then g.
  function steps(press) {
    const groups = [[]];
    press.forEach(function (label) {
      groups[groups.length - 1].push(label);
      if (!MODIFIERS.includes(label)) groups.push([]);
    });
    return groups.filter(function (group) {
      return group.length;
    }).map(function (group) {
      return group.join("+");
    });
  }

  function howToPress(layer) {
    if (!layer) return "Press a lit key on its own.";
    const labels = layer.split(" ");
    const parts = steps(labels);
    if (!MODIFIERS.includes(labels[labels.length - 1])) {
      return "Press " + parts.join(", then ") + ", then a lit key.";
    }
    const held = parts.pop();
    return (parts.length ? "Press " + parts.join(", then ") + ", then hold " : "Hold ") + held + " and press a lit key.";
  }

  function matches(shortcut) {
    const text = [shortcut.app.name, shortcut.press.join(" "), shortcut.does].join(" ").toLowerCase();
    return state.words.every(function (word) {
      return text.includes(word);
    });
  }

  function isShown(shortcut) {
    if (state.words.length) return matches(shortcut);
    return state.layer === null || shortcut.layer === state.layer;
  }

  // Keys that lead to another layer from here, such as Space on the Ctrl layer.
  function findDoors() {
    const doors = {};
    if (state.words.length || state.layer === null) return doors;
    const start = state.layer ? state.layer + " " : "";
    state.app.layers.forEach(function (layer) {
      const rest = layer.name.startsWith(start) ? layer.name.slice(start.length) : "";
      if (rest && !rest.includes(" ")) doors[idFor(rest)] = layer;
    });
    return doors;
  }

  // State changes

  // An app always opens on "Everything".
  function openApp(app) {
    state.app = app;
    state.group = "";
    openLayer(null);
  }

  // "/#app=rex&group=Panes" is how the phone search opens a shortcut from any page.
  function openLink() {
    const link = new URLSearchParams(window.location.hash.slice(1));
    const app = apps.find((one) => one.id === link.get("app"));
    if (!app) return false;
    openApp(app);
    if (app.groups.some((group) => group.name === link.get("group"))) state.group = link.get("group");
    return true;
  }

  // Keeps the selected key if it does something in the new layer. "Everything" starts with
  // no key, so the full list comes first.
  function openLayer(layer) {
    state.layer = layer;
    if (layer === null) {
      state.key = "";
      return;
    }
    const shown = state.app.shortcuts.filter(isShown);
    const stays = shown.some(function (shortcut) {
      return shortcut.keys.includes(state.key);
    });
    if (!stays) state.key = shown[0].key;
  }

  function clearSearch() {
    search.value = "";
    state.words = [];
  }

  function goTo(shortcut) {
    clearSearch();
    state.app = shortcut.app;
    state.layer = shortcut.layer;
    state.key = shortcut.key;
    render();
    keys.find(function (item) {
      return item.dataset.key === state.key;
    }).focus();
  }

  function togglePin(shortcut) {
    state.sheet = state.sheet.includes(shortcut)
      ? state.sheet.filter(function (item) {
        return item !== shortcut;
      })
      : state.sheet.concat(shortcut);
    saveSheet();
    render();
  }

  // Drawing

  function build(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function buildButton(className, text, focusId, onClick) {
    const button = build("button", className, text);
    button.type = "button";
    button.dataset.focus = focusId;
    button.addEventListener("click", onClick);
    return button;
  }

  function buildHeading(text) {
    const heading = build("h2", "", text);
    heading.tabIndex = -1;
    return heading;
  }

  // An app's name, with a small blank key in its colour.
  function buildAppName(app) {
    const name = build("span", "bench-app-name");
    const swatch = build("span", "swatch-key");
    swatch.dataset.tone = app.colour;
    swatch.setAttribute("aria-hidden", "true");
    name.append(swatch, app.name);
    return name;
  }

  // options.link: the name jumps to the shortcut and says which app it is from
  // options.pin: adds a Pin or Unpin button
  function buildLine(shortcut, options) {
    const line = build("div", "bench-line");

    if (options.link && shortcut.key) {
      const name = buildButton("bench-name", shortcut.does + " ", "go " + shortcut.id, function () {
        goTo(shortcut);
      });
      name.appendChild(buildAppName(shortcut.app));
      line.appendChild(name);
    } else {
      const name = build("span", "bench-name", shortcut.does + " ");
      if (options.link) name.appendChild(buildAppName(shortcut.app));
      line.appendChild(name);
    }

    const end = build("span", "bench-line-end");
    end.appendChild(Shortcuts.draw(shortcut));
    line.appendChild(end);

    if (options.pin) {
      const label = state.sheet.includes(shortcut) ? "Unpin" : "Pin";
      const pin = buildButton("bench-btn", label, "pin " + shortcut.id, function () {
        togglePin(shortcut);
      });
      pin.setAttribute("aria-label", label + " " + shortcut.does);
      end.appendChild(pin);
    }
    return line;
  }

  function buildLines(shortcuts, options) {
    return shortcuts.map(function (shortcut) {
      return buildLine(shortcut, options);
    });
  }

  function drawApps() {
    bench.dataset.tone = state.app.colour;
    appButtons.forEach(function (button, index) {
      const app = apps[index];
      button.setAttribute("aria-pressed", String(app === state.app));
      if (app === state.app && phone.query.matches) phone.reveal(button);
      button.querySelector("[data-count]").textContent = state.words.length
        ? app.shortcuts.filter(matches).length
        : app.shortcuts.length;
    });
  }

  function drawIntro(shown, freeKeys, plainKeys) {
    title.textContent = state.app.name;
    more.textContent = state.app.name + " in the cheatsheet";
    more.href = more.dataset.more + "#" + state.app.anchor;

    if (state.words.length) {
      hint.textContent = (shown.length || "None") + " of its shortcuts match" + (shown.length === 1 ? "es" : "") + " your search.";
    } else if (state.layer === null) {
      hint.textContent = "Press a lit key to see what it does here and in the other apps, or scroll down for the list.";
    } else {
      hint.textContent = howToPress(state.layer) + " " + freeKeys + " of " + plainKeys + " keys are free here.";
    }

    const layers = [{ name: null, count: state.app.shortcuts.length }].concat(state.app.layers);
    layerRow.replaceChildren.apply(layerRow, layers.map(function (layer) {
      const label = layer.name === null ? "Everything" : layer.name || "Single keys";
      const chip = buildButton("bench-chip", label, "layer " + layer.name, function () {
        clearSearch();
        openLayer(layer.name);
        render();
      });
      chip.appendChild(build("span", "bench-count", layer.count));
      chip.setAttribute("aria-pressed", String(!state.words.length && layer.name === state.layer));
      return chip;
    }));
  }

  function drawKeys(shown, doors) {
    const held = state.words.length || !state.layer ? [] : state.layer.split(" ").map(idFor);
    let canTab = null;

    keys.forEach(function (key) {
      const id = key.dataset.key;
      const here = shown.filter(function (shortcut) {
        return shortcut.keys.includes(id);
      });
      const door = doors[id];
      const isLit = here.length > 0;
      const isOn = isLit || Boolean(door);
      const does = isLit ? here[0].does : door ? door.count + " more" : "";

      key.classList.toggle("is-lit", isLit);
      key.classList.toggle("is-door", !isLit && Boolean(door));
      key.classList.toggle("is-down", !isOn && held.includes(id));
      key.classList.toggle("is-chosen", isLit && id === state.key);
      key.querySelector(".key-more").textContent = here.length > 1 ? "+" + (here.length - 1) : isLit && door ? "›" : "";
      key.querySelector(".key-does").textContent = does;

      key.disabled = !isOn;
      key.tabIndex = -1;
      if (isOn) {
        key.setAttribute("aria-label", id + ", " + does);
        key.removeAttribute("aria-hidden");
        if (!canTab || id === state.key) canTab = key;
      } else {
        key.removeAttribute("aria-label");
        key.setAttribute("aria-hidden", "true");
      }
    });

    if (canTab) canTab.tabIndex = 0;
  }

  function drawResults(query) {
    const found = allShortcuts.filter(matches);
    const guides = window.searchGuides
      ? window.searchGuides(query).filter(function (page) {
        return page.body;
      }).slice(0, 4)
      : [];

    let heading = found.length + (found.length === 1 ? " shortcut" : " shortcuts");
    if (found.length > RESULT_LIMIT) heading += ", first " + RESULT_LIMIT + " shown";
    if (!found.length) {
      heading = guides.length ? "No shortcuts match" : "Nothing matches. Try a shorter word, or a key like “Ctrl”.";
    }

    const list = build("div", "bench-columns");
    list.append.apply(list, buildLines(found.slice(0, RESULT_LIMIT), { link: true, pin: true }));
    panels.results.replaceChildren(buildHeading(heading), list);

    if (guides.length) {
      const guideList = build("div", "bench-columns");
      guides.forEach(function (page) {
        const link = build("a", "bench-guide", page.title);
        link.href = page.href;
        guideList.appendChild(link);
      });
      panels.results.append(build("h3", "", "Guides"), guideList);
    }
  }

  // Every shortcut in view, for "Everything", where one key can hold several.
  function drawList(shown) {
    const isEverything = state.layer === null;
    const list = build("div", "bench-all-shortcuts");
    list.append.apply(list, buildLines(state.app.layers.flatMap(function (layer) {
      return shown.filter(function (shortcut) {
        return shortcut.layer === layer.name;
      });
    }), { pin: true }));

    panels.list.replaceChildren(list);
    if (isEverything) panels.list.prepend(buildHeading(shown.length + " shortcuts in " + state.app.name));
    panels.list.classList.toggle("is-open", isEverything);

    // A chosen key's own panels go above the list.
    const isBelow = isEverything && state.key !== "";
    panels.list.classList.toggle("is-below", isBelow);
    if (isBelow !== (panels.sheet.nextElementSibling === panels.list)) {
      if (isBelow) panels.sheet.after(panels.list);
      else panels.key.before(panels.list);
    }
  }

  function drawKeyPanels() {
    const usesKey = function (shortcut) {
      return shortcut.keys.includes(state.key);
    };
    const name = state.key.length === 1 ? state.key.toUpperCase() : state.key[0].toUpperCase() + state.key.slice(1);
    const elsewhere = allShortcuts.filter(function (shortcut) {
      return shortcut.app !== state.app && usesKey(shortcut);
    });

    panels.key.replaceChildren(
      buildHeading(name + " in " + state.app.name),
      ...buildLines(state.app.shortcuts.filter(usesKey), { pin: true })
    );
    panels.others.replaceChildren(
      buildHeading(name + (elsewhere.length ? " in the other apps" : " is free in the other apps")),
      ...buildLines(elsewhere, { link: true })
    );
  }

  function drawSheet() {
    const head = build("div", "bench-sheet-head");
    head.appendChild(buildHeading("My sheet"));
    panels.sheet.replaceChildren(head);

    if (!state.sheet.length) {
      panels.sheet.appendChild(build("p", "", "Pin a shortcut to keep it here, whichever app you’re looking at. Your sheet is saved in this browser."));
      return;
    }

    const copy = buildButton("bench-btn", "Copy as Markdown", "copy", function () {
      copySheet(copy);
    });
    head.appendChild(copy);
    panels.sheet.append.apply(panels.sheet, buildLines(state.sheet, { link: true, pin: true }));
  }

  let resetCopy;
  function copySheet(button) {
    const rows = state.sheet.map(function (shortcut) {
      const cells = [shortcut.app.name, shortcut.text || steps(shortcut.press).join(", then "), shortcut.does];
      return "| " + cells.map(function (cell) {
        return cell.replaceAll("|", "\\|");
      }).join(" | ") + " |";
    });
    const markdown = ["| App | Keys | What it does |", "| --- | --- | --- |"].concat(rows).join("\n") + "\n";

    function say(message) {
      button.textContent = message;
      clearTimeout(resetCopy);
      resetCopy = setTimeout(function () {
        button.textContent = "Copy as Markdown";
      }, 2000);
    }

    if (!navigator.clipboard) {
      say("Can't copy");
      return;
    }
    navigator.clipboard.writeText(markdown).then(function () {
      say("Copied");
    }, function () {
      say("Can't copy");
    });
  }

  // Phones: every shortcut in the cheatsheet as a list, with a row of groups to narrow it down. Tapping one
  // pins it, and the pinned ones get their own group.
  function drawPocket() {
    const { groups } = state.app;
    const pinned = groups.flatMap((group) => group.shortcuts).filter((shortcut) => state.sheet.includes(shortcut));

    const names = ["", ...(pinned.length || state.group === PINNED ? [PINNED] : []), ...(groups.length > 1 ? groups.map((group) => group.name) : [])];
    groupRow.replaceChildren(...names.map(function (name) {
      const label = name === PINNED ? PINNED + " " + pinned.length : name || "All";
      const chip = buildButton("chip", label, "group " + name, function () {
        state.group = name;
        render();
        backToTop();
      });
      chip.setAttribute("aria-pressed", String(name === state.group));
      return chip;
    }));
    groupRow.hidden = names.length === 1;
    if (!groupRow.hidden) phone.reveal(groupRow.querySelector("[aria-pressed=true]"));

    const shown = state.group === PINNED
      ? [{ name: PINNED, shortcuts: pinned }]
      : groups.filter((group) => !state.group || group.name === state.group);
    pocketList.replaceChildren(...shown.flatMap(function (group) {
      const rows = group.shortcuts.map(function (shortcut) {
        const row = buildButton("list-row", "", "pin " + shortcut.id, function () {
          togglePin(shortcut);
        });
        row.setAttribute("aria-pressed", String(state.sheet.includes(shortcut)));
        row.append(build("span", "", shortcut.does), Shortcuts.draw(shortcut));
        return row;
      });
      return [buildHeading(group.name), ...rows];
    }));
    if (state.group === PINNED && !pinned.length) pocketList.append(build("p", "", "Nothing is pinned in " + state.app.name + " now."));
  }

  // A new list starts at its first row, not wherever the last one was scrolled to.
  function backToTop() {
    if (pocket.getBoundingClientRect().top < 0) pocket.scrollIntoView();
  }

  // Drawing replaces buttons, so put the focus back on the same one, or on whatever took
  // its place.
  function keepFocus(draw) {
    const active = document.activeElement;
    const area = active && active.dataset.focus ? active.closest("[data-panel], [data-layers], [data-groups], [data-pocket]") : null;
    const findAll = function () {
      return Array.from(area.querySelectorAll("[data-focus]"));
    };
    const index = area ? findAll().indexOf(active) : -1;

    draw();
    if (!area) return;

    const buttons = findAll();
    const target = buttons.find(function (button) {
      return button.dataset.focus === active.dataset.focus;
    }) || buttons[Math.min(index, buttons.length - 1)] || area.querySelector("h2");
    if (target) target.focus({ preventScroll: true });
  }

  function render() {
    keepFocus(function () {
      if (phone.query.matches) {
        drawApps();
        drawPocket();
        return;
      }

      const isSearching = state.words.length > 0;
      const shown = state.app.shortcuts.filter(isShown);
      const doors = findDoors();
      const plain = keys.filter(function (key) {
        return !key.classList.contains("key--mod");
      });

      drawApps();
      drawKeys(shown, doors);
      drawIntro(shown, plain.filter(function (key) {
        return key.disabled;
      }).length, plain.length);

      panels.results.hidden = !isSearching;
      panels.list.hidden = isSearching;
      panels.key.hidden = isSearching || !state.key;
      panels.others.hidden = isSearching || !state.key;
      if (isSearching) {
        drawResults(search.value.trim());
      } else {
        drawList(shown);
        if (state.key) drawKeyPanels();
      }
      drawSheet();
    });
  }

  // Phones: the guides or the shortcuts, whichever the address asks for.
  const viewTabs = Array.from(document.querySelectorAll("[data-view-tab]"));
  function showView() {
    window.chooseView();
    viewTabs.forEach(function (tab) {
      if (tab.dataset.viewTab === document.documentElement.dataset.view) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    render();
  }

  // Events

  // Switching doesn't load the page again, and Back returns to the other one.
  viewTabs.forEach(function (tab) {
    tab.addEventListener("click", function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      const url = tab.getAttribute("href");
      if (window.location.pathname + window.location.hash !== url) window.history.pushState(null, "", url);
      showView();
      window.scrollTo(0, 0);
    });
  });

  appButtons.forEach(function (button, index) {
    button.addEventListener("click", function () {
      openApp(apps[index]);
      render();
      if (phone.query.matches) backToTop();
    });
  });

  search.addEventListener("input", function () {
    state.words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    render();
  });

  function choose(key) {
    if (key.classList.contains("is-lit")) state.key = key.dataset.key;
  }

  function focusKey(key) {
    keys.forEach(function (other) {
      other.tabIndex = other === key ? 0 : -1;
    });
    key.focus({ preventScroll: true });
  }

  window.listenForKeys(
    keyArea,
    function press(key) {
      const door = findDoors()[key.dataset.key];
      choose(key);
      if (door) openLayer(door.name);
      render();
      focusKey(keys.find(function (item) {
        return item.dataset.key === (door ? state.key : key.dataset.key);
      }));
    },
    function move(key) {
      choose(key);
      render();
      focusKey(key);
    }
  );

  window.addEventListener("hashchange", function () {
    const isLink = openLink();
    if (isLink) clearSearch();
    showView();
    if (isLink && phone.query.matches) backToTop();
  });

  // Phones search from the bottom bar, so the header's search doesn't carry over.
  phone.query.addEventListener("change", function () {
    clearSearch();
    render();
  });

  if (!openLink()) openApp(apps[0]);
  showView();
})();
