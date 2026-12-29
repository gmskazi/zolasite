// A practice lab being worked on: its network, its consoles, and which tasks are done. There is no page
// code here, so the practice labs, the exam and the tests all run a lab the same way. lab.js draws it.
//
//   const session = new IOS.Session({ lab, setup });    // as templates/components/lab_json.html writes it
//   session.run("R1", "show ip route");                 // { prompt, text, out, ticked, error }
//   session.done                                        // [true, false, ...], one for each task
//   session.offers("R1", "show ")                       // what could come next, for phones
//
// Practice ticks a task off once and it stays ticked, even if a later command undoes it, and a task marked
// `after` waits for the ones before it. An exam asks for marks() instead: what is true of the network now.
(function (root) {
  "use strict";

  const { IOS } = root;
  // A copied prompt, such as "R1(config)#", "C:\>" or "admin@CTRL:~$".
  const PROMPT = /^\s*(?:(?:C:\\|[\w-]+(?:\([\w-]+\))?)[>#]|admin@[\w-]+:~\$)\s?/;
  // In "?" help, a word to type as it is. The rest stand for a value, such as WORD, A.B.C.D or <1-4094>.
  const WORD = /^(?!(?:WORD|LINE)$|H\.|A\.|X:|<)\S+$/;
  const DIGITS = "1234567890";

  class Session {
    // What lab.js calls things, and which keys it draws.
    static ways = {
      machines: "Devices",
      gear: "simulated devices",
      one: "a simulated device",
      help: true,
      about: "Press Enter to run a command, ? to see what can come next, Tab to finish a word, and Esc to clear the line. It only knows the commands in these guides.",
    };

    // With `plain`, the devices leave out the hints that real ones don't give.
    constructor({ lab, setup }, { plain = false } = {}) {
      this.lab = lab;
      this.plain = plain;
      this.setup = Object.fromEntries(Object.entries(setup).map(([device, parts]) => [device, parts.join("\n")]));
      this.restart();
    }

    restart() {
      const { devices, cables, hosts = {}, records = {}, files = {}, logs = {}, consoles, tasks } = this.lab;
      this.net = new IOS.Net({ devices, cables, hosts, records, files, logs, setup: this.setup });
      // Setting up isn't something the visitor did.
      this.net.events.length = 0;
      this.consoles = Object.fromEntries(consoles.map((device) => {
        const shell = new IOS.Shell(this.net, device);
        shell.plain = this.plain;
        return [device, { shell, history: [], at: 0 }];
      }));
      this.done = tasks.map(() => false);
    }

    // True until a command is run.
    get untouched() {
      return Object.values(this.consoles).every((one) => !one.history.length);
    }

    // The first task that isn't done, or -1.
    get next() {
      return this.done.indexOf(false);
    }

    welcome(device) {
      if (this.lab.devices[device] !== "host") return "Connected to " + device + ". Type enable to start.";
      return this.net.devices[device].linux ? "Terminal on " + device + ", which runs Linux." : "Command Prompt on " + device + ".";
    }

    prompt(device) {
      return this.consoles[device].shell.prompt();
    }

    // What the device is waiting to be told, as { text, secret }, or null at an ordinary prompt.
    asking(device) {
      return this.consoles[device].shell.ask || null;
    }

    // Runs one line. `text` is what may be shown of it, and `ticked` lists the tasks it finished.
    run(device, text) {
      const one = this.consoles[device];
      const asked = this.asking(device);
      const result = { prompt: this.prompt(device), text: asked && asked.secret ? "" : text, out: "", ticked: [], error: null };
      try {
        result.out = one.shell.run(text);
      } catch (error) {
        result.error = error;
        result.out = "The simulator couldn't run that. Please try another way, or use Start again.";
      }
      if (!asked && text.trim() && one.history[one.history.length - 1] !== text) one.history.push(text);
      one.at = one.history.length;
      result.ticked = this.tick(this.net.events.splice(0));
      return result;
    }

    // A command can finish several tasks, and one line can run several commands.
    tick(events) {
      const before = [...this.done];
      for (const event of events.length ? events : [null]) {
        this.lab.tasks.forEach((task, index) => {
          if (this.done[index] || (task.after && this.done.slice(0, index).includes(false))) return;
          this.done[index] = IOS.taskDone(this.net, task, event);
        });
      }
      return this.done.flatMap((done, index) => (done && !before[index] ? [index] : []));
    }

    marks() {
      return this.lab.tasks.map((task) => IOS.taskDone(this.net, task, null));
    }

    // What "?" prints after `text`, or null when the device is waiting for an answer.
    help(device, text) {
      return this.asking(device) ? null : this.consoles[device].shell.help(text);
    }

    // `text` with its last word finished, as Tab does.
    complete(device, text) {
      return this.asking(device) ? text : this.consoles[device].shell.complete(text);
    }

    // What could come after `line`, for building a command by tapping. `line` can end part way through a word.
    //   words  words to tap, with the ones this lab uses first
    //   keys   the characters of a number, an address or a port, when that could come next
    //   typed  what has to be typed because the visitor makes it up, such as "Name", or ""
    //   ends   true when the line could be run as it is
    offers(device, line) {
      const offer = { words: [], keys: "", typed: "", ends: false };
      const asked = this.asking(device);
      if (asked) {
        // What's in the brackets is what an empty answer means.
        const usual = /\[(.*?)\]/.exec(asked.text);
        if (/yes\/no|\[(yes|no)\]/.test(asked.text)) offer.words = ["yes", "no"];
        else if (/\[[yn]\]/.test(asked.text)) offer.words = ["y", "n"];
        else if (/address/i.test(asked.text) || (usual && /^\d+$/.test(usual[1]))) offer.keys = DIGITS + "./,-";
        return { ...offer, ends: Boolean(line || usual) };
      }

      const rowsAfter = (text) => (this.help(device, text) || "").split("\n").map((row) => /^ {2}(\S+)\s*(.*)$/.exec(row)).filter(Boolean).map(([, name, about]) => ({ name, about }));
      // "no" can name just the start of a line, as in "no enable password".
      const endsAt = (text) => Boolean(text.trim()) && rowsAfter(text).some(({ name }) => name === "<cr>" || /^no \S+ \S/.test(text));

      let last = /\S*$/.exec(line)[0];
      let head = line.slice(0, line.length - last.length);
      let rows = rowsAfter(head);
      const begins = ({ name }) => WORD.test(name) && name.toLowerCase().startsWith(last.toLowerCase());
      if (last && rows.filter(begins).length === 1 && rows.find(begins).name === last) {
        // A whole word, just without the space after it.
        [head, last] = [line + " ", ""];
        rows = rowsAfter(head);
      }
      offer.ends = endsAt(last ? line + " " : head);

      // A fault ticket has no tasks, so it says which `words` to put first.
      const used = [...this.lab.tasks.map((task) => task.answer), ...(this.lab.words || [])].join(" ").split(/\s+/);
      offer.words = rows.filter(last ? begins : ({ name }) => WORD.test(name)).map(({ name }) => name).sort((a, b) => used.includes(b) - used.includes(a));
      if (last && offer.words.length) return offer;

      const values = rows.filter(({ name }) => name !== "<cr>" && !WORD.test(name));
      const wants = (name) => values.some((row) => row.name.startsWith(name));
      const isText = wants("WORD") || wants("LINE");
      const v6 = used.some((word) => word.includes("::"));
      if (/\binterface range /i.test(head)) offer.keys = DIGITS + "fg/,-";
      else if (isText && /\b(vlan|allowed|add|remove) $/.test(head)) offer.keys = DIGITS + ",-";
      else if (wants("X:") && (v6 || !wants("A."))) offer.keys = DIGITS + "abcdef:/";
      else if (wants("H.")) offer.keys = DIGITS + "abcdef.";
      else if (wants("<") || wants("A.") || /\d$|\d[.:/]$/.test(last)) offer.keys = DIGITS + "./,-";
      else if (isText) offer.typed = values[0].about;

      // A name or a file the visitor has been told about needn't be typed out again.
      if (!last && (isText || this.net.devices[device].linux)) offer.words.push(...this.named(device, head, wants("LINE")));
      return offer;
    }

    // Names that belong after `head`, from the text of the tasks, and the files and options on a Linux machine.
    named(device, head, wholeLine) {
      const { files, linux, acls, kind, sections } = this.net.devices[device];
      if (linux && /^(cat|ansible|ansible-playbook) /.test(head)) {
        const options = { ansible: ["-i", "-m", "-a"], "ansible-playbook": ["-i", "--check", "-v"] }[head.split(" ")[0]] || [];
        return [...options, ...Object.keys(files || {})].filter((word) => !head.includes(" " + word + " "));
      }
      const told = this.lab.tasks.map((task) => task.text).join(" ").replace(/`/g, "");
      const found = this.lab.tasks.flatMap((task, index) => {
        if (this.done[index] || task.on !== device) return [];
        return task.answer.split("\n").map((line) => line.trim()).filter((line) => line.toLowerCase().startsWith(head.toLowerCase())).map((line) => {
          const rest = line.slice(head.length);
          return wholeLine ? rest : rest.split(" ")[0];
        }).filter((name) => name && told.includes(name));
      });
      // An access list that's already on the device.
      if (/^ip access-|\baccess-(?:group|class) |\bsource list /.test(head)) found.push(...acls.keys());
      if (/^ip dhcp pool $/.test(head)) found.push(...[...sections.keys()].filter((key) => key.startsWith(head)).map((key) => key.slice(head.length)));
      if (kind === "host" && /^(?:ping|tracert|nslookup) $/.test(head)) found.push(...(this.lab.names || []));
      return [...new Set(found)];
    }

    // `line` with a tapped word on the end, in place of any part of it already there.
    static add(line, word) {
      const last = /\S*$/.exec(line)[0];
      const isPart = last && word.toLowerCase().startsWith(last.toLowerCase());
      return (isPart ? line.slice(0, line.length - last.length) : line && last ? line + " " : line) + word + " ";
    }

    // `line` with its last word taken off, or its last character while a number is being keyed in.
    static undo(line) {
      if (/\d$|[./:,-]$/.test(line)) return line.slice(0, -1);
      return line.trimEnd().replace(/\S+$/, "");
    }

    // The command `step` places along in the history, or null if there isn't one.
    recall(device, step) {
      const one = this.consoles[device];
      const at = one.at + step;
      if (this.asking(device) || at < 0 || at > one.history.length) return null;
      one.at = at;
      return one.history[at] || "";
    }

    // Pasted text as separate lines, with any copied prompts taken off.
    static lines(text) {
      return text.split(/\r?\n/).map((line) => line.replace(PROMPT, ""));
    }
  }

  Object.assign(IOS, { Session });
})(typeof globalThis === "undefined" ? window : globalThis);
