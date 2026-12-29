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
  // reaches one. Also used by the home page keyboard in workbench.js.
  window.listenForKeys = function (keyArea, press, move) {
    keyArea.addEventListener("click", function (event) {
      const key = event.target.closest("[data-key]");
      if (key && !key.disabled) press(key);
    });

    keyArea.addEventListener("keydown", function (event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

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
