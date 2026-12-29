// The shortcuts from data/shortcuts.toml, as templates/index.html writes them. The home page and the phone
// search both read them here.
//
//   const apps = Shortcuts.read(json);
//   apps[0].shortcuts   the ones on the big keyboard
//   apps[0].groups      every one in the cheatsheet, as { name, shortcuts }, or none if the page leaves them out
//   Shortcuts.find(apps, "split pane")
(function (root) {
  "use strict";

  // Goes between two ways to press the same thing.
  const OR = Symbol("or");
  const NAMES = {
    alt: "Opt", cmd: "Cmd", ctrl: "Ctrl", down: "Down", end: "End", enter: "Return", esc: "Esc", home: "Home", option: "Opt", shift: "Shift",
    space: "Space", up: "Up",
  };

  // One keycap for each key, from the way the cheatsheet writes them: "alt-home / alt-end", "space+fb".
  function capsOf(keys) {
    return keys.split(/ \/ | or /).flatMap(function (choice, index) {
      const caps = choice.split(/\s*=>\s*/).flatMap(function (step) {
        const plus = /.\+$/.test(step);
        const labels = (plus ? step.slice(0, -1) : step).split(/(?<=.)\+|(?<=\b(?:alt|ctrl|shift|cmd))-/i).filter(Boolean);
        return plus ? labels.concat("+") : labels;
      }).map(function (label) {
        return NAMES[label.toLowerCase()] || label;
      });
      // LazyVim's menus open with Space, then one letter at a time.
      const keys = caps[0] === "Space" ? caps.flatMap((cap, at) => (at ? Array.from(cap) : [cap])) : caps;
      return index ? [OR].concat(keys) : keys;
    });
  }

  function read(json) {
    const apps = JSON.parse(json);
    apps.forEach(function (app) {
      const counts = new Map();
      const onKeyboard = new Map();
      app.shortcuts.forEach(function (shortcut) {
        shortcut.app = app;
        shortcut.keys = [shortcut.key].concat(shortcut.also || []);
        shortcut.caps = shortcut.press;
        // A layer is everything pressed before the last key: "Ctrl Space" for Ctrl+Space, then g.
        // The empty layer holds single keys.
        shortcut.layer = shortcut.press.slice(0, -1).join(" ");
        shortcut.id = [app.id, shortcut.press.join(" "), shortcut.does].join("|");
        counts.set(shortcut.layer, (counts.get(shortcut.layer) || 0) + 1);
        onKeyboard.set(shortcut.press.join("+") + "|" + shortcut.does, shortcut);
      });
      app.layers = Array.from(counts, function (entry) {
        return { name: entry[0], count: entry[1] };
      }).sort(function (a, b) {
        return b.count - a.count;
      });
      app.groups = (app.groups || []).map(function (group) {
        return {
          name: group.name,
          shortcuts: group.rows.map(function (row) {
            return onKeyboard.get(row.press + "|" + row.does)
              || { app: app, id: [app.id, row.press, row.does].join("|"), text: row.press, caps: capsOf(row.press), does: row.does };
          }),
        };
      });
    });
    return apps;
  }

  // Every shortcut that has all of the words, app by app, with the group it's in.
  function find(apps, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return apps.map(function (app) {
      const found = app.groups.flatMap(function (group) {
        return group.shortcuts.filter(function (shortcut) {
          const text = [app.name, shortcut.text || shortcut.press.join(" "), shortcut.does].join(" ").toLowerCase();
          return words.every((word) => text.includes(word));
        }).map((shortcut) => ({ shortcut: shortcut, group: group.name }));
      });
      return { app: app, found: found };
    }).filter((one) => one.found.length);
  }

  // The keycaps, as an element.
  function draw(shortcut) {
    const caps = document.createElement("span");
    caps.className = "caps";
    shortcut.caps.forEach(function (label) {
      const cap = document.createElement(label === OR ? "span" : "kbd");
      cap.className = label === OR ? "or" : "cap";
      cap.textContent = label === OR ? "or" : label;
      caps.append(cap);
    });
    return caps;
  }

  root.Shortcuts = { OR: OR, capsOf: capsOf, read: read, find: find, draw: draw };
})(typeof globalThis === "undefined" ? window : globalThis);
