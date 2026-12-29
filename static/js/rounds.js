// Draws the practice rounds beside each timed test: how many of its questions you know, and ten of them at a time,
// with the answer straight away. question-round.js has the rules. What you know is kept in this browser, and nothing
// is sent anywhere.
(function () {
  "use strict";

  const { Exam, Questions } = window;
  const { make } = window.Lab;
  const { rich, button, plural, remember, room, table } = window.ExamParts;
  const { choice, match, exhibit } = window.ExamQuestions;

  document.querySelectorAll(".exam:not(.paper)").forEach(function (root) {
    const area = root.querySelector("[data-round-start]");
    if (!area) return;
    const exam = new Exam(JSON.parse(root.querySelector("script").textContent));
    const { data } = exam;
    const whole = data.exams.length > 1;
    const dialog = room(data.title + ", practice round", () => Boolean(round));
    let round = null;

    function load() {
      const known = Object.fromEntries(data.exams.map(({ id }) => [id, remember(id).known]));
      return new Questions(exam, { known, best: remember(data.id).points });
    }

    function save({ best }, known) {
      for (const [id, prints] of Object.entries(known)) remember(id, { known: prints });
      remember(data.id, { points: best });
    }

    // ---- How much you know

    function idle() {
      const questions = load();
      const total = questions.all.length;
      const { size } = questions.known;
      const full = make("span");
      full.style.width = (100 * size) / total + "%";
      const meter = make("div", "board-meter");
      meter.setAttribute("aria-hidden", "true");
      meter.append(full);
      const known = make("p", "round-known");
      known.append(make("strong", "", size + " of " + total + " known"), questions.best ? " Best round: " + plural(questions.best, "point") + "." : "");
      const row = make("div", "exam-start");
      row.append(button("Practice round", "btn", function () { begin(questions.start()); }));
      area.replaceChildren(known, meter, row);
      if (whole) area.append(topics(questions));
      area.hidden = false;
    }

    function topics(questions) {
      const more = make("details", "round-topics");
      more.append(make("summary", "", "What you know, by guide"), table(["Topic", "You know", "Guide"], questions.topics.map(function ({ topic, guide, known, total }, index) {
        const link = make("a", "", "Guide " + (index + 1));
        link.href = guide;
        return [topic, known + " of " + total, link];
      })));
      return more;
    }

    // ---- A round

    function begin(next) {
      round = next;
      const bar = make("header", "exam-bar round-bar");
      const marks = make("div", "board-marks");
      marks.setAttribute("aria-hidden", "true");
      bar.append(make("p", "exam-title", data.title), marks, make("p", "board-score round-score"), button("Stop", "btn", function () { stop(); }));
      dialog.replaceChildren(bar, make("div", "exam-body"), make("footer", "exam-foot"));
      if (!dialog.open) dialog.showModal();
      ask();
    }

    function score() {
      const { asked, at, points, streak } = round;
      dialog.querySelector(".board-marks").replaceChildren(...asked.map(function (one, index) {
        const mark = round.marks[index];
        return make("span", "board-mark" + (mark === "first" ? " is-first" : "") + (index === at ? " is-now" : ""), mark ? (mark === "missed" ? "✕" : "✓") : "");
      }));
      dialog.querySelector(".round-score").replaceChildren(make("span", "", at + 1 + " of " + asked.length), make("span", "", plural(points, "point")), make("span", "", streak + " in a row"));
    }

    function ask() {
      const { question } = round;
      const { place, topic, guide } = round.now;
      const body = make("div", "exam-body");
      const left = make("div", "exam-ask");
      const side = make("div", "exam-answer");
      const text = rich(make("p", "exam-question"), question.q);
      text.id = "exam-question";
      text.tabIndex = -1;
      left.append(text);
      const only = exam.onlyIn(place);
      if (only) left.append(make("p", "exam-only", "Only in " + only + "."));
      if (question.exhibit) left.append(exhibit(question));
      const why = make("div", "round-why");
      left.append(why);
      const parts = question.targets ? match(question, side) : choice(question, side);
      body.append(left, side);
      dialog.querySelector(".exam-body").replaceWith(body);

      const said = make("p", "exam-warning");
      said.setAttribute("role", "status");
      const next = button("Check", "btn btn--main", function () {
        if (round.isSettled) {
          if (round.next()) ask();
          else finish();
          return;
        }
        const given = parts.read();
        const missing = Exam.unfinished(question, given);
        if (missing) {
          said.textContent = missing;
          side.addEventListener("click", () => said.replaceChildren(), { once: true });
          return;
        }
        const { result, points } = round.answer(given);
        if (result === "wrong") {
          parts.miss();
          said.textContent = again(question, given) + " Try again, for " + Questions.SECOND + " points.";
        } else {
          parts.settle();
          said.textContent = result === "right" ? "Right, +" + points + "." : "Not quite. Here’s the answer.";
          why.append(rich(make("p"), question.why || ""));
          if (whole) {
            const link = make("a", "", topic);
            link.href = guide;
            const more = make("p");
            more.append("Read more: ", link);
            why.append(more);
          }
          next.textContent = round.at === round.asked.length - 1 ? "See how you did" : "Next question";
          save(round.questions, round.questions.save());
        }
        score();
      });
      dialog.querySelector(".exam-foot").replaceChildren(said, next);
      score();
      text.focus({ preventScroll: true });
      body.scrollTop = 0;
    }

    // What a first wrong answer got right.
    function again(question, given) {
      if (question.targets) {
        const places = question.targets.flatMap(({ items }) => items).length;
        const right = question.targets.reduce((sum, { items }, at) => sum + given[at].filter((item) => items.includes(item)).length, 0);
        return right ? right + " of " + places + " are in the right place. The rest are back in the list." : "None of those are in the right place.";
      }
      return question.right.length > 1 && given.some((one) => question.right.includes(one)) ? "Only one of those is right." : given.length > 1 ? "Neither of those is right." : "Not that one.";
    }

    function finish() {
      const { questions, points, asked } = round;
      const { first, missed, isBest } = round.finish();
      save(questions, questions.save());
      round = null;

      const total = make("p", "exam-score", String(points));
      total.tabIndex = -1;
      total.append(make("span", "ticket-unit", points === 1 ? " point" : " points"));
      const outcome = make("section", "exam-outcome");
      outcome.append(total, make("p", "exam-sum", first + " of " + asked.length + " right first time." + (isBest ? " That’s your best round." : questions.best ? " Your best is " + questions.best + "." : "")));
      outcome.append(make("p", "exam-how", questions.known.size === questions.all.length ? "You know every question here." : "You know " + questions.known.size + " of " + questions.all.length + ". The next round starts with the ones you don’t."));
      const row = make("div", "exam-start");
      row.append(button("Another round", "btn btn--main", function () { begin(questions.start()); }));
      if (missed.length) row.append(button("Only the ones you missed", "btn", function () { begin(questions.start({ only: missed })); }));
      outcome.append(row);

      const body = make("div", "exam-body exam-body--results");
      body.append(outcome);
      if (missed.length) {
        const list = make("section", "exam-review");
        list.append(make("h2", "exam-heading", "Not right first time"));
        missed.forEach(function ({ question }) {
          const box = make("details", "exam-item");
          box.open = true;
          box.append(rich(make("summary"), question.q));
          if (question.exhibit) box.append(exhibit(question));
          const says = (name, items) => {
            const line = make("p");
            line.append(make("strong", "", name + ": "));
            rich(line, items.join("; "));
            box.append(line);
          };
          if (question.right) says("Answer", question.right);
          else question.targets.forEach(({ name, items }) => says(name.replace(/`/g, ""), items));
          if (question.why) box.append(rich(make("p"), question.why));
          list.append(box);
        });
        body.append(list);
      }
      const bar = make("header", "exam-bar");
      bar.append(make("p", "exam-title", data.title), make("p", "exam-count", "Practice round"), button("Close", "btn", leave));
      dialog.replaceChildren(bar, body);
      total.focus({ preventScroll: true });
      idle();
    }

    function stop() {
      round = null;
      leave();
    }

    function leave() {
      dialog.close();
      dialog.replaceChildren();
      idle();
      area.querySelector("button").focus();
    }

    // A timed test on this page found out what you know too.
    root.addEventListener("marked", function (event) {
      const questions = load();
      questions.learn(event.detail);
      save(questions, questions.save());
      idle();
    });

    idle();
  });
})();
