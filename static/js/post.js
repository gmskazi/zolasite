// Small upgrades for guides: contents that collapse on narrow screens and show where you
// are, and keycaps in shortcut tables.
(function () {
  const contents = document.querySelector("[data-toc]");
  if (contents && window.matchMedia("(max-width: 960px)").matches) {
    contents.open = false;
  }

  // Marks the section being read under "On this page".
  function followSections() {
    const entries = [];
    contents.querySelectorAll("a").forEach(function (link) {
      const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
      const nested = link.closest("ul ul");
      const parent = nested ? nested.previousElementSibling : null;
      if (heading) entries.push({ link: link, heading: heading, parent: parent });
    });
    if (!entries.length) return;

    const root = document.documentElement;
    const gap = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    let current = null;
    let waiting = false;

    function top(entry) {
      return entry.heading.getBoundingClientRect().top;
    }

    function find() {
      const height = window.innerHeight;
      const end = root.scrollHeight - height;
      const left = end - window.scrollY;

      // A section that was just jumped to wins, even if it's too near the end of the page
      // to reach the top of the screen.
      const target = entries.find(function (entry) {
        return entry.link.hash === window.location.hash;
      });
      if (target) {
        const y = top(target);
        if (Math.abs(y - gap) < 4 || (left < 2 && y >= 0 && y < height)) return target;
      }

      // A heading counts once it's in the top third of the screen. That line slides to the
      // bottom over the last screenful, so the last sections get their turn too.
      const reach = Math.min(height, end);
      const slide = reach > 0 ? Math.max(0, 1 - left / reach) : 0;
      const line = height * (1 + 2 * slide) / 3;

      let section = null;
      let child = null;
      entries.forEach(function (entry) {
        if (top(entry) > line) return;
        if (!entry.parent) {
          section = entry;
          child = null;
        } else if (section && entry.parent === section.link) {
          child = entry;
        }
      });

      // On wide screens a section's own headings can sit side by side, where neither is "the"
      // current one.
      if (child) {
        const tops = entries.filter(function (entry) {
          return entry.parent === section.link;
        }).map(top);
        const stacked = tops.every(function (y, index) {
          return !index || y > tops[index - 1];
        });
        if (!stacked) child = null;
      }
      return child || section;
    }

    function mark() {
      waiting = false;
      const next = find();
      if (next === current) return;
      if (current) current.link.removeAttribute("aria-current");
      current = next;
      if (!current) return;
      current.link.setAttribute("aria-current", "location");

      // A long list scrolls on its own, so keep the marked link in view.
      const list = contents.getBoundingClientRect();
      const row = current.link.getBoundingClientRect();
      if (row.top < list.top + gap) contents.scrollTop -= list.top + gap - row.top;
      if (row.bottom > list.bottom - gap) contents.scrollTop += row.bottom - list.bottom + gap;
    }

    function queue() {
      if (waiting) return;
      waiting = true;
      window.requestAnimationFrame(mark);
    }

    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    window.addEventListener("hashchange", queue);
    // Opening an answer or loading an image moves everything below it.
    new ResizeObserver(queue).observe(document.querySelector(".content"));
    queue();
  }

  if (contents) followSections();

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
