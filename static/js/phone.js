// What the phone layout needs on every page. sass/main.scss switches to it with the same query.
//
//   window.phone.query        matches while the phone layout is showing
//   window.phone.reveal(chip) scrolls a row of chips sideways until this one is in view
(function () {
  const root = document.documentElement;
  const query = window.matchMedia("(max-width: 820px), (max-width: 960px) and (max-height: 480px)");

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
    // clientHeight leaves out the browser's own bars even when they're hidden, so on a phone on its side a
    // keyboard can take as little as 130px from it. Nothing else takes more than about 60px.
    root.toggleAttribute("data-typing", view.scale < 1.05 && root.clientHeight - view.height > 100);
  }
  if (view) {
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    measure();
  }

  // To bring a field above the keyboard, an iPhone can scroll the page behind a lab, a test or search, and that
  // drags what's in front along with it. So the page behind goes back to where it was, until what's in front closes.
  let behind = 0;
  document.addEventListener("focusin", function () {
    behind = window.scrollY;
  });
  window.addEventListener("scroll", function () {
    if (!root.hasAttribute("data-typing") || window.scrollY === behind) return;
    if (document.querySelector("dialog[open], .search-modal.is-open")) window.scrollTo(0, behind);
  });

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
