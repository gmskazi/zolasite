// What the phone layout needs on every page. sass/main.scss switches to it at the same width.
//
//   window.phone.query        matches while the phone layout is showing
//   window.phone.reveal(chip) scrolls a row of chips sideways until this one is in view
(function () {
  const root = document.documentElement;
  const query = window.matchMedia("(max-width: 820px)");

  function reveal(chip) {
    const strip = chip.closest(".strip");
    strip.scrollLeft = chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2;
  }

  window.phone = { query: query, reveal: reveal };

  // A phone's keyboard covers the page instead of shrinking it, so anything that fills the screen needs to
  // know how much is left.
  const view = window.visualViewport;
  function measure() {
    root.style.setProperty("--view-top", view.offsetTop + "px");
    root.style.setProperty("--view-height", view.height + "px");
    root.toggleAttribute("data-typing", view.scale < 1.05 && root.clientHeight - view.height > 140);
  }
  if (view) {
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    measure();
  }

  document.querySelectorAll(".strip [aria-current]").forEach(reveal);

  // "Carry on reading" goes back to the guide that was open last. post.js saves it.
  const resume = document.querySelector("[data-resume]");
  if (resume) {
    try {
      const last = JSON.parse(localStorage.getItem("reading"));
      if (last && last.url.startsWith("/blog/")) {
        resume.href = last.url;
        resume.querySelector("[data-resume-title]").textContent = last.title;
        resume.hidden = false;
      }
    } catch (error) {
      // Nothing saved, or storage is blocked.
    }
  }
})();
