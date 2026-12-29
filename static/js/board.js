// The keyboards in the cheatsheet, one for each app: look a key up, or practice. static/js/practice.js has the
// rules. Phones have no keyboard, so practicing there means choosing between four answers.
(function () {
  const source = document.querySelector("[data-boards]");
  if (!source) return;

  const MODIFIERS = { ctrl: "Ctrl", opt: "Opt", shift: "Shift", cmd: "Cmd" };
  const TYPED = { Control: "ctrl", Alt: "opt", Shift: "shift", Meta: "cmd", " ": "space", Enter: "return", Backspace: "delete", Tab: "tab" };
  // How long a right answer stays up. Pressing the next key cuts it short.
  const PAUSE = 700;
  const HOW = "Press the keys one after another. Don’t hold them down.";
  const HELD = "One key at a time, so your browser doesn’t act on them.";

  const phone = window.phone.query;
  const apps = Shortcuts.read(source.textContent);
  const keyRows = document.querySelector("[data-key-rows]");
  const contents = Array.from(document.querySelectorAll("[data-toc] a"));

  function load() {
    try {
      return JSON.parse(localStorage.getItem("practice")) || {};
    } catch (error) {
      return {};
    }
  }

  function build(tag, className, ...children) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.append(...children);
    return element;
  }

  function buildButton(className, text, onClick) {
    const button = build("button", className, text);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  }

  function buildLine(shortcut) {
    return build("p", "board-line", build("span", "", shortcut.does), Shortcuts.draw(shortcut));
  }

  const capital = (word) => word[0].toUpperCase() + word.slice(1);
  const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");

  function setUp(area) {
    const app = apps.find((one) => one.id === area.dataset.board);
    const others = apps.filter((one) => one !== app).flatMap((one) => one.shortcuts);

    const bar = build("div", "board-bar");
    const say = build("div", "board-say");
    say.setAttribute("aria-live", "polite");
    const side = build("div", "board-side");
    const display = build("div", "board-display", say, side);
    display.dataset.tone = area.dataset.tone;
    const keyArea = build("div", "bench-keys board-keys", keyRows.content.cloneNode(true));
    area.append(bar, display, keyArea);

    const board = window.bigKeyboard(keyArea);
    const practice = new Practice(app, { shifted: board.shifted, saved: load()[app.id] });

    // Looking up: `layer` and `key` mean the same as on the home page.
    // Practicing: `held` has the modifiers pressed so far, `note` says how it's going, and `right` is the question
    // that was just answered, while it stays up. `choices` and `tapped` are for phones.
    const state = { layer: null, key: "", round: null, result: null, held: [], note: "", right: null, choices: [], tapped: [] };
    let timer;

    function save() {
      try {
        localStorage.setItem("practice", JSON.stringify({ ...load(), [app.id]: practice.save() }));
      } catch (error) {
        // Storage is blocked: the score lasts until the page closes.
      }
    }

    // Looking up

    function drawLayers() {
      const layers = [{ name: null, count: app.shortcuts.length }, ...app.layers];
      const row = build("div", "bench-layers", ...layers.map(function (layer) {
        const label = layer.name === null ? "Everything" : layer.name || "Single keys";
        const chip = buildButton("bench-chip", label, function () {
          openLayer(layer.name);
          render();
          bar.querySelector("[aria-pressed=true]").focus({ preventScroll: true });
        });
        chip.append(build("span", "bench-count", layer.count));
        chip.setAttribute("aria-pressed", String(layer.name === state.layer));
        return chip;
      }));
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", "Keys you press first");
      bar.replaceChildren(row);
    }

    const inLayer = (shortcut) => state.layer === null || shortcut.layer === state.layer;

    function openLayer(name) {
      state.layer = name;
      const stays = app.shortcuts.some((shortcut) => inLayer(shortcut) && shortcut.keys.includes(state.key));
      if (!stays) state.key = "";
    }

    function drawLookUp() {
      drawLayers();
      board.draw({
        shown: app.shortcuts.filter(inLayer),
        doors: board.doorsFrom(app, state.layer),
        held: state.layer ? state.layer.split(" ").map(board.idFor) : [],
        chosen: state.key,
        isKnown: (shortcut) => practice.known.has(shortcut.does),
      });

      const total = practice.questions.length;
      const { size } = practice.known;
      if (state.key) {
        const found = app.shortcuts.filter((shortcut) => inLayer(shortcut) && shortcut.keys.includes(state.key));
        say.replaceChildren(build("div", "board-lines", ...found.map(buildLine)));
      } else {
        say.replaceChildren(
          build("p", "board-ask", size === total ? "You know all of " + app.name : "How much " + app.name + " do you know?"),
          build("p", "board-note", phone.matches
            ? "You’re given an action, and pick the keys that do it."
            : "Press a lit key to look it up, or practice: you’re given an action, and press the keys that do it.")
        );
      }

      const full = build("span", "");
      full.style.width = (100 * size) / total + "%";
      const meter = build("div", "board-meter", full);
      meter.setAttribute("aria-hidden", "true");
      side.replaceChildren(
        build("p", "board-known", build("strong", "", size + " of " + total + " known"), practice.best ? " Best " + practice.best : ""),
        meter,
        buildButton("btn btn--main", "Practice " + app.name, () => start())
      );
    }

    // Practicing

    function start(only) {
      // The layers can take two rows and a round takes one, so the keys would move as it starts.
      bar.style.minHeight = bar.offsetHeight + "px";
      state.round = practice.start({ only: only });
      state.result = null;
      state.key = "";
      state.layer = null;
      ask();
      render();
      settleFocus();
    }

    function ask() {
      state.right = null;
      state.held = [];
      state.note = phone.matches ? "Which keys do it?" : HOW;
      state.tapped = [];
      if (phone.matches) state.choices = practice.choicesFor(state.round.question, others);
    }

    // Typing goes to the keyboard. Phones start from the question instead, which has to be on the screen.
    function settleFocus() {
      const target = phone.matches ? say.querySelector(".board-ask") : keyArea;
      target.focus({ preventScroll: true });
      if (phone.matches && area.getBoundingClientRect().top < 0) area.scrollIntoView();
    }

    // Once a right answer has been up long enough, or the next key is pressed.
    function moveOn() {
      clearTimeout(timer);
      if (!state.right) return;
      if (state.round.question) {
        // The time starts when the question can be read.
        state.round.ask();
        ask();
        render();
      } else {
        finish();
      }
      settleOnPhone();
    }

    function settleOnPhone() {
      if (phone.matches && say.querySelector(".board-ask")) settleFocus();
    }

    function finish() {
      state.result = { ...state.round.finish(), round: state.round };
      state.round = null;
      state.right = null;
      save();
      render();
      side.querySelector("button").focus({ preventScroll: true });
    }

    function stop() {
      clearTimeout(timer);
      if (state.round) save();
      state.round = null;
      state.result = null;
      state.right = null;
      render();
      side.querySelector("button").focus({ preventScroll: true });
    }

    function hear(question, { result, points, isQuick, did }) {
      if (result === "right") {
        state.right = question;
        state.note = "Right" + (points ? ", +" + points + (isQuick ? " with 5 for being quick" : "") : "") + ".";
        timer = setTimeout(moveOn, PAUSE);
      } else if (result === "more") {
        state.note = "So far, so good.";
      } else {
        // On phones the answer they tapped says what it does.
        const what = did && !phone.matches ? "That’s “" + did.does + "”. " : "Not that one. ";
        state.note = what + (result === "shown" ? "Here’s the answer." : "Try again.");
      }
      render();
    }

    function press(key, held) {
      const { round } = state;
      const { question } = round;
      const stroke = { mods: held, key: key };
      state.held = [];
      state.pressed = [...round.typed, stroke];
      hear(question, round.press(stroke));
    }

    function hold(name) {
      state.held = state.held.includes(name) ? state.held.filter((one) => one !== name) : [...state.held, name];
      render();
    }

    function choose(shortcut) {
      const { round } = state;
      const { question } = round;
      state.tapped.push(shortcut);
      hear(question, round.choose(shortcut));
      if (!state.right) settleFocus();
    }

    function drawMarks() {
      const { round } = state;
      const now = state.right ? round.marks.length - 1 : round.marks.length;
      const marks = build("div", "board-marks", ...round.questions.map(function (question, at) {
        const mark = round.marks[at];
        const box = build("span", "board-mark" + (mark ? " is-" + mark : "") + (at === now ? " is-now" : ""), mark ? (mark === "shown" ? "✕" : "✓") : "");
        return box;
      }));
      marks.setAttribute("aria-hidden", "true");
      bar.replaceChildren(marks, build("p", "board-score",
        build("span", "", now + 1 + " of " + round.questions.length),
        build("span", "", plural(round.points, "point")),
        build("span", "", round.streak + " in a row")));
    }

    function capsFor({ mods, key }) {
      return [...mods, ...(key ? [key.length > 1 ? capital(key) : key] : [])].map((label) => build("kbd", "cap", label));
    }

    function drawRound() {
      const { round, right } = state;
      const question = right || round.question;
      drawMarks();

      const title = build("p", "board-ask", question.does);
      title.tabIndex = -1;
      const row = build("div", "board-row");
      if (!phone.matches) {
        const typed = right ? state.pressed : [...round.typed, ...(state.held.length ? [{ mods: state.held }] : [])];
        if (typed.length) row.append(build("span", "caps", ...typed.flatMap(capsFor)));
        if (!right && round.isShown && !typed.length) row.append(Shortcuts.draw(question.answers[0].shortcut));
      }
      row.append(build("span", "board-note", state.note));
      say.replaceChildren(title, row);
      if (phone.matches) say.append(build("div", "board-choices", ...state.choices.map(drawChoice)));

      const show = buildButton("btn", "Show me", function () {
        moveOn();
        if (!state.round) return;
        state.round.show();
        state.held = [];
        state.note = "Here’s the answer.";
        render();
        settleFocus();
      });
      show.disabled = Boolean(right) || round.isShown;
      side.replaceChildren(show, buildButton("btn", "Stop", stop));
      drawBlankKeys();
    }

    function drawChoice(shortcut) {
      const { round, right } = state;
      const isAnswer = (right || round.question).answers.some((answer) => answer.shortcut === shortcut);
      const isTapped = state.tapped.includes(shortcut);
      const button = buildButton("board-choice", "", function () {
        if (state.right) moveOn();
        else if (!isTapped) choose(shortcut);
      });
      if (isTapped && !isAnswer) {
        button.append(build("span", "", shortcut.does));
        button.setAttribute("aria-disabled", "true");
      }
      button.append(Shortcuts.draw(shortcut));
      button.classList.toggle("is-right", isAnswer && (Boolean(right) || round.isShown));
      return button;
    }

    // No actions and nothing lit, except the keys to press once the answer is showing.
    function drawBlankKeys() {
      const { round, right } = state;
      const wanted = right ? null : round.hint;
      const last = right && state.pressed ? state.pressed[state.pressed.length - 1] : null;
      board.keys.forEach(function (key) {
        const id = key.dataset.key;
        const name = id.replace("-right", "");
        const mod = MODIFIERS[name];
        const isLit = (wanted && (mod ? wanted.mods.split(" ").includes(mod) : wanted.keys.includes(id)))
          || (last && (mod ? last.mods.includes(mod) : last.key === id));
        key.classList.remove("is-door", "is-chosen", "is-known");
        key.classList.toggle("is-lit", Boolean(isLit));
        key.classList.toggle("is-down", Boolean(mod) && state.held.includes(mod));
        key.querySelector(".key-more").textContent = "";
        key.querySelector(".key-does").textContent = "";
        key.disabled = id === "fn" || id === "caps";
        key.tabIndex = -1;
        key.removeAttribute("aria-hidden");
        key.setAttribute("aria-label", name);
        if (mod) key.setAttribute("aria-pressed", String(state.held.includes(mod)));
      });
    }

    function drawResult() {
      const { first, missed, isBest, round } = state.result;
      const { points, questions, longest } = round;
      drawLayers();
      board.draw({ shown: app.shortcuts, isKnown: (shortcut) => practice.known.has(shortcut.does) });

      const facts = [plural(points, "point") + (isBest ? ", your best so far" : "")];
      if (longest > 1) facts.push(longest + " in a row");
      facts.push(practice.known.size + " of " + practice.questions.length + " known");
      say.replaceChildren(
        build("p", "board-ask", first + " of " + questions.length + " right first time"),
        build("p", "board-note", facts.join(". ") + "."),
        build("div", "board-lines", ...missed.map((question) => buildLine(question.answers[0].shortcut)))
      );
      side.replaceChildren(
        buildButton("btn btn--main", "Play again", () => start()),
        ...(missed.length ? [buildButton("btn", missed.length === 1 ? "Try the one you missed" : "Try the " + missed.length + " you missed", () => start(missed))] : []),
        buildButton("btn", "Done", stop)
      );
    }

    function render() {
      const isPracticing = Boolean(state.round);
      area.classList.toggle("is-practicing", isPracticing);
      keyArea.setAttribute("role", isPracticing ? "application" : "group");
      keyArea.setAttribute("aria-label", isPracticing
        ? "Keyboard. Press the keys for the action, one after another. Escape stops."
        : app.name + " keyboard. Type a lit key or use the arrow keys to look it up.");
      if (isPracticing) {
        keyArea.tabIndex = 0;
        drawRound();
        return;
      }
      keyArea.removeAttribute("tabindex");
      bar.style.minHeight = "";
      board.keys.forEach((key) => key.removeAttribute("aria-pressed"));
      if (state.result) drawResult();
      else drawLookUp();
      drawContents();
    }

    // How many are known, beside the app's name under "On this page".
    function drawContents() {
      const link = contents.find((one) => one.hash === "#" + app.anchor);
      if (link && practice.known.size) link.dataset.known = practice.known.size + "/" + practice.questions.length;
      else if (link) delete link.dataset.known;
    }

    keyArea.addEventListener("click", function (event) {
      const key = event.target.closest("[data-key]");
      if (!state.round || !key || key.disabled) return;
      moveOn();
      if (!state.round) return;
      const name = key.dataset.key.replace("-right", "");
      if (MODIFIERS[name]) hold(MODIFIERS[name]);
      else press(name, state.held);
      keyArea.focus({ preventScroll: true });
    });

    keyArea.addEventListener("keydown", function (event) {
      if (!state.round || event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        stop();
        return;
      }
      const name = TYPED[event.key] || board.idFor(event.key);
      if (!board.keys.some((key) => key.dataset.key === name && !key.disabled)) return;
      if (event.repeat) {
        event.preventDefault();
        return;
      }

      if (MODIFIERS[name]) {
        moveOn();
        if (state.round) hold(MODIFIERS[name]);
        return;
      }

      // Held down, it belongs to the browser. Only the app's own shortcuts are kept from it, because those are the
      // ones someone presses here by habit.
      const down = [event.ctrlKey && "Ctrl", event.altKey && "Opt", event.shiftKey && "Shift", event.metaKey && "Cmd"].filter(Boolean);
      if (event.ctrlKey || event.altKey || event.metaKey) {
        if (practice.uses({ mods: down, key: name })) event.preventDefault();
        state.held = down;
        state.note = HELD;
        render();
        return;
      }

      // Shift can be held, because it only makes a capital. A character such as "|" needs it too.
      const needsShift = event.shiftKey || Boolean(board.shifted[event.key]);
      const held = needsShift && !state.held.includes("Shift") ? [...state.held, "Shift"] : state.held;
      // Tab still leaves the keyboard, unless it's the answer or comes after Ctrl, Opt or Cmd.
      if (name === "tab" && !state.right && !state.round.isNext({ mods: held, key: name }) && !held.some((mod) => mod !== "Shift")) return;
      if (name === "tab" && state.right) return;
      event.preventDefault();
      moveOn();
      if (state.round) press(name, held);
    });

    // A modifier shouldn't still be down when you come back.
    keyArea.addEventListener("focusout", function (event) {
      if (!state.round || !state.held.length || keyArea.contains(event.relatedTarget)) return;
      state.held = [];
      render();
    });

    window.listenForKeys(
      keyArea,
      function lookUp(key) {
        const id = key.dataset.key;
        const door = board.doorsFrom(app, state.layer)[id];
        state.result = null;
        state.key = key.classList.contains("is-lit") ? id : "";
        if (door) openLayer(door.name);
        render();
        board.focus(board.keys.find((one) => one.dataset.key === id && !one.disabled) ? id : board.keys.find((one) => !one.disabled).dataset.key);
      },
      function move(key) {
        state.result = null;
        state.key = key.classList.contains("is-lit") ? key.dataset.key : "";
        render();
        board.focus(key.dataset.key);
      },
      () => Boolean(state.round)
    );

    phone.addEventListener("change", function () {
      clearTimeout(timer);
      Object.assign(state, { round: null, result: null, right: null });
      render();
    });

    render();
  }

  document.querySelectorAll("[data-board]").forEach(setUp);
})();
