(function () {
  function litKeys(area) {
    return Array.from(area.querySelectorAll("[data-key]:not(:disabled)"));
  }

  function centre(key) {
    const box = key.getBoundingClientRect();
    return box.left + box.width / 2;
  }

  // Left and right walk through the lit keys; up and down go to the nearest one in the
  // next row that has any.
  function neighbour(keyArea, from, arrow) {
    if (arrow === "ArrowLeft" || arrow === "ArrowRight") {
      const lit = litKeys(keyArea);
      return lit[lit.indexOf(from) + (arrow === "ArrowRight" ? 1 : -1)];
    }

    const sibling = arrow === "ArrowDown" ? "nextElementSibling" : "previousElementSibling";
    let row = from.parentElement[sibling];
    while (row && !litKeys(row).length) row = row[sibling];
    if (!row) return undefined;

    return litKeys(row).reduce(function (best, key) {
      return Math.abs(centre(key) - centre(from)) < Math.abs(centre(best) - centre(from)) ? key : best;
    });
  }

  // Calls press(key) when a lit key is clicked or typed, and move(key) when an arrow key
  // reaches one. Also used by the big keyboards in workbench.js and board.js. isPaused says when to leave the
  // keys to something else.
  window.listenForKeys = function (keyArea, press, move, isPaused = () => false) {
    keyArea.addEventListener("click", function (event) {
      if (isPaused()) return;
      const key = event.target.closest("[data-key]");
      if (key && !key.disabled) press(key);
    });

    keyArea.addEventListener("keydown", function (event) {
      if (isPaused() || event.metaKey || event.ctrlKey || event.altKey) return;

      const isArrow = event.key.startsWith("Arrow");
      let target;
      if (isArrow) {
        target = neighbour(keyArea, document.activeElement, event.key);
      } else {
        target = Array.from(keyArea.querySelectorAll("[data-key]")).find(function (key) {
          return key.dataset.shift === event.key || key.dataset.key === event.key.toLowerCase();
        });
        // Tab, Enter and Space keep their usual job on a focused key.
        if (target && target.classList.contains("key--mod")) return;
      }

      if (target && !target.disabled) {
        event.preventDefault();
        (isArrow ? move : press)(target);
      }
    });
  };

  // The big keyboard, on the home page and in the cheatsheet, once templates/components/key_rows.html has drawn it.
  window.bigKeyboard = function (keyArea) {
    const keys = Array.from(keyArea.querySelectorAll("[data-key]"));

    // The key that makes each shifted character, so "|" is the \ key.
    const shifted = {};
    keys.forEach(function (key) {
      if (key.dataset.shift) shifted[key.dataset.shift] = key.dataset.key;
    });

    function idFor(label) {
      return shifted[label] || label.toLowerCase();
    }

    // Keys that lead to another layer of an app from this one, such as Space on the Ctrl layer.
    function doorsFrom(app, layer) {
      const doors = {};
      if (layer === null) return doors;
      const start = layer ? layer + " " : "";
      app.layers.forEach(function (one) {
        const rest = one.name.startsWith(start) ? one.name.slice(start.length) : "";
        if (rest && !rest.includes(" ")) doors[idFor(rest)] = one;
      });
      return doors;
    }

    // shown:   the shortcuts to print on their keys
    // doors:   from doorsFrom
    // held:    the keys pressed before the lit ones
    // chosen:  the key that's been looked up
    // isKnown: says whether a shortcut gets a tick
    function draw({ shown, doors = {}, held = [], chosen = "", isKnown = () => false }) {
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
        const hasTick = isLit && here.every(isKnown);

        key.classList.toggle("is-lit", isLit);
        key.classList.toggle("is-door", !isLit && Boolean(door));
        key.classList.toggle("is-down", !isOn && held.includes(id));
        key.classList.toggle("is-chosen", isLit && id === chosen);
        key.classList.toggle("is-known", hasTick);
        key.querySelector(".key-more").textContent = here.length > 1 ? "+" + (here.length - 1) : isLit && door ? "›" : "";
        key.querySelector(".key-does").textContent = does;

        key.disabled = !isOn;
        key.tabIndex = -1;
        if (isOn) {
          key.setAttribute("aria-label", id + ", " + does + (hasTick ? ", known" : ""));
          key.removeAttribute("aria-hidden");
          if (!canTab || id === chosen) canTab = key;
        } else {
          key.removeAttribute("aria-label");
          key.setAttribute("aria-hidden", "true");
        }
      });

      if (canTab) canTab.tabIndex = 0;
    }

    function focus(id) {
      const target = keys.find((key) => key.dataset.key === id);
      keys.forEach(function (key) {
        key.tabIndex = key === target ? 0 : -1;
      });
      target.focus({ preventScroll: true });
    }

    return { keys: keys, shifted: shifted, idFor: idFor, doorsFrom: doorsFrom, draw: draw, focus: focus };
  };

  function buildRow(shortcut) {
    const row = document.createElement("p");
    row.className = "readout-row";

    const text = document.createElement("span");
    text.textContent = shortcut.does;

    const caps = document.createElement("span");
    caps.className = "caps";
    shortcut.press.forEach(function (label) {
      const cap = document.createElement("kbd");
      cap.className = "cap";
      cap.textContent = label;
      caps.appendChild(cap);
    });

    row.append(text, caps);
    return row;
  }

  // The small keyboard beside a post title. templates/components/keyboard.html has already
  // drawn it, lit and with its first key pressed.
  function setUp(board) {
    const app = JSON.parse(board.querySelector("[data-keyboard-app]").textContent);
    const keyArea = board.querySelector("[data-keys]");
    const readout = board.querySelector("[data-readout]");

    function press(pressed) {
      const shown = app.shortcuts.filter(function (shortcut) {
        return shortcut.key === pressed.dataset.key || (shortcut.also || []).includes(pressed.dataset.key);
      });
      const held = shown[0].press.map(function (label) {
        return label.toLowerCase();
      });

      keyArea.querySelectorAll("[data-key]").forEach(function (key) {
        const isHeld = key.classList.contains("key--mod") && held.includes(key.dataset.key);
        key.classList.toggle("is-down", key === pressed || isHeld);
        key.tabIndex = key === pressed ? 0 : -1;
      });

      readout.replaceChildren.apply(readout, shown.map(buildRow));
      pressed.focus({ preventScroll: true });
    }

    window.listenForKeys(keyArea, press, press);
  }

  document.querySelectorAll("[data-keyboard]").forEach(setUp);
})();
