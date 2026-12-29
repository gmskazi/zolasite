// Draws the practice tests with questions: against the clock, one question at a time, no going back, and no
// score until the end. exam-sitting.js has the rules. The CCNA questions come from data/exams.toml, and Red
// Hat's from data/rhcsa.toml and data/rhce.toml. The test in progress and the last score are kept in this
// browser, and nothing is sent anywhere.
(function () {
  "use strict";

  const { Lab, Exam } = window;
  const { make } = Lab;
  const { rich, button, sureButton, minutes, day, remember, timer, room, table, keepTyping } = window.ExamParts;
  const { choice, match, exhibit } = window.ExamQuestions;

  // The third kind of question. exam-questions.js draws the other two.
  function lab(found, side) {
    const area = make("div", "lab-terminal");
    const session = Lab.session(found, { plain: true });
    side.append(area);
    Lab.terminal(area, session, {});
    return { read: () => session.marks() };
  }

  // ---- A test on the page

  document.querySelectorAll(".exam").forEach(function (root) {
    const data = JSON.parse(root.querySelector("script").textContent);
    const exam = new Exam(data);
    const area = root.querySelector("[data-exam-start]");
    const { versions } = exam;
    const whole = versions.length > 0;

    let sitting = null;
    let read = null;
    let time = null;
    const dialog = room(data.title, () => Boolean(sitting && !sitting.over));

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
        if (versions.length > 1) row.append(chooser());
        row.append(button(last ? "Take it again" : "Start the test", "btn btn--main", function () { begin(exam.start({ version: version ? version.id : "" })); }));
        if (sitting && sitting.over) row.append(button("See your results", "btn", function () { dialog.showModal(); }));
        if (last) row.append(make("p", "", "Last time: " + last.score + "%" + (last.version ? " for " + last.version : "") + ", on " + day(last.date) + "."));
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
      time.start();
      // The time can run out between opening the page and carrying on.
      if (!sitting.over) ask();
    }

    const save = () => remember(data.id, { run: sitting.save() });
    const title = () => data.title + (versions.length > 1 ? " " + sitting.version.name : "");

    function frame() {
      const bar = make("header", "exam-bar");
      if (time) time.stop();
      time = timer(() => sitting.left(), exam.length, function () { finish(true); });
      bar.append(make("p", "exam-title", title()), make("p", "exam-count"), time.node, sureButton("End test", "End it now?", function () { finish(false); }));
      dialog.replaceChildren(bar, make("div", "exam-body"), make("footer", "exam-foot"), time.speaker);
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
        left.append(list);
        if (found.lab.cables) left.append(make("p", "exam-how", "Cables: " + found.lab.cables.map((cable) => cable.replace(" - ", " to ")).join(", ") + "."));
        ({ read } = lab(found, side));
        keepTyping(body);
      } else {
        ({ read } = question.targets ? match(question, side) : choice(question, side));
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

    // ---- The end

    function finish(late) {
      time.stop();
      if (read) sitting.answer(read());
      read = null;
      const results = sitting.finish();
      const { score, right, part, wrong } = results;
      root.dispatchEvent(new CustomEvent("marked", { detail: results.items }));
      remember(data.id, { run: null, last: { score, date: Date.now(), version: whole ? sitting.version.name : "" } });

      const body = make("div", "exam-body exam-body--results");
      const heading = make("p", "exam-score", score + "%");
      heading.tabIndex = -1;
      const line = make("p", "exam-sum", (late ? "Time's up. " : "") + right + " right, " + (part ? part + " partly right, " : "") + wrong + " wrong or not answered, in " + minutes(results.took) + ".");
      const outcome = make("section", "exam-outcome");
      outcome.append(heading, line, make("p", "exam-how", data.note));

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

    idle();
  });
})();
