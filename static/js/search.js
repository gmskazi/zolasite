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
  const openBtn = document.getElementById("open-search");
  const input = document.getElementById("search-input");
  const results = document.getElementById("search-results");

  if (!modal || !openBtn || !input || !results) {
    return;
  }

  const closeButtons = modal.querySelectorAll("[data-close-search]");
  let previousActiveElement = null;

  function openSearch() {
    previousActiveElement = document.activeElement;
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    openBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("has-modal-open");
    input.focus();
  }

  function closeSearch() {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    openBtn.setAttribute("aria-expanded", "false");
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

  openBtn.addEventListener("click", openSearch);

  closeButtons.forEach((button) => {
    button.addEventListener("click", closeSearch);
  });

  results.addEventListener("click", function (event) {
    const target = event.target.closest("a");
    if (target) {
      closeSearch();
    }
  });

  input.addEventListener("input", function () {
    const query = input.value.trim();
    if (!query) {
      results.innerHTML = "";
      return;
    }

    renderResults(window.searchGuides(query));
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && modal.classList.contains("is-open")) {
      closeSearch();
    }
  });
})();
