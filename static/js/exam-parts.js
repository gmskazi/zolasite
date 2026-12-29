// Small pieces that the practice tests (exam.js) and the hands-on practice exams (paper.js) both draw with,
// and what they remember in this browser.
(function () {
  "use strict";

  const { make, rich } = window.Lab;

  function button(label, className, action) {
    const node = make("button", className, label);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  // A button for something that can't be undone, so it asks once first.
  function sureButton(label, question, action) {
    let sure = null;
    const node = button(label, "btn", function () {
      if (sure) {
        clearTimeout(sure);
        action();
        return;
      }
      node.textContent = question;
      sure = setTimeout(function () {
        sure = null;
        node.textContent = label;
      }, 5000);
    });
    return node;
  }

  function clock(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    const two = (value) => String(value).padStart(2, "0");
    const hours = Math.floor(seconds / 3600);
    return (hours ? hours + ":" + two(Math.floor(seconds / 60) % 60) : Math.floor(seconds / 60)) + ":" + two(seconds % 60);
  }

  const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");
  const minutes = (ms) => plural(Math.max(1, Math.round(ms / 60000)), "minute");
  const day = (time) => new Date(time).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });

  // What's remembered between visits: the test in progress, and the last score.
  function remember(id, changes) {
    try {
      const all = JSON.parse(localStorage.getItem("exams") || "{}");
      if (changes) {
        all[id] = { ...all[id], ...changes };
        localStorage.setItem("exams", JSON.stringify(all));
      }
      return all[id] || {};
    } catch (error) {
      return changes || {};
    }
  }

  // The clock in the bar above a test. Gives { node, speaker, start, stop }. `left` gives the time left, and
  // `over` is called when there's none.
  function timer(left, length, over) {
    const node = make("p", "exam-clock");
    node.setAttribute("role", "timer");
    const speaker = make("p", "visually-hidden");
    speaker.setAttribute("role", "status");
    let ticking = null;
    let spoken = 0;
    function tick() {
      const now = left();
      node.textContent = clock(now) + " left";
      node.classList.toggle("is-low", now < 60000);
      const mark = now < 60000 ? 1 : now < 300000 ? 5 : 0;
      if (mark && mark !== spoken && length > mark * 60000) speaker.textContent = plural(mark, "minute") + " left";
      spoken = mark;
      if (now <= 0) over();
    }
    return {
      node,
      speaker,
      start() {
        clearInterval(ticking);
        ticking = setInterval(tick, 500);
        tick();
      },
      stop() { clearInterval(ticking); },
    };
  }

  // The full-screen dialog a test runs in. It can't be closed by accident while `busy()`.
  function room(label, busy) {
    const dialog = make("dialog", "exam-dialog");
    dialog.setAttribute("aria-label", label);
    document.body.append(dialog);
    // Esc clears the line in a lab, and it's too easy to press by accident to end a test.
    dialog.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && busy()) event.preventDefault();
    });
    dialog.addEventListener("cancel", function (event) {
      if (busy()) event.preventDefault();
    });
    dialog.addEventListener("close", function () {
      if (busy()) dialog.showModal();
    });
    return dialog;
  }

  // Rows are lists of text or nodes, one for each heading.
  function table(headings, rows) {
    const node = make("table", "exam-report");
    const head = make("tr");
    headings.forEach(function (name) {
      const cell = make("th", "", name);
      cell.scope = "col";
      head.append(cell);
    });
    const top = make("thead");
    const rest = make("tbody");
    top.append(head);
    for (const cells of rows) {
      const row = make("tr");
      for (const item of cells) {
        const cell = make("td");
        cell.append(item);
        row.append(cell);
      }
      rest.append(row);
    }
    node.append(top, rest);
    return node;
  }

  // The phone's keyboard leaves room for the terminal and nothing else, so `body` stays at its end. phone.js
  // sets data-typing.
  function keepTyping(body) {
    const settle = function () {
      if (document.documentElement.hasAttribute("data-typing")) body.scrollTop = body.scrollHeight;
    };
    new ResizeObserver(settle).observe(body);
    // An iPhone scrolls by itself after a paste, and forgets the keyboard is there.
    body.addEventListener("paste", function () { requestAnimationFrame(settle); });
  }

  window.ExamParts = { rich, button, sureButton, clock, plural, minutes, day, remember, timer, room, table, keepTyping };
})();
