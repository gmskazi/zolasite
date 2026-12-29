// The everyday commands of the simulated RHEL servers: the ones built into bash, files and directories, text,
// archives, and finding help. The messages are copied from a real CentOS Stream 10 system.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, Leave, Node, add, letters, modeFrom, byName } = RHEL;

  // ---- Reading options

  // Splits arguments into { flags, values, rest }. `takes` lists the options with a value after them, such as
  // "-n --lines". `-abc` counts as -a, -b and -c unless one of them takes a value.
  function options(args, takes = "", { stop = false, known = null } = {}) {
    const wants = takes.split(" ").filter(Boolean);
    const found = { flags: new Set(), values: {}, rest: [], all: {} };
    const give = (name, value) => {
      found.flags.add(name);
      found.values[name] = value;
      (found.all[name] = found.all[name] || []).push(value);
    };
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i];
      if (arg === "--") {
        found.rest.push(...args.slice(i + 1));
        break;
      }
      if (/^--\w/.test(arg)) {
        const [name, ...value] = arg.split("=");
        if (known && !known.includes(name)) throw new Fail("unrecognized option '" + name + "'");
        if (value.length) give(name, value.join("="));
        else if (wants.includes(name)) {
          if (args[i + 1] === undefined) throw new Fail("option '" + name + "' requires an argument");
          i += 1;
          give(name, args[i]);
        } else found.flags.add(name);
      } else if (/^-[^-\s]/.test(arg)) {
        for (let j = 1; j < arg.length; j += 1) {
          const name = "-" + arg[j];
          if (known && !known.includes(name)) throw new Fail("invalid option -- '" + arg[j] + "'");
          if (!wants.includes(name)) {
            found.flags.add(name);
            continue;
          }
          const value = arg.slice(j + 1) || args[i + 1];
          if (value === undefined) throw new Fail("option requires an argument -- '" + arg[j] + "'");
          if (!arg.slice(j + 1)) i += 1;
          give(name, value);
          break;
        }
      } else {
        found.rest.push(arg);
        if (stop) {
          found.rest.push(...args.slice(i + 1));
          break;
        }
      }
    }
    found.has = (...names) => names.some((name) => found.flags.has(name));
    found.get = (...names) => names.map((name) => found.values[name]).find((value) => value !== undefined);
    return found;
  }

  // Does something for each argument, saying what went wrong with one and carrying on with the next.
  function each(name, list, io, action, words = (item) => item) {
    let status = 0;
    for (const item of list) {
      try {
        action(item);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        const label = words(item);
        io.err(name + ": " + (label ? label + ": " : "") + error.message + "\n");
        status = error.status;
      }
    }
    return status;
  }

  const lines = (text) => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));
  const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

  // The text of the named files one after another, or what was piped in.
  function input(sh, name, files, io) {
    if (!files.length) return io.in;
    let text = "";
    let failed = false;
    for (const file of files) {
      if (file === "-") {
        text += io.in;
        continue;
      }
      try {
        text += sh.files.read(sh, file);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err(name + ": " + file + ": " + error.message + "\n");
        failed = true;
      }
    }
    if (failed && !text) throw new Fail("", 1);
    return text;
  }

  // ---- Dates and columns

  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const two = (n) => String(n).padStart(2, "0");

  // The time that words such as "2027-02-08 09:30", "tomorrow" or "2 days ago" mean, or null. A time without a zone is
  // in the server's own, never in the zone of whoever is reading the page.
  function when(sh, said) {
    const now = sh.world.now;
    const [, sign, count, unit, ago] = /^([-+]?)\s*(\d+)\s*(min|minute|hour|day|week|month|year)s?(\s+ago)?$/.exec(said) || [];
    if (unit) return now + (sign === "-" || ago ? -1 : 1) * Number(count) * { min: 60000, minute: 60000, hour: 3600000, day: 86400000, week: 604800000, month: 2592000000, year: 31536000000 }[unit];
    const days = { today: 0, now: 0, tomorrow: 1, yesterday: -1 }[said];
    if (days !== undefined) return now + days * 86400000;
    if (/^@\d+$/.test(said)) return Number(said.slice(1)) * 1000;
    if (/(?:Z|UTC|GMT|[-+]\d\d:?\d\d)$/.test(said) && !Number.isNaN(Date.parse(said))) return Date.parse(said);
    const [, day, hour = "0", minute = "0", second = "0"] = /^(\d{4}-\d\d-\d\d)(?:[ T]+(\d{1,2}):(\d\d)(?::(\d\d))?)?$/.exec(said) || [];
    const clock = day ? Date.parse(day + "T00:00:00Z") + (Number(hour) * 3600 + Number(minute) * 60 + Number(second)) * 1000 : Date.parse(said + " UTC");
    return Number.isNaN(clock) ? null : clock - sh.m.zone.minutes * 60000;
  }

  // A time as `date +format` prints it, in the server's own time zone, which is kept as minutes from UTC.
  function date(time, format, machine) {
    const zone = machine ? machine.zone : { name: "UTC", minutes: 0 };
    const d = new Date(time + zone.minutes * 60000);
    const year = d.getUTCFullYear();
    const first = Date.UTC(year, 0, 1);
    const parts = {
      Y: year, m: two(d.getUTCMonth() + 1), d: two(d.getUTCDate()), e: String(d.getUTCDate()).padStart(2, " "), H: two(d.getUTCHours()), M: two(d.getUTCMinutes()), S: two(d.getUTCSeconds()),
      a: DAYS[d.getUTCDay()], A: LONG_DAYS[d.getUTCDay()], b: MONTHS[d.getUTCMonth()], B: LONG_MONTHS[d.getUTCMonth()], y: two(year % 100), Z: zone.name, z: (zone.minutes < 0 ? "-" : "+") + two(Math.floor(Math.abs(zone.minutes) / 60)) + two(Math.abs(zone.minutes) % 60),
      s: Math.floor(time / 1000), N: "123456789", p: d.getUTCHours() < 12 ? "AM" : "PM", I: two(d.getUTCHours() % 12 || 12), j: String(Math.floor((d - first) / 86400000) + 1).padStart(3, "0"), u: d.getUTCDay() || 7, w: d.getUTCDay(), n: "\n", t: "\t", "%": "%",
    };
    parts.F = parts.Y + "-" + parts.m + "-" + parts.d;
    parts.T = parts.H + ":" + parts.M + ":" + parts.S;
    parts.R = parts.H + ":" + parts.M;
    parts.D = parts.m + "/" + parts.d + "/" + parts.y;
    return format.replace(/%([a-zA-Z%])/g, (all, letter) => (parts[letter] === undefined ? all : parts[letter]));
  }

  // Rows lined up in columns. `right` lists the columns to line up on the right.
  function table(rows, { right = [], gap = 1, last = false } = {}) {
    const widths = [];
    for (const row of rows) row.forEach((cell, i) => { widths[i] = Math.max(widths[i] || 0, String(cell).length); });
    return rows.map((row) => row.map((cell, i) => {
      if (right.includes(i)) return String(cell).padStart(widths[i]);
      return i === row.length - 1 && !last ? String(cell) : String(cell).padEnd(widths[i]);
    }).join(" ".repeat(gap)).replace(/\s+$/, last ? "$&" : "")).join("\n") + (rows.length ? "\n" : "");
  }

  // 1536 as "1.5K", the way `ls -h`, `du -h` and `df -h` round up.
  function human(bytes, units = "BKMGTP", places = 1) {
    let n = bytes;
    let i = 0;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i += 1;
    }
    if (i === 0) return String(Math.ceil(n));
    return (n < 10 ? (Math.ceil(n * 10 ** places) / 10 ** places).toFixed(places) : Math.ceil(n)) + units[i];
  }

  // ---- Regular expressions

  // POSIX basic and extended patterns, as JavaScript ones.
  function extended(text) {
    return text.replace(/\[\[:(\w+):\]\]/g, (all, name) => "[" + (CLASSES[name] || "") + "]").replace(/\[:(\w+):\]/g, (all, name) => CLASSES[name] || "").replace(/\\[<>]/g, "\\b").replace(/\{,/g, "{0,");
  }
  const CLASSES = { digit: "0-9", alpha: "A-Za-z", alnum: "A-Za-z0-9", upper: "A-Z", lower: "a-z", space: "\\s", blank: " \\t", punct: "!-\\/:-@\\[-`{-~", xdigit: "0-9A-Fa-f" };
  function basic(text) {
    let out = "";
    let inside = false;
    for (let i = 0; i < text.length; i += 1) {
      const c = text[i];
      if (inside) {
        out += c;
        if (c === "]" && text[i - 1] !== "[" && !/\[:\w+:$/.test(text.slice(0, i))) inside = false;
      } else if (c === "[") {
        inside = true;
        out += c;
      } else if (c === "\\" && /[+?|(){}]/.test(text[i + 1] || "")) {
        i += 1;
        out += text[i];
      } else if (c === "\\") {
        i += 1;
        out += "\\" + (text[i] || "\\");
      } else if (/[+?|(){}]/.test(c)) {
        out += "\\" + c;
      } else if (c === "*" && (i === 0 || /[(|^]$/.test(out))) {
        out += "\\*";
      } else {
        out += c;
      }
    }
    return extended(out);
  }
  function pattern(text, { wide = false, flags = "" } = {}) {
    try {
      return new RegExp(wide ? extended(text) : basic(text), flags);
    } catch (error) {
      throw new Fail("Unmatched [, [^, [:, [., or [=", 2);
    }
  }

  // ---------------------------------------------------------------- Built into bash

  const own = { builtin: true };

  add("cd", function (sh, args, io) {
    const to = args[0] === "-" ? sh.vars.get("OLDPWD") || sh.cwd : args[0] || sh.vars.get("HOME");
    let node;
    try {
      node = sh.files.get(sh, to);
      if (node.type !== "d") throw new Fail("Not a directory");
      if (!sh.files.may(sh, node, 1)) throw new Fail("Permission denied");
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err(sh.label + "cd: " + to + ": " + error.message + "\n");
      return 1;
    }
    sh.set("OLDPWD", sh.cwd);
    sh.cwd = sh.files.absolute(sh, to);
    sh.set("PWD", sh.cwd);
    if (args[0] === "-") io.out(sh.cwd + "\n");
    return 0;
  }, own);

  add("pwd", (sh, args, io) => io.out(sh.cwd + "\n"), own);
  add("true :", () => 0, own);
  add("false", () => 1, own);
  add("exit logout", (sh, args, io) => {
    if (sh.interactive) io.err(sh.login ? "logout\n" : "exit\n");
    throw new Leave("exit", args.length ? Number(args[0]) : sh.status);
  }, own);
  add("return", (sh, args) => { throw new Leave("return", args.length ? Number(args[0]) : sh.status); }, own);
  add("break", (sh, args) => { throw new Leave("break", Number(args[0] || 1)); }, own);
  add("continue", (sh, args) => { throw new Leave("continue", Number(args[0] || 1)); }, own);
  add("wait trap ulimit shopt bind complete", () => 0, own);

  const escapes = (text) => text.replace(/\\(n|t|\\|e|a|r|0\d{0,3})/g, (all, c) => ({ n: "\n", t: "\t", "\\": "\\", e: "\u001b", a: "", r: "\r" }[c] || ""));
  add("echo", function (sh, args, io) {
    let i = 0;
    let end = "\n";
    let special = false;
    for (; /^-[neE]+$/.test(args[i] || ""); i += 1) {
      if (args[i].includes("n")) end = "";
      if (args[i].includes("e")) special = true;
    }
    const text = args.slice(i).join(" ");
    io.out((special ? escapes(text) : text) + end);
  }, own);

  // printf-style formatting, for printf and awk.
  function format(text, args) {
    let at = 0;
    const once = () => escapes(text).replace(/%([-0]*)(\d*)(?:\.(\d+))?([sdiufxoc%])/g, (all, flags, width, places, kind) => {
      if (kind === "%") return "%";
      let value = args[at] === undefined ? (kind === "s" ? "" : 0) : args[at];
      at += 1;
      if (kind === "d" || kind === "i") value = Math.trunc(Number(value) || 0);
      if (kind === "f") value = (Number(value) || 0).toFixed(places === undefined ? 6 : Number(places));
      if (kind === "x") value = Number(value).toString(16);
      if (kind === "o") value = Number(value).toString(8);
      if (kind === "s" && places !== undefined) value = String(value).slice(0, Number(places));
      return flags.includes("-") ? String(value).padEnd(Number(width)) : String(value).padStart(Number(width), flags.includes("0") ? "0" : " ");
    });
    let out = once();
    while (at < args.length && at > 0) out += once();
    return out;
  }
  add("printf", (sh, args, io) => { const [text = "", ...rest] = args[0] === "--" ? args.slice(1) : args; io.out(format(text, rest)); }, own);

  add("export declare local readonly typeset", function (sh, args, io) {
    const names = args.filter((arg) => !arg.startsWith("-"));
    if (!names.length) for (const name of [...sh.exports].sort()) io.out('declare -x ' + name + '="' + (sh.vars.get(name) || "") + '"\n');
    for (const arg of names) {
      const [name, ...value] = arg.split("=");
      if (arg.includes("=")) sh.set(name, value.join("="));
      sh.exports.add(name);
    }
  }, own);
  add("unset", (sh, args) => args.forEach((name) => { sh.vars.delete(name); sh.exports.delete(name); sh.funcs.delete(name); }), own);
  add("shift", (sh, args) => {
    const n = Number(args[0] || 1);
    if (n > sh.args.length) return 1;
    sh.args = sh.args.slice(n);
    return 0;
  }, own);
  add("set", function (sh, args) {
    for (const [i, arg] of args.entries()) {
      if (arg === "--") {
        sh.args = args.slice(i + 1);
        return;
      }
      const on = arg[0] === "-";
      if (/^[-+]\w*e/.test(arg)) sh.errexit = on;
      if (/^[-+]\w*u/.test(arg)) sh.nounset = on;
    }
  }, own);
  add("alias", function (sh, args, io) {
    if (!args.length) for (const [name, value] of sh.aliases) io.out("alias " + name + "='" + value + "'\n");
    for (const arg of args) {
      const [name, ...value] = arg.split("=");
      if (value.length) sh.aliases.set(name, value.join("="));
    }
  }, own);
  add("unalias", (sh, args) => args.forEach((name) => sh.aliases.delete(name)), own);
  add("source .", function* (sh, args, io) {
    if (!args[0]) throw new Fail("filename argument required", 2);
    const was = sh.args;
    if (args.length > 1) sh.args = args.slice(1);
    try {
      return yield* sh.source(sh.files.read(sh, args[0]), io, args[0]);
    } finally {
      if (args.length > 1) sh.args = was;
    }
  }, own);
  add("eval", function* (sh, args, io) { return yield* sh.source(args.join(" "), io, "eval"); }, own);
  add("command", function* (sh, args, io) {
    if (args[0] !== "-v") return yield* sh.call(args, io, true);
    const path = RHEL.commands.has(args[1]) && RHEL.commands.get(args[1]).builtin ? args[1] : sh.which(args[1] || "");
    if (path) io.out(path + "\n");
    return path ? 0 : 1;
  }, own);
  add("type", function (sh, args, io) {
    return each("type", args, io, (name) => {
      const known = RHEL.commands.get(name);
      if (sh.aliases.has(name)) io.out(name + " is aliased to `" + sh.aliases.get(name) + "'\n");
      else if (sh.funcs.has(name)) io.out(name + " is a function\n");
      else if (known && known.builtin) io.out(name + " is a shell builtin\n");
      else if (sh.which(name)) io.out(name + " is " + sh.which(name) + "\n");
      else throw new Fail("not found");
    });
  }, own);
  add("test", (sh, args) => (sh.test(args) ? 0 : 1), own);
  add("[", function (sh, args) {
    if (args[args.length - 1] !== "]") throw new Fail("missing `]'", 2);
    return sh.test(args.slice(0, -1)) ? 0 : 1;
  }, own);
  add("read", function* (sh, args, io) {
    const opts = options(args, "-p -t -n -d");
    let line;
    if (io.piped) {
      if (!io.in) return 1;
      const stop = io.in.indexOf("\n");
      line = stop < 0 ? io.in : io.in.slice(0, stop);
      io.in = stop < 0 ? "" : io.in.slice(stop + 1);
    } else {
      line = yield { ask: opts.get("-p") || "", secret: opts.has("-s") };
    }
    const names = opts.rest.length ? opts.rest : ["REPLY"];
    const ifs = sh.vars.has("IFS") ? sh.vars.get("IFS") : " \t\n";
    if (!opts.has("-r")) line = line.replace(/\\(.)/g, "$1");
    if (names.length === 1) {
      sh.set(names[0], ifs.includes(" ") ? line.trim() : line);
      return 0;
    }
    const cut = ifs ? new RegExp("[" + RHEL.escape(ifs) + "]" + (ifs.trim() ? "" : "+")) : /$^/;
    let rest = ifs.trim() ? line : line.trim();
    names.forEach((name, i) => {
      const at = i === names.length - 1 ? -1 : rest.search(cut);
      sh.set(name, at < 0 ? rest : rest.slice(0, at));
      rest = at < 0 ? "" : rest.slice(at + rest.slice(at).match(cut)[0].length);
    });
    return 0;
  }, own);
  add("umask", function (sh, args, io) {
    if (args[0] === "-S") {
      const bits = (n) => (n & 4 ? "r" : "") + (n & 2 ? "w" : "") + (n & 1 ? "x" : "");
      const open = ~sh.umask & 0o777;
      io.out("u=" + bits(open >> 6) + ",g=" + bits(open >> 3) + ",o=" + bits(open) + "\n");
    } else if (!args.length) {
      io.out(sh.umask.toString(8).padStart(4, "0") + "\n");
    } else if (/^[0-7]{1,4}$/.test(args[0])) {
      sh.umask = parseInt(args[0], 8);
    } else {
      sh.umask = ~modeFrom(args[0], ~sh.umask & 0o777, false, 0) & 0o777;
    }
  }, own);
  add("history", (sh, args, io) => (sh.past || []).forEach((line, i) => io.out(String(i + 1).padStart(5) + "  " + line + "\n")), own);
  add("jobs", (sh, args, io) => sh.m.jobs(sh).forEach((job, i, all) => io.out("[" + (i + 1) + "]" + (i === all.length - 1 ? "+" : "-") + "  Running                 " + (job.typed || job.command) + " &\n")), own);
  add("fg bg disown", (sh, args, io) => {
    if (!sh.m.jobs(sh).length) throw new Fail("current: no such job");
    io.err("The simulator leaves jobs in the background. Use jobs and kill.\n");
  }, own);
  add("help", (sh, args, io) => io.out("These commands are built into the shell. Use `man` followed by a command to read about it.\n"), own);
  add("exec", function* (sh, args, io) {
    if (!args.length) return 0;
    throw new Leave("exit", yield* sh.call(args, io));
  }, own);

  add("bash sh", function* (sh, args, io) {
    const opts = options(args, "-c", { stop: true });
    if (opts.has("-c")) {
      return yield* sh.script_(opts.rest[0] || "bash", opts.rest.slice(1), io, opts.get("-c"));
    }
    if (opts.rest.length) {
      let text;
      try {
        text = sh.files.read(sh, opts.rest[0]);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err("bash: " + opts.rest[0] + ": " + error.message + "\n");
        return 127;
      }
      if (opts.has("-n")) {
        try {
          new RHEL.Parser(text).list();
          return 0;
        } catch (error) {
          io.err(opts.rest[0] + ": " + (error instanceof RHEL.Incomplete ? "line " + lines(text).length + ": syntax error: unexpected end of file" : "syntax error near unexpected token `" + error.message + "'") + "\n");
          return 2;
        }
      }
      return yield* sh.script_(opts.rest[0], opts.rest.slice(1), io, text);
    }
    if (io.piped) return yield* sh.script_("bash", [], io, io.in);
    const child = sh.fork();
    return yield* RHEL.interactive(child);
  }, { pkg: "bash" });

  add("env printenv", function (sh, args, io) {
    if (args.length && !args[0].includes("=")) {
      const value = sh.vars.get(args[0]);
      if (value === undefined) return 1;
      io.out(value + "\n");
      return 0;
    }
    for (const name of sh.exports) io.out(name + "=" + (sh.vars.get(name) || "") + "\n");
    return 0;
  });
  add("which", function (sh, args, io) {
    let status = 0;
    for (const name of args) {
      const path = sh.which(name);
      if (path) {
        io.out(path + "\n");
      } else {
        io.err("/usr/bin/which: no " + name + " in (" + sh.vars.get("PATH") + ")\n");
        status = 1;
      }
    }
    return status;
  }, { pkg: "which" });
  add("sleep", (sh, args) => {
    if (!args.length) throw new Fail("missing operand");
    // It never ends, so a service that runs it stays up. At a prompt, that's a wait for Ctrl+C.
    if (/^inf(?:inity)?$/i.test(args[0])) {
      if (sh.world.service || sh.quiet) throw new RHEL.Stay();
      sh.world.note("`sleep infinity` never ends, so the simulator doesn't wait for it.");
      return;
    }
    sh.world.now += Number.parseFloat(args[0]) * ({ m: 60, h: 3600, d: 86400 }[args[0].slice(-1)] || 1) * 1000;
  });
  add("clear reset", (sh) => { sh.world.clear = true; }, { pkg: "ncurses" });
  add("yes", (sh, args, io) => io.out("y\n".repeat(200)));
  add("seq", function (sh, args, io) {
    const n = args.filter((arg) => !/^-[a-z]/.test(arg)).map(Number);
    const [from, step, to] = n.length === 1 ? [1, 1, n[0]] : n.length === 2 ? [n[0], 1, n[1]] : n;
    for (let i = from, turns = 0; (step > 0 ? i <= to : i >= to) && turns < 10000; i += step, turns += 1) io.out(i + "\n");
  });
  add("date", function (sh, args, io) {
    const opts = options(args, "-d --date -s --set");
    let time = sh.world.now;
    const said = opts.get("-d", "--date");
    if (opts.has("-s", "--set") && sh.uid) throw new Fail("cannot set date: Operation not permitted");
    if (said !== undefined) {
      time = when(sh, said);
      if (time === null) throw new Fail("invalid date '" + said + "'");
    }
    const wanted = opts.rest.find((arg) => arg[0] === "+");
    const zone = opts.has("-u") ? null : sh.m;
    io.out(date(time, wanted ? wanted.slice(1) : opts.has("-I") ? "%F" : "%a %b %e %I:%M:%S %p %Z %Y", zone) + "\n");
  });

  // ---------------------------------------------------------------- Files and directories

  const kind = { d: "directory", f: "regular file", l: "symbolic link", b: "block special file", c: "character special file" };

  function long(sh, node, name, opts) {
    const half = node.time < sh.world.now - 15552000000 || node.time > sh.world.now + 3600000;
    const size = node.type === "b" || node.type === "c" ? node.rdev : opts.has("-h", "--human-readable") ? human(node.size) : node.size;
    const who = opts.has("-n") ? [node.uid, node.gid] : [sh.m.userName(node.uid), sh.m.groupName(node.gid)];
    return [
      ...(opts.has("-i") ? [node.ino] : []), letters(node) + (sh.m.selinux ? "." : ""), node.type === "d" ? Math.max(2, [...node.kids.values()].filter((kid) => kid.type === "d").length + 2) : node.links,
      ...who, ...(opts.has("-Z") ? [sh.m.context(node)] : []), size, date(node.time, half ? "%b %e  %Y" : "%b %e %H:%M", sh.m), name + (node.type === "l" ? " -> " + node.target : ""),
    ];
  }

  add("ls dir", function (sh, args, io) {
    const opts = options(args, "--color --time-style --sort");
    const paths = opts.rest.length ? opts.rest : ["."];
    const wide = opts.has("-l", "-n", "-o", "-g");
    let status = 0;
    const show = (entries, total) => {
      const list = [...entries];
      if (opts.has("-t")) list.sort((a, b) => b.node.time - a.node.time || byName(a.name, b.name));
      else if (opts.has("-S")) list.sort((a, b) => b.node.size - a.node.size || byName(a.name, b.name));
      else if (!opts.has("-U")) list.sort((a, b) => byName(a.name, b.name));
      if (opts.has("-r")) list.reverse();
      const mark = ({ name, node }) => name + (opts.has("-F") ? { d: "/", l: wide ? "" : "@" }[node.type] || (node.mode & 0o111 && node.type === "f" ? "*" : "") : opts.has("-p") && node.type === "d" ? "/" : "");
      if (wide) {
        if (total) io.out("total " + (opts.has("-h") ? human(list.reduce((sum, { node }) => sum + blocks(node), 0) * 1024) : list.reduce((sum, { node }) => sum + blocks(node), 0)) + "\n");
        const at = opts.has("-i") ? 1 : 0;
        const rows = list.map((entry) => long(sh, entry.node, mark(entry), opts));
        io.out(table(rows, { right: [at + 1, at + 4, ...(opts.has("-Z") ? [at + 5] : [])] }));
      } else if (opts.has("-Z")) {
        io.out(table(list.map((entry) => [sh.m.context(entry.node), mark(entry)]), { right: [0] }));
      } else if (opts.has("-1") || io.piped === undefined && io.plain) {
        list.forEach((entry) => io.out(mark(entry) + "\n"));
      } else if (list.length) {
        const names = list.map((entry) => (opts.has("-i") ? entry.node.ino + " " : "") + mark(entry));
        const line = names.join("  ");
        io.out(io.out === sh.world.print && line.length <= 90 ? line + "\n" : names.join("\n") + "\n");
      }
    };
    const files = [];
    const dirs = [];
    for (const path of paths) {
      try {
        let node = sh.files.get(sh, path, !(opts.has("-d", "-l") && !path.endsWith("/")));
        if (node.type === "l" && !opts.has("-d") && !opts.has("-l")) node = sh.files.get(sh, path);
        if (node.type === "l" && opts.has("-L")) node = sh.files.get(sh, path);
        (node.type === "d" && !opts.has("-d") ? dirs : files).push({ name: path, node });
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err("ls: cannot access '" + path + "': " + error.message + "\n");
        status = 2;
      }
    }
    if (files.length) show(files);
    const visit = (path, node, first) => {
      if (!first) io.out("\n");
      if (paths.length > 1 || opts.has("-R")) io.out(path + ":\n");
      if (!sh.files.may(sh, node, 4)) {
        io.err("ls: cannot open directory '" + path + "': Permission denied\n");
        status = 2;
        return;
      }
      const here = sh.files.absolute(sh, path);
      const entries = [...node.kids].filter(([name]) => opts.has("-a", "-A") || name[0] !== ".").map(([name, kid]) => {
        const mount = sh.files.mountAt((here === "/" ? "" : here) + "/" + name);
        return { name, node: mount ? mount.volume.root : kid };
      });
      if (opts.has("-a")) entries.push({ name: ".", node }, { name: "..", node: sh.files.get(RHEL.ROOT, here + "/..") });
      show(entries, true);
      if (opts.has("-R")) entries.filter((entry) => entry.node.type === "d" && !/^\.\.?$/.test(entry.name)).sort((a, b) => byName(a.name, b.name)).forEach((entry) => visit(path.replace(/\/$/, "") + "/" + entry.name, entry.node, false));
    };
    dirs.sort((a, b) => byName(a.name, b.name)).forEach(({ name, node }, i) => visit(name, node, i === 0 && !files.length));
    return status;
  });
  const blocks = (node) => (node.type === "l" || (node.type === "d" && !node.kids.size) ? 0 : node.type === "d" ? 0 : Math.ceil(node.size / 4096) * 4);

  add("cat", function (sh, args, io) {
    const opts = options(args);
    if (!opts.rest.length) opts.rest.push("-");
    let n = 0;
    return each("cat", opts.rest, io, (path) => {
      let text = path === "-" ? io.in : sh.files.read(sh, path);
      if (opts.has("-n")) text = lines(text).map((line) => { n += 1; return String(n).padStart(6) + "\t" + line + "\n"; }).join("");
      if (opts.has("-A", "-e")) text = text.replace(/\t/g, "^I").replace(/\n/g, "$\n");
      io.out(text);
    });
  });
  add("less more", (sh, args, io) => io.out(input(sh, "less", options(args).rest, io)), { pkg: "less" });
  add("tac", (sh, args, io) => io.out(lines(input(sh, "tac", args, io)).reverse().map((line) => line + "\n").join("")));

  add("touch", function (sh, args, io) {
    const opts = options(args, "-d --date -t -r --reference");
    if (!opts.rest.length) throw new Fail("missing file operand");
    // -t takes [[CC]YY]MMDDhhmm[.ss]
    const stamp = /^(?:(\d\d)?(\d\d))?(\d\d)(\d\d)(\d\d)(\d\d)(?:\.(\d\d))?$/.exec(opts.get("-t") || "");
    if (opts.has("-t") && !stamp) throw new Fail("invalid date format '" + opts.get("-t") + "'");
    const said = stamp ? (stamp[2] ? (stamp[1] || "20") + stamp[2] : date(sh.world.now, "%Y", sh.m)) + "-" + stamp[3] + "-" + stamp[4] + " " + stamp[5] + ":" + stamp[6] + ":" + (stamp[7] || "00") : opts.get("-d", "--date");
    if (said !== undefined && when(sh, said) === null) throw new Fail("invalid date format '" + said + "'");
    return each("touch", opts.rest, io, (path) => {
      const { node } = sh.files.find(sh, path);
      const time = opts.has("-r") ? sh.files.get(sh, opts.get("-r")).time : said === undefined ? sh.world.now : when(sh, said);
      if (node) {
        if (!sh.files.may(sh, node, 2)) throw new Fail("Permission denied");
        node.time = time;
      } else if (!opts.has("-c")) sh.files.make(sh, path, "f", { time });
    }, (path) => "cannot touch '" + path + "'");
  });

  add("mkdir", function (sh, args, io) {
    const opts = options(args, "-m --mode");
    if (!opts.rest.length) throw new Fail("missing operand");
    return each("mkdir", opts.rest, io, (path) => {
      const make = (one) => {
        const node = sh.files.make(sh, one.replace(/(.)\/+$/, "$1"), "d");
        if (opts.has("-v")) io.out("mkdir: created directory '" + one + "'\n");
        return node;
      };
      let node;
      if (opts.has("-p", "--parents")) {
        const parts = sh.files.absolute(sh, path).split("/").filter(Boolean);
        parts.forEach((part, i) => {
          const at = "/" + parts.slice(0, i + 1).join("/");
          const found = sh.files.find(sh, at).node;
          if (found && found.type !== "d") throw new Fail(i === parts.length - 1 ? "File exists" : "Not a directory");
          if (!found) node = make(at);
        });
      } else {
        node = make(path);
      }
      if (node && opts.has("-m", "--mode")) node.mode = modeFrom(opts.get("-m", "--mode"), 0o777, true);
    }, (path) => "cannot create directory '" + path + "'");
  });

  // Copies files or makes directories, and sets the owner and mode at the same time.
  add("install", function* (sh, args, io) {
    const opts = options(args, "-m --mode -o --owner -g --group -t --target-directory");
    const mode = opts.get("-m", "--mode") || "755";
    const who = [opts.get("-o", "--owner") || "", opts.get("-g", "--group") || ""];
    const quote = (word) => "'" + String(word).replace(/'/g, "'\\''") + "'";
    const need = (word) => { throw Object.assign(new Fail("install: " + word + "\nTry 'install --help' for more information."), { bare: true }); };
    const finish = function* (path) {
      yield* sh.call(["chmod", mode, path], io);
      if (who[0] || who[1]) yield* sh.call(["chown", who.join(":"), path], io);
    };
    if (!opts.rest.length) need("missing file operand");
    if (opts.has("-d", "--directory")) {
      for (const path of opts.rest) {
        if (sh.files.has(sh.files.absolute(sh, path), "f")) throw new Fail("cannot create directory '" + path + "': File exists");
        const status = yield* sh.call(["mkdir", "-p", path], io);
        if (status) return status;
        yield* finish(path);
      }
      return 0;
    }
    const target = opts.get("-t", "--target-directory");
    if (!target && opts.rest.length < 2) need("missing destination file operand after '" + opts.rest[0] + "'");
    const dest = target || opts.rest[opts.rest.length - 1];
    const into = target || sh.files.has(sh.files.absolute(sh, dest), "d");
    for (const path of target ? opts.rest : opts.rest.slice(0, -1)) {
      if (!sh.files.has(sh.files.absolute(sh, path))) throw Object.assign(new Fail("install: cannot stat '" + path + "': No such file or directory"), { bare: true });
      const to = into ? dest.replace(/\/$/, "") + "/" + path.split("/").pop() : dest;
      const status = yield* sh.source("cat " + quote(path) + " > " + quote(to), io, "install");
      if (status) return status;
      yield* finish(to);
      if (opts.has("-v")) io.out("'" + path + "' -> '" + to + "'\n");
    }
    return 0;
  });

  add("rmdir", (sh, args, io) => each("rmdir", options(args).rest, io, (path) => {
    const node = sh.files.get(sh, path, false);
    if (node.type !== "d") throw new Fail("Not a directory");
    if (sh.files.mountAt(sh.files.absolute(sh, path))) throw new Fail("Device or resource busy");
    if (node.kids.size) throw new Fail("Directory not empty");
    sh.files.remove(sh, path);
  }, (path) => "failed to remove '" + path + "'"));

  // Asks before a file is replaced or deleted. The answer can come from a pipe.
  function* agree(io, question) {
    let said;
    if (io.piped || io.in) {
      io.err(question);
      const [line, ...rest] = io.in.split("\n");
      io.in = rest.join("\n");
      said = line;
    } else said = yield { ask: question };
    return /^\s*y/i.test(said || "");
  }

  // Whether -i is on: the last of -i, -f and -n wins, except that cp -f doesn't turn -i off.
  function careful(args, off) {
    const flags = args.filter((arg) => /^-[^-]/.test(arg)).join("") + args.map((arg) => ({ "--interactive": "i", "--force": "f" })[arg] || "").join("");
    const last = flags.replace(new RegExp("[^i" + off + "]", "g"), "").slice(-1);
    return last === "i";
  }

  const kindOf = (node) => (node.type === "d" ? "directory" : node.type === "l" ? "symbolic link" : node.data ? "regular file" : "regular empty file");

  add("rm unlink", function* (sh, args, io) {
    const opts = options(args);
    if (!opts.rest.length && !opts.has("-f")) throw new Fail("missing operand");
    const deep = opts.has("-r", "-R", "--recursive");
    if (careful(args, "f")) {
      const kept = [];
      const clear = function* (node, path) {
        if (node.type === "d" && node.kids.size) {
          if (!(yield* agree(io, "rm: descend into directory '" + path + "'? "))) return false;
          for (const [name, kid] of [...node.kids]) yield* clear(kid, path.replace(/\/$/, "") + "/" + name);
          if (node.kids.size) return false;
        }
        if (!(yield* agree(io, "rm: remove " + kindOf(node) + " '" + path + "'? "))) return false;
        sh.files.remove(sh, path);
        return true;
      };
      for (const path of opts.rest) {
        const { node, path: real } = sh.files.find(sh, path, false);
        const plain = node && real !== "/" && (node.type !== "d" || (deep && sh.files.may(sh, node, 3))) && !sh.files.mounts.some((mount) => mount.path === real || mount.path.startsWith(real + "/"));
        if (plain) yield* clear(node, path);
        else kept.push(path);
      }
      // What's left gets the usual message.
      if (!kept.length) return 0;
      opts.rest.splice(0, opts.rest.length, ...kept);
    }
    return each("rm", opts.rest, io, (path) => {
      const { node, path: real } = sh.files.find(sh, path, false);
      if (!node && opts.has("-f", "--force")) return;
      if (!node) throw new Fail("No such file or directory");
      if (real === "/") throw new Fail("it is dangerous to operate recursively on '/'");
      if (node.type === "d" && !deep) throw new Fail("Is a directory");
      if (node.type === "d" && node.kids.size && !sh.files.may(sh, node, 3)) throw new Fail("Permission denied");
      if (sh.files.mounts.some((mount) => mount.path.startsWith(real + "/"))) throw new Fail("Device or resource busy");
      sh.files.remove(sh, path);
      if (opts.has("-v")) io.out("removed '" + path + "'\n");
    }, (path) => "cannot remove '" + path + "'");
  });

  // Where a copy or a move ends up: inside the destination if that's a directory.
  function landing(sh, from, to) {
    const found = sh.files.find(sh, to);
    if (found.node && found.node.type === "d") return to.replace(/\/$/, "") + "/" + from.replace(/\/+$/, "").split("/").pop();
    return to;
  }

  add("cp", function* (sh, args, io) {
    const opts = options(args, "-t --target-directory");
    const asks = careful(args, "n");
    const into = opts.get("-t", "--target-directory");
    const to = into || opts.rest.pop();
    if (!opts.rest.length) throw new Fail(to === undefined ? "missing file operand" : "missing destination file operand after '" + to + "'");
    const deep = opts.has("-r", "-R", "-a", "--recursive", "--archive");
    const keep = opts.has("-p", "-a", "--preserve", "--archive");
    if (opts.rest.length > 1 && !sh.isDir(to)) throw new Fail("target '" + to + "': " + (sh.exists(to) ? "Not a directory" : "No such file or directory"));
    let status = 0;
    for (const from of opts.rest) {
      let node;
      try {
        node = sh.files.get(sh, from, !deep || from.endsWith("/"));
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err("cp: cannot stat '" + from + "': " + error.message + "\n");
        status = 1;
        continue;
      }
      if (node.type === "d" && !deep) {
        io.err("cp: -r not specified; omitting directory '" + from + "'\n");
        status = 1;
        continue;
      }
      try {
        const copy = function* (source, target) {
          if (source.type !== "d" && source.type !== "l" && !sh.files.may(sh, source, 4)) throw new Fail("cannot open '" + from + "' for reading: Permission denied");
          const found = sh.files.find(sh, target);
          if (source.type === "d") {
            if (!found.node) sh.files.make(sh, target, "d");
            for (const [name, kid] of source.kids) yield* copy(kid, target + "/" + name);
          } else if (found.node && found.node.type !== "l") {
            if (found.node === source) throw new Fail("'" + from + "' and '" + target + "' are the same file");
            if (asks && !(yield* agree(io, "cp: overwrite '" + target + "'? "))) {
              status = 1;
              return;
            }
            sh.files.write(sh, target, source.data);
            if (source.bulk) found.node.bulk = source.bulk;
          } else {
            const made = sh.files.make(sh, target, source.type === "l" ? "l" : "f", { data: source.data, target: source.target });
            if (source.bulk) made.bulk = source.bulk;
            if (source.type !== "l") made.mode = source.mode & 0o777 & ~sh.umask;
          }
          const now = sh.files.get(sh, target, false);
          if (keep) Object.assign(now, { mode: source.mode, time: source.time, ...(sh.uid === 0 ? { uid: source.uid, gid: source.gid } : {}), ...(opts.has("-a", "--archive") ? { se: source.se } : {}) });
          else if (source.type === "d") now.mode = (source.mode & 0o777 & ~sh.umask) | (now.mode & 0o2000);
        };
        const target = into ? into + "/" + from.split("/").pop() : /\/\.$/.test(from) ? to : landing(sh, from, to);
        if (/\/$/.test(to) && !sh.isDir(to) && node.type !== "d") throw new Fail("cannot create regular file '" + to + "': Not a directory");
        yield* copy(node, target.replace(/(.)\/$/, "$1"));
        if (opts.has("-v")) io.out("'" + from + "' -> '" + target + "'\n");
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err("cp: " + (/^(?:cannot|')/.test(error.message) ? error.message : "cannot create regular file '" + to + "': " + error.message) + "\n");
        status = 1;
      }
    }
    return status;
  });

  add("mv", function* (sh, args, io) {
    const opts = options(args, "-t");
    const to = opts.get("-t") || opts.rest.pop();
    if (!opts.rest.length) throw new Fail(to === undefined ? "missing file operand" : "missing destination file operand after '" + to + "'");
    if (opts.rest.length > 1 && !sh.isDir(to)) throw new Fail("target '" + to + "': " + (sh.exists(to) ? "Not a directory" : "No such file or directory"));
    let refused = 0;
    if (careful(args, "fn")) {
      const wanted = [];
      for (const from of opts.rest) {
        const target = landing(sh, from, to).replace(/(.)\/$/, "$1");
        const [source, found] = [sh.files.find(sh, from, false), sh.files.find(sh, target, false)];
        if (source.node && found.node && found.node !== source.node && !(yield* agree(io, "mv: overwrite '" + target + "'? "))) refused = 1;
        else wanted.push(from);
      }
      opts.rest.splice(0, opts.rest.length, ...wanted);
    }
    return each("mv", opts.rest, io, (from) => {
      const source = sh.files.find(sh, from, false);
      if (!source.node) throw new Fail("cannot stat '" + from + "': No such file or directory");
      const target = landing(sh, from, to).replace(/(.)\/$/, "$1");
      const found = sh.files.find(sh, target, false);
      const say = "cannot move '" + from + "' to '" + target + "': ";
      if (found.path === source.path) throw new Fail("'" + from + "' and '" + target + "' are the same file");
      if (source.node.type === "d" && (found.path + "/").startsWith(source.path + "/")) throw new Fail("cannot move '" + from + "' to a subdirectory of itself, '" + target + "'");
      try {
        sh.files.mayChange(sh, source.parent, source.node);
        sh.files.mayChange(sh, found.parent, found.node);
        sh.files.writable(found.path);
        if (sh.files.mountAt(source.path)) throw new Fail("Device or resource busy");
      } catch (error) {
        throw new Fail(say + error.message);
      }
      // A moved file keeps its owner, mode and SELinux type, which is why restorecon is needed after one.
      source.parent.kids.delete(source.name);
      found.parent.kids.set(found.name, source.node);
      source.parent.time = found.parent.time = sh.world.now;
      if (opts.has("-v")) io.out("renamed '" + from + "' -> '" + target + "'\n");
    }, () => "") || refused;
  });

  add("ln", function (sh, args, io) {
    const opts = options(args);
    const [target, to = "."] = opts.rest;
    if (!target) throw new Fail("missing file operand");
    const at = landing(sh, target, to);
    if (opts.has("-f") && sh.files.find(sh, at, false).node) sh.files.remove(sh, at);
    if (opts.has("-s")) {
      try {
        sh.files.make(sh, at, "l", { target });
      } catch (error) {
        throw error instanceof Fail ? new Fail("failed to create symbolic link '" + at + "': " + error.message) : error;
      }
      return 0;
    }
    let node;
    try {
      node = sh.files.get(sh, target, false);
    } catch (error) {
      throw new Fail("failed to access '" + target + "': No such file or directory");
    }
    if (node.type === "d") throw new Fail(target + ": hard link not allowed for directory");
    const found = sh.files.find(sh, at, false);
    const say = "failed to create hard link '" + at + "'";
    if (found.node) throw new Fail(say + ": File exists");
    if (sh.files.mountOf(found.path) !== sh.files.mountOf(sh.files.find(sh, target, false).path)) throw new Fail(say + " => '" + target + "': Invalid cross-device link");
    if (sh.uid && sh.uid !== node.uid && !sh.files.may(sh, node, 6)) throw new Fail(say + " => '" + target + "': Operation not permitted");
    sh.files.mayChange(sh, found.parent);
    found.parent.kids.set(found.name, node);
    node.links += 1;
    if (opts.has("-v")) io.out("'" + at + "' => '" + target + "'\n");
    return 0;
  });
  add("readlink realpath", function (sh, args, io) {
    const opts = options(args);
    const node = sh.files.get(sh, opts.rest[0], false);
    if (!opts.has("-f", "-e") && node.type === "l") io.out(node.target + "\n");
    else io.out(sh.files.find(sh, opts.rest[0]).path + "\n");
  });
  add("basename", (sh, args, io) => io.out(args[0].replace(/\/+$/, "").split("/").pop().replace(args[1] ? new RegExp(RHEL.escape(args[1]) + "$") : /$^/, "") + "\n"));
  add("dirname", (sh, args, io) => io.out((args[0].replace(/\/+[^/]*\/*$/, "") || (args[0][0] === "/" ? "/" : ".")).replace(new RegExp("^" + RHEL.escape(args[0]) + "$"), ".") + "\n"));

  // Runs `action` on a path, and everything under it with -R.
  function deep(sh, name, opts, paths, io, action, words) {
    return each(name, paths, io, (path) => {
      if (opts.has("-R", "--recursive", "-r")) sh.files.walk(sh, path.replace(/(.)\/$/, "$1"), (at, node) => { if (node.type !== "l") action(node, at); });
      else action(sh.files.get(sh, path), path);
    }, words);
  }

  add("chmod", function (sh, args, io) {
    // A mode such as -x looks like an option.
    const at = args.findIndex((arg) => /^-[rwxXst]+$/.test(arg));
    const minus = at >= 0 ? args.splice(at, 1)[0] : null;
    const opts = options(args, "--reference");
    const like = opts.get("--reference");
    const mode = minus || (like ? "" : opts.rest.shift());
    if (mode === undefined || !opts.rest.length) throw new Fail("missing operand" + (mode ? " after '" + mode + "'" : ""));
    if (!like) {
      try {
        modeFrom(mode, 0, false);
      } catch (error) {
        throw new Fail("invalid mode: '" + mode + "'\nTry 'chmod --help' for more information.");
      }
    }
    return deep(sh, "chmod", opts, opts.rest, io, (node, path) => {
      if (sh.uid && sh.uid !== node.uid) throw new Fail("Operation not permitted");
      const old = node.mode;
      node.mode = like ? sh.files.get(sh, like).mode : modeFrom(mode, old, node.type === "d", sh.umask);
      if (opts.has("-v")) io.out("mode of '" + path + "' " + (old === node.mode ? "retained as " : "changed from " + old.toString(8).padStart(4, "0") + " (" + letters({ type: "-", mode: old }).slice(1) + ") to ") + node.mode.toString(8).padStart(4, "0") + " (" + letters({ type: "-", mode: node.mode }).slice(1) + ")\n");
    }, (path) => (sh.exists(path) ? "changing permissions of '" + path + "'" : "cannot access '" + path + "'"));
  });

  add("chown", function (sh, args, io) { return own_(sh, args, io, "chown"); });
  add("chgrp", function (sh, args, io) { return own_(sh, args, io, "chgrp"); });
  function own_(sh, args, io, name) {
    const opts = options(args, "--reference");
    const said = opts.rest.shift();
    if (said === undefined || !opts.rest.length) throw new Fail("missing operand" + (said ? " after '" + said + "'" : ""));
    let uid;
    let gid;
    const groupOf = (text) => {
      const group = sh.m.group(text);
      if (!group && !/^\d+$/.test(text)) throw new Fail("invalid group: '" + said + "'");
      return group ? group.gid : Number(text);
    };
    if (name === "chgrp") {
      gid = groupOf(said);
    } else {
      const [user, group] = said.split(/[:.]/);
      if (user) {
        const found = sh.m.user(user);
        if (!found && !/^\d+$/.test(user)) throw new Fail("invalid user: '" + said + "'");
        uid = found ? found.uid : Number(user);
        if (/:$/.test(said) && found) gid = found.gid;
      }
      if (group) gid = groupOf(group);
    }
    return deep(sh, name, opts, opts.rest, io, (node) => {
      const mine = sh.uid === node.uid && uid === undefined && sh.groups.includes(gid);
      if (sh.uid && !mine) throw new Fail("Operation not permitted");
      if (uid !== undefined) node.uid = uid;
      if (gid !== undefined) node.gid = gid;
      // Linux takes set-user-ID and set-group-ID off a program when its owner changes.
      if (node.type === "f") node.mode &= ~0o6000;
    }, (path) => (sh.exists(path) ? "changing " + (name === "chgrp" ? "group" : "ownership") + " of '" + path + "'" : "cannot access '" + path + "'"));
  }

  add("stat", function (sh, args, io) {
    const opts = options(args, "-c --format");
    return each("stat", opts.rest, io, (path) => {
      const node = sh.files.get(sh, path, opts.has("-L"));
      const mode = (node.mode & 0o7777).toString(8);
      const [user, group] = [sh.m.userName(node.uid), sh.m.groupName(node.gid)];
      const wanted = opts.get("-c", "--format");
      if (wanted) {
        const parts = { a: mode, A: letters(node), U: user, G: group, u: node.uid, g: node.gid, n: path, N: "'" + path + "'" + (node.type === "l" ? " -> '" + node.target + "'" : ""), s: node.size, F: kind[node.type], C: sh.m.context(node), h: node.links, i: node.ino, Y: Math.floor(node.time / 1000), y: date(node.time, "%F %T.000000000 %z", sh.m) };
        io.out(wanted.replace(/%([a-zA-Z])/g, (all, letter) => (parts[letter] === undefined ? all : parts[letter])) + "\n");
        return;
      }
      const when = date(node.time, "%F %T.000000000 %z", sh.m);
      io.out("  File: " + path + (node.type === "l" ? " -> " + node.target : "") + "\n  Size: " + String(node.size).padEnd(10) + "\tBlocks: " + String(blocks(node) * 2).padEnd(10) + " IO Block: 4096   " + (node.type === "f" && !node.size ? "regular empty file" : kind[node.type]) + "\nDevice: 253,0\tInode: " + String(node.ino).padEnd(11) + " Links: " + node.links
        + "\nAccess: (" + mode.padStart(4, "0") + "/" + letters(node) + ")  Uid: (" + String(node.uid).padStart(5) + "/" + user.padStart(8) + ")   Gid: (" + String(node.gid).padStart(5) + "/" + group.padStart(8) + ")\n" + (sh.m.selinux ? "Context: " + sh.m.context(node) + "\n" : "") + "Access: " + when + "\nModify: " + when + "\nChange: " + when + "\n Birth: " + when + "\n");
    }, (path) => "cannot statx '" + path + "'");
  });

  add("file", (sh, args, io) => each("file", options(args).rest, io, (path, i, all = options(args).rest) => {
    let said;
    try {
      const node = sh.files.get(sh, path, false);
      said = { d: node.mode & 0o1000 ? "sticky, directory" : "directory", l: "symbolic link to " + node.target, b: "block special", c: "character special" }[node.type]
        || (!node.size ? "empty" : node.archive ? { gz: "gzip compressed data, from Unix", bz2: "bzip2 compressed data, block size = 900k", tar: "POSIX tar archive (GNU)" }[node.archive.squash || "tar"] : /^#!.*sh/.test(node.data) ? "Bourne-Again shell script, ASCII text executable" : node.data.startsWith("\u00d4\u00c3\u00b2\u00a1") ? "pcap capture file, microsecond ts (little-endian) - version 2.4 (Ethernet, capture length 262144)" : node.data.startsWith("MZ") ? "MS-DOS executable" : node.data.startsWith("-----BEGIN CERTIFICATE") ? "PEM certificate" : node.data.includes("\u007fELF") ? "ELF 64-bit LSB pie executable" : "ASCII text");
    } catch (error) {
      said = "cannot open `" + path + "' (" + error.message + ")";
    }
    io.out((path + ": ").padEnd(Math.max(...all.map((one) => one.length)) + 2) + said + "\n");
  }), { pkg: "file" });

  add("du", function (sh, args, io) {
    const opts = options(args, "-d --max-depth");
    const most = opts.has("-s") ? 0 : opts.has("-d", "--max-depth") ? Number(opts.get("-d", "--max-depth")) : 99;
    return each("du", opts.rest.length ? opts.rest : ["."], io, (path) => {
      const sum = (node, at, level) => {
        const kids = node.kids ? [...node.kids].reduce((all, [name, kid]) => all + sum(kid, at.replace(/\/$/, "") + "/" + name, level + 1), 0) : 0;
        const size = kids + (node.type === "d" ? 0 : Math.ceil(node.size / 4096) * 4);
        if (level <= most && (node.type === "d" || level === 0 || opts.has("-a"))) io.out((opts.has("-h") ? human(size * 1024) : opts.has("-m") ? Math.ceil(size / 1024) : size) + "\t" + at + "\n");
        return size;
      };
      sum(sh.files.get(sh, path), path, 0);
    }, (path) => "cannot access '" + path + "'");
  });

  add("dd", function (sh, args, io) {
    const said = Object.fromEntries(args.map((arg) => arg.split("=")));
    const size = (text) => { const [, n, unit] = /^(\d+)([kKMG]?)B?$/.exec(text || "512") || []; return Number(n) * { "": 1, k: 1024, K: 1024, M: 1048576, G: 1073741824 }[unit]; };
    const total = size(said.bs) * Number(said.count || 1);
    if (!said.of) throw new Fail("the simulator needs of=");
    sh.files.write(sh, said.of, "");
    const node = sh.files.get(sh, said.of);
    if (node.type !== "f") return;
    sh.m.fill(sh, said.of, total);
    node.bulk = total;
    io.err(said.count + "+0 records in\n" + said.count + "+0 records out\n" + total + " bytes (" + (total / 1e6).toFixed(0) + " MB, " + (total / 1048576).toFixed(0) + " MiB) copied, 0.412 s, " + (total / 4.12e8).toFixed(1) + " GB/s\n");
  });
  add("truncate fallocate", function (sh, args) {
    const opts = options(args, "-s -l");
    const [, n, unit] = /^(\d+)([KMG]?)/.exec(opts.get("-s", "-l") || "") || [];
    const size = Number(n) * { "": 1, K: 1024, M: 1048576, G: 1073741824 }[unit];
    if (!sh.exists(opts.rest[0])) sh.files.write(sh, opts.rest[0], "");
    sh.files.get(sh, opts.rest[0]).bulk = size;
  });

  add("find", function* (sh, args, io) {
    const paths = [];
    while (args.length && !/^[-(!]/.test(args[0])) paths.push(args.shift());
    if (!paths.length) paths.push(".");
    const tests = [];
    const actions = [];
    let limit = 99;
    let least = 0;
    let not = false;
    let either = null;
    const push = (check) => {
      const real = not ? (...all) => !check(...all) : check;
      not = false;
      if (either) {
        const before = either;
        either = null;
        tests.push((...all) => before(...all) || real(...all));
      } else tests.push(real);
    };
    const count = (text, value) => (text[0] === "+" ? value > Number(text.slice(1)) : text[0] === "-" ? value < Number(text.slice(1)) : value === Number(text));
    for (let i = 0; i < args.length; i += 1) {
      const word = args[i];
      const value = args[i + 1];
      const used = () => { i += 1; if (value === undefined) throw new Fail("missing argument to `" + word + "'"); };
      if (word === "-name" || word === "-iname") { used(); const test = new RegExp(RHEL.glob(value).source, word === "-iname" ? "i" : ""); push((path) => test.test(path.replace(/(.)\/$/, "$1").split("/").pop())); }
      else if (word === "-path") { used(); const test = RHEL.glob(value); push((path) => test.test(path)); }
      else if (word === "-type") { used(); push((path, node) => node.type === value); }
      else if (word === "-user") { used(); const user = sh.m.user(value); if (!user && !/^\d+$/.test(value)) throw new Fail("invalid user name or UID argument to -user: ‘" + value + "’"); push((path, node) => node.uid === (user ? user.uid : Number(value))); }
      else if (word === "-group") { used(); const group = sh.m.group(value); if (!group && !/^\d+$/.test(value)) throw new Fail("invalid group name or GID argument to -group: ‘" + value + "’"); push((path, node) => node.gid === (group ? group.gid : Number(value))); }
      else if (word === "-nouser") push((path, node) => !sh.m.user(node.uid));
      else if (word === "-nogroup") push((path, node) => !sh.m.group(node.gid));
      else if (word === "-empty") push((path, node) => (node.type === "d" ? !node.kids.size : node.type === "f" && !node.size));
      else if (word === "-perm") { used(); const mode = parseInt(value.replace(/^[-/]/, ""), 8); if (Number.isNaN(mode)) throw new Fail("invalid mode ‘" + value + "’"); push((path, node) => (value[0] === "-" ? (node.mode & mode) === mode : value[0] === "/" ? Boolean(node.mode & mode) : (node.mode & 0o7777) === mode)); }
      else if (word === "-size") { used(); const [, sign, n, unit] = /^([-+]?)(\d+)([cbkMG]?)$/.exec(value) || []; if (!n) throw new Fail("invalid argument `" + value + "' to `-size'"); const by = { c: 1, b: 512, "": 512, k: 1024, M: 1048576, G: 1073741824 }[unit]; push((path, node) => count(sign + n, Math.ceil(node.size / by))); }
      else if (word === "-mtime" || word === "-mmin") { used(); push((path, node) => count(value, Math.floor((sh.world.now - node.time) / (word === "-mtime" ? 86400000 : 60000)))); }
      else if (word === "-newer") { used(); const { time } = sh.files.get(sh, value); push((path, node) => node.time > time); }
      else if (word === "-inum") { used(); push((path, node) => node.ino === Number(value)); }
      else if (word === "-maxdepth") { used(); limit = Number(value); }
      else if (word === "-mindepth") { used(); least = Number(value); }
      else if (word === "!" || word === "-not") not = true;
      else if (word === "-o" || word === "-or") either = tests.pop();
      else if (word === "-a" || word === "-and" || word === "(" || word === ")" || word === "-xdev") continue;
      else if (word === "-print") actions.push({ kind: "print" });
      else if (word === "-ls") actions.push({ kind: "ls" });
      else if (word === "-delete") actions.push({ kind: "delete" });
      else if (word === "-exec" || word === "-ok") {
        const stop = args.findIndex((arg, j) => j > i && (arg === ";" || (arg === "+" && args[j - 1] === "{}")));
        if (stop < 0) throw new Fail("missing argument to `-exec'");
        actions.push({ kind: "exec", words: args.slice(i + 1, stop), many: args[stop] === "+" });
        i = stop;
      } else throw new Fail("unknown predicate `" + word + "'");
    }
    const found = [];
    const visit = (path, node, depth) => {
      if (depth >= least && tests.every((test) => test(path, node))) found.push([path, node]);
      return depth < limit;
    };
    let status = 0;
    for (const path of paths) {
      try {
        const start = sh.files.get(sh, path, path.endsWith("/"));
        const walk = (at, node, depth) => {
          if (!visit(at, node, depth) || node.type !== "d") return;
          if (!sh.files.may(sh, node, 5)) {
            io.err("find: ‘" + at + "’: Permission denied\n");
            status = 1;
            return;
          }
          for (const [name, kid] of node.kids) {
            const next = at.replace(/\/$/, "") + "/" + name;
            const mount = kid.type === "d" && sh.files.mountAt(sh.files.absolute(sh, next));
            walk(next, mount ? mount.volume.root : kid, depth + 1);
          }
        };
        walk(path, start, 0);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err("find: ‘" + path + "’: " + error.message + "\n");
        status = 1;
      }
    }
    if (!actions.length) actions.push({ kind: "print" });
    for (const action of actions) {
      if (action.kind === "exec" && action.many) {
        if (found.length) yield* sh.call(action.words.flatMap((word) => (word === "{}" ? found.map(([path]) => path) : [word])), io);
        continue;
      }
      for (const [path, node] of [...found].sort((a, b) => (action.kind === "delete" ? b[0].length - a[0].length : 0))) {
        if (action.kind === "print") io.out(path + "\n");
        else if (action.kind === "ls") io.out(" " + [node.ino, blocks(node), ...long(sh, node, path, { has: () => false })].join(" ") + "\n");
        else if (action.kind === "delete") sh.files.remove(sh, path);
        else yield* sh.call(action.words.map((word) => word.replace(/\{\}/g, path)), io);
      }
    }
    return status;
  }, { pkg: "findutils" });

  add("xargs", function* (sh, args, io) {
    const opts = options(args, "-n -I", { stop: true });
    const words = opts.rest.length ? opts.rest : ["echo"];
    const list = io.in.split(opts.has("-0") ? "\0" : opts.has("-I") ? "\n" : /\s+/).filter(Boolean);
    const each_ = Number(opts.get("-n") || list.length || 1);
    let status = 0;
    if (opts.has("-I")) {
      for (const item of list) status = (yield* sh.call(words.map((word) => word.split(opts.get("-I")).join(item)), { ...io, in: "" })) || status;
      return status;
    }
    for (let i = 0; i < list.length; i += each_) status = (yield* sh.call([...words, ...list.slice(i, i + each_)], { ...io, in: "" })) || status;
    return status;
  }, { pkg: "findutils" });

  // ---------------------------------------------------------------- Text

  add("head tail", function (sh, args, io) { return ends(sh, args, io, false); });
  add("tail", function (sh, args, io) { return ends(sh, args, io, true); });
  function ends(sh, args, io, tail) {
    const opts = options(args.map((arg) => arg.replace(/^-(\d+)$/, "-n$1")), "-n --lines -c");
    const said = opts.get("-n", "--lines") || "10";
    const n = Math.abs(Number(said));
    const files = opts.rest.length ? opts.rest : ["-"];
    return each(tail ? "tail" : "head", files, io, (path) => {
      const text = path === "-" ? io.in : sh.files.read(sh, path);
      if (files.length > 1) io.out((path === files[0] ? "" : "\n") + "==> " + path + " <==\n");
      if (opts.has("-c")) {
        io.out(tail ? text.slice(-Number(opts.get("-c"))) : text.slice(0, Number(opts.get("-c"))));
        return;
      }
      const all = lines(text);
      const some = tail ? (said[0] === "+" ? all.slice(n - 1) : n ? all.slice(-n) : []) : said[0] === "-" ? all.slice(0, -n) : all.slice(0, n);
      io.out(some.map((line) => line + "\n").join(""));
      if (tail && opts.has("-f", "-F")) sh.world.note("tail -f would keep going until you press Ctrl+C. The simulator stops here.");
    }, (path) => "cannot open '" + path + "' for reading");
  }

  add("wc", function (sh, args, io) {
    const opts = options(args);
    const files = opts.rest.length ? opts.rest : [""];
    const all = !opts.has("-l", "-w", "-c", "-m");
    const rows = [];
    const status = each("wc", files, io, (path) => {
      const text = path ? sh.files.read(sh, path) : io.in;
      const counts = [];
      if (all || opts.has("-l")) counts.push((text.match(/\n/g) || []).length);
      if (all || opts.has("-w")) counts.push((text.match(/\S+/g) || []).length);
      if (all || opts.has("-c", "-m")) counts.push(new TextEncoder().encode(text).length);
      rows.push([counts, path]);
    });
    if (rows.length > 1) rows.push([rows[0][0].map((_, i) => rows.reduce((sum, [counts]) => sum + counts[i], 0)), "total"]);
    const width = rows.length === 1 && rows[0][0].length === 1 ? 1 : Math.max(...rows.flatMap(([counts]) => counts).map((n) => String(n).length), files[0] ? 1 : 7);
    for (const [counts, path] of rows) io.out(counts.map((n) => String(n).padStart(width)).join(" ") + (path ? " " + path : "") + "\n");
    return status;
  });

  add("sort", function (sh, args, io) {
    const opts = options(args, "-k -t -o");
    let list = lines(input(sh, "sort", opts.rest, io));
    const key = opts.get("-k");
    const cut = opts.get("-t");
    const field = (line) => {
      if (!key) return line;
      const [from, to] = key.replace(/[a-z]/g, "").split(",").map((n) => Number.parseInt(n, 10));
      const parts = cut ? line.split(cut) : line.trim().split(/\s+/);
      return parts.slice(from - 1, to || undefined).join(cut || " ");
    };
    const number = opts.has("-n", "-g", "-h") || /n/.test(key || "");
    const size = (text) => (Number.parseFloat(text) || 0) * (opts.has("-h") ? { K: 1024, M: 1048576, G: 1073741824 }[text.trim().slice(-1)] || 1 : 1);
    list.sort((a, b) => (number ? size(field(a)) - size(field(b)) : 0) || (field(a) < field(b) ? -1 : field(a) > field(b) ? 1 : 0) || (a < b ? -1 : Number(a > b)));
    if (!number && !opts.has("-V")) list.sort((a, b) => byName(field(a), field(b)) || byName(a, b));
    if (opts.has("-r") || /r/.test(key || "")) list.reverse();
    if (opts.has("-u")) list = list.filter((line, i) => !i || line !== list[i - 1]);
    const text = list.map((line) => line + "\n").join("");
    if (opts.has("-o")) sh.files.write(sh, opts.get("-o"), text);
    else io.out(text);
  });

  add("uniq", function (sh, args, io) {
    const opts = options(args);
    const runs = [];
    for (const line of lines(input(sh, "uniq", opts.rest, io))) {
      const last = runs[runs.length - 1];
      if (last && last.line === line) last.n += 1;
      else runs.push({ line, n: 1 });
    }
    runs.filter(({ n }) => (opts.has("-d") ? n > 1 : opts.has("-u") ? n === 1 : true)).forEach(({ line, n }) => io.out((opts.has("-c") ? String(n).padStart(7) + " " : "") + line + "\n"));
  });

  add("cut", function (sh, args, io) {
    const opts = options(args, "-d --delimiter -f --fields -c");
    const list = opts.get("-f", "--fields") || opts.get("-c");
    if (!list) throw new Fail("you must specify a list of bytes, characters, or fields");
    const by = opts.get("-d", "--delimiter") || "\t";
    if (by.length !== 1) throw new Fail("the delimiter must be a single character");
    const wanted = (n) => list.split(",").some((part) => { const [from, to] = part.split("-"); return part.includes("-") ? n >= Number(from || 1) && n <= Number(to || 1e9) : n === Number(from); });
    for (const line of lines(input(sh, "cut", opts.rest, io))) {
      if (opts.has("-c")) io.out(Array.from(line).filter((_, i) => wanted(i + 1)).join("") + "\n");
      else if (!line.includes(by)) io.out(opts.has("-s") ? "" : line + "\n");
      else io.out(line.split(by).filter((_, i) => wanted(i + 1)).join(by) + "\n");
    }
  });

  add("tr", function (sh, args, io) {
    const opts = options(args);
    const set = (text = "") => escapes(text).replace(/\[:(\w+):\]/g, (all, name) => ({ upper: "A-Z", lower: "a-z", digit: "0-9", space: " \t\n", alpha: "A-Za-z" }[name] || "")).replace(/(.)-(.)/g, (all, a, b) => Array.from({ length: b.charCodeAt(0) - a.charCodeAt(0) + 1 }, (_, i) => String.fromCharCode(a.charCodeAt(0) + i)).join(""));
    const [from, to] = [set(opts.rest[0]), set(opts.rest[1])];
    let text = Array.from(io.in).map((c) => {
      const at = from.indexOf(c);
      const hit = opts.has("-c") ? at < 0 : at >= 0;
      if (!hit) return c;
      if (opts.has("-d")) return "";
      return to ? to[Math.min(opts.has("-c") ? to.length - 1 : at, to.length - 1)] : c;
    }).join("");
    if (opts.has("-s")) { const squeeze = to || from; text = text.replace(/(.|\n)\1+/g, (all, c) => (squeeze.includes(c) ? c : all)); }
    io.out(text);
  });

  add("tee", function (sh, args, io) {
    const opts = options(args);
    io.out(io.in);
    return each("tee", opts.rest, io, (path) => sh.files.write(sh, path, io.in, opts.has("-a")));
  });
  add("paste", function (sh, args, io) {
    const opts = options(args, "-d");
    const by = opts.get("-d") || "\t";
    if (opts.has("-s")) {
      io.out(lines(input(sh, "paste", opts.rest, io)).join(by) + "\n");
      return;
    }
    const all = opts.rest.map((path) => lines(path === "-" ? io.in : sh.files.read(sh, path)));
    for (let i = 0; i < Math.max(...all.map((list) => list.length)); i += 1) io.out(all.map((list) => list[i] || "").join(by) + "\n");
  });
  add("column", (sh, args, io) => { const opts = options(args, "-s"); io.out(table(lines(input(sh, "column", opts.rest, io)).map((line) => line.split(opts.get("-s") || /\s+/)), { gap: 2 })); }, { pkg: "util-linux" });

  add("diff", function (sh, args, io) {
    const opts = options(args);
    const [a, b] = opts.rest.map((path) => lines(sh.files.read(sh, path)));
    if (a.join("\n") === b.join("\n")) return 0;
    if (opts.has("-q")) {
      io.out("Files " + opts.rest[0] + " and " + opts.rest[1] + " differ\n");
      return 1;
    }
    let from = 0;
    while (a[from] === b[from]) from += 1;
    let [enda, endb] = [a.length, b.length];
    while (enda > from && endb > from && a[enda - 1] === b[endb - 1]) { enda -= 1; endb -= 1; }
    const span = (x, y) => (y - x <= 1 ? String(y === x ? x : x + 1) : x + 1 + "," + y);
    io.out(span(from, enda) + (enda === from ? "a" : endb === from ? "d" : "c") + span(from, endb) + "\n");
    a.slice(from, enda).forEach((line) => io.out("< " + line + "\n"));
    if (enda > from && endb > from) io.out("---\n");
    b.slice(from, endb).forEach((line) => io.out("> " + line + "\n"));
    return 1;
  }, { pkg: "diffutils" });
  add("cmp", function (sh, args, io) {
    const quiet = args.includes("-s");
    const names = args.filter((arg) => arg !== "-s").concat("-").slice(0, 2);
    const [a, b] = names.map((path) => (path === "-" ? io.in : sh.files.read(sh, path)));
    if (a === b) return 0;
    if (quiet) return 1;
    let at = 0;
    while (at < a.length && at < b.length && a[at] === b[at]) at += 1;
    const line = a.slice(0, at).split("\n").length;
    if (at === a.length || at === b.length) io.err("cmp: EOF on " + names[at === a.length ? 0 : 1] + " after byte " + at + ", " + (/\n$/.test(a.slice(0, at)) ? "line " + (line - 1) : "in line " + line) + "\n");
    else io.out(names.join(" ") + " differ: byte " + (at + 1) + ", line " + line + "\n");
    return 1;
  }, { pkg: "diffutils" });

  function grep(sh, args, io, name) {
    const opts = options(args, "-e -m -A -B -C -f --include --color");
    const words = opts.all["-e"] || [opts.rest.shift()];
    if (words[0] === undefined) throw new Fail("Usage: grep [OPTION]... PATTERNS [FILE]...", 2);
    const wide = opts.has("-E", "--extended-regexp", "-P") || name === "egrep";
    const flags = opts.has("-i", "--ignore-case") ? "i" : "";
    const tests = words.flatMap((word) => word.split("\n")).map((word) => {
      if (opts.has("-F")) return new RegExp(RHEL.escape(word), flags);
      const { source } = pattern(word, { wide });
      return new RegExp(opts.has("-w") ? "\\b(?:" + source + ")\\b" : opts.has("-x") ? "^(?:" + source + ")$" : source, flags);
    });
    const deep_ = opts.has("-r", "-R", "--recursive");
    const files = opts.rest.length ? opts.rest : deep_ ? ["."] : ["-"];
    const targets = [];
    let failed = false;
    const missing = (path, message) => { failed = true; if (!opts.has("-s")) io.err("grep: " + path + ": " + message + "\n"); };
    for (const path of files) {
      try {
        const node = path === "-" ? null : sh.files.get(sh, path);
        if (node && node.type === "d") {
          if (deep_) sh.files.walk(sh, path.replace(/(.)\/$/, "$1"), (at, one) => { if (one.type === "f" && sh.files.may(sh, one, 4)) targets.push([at, one.data]); });
          else missing(path, "Is a directory");
        } else {
          targets.push([path, node ? sh.files.read(sh, path) : io.in]);
        }
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        missing(path, error.message);
      }
    }
    const named = !opts.has("-h") && (targets.length > 1 || deep_ || opts.has("-H"));
    const [after, before] = [Number(opts.get("-A", "-C") || 0), Number(opts.get("-B", "-C") || 0)];
    let hits = 0;
    for (const [path, text] of targets) {
      const all = lines(text);
      let match = all.map((line, i) => i).filter((i) => tests.some((test) => test.test(all[i])) !== opts.has("-v", "--invert-match"));
      if (opts.has("-m")) match = match.slice(0, Number(opts.get("-m")));
      hits += match.length;
      if (opts.has("-q", "--quiet")) continue;
      const mark = named ? path + ":" : "";
      if (opts.has("-l")) { if (match.length) io.out(path + "\n"); continue; }
      if (opts.has("-L")) { if (!match.length) io.out(path + "\n"); continue; }
      if (opts.has("-c")) { io.out(mark + match.length + "\n"); continue; }
      if (opts.has("-o")) {
        for (const i of match) for (const test of tests) for (const [bit] of all[i].matchAll(new RegExp(test.source, flags + "g"))) if (bit) io.out(mark + (opts.has("-n") ? i + 1 + ":" : "") + bit + "\n");
        continue;
      }
      const shown = new Set(match.flatMap((i) => Array.from({ length: before + after + 1 }, (_, n) => i - before + n)).filter((i) => i >= 0 && i < all.length));
      let last = -1;
      for (const i of [...shown].sort((a, b) => a - b)) {
        if (last >= 0 && i > last + 1 && (before || after)) io.out("--\n");
        const sign = match.includes(i) ? ":" : "-";
        io.out((named ? path + sign : "") + (opts.has("-n") ? i + 1 + sign : "") + all[i] + "\n");
        last = i;
      }
    }
    return failed && !hits ? 2 : hits ? 0 : 1;
  }
  add("grep", (sh, args, io) => grep(sh, args, io, "grep"), { pkg: "grep" });
  add("egrep", (sh, args, io) => grep(sh, args, io, "egrep"), { pkg: "grep" });
  add("fgrep", (sh, args, io) => grep(sh, ["-F", ...args], io, "fgrep"), { pkg: "grep" });

  add("sed", function (sh, args, io) {
    const opts = options(args.map((arg) => (/^-i.+/.test(arg) ? "-i" : arg)), "-e -f --expression");
    const wide = opts.has("-E", "-r");
    const script = opts.all["-e"] || opts.all["--expression"] || [opts.rest.shift()];
    if (script[0] === undefined) throw new Fail("no script specified");
    const steps = [];
    for (const text of script.flatMap((one) => one.split("\n"))) {
      let rest = text.trim();
      const address = () => {
        let found = /^(\d+|\$)/.exec(rest);
        if (found) {
          rest = rest.slice(found[0].length);
          return found[1] === "$" ? { last: true } : { line: Number(found[1]) };
        }
        found = /^\/((?:\\.|[^/\\])*)\/(I?)/.exec(rest) || /^\\(.)((?:\\.|(?!\1).)*)\1/.exec(rest);
        if (!found) return null;
        rest = rest.slice(found[0].length);
        return { test: pattern(found[0][0] === "/" ? found[1].replace(/\\\//g, "/") : found[2], { wide, flags: found[0][0] === "/" && found[2] ? "i" : "" }) };
      };
      while (rest) {
        const from = address();
        let to = null;
        if (from && rest[0] === ",") {
          rest = rest.slice(1);
          to = address();
        }
        rest = rest.trimStart();
        const not = rest[0] === "!";
        if (not) rest = rest.slice(1).trimStart();
        const step = { from, to, not, name: rest[0], on: false };
        rest = rest.slice(1);
        if (step.name === "s" || step.name === "y") {
          const by = rest[0];
          const bits = [""];
          let i = 1;
          for (; i < rest.length && bits.length < 3; i += 1) {
            if (rest[i] === "\\" && rest[i + 1] === by) { bits[bits.length - 1] += by; i += 1; }
            else if (rest[i] === "\\") { bits[bits.length - 1] += rest.slice(i, i + 2); i += 1; }
            else if (rest[i] === by) bits.push("");
            else bits[bits.length - 1] += rest[i];
          }
          if (bits.length < 3) throw new Fail("-e expression #1, char " + text.length + ": unterminated `s' command");
          const [flags] = /^[gpiI\d]*/.exec(rest.slice(i));
          rest = rest.slice(i + flags.length);
          Object.assign(step, { test: pattern(bits[0], { wide, flags: (/g/.test(flags) ? "g" : "") + (/i/i.test(flags) ? "i" : "") }), print: flags.includes("p"), nth: Number(/\d+/.exec(flags)?.[0] || 0) });
          step.to_ = (all, ...groups) => bits[1].replace(/\\(.)|&/g, (one, c) => (one === "&" ? all : /\d/.test(c) ? groups[Number(c) - 1] || "" : c === "n" ? "\n" : c === "t" ? "\t" : c));
          if (step.nth) step.test = new RegExp(step.test.source, step.test.flags.replace("g", "") + "g");
        } else if ("aic".includes(step.name)) {
          step.text = rest.replace(/^\\?\s*/, "");
          rest = "";
        } else if (!"pdq=".includes(step.name)) {
          throw new Fail("-e expression #1, char 1: unknown command: `" + step.name + "'");
        }
        steps.push(step);
        rest = rest.replace(/^[\s;]+/, "").replace(/^}/, "");
      }
    }
    const work = (text) => {
      const all = lines(text);
      let out = "";
      for (const step of steps) step.on = false;
      for (let i = 0; i < all.length; i += 1) {
        let line = all[i];
        let gone = false;
        let after = "";
        let stop = false;
        const hit = (at) => (at.last ? i === all.length - 1 : at.line ? i + 1 === at.line : at.test.test(line));
        for (const step of steps) {
          let match = true;
          if (step.from && step.to) {
            if (step.on) {
              if (step.to.line ? i + 1 >= step.to.line : hit(step.to)) step.on = false;
              match = !(step.to.line && i + 1 > step.to.line);
            } else {
              match = hit(step.from);
              step.on = match && !(step.to.line && step.to.line <= i + 1);
            }
          } else if (step.from) match = hit(step.from);
          if (match === step.not) continue;
          if (step.name === "s") {
            let n = 0;
            const next = line.replace(step.test, (...found) => { n += 1; return step.nth && n !== step.nth ? found[0] : step.to_(found[0], ...found.slice(1, -2)); });
            if (next !== line && step.print) out += next + "\n";
            line = next;
          } else if (step.name === "p") out += line + "\n";
          else if (step.name === "=") out += i + 1 + "\n";
          else if (step.name === "a") after += step.text + "\n";
          else if (step.name === "i") out += step.text + "\n";
          else if (step.name === "c") { out += step.text + "\n"; gone = true; }
          else if (step.name === "d") gone = true;
          else if (step.name === "q") stop = true;
          if (gone) break;
        }
        if (!gone && !opts.has("-n", "--quiet")) out += line + "\n";
        out += after;
        if (stop) break;
      }
      return out;
    };
    if (opts.has("-i", "--in-place")) return each("sed", opts.rest, io, (path) => sh.files.write(sh, path, work(sh.files.read(sh, path))), (path) => "can't read " + path);
    io.out(work(input(sh, "sed", opts.rest, io)));
    return 0;
  }, { pkg: "sed" });

  // Enough awk for one-line programs: patterns, comparisons, arithmetic, arrays, if, "for (name in array)", print
  // and printf.
  add("awk gawk", function (sh, args, io) {
    const opts = options(args, "-F -v", { stop: true });
    const [program, ...files] = opts.rest;
    if (program === undefined) throw new Fail("usage: awk [-F fs] 'program' [file ...]", 2);
    const vars = { FS: opts.get("-F") || " ", OFS: " ", NR: 0, NF: 0 };
    for (const set of opts.all["-v"] || []) { const [name, value] = set.split("="); vars[name] = value; }
    const tokens = program.match(/"(?:\\.|[^"])*"|\/(?:\\.|[^/\n])+\/(?=\s*(?:[){}&|]|$))|\d+(?:\.\d+)?|[A-Za-z_]\w*|\+\+|--|[-+*/]=|[<>=!]=|!~|&&|\|\||[-+*/%<>=!~$(){},;[\]\n]/g) || [];
    let i = 0;
    let fields = [];
    const number = (value) => Number.parseFloat(value) || 0;
    const looks = (value) => typeof value === "number" || /^\s*-?\d+(?:\.\d+)?\s*$/.test(value);
    const levels = [["||"], ["&&"], ["~", "!~"], ["<", ">", "<=", ">=", "==", "!="], [""], ["+", "-"], ["*", "/", "%"]];
    // Each part of the program becomes a function that works out its value for the current line.
    const primary = () => {
      const token = tokens[i];
      i += 1;
      if (token === "(") { const value = whole(); i += 1; return value; }
      if (token === "!") { const value = primary(); return () => Number(!truth(value())); }
      if (token === "-") { const value = primary(); return () => -number(value()); }
      if (token === "$") { const value = primary(); return () => { const n = number(value()); return n ? fields[n - 1] || "" : vars.line; }; }
      if (token[0] === '"') { const text = escapes(token.slice(1, -1)).replace(/\\"/g, '"'); return () => text; }
      if (token[0] === "/") { const test = pattern(token.slice(1, -1), { wide: true }); const value = () => Number(test.test(vars.line)); value.test = test; return value; }
      if (/^\d/.test(token)) return () => Number(token);
      if (token === "length") { const value = tokens[i] === "(" ? primary() : () => vars.line; return () => String(value()).length; }
      if (/^\w/.test(token)) {
        // A variable, or one item of an array.
        let at = null;
        if (tokens[i] === "[") {
          i += 1;
          at = whole();
          if (tokens[i] !== "]") throw new Fail("syntax error at source line 1", 2);
          i += 1;
        }
        const array = () => (vars[token] instanceof Map ? vars[token] : (vars[token] = new Map()));
        const get = () => { const value = at ? array().get(String(at())) : vars[token]; return value === undefined ? "" : value; };
        const put = (value) => { if (at) array().set(String(at()), value); else vars[token] = value; return value; };
        if (tokens[i] === "++") { i += 1; return () => { const old = number(get()); put(old + 1); return old; }; }
        if (["=", "+=", "-="].includes(tokens[i])) { const op = tokens[i]; i += 1; const value = whole(); return () => put(op === "=" ? value() : number(get()) + (op === "+=" ? 1 : -1) * number(value())); }
        return get;
      }
      throw new Fail("syntax error at source line 1", 2);
    };
    const truth = (value) => (looks(value) ? Number(value) !== 0 : value !== "");
    const apply = (op, a, b) => {
      if (op === "") return () => String(a()) + String(b());
      if (op === "~" || op === "!~") return () => Number((b.test || pattern(String(b()), { wide: true })).test(String(a())) === (op === "~"));
      if (op === "&&") return () => Number(truth(a()) && truth(b()));
      if (op === "||") return () => Number(truth(a()) || truth(b()));
      if ("+-*/%".includes(op)) return () => { const [x, y] = [number(a()), number(b())]; return { "+": x + y, "-": x - y, "*": x * y, "/": x / y, "%": x % y }[op]; };
      return () => { let [x, y] = [a(), b()]; if (looks(x) && looks(y)) [x, y] = [Number(x), Number(y)]; else [x, y] = [String(x), String(y)]; return Number({ "<": x < y, ">": x > y, "<=": x <= y, ">=": x >= y, "==": x === y, "!=": x !== y }[op]); };
    };
    const level = (n) => {
      if (n === levels.length) return primary();
      let left = level(n + 1);
      for (;;) {
        const joined = n === 4 && tokens[i] !== undefined && tokens[i] !== "in" && /^(?:["$(\w])/.test(tokens[i]);
        if (joined) { left = apply("", left, level(n + 1)); continue; }
        if (n === 4 || !levels[n].includes(tokens[i])) return left;
        const op = tokens[i];
        i += 1;
        left = apply(op, left, level(n + 1));
      }
    };
    const whole = () => level(0);
    const skip = () => { while (/^[;\n]$/.test(tokens[i] || "")) i += 1; };
    const need = (token) => { if (tokens[i] !== token) throw new Fail("syntax error at source line 1", 2); i += 1; };
    // One step, or several in braces.
    const step = () => {
      skip();
      const token = tokens[i];
      if (token === undefined) throw new Fail("syntax error at source line 1", 2);
      if (token === "{") {
        i += 1;
        const steps = [];
        for (skip(); tokens[i] !== "}"; skip()) steps.push(step());
        i += 1;
        return () => steps.forEach((one) => one());
      }
      if (token === "if") {
        i += 1;
        need("(");
        const test = whole();
        need(")");
        const then = step();
        const here = i;
        skip();
        if (tokens[i] !== "else") { i = here; return () => { if (truth(test())) then(); }; }
        i += 1;
        const other = step();
        return () => (truth(test()) ? then() : other());
      }
      if (token === "for") {
        if (tokens[i + 1] !== "(" || tokens[i + 3] !== "in" || tokens[i + 5] !== ")") throw new Fail("the simulator only knows for (name in array)", 2);
        const [name, from] = [tokens[i + 2], tokens[i + 4]];
        i += 6;
        const body = step();
        return () => { for (const key of vars[from] instanceof Map ? [...vars[from].keys()] : []) { vars[name] = key; body(); } };
      }
      if (token === "print" || token === "printf") {
        i += 1;
        const list = [];
        while (i < tokens.length && !/^[;}\n]$/.test(tokens[i])) { list.push(whole()); if (tokens[i] === ",") i += 1; }
        return () => { const values = list.map((value) => value()); io.out(token === "printf" ? format(String(values[0]), values.slice(1)) : (values.length ? values.map(plainly).join(vars.OFS) : vars.line) + "\n"); };
      }
      return whole();
    };
    // Numbers are printed with up to six digits, unless they're whole.
    const plainly = (value) => (typeof value === "number" && !Number.isInteger(value) ? String(Number(value.toPrecision(6))) : value);
    const rules = [];
    while (i < tokens.length) {
      if (/^[;\n]$/.test(tokens[i])) { i += 1; continue; }
      const rule = { when: null, test: null, steps: null };
      if (tokens[i] === "BEGIN" || tokens[i] === "END") { rule.when = tokens[i]; i += 1; }
      else if (tokens[i] !== "{") rule.test = whole();
      if (tokens[i] === "{") rule.steps = [step()];
      rules.push(rule);
    }
    const run = (rule) => (rule.steps ? rule.steps.forEach((one) => one()) : io.out(vars.line + "\n"));
    rules.filter((rule) => rule.when === "BEGIN").forEach(run);
    if (rules.some((rule) => rule.when !== "BEGIN")) {
      for (const line of lines(input(sh, "awk", files, io))) {
        vars.line = line;
        fields = vars.FS === " " ? line.trim().split(/\s+/).filter(Boolean) : line.split(vars.FS.length > 1 ? pattern(vars.FS, { wide: true }) : vars.FS);
        vars.NR += 1;
        vars.NF = fields.length;
        rules.filter((rule) => !rule.when && (!rule.test || truth(rule.test()))).forEach(run);
      }
      rules.filter((rule) => rule.when === "END").forEach(run);
    }
  }, { pkg: "gawk" });

  // ---------------------------------------------------------------- Archives

  const PACK = { gz: { say: "gzip", letter: "-z" }, bz2: { say: "bzip2", letter: "-j" }, xz: { say: "xz", letter: "-J" } };

  // The contents of an archive are kept beside the file, with a size that looks like it was squashed.
  function packed(sh, path, archive, size) {
    sh.files.write(sh, path, "\u001f\u008b(" + (archive.squash || "tar") + " archive)");
    const node = sh.files.get(sh, path);
    node.archive = archive;
    node.bulk = Math.max(45, Math.ceil(size));
    return node;
  }

  add("tar", function (sh, args, io) {
    // The first argument can leave its dash off, as in "tar czf".
    if (args[0] && !args[0].startsWith("-")) args = ["-" + args[0], ...args.slice(1)];
    const opts = options(args, "-f --file -C --directory --exclude");
    const file = opts.get("-f", "--file");
    const modes = ["-c", "-x", "-t", "-r", "-u"].filter((name) => opts.has(name) || opts.has({ "-c": "--create", "-x": "--extract", "-t": "--list" }[name]));
    if (modes.length > 1) throw new Fail("You may not specify more than one '-Acdtrux', '--delete' or  '--test-label' option\nTry 'tar --help' or 'tar --usage' for more information.", 2);
    if (!modes.length) throw new Fail("You must specify one of the '-Acdtrux', '--delete' or '--test-label' options\nTry 'tar --help' or 'tar --usage' for more information.", 2);
    if (!file) throw new Fail("Refusing to read archive contents from terminal (missing -f option?)\ntar: Error is not recoverable: exiting now", 2);
    const shell = sh.fork();
    const place = opts.get("-C", "--directory");
    const mode = modes[0];
    const squash = opts.has("-z", "--gzip") ? "gz" : opts.has("-j", "--bzip2") ? "bz2" : opts.has("-J", "--xz") ? "xz" : opts.has("-a") ? { gz: "gz", tgz: "gz", bz2: "bz2", xz: "xz" }[file.split(".").pop()] || "" : "";
    const goTo = () => {
      if (!place) return;
      if (!sh.isDir(place)) throw new Fail(place + ": Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now", 2);
      shell.cwd = sh.files.absolute(sh, place);
    };
    if (squash === "bz2" && !sh.m.has("bzip2")) throw new Fail("bzip2: Cannot exec: No such file or directory", 2);
    if (mode === "-c") {
      if (!opts.rest.length) throw new Fail("Cowardly refusing to create an empty archive\nTry 'tar --help' or 'tar --usage' for more information.", 2);
      goTo();
      const entries = [];
      let status = 0;
      let size = 0;
      let said = false;
      const skip = (opts.all["--exclude"] || []).map(RHEL.glob);
      for (const path of opts.rest) {
        if (path[0] === "/" && !said && !opts.has("-P")) {
          io.err("tar: Removing leading `/' from member names\n");
          said = true;
        }
        try {
          shell.files.walk(shell, path.replace(/(.)\/$/, "$1"), (at, node) => {
            if (skip.some((test) => test.test(at) || test.test(at.split("/").pop()))) return false;
            if (node.type === "f" && !shell.files.may(shell, node, 4)) {
              io.err("tar: " + at + ": Cannot open: Permission denied\n");
              status = 2;
              return false;
            }
            const name = at.replace(/^\/+/, "") + (node.type === "d" ? "/" : "");
            const copy = new Node(node.type, node);
            Object.assign(copy, { data: node.data, bulk: node.bulk, owner: node.owner });
            entries.push([name, copy]);
            size += 512 + (node.type === "f" ? node.size : 0);
            if (opts.has("-v")) io.out((path[0] === "/" ? "/" : "") + name + "\n");
            return true;
          });
        } catch (error) {
          if (!(error instanceof Fail)) throw error;
          io.err("tar: " + path + ": Cannot stat: " + error.message + "\n");
          status = 2;
        }
      }
      packed(sh, file, { entries, squash }, squash ? size / 5 : Math.ceil((size + 1024) / 10240) * 10240);
      if (status) io.err("tar: Exiting with failure status due to previous errors\n");
      return status;
    }
    let node;
    try {
      sh.files.read(sh, file);
      node = sh.files.get(sh, file);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      throw new Fail(file + ": Cannot open: " + error.message + "\ntar: Error is not recoverable: exiting now", 2);
    }
    if (!node.archive || !node.archive.entries) throw new Fail("This does not look like a tar archive\ntar: Exiting with failure status due to previous errors", 2);
    if (squash && node.archive.squash !== squash) {
      io.err("\n" + PACK[squash].say + ": stdin: not in " + PACK[squash].say + " format\ntar: Child returned status 1\ntar: Error is not recoverable: exiting now\n");
      return 2;
    }
    goTo();
    const wanted = ([name]) => !opts.rest.length || opts.rest.some((one) => name === one || name === one + "/" || name.startsWith(one.replace(/\/?$/, "/")));
    const chosen = node.archive.entries.filter(wanted);
    if (opts.rest.length && !chosen.length) throw new Fail(opts.rest[0] + ": Not found in archive\ntar: Exiting with failure status due to previous errors", 2);
    if (mode === "-t") {
      const rows = chosen.map(([name, one]) => (opts.has("-v") ? letters(one) + " " + sh.m.userName(one.uid) + "/" + sh.m.groupName(one.gid) + " " + String(one.type === "f" ? one.size : 0).padStart(9) + " " + date(one.time, "%F %R", sh.m) + " " : "") + name + (one.type === "l" ? " -> " + one.target : "") + "\n");
      io.out(rows.join(""));
      return 0;
    }
    for (const [name, one] of chosen) {
      const at = shell.files.absolute(shell, name);
      const parts = at.split("/").slice(1, -1);
      parts.forEach((part, i) => { const above = "/" + parts.slice(0, i + 1).join("/"); if (!shell.exists(above)) shell.files.make(shell, above, "d"); });
      try {
        if (one.type === "d") {
          if (!shell.exists(at)) shell.files.make(shell, at, "d", { mode: one.mode & ~(shell.uid ? shell.umask : 0) });
        } else {
          if (shell.files.find(shell, at, false).node) shell.files.remove(shell, at);
          const made = shell.files.make(shell, at, one.type, { data: one.data, target: one.target, mode: one.mode & (shell.uid ? ~shell.umask : 0o7777), time: one.time });
          if (one.bulk) made.bulk = one.bulk;
          if (one.archive) made.archive = one.archive;
          if (!shell.uid) Object.assign(made, { uid: one.uid, gid: one.gid });
        }
      } catch (error) {
        throw error instanceof Fail ? new Fail(name + ": Cannot open: " + error.message + "\ntar: Exiting with failure status due to previous errors", 2) : error;
      }
      if (opts.has("-v")) io.out(name + "\n");
    }
    return 0;
  }, { pkg: "tar" });

  function squeeze(names, suffix, pkg) {
    const [pack, unpack] = names;
    add(pack + " " + unpack, () => 0, { pkg });
    const run = (name) => function (sh, args, io) {
      const opts = options(args);
      const open = name === unpack || opts.has("-d", "-t");
      return each(name, opts.rest, io, (path) => {
        const node = sh.files.get(sh, path);
        if (node.type === "d") throw new Fail("is a directory -- ignored");
        if (!sh.files.may(sh, node, 4)) throw new Fail("Permission denied");
        if (open) {
          if (!opts.has("-t") && !path.endsWith("." + suffix)) throw new Fail("unknown suffix -- ignored");
          if (!node.archive || node.archive.squash !== suffix) throw new Fail("not in " + pack + " format");
          if (opts.has("-t")) {
            if (opts.has("-v")) io.err(path + ":\t OK\n");
            return;
          }
          const to = path.slice(0, -suffix.length - 1);
          if (node.archive.entries) packed(sh, to, { entries: node.archive.entries, squash: "" }, node.bulk * 5);
          else sh.files.write(sh, to, node.archive.data);
          const made = sh.files.get(sh, to);
          if (node.archive.bulk) made.bulk = node.archive.bulk;
          Object.assign(made, { mode: node.mode, time: node.time });
          if (!opts.has("-k")) sh.files.remove(sh, path);
          return;
        }
        const to = path + "." + suffix;
        const inner = node.archive ? { entries: node.archive.entries } : { data: node.data, bulk: node.bulk };
        const made = packed(sh, to, { ...inner, squash: suffix }, node.size / 4);
        Object.assign(made, { mode: node.mode, time: node.time });
        if (!opts.has("-k")) sh.files.remove(sh, path);
        if (opts.has("-v")) io.err(path + ":\t 75.0% -- " + (opts.has("-k") ? "created " : "replaced with ") + to + "\n");
      });
    };
    add(pack, run(pack), { pkg });
    add(unpack, run(unpack), { pkg });
  }
  squeeze(["gzip", "gunzip"], "gz", "gzip");
  squeeze(["bzip2", "bunzip2"], "bz2", "bzip2");
  squeeze(["xz", "unxz"], "xz", "xz");
  add("zcat bzcat", function (sh, args, io) {
    const { archive } = sh.files.get(sh, args[0]);
    if (!archive || archive.data === undefined) throw new Fail(args[0] + ": not in gzip format");
    io.out(archive.data);
  }, { pkg: "gzip" });
  // The real MD5, SHA-1 and SHA-256 of a file, so that the same file gives the same answer as it does anywhere.
  const ROUNDS = (() => {
    const primes = [];
    for (let n = 2; primes.length < 64; n += 1) if (primes.every((one) => n % one)) primes.push(n);
    const part = (n) => Math.floor((n - Math.floor(n)) * 2 ** 32) | 0;
    return { start: primes.slice(0, 8).map((one) => part(Math.sqrt(one))), sha: primes.map((one) => part(Math.cbrt(one))), md5: Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0) };
  })();
  function digest(kind, node) {
    // A file that isn't text keeps one character for each byte.
    const bytes = node.bulk && node.bulk === node.data.length ? Uint8Array.from(node.data, (one) => one.charCodeAt(0)) : new TextEncoder().encode(node.data);
    const blocks = new Uint8Array(((bytes.length + 8) >> 6) * 64 + 64);
    blocks.set(bytes);
    blocks[bytes.length] = 0x80;
    const view = new DataView(blocks.buffer);
    const small = kind === "md5";
    view.setUint32(blocks.length - (small ? 8 : 4), bytes.length * 8, small);
    view.setUint32(blocks.length - (small ? 4 : 8), Math.floor(bytes.length / 2 ** 29), small);
    const left = (n, by) => (n << by) | (n >>> (32 - by));
    const h = kind === "sha256" ? [...ROUNDS.start] : [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, ...(small ? [] : [0xc3d2e1f0])].map((one) => one | 0);
    for (let at = 0; at < blocks.length; at += 64) {
      const w = Array.from({ length: 16 }, (_, i) => view.getInt32(at + i * 4, small));
      const v = [...h];
      if (small) {
        for (let i = 0; i < 64; i += 1) {
          const [a, b, c, d] = v;
          const round = i >> 4;
          const mix = [(b & c) | (~b & d), (d & b) | (~d & c), b ^ c ^ d, c ^ (b | ~d)][round];
          const turn = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]][round][i % 4];
          v.splice(0, 4, d, (b + left((a + mix + ROUNDS.md5[i] + w[[i, 5 * i + 1, 3 * i + 5, 7 * i][round] % 16]) | 0, turn)) | 0, b, c);
        }
      } else if (kind === "sha1") {
        for (let i = 16; i < 80; i += 1) w.push(left(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1));
        for (let i = 0; i < 80; i += 1) {
          const [a, b, c, d, e] = v;
          const round = Math.floor(i / 20);
          const mix = [(b & c) | (~b & d), b ^ c ^ d, (b & c) | (b & d) | (c & d), b ^ c ^ d][round];
          v.splice(0, 5, (left(a, 5) + mix + e + [0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xca62c1d6][round] + w[i]) | 0, a, left(b, 30), c, d);
        }
      } else {
        const right = (n, by) => (n >>> by) | (n << (32 - by));
        for (let i = 16; i < 64; i += 1) w.push((w[i - 16] + (right(w[i - 15], 7) ^ right(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (right(w[i - 2], 17) ^ right(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0);
        for (let i = 0; i < 64; i += 1) {
          const [a, b, c, d, e, f, g, last] = v;
          const one = (last + (right(e, 6) ^ right(e, 11) ^ right(e, 25)) + ((e & f) ^ (~e & g)) + ROUNDS.sha[i] + w[i]) | 0;
          const other = ((right(a, 2) ^ right(a, 13) ^ right(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
          v.splice(0, 8, (one + other) | 0, a, b, c, (d + one) | 0, e, f, g);
        }
      }
      v.forEach((one, i) => (h[i] = (h[i] + one) | 0));
    }
    const out = new DataView(new ArrayBuffer(h.length * 4));
    h.forEach((one, i) => out.setInt32(i * 4, one, small));
    return Array.from(new Uint8Array(out.buffer), (one) => one.toString(16).padStart(2, "0")).join("");
  }
  RHEL.fileDigest = digest;

  for (const kind of ["md5", "sha1", "sha256"]) {
    const name = kind + "sum";
    const named = { md5: "MD5", sha1: "SHA1", sha256: "SHA256" }[kind];
    add(name, (sh, args, io) => {
      const opts = options(args);
      if (!opts.has("-c", "--check")) {
        if (!opts.rest.length || opts.rest[0] === "-") {
          io.out(digest(kind, { data: io.in || "" }) + "  -\n");
          return 0;
        }
        return each(name, opts.rest, io, (path) => {
          const node = sh.files.get(sh, path);
          sh.files.read(sh, path);
          const sum = digest(kind, node);
          io.out(opts.has("--tag") ? named + " (" + path + ") = " + sum + "\n" : sum + "  " + path + "\n");
        });
      }
      // Checks files against a list that was made earlier.
      let [wrong, missing, lines_] = [0, 0, 0];
      const quiet = opts.has("--quiet");
      for (const line of lines(input(sh, name, opts.rest, io))) {
        const match = /^([0-9a-f]+) [ *](.+)$/i.exec(line);
        if (!match) continue;
        lines_ += 1;
        try {
          sh.files.read(sh, match[2]);
          const ok = digest(kind, sh.files.get(sh, match[2])) === match[1].toLowerCase();
          if (!ok) wrong += 1;
          if (!ok || !quiet) io.out(match[2] + ": " + (ok ? "OK" : "FAILED") + "\n");
        } catch (error) {
          if (!(error instanceof Fail)) throw error;
          missing += 1;
          io.err(name + ": " + match[2] + ": " + error.message + "\n");
          io.out(match[2] + ": FAILED open or read\n");
        }
      }
      if (!lines_) throw new Fail(opts.rest[0] + ": no properly formatted checksum lines found");
      if (missing) io.err(name + ": WARNING: " + missing + " listed file" + (missing > 1 ? "s" : "") + " could not be read\n");
      if (wrong) io.err(name + ": WARNING: " + wrong + " computed checksum" + (wrong > 1 ? "s" : "") + " did NOT match\n");
      return wrong || missing ? 1 : 0;
    });
  }

  // ---------------------------------------------------------------- Editors and help

  // vi, vim and nano open a plain text box in the page. The visitor saves it or gives up.
  add("vi vim nano", function* (sh, args, io) {
    const opts = options(args.filter((arg) => !/^\+\d+$/.test(arg)));
    const path = opts.rest[0];
    if (!path) throw new Fail("the simulator needs a file name");
    const found = sh.files.find(sh, path);
    if (found.node && found.node.type === "d") throw new Fail('"' + path + '" is a directory');
    const text = found.node ? sh.files.read(sh, path) : "";
    const edited = yield { edit: sh.files.absolute(sh, path), text };
    if (edited === null) return 0;
    sh.files.write(sh, path, edited === "" || edited.endsWith("\n") ? edited : edited + "\n");
    io.out('"' + path + '" ' + lines(edited).length + "L, " + new TextEncoder().encode(edited).length + "B written\n");
    return 0;
  }, { pkg: "vim-enhanced" });

  add("man", function (sh, args, io) {
    const opts = options(args, "-k");
    if (opts.has("-k")) {
      const word = opts.get("-k").toLowerCase();
      const found = RHEL.pages.filter(([name, , about]) => (name + about).toLowerCase().includes(word));
      if (!found.length) throw new Fail(opts.get("-k") + ": nothing appropriate.", 16);
      io.out(found.map(([name, section, about]) => (name + " (" + section + ")").padEnd(20) + " - " + about + "\n").join(""));
      return;
    }
    const name = opts.rest[opts.rest.length - 1];
    if (!name) throw new Fail("What manual page do you want?\nFor example, try 'man man'.", 1);
    const page = RHEL.pages.find((one) => one[0] === name && (opts.rest.length < 2 || one[1] === opts.rest[0]));
    if (!page) throw new Fail("No manual entry for " + name, 16);
    io.out(name.toUpperCase() + "(" + page[1] + ")\n\nNAME\n       " + name + " - " + page[2] + "\n" + (page[3] ? "\nEXAMPLES\n" + page[3].split("\n").map((line) => "       " + line).join("\n") + "\n" : "") + "\nThe simulator only has this much. The real page on a RHEL server is complete.\n");
  }, { pkg: "man-db" });
  add("info apropos whatis", (sh, args, io) => {
    const found = RHEL.pages.filter(([name, , about]) => (name + about).toLowerCase().includes((args[0] || "").toLowerCase()));
    if (!found.length) throw new Fail((args[0] || "") + ": nothing appropriate.", 16);
    found.sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
    io.out(found.map(([name, section, about]) => (name + " (" + section + ")").padEnd(20) + " - " + about + "\n").join(""));
  }, { pkg: "man-db" });

  // Name, section, summary and an example. The summaries are the ones in the real pages.
  RHEL.pages = [
    ["man", "1", "an interface to the system reference manuals"], ["ls", "1", "list directory contents"], ["cp", "1", "copy files and directories"], ["chmod", "1", "change file mode bits"], ["find", "1", "search for files in a directory hierarchy", "find /srv -type f -perm -2 -exec chmod o-w {} \\;"],
    ["tar", "1", "an archiving utility", "tar -czf archive.tar.gz directory\ntar -xf archive.tar.gz -C /tmp"], ["grep", "1", "print lines that match patterns"], ["anacrontab", "5", "configuration file for Anacron"], ["crontab", "1", "maintains crontab files for individual users"],
    ["crontab", "5", "files used to schedule the execution of programs", "# minute hour day-of-month month day-of-week command\n30 2 * * 1-5 /usr/local/bin/backup.sh\n*/10 * * * * logger still here"], ["crontabs", "4", "configuration and scripts for running periodical jobs"], ["chpasswd", "8", "update passwords in batch mode"],
    ["useradd", "8", "create a new user or update default new user information"], ["usermod", "8", "modify a user account"], ["chage", "1", "change user password expiry information"], ["passwd", "1", "change user password"], ["passwd", "5", "password file"], ["sudoers", "5", "default sudo security policy plugin", "anna ALL=(ALL) NOPASSWD: /usr/bin/systemctl restart httpd\n%admins ALL=(ALL) ALL"],
    ["fstab", "5", "static information about the filesystems", "UUID=3b1c9a4e-... /data xfs defaults 0 0\nLABEL=docs /docs ext4 defaults 0 0"], ["mount", "8", "mount a filesystem"], ["parted", "8", "a partition manipulation program", "parted /dev/vdb mklabel gpt\nparted /dev/vdb mkpart data xfs 1MiB 2GiB"], ["lvextend", "8", "Add space to a logical volume", "lvextend -r -L +500M /dev/vg/lv"], ["lvcreate", "8", "Create a logical volume", "lvcreate -n web -L 2G vgdata"], ["vgcreate", "8", "Create a volume group"], ["mkfs.xfs", "8", "construct an XFS filesystem"],
    ["autofs", "5", "Format of the automounter maps", "# in /etc/auto.master.d/home.autofs\n/remote  /etc/auto.remote\n# in /etc/auto.remote\n*  -rw,sync  serverb:/srv/homes/&"], ["auto.master", "5", "Master Map for automounter consulted by autofs"], ["nfs", "5", "fstab format and options for the nfs file systems"],
    ["systemctl", "1", "Control the systemd system and service manager"], ["systemd.timer", "5", "Timer unit configuration", "[Timer]\nOnCalendar=*-*-* 02:30:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target"], ["systemd.service", "5", "Service unit configuration", "[Service]\nType=oneshot\nExecStart=/usr/local/bin/report.sh"], ["systemd.time", "7", "Time and date specifications"], ["systemd.unit", "5", "Unit configuration"], ["journalctl", "1", "Print log entries from the systemd journal"], ["journald.conf", "5", "Journal service configuration files", "[Journal]\nStorage=persistent"],
    ["nmcli", "1", "command-line tool for controlling NetworkManager"], ["nmcli-examples", "7", "usage examples of nmcli", "nmcli con add con-name static ifname enp1s0 type ethernet \\\n  ipv4.method manual ipv4.addresses 192.0.2.10/24 ipv4.gateway 192.0.2.1"], ["hostnamectl", "1", "Control the system hostname"], ["firewall-cmd", "1", "firewalld command line client"], ["ssh-keygen", "1", "OpenSSH authentication key utility"], ["ssh-copy-id", "1", "use locally available keys to authorise logins on a remote machine"], ["sshd_config", "5", "OpenSSH daemon configuration file"],
    ["semanage", "8", "SELinux Policy Management tool"], ["semanage-fcontext", "8", "SELinux Policy Management file context tool", "semanage fcontext -a -t httpd_sys_content_t \"/web(/.*)?\"\nrestorecon -R -v /web"], ["semanage-port", "8", "SELinux Policy Management port mapping tool", "semanage port -a -t http_port_t -p tcp 81"], ["restorecon", "8", "restore file(s) default SELinux security contexts."], ["getsebool", "8", "get SELinux boolean value(s)"], ["setsebool", "8", "set SELinux boolean value"], ["selinux", "8", "Security-Enhanced Linux (SELinux)"],
    ["dnf", "8", "DNF Command Reference"], ["dnf.conf", "5", "DNF Configuration Reference", "[app]\nname=Application packages\nbaseurl=http://content.example.com/rhel10/app\nenabled=1\ngpgcheck=0"], ["flatpak", "1", "Build, install and run applications and runtimes"], ["tuned-adm", "8", "command line tool for switching between different tuning profiles"], ["nice", "1", "run a program with modified scheduling priority"], ["renice", "1", "alter priority of running processes"], ["at", "1", "queue, examine, or delete jobs for later execution"], ["chrony.conf", "5", "chronyd configuration file", "server time.example.com iburst"], ["chronyc", "1", "command-line interface for chrony daemon"], ["grubby", "8", "command line tool for configuring grub and zipl", "grubby --update-kernel=ALL --args=\"quiet\""], ["bootup", "7", "System bootup process"], ["bash", "1", "GNU Bourne-Again SHell"], ["test", "1", "check file types and compare values"], ["ansible-doc", "1", "plugin documentation tool"],
  ];

  Object.assign(RHEL, { options, each, lines, plural, input, date, table, human, extended, basic, pattern, format });

  // The lines that changed, with three around them. Git and Ansible both show this.
  function unified(a, b) {
    const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    const rows = [];
    let [i, j] = [0, 0];
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) rows.push([" ", a[i++], j++][0] === " " ? [" ", a[i - 1], i, j] : null);
      else if (i < a.length && (j >= b.length || table[i + 1][j] >= table[i][j + 1])) rows.push(["-", a[i++], i, j]);
      else rows.push(["+", b[j++], i, j]);
    }
    const near = rows.map((row, at) => rows.slice(Math.max(0, at - 3), at + 4).some((one) => one[0] !== " "));
    let out = "";
    for (let at = 0; at < rows.length; at += 1) {
      if (!near[at]) continue;
      let end = at;
      while (end < rows.length && near[end]) end += 1;
      const part = rows.slice(at, end);
      const olds = part.filter((row) => row[0] !== "+").length;
      const news = part.filter((row) => row[0] !== "-").length;
      const before = rows.slice(0, at);
      const from = before.filter((row) => row[0] !== "+").length + (olds ? 1 : 0);
      const to = before.filter((row) => row[0] !== "-").length + (news ? 1 : 0);
      out += "@@ -" + from + (olds === 1 ? "" : "," + olds) + " +" + to + (news === 1 ? "" : "," + news) + " @@\n" + part.map((row) => row[0] + row[1] + "\n").join("");
      at = end;
    }
    return out;
  }
  RHEL.unified = unified;
})(typeof globalThis === "undefined" ? window : globalThis);
