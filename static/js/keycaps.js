// Switches the keycap colours and remembers the choice. base.html applies the saved
// set before the first paint; without one, the system's light or dark setting decides.
(function () {
  const root = document.documentElement;
  const buttons = document.querySelectorAll("[data-keycap-set]");
  const dark = window.matchMedia("(prefers-color-scheme: dark)");

  function showCurrent() {
    const current = root.dataset.keycaps || (dark.matches ? "carbon" : "slate");
    buttons.forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.keycapSet === current));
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

  dark.addEventListener("change", showCurrent);
  showCurrent();
})();
