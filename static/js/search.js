(function () {
  const index =
    window.searchIndex && window.elasticlunr ? elasticlunr.Index.load(window.searchIndex) : null;
  if (!index) {
    return;
  }

  // Also used by the home page search in workbench.js.
  window.searchGuides = function (query) {
    const docs = index.documentStore.docs;
    return index
      .search(query, { fields: { title: { boost: 4 }, body: { boost: 1 } }, expand: true })
      .filter((match) => docs[match.ref])
      .map((match) => {
        const url = new URL(match.ref, window.location.origin);
        const page = docs[match.ref];
        return { href: url.pathname + url.search + url.hash, title: page.title, body: page.body || "" };
      });
  };

  const modal = document.getElementById("search-modal");
  const openers = Array.from(document.querySelectorAll("[data-open-search]"));
  const input = document.getElementById("search-input");
  const results = document.getElementById("search-results");

  const phone = window.phone.query;

  // Phones search every shortcut too. The home page has them, so other pages fetch it the first time.
  let apps = [];
  let loading = null;
  function loadShortcuts() {
    if (loading) return;
    const here = document.querySelector("[data-shortcuts]");
    loading = here
      ? Promise.resolve(here.textContent)
      : fetch("/").then((response) => response.text()).then((html) => new DOMParser().parseFromString(html, "text/html").querySelector("[data-shortcuts]").textContent);
    loading.then(function (json) {
      apps = Shortcuts.read(json);
      update();
    }).catch(function () {
      // Offline, perhaps. The guides can still be searched, and the next visit to search tries again.
      loading = null;
    });
  }

  const closeButtons = modal.querySelectorAll("[data-close-search]");
  let previousActiveElement = null;

  function openSearch() {
    previousActiveElement = document.activeElement;
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    openers.forEach((opener) => opener.setAttribute("aria-expanded", "true"));
    document.body.classList.add("has-modal-open");
    input.placeholder = phone.matches ? "Shortcut or guide" : "Title or keyword";
    if (phone.matches) loadShortcuts();
    input.focus();
  }

  function closeSearch() {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    openers.forEach((opener) => opener.setAttribute("aria-expanded", "false"));
    document.body.classList.remove("has-modal-open");
    input.value = "";
    results.innerHTML = "";

    if (previousActiveElement && typeof previousActiveElement.focus === "function") {
      previousActiveElement.focus();
    }
  }

  function renderResults(matches) {
    results.innerHTML = "";

    if (!matches.length) {
      const empty = document.createElement("li");
      empty.textContent = "No guides match that. Try a tool name, like tmux.";
      results.appendChild(empty);
      return;
    }

    matches.slice(0, 12).forEach((page) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      const text = document.createElement("p");
      link.href = page.href;
      link.textContent = page.title;

      if (page.body) {
        text.textContent = page.body.slice(0, 180);
      }

      item.appendChild(link);
      if (text.textContent) {
        item.appendChild(text);
      }
      results.appendChild(item);
    });
  }

  // On phones: the shortcuts app by app, then the guides.
  function renderEverything(query) {
    const groups = Shortcuts.find(apps, query).map(({ app, found }) => ({
      name: app.name,
      rows: found.slice(0, 6).map(({ shortcut, group }) => {
        const row = document.createElement("a");
        row.href = "/#" + new URLSearchParams({ app: app.id, group: group });
        const does = document.createElement("span");
        does.textContent = shortcut.does;
        row.append(does, Shortcuts.draw(shortcut));
        return row;
      }),
    }));
    const guides = window.searchGuides(query).filter((page) => page.body).slice(0, 8);
    if (guides.length) {
      groups.push({
        name: "Guides",
        rows: guides.map((page) => {
          const row = document.createElement("a");
          row.href = page.href;
          row.textContent = page.title;
          return row;
        }),
      });
    }

    results.replaceChildren(...groups.map(({ name, rows }) => {
      const item = document.createElement("li");
      const heading = document.createElement("h3");
      heading.textContent = name;
      rows.forEach((row) => {
        row.className = "list-row";
      });
      item.append(heading, ...rows);
      return item;
    }));
    if (!groups.length) {
      const empty = document.createElement("li");
      empty.textContent = "Nothing matches “" + query + "”. Try fewer words.";
      results.append(empty);
    }
    results.scrollTop = 0;
  }

  // The bottom bar stays in view while searching, so its button also closes it.
  openers.forEach((opener) => {
    opener.addEventListener("click", function () {
      if (modal.classList.contains("is-open")) closeSearch();
      else openSearch();
    });
  });
  // On the home page the other tabs don't leave the page, so they close it as well.
  document.querySelectorAll(".tab-bar a").forEach((tab) => {
    tab.addEventListener("click", function () {
      if (modal.classList.contains("is-open")) closeSearch();
    });
  });
  phone.addEventListener("change", function () {
    if (modal.classList.contains("is-open")) closeSearch();
  });

  closeButtons.forEach((button) => {
    button.addEventListener("click", closeSearch);
  });

  results.addEventListener("click", function (event) {
    const target = event.target.closest("a");
    if (target) {
      closeSearch();
    }
  });

  function update() {
    const query = input.value.trim();
    if (!query) results.innerHTML = "";
    else if (phone.matches) renderEverything(query);
    else renderResults(window.searchGuides(query));
  }
  input.addEventListener("input", update);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && modal.classList.contains("is-open")) {
      closeSearch();
    }
  });
})();
