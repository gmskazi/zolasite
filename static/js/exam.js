// Draws the CCNA practice tests, run like the real exam: against the clock, one question at a time, no
// going back, and no score until the end. exam-sitting.js has the rules. The questions come from
// data/exams.toml. The test in progress and the last score are kept in this browser, and nothing is sent
// anywhere.
(function () {
  "use strict";

  const { IOS, Exam } = window;
  const { make } = IOS;
  const { NUMBERS, plural, shuffle } = Exam;

  // ---- Small helpers

  // Adds text to a node, with `this` in the data drawn as code.
  function rich(node, text) {
    text.split("`").forEach(function (part, index) {
      if (part) node.append(index % 2 ? make("code", "", part) : part);
    });
    return node;
  }

  function button(label, className, action) {
    const node = make("button", className, label);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function clock(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    const two = (value) => String(value).padStart(2, "0");
    const hours = Math.floor(seconds / 3600);
    return (hours ? hours + ":" + two(Math.floor(seconds / 60) % 60) : Math.floor(seconds / 60)) + ":" + two(seconds % 60);
  }

  function minutes(ms) {
    const count = Math.max(1, Math.round(ms / 60000));
    return plural(count, "minute");
  }

  // ---- What's remembered between visits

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

  // ---- The three kinds of question. Each draws itself and returns a function that reads the answer so far.

  function choice(question, side) {
    const many = question.right.length > 1;
    const word = NUMBERS[question.right.length];
    const group = make("div", "exam-options");
    group.setAttribute("role", many ? "group" : "radiogroup");
    group.setAttribute("aria-labelledby", "exam-question exam-how");
    const how = make("p", "exam-how", "Choose " + word + ".");
    how.id = "exam-how";
    const inputs = shuffle([...question.right, ...question.wrong]).map(function (text) {
      const label = make("label", "exam-option");
      const input = make("input");
      Object.assign(input, { type: many ? "checkbox" : "radio", name: "exam-option", value: text });
      label.append(input, rich(make("span"), text));
      group.append(label);
      return input;
    });
    side.append(how, group);
    return () => inputs.filter((input) => input.checked).map((input) => input.value);
  }

  function match(question, side) {
    const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const how = make("p", "exam-how", (mouse ? "Drag each item to its place, or click the item and then its place." : "Tap an item, then tap its place.")
      + (question.extra ? " You won't need all of them." : ""));
    const board = make("div", "match");
    const pool = make("div", "match-pool");
    pool.setAttribute("role", "group");
    pool.setAttribute("aria-label", "Items to place");
    const targets = make("div", "match-targets");
    let held = null;
    let dragged = false;

    const all = question.targets.flatMap((target) => target.items).concat(question.extra || []);
    const tiles = shuffle(all).map(function (text) {
      const tile = rich(make("button", "tile"), text);
      tile.type = "button";
      tile.addEventListener("click", function () { if (!dragged) hold(held === text ? null : text); });
      drag(tile, () => text);
      pool.append(tile);
      return { text, tile };
    });
    const slots = question.targets.flatMap(function (target, at) {
      const row = make("div", "match-target");
      const list = make("div", "match-slots");
      row.append(rich(make("p", "match-name"), target.name), list);
      targets.append(row);
      return target.items.map(function () {
        const node = button("", "slot", function () {
          if (dragged) return;
          if (held) place(held, slot);
          else if (slot.text) hold(slot.text);
        });
        const slot = { node, at, name: target.name.replace(/`/g, ""), text: null };
        drag(node, () => slot.text);
        list.append(node);
        return slot;
      });
    });
    const back = button("Put it back", "btn match-back", function () { place(held, null); });
    board.append(pool, targets);
    side.append(how, board, back);

    function hold(text) {
      held = text;
      show();
    }

    // Moving on to a full place swaps the two.
    function place(text, slot) {
      const from = slots.find((one) => one.text === text);
      const moved = slot ? slot.text : null;
      if (from) from.text = moved === text ? null : moved;
      if (slot) slot.text = text;
      held = null;
      show();
      const next = tiles.find((one) => !one.tile.hidden);
      if (document.activeElement === document.body && next) next.tile.focus({ preventScroll: true });
    }

    function show() {
      const hadFocus = board.contains(document.activeElement) || document.activeElement === back;
      tiles.forEach(function (one) {
        one.tile.hidden = slots.some((slot) => slot.text === one.text);
        one.tile.setAttribute("aria-pressed", String(held === one.text));
      });
      slots.forEach(function (slot) {
        slot.node.replaceChildren();
        rich(slot.node, slot.text || (held ? "Put it here" : "Empty"));
        slot.node.classList.toggle("tile", Boolean(slot.text));
        slot.node.classList.toggle("is-open", Boolean(held) && held !== slot.text);
        slot.node.setAttribute("aria-pressed", String(Boolean(slot.text) && held === slot.text));
        slot.node.setAttribute("aria-label", slot.name + ": " + (slot.text || "empty").replace(/`/g, ""));
      });
      back.hidden = !slots.some((slot) => slot.text && slot.text === held);
      // A placed item disappears from the list, so the focus moves to the next one.
      if (hadFocus && document.activeElement && document.activeElement.hidden) {
        const next = tiles.find((one) => !one.tile.hidden) || { tile: slots[0].node };
        next.tile.focus({ preventScroll: true });
      }
    }

    // Dragging is for a mouse or pen. On a touch screen it would get in the way of scrolling.
    function drag(node, text) {
      node.addEventListener("pointerdown", function (start) {
        dragged = false;
        const carried = text();
        if (!carried || start.pointerType === "touch" || start.button) return;
        let ghost = null;
        function move(event) {
          if (!ghost) {
            if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 6) return;
            dragged = true;
            hold(carried);
            ghost = rich(make("div", "tile match-ghost"), carried);
            ghost.style.width = node.offsetWidth + "px";
            side.append(ghost);
          }
          event.preventDefault();
          ghost.style.left = event.clientX - 20 + "px";
          ghost.style.top = event.clientY - 20 + "px";
        }
        function stop(event) {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", stop);
          window.removeEventListener("pointercancel", stop);
          if (!ghost) return;
          ghost.remove();
          const under = event.type === "pointerup" && document.elementFromPoint(event.clientX, event.clientY);
          const slot = under && slots.find((one) => one.node.contains(under));
          if (slot) place(carried, slot);
          else if (under && pool.contains(under)) place(carried, null);
          else hold(null);
          // The click that follows a drag isn't a click.
          setTimeout(function () { dragged = false; }, 0);
        }
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop);
        window.addEventListener("pointercancel", stop);
      });
    }

    show();
    return () => question.targets.map((target, at) => slots.filter((slot) => slot.at === at && slot.text).map((slot) => slot.text));
  }

  function lab(found, side) {
    const area = make("div", "lab-terminal");
    const session = new IOS.Session(found, { plain: true });
    side.append(area);
    IOS.terminal(area, session, {});
    return () => session.marks();
  }

  // ---- A test on the page

  document.querySelectorAll(".exam").forEach(function (root) {
    const data = JSON.parse(root.querySelector("script").textContent);
    const exam = new Exam(data);
    const area = root.querySelector("[data-exam-start]");
    const { versions } = exam;
    const whole = versions.length > 0;

    const dialog = make("dialog", "exam-dialog");
    dialog.setAttribute("aria-label", data.title);
    document.body.append(dialog);

    let sitting = null;
    let read = null;
    let ticking = null;
    let clockNode;
    let speaker;

    // The version chosen for the next test.
    let version = exam.usual((remember(data.id).last || {}).version);

    // ---- The start panel

    function idle() {
      const { last, run: saved } = remember(data.id);
      const unfinished = exam.resume(saved);
      const row = make("div", "exam-start");
      if (unfinished) {
        row.append(
          button("Carry on", "btn btn--main", function () { begin(unfinished); }),
          button("Start again", "btn", function () { begin(exam.start({ version: version ? version.id : "" })); }),
          make("p", "", "You have a test in progress, with " + minutes(unfinished.left()) + " left. The clock is still running."),
        );
      } else {
        if (whole) row.append(chooser());
        row.append(button(last ? "Take it again" : "Start the test", "btn btn--main", function () { begin(exam.start({ version: version ? version.id : "" })); }));
        if (sitting && sitting.over) row.append(button("See your results", "btn", function () { dialog.showModal(); }));
        if (last) row.append(make("p", "", "Last time: " + last.score + "%" + (last.version ? " for " + last.version : "") + ", on " + new Date(last.date).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) + "."));
      }
      area.replaceChildren(row);
    }

    function chooser() {
      const box = make("fieldset", "exam-versions");
      box.append(make("legend", "", "Which exam are you taking?"));
      for (const one of versions) {
        const label = make("label");
        const input = make("input");
        Object.assign(input, { type: "radio", name: "version-" + data.id, value: one.id, checked: one === version });
        input.addEventListener("change", function () { version = one; });
        label.append(input, one.name + ", " + one.when);
        box.append(label);
      }
      return box;
    }

    // ---- Running

    function begin(next) {
      sitting = next;
      if (whole) version = sitting.version;
      frame();
      if (!dialog.open) dialog.showModal();
      clearInterval(ticking);
      // The time can run out between opening the page and carrying on.
      if (sitting.over) return;
      ticking = setInterval(tick, 500);
      ask();
    }

    const save = () => remember(data.id, { run: sitting.save() });
    const title = () => data.title + (whole ? " " + sitting.version.name : "");

    function frame() {
      const bar = make("header", "exam-bar");
      clockNode = make("p", "exam-clock");
      clockNode.setAttribute("role", "timer");
      speaker = make("p", "visually-hidden");
      speaker.setAttribute("role", "status");
      // It can't be undone, so it asks once first.
      let sure;
      const end = button("End test", "btn", function () {
        if (sure) {
          clearTimeout(sure);
          finish(false);
          return;
        }
        end.textContent = "End it now?";
        sure = setTimeout(function () {
          sure = null;
          end.textContent = "End test";
        }, 5000);
      });
      bar.append(make("p", "exam-title", title()), make("p", "exam-count"), clockNode, end);
      const foot = make("footer", "exam-foot");
      dialog.replaceChildren(bar, make("div", "exam-body"), foot, speaker);
      tick();
    }

    let spoken = 0;
    function tick() {
      const left = sitting.left();
      clockNode.textContent = clock(left) + " left";
      clockNode.classList.toggle("is-low", left < 60000);
      const mark = left < 60000 ? 1 : left < 300000 ? 5 : 0;
      if (mark && mark !== spoken && exam.length > mark * 60000) speaker.textContent = plural(mark, "minute") + " left";
      spoken = mark;
      if (left <= 0) finish(true);
    }

    function ask() {
      const { question, isLast, only } = sitting;
      dialog.querySelector(".exam-count").textContent = "Question " + (sitting.number + 1) + " of " + sitting.total;

      const body = make("div", "exam-body" + (question.lab ? " exam-body--lab" : ""));
      const left = make("div", "exam-ask");
      const side = make("div", "exam-answer");
      const text = rich(make("p", "exam-question"), question.q);
      text.id = "exam-question";
      text.tabIndex = -1;
      left.append(text);
      if (only) left.append(make("p", "exam-only", "Only in " + only + "."));
      if (question.exhibit) left.append(exhibit(question));
      if (question.lab) {
        const found = data.labs[question.lab];
        const list = make("ol", "exam-tasks");
        found.lab.tasks.forEach(function (task) {
          const item = make("li");
          item.append(make("strong", "", "On " + task.on + ": "));
          list.append(rich(item, task.text));
        });
        left.append(list, make("p", "exam-how", "Cables: " + found.lab.cables.map((cable) => cable.replace(" - ", " to ")).join(", ") + "."));
        read = lab(found, side);
        // The phone's keyboard leaves room for the terminal and nothing else. phone.js sets data-typing.
        const settle = function () {
          if (document.documentElement.hasAttribute("data-typing")) body.scrollTop = body.scrollHeight;
        };
        new ResizeObserver(settle).observe(body);
        // An iPhone scrolls by itself after a paste, and forgets the keyboard is there.
        body.addEventListener("paste", function () { requestAnimationFrame(settle); });
      } else {
        read = question.targets ? match(question, side) : choice(question, side);
      }
      body.append(left, side);
      dialog.querySelector(".exam-body").replaceWith(body);

      // You can't come back, so an unfinished answer gets one warning.
      const warning = make("p", "exam-warning");
      warning.setAttribute("role", "status");
      const label = isLast ? "Finish the test" : "Next question";
      let warned = false;
      const next = button(label, "btn btn--main", function () {
        const answer = read();
        const missing = sitting.unfinished(answer);
        if (missing && !warned) {
          warned = true;
          warning.textContent = missing + (isLast ? "" : " You can't come back to it.");
          next.textContent = isLast ? "Finish anyway" : "Go on anyway";
          return;
        }
        if (isLast) {
          finish(false);
        } else {
          sitting.answer(answer);
          ask();
        }
      });
      body.addEventListener("input", calm);
      body.addEventListener("click", calm);
      function calm() {
        if (!warned) return;
        warned = false;
        warning.textContent = "";
        next.textContent = label;
      }
      dialog.querySelector(".exam-foot").replaceChildren(warning, next);
      save();
      text.focus({ preventScroll: true });
      body.scrollTop = 0;
    }

    function exhibit(question) {
      const box = make("pre", "exam-exhibit", question.exhibit.replace(/^\n|\n$/g, ""));
      box.tabIndex = 0;
      box.setAttribute("aria-label", "Exhibit");
      return box;
    }

    // ---- The end

    function finish(late) {
      clearInterval(ticking);
      if (read) sitting.answer(read());
      read = null;
      const results = sitting.finish();
      const { score, right, part, wrong } = results;
      remember(data.id, { run: null, last: { score, date: Date.now(), version: whole ? sitting.version.name : "" } });

      const body = make("div", "exam-body exam-body--results");
      const heading = make("p", "exam-score", score + "%");
      heading.tabIndex = -1;
      const line = make("p", "exam-sum", (late ? "Time's up. " : "") + right + " right, " + (part ? part + " partly right, " : "") + wrong + " wrong or not answered, in " + minutes(results.took) + ".");
      const outcome = make("section", "exam-outcome");
      outcome.append(heading, line, make("p", "exam-how", "Every question counts the same here, and labs and matching can earn part of a mark. Cisco doesn't publish how it scores the real exam or what the pass mark is."));

      const again = make("div", "exam-start");
      again.append(button("Take it again", "btn btn--main", function () { begin(exam.start({ version: version ? version.id : "" })); }));
      outcome.append(again);
      if (whole) outcome.append(sections(results), topics(results));

      const list = make("section", "exam-review");
      list.append(make("h2", "exam-heading", "Every question"));
      results.items.forEach((item, index) => list.append(review(item, index)));
      body.append(outcome, list);

      const bar = make("header", "exam-bar");
      bar.append(make("p", "exam-title", title()), make("p", "exam-count", "Your results"), button("Close", "btn", close));
      dialog.replaceChildren(bar, body);
      heading.focus({ preventScroll: true });
      idle();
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

    function sections(results) {
      return table(["Section", "Score", "Share of exam"], results.sections.map((one) => [one.name, one.score + "%", one.share + "%"]));
    }

    function topics(results) {
      return table(["Topic", "Score", "Guide"], results.topics.map(function (one) {
        const link = make("a", "", "Guide " + one.number);
        link.href = one.guide;
        return [one.topic, one.score + "%", link];
      }));
    }

    function review({ question, answer, mark, topic, guide }, index) {
      const box = make("details", "exam-item");
      box.open = mark < 1;
      const summary = make("summary");
      const result = mark === 1 ? "Right" : mark ? "Partly right" : "Wrong";
      summary.append(make("span", "exam-mark" + (mark === 1 ? " is-right" : ""), result), " ", rich(make("span"), index + 1 + ". " + question.q));
      box.append(summary);
      if (question.exhibit) box.append(exhibit(question));

      const says = function (name, list) {
        const line = make("p");
        line.append(make("strong", "", name + ": "));
        list.forEach(function (text, i) {
          if (i) line.append("; ");
          rich(line, text);
        });
        return line;
      };
      if (question.right) {
        if (mark < 1) box.append(says("You chose", answer && answer.length ? answer : ["nothing"]));
        box.append(says("Answer", question.right));
      } else if (question.targets) {
        question.targets.forEach(function (target, i) {
          const mine = (answer && answer[i]) || [];
          const line = says(target.name.replace(/`/g, ""), target.items);
          const missed = mine.filter((item) => !target.items.includes(item));
          if (missed.length) rich(line, " (you put " + missed.join("; ") + ")");
          else if (mine.length < target.items.length) line.append(" (you left " + (target.items.length > 1 ? "a place" : "it") + " empty)");
          box.append(line);
        });
      } else {
        const list = make("ul", "exam-done");
        data.labs[question.lab].lab.tasks.forEach(function (task, i) {
          const item = make("li");
          item.append(make("strong", "", (answer && answer[i] ? "Done" : "Not done") + ", on " + task.on + ": "));
          rich(item, task.text);
          item.append(make("pre", "", task.answer.trim()));
          list.append(item);
        });
        box.append(list);
      }
      if (question.why) box.append(rich(make("p"), question.why));
      if (whole) {
        const from = make("p");
        const link = make("a", "", topic);
        link.href = guide;
        from.append("Read more: ", link);
        box.append(from);
      }
      return box;
    }

    function close() {
      dialog.close();
      const first = area.querySelector("button");
      if (first) first.focus();
    }

    // Esc clears the line in a lab, and it's too easy to press by accident to end a test.
    dialog.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && sitting && !sitting.over) event.preventDefault();
    });
    dialog.addEventListener("cancel", function (event) {
      if (sitting && !sitting.over) event.preventDefault();
    });
    dialog.addEventListener("close", function () {
      if (sitting && !sitting.over) dialog.showModal();
    });

    idle();
  });
})();
