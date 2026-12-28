// Runs the shortcut keyboards. Markup comes from templates/macros/keyboard.html,
// which has already drawn the first app.
(function () {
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

  function setUp(board) {
    const apps = JSON.parse(board.querySelector("[data-shortcuts]").textContent);
    const tabs = board.querySelectorAll("[data-app]");
    const lists = board.querySelectorAll("[data-list]");
    const keyArea = board.querySelector("[data-keys]");
    const keys = Array.from(keyArea.querySelectorAll("[data-key]"));
    const readout = board.querySelector("[data-readout]");
    let app = apps[0];
    let current = app.start;

    function shortcutsFor(id) {
      return app.shortcuts.filter(function (shortcut) {
        return shortcut.key === id || (shortcut.also || []).includes(id);
      });
    }

    function render() {
      const shown = shortcutsFor(current);
      const held = shown[0].press.map(function (label) {
        return label.toLowerCase();
      });

      keys.forEach(function (key) {
        const id = key.dataset.key;
        const isLit = shortcutsFor(id).length > 0;
        const isCurrent = id === current;
        const isHeld = key.classList.contains("key--mod") && held.includes(id);

        key.classList.toggle("is-lit", isLit);
        key.classList.toggle("is-down", isCurrent || isHeld);
        key.disabled = !isLit;
        key.tabIndex = isCurrent ? 0 : -1;
        if (isLit) {
          key.setAttribute("aria-label", id);
          key.removeAttribute("aria-hidden");
        } else {
          key.removeAttribute("aria-label");
          key.setAttribute("aria-hidden", "true");
        }
      });

      readout.replaceChildren.apply(readout, shown.map(buildRow));
    }

    function press(key) {
      current = key.dataset.key;
      render();
      key.focus({ preventScroll: true });
    }

    function litKeys(row) {
      return Array.from(row.querySelectorAll("[data-key]:not(:disabled)"));
    }

    function centre(key) {
      const box = key.getBoundingClientRect();
      return box.left + box.width / 2;
    }

    // Left and right walk through the lit keys; up and down go to the nearest one in the
    // next row that has any.
    function neighbour(from, arrow) {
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

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        app = apps[Number(tab.dataset.app)];
        current = app.start;
        tabs.forEach(function (other) {
          other.setAttribute("aria-pressed", String(other === tab));
        });
        lists.forEach(function (list) {
          list.hidden = list.dataset.list !== tab.dataset.app;
        });
        render();
      });
    });

    keyArea.addEventListener("click", function (event) {
      const key = event.target.closest("[data-key]");
      if (key && !key.disabled) press(key);
    });

    keyArea.addEventListener("keydown", function (event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      let target;
      if (event.key.startsWith("Arrow")) {
        target = neighbour(document.activeElement, event.key);
      } else {
        target = keys.find(function (key) {
          return key.dataset.shift === event.key || key.dataset.key === event.key.toLowerCase();
        });
        // Tab, Enter and Space keep their usual job on a focused key.
        if (target && target.classList.contains("key--mod")) return;
      }

      if (target && !target.disabled) {
        event.preventDefault();
        press(target);
      }
    });
  }

  document.querySelectorAll("[data-keyboard]").forEach(setUp);
})();
