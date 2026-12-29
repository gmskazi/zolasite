// The practice terminal in the study guides. lab-session.js runs the Cisco labs and rhel-session.js the Linux
// ones, and both are used the same way. This draws the consoles and the task list. exam.js and
// paper.js use the same terminal. Nothing typed in a lab is saved or sent anywhere.
//
// On phones a lab fills the screen, one task at a time, and commands are built by tapping: the words that can
// come next, or a number pad. The phone's own keyboard only opens for names.
(function () {
  "use strict";

  // Which kind of lab this is. A Linux lab has `setups`, and a Cisco one has `setup`.
  const session = (data, options) => new (data.setups ? window.RHEL : window.IOS).Session(data, options);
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
  //   typed    called after everything that's typed
  //   ticks    true to say in the terminal when a task is done, on phones
  //   kept     true when what's typed is saved, which leaves out "Start again"
  //   about    what happens to what's typed, if it isn't one of the usual two
  function terminal(area, session, options) {
    const { lab } = session;
    const { ways } = session.constructor;
    const changed = options.changed || function () {};

    // ---- Parts of the terminal

    const tabs = make("div", "lab-tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", ways.machines);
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
    function button(label, about, action, className) {
      const node = make("button", "btn" + (className ? " " + className : ""), label);
      node.type = "button";
      if (about) node.setAttribute("aria-label", about);
      node.addEventListener("click", action);
      keys.append(node);
      return node;
    }
    if (ways.help) button("?", "List what can come next", function () { help(); input.focus(); });
    button("Tab", "Finish this word", function () { finish(); input.focus(); });
    button("↑", "Previous command", function () { recall(-1); input.focus(); });
    if (session.stop) button("Ctrl+C", "Stop this command", function () { stop(); input.focus(); });
    if (!options.kept) clears(button("Start again", "", function () {}, "lab-again"), session, function () {
      restart();
      ready();
    });

    // Phones: what to tap next, and the keys that are always there.
    const next = make("div", "lab-next");
    const taps = make("div", "lab-taps");
    const tapUndo = tapKey("Undo", "", function () { put(session.constructor.undo(input.value)); });
    const tapLast = tapKey("Last", "Previous command", function () { recall(-1); });
    const tapSpace = tapKey("Space", "", function () { put(input.value + " "); });
    const tapRun = tapKey("Run", "", function () { form.requestSubmit(); });
    taps.append(tapUndo, tapLast, tapSpace, tapRun);

    const about = make("p", "lab-about", ways.about + " " + (options.about || (options.kept ? "What you type is kept until the exam ends." : "It resets when you reload the page.")));

    // Where a file is edited, in place of the command line.
    const editor = make("form", "lab-editor");
    const editing = make("label", "lab-editing");
    const page = make("textarea");
    page.id = "lab-editor-" + lab.id;
    editing.htmlFor = page.id;
    Object.assign(page, { spellcheck: false, rows: 12, wrap: "off" });
    page.setAttribute("autocapitalize", "none");
    page.setAttribute("autocorrect", "off");
    page.setAttribute("autocomplete", "off");
    const editorKeys = make("div", "lab-editor-keys");
    const keep = make("button", "btn btn--main", "Save and close");
    const leave = make("button", "btn", "Close without saving");
    leave.type = "button";
    editorKeys.append(keep, leave);
    editor.append(editing, page, editorKeys);
    editor.hidden = true;

    const python = (lab.needs || []).includes("python") && !window.RHEL.python.ready ? pythonStep(function () { ready(); suggest(); }) : null;
    area.replaceChildren(tabs, ...(options.now ? [options.now] : []), ...(python ? [python] : []), screens, form, editor, next, taps, keys, about);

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
        views[name] = { tab, screen, draft: "", page: null };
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
      if (!phone.matches) (editor.hidden ? input : page).focus({ preventScroll: true });
    }

    function open(name) {
      if (current) Object.assign(views[current], { draft: input.value, page: editor.hidden ? null : page.value });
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

    // The prompt changes with the mode, and a password isn't shown. An editor takes the command line's place.
    function renew() {
      const asked = session.asking(current);
      const edits = Boolean(asked && asked.edit !== undefined);
      if (edits && (editor.hidden || editing.dataset.of !== current + asked.edit)) {
        editing.textContent = asked.boot ? "Boot entry" : "Editing " + asked.edit;
        editing.dataset.of = current + asked.edit;
        page.value = views[current].page === null ? asked.text : views[current].page;
        if (views[current].page === null && asked.at !== undefined) page.setSelectionRange(asked.at, asked.at);
        keep.textContent = asked.boot ? "Start with these options" : "Save and close";
        leave.textContent = asked.boot ? "Back to the menu" : "Close without saving";
        editor.hidden = false;
        ready();
      } else if (!edits && !editor.hidden) {
        const had = editor.contains(document.activeElement);
        editor.hidden = true;
        views[current].page = null;
        if (had) ready();
      }
      area.classList.toggle("is-editing", edits);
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
        return tapKey(word, "", function () { put(session.constructor.add(input.value, word)); });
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

    function print(before, line, out, tick, note) {
      const { screen } = views[current];
      const entry = make("div", "lab-entry");
      const typed = make("div");
      typed.append(make("span", "lab-prompt", before), " " + line);
      entry.append(typed);
      // A sentence can wrap on a phone. Tables can't, or their columns wouldn't line up.
      if (out) entry.append(make("div", out.includes("\n") ? "lab-out" : "lab-out is-sentence", out));
      if (note) entry.append(make("div", "lab-note", note));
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
      show(session.run(current, line));
    }

    // Ctrl+C. On an ordinary line it only drops what's typed.
    function stop() {
      if (session.asking(current)) show(session.stop(current));
      else print(session.prompt(current), input.value + "^C", "");
      put("");
    }

    function show(result) {
      if (result.error) console.error(result.error);
      if (result.clear) views[current].screen.replaceChildren();
      const tick = options.ticks && phone.matches && result.ticked.map((index) => "Task " + (index + 1) + " done.").join(" ");
      if (!result.clear) print(result.prompt, result.text, result.out, tick, result.note);
      if (result.ticked.length) changed();
      if (options.typed) options.typed();
      renew();
    }

    // ---- Keys

    function help(at) {
      const text = input.value.slice(0, at === undefined ? input.value.length : at);
      const out = session.help(current, text);
      if (out !== null) print(session.prompt(current), text + "?", out);
    }

    function finish() {
      const text = input.value;
      const whole = session.complete(current, text);
      put(whole);
      // As in a real shell, Tab lists what fits when it can't finish the word.
      const fits = whole === text && session.choices ? session.choices(current, text) : [];
      if (fits.length > 1) print(session.prompt(current), text, fits.slice(0, 60).map((one) => one.replace(/(.)\/$/, "$1/").split("/").slice(one.endsWith("/") ? -2 : -1).join("/")).join("  "));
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

    editor.addEventListener("submit", function (event) {
      event.preventDefault();
      show(session.save(current, page.value.replace(/([^\n])$/, "$1\n")));
    });
    leave.addEventListener("click", function () { show(session.save(current, null)); });
    // A new line starts where the last one did, as vim does it in YAML.
    page.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" || event.isComposing || event.shiftKey || event.metaKey || event.ctrlKey) return;
      const [indent] = /^ *$|^ *(?=\S)/.exec(page.value.slice(page.value.lastIndexOf("\n", page.selectionStart - 1) + 1, page.selectionStart)) || [""];
      if (!indent) return;
      event.preventDefault();
      page.setRangeText("\n" + indent, page.selectionStart, page.selectionEnd, "end");
      page.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // "?" answers straight away, as on a real device. An input event also catches phone keyboards.
    input.addEventListener("input", function () {
      const at = ways.help ? input.value.indexOf("?") : -1;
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
      } else if (session.stop && event.ctrlKey && !event.metaKey && !event.altKey && /^[cdl]$/i.test(event.key)) {
        const key = event.key.toLowerCase();
        // Ctrl+C still copies when something is selected.
        if (key === "c" && (input.selectionStart !== input.selectionEnd || String(window.getSelection()))) return;
        if (key === "d" && input.value) return;
        event.preventDefault();
        if (key === "c") stop();
        else run(key === "l" ? "clear" : session.asking(current) ? "^D" : "exit");
      } else if (!session.stop && event.key.toLowerCase() === "z" && event.ctrlKey && !event.metaKey && prompt.textContent.includes("(")) {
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
      const lines = session.constructor.lines(text);
      const last = lines.pop();
      lines.forEach(run);
      put(last);
    });

    phone.addEventListener("change", function () { suggest(); });
    draw();
    return { open, restart, ready };
  }

  // Python is several megabytes, so it's only fetched when it's asked for. Labs on the same page share it.
  const steps = [];
  function pythonStep(loaded) {
    const { python } = window.RHEL;
    const step = make("div", "lab-load");
    const node = make("button", "btn btn--main", "Load Python");
    const about = make("p", "", "This lab runs real Python on your device. It’s about " + python.size + " to download.");
    node.type = "button";
    about.setAttribute("role", "status");
    step.append(node, about);
    steps.push({ step, node, about, loaded });
    node.addEventListener("click", function () {
      const say = (text, busy) => steps.forEach(function (one) {
        one.about.textContent = text;
        one.node.disabled = busy;
      });
      say("Loading Python. You can use the rest of the terminal while you wait.", true);
      python.load().then(function () {
        steps.forEach((one) => { one.step.hidden = true; });
        loaded();
      }, function (error) {
        console.error(error);
        say("Python didn’t load. Check your connection, then try again.", false);
      });
    });
    return step;
  }

  // Adds text to a node, with `this` in the data drawn as code.
  function rich(node, text) {
    text.split("`").forEach(function (part, index) {
      if (part) node.append(index % 2 ? make("code", "", part) : part);
    });
    return node;
  }

  // What to do in a task, as nodes. The first line says what it's about, and every line after it is one thing
  // that's needed. templates/components/task_text.html does the same without JavaScript.
  function describe(text, className) {
    const [lead, ...points] = text.trim().split("\n");
    const nodes = [rich(make("p", className), lead)];
    if (points.length) {
      const list = make("ul", "task-points");
      points.forEach((point) => list.append(rich(make("li"), point)));
      nodes.push(list);
    }
    return nodes;
  }

  // The same as one line, for a screen reader's status.
  function plain(text) {
    return text.trim().replace(/`/g, "").split("\n").join(" ");
  }

  window.Lab = { make, terminal, session, rich, describe, plain };

  // ---- The practice labs

  document.querySelectorAll(".lab").forEach(function (root) {
    const session = window.Lab.session(JSON.parse(root.querySelector("script").textContent));
    const { tasks } = session.lab;
    const { ways } = session.constructor;
    const progress = root.querySelector("[data-lab-progress]");
    const items = [...root.querySelectorAll(".lab-tasks > li")];
    const now = make("p", "lab-now");
    const gear = new Set(tasks.map((task) => task.on)).size > 1 ? ways.gear : ways.one;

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
      now.textContent = next < 0 ? "All done." : "Task " + (next + 1) + ", on " + tasks[next].on + ": " + plain(tasks[next].text);
      start.textContent = count && next >= 0 ? "Carry on with the lab" : "Open the lab";
      again.hidden = session.untouched;
      note.textContent = count ? (next < 0 ? "All " + count : count + " of " + done.length) + " done" : done.length + " tasks on " + gear;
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
    const text = make("div", "lab-task-text");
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
      text.replaceChildren(...describe(next < 0 ? "All " + tasks.length + " tasks are done. Close the lab to go back to the guide." : tasks[next].text));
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
