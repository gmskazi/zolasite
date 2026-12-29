// Draws the hands-on practice exams in the Red Hat guides: a list of tasks, the servers to do them on, and a
// clock. paper-sitting.js has the rules. What's typed is kept in this browser until the exam ends, so it can
// carry on after a reload, and nothing is sent anywhere.
(function () {
  "use strict";

  const { Lab, Paper } = window;
  const { make, rich, describe } = Lab;
  const { button, sureButton, minutes, day, remember, timer, room, table, keepTyping } = window.ExamParts;

  document.querySelectorAll(".paper").forEach(function (root) {
    const data = JSON.parse(root.querySelector("script").textContent);
    const { tasks } = data.lab;
    const { id } = data.lab;
    const paper = new Paper(data);
    const area = root.querySelector("[data-exam-start]");
    const how = data.lab.grade
      ? "Do the tasks in any order. When you end the exam, " + data.lab.grade.fresh.join(" and ") + " are built again, your playbooks are run in the order of the tasks, and then each task is checked."
      : "Do the tasks in any order. When you end the exam, every server restarts and then each task is checked.";
    let sitting = null;
    let time = null;
    const dialog = room(data.title, () => Boolean(sitting && !sitting.over));

    // ---- The start panel

    function idle() {
      const { last, run: saved } = remember(id);
      const unfinished = paper.resume(saved);
      const row = make("div", "exam-start");
      if (unfinished) {
        row.append(
          button("Carry on", "btn btn--main", function () { begin(unfinished); }),
          sureButton("Start again", "Clear what you’ve done?", function () { begin(paper.start()); }),
          make("p", "", "You have an exam in progress, with " + minutes(unfinished.left()) + " left. The clock is still running."),
        );
      } else {
        row.append(button(last ? "Take it again" : "Start the exam", "btn btn--main", function () { begin(paper.start()); }));
        if (sitting && sitting.over) row.append(button("See your results", "btn", function () { dialog.showModal(); }));
        if (last) row.append(make("p", "", "Last time: " + last.score + "%, on " + day(last.date) + "."));
      }
      area.replaceChildren(row);
    }

    // ---- Running

    function save() {
      if (!sitting.over) remember(id, { run: sitting.save() });
    }

    function begin(next) {
      sitting = next;
      if (time) time.stop();
      time = timer(() => sitting.left(), paper.length, function () { finish(true); });
      const bar = make("header", "exam-bar");
      const done = make("p", "exam-count");
      bar.append(make("p", "exam-title", data.title), done, time.node, sureButton("End exam", "End it now?", function () { finish(false); }));

      const body = make("div", "exam-body exam-body--lab exam-body--paper");
      const ask = make("div", "exam-ask");
      const side = make("div", "exam-answer");
      const strip = make("div", "paper-tasks");
      strip.setAttribute("role", "group");
      strip.setAttribute("aria-label", "Tasks");
      const where = make("p", "paper-where");
      const text = make("div", "paper-task");
      text.tabIndex = -1;
      const row = make("div", "paper-row");
      const flag = button("", "btn", function () {
        sitting.flag(sitting.at, !sitting.flags.has(sitting.at));
        show();
      });
      const back = button("Previous", "btn", function () { go(sitting.at - 1); });
      const on = button("Next", "btn", function () { go(sitting.at + 1); });
      row.append(flag, back, on);
      const keys = tasks.map(function (task, index) {
        const key = button(String(index + 1), "paper-key", function () { go(index); });
        strip.append(key);
        return key;
      });
      ask.append(strip, where, text, row, make("p", "exam-how", how + " Marking one as finished is only for you to keep track."));

      const screen = make("div", "lab-terminal");
      side.append(screen);
      body.append(ask, side);
      dialog.replaceChildren(bar, body, time.speaker);
      if (!dialog.open) dialog.showModal();
      time.start();
      // The time can run out between opening the page and carrying on.
      if (sitting.over) return;
      const terminal = Lab.terminal(screen, sitting.session, { typed: save, kept: true });
      keepTyping(body);

      function show() {
        const { at, flags } = sitting;
        const task = tasks[at];
        done.textContent = flags.size + " of " + tasks.length + " finished";
        where.textContent = "Task " + (at + 1) + ", on " + task.on;
        text.replaceChildren(...describe(task.text));
        flag.textContent = flags.has(at) ? "Not finished yet" : "Mark as finished";
        back.disabled = !at;
        on.disabled = at === tasks.length - 1;
        keys.forEach(function (key, index) {
          key.classList.toggle("is-done", flags.has(index));
          if (index === at) key.setAttribute("aria-current", "step");
          else key.removeAttribute("aria-current");
          key.setAttribute("aria-label", "Task " + (index + 1) + ", on " + tasks[index].on + (flags.has(index) ? ", finished" : ""));
        });
        save();
      }
      function go(index) {
        sitting.at = index;
        terminal.open(tasks[index].on);
        show();
        text.focus({ preventScroll: true });
      }
      go(sitting.at);
    }

    // ---- The end

    function finish(late) {
      time.stop();
      const { items, score, failed, runs, took } = sitting.finish();
      const passed = items.filter((item) => item.passed).length;
      remember(id, { run: null, last: { score, date: Date.now() } });

      const heading = make("p", "exam-score", score + "%");
      heading.tabIndex = -1;
      const outcome = make("section", "exam-outcome");
      outcome.append(heading, make("p", "exam-sum", (late ? "Time's up. " : "") + passed + " of " + items.length + " tasks done, in " + minutes(took) + "."));
      if (failed.length) outcome.append(make("p", "exam-warning", failed.join(" and ") + " didn’t start again, so none of its tasks count. Look at /etc/fstab and the boot settings first."));
      outcome.append(make("p", "exam-how", data.note));
      const again = make("div", "exam-start");
      again.append(button("Take it again", "btn btn--main", function () { begin(paper.start()); }));
      const topics = [...new Set(items.map(({ task }) => task.topic))];
      outcome.append(again, table(["Topic", "Tasks done"], topics.map(function (topic) {
        const mine = items.filter(({ task }) => task.topic === topic);
        return [topic, mine.filter((item) => item.passed).length + " of " + mine.length];
      })));

      const list = make("section", "exam-review");
      list.append(make("h2", "exam-heading", "Every task"));
      items.forEach(function ({ task, passed: ok }, index) {
        const box = make("details", "exam-item");
        box.open = !ok;
        const summary = make("summary");
        summary.append(make("span", "exam-mark" + (ok ? " is-right" : ""), ok ? "Done" : "Not done"), " ", rich(make("span", "", index + 1 + ". "), task.text.trim().split("\n")[0]));
        box.append(summary, ...describe(task.text).slice(1), make("p", "", "One way to do it, on " + task.on + ":"), make("pre", "", task.answer.trim()));
        list.append(box);
      });

      // The playbooks that stopped are open, because that's where to start looking.
      if (runs.length) {
        list.append(make("h2", "exam-heading", "What your playbooks said"));
        runs.forEach(function ({ command, ok, said }) {
          const box = make("details", "exam-item");
          box.open = !ok;
          const summary = make("summary");
          summary.append(make("span", "exam-mark" + (ok ? " is-right" : ""), ok ? "Finished" : "Stopped"), " ", make("code", "", command));
          box.append(summary, make("pre", "", said || "It printed nothing."));
          list.append(box);
        });
      }

      const body = make("div", "exam-body exam-body--results");
      body.append(outcome, list);
      const bar = make("header", "exam-bar");
      bar.append(make("p", "exam-title", data.title), make("p", "exam-count", "Your results"), button("Close", "btn", function () {
        dialog.close();
        const first = area.querySelector("button");
        if (first) first.focus();
      }));
      dialog.replaceChildren(bar, body);
      heading.focus({ preventScroll: true });
      idle();
    }

    idle();
  });
})();
