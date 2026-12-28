// Small upgrades for guides: contents that collapse on narrow screens and show where you are, the bar that
// takes over from them on phones, and keycaps and labels in tables.
(function () {
  const phone = window.phone.query;
  const contents = document.querySelector("[data-toc]");
  const bar = document.querySelector("[data-reading]");

  // On phones the list opens from the bar, so it's never folded up.
  function fold() {
    contents.open = phone.matches || !window.matchMedia("(max-width: 960px)").matches;
  }
  if (contents) {
    fold();
    phone.addEventListener("change", fold);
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

    const moved = bar ? readingBar(entries) : function () {};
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
      moved(current);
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
    moved(null);
    queue();
  }

  // The bar at the bottom of a phone: the section you're in, the ones either side, and the whole list. Gives a
  // function to call with the entry being read, or null above the first one.
  function readingBar(entries) {
    const sections = entries.filter((entry) => !entry.parent);
    const sheet = contents.parentElement;
    const veil = document.querySelector("[data-veil]");
    const where = bar.querySelector("[data-where]");
    let at = -1;
    bar.hidden = false;

    function toggle(open) {
      sheet.classList.toggle("is-open", open);
      veil.hidden = !open;
      where.setAttribute("aria-expanded", String(open));
      if (!open) return;
      const here = contents.querySelector("[aria-current]");
      (here || contents.querySelector("a")).focus({ preventScroll: true });
      contents.scrollTop = here ? here.offsetTop - contents.clientHeight / 2 : 0;
    }

    where.addEventListener("click", function () {
      toggle(!sheet.classList.contains("is-open"));
    });
    veil.addEventListener("click", function () {
      toggle(false);
    });
    contents.addEventListener("click", function (event) {
      if (event.target.closest("a")) toggle(false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !sheet.classList.contains("is-open")) return;
      toggle(false);
      where.focus();
    });
    sheet.addEventListener("focusout", function (event) {
      if (event.relatedTarget && !sheet.contains(event.relatedTarget) && !bar.contains(event.relatedTarget)) toggle(false);
    });

    // The address follows along, without a step in the browser's history for every section.
    bar.querySelectorAll("[data-step]").forEach(function (button) {
      button.addEventListener("click", function () {
        toggle(false);
        const to = Math.min(at + Number(button.dataset.step), sections.length - 1);
        window.history.replaceState(window.history.state, "", to < 0 ? window.location.pathname : sections[to].link.hash);
        if (to < 0) window.scrollTo(0, 0);
        else sections[to].heading.scrollIntoView();
        // Straight away, so quick taps count from the right place.
        show(to < 0 ? null : sections[to]);
      });
    });

    function show(current) {
      at = sections.findIndex((entry) => current && entry.link === (current.parent || current.link));
      bar.querySelector("[data-here]").textContent = at < 0 ? "On this page" : sections[at].link.textContent;
      bar.querySelector("[data-place]").textContent = at < 0 ? sections.length + " sections" : at + 1 + " of " + sections.length;
      if (at < 0) return;
      try {
        const title = document.querySelector("h1").textContent;
        localStorage.setItem("reading", JSON.stringify({ url: window.location.pathname + sections[at].link.hash, title: title }));
      } catch (error) {
        // Storage is blocked, so there's no "Carry on reading".
      }
    }
    return show;
  }

  if (contents) followSections();

  // On a first visit the fonts can arrive after the browser has gone to the section in the address, and that
  // moves everything. So it goes there again, unless you've started reading or came back to where you were.
  function keepPlace() {
    const place = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    const [visit] = performance.getEntriesByType("navigation");
    if (!place || !visit || visit.type !== "navigate") return;
    const started = new AbortController();
    ["pointerdown", "wheel", "keydown"].forEach(function (type) {
      window.addEventListener(type, function () { started.abort(); }, { passive: true, signal: started.signal });
    });
    window.addEventListener("load", async function () {
      await document.fonts.ready;
      if (!started.signal.aborted) place.scrollIntoView();
      started.abort();
    }, { signal: started.signal });
  }
  if (window.location.hash) keepPlace();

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
    const headings = Array.from(table.querySelectorAll("th"), (heading) => heading.textContent.trim());
    if (headings[0] !== "Command") {
      // Phones stack each row, so its cells need to say which column they were in.
      table.querySelectorAll("tbody tr").forEach(function (row) {
        Array.from(row.cells).forEach(function (cell, index) {
          if (index && headings.length > 2) cell.dataset.label = headings[index];
        });
      });
      return;
    }

    table.classList.add("shortcut-table");
    table.querySelectorAll("tbody td:first-child").forEach(toKeycaps);
  });
})();
