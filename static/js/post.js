// Small upgrades for guides: collapsed contents on narrow screens, and keycaps in
// shortcut tables.
(function () {
  const contents = document.querySelector("[data-toc]");
  if (contents && window.matchMedia("(max-width: 960px)").matches) {
    contents.open = false;
  }

  // "Ctrl+space=>g or Ctrl+g" becomes [Ctrl+space] [g] or [Ctrl+g].
  function toKeycaps(cell) {
    const parts = cell.textContent.trim().split(/ (or|\/) /);
    cell.textContent = "";

    parts.forEach(function (part, index) {
      if (index % 2) {
        const or = document.createElement("span");
        or.className = "or";
        or.textContent = "or";
        cell.appendChild(or);
        return;
      }

      const caps = document.createElement("span");
      caps.className = "caps";
      part.split("=>").forEach(function (step) {
        const cap = document.createElement("kbd");
        cap.className = "cap";
        // Long combos wrap on phones; let them break after a plus or slash, not inside a word.
        step.trim().split(/(?<=[+/])/).forEach(function (piece, position) {
          if (position) cap.appendChild(document.createElement("wbr"));
          cap.append(piece);
        });
        caps.appendChild(cap);
      });
      cell.appendChild(caps);
    });
  }

  document.querySelectorAll(".content table").forEach(function (table) {
    const heading = table.querySelector("th");
    if (!heading || heading.textContent.trim() !== "Command") return;

    table.classList.add("shortcut-table");
    table.querySelectorAll("tbody td:first-child").forEach(toKeycaps);
  });
})();
