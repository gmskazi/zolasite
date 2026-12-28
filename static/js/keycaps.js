// Switches the keycap colours and remembers the choice. base.html applies the saved
// set before the first paint; without one, the system's light or dark setting decides.
(function () {
  const root = document.documentElement;
  const buttons = Array.from(document.querySelectorAll("[data-keycap-set]"));
  const next = document.querySelector("[data-keycap-next]");
  const dark = window.matchMedia("(prefers-color-scheme: dark)");

  function showCurrent() {
    const current = root.dataset.keycaps || (dark.matches ? "carbon" : "slate");
    buttons.forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.keycapSet === current));
      if (button.dataset.keycapSet === current) next.setAttribute("aria-label", "Keycap colours: " + button.title + ". Change");
    });
  }

  buttons.forEach(function (button) {
    button.addEventListener("click", function () {
      root.dataset.keycaps = button.dataset.keycapSet;
      try {
        localStorage.setItem("keycaps", button.dataset.keycapSet);
      } catch (error) {
        // Storage is blocked: the choice lasts until the next page.
      }
      showCurrent();
    });
  });

  next.addEventListener("click", function () {
    const at = buttons.findIndex((button) => button.getAttribute("aria-pressed") === "true");
    buttons[(at + 1) % buttons.length].click();
  });

  dark.addEventListener("change", showCurrent);
  showCurrent();
})();
