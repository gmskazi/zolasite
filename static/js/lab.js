// The practice terminal in the CCNA guides. ios.js and ios-shell.js do the networking; this draws the
// consoles, and ticks off the tasks in a practice lab. exam.js uses the same terminal for its labs.
// Nothing typed here is saved or sent anywhere.
(function () {
  "use strict";

  const IOS = window.IOS;

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Draws a terminal in `area`. Options:
  //   now      an element to show under the device names
  //   plain    leave out the hints that a real device doesn't give
  //   started  called with the network when the lab starts, or starts again
  //   ran      called with the network and what happened, after every command
  function terminal(area, lab, setup, options) {
    const starting = Object.fromEntries(Object.entries(setup).map(([device, parts]) => [device, parts.join("\n")]));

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
    // It clears everything, so it asks once first.
    let sure;
    const again = button("Start again", "", function () {
      if (sure || Object.values(consoles).every((one) => !one.history.length)) {
        calm();
        start();
        input.focus({ preventScroll: true });
        return;
      }
      again.textContent = "Clear this lab?";
      sure = setTimeout(calm, 5000);
    });
    function calm() {
      clearTimeout(sure);
      sure = null;
      again.textContent = "Start again";
    }
    const about = make("p", "lab-about", "Press Enter to run a command, ? to see what can come next, Tab to finish a word, and Esc to clear the line. It only knows the commands in these guides, and it resets when you reload the page.");
    area.replaceChildren(tabs, ...(options.now ? [options.now] : []), screens, form, keys, about);

    let net;
    let consoles = {};
    let current;

    // ---- Start, and switch between devices

    function start() {
      net = new IOS.Net({ devices: lab.devices, cables: lab.cables, hosts: lab.hosts || {}, records: lab.records || {}, files: lab.files || {}, logs: lab.logs || {}, setup: starting });
      net.events.length = 0;
      consoles = {};
      tabs.replaceChildren();
      screens.replaceChildren();
      lab.consoles.forEach(function (name) {
        const tab = make("button", "lab-tab", name);
        tab.type = "button";
        tab.addEventListener("click", function () { open(name); input.focus({ preventScroll: true }); });
        const screen = make("div", "lab-screen");
        Object.assign(screen, { tabIndex: 0, hidden: true });
        screen.setAttribute("role", "log");
        screen.setAttribute("aria-label", name + " output");
        screen.addEventListener("click", function () {
          if (!String(window.getSelection())) input.focus({ preventScroll: true });
        });
        tabs.append(tab);
        screens.append(screen);
        const shell = new IOS.Shell(net, name);
        shell.plain = Boolean(options.plain);
        consoles[name] = { shell, tab, screen, history: [], at: 0, draft: "" };
        screen.append(make("div", "lab-note", lab.devices[name] !== "host" ? "Connected to " + name + ". Type enable to start." : net.devices[name].linux ? "Terminal on " + name + ", which runs Linux." : "Command Prompt on " + name + "."));
      });
      input.value = "";
      open(lab.consoles[0]);
      if (options.started) options.started(net);
    }

    function open(name) {
      if (current && consoles[current]) consoles[current].draft = input.value;
      current = name;
      for (const [key, one] of Object.entries(consoles)) {
        one.screen.hidden = key !== name;
        one.tab.setAttribute("aria-pressed", String(key === name));
      }
      input.value = consoles[name].draft;
      renew();
      const { screen } = consoles[name];
      screen.scrollTop = screen.scrollHeight;
    }

    // The prompt changes with the mode, and a password isn't shown.
    function renew() {
      const { shell } = consoles[current];
      const secret = Boolean(shell.ask && shell.ask.secret);
      prompt.textContent = shell.prompt();
      input.classList.toggle("is-secret", secret);
      input.setAttribute("aria-label", secret ? "Password" : "Command for " + current + ", at " + shell.prompt().trim());
    }

    // ---- Printing

    function print(line, text) {
      const { screen } = consoles[current];
      const entry = make("div", "lab-entry");
      if (line !== null) {
        const typed = make("div");
        typed.append(make("span", "lab-prompt", line.prompt), " " + line.text);
        entry.append(typed);
      }
      if (text) entry.append(make("div", "lab-out", text));
      screen.append(entry);
      // Long output starts at its first line, so nothing scrolls past unread.
      screen.scrollTop = entry.offsetHeight > screen.clientHeight ? entry.offsetTop - screen.offsetTop : screen.scrollHeight;
      screen.scrollLeft = 0;
    }

    // ---- Running a command

    function run(text) {
      const one = consoles[current];
      const { shell } = one;
      const asked = shell.ask;
      const line = { prompt: shell.prompt(), text: asked && asked.secret ? "" : text };
      let out;
      try {
        out = shell.run(text);
      } catch (error) {
        console.error(error);
        out = "The simulator couldn't run that. Please try another way, or use Start again.";
      }
      print(line, out);
      if (!asked && text.trim() && one.history[one.history.length - 1] !== text) one.history.push(text);
      one.at = one.history.length;
      const events = net.events.splice(0);
      if (options.ran) options.ran(net, events);
      renew();
    }

    // ---- Keys

    function help(at) {
      const { shell } = consoles[current];
      if (shell.ask) return;
      const text = input.value.slice(0, at === undefined ? input.value.length : at);
      print({ prompt: shell.prompt(), text: text + "?" }, shell.help(text));
    }

    function finish() {
      const { shell } = consoles[current];
      if (!shell.ask) input.value = shell.complete(input.value);
    }

    function recall(step) {
      const one = consoles[current];
      const at = one.at + step;
      if (one.shell.ask || at < 0 || at > one.history.length) return;
      one.at = at;
      input.value = one.history[at] || "";
      input.setSelectionRange(input.value.length, input.value.length);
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
      if (at < 0 || consoles[current].shell.ask) return;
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
        input.value = "";
      } else if (event.key.toLowerCase() === "z" && event.ctrlKey && !event.metaKey && prompt.textContent.includes("(")) {
        event.preventDefault();
        input.value = "";
        run("end");
      }
    });

    // Several pasted lines run one after another, with any copied prompts taken off.
    input.addEventListener("paste", function (event) {
      const text = event.clipboardData.getData("text");
      if (!text.includes("\n")) return;
      event.preventDefault();
      const lines = text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:(?:C:\\|[\w-]+(?:\([\w-]+\))?)[>#]|admin@[\w-]+:~\$)\s?/, ""));
      const last = lines.pop();
      lines.forEach(run);
      input.value = last;
    });

    start();
  }

  Object.assign(IOS, { make, terminal });

  // ---- The practice labs

  document.querySelectorAll(".lab").forEach(function (root) {
    const { lab, setup } = JSON.parse(root.querySelector("script").textContent);
    const progress = root.querySelector("[data-lab-progress]");
    const items = [...root.querySelectorAll(".lab-tasks > li")];
    const now = make("p", "lab-now");
    let done = [];

    function check(net, events) {
      const before = done.filter(Boolean).length;
      for (const event of events.length ? events : [null]) {
        lab.tasks.forEach(function (task, index) {
          if (done[index] || (task.after && done.slice(0, index).includes(false))) return;
          done[index] = IOS.taskDone(net, task, event);
        });
      }
      if (done.filter(Boolean).length !== before) show();
    }

    function show() {
      const count = done.filter(Boolean).length;
      const next = done.indexOf(false);
      items.forEach(function (item, index) {
        item.classList.toggle("is-done", done[index]);
        item.classList.toggle("is-next", index === next);
        if (index === next) item.setAttribute("aria-current", "step");
        else item.removeAttribute("aria-current");
      });
      progress.textContent = count === done.length
        ? "All " + count + " done. For more practice, start again and don't open the answers."
        : count + " of " + done.length + " done";
      now.textContent = next < 0 ? "All done." : "Task " + (next + 1) + ", on " + lab.tasks[next].on + ": " + lab.tasks[next].text;
    }

    terminal(root.querySelector("[data-lab-terminal]"), lab, setup, {
      now,
      ran: check,
      started: function () {
        done = lab.tasks.map(() => false);
        show();
      },
    });
  });
})();
