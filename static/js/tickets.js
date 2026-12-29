// Draws the fault tickets: the panel where you take one, what there is to fix with a clock running, and how many points
// it earned. ticket-desk.js has the rules. The open ticket and your best tries are kept in this browser, and nothing
// is sent anywhere.
(function () {
  "use strict";

  const root = document.querySelector("[data-tickets]");
  if (!root) return;

  const { Lab, TicketDesk } = window;
  const { make, rich } = Lab;
  const { button, sureButton, clock, plural, remember, room, table, keepTyping } = window.ExamParts;

  const data = JSON.parse(root.querySelector("[data-tickets-data]").textContent);
  const desk = new TicketDesk(data);
  const area = root.querySelector("[data-tickets-start]");
  const network = root.querySelector("[data-tickets-network]");
  const done = root.querySelector("[data-tickets-fixed]");
  const kept = { best: {}, last: "", run: null, ...remember(data.id) };
  let ticket = null;
  let ticking = null;
  const dialog = room("Fault ticket", () => Boolean(ticket && !ticket.ended));

  const code = (tag, text) => rich(make(tag), text);
  const time = (ms) => clock(Math.floor(ms / 1000) * 1000);
  const points = (count) => plural(count, "point");
  const sum = (faults) => faults.reduce((total, { id }) => total + (kept.best[id] ? kept.best[id].points : 0), 0);

  function keep(changes) {
    Object.assign(kept, changes);
    remember(data.id, changes);
  }

  function take(level) {
    begin(desk.start(desk.deal(level, kept)));
  }

  // Some games run real Python, which is several megabytes, so it's only fetched when you take a ticket.
  const python = (data.network.needs || []).includes("python") ? window.RHEL.python : null;
  let loaded = !python;

  function fetchFirst(say, then) {
    if (loaded) {
      then();
      return;
    }
    area.querySelectorAll("button").forEach((node) => { node.disabled = true; });
    say.textContent = "Loading Python. It’s about " + python.size + ", and it’s only needed once.";
    python.load().then(function () {
      loaded = true;
      idle();
      then();
    }, function (error) {
      console.error(error);
      idle("Python didn’t load. Check your connection, then try again.");
    });
  }

  // ---- The start panel, and what's been fixed

  function idle(problem) {
    const saved = desk.resume(kept.run);
    const row = make("div", "exam-start");
    const say = make("p", "exam-how", problem || (loaded ? "" : "This game runs real Python on your device. Taking a ticket downloads it, about " + python.size + "."));
    say.setAttribute("role", "status");
    if (saved) {
      row.append(
        button("Carry on", "btn btn--main", function () { fetchFirst(say, function () { begin(saved); }); }),
        sureButton("Give up", "Give up on it?", function () { begin(saved); finish(null); }),
        make("p", "", "You have a ticket open from " + saved.fault.from + ". The clock is at " + time(saved.took()) + "."),
      );
    } else {
      const next = desk.next(kept.best);
      desk.levels.forEach(function ({ name }, index) {
        row.append(button(name, "btn" + (index + 1 === next ? " btn--main" : ""), function () { fetchFirst(say, function () { take(index + 1); }); }));
      });
    }
    area.replaceChildren(row, table(["Level", "Fixed", "Your points"], desk.levels.map(function ({ name }, index) {
      const all = desk.at(index + 1);
      return [name, all.length - desk.left(index + 1, kept.best).length + " of " + all.length, String(sum(all))];
    })), make("p", "exam-how", "You get a random fault, and the ones you haven’t fixed come first. Your best try at each one counts."), ...(say.textContent ? [say] : []));

    const fixed = data.faults.filter(({ id }) => kept.best[id]);
    done.hidden = !fixed.length;
    done.querySelector("ul").replaceChildren(...fixed.map(function ({ id, title, guide }) {
      const best = kept.best[id];
      const { number, tone, title: name, url } = data.guides[guide];
      const item = make("li");
      const link = make("a", "list-row");
      link.href = url;
      const cap = make("span", "cap", number);
      cap.dataset.tone = tone;
      cap.setAttribute("aria-hidden", "true");
      const text = make("span", "", title);
      text.append(make("span", "list-note", name));
      link.append(cap, text, make("span", "list-note", points(best.points) + ", in " + time(best.took)));
      item.append(link);
      return item;
    }));
  }

  // ---- Working on one

  function save() {
    if (!ticket.ended) keep({ run: ticket.save() });
  }

  function begin(next) {
    ticket = next;
    const { fault, level, cost } = ticket;
    keep({ last: fault.id });

    const bar = make("header", "exam-bar");
    const worth = make("p", "exam-count");
    const watch = make("p", "exam-clock");
    watch.setAttribute("role", "timer");
    bar.append(make("p", "exam-title", "Fault ticket"), worth, watch, sureButton("Give up", "Give up on it?", function () { finish(null); }));

    const body = make("div", "exam-body exam-body--lab exam-body--paper exam-body--ticket");
    const ask = make("div", "exam-ask");
    const text = make("div", "paper-task");
    text.tabIndex = -1;
    text.append(code("p", fault.text));
    const row = make("div", "paper-row");
    const hint = button("", "btn", function () {
      ticket.hint();
      save();
      show();
    });
    row.append(button("Close the ticket", "btn btn--main", close), hint);
    const said = make("div", "ticket-said");
    said.setAttribute("role", "status");
    const hints = make("ol", "ticket-hints");
    hints.setAttribute("aria-live", "polite");
    hints.setAttribute("aria-label", "Hints");

    const plan = make("details", "ticket-plan");
    plan.append(make("summary", "", data.page.heading), network.cloneNode(true));
    plan.open = !window.phone.query.matches;
    ask.append(make("p", "paper-where", "From " + fault.from), text, row, said, hints, plan);

    const screen = make("div", "lab-terminal");
    const side = make("div", "exam-answer");
    side.append(screen);
    body.append(ask, side);
    dialog.replaceChildren(bar, body);
    if (!dialog.open) dialog.showModal();

    function tick() {
      watch.textContent = time(ticket.took());
      worth.textContent = level.name + ", worth " + ticket.score().total + " now";
    }

    function show() {
      const left = fault.hints.length - ticket.hints;
      hint.hidden = !left;
      hint.textContent = "Hint, for " + points(cost.hint);
      hints.replaceChildren(...ticket.shown.map((one) => code("li", one)));
      hints.hidden = !ticket.hints;
      tick();
    }

    function close() {
      const { fixed, still, fresh } = ticket.close();
      if (fixed) {
        finish(ticket.score());
        return;
      }
      const list = (heading, services) => {
        if (!services.length) return [];
        const items = make("ul");
        services.forEach(({ broken }) => items.append(code("li", broken)));
        return [make("p", "", heading), items];
      };
      said.replaceChildren(
        ...list("It isn’t fixed yet, so that cost " + points(cost.early) + ".", still),
        ...list(still.length ? "This worked before you started:" : "The fault is gone, but something else broke, so that cost " + points(cost.early) + ".", fresh),
      );
      save();
      tick();
    }

    Lab.terminal(screen, ticket.session, {
      typed: save,
      changed: save,
      about: "What you type is kept until you close the ticket. Start again puts the " + data.page.things + " back to how you found " + (/s$/.test(data.page.things) ? "them" : "it") + ".",
    });
    keepTyping(body);
    clearInterval(ticking);
    ticking = setInterval(tick, 500);
    save();
    show();
    text.focus({ preventScroll: true });
  }

  // ---- The end. `score` is null when it was handed back.

  function finish(score) {
    clearInterval(ticking);
    if (!score) ticket.giveUp();
    const { fault, hints, early } = ticket;
    const took = ticket.took();
    const before = kept.best[fault.id];
    const level = fault.level;
    const wasLeft = desk.left(level, kept.best).length;
    if (score && (!before || score.total > before.points)) keep({ best: { ...kept.best, [fault.id]: { points: score.total, took, hints } } });
    keep({ run: null });

    const total = make("p", "exam-score", String(score ? score.total : 0));
    total.tabIndex = -1;
    total.append(make("span", "ticket-unit", score && score.total === 1 ? " point" : " points"));
    const outcome = make("section", "exam-outcome");
    outcome.append(total, make("p", "exam-sum", score
      ? "Fixed in " + time(took) + (hints ? ", with " + plural(hints, "hint") : ", without a hint") + "."
      : "You gave this one back after " + time(took) + ". It’ll come up again."));
    if (score && before) outcome.append(make("p", "exam-how", score.total > before.points ? "Your best before was " + before.points + "." : "Your best is still " + before.points + "."));
    if (score && wasLeft && !desk.left(level, kept.best).length) outcome.append(make("p", "exam-warning", "That’s every " + ticket.level.name.toLowerCase() + " fault fixed."));

    const again = make("div", "exam-start");
    again.append(button("Next ticket", "btn btn--main", function () { take(score ? desk.next(kept.best) : level); }), button("Back to the tickets", "btn", leave));
    outcome.append(again);
    if (score) {
      outcome.append(table(["What counted", "Points"], [
        [ticket.level.name + " ticket", String(score.base)],
        ...(score.hints ? [[plural(hints, "hint"), "−" + score.hints]] : []),
        ...(score.early ? [["Closed too early" + (early > 1 ? ", " + early + " times" : ""), "−" + score.early]] : []),
        ["Quick fix", "+" + score.quick],
        ["Total", String(score.total)],
      ]));
    }

    const answer = make("section", "exam-review ticket-answer");
    answer.append(make("h2", "exam-heading", fault.title), code("p", fault.about), make("h3", "", "One way to find it"));
    const steps = make("ol", "ticket-hints");
    fault.hints.forEach((one) => steps.append(code("li", one)));
    answer.append(steps, make("h3", "", "One way to fix it"));
    fault.fix.forEach(function ({ on, commands }) {
      answer.append(make("p", "", "On " + on + ":"), make("pre", "", commands.trim()));
    });
    const more = make("p", "", "The guide for this is ");
    const link = make("a", "", data.guides[fault.guide].title);
    link.href = data.guides[fault.guide].url;
    more.append(link, ".");
    answer.append(more);

    const body = make("div", "exam-body exam-body--results");
    body.append(outcome, answer);
    const bar = make("header", "exam-bar");
    bar.append(make("p", "exam-title", "Fault ticket"), make("p", "exam-count", "From " + fault.from), button("Close", "btn", leave));
    dialog.replaceChildren(bar, body);
    total.focus({ preventScroll: true });
    idle();
  }

  function leave() {
    dialog.close();
    const first = area.querySelector("button");
    if (first) first.focus();
  }

  idle();
})();
