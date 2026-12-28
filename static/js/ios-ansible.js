// A small Ansible for the CCNA simulator. It reads the inventory and playbooks in a lab's `files`, and runs
// two modules, cisco.ios.ios_config and cisco.ios.ios_command, plus debug to print a result.
(function (root) {
  "use strict";

  const { IOS } = root;
  const { add, Shell, parseIf } = IOS;
  const { parse4 } = IOS.util;
  const HOW = "That isn't a form this simulator knows. Try:\n  ansible-playbook -i inventory.ini FILE [--check] [-v]\n  ansible GROUP -i inventory.ini -m cisco.ios.ios_command -a \"commands='show clock'\"";

  // ---- Files

  // Enough YAML for a playbook: maps, lists and plain text, by indentation.
  function yaml(text) {
    const rows = text.split("\n").filter((line) => line.trim() && !/^\s*#|^---/.test(line)).map((line) => ({ at: line.search(/\S/), text: line.trim() }));
    const plain = (word) => (/^(true|yes)$/.test(word) ? true : /^(false|no)$/.test(word) ? false : word.replace(/^(["'])(.*)\1$/, "$2"));
    function block(at) {
      if (rows[0].text.startsWith("- ")) {
        const list = [];
        while (rows.length && rows[0].at === at && rows[0].text.startsWith("- ")) {
          const inside = rows[0].text.slice(2).trim();
          if (/^[\w.]+:(\s|$)/.test(inside)) {
            rows[0] = { at: at + 2, text: inside };
            list.push(block(at + 2));
          } else {
            list.push(plain(inside));
            rows.shift();
          }
        }
        return list;
      }
      const map = {};
      while (rows.length && rows[0].at === at && !rows[0].text.startsWith("- ")) {
        const [, key, value] = /^([\w.]+):\s*(.*)$/.exec(rows[0].text) || [];
        if (!key) throw new Error("line \"" + rows[0].text + "\"");
        rows.shift();
        map[key] = value ? plain(value) : rows.length && rows[0].at >= at && (rows[0].at > at || rows[0].text.startsWith("- ")) ? block(rows[0].at) : null;
      }
      return map;
    }
    return rows.length ? block(rows[0].at) : null;
  }

  // Groups of devices, each with its address.
  function inventory(text) {
    const groups = { all: [] };
    let group = "";
    for (const line of text.split("\n").map((one) => one.trim())) {
      const title = /^\[(\S+)\]$/.exec(line);
      if (title) { [, group] = title; continue; }
      if (!line || /^[#;]/.test(line) || group.includes(":")) continue;
      const [name, ...rest] = line.split(/\s+/);
      const vars = Object.fromEntries(rest.map((item) => item.split("=")));
      const host = { name, ip: vars.ansible_host || name };
      groups.all.push(host);
      if (group) (groups[group] = groups[group] || []).push(host);
    }
    const user = /^ansible_user=(\S+)/m.exec(text);
    return { groups, user: user ? user[1] : "admin" };
  }

  // ---- Running

  // Ansible logs in with SSH, so the device has to be reachable and have the user.
  function connect(sh, host, user) {
    const addr = parse4(host.ip);
    const met = addr === null ? { ok: false } : sh.net.reach(sh.dev, addr, "tcp", 22);
    if (!met.ok || met.dev.kind === "host" || !met.dev.keyBits) return { error: "ssh connection failed: Connection timed out: " + host.ip };
    const known = met.dev.secrets["user " + user];
    if (!known) return { error: "Authentication failed for user " + user };
    const shell = new Shell(sh.net, met.dev.name);
    shell.plain = true;
    shell.mode = known.level === 15 ? "priv" : "exec";
    return { shell };
  }

  const listed = (value) => (value === null || value === undefined ? [] : [].concat(value));
  const isWrong = (out) => /^\s*\^$|^% (Invalid|Incomplete|Ambiguous)/m.test(out);

  // Sends only the lines that aren't there already. The text has to match the running configuration.
  function config(shell, args, check) {
    const { dev } = shell;
    const parents = listed(args.parents);
    const lines = listed(args.lines);
    let section = "";
    if (parents.length) {
      const [first] = parents;
      const port = /^interface (.+)$/.exec(first);
      const found = port && parseIf(port[1].split(/\s+/).map((text) => ({ text })), 0);
      section = found ? "interface " + found.value : first;
    }
    const missing = lines.filter((line) => (line.startsWith("hostname ") ? dev.host !== line.slice(9) : !dev.has(section, line)));
    if (!missing.length || check) return { changed: missing.length > 0, sent: [...(missing.length ? parents : []), ...missing] };
    shell.run("configure terminal");
    for (const line of [...parents, ...missing]) {
      const out = shell.run(line);
      if (isWrong(out)) { shell.run("end"); return { failed: true, msg: line + "\n" + out.trim() }; }
    }
    shell.run("end");
    if (args.save_when) shell.run("write memory");
    return { changed: true, sent: [...parents, ...missing] };
  }

  function command(shell, args) {
    const out = [];
    for (const line of listed(args.commands)) {
      const text = shell.run(line);
      if (isWrong(text)) return { failed: true, msg: line + "\n" + text.trim() };
      out.push(text);
    }
    return { changed: false, stdout: out };
  }

  const MODULES = { config, command };
  const moduleOf = (name) => { const found = /^(?:cisco\.ios\.)?ios_(config|command)$/.exec(name); return found && found[1]; };
  const bar = (text) => (text + " ").padEnd(64, "*");
  const quoted = (lines) => lines.map((line) => "            " + JSON.stringify(line)).join(",\n");

  function play(sh, book, hosts, user, { check, loud }) {
    const out = ["", bar("PLAY [" + (book.name || book.hosts) + "]")];
    const score = hosts.map((host) => ({ host, ok: 0, changed: 0, unreachable: 0, failed: 0 }));
    const saved = new Map();
    for (const task of listed(book.tasks)) {
      const live = score.filter((one) => !one.failed && !one.unreachable);
      if (!live.length) break;
      const name = Object.keys(task).find((key) => moduleOf(key));
      const debug = task["ansible.builtin.debug"] || task.debug;
      out.push("", bar("TASK [" + (task.name || name) + "]"));
      if (!name && !debug) { out.push("ERROR! This simulator only runs ios_config, ios_command and debug."); break; }
      for (const one of live) {
        const { host } = one;
        if (debug) {
          one.ok += 1;
          const [key] = String(debug.var || "").split(".");
          const result = saved.get(host.name + " " + key);
          out.push("ok: [" + host.name + "] => {", "    \"" + (debug.var || "msg") + "\": " + (result ? "[\n        [\n" + result.stdout.map((text) => quoted(text.split("\n"))).join("\n        ],\n        [\n") + "\n        ]\n    ]" : JSON.stringify(debug.msg || "VARIABLE IS NOT DEFINED!")), "}");
          continue;
        }
        const { shell, error } = connect(sh, host, user);
        // With network_cli, a connection that doesn't work is a failed task, not an unreachable host.
        if (error) { one.failed = 1; out.push("fatal: [" + host.name + "]: FAILED! => {\"changed\": false, \"msg\": \"" + error + "\"}"); continue; }
        const kind = moduleOf(name);
        const result = MODULES[kind](shell, task[name] || {}, check);
        if (result.failed) { one.failed = 1; out.push("fatal: [" + host.name + "]: FAILED! => {\"changed\": false, \"msg\": " + JSON.stringify(result.msg) + "}"); continue; }
        one.ok += 1;
        if (result.changed) one.changed += 1;
        if (task.register) saved.set(host.name + " " + task.register, result);
        out.push((result.changed ? "changed" : "ok") + ": [" + host.name + "]" + (loud ? " => " + JSON.stringify({ changed: result.changed, ...(result.sent && result.sent.length ? { commands: result.sent } : {}) }) : ""));
      }
    }
    out.push("", bar("PLAY RECAP"));
    for (const one of score) out.push(one.host.name.padEnd(12) + ": ok=" + one.ok + "    changed=" + one.changed + "    unreachable=" + one.unreachable + "    failed=" + one.failed);
    return out.join("\n");
  }

  // Splits a command into words, keeping "quoted text" together.
  const words = (text) => [...text.matchAll(/"([^"]*)"|(\S+)/g)].map((found) => (found[1] === undefined ? found[2] : found[1]));

  function options(text) {
    const given = { rest: [] };
    const list = words(text);
    while (list.length) {
      const word = list.shift();
      if (/^-[ima]$/.test(word)) given[word[1]] = list.shift();
      else if (word === "--check" || word === "-C") given.check = true;
      else if (/^-v+$/.test(word)) given.loud = true;
      else if (word.startsWith("-")) return null;
      else given.rest.push(word);
    }
    return given;
  }

  function open(sh, name) {
    const text = (sh.dev.files || {})[name];
    if (text === undefined) throw new Error("ERROR! " + name + " could not be found. Type ls to see the files.");
    return text;
  }

  function hostsFor(list, pattern) {
    return list.groups[pattern] || list.groups.all.filter((host) => host.name === pattern);
  }

  add("linux", "h", "ansible-playbook <line>", (sh, [line]) => {
    const given = options(line);
    if (!given || !given.i || given.rest.length !== 1) return HOW;
    try {
      const list = inventory(open(sh, given.i));
      const text = open(sh, given.rest[0]);
      let books;
      try { books = listed(yaml(text)); } catch (error) { return "ERROR! We were unable to read the playbook at " + error.message; }
      return books.map((book) => play(sh, book, hostsFor(list, book.hosts), list.user, given)).join("\n").trim();
    } catch (error) {
      return error.message;
    }
  });

  add("linux", "h", "ansible <line>", (sh, [line]) => {
    const given = options(line);
    if (!given || !given.i || given.rest.length !== 1 || !given.m) return HOW;
    const kind = moduleOf(given.m);
    const args = /^(commands|lines)=(["']?)(.*)\2$/.exec(given.a || "");
    if (!kind || !args) return HOW;
    try {
      const list = inventory(open(sh, given.i));
      return hostsFor(list, given.rest[0]).map((host) => {
        const { shell, error } = connect(sh, host, list.user);
        if (error) return host.name + " | FAILED! => {\n    \"changed\": false,\n    \"msg\": \"" + error + "\"\n}";
        const result = MODULES[kind](shell, { [args[1]]: args[3].split(/\s*,\s*/) }, given.check);
        if (result.failed) return host.name + " | FAILED! => {\n    \"changed\": false,\n    \"msg\": " + JSON.stringify(result.msg) + "\n}";
        const lines = result.stdout ? ",\n    \"stdout_lines\": [\n        [\n" + quoted(result.stdout[0].split("\n")) + "\n        ]\n    ]" : "";
        return host.name + " | " + (result.changed ? "CHANGED" : "SUCCESS") + " => {\n    \"changed\": " + Boolean(result.changed) + lines + "\n}";
      }).join("\n") || "[WARNING]: No hosts matched, nothing to do";
    } catch (error) {
      return error.message;
    }
  });
})(typeof globalThis === "undefined" ? window : globalThis);
