// A Linux lab being worked on: its servers, its consoles, and which tasks are done. It's used the same way as
// the Cisco labs' session in lab-session.js, so lab.js can draw either.
//
//   const session = new RHEL.Session({ lab, setups });   // as templates/components/rhel_lab_json.html writes it
//   session.run("servera", "useradd kim");               // { prompt, text, out, note, ticked, error }
//   session.asking("servera")                            // { text, secret } or { edit, text } while it waits
//
// A task's `check` is ordinary shell commands, one on each line, run by root where nobody sees them. The task is
// done when they all succeed, however the visitor did it. A line that starts with "@serverb " runs on serverb.
// `ran` is a pattern to find in what was typed, for tasks that only look at something.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { ROOT, Halt } = RHEL;
  const CONTENT = "http://content.lab.example.com";
  // A copied prompt, such as "[root@servera ~]# " or "> ".
  const COPIED = /^\s*(?:\[\w[\w.-]*@[\w.-]+ [^\]]+\][#$]|>|\w*sh-5\.2[#$])\s/;
  const USUAL = ["ls", "cat", "cd", "man", "less", "grep", "sudo", "systemctl"];

  // ---------------------------------------------------------------- What the content server gives out

  const REPORT = "#!/usr/bin/bash\necho \"$(hostname): up since $(uptime -s)\"\n";
  RHEL.package({
    name: "lab-tools", evr: "1.4-2.el10", arch: "noarch", repo: "lab", key: "lab", summary: "Small tools for the practice labs", download: 9412, size: 14330, files: ["/usr/bin/labreport", "/usr/share/doc/lab-tools/README"],
    setup(m) { m.files.put("/usr/bin/labreport", REPORT, { mode: 0o755 }); m.files.put("/usr/share/doc/lab-tools/README", "labreport prints the server's name and when it started.\n"); },
    remove(m) { for (const path of ["/usr/bin/labreport", "/usr/share/doc/lab-tools/README"]) if (m.files.has(path)) m.files.remove(ROOT, path); },
  });
  RHEL.package({
    name: "lab-motd", evr: "2.0-1.el10", arch: "noarch", repo: "lab", key: "lab", summary: "A message of the day for the practice labs", download: 7120, size: 512, files: ["/etc/motd.d/lab"],
    setup(m) { m.files.put("/etc/motd.d/lab", "Practice server. Nothing here is real.\n"); },
    remove(m) { if (m.files.has("/etc/motd.d/lab")) m.files.remove(ROOT, "/etc/motd.d/lab"); },
  });

  function content(world) {
    world.repo(CONTENT + "/lab", { list: ["lab-tools", "lab-motd"], key: "lab" });
    world.sites.set(CONTENT + "/RPM-GPG-KEY-lab", RHEL.keyText("lab"));
    // The same machine gives out the time.
    world.clocks = ["classroom.lab.example.com", "content.lab.example.com", "192.168.50.5"];
    for (const name of ["lab-tools", "lab-motd"]) {
      const one = RHEL.packages.get(name);
      world.sites.set(CONTENT + "/lab/" + one.nvra + ".rpm", Object.assign(new RHEL.Node("f", {}), { data: "\u007fRPM " + one.nvra + "\n", rpm: name, bulk: one.download }));
    }
    const store = { apps: [
      { id: "org.example.Platform", branch: "10", runtime: "", size: "148.2 MB", name: "Example Platform", kind: "runtime" },
      { id: "org.example.Notes", branch: "stable", runtime: "org.example.Platform", size: "4.1 MB", name: "Notes", version: "3.2", about: "Write short notes" },
      { id: "org.example.Sketch", branch: "stable", runtime: "org.example.Platform", size: "9.8 MB", name: "Sketch", version: "1.9", about: "Draw simple pictures" },
    ] };
    world.flatpaks = new Map([[CONTENT + "/flatpak/", store]]);
    world.sites.set(CONTENT + "/lab.flatpakrepo", "[Flatpak Repo]\nTitle=Lab apps\nUrl=" + CONTENT + "/flatpak/\nGPGKey=bGFi\n");
    if (RHEL.collectionFile) for (const name of ["ansible.posix", "community.general"]) {
      const { name: file, archive } = RHEL.collectionFile(name);
      world.sites.set(CONTENT + "/collections/" + file, Object.assign(new RHEL.Node("f", {}), { data: "\u001f\u008b", archive, bulk: 400000 }));
    }
    const at = Date.UTC(2026, 9, 1);
    const role = [["motd/", null], ["motd/tasks/", null], ["motd/tasks/main.yml", "---\n- name: Write the message of the day\n  ansible.builtin.template:\n    src: motd.j2\n    dest: /etc/motd\n    mode: '0644'\n"], ["motd/defaults/", null], ["motd/defaults/main.yml", "---\nmotd_owner: the operations team\n"], ["motd/templates/", null], ["motd/templates/motd.j2", "{{ ansible_facts['fqdn'] }} is looked after by {{ motd_owner }}.\n"], ["motd/meta/", null], ["motd/meta/main.yml", "---\ngalaxy_info:\n  author: The lab\n  description: Writes a message of the day\n  license: MIT\n  min_ansible_version: '2.14'\ndependencies: []\n"]];
    world.sites.set(CONTENT + "/roles/motd.tar.gz", Object.assign(new RHEL.Node("f", {}), { data: "\u001f\u008b", bulk: 1240, archive: { squash: "gz", entries: role.map(([name, data]) => [name, Object.assign(new RHEL.Node(data === null ? "d" : "f", { mode: data === null ? 0o755 : 0o644, time: at, uid: 0, gid: 0 }), { data: data || "" })]) } }));
  }

  // ---------------------------------------------------------------- A lab

  class Session {
    // What lab.js calls things, and which keys it draws.
    static ways = {
      machines: "Servers",
      gear: "simulated servers",
      one: "a simulated computer",
      help: false,
      about: "Press Enter to run a command, Tab to finish a word, the up arrow for the last command, and Ctrl+C to stop. Editors such as vim open in a box here. It only knows what these lessons need.",
    };

    // With `log`, what was typed before is typed again, which is how a practice exam carries on after a reload.
    constructor({ lab, setups = {} }, { plain = false, log = [] } = {}) {
      Object.assign(this, { lab, setups, plain });
      this.restart();
      for (const [name, text, how] of log) {
        if (how === "save") this.save(name, text);
        else if (how === "stop") this.stop(name);
        else this.run(name, text);
      }
    }

    restart() {
      const { lab } = this;
      const world = new RHEL.World({ seed: lab.seed || 7 });
      this.world = world;
      content(world);
      if (lab.apis) RHEL.addApis(world, lab.apis);
      const names = Object.keys(lab.servers);
      for (const name of names) this.build(name);
      for (const name of names) for (const target of lab.servers[name].trusts || []) this.trust(name, target);
      Object.assign(world, { text: "", notes: [] });
      this.log = [];
      this.typed = [];
      this.ready = [];
      this.done = lab.tasks.map(() => false);
      this.consoles = {};
      for (const name of lab.consoles) {
        const one = { history: [], at: 0, draft: null };
        one.run = this.console(world.machines.get(name));
        one.step = one.run.next();
        this.consoles[name] = one;
      }
      world.text = "";
    }

    // Makes a server as the lab starts it. An exam makes fresh ones to try playbooks on.
    build(name) {
      const { packages = [], disks, nics, repos, setup = [] } = this.lab.servers[name];
      const m = new RHEL.Machine(this.world, { name, packages, ...(disks ? { disks } : {}), ...(nics ? { nics } : {}), ...(repos === undefined ? {} : { repos }) });
      if (this.lab.captures) RHEL.addCaptures(m, this.lab.captures);
      for (const part of setup) {
        const text = this.setups[part] || part;
        const done = RHEL.quiet(m, m.user("root"), text);
        if (done.status || done.err) (this.faults = this.faults || []).push(name + ": " + (done.err || "status " + done.status));
      }
      return m;
    }

    // Lets the lab's user on one server log in to another with a key.
    trust(from, to) {
      const { machines } = this.world;
      const [a, b] = [machines.get(from), machines.get(to)];
      const name = this.lab.user || "root";
      const [mine, theirs] = [a.user(name), b.user(name)];
      const key = mine.home + "/.ssh/id_ed25519";
      if (!a.files.has(key)) RHEL.quiet(a, mine, "mkdir -p -m 700 ~/.ssh; ssh-keygen -q -t ed25519 -N '' -f ~/.ssh/id_ed25519");
      const pub = a.files.text(key + ".pub");
      b.files.put(theirs.home + "/.ssh", "", { type: "d", mode: 0o700, uid: theirs.uid, gid: theirs.gid });
      b.files.put(theirs.home + "/.ssh/authorized_keys", b.files.text(theirs.home + "/.ssh/authorized_keys") + pub, { mode: 0o600, uid: theirs.uid, gid: theirs.gid });
      const host = b.files.text("/etc/ssh/ssh_host_ed25519_key.pub").trim().split(" ").slice(0, 2).join(" ");
      const known = mine.home + "/.ssh/known_hosts";
      const kept = a.files.text(known).split("\n").filter((line) => line && !line.startsWith(to + ","));
      a.files.put(known, [...kept, [to, b.fqdn, ...b.addresses()].join(",") + " " + host].join("\n") + "\n", { mode: 0o600, uid: mine.uid, gid: mine.gid });
    }

    // Somebody sitting at a server. It logs in again after a restart, or asks for a name if the lab wants that.
    * console(m) {
      const { world, lab } = this;
      const io = { in: "", out: world.print, err: world.print };
      const locked = this.locked(m.short);
      let first = true;
      for (;;) {
        let user = m.user(lab.user || "root");
        try {
          if (locked || (lab.login && !first)) user = yield* this.login(m, io);
          else if (!user) user = m.user("root");
          first = false;
          yield* RHEL.session(m, user, { io });
          world.print("logout\n");
        } catch (error) {
          if (!(error instanceof Halt)) throw error;
          const { machine, off } = error;
          machine.halt();
          if (off) {
            world.note(machine.short + " is off.");
            yield { ask: "Press Enter to turn it on again: " };
          }
          yield* RHEL.restart({ machine, off: false }, io, { away: machine !== m, menu: Boolean(lab.menu || locked) });
          if (!lab.login && !locked) world.note(machine.short + " has restarted" + (machine === m ? ", and you're logged in again." : "."));
        }
      }
    }

    // Whether nobody is logged in to a server at the start.
    locked(name) {
      return Boolean(this.lab.locked || this.lab.servers[name].locked);
    }

    * login(m, io) {
      for (;;) {
        const name = ((yield { ask: m.short + " login: " }) || "").trim();
        if (!name) continue;
        // The keys that restart a server from its console, typed out.
        if (/^ctrl[+-]alt[+-]del(?:ete)?$/i.test(name)) throw new Halt(m);
        const password = yield { ask: "Password: ", secret: true };
        const user = m.user(name);
        if (user && password !== null && ["ok", "none"].includes(m.checkPassword(name, password))) return user;
        io.out("Login incorrect\n\n");
      }
    }

    // ---- What's going on

    // True until a command is run.
    get untouched() {
      return !this.log.length;
    }

    // The first task that isn't done, or -1.
    get next() {
      return this.done.indexOf(false);
    }

    welcome(name) {
      if (this.locked(name)) return "You're at " + name + "'s console, and nobody is logged in.";
      return "You're logged in to " + name + " as " + (this.lab.user || "root") + ".";
    }

    waits(name) {
      return this.consoles[name].step.value || {};
    }

    prompt(name) {
      const now = this.waits(name);
      return now.edit !== undefined ? "" : now.prompt !== undefined ? now.prompt : now.ask;
    }

    // What the server is waiting for: { text, secret } for an answer, { edit, text } for a file in an editor, or
    // null at an ordinary prompt.
    asking(name) {
      const now = this.waits(name);
      if (now.edit !== undefined) return { edit: now.edit, text: now.text, at: now.at, boot: Boolean(now.boot) };
      return now.ask !== undefined ? { text: now.ask, secret: Boolean(now.secret) } : null;
    }

    shell(name) {
      return this.waits(name).shell || null;
    }

    // ---- Typing

    run(name, text) {
      const one = this.consoles[name];
      const asked = this.asking(name);
      if (asked && asked.edit !== undefined) return this.edited(name, text);
      const result = this.send(name, text, asked && asked.secret ? "" : text);
      if (!asked && text.trim()) {
        if (one.history[one.history.length - 1] !== text) one.history.push(text);
        this.typed.push([name, text.trim(), this.world.now, result.out]);
      }
      one.at = one.history.length;
      return this.settle(name, result, [name, text]);
    }

    // Pasted lines go into an open editor until ":wq". They're added to the end of the file, or where the program
    // that opened it says, or replace it if the first is ":%d". In the boot menu they're added to the kernel's
    // line, until "^X".
    edited(name, line) {
      const one = this.consoles[name];
      const { boot } = this.asking(name);
      one.draft = one.draft || [];
      if (/^\s*(?::wq|:x|:q!|\^X)\s*$/.test(line)) {
        const rows = one.draft;
        one.draft = null;
        if (/:q!/.test(line)) return this.save(name, null);
        const { text: old, at } = this.asking(name);
        if (boot) return this.save(name, old.replace(/^(\s*linux .*)$/m, (all) => all + " " + rows.join(" ").trim()));
        if (at !== undefined && rows[0] !== ":%d") return this.save(name, old.slice(0, at) + rows.map((row) => row + "\n").join("") + old.slice(at));
        const keep = rows[0] === ":%d" ? "" : old;
        const more = rows[0] === ":%d" ? rows.slice(1) : rows;
        return this.save(name, (keep && !keep.endsWith("\n") ? keep + "\n" : keep === "\n" ? "" : keep) + more.map((row) => row + "\n").join(""));
      }
      one.draft.push(line);
      return { prompt: "", text: line, out: "", note: "", ticked: [], error: null };
    }

    // Closes the editor, keeping `text`, or leaving the file alone if it's null.
    save(name, text) {
      const { edit } = this.asking(name);
      const result = this.send(name, text, "");
      result.prompt = text === null ? "Closed " + edit + " without saving" : "Saved " + edit;
      return this.settle(name, result, [name, text, "save"]);
    }

    // Ctrl+C.
    stop(name) {
      const result = this.send(name, null, "^C");
      return this.settle(name, result, [name, "", "stop"]);
    }

    send(name, value, shown) {
      const one = this.consoles[name];
      const { world } = this;
      const result = { prompt: this.prompt(name), text: shown, out: "", note: "", clear: false, ticked: [], error: null };
      world.text = "";
      world.notes = [];
      try {
        one.step = one.run.next(value);
        if (one.step.done) throw new Error("The console ended");
      } catch (error) {
        result.error = error;
        world.text += "The simulator couldn't run that. Please try another way, or use Start again.";
        one.run = this.console(world.machines.get(name));
        one.step = one.run.next();
      }
      result.out = world.text.replace(/\n$/, "");
      result.note = [...new Set(world.notes)].join(" ");
      result.clear = world.clear;
      Object.assign(world, { text: "", notes: [], clear: false });
      return result;
    }

    settle(name, result, entry) {
      this.log.push(entry);
      if (!this.asking(name)) result.ticked = this.tick();
      return result;
    }

    // ---- Tasks

    tick() {
      if (this.plain) return [];
      const before = [...this.done];
      this.lab.tasks.forEach((task, index) => {
        if (this.done[index] || (task.after && this.done.slice(0, index).includes(false))) return;
        this.ready[index] ??= this.world.now;
        this.done[index] = this.passes(task, this.ready[index]);
      });
      return this.done.flatMap((done, index) => (done && !before[index] ? [index] : []));
    }

    // Whether a task is done, on the servers as they are now. One that comes after a restart needs a restart since
    // `ready`, when the tasks before it were done. What it looks for has to be typed after that.
    passes(task, ready = 0) {
      const { world } = this;
      const since = task.after === "restart" ? world.machines.get(task.on).booted : task.after === "ready" ? ready : 0;
      if (task.after === "restart" && since < ready) return false;
      const kept = [world.text, world.notes, world.clear];
      world.checking = true;
      try {
        if ((task.ran || task.said) && !this.typed.some(([name, text, when, out]) => name === task.on && when >= since && new RegExp(task.ran || "").test(text) && new RegExp(task.said || "").test(out))) return false;
        return (task.check || "").split("\n").map((line) => line.trim()).filter(Boolean).every((line) => {
          const [, name = task.on, text] = /^(?:@(\w+)\s+)?(.*)$/.exec(line);
          const m = world.machines.get(name);
          return m.up && !m.trouble && RHEL.quiet(m, m.user("root") || { name: "root", uid: 0, gid: 0, home: "/root", shell: "/bin/bash" }, text).status === 0;
        });
      } finally {
        [world.text, world.notes, world.clear] = kept;
        world.checking = false;
      }
    }

    // Restarts every server, as the real exam does before it's marked, then checks every task. A server that
    // doesn't start fails all of its tasks.
    marks() {
      const { world, lab } = this;
      const failed = [];
      for (const m of world.machines.values()) {
        if (m.up) m.halt();
        m.trouble = null;
        m.kernelArgs = RHEL.bootOptions(m);
        m.boot();
        if (m.trouble) failed.push(m.short);
      }
      const runs = lab.grade ? this.regrade() : [];
      return { failed, runs, passed: lab.tasks.map((task) => this.passes(task)) };
    }

    // An Ansible exam is marked by running the playbooks on new servers. Gives what each command printed.
    regrade() {
      const { world, lab } = this;
      const control = world.machines.get(lab.consoles[0]);
      for (const name of lab.grade.fresh) {
        this.build(name);
        if ((lab.servers[lab.consoles[0]].trusts || []).includes(name)) this.trust(lab.consoles[0], name);
      }
      return lab.grade.run.trim().split("\n").map((line) => {
        const { status, out, err } = RHEL.quiet(control, control.user(lab.user || "root"), line);
        return { command: line.replace(/^cd \S+ && /, ""), ok: !status, said: (err + out).trim() };
      });
    }

    // ---- Help with typing

    // "?" is an ordinary character in a shell.
    help() {
      return null;
    }

    // Everything the last word of `text` could become.
    choices(name, text) {
      const sh = this.shell(name);
      if (!sh || this.asking(name)) return [];
      const last = /(?:[^\s\\]|\\.)*$/.exec(text)[0].replace(/^["']/, "");
      const head = text.slice(0, text.length - last.length);
      const words = (/([^|;&(]*)$/.exec(head)[1] || "").trim().split(/\s+/).filter((word) => word && word !== "sudo");
      const m = sh.m;
      if (!words.length && !last.includes("/")) {
        return [...RHEL.commands.values()].filter((one) => one.name.startsWith(last) && last && (one.builtin || !one.pkg || m.installed.has(one.pkg))).map((one) => one.name).sort();
      }
      const cut = last.replace(/^.*[=>]/, "");
      const at = cut.lastIndexOf("/") + 1;
      const [dir, part] = [cut.slice(0, at), cut.slice(at)];
      const full = sh.files.absolute(sh, (dir || ".").replace(/^~(?=\/)/, sh.vars.get("HOME")));
      const found = [];
      try {
        const node = sh.files.get(sh, full);
        if (node.type === "d" && sh.files.may(sh, node, 4)) {
          for (const [kid, one] of node.kids) {
            if (!kid.startsWith(part) || (kid[0] === "." && part[0] !== ".")) continue;
            const to = one.type === "l" && sh.files.has(full + "/" + kid, "d") ? "d" : one.type;
            if (words[0] === "cd" && to !== "d") continue;
            found.push(last.slice(0, last.length - cut.length) + dir + kid.replace(/ /g, "\\ ") + (to === "d" ? "/" : ""));
          }
        }
      } catch (error) {
        if (!(error instanceof RHEL.Fail)) throw error;
      }
      if (words[0] === "systemctl" && words.length > 1 && !last.includes("/")) return RHEL.everyUnit(m).filter((unit) => unit.startsWith(last)).sort();
      return found.sort(RHEL.byName);
    }

    // `text` with its last word finished as far as it can be, as Tab does.
    complete(name, text) {
      const all = this.choices(name, text);
      if (!all.length) return text;
      const last = /(?:[^\s\\]|\\.)*$/.exec(text)[0];
      const quote = /^["']/.test(last) ? last[0] : "";
      const head = text.slice(0, text.length - last.length);
      if (all.length === 1) return head + quote + all[0] + (all[0].endsWith("/") ? "" : quote + " ");
      let same = all[0];
      for (const one of all) while (!one.startsWith(same)) same = same.slice(0, -1);
      return same.length > last.length - quote.length ? head + quote + same : text;
    }

    // What could come after `line`, for building a command by tapping. See lab-session.js.
    offers(name, line) {
      const offer = { words: [], keys: "", typed: "", ends: false };
      const asked = this.asking(name);
      if (asked) {
        if (/yes\/no/.test(asked.text)) offer.words = ["yes", "no"];
        else if (/\[[yY]\/[nN]\]|\(y\/n\)/i.test(asked.text)) offer.words = ["y", "n"];
        return { ...offer, typed: asked.edit === undefined ? "Text" : "", ends: Boolean(line) || !asked.secret };
      }
      const last = /\S*$/.exec(line)[0];
      const head = line.slice(0, line.length - last.length);
      const words = (/([^|;&]*)$/.exec(head)[1] || "").trim().split(/\s+/).filter((word) => word && word !== "sudo");
      const known = this.vocabulary();
      const say = words.length ? [...(known.get(words[0]) || [])].filter((word) => !words.includes(word)) : [...known.keys(), ...USUAL];
      const ends = words.length ? ["|", ">", ">>", "&&"] : [];
      const paths = last || (words.length && this.files(name)) ? this.choices(name, line) : [];
      const all = [...new Set([...say.sort(), ...paths, ...(last ? [] : ends)])].filter((word) => word.startsWith(last) && word !== last);
      return { ...offer, words: all.slice(0, 40), typed: "Text", ends: Boolean(line.trim()) };
    }

    // Only list what's here if there isn't much of it.
    files(name) {
      const sh = this.shell(name);
      return sh && sh.files.has(sh.cwd, "d") && sh.files.get(ROOT, sh.cwd).kids.size <= 14;
    }

    // Each command in this lab's answers, with the words that go with it.
    vocabulary() {
      if (this.words) return this.words;
      const words = new Map();
      for (const { answer } of this.lab.tasks) {
        let end = null;
        for (const line of answer.split("\n")) {
          if (end) {
            if (end.test(line)) end = null;
            continue;
          }
          const here = /<<-?\s*['"]?(\w+)/.exec(line);
          if (here) end = new RegExp("^\\s*" + here[1] + "$");
          else if (/^\s*(?:sudo )?(?:crontab -e|visudo|vim|vi|nano|systemctl edit|ansible-vault (?:create|edit))\b/.test(line)) end = /^\s*(?::wq|:x)$/;
          // A | or a ; inside quotes doesn't start another command.
          for (const piece of line.match(/(?:'[^']*'|"[^"]*"|&(?!&)|[^|;&])+/g) || []) {
            const [first, ...rest] = piece.trim().split(/\s+/).filter((word) => word && word !== "sudo");
            if (!first || !/^[\w./-]+$/.test(first)) continue;
            words.set(first, new Set([...(words.get(first) || []), ...rest.filter((word) => !/['"]/.test(word))]));
          }
        }
      }
      this.words = words;
      return words;
    }

    // The command `step` places along in the history, or null if there isn't one.
    recall(name, step) {
      const one = this.consoles[name];
      const at = one.at + step;
      if (this.asking(name) || at < 0 || at > one.history.length) return null;
      one.at = at;
      return one.history[at] || "";
    }

    static add(line, word) {
      const last = /\S*$/.exec(line)[0];
      const isPart = last && word.startsWith(last);
      return (isPart ? line.slice(0, line.length - last.length) : line && last ? line + " " : line) + word + (word.endsWith("/") ? "" : " ");
    }

    static undo(line) {
      return /\/$/.test(line) ? line.replace(/[^/\s]*\/$/, "") : line.trimEnd().replace(/\S+$/, "");
    }

    static lines(text) {
      return text.split(/\r?\n/).map((line) => line.replace(COPIED, ""));
    }
  }

  Object.assign(RHEL, { Session });
})(typeof globalThis === "undefined" ? window : globalThis);
