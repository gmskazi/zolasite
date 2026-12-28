// The practice terminal in the CCNA guides. lab-session.js runs the lab; this draws its consoles and task
// list. exam.js uses the same terminal for its labs. Nothing typed here is saved or sent anywhere.
//
// On phones a lab fills the screen, one task at a time, and commands are built by tapping: the words that can
// come next, or a number pad. The phone's own keyboard only opens for names.
(function () {
  "use strict";

  const { IOS } = window;
  const phone = window.phone.query;

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Clearing a lab loses everything, so the button asks once first.
  function clears(node, session, restart) {
    let sure;
    function calm() {
      clearTimeout(sure);
      sure = null;
      node.textContent = "Start again";
    }
    node.addEventListener("click", function () {
      if (sure || session.untouched) {
        calm();
        restart();
        return;
      }
      node.textContent = "Clear this lab?";
      sure = setTimeout(calm, 5000);
    });
  }

  // Draws a terminal for a lab session in `area`, and gives { open, restart }. Options:
  //   now      an element to show under the device names
  //   changed  called when a command finishes a task, and when the lab starts again
  //   ticks    true to say in the terminal when a task is done, on phones
  function terminal(area, session, options) {
    const { lab } = session;
    const changed = options.changed || function () {};

    // ---- Parts of the terminal

    const tabs = make("div", "lab-tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Devices");
    const screens = make("div", "lab-screens");
    const form = make("form", "lab-line");
    const prompt = make("label", "lab-prompt");
    const input = make("input");
    input.id = "lab-input-" + lab.id;
    prompt.htmlFor = input.id;
    Object.assign(input, { type: "text", autocomplete: "off", spellcheck: false, enterKeyHint: "send" });
    input.setAttribute("autocapitalize", "none");
    input.setAttribute("autocorrect", "off");
    form.append(prompt, input);

    const keys = make("div", "lab-keys");
    function button(label, about, action) {
      const node = make("button", "btn", label);
      node.type = "button";
      if (about) node.setAttribute("aria-label", about);
      node.addEventListener("click", action);
      keys.append(node);
      return node;
    }
    button("?", "List what can come next", function () { help(); input.focus(); });
    button("Tab", "Finish this word", function () { finish(); input.focus(); });
    button("↑", "Previous command", function () { recall(-1); input.focus(); });
    clears(button("Start again", "", function () {}), session, function () {
      restart();
      ready();
    });

    // Phones: what to tap next, and the keys that are always there.
    const next = make("div", "lab-next");
    const taps = make("div", "lab-taps");
    const tapUndo = tapKey("Undo", "", function () { put(IOS.Session.undo(input.value)); });
    const tapLast = tapKey("Last", "Previous command", function () { recall(-1); });
    const tapSpace = tapKey("Space", "", function () { put(input.value + " "); });
    const tapRun = tapKey("Run", "", function () { form.requestSubmit(); });
    taps.append(tapUndo, tapLast, tapSpace, tapRun);

    const about = make("p", "lab-about", "Press Enter to run a command, ? to see what can come next, Tab to finish a word, and Esc to clear the line. It only knows the commands in these guides, and it resets when you reload the page.");
    area.replaceChildren(tabs, ...(options.now ? [options.now] : []), screens, form, next, taps, keys, about);

    // ---- The consoles, and switching between them

    let views = {};
    let current;

    function draw() {
      views = {};
      tabs.replaceChildren();
      screens.replaceChildren();
      lab.consoles.forEach(function (name) {
        const tab = make("button", "lab-tab", name);
        tab.type = "button";
        tab.addEventListener("click", function () { open(name); ready(); });
        const screen = make("div", "lab-screen");
        Object.assign(screen, { tabIndex: 0, hidden: true });
        screen.setAttribute("role", "log");
        screen.setAttribute("aria-label", name + " output");
        screen.addEventListener("click", function () {
          if (!String(window.getSelection())) ready();
        });
        screen.append(make("div", "lab-note", session.welcome(name)));
        tabs.append(tab);
        screens.append(screen);
        views[name] = { tab, screen, draft: "" };
      });
      input.value = "";
      open(lab.consoles[0]);
    }

    function restart() {
      session.restart();
      draw();
      changed();
    }

    // Ready to type. On a phone that would open its keyboard over the ones here.
    function ready() {
      if (!phone.matches) input.focus({ preventScroll: true });
    }

    function open(name) {
      if (current) views[current].draft = input.value;
      current = name;
      for (const [key, view] of Object.entries(views)) {
        view.screen.hidden = key !== name;
        view.tab.setAttribute("aria-pressed", String(key === name));
      }
      input.value = views[name].draft;
      renew();
      const { screen } = views[name];
      screen.scrollTop = screen.scrollHeight;
    }

    // The prompt changes with the mode, and a password isn't shown.
    function renew() {
      const asked = session.asking(current);
      const secret = Boolean(asked && asked.secret);
      prompt.textContent = session.prompt(current);
      input.classList.toggle("is-secret", secret);
      input.setAttribute("aria-label", secret ? "Password" : "Command for " + current + ", at " + session.prompt(current).trim());
      suggest();
    }

    // ---- Tapping, on phones

    function tapKey(label, about, action) {
      const node = make("button", "lab-tap", label);
      node.type = "button";
      if (about) node.setAttribute("aria-label", about);
      // Keeps the phone's keyboard as it is, open or closed.
      node.addEventListener("pointerdown", function (event) { event.preventDefault(); });
      node.addEventListener("mousedown", function (event) { event.preventDefault(); });
      node.addEventListener("click", action);
      return node;
    }

    function put(line) {
      input.value = line;
      suggest();
    }

    // Draws the words that can come next, or a pad when it's a number or an address. `pad` asks for the pad
    // where both would fit.
    function suggest(pad) {
      if (!phone.matches) return;
      const line = input.value;
      const asked = session.asking(current);
      const offer = session.offers(current, line);
      const { words, keys: digits, typed, ends } = offer;
      tapRun.classList.toggle("is-lit", ends);
      tapUndo.disabled = !line;
      tapSpace.disabled = !line || /\s$/.test(line);

      const isPad = Boolean(digits) && (pad || !words.length || /\S$/.test(line));
      const letters = tapKey("abc", "Type it on the keyboard", function () { input.focus(); });
      next.className = "lab-next" + (isPad ? " lab-pad" : "");
      next.setAttribute("role", "group");
      next.setAttribute("aria-label", isPad ? "Numbers" : "What can come next");
      next.style.setProperty("--keys", digits.length > 14 ? 6 : 5);

      if (isPad) {
        next.replaceChildren(...Array.from(digits, function (key) {
          return tapKey(key, { ".": "Dot", "/": "Slash", ",": "Comma", "-": "Dash", ":": "Colon" }[key], function () { put(input.value + key); });
        }));
        if (digits.length < 18) next.append(letters);
        return;
      }

      next.replaceChildren(...words.map(function (word) {
        return tapKey(word, "", function () { put(IOS.Session.add(input.value, word)); });
      }));
      if (digits) next.append(tapKey("123", "Type a number", function () { suggest(true); }));
      if (typed || asked) next.append(letters);
      if (!words.length) next.prepend(make("p", "", hint(asked, typed, ends)));
      next.scrollTop = 0;
    }

    function hint(asked, typed, ends) {
      if (asked && asked.secret) return "Type the password, then tap Run.";
      if (asked) return ends ? "Tap Run to accept what it suggests, or type an answer first." : "Type the answer, then tap Run.";
      if (typed === "Name") return "This is a name you choose, so type it.";
      if (typed) return /^(Text|Name)/.test(typed) ? "This is your own text, so type it." : "Type this one. " + typed + ".";
      return ends ? "That’s a whole command. Tap Run." : "Nothing fits after that. Undo takes the last word off.";
    }

    // ---- Printing

    function print(before, line, out, tick) {
      const { screen } = views[current];
      const entry = make("div", "lab-entry");
      const typed = make("div");
      typed.append(make("span", "lab-prompt", before), " " + line);
      entry.append(typed);
      // A sentence can wrap on a phone. Tables can't, or their columns wouldn't line up.
      if (out) entry.append(make("div", out.includes("\n") ? "lab-out" : "lab-out is-sentence", out));
      if (tick) entry.append(make("div", "lab-tick", tick));
      screen.append(entry);
      screen.scrollLeft = 0;
      settle();
    }

    // Shows the latest output. Long output starts at its first line, so nothing scrolls past unread.
    function settle() {
      const { screen } = views[current];
      const entry = screen.lastElementChild;
      screen.scrollTop = entry && entry.offsetHeight > screen.clientHeight ? entry.offsetTop - screen.offsetTop : screen.scrollHeight;
    }
    // A longer task or a phone's keyboard leaves less room, which would hide the end of it.
    new ResizeObserver(function () {
      if (current && phone.matches) settle();
    }).observe(screens);

    function run(line) {
      const result = session.run(current, line);
      if (result.error) console.error(result.error);
      const tick = options.ticks && phone.matches && result.ticked.map((index) => "Task " + (index + 1) + " done.").join(" ");
      print(result.prompt, result.text, result.out, tick);
      if (result.ticked.length) changed();
      renew();
    }

    // ---- Keys

    function help(at) {
      const text = input.value.slice(0, at === undefined ? input.value.length : at);
      const out = session.help(current, text);
      if (out !== null) print(session.prompt(current), text + "?", out);
    }

    function finish() {
      put(session.complete(current, input.value));
    }

    function recall(step) {
      const line = session.recall(current, step);
      if (line === null) return;
      put(line);
      input.setSelectionRange(line.length, line.length);
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const text = input.value;
      input.value = "";
      run(text);
    });

    // "?" answers straight away, as on a real device. An input event also catches phone keyboards.
    input.addEventListener("input", function () {
      const at = input.value.indexOf("?");
      if (at < 0 || session.asking(current)) {
        suggest();
        return;
      }
      input.value = input.value.replace("?", "");
      input.setSelectionRange(at, at);
      help(at);
    });

    input.addEventListener("keydown", function (event) {
      if (event.isComposing) return;
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        recall(event.key === "ArrowUp" ? -1 : 1);
      } else if (event.key === "Tab" && !event.shiftKey && input.value) {
        // On an empty line, Tab moves on as it does everywhere else.
        event.preventDefault();
        finish();
      } else if (event.key === "Escape") {
        put("");
      } else if (event.key.toLowerCase() === "z" && event.ctrlKey && !event.metaKey && prompt.textContent.includes("(")) {
        event.preventDefault();
        input.value = "";
        run("end");
      }
    });

    // Several pasted lines run one after another. The last waits for Enter.
    input.addEventListener("paste", function (event) {
      const text = event.clipboardData.getData("text");
      if (!text.includes("\n")) return;
      event.preventDefault();
      const lines = IOS.Session.lines(text);
      const last = lines.pop();
      lines.forEach(run);
      put(last);
    });

    phone.addEventListener("change", function () { suggest(); });
    draw();
    return { open, restart };
  }

  Object.assign(IOS, { make, terminal });

  // ---- The practice labs

  document.querySelectorAll(".lab").forEach(function (root) {
    const session = new IOS.Session(JSON.parse(root.querySelector("script").textContent));
    const { tasks } = session.lab;
    const progress = root.querySelector("[data-lab-progress]");
    const items = [...root.querySelectorAll(".lab-tasks > li")];
    const now = make("p", "lab-now");

    // On phones the guide has a button to open the lab, and the tasks come one at a time.
    const launch = make("div", "lab-launch");
    const start = make("button", "btn btn--main");
    const again = make("button", "btn", "Start again");
    const note = make("p", "list-note");
    start.type = "button";
    again.type = "button";
    launch.append(start, again, note);
    root.querySelector(".lab-head").after(launch);
    root.classList.add("is-live");

    function show() {
      const { done, next } = session;
      const count = done.filter(Boolean).length;
      items.forEach(function (item, index) {
        item.classList.toggle("is-done", done[index]);
        item.classList.toggle("is-next", index === next);
        if (index === next) item.setAttribute("aria-current", "step");
        else item.removeAttribute("aria-current");
      });
      progress.textContent = count === done.length
        ? "All " + count + " done. For more practice, start again and don't open the answers."
        : count + " of " + done.length + " done";
      now.textContent = next < 0 ? "All done." : "Task " + (next + 1) + ", on " + tasks[next].on + ": " + tasks[next].text;
      start.textContent = count && next >= 0 ? "Carry on with the lab" : "Open the lab";
      again.hidden = session.untouched;
      note.textContent = count ? (next < 0 ? "All " + count : count + " of " + done.length) + " done" : done.length + " tasks on simulated Cisco gear";
      full.show();
    }

    const area = root.querySelector("[data-lab-terminal]");
    const full = fullScreen(root, area, session, show);
    const parts = terminal(area, session, { now, changed: show, ticks: true });
    clears(again, session, parts.restart);
    start.addEventListener("click", function () { full.open(parts); });
    show();
    // A link from the Labs page goes straight in.
    if (phone.matches && window.location.hash === "#" + root.id) full.open(parts, true);
  });

  // A lab over the whole screen: the task, then its terminal, which moves in here and back again.
  function fullScreen(root, area, session, closed) {
    const { id, title, tasks } = session.lab;
    const home = area.nextElementSibling;
    const dialog = make("dialog", "lab-dialog");
    dialog.setAttribute("aria-label", title);
    const head = make("div", "lab-task");
    const row = make("div", "lab-task-row");
    const count = make("p", "list-note");
    count.setAttribute("role", "status");
    const reveal = make("button", "chip", "Show me");
    const close = make("button", "chip", "Close");
    const text = make("p", "lab-task-text");
    const answer = make("pre");
    answer.id = "lab-answer-" + id;
    answer.tabIndex = 0;
    reveal.type = "button";
    close.type = "button";
    reveal.setAttribute("aria-controls", answer.id);
    row.append(count, reveal, close);
    head.append(row, text, answer);
    dialog.append(head);
    document.body.append(dialog);
    let shown = -1;

    function peek(open) {
      answer.hidden = !open;
      reveal.setAttribute("aria-expanded", String(open));
      reveal.textContent = open ? "Hide" : "Show me";
    }

    function show() {
      const { next } = session;
      if (next !== shown) peek(false);
      shown = next;
      reveal.hidden = next < 0;
      count.textContent = next < 0 ? "Finished" : "Task " + (next + 1) + " of " + tasks.length + ", on " + tasks[next].on;
      text.textContent = next < 0 ? "All " + tasks.length + " tasks are done. Close the lab to go back to the guide." : tasks[next].text;
      answer.textContent = next < 0 ? "" : tasks[next].answer.trim();
    }

    // Going back closes the lab, not the guide. A lab that opened with the page has no step of its own, and the
    // guide behind it hasn't been read yet, so closing it goes to the lab's place there.
    let fromLink = false;
    function open(parts, withPage) {
      fromLink = Boolean(withPage);
      dialog.append(area);
      if (session.next >= 0) parts.open(tasks[session.next].on);
      if (!withPage) window.history.pushState({ lab: id }, "");
      dialog.showModal();
    }
    window.addEventListener("popstate", function () {
      if (dialog.open) dialog.close();
    });
    dialog.addEventListener("close", function () {
      root.insertBefore(area, home);
      if (window.history.state && window.history.state.lab === id) window.history.back();
      closed();
      if (fromLink) root.scrollIntoView();
    });
    close.addEventListener("click", function () { dialog.close(); });
    reveal.addEventListener("click", function () { peek(answer.hidden); });
    phone.addEventListener("change", function () {
      if (dialog.open) dialog.close();
    });

    return { open, show };
  }
})();
