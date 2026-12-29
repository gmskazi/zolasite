// What runs on the simulated RHEL servers: systemd units and timers, the journal, at and cron, processes, tuning,
// the clock, and the bootloader. The messages were read from a real CentOS Stream 10 system.
//
// A service somebody writes in a unit file really runs its commands. The ones RHEL comes with are described with
// RHEL.daemon(), here and in the other files.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, Shell, Leave, Halt, add, options, table, lines, date, plural, daemon } = RHEL;
  const systemd = { pkg: "systemd", bare: true };
  const MINUTE = 60000;

  // ---------------------------------------------------------------- Running something with nobody watching

  // Thrown when a service's command would still be running, such as `sleep infinity`.
  class Stay {}

  // Runs commands to the end and gives { status, out, err, stayed }. Questions get no answer.
  function quiet(m, user, text, { cwd, env = {}, service = false } = {}) {
    const shell = new Shell(m, user, { login: true });
    if (cwd) shell.cwd = cwd;
    for (const [name, value] of Object.entries(env)) shell.set(name, value, true);
    shell.quiet = true;
    const { world } = m;
    const kept = { print: world.print, service: world.service };
    const result = { status: 0, out: "", err: "", stayed: false };
    world.print = (more) => { result.err += more; };
    world.service = service;
    const io = { in: "", out: (more) => { result.out += more; }, err: (more) => { result.err += more; }, quiet: true };
    try {
      const run = shell.source(text, io, "bash");
      let step = run.next();
      while (!step.done) step = run.next(null);
      result.status = step.value || 0;
    } catch (error) {
      if (error instanceof Stay) result.stayed = true;
      else if (error instanceof Leave) result.status = error.value || 0;
      else if (error instanceof Fail) Object.assign(result, { status: error.status, err: result.err + error.message + "\n" });
      else if (!(error instanceof Halt)) throw error;
    } finally {
      Object.assign(world, kept);
    }
    return result;
  }

  // ---------------------------------------------------------------- The journal

  const LEVELS = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"];
  const AUTH = /^(?:sudo|su|sshd|sshd-session|useradd|usermod|userdel|groupadd|groupmod|groupdel|passwd|gpasswd|chage|login|polkitd|unix_chkpwd|systemd-logind)$/;

  RHEL.Machine.prototype.log = function (tag, text, { unit = "", level = 6, facility, pid } = {}) {
    const kind = facility || (AUTH.test(tag) ? "authpriv" : /^(?:crond?|CROND|anacron|crontab|atd)$/i.test(tag) ? "cron" : tag === "kernel" ? "kern" : "daemon");
    const number = tag === "kernel" ? 0 : pid || (tag === "systemd" ? 1 : (this.procs.find((job) => job.unit === (unit || tag + ".service")) || { pid: this.nextPid }).pid);
    const entry = { time: this.world.now, boot: this.bootId, tag, text, unit: unit || (tag === "systemd" || AUTH.test(tag) && tag !== "sshd" ? "" : tag + ".service"), level, facility: kind, pid: number };
    this.journal.push(entry);
    if (this.active("rsyslog")) this.syslog(entry);
  };

  RHEL.Machine.prototype.syslog = function (entry) {
    const line = date(entry.time, "%b %e %T", this) + " " + this.short + " " + entry.tag + (entry.pid > 1 ? "[" + entry.pid + "]" : "") + ": " + entry.text + "\n";
    for (const { match, path } of this.rules || []) if (match(entry)) {
      const node = this.files.has(path) ? this.files.get(ROOT, path) : this.files.put(path, "", { mode: 0o600 });
      node.data += line;
      node.time = this.world.now;
    }
  };

  // The rules in /etc/rsyslog.conf and /etc/rsyslog.d, such as "authpriv.* /var/log/secure".
  function rules(m) {
    const found = [];
    const texts = [m.files.text("/etc/rsyslog.conf")];
    if (m.files.has("/etc/rsyslog.d", "d")) for (const name of [...m.files.get(ROOT, "/etc/rsyslog.d").kids.keys()].sort()) if (name.endsWith(".conf")) texts.push(m.files.text("/etc/rsyslog.d/" + name));
    for (const line of texts.flatMap(lines)) {
      const [, what, target] = /^\s*([\w*,;.=!]+)\s+-?(\/\S+|action\(.*\))/.exec(line) || [];
      const path = target && (target[0] === "/" ? target : (/file="([^"]+)"/.exec(target) || [])[1]);
      if (!path || !what.includes(".")) continue;
      const tests = what.split(";").map((one) => {
        const [who, level] = one.split(".");
        const kinds = who.split(",");
        const exact = level[0] === "=";
        const at = LEVELS.indexOf(level.replace(/^[=!]+/, "").replace("warn", "warning").replace("warninging", "warning").replace(/^error$/, "err"));
        return { kinds, none: level === "none", pass: (entry) => level === "*" || (at >= 0 && (exact ? entry.level === at : entry.level <= at)) };
      });
      found.push({
        path,
        match: (entry) => tests.reduce((yes, one) => {
          if (!one.kinds.includes("*") && !one.kinds.includes(entry.facility)) return yes;
          return one.none ? false : one.kinds.includes("*") ? one.pass(entry) : yes || one.pass(entry);
        }, false),
      });
    }
    return found;
  }

  // Whether the journal is being kept on disk, from journald's settings and what's in /var/log.
  function keeping(m) {
    const files = ["/usr/lib/systemd/journald.conf", "/etc/systemd/journald.conf"];
    for (const dir of ["/usr/lib/systemd/journald.conf.d", "/etc/systemd/journald.conf.d"]) if (m.files.has(dir, "d")) files.push(...[...m.files.get(ROOT, dir).kids.keys()].filter((name) => name.endsWith(".conf")).sort().map((name) => dir + "/" + name));
    let storage = "auto";
    for (const file of files) for (const [, value] of m.files.text(file).matchAll(/^\s*Storage\s*=\s*(\w+)/gm)) storage = value.toLowerCase();
    if (storage === "persistent" && !m.files.has("/var/log/journal")) m.files.put("/var/log/journal", "", { type: "d", mode: 0o2755, gid: 190 });
    m.kept = storage === "persistent" || (storage === "auto" && m.files.has("/var/log/journal", "d"));
    if (m.kept) m.files.put("/var/log/journal/" + m.files.text("/etc/machine-id").trim() + "/system.journal", "", { mode: 0o640, gid: 190 }).bulk = 8 * 2 ** 20;
  }

  // "yesterday", "10 minutes ago", "-1h", "09:00" or "2027-02-08 09:00" as a time.
  function moment(m, text) {
    const { now } = m.world;
    const zone = m.zone.minutes * MINUTE;
    const midnight = Math.floor((now + zone) / 86400000) * 86400000 - zone;
    if (text === "now") return now;
    if (text === "today") return midnight;
    if (text === "yesterday") return midnight - 86400000;
    if (text === "tomorrow") return midnight + 86400000;
    const [, minus, amount, unit, ago] = /^(-?)(\d+)\s*([a-z]+)(\s+ago)?$/i.exec(text) || [];
    const size = unit && { s: 1000, m: MINUTE, h: 60 * MINUTE, d: 86400000, w: 7 * 86400000 }[/^min/.test(unit) ? "m" : /^month/.test(unit) ? "x" : unit[0]];
    if (size && (minus || ago)) return now - Number(amount) * size;
    const [, y, mo, d, hh = 0, mm = 0, ss = 0] = /^(\d{4})-(\d\d?)-(\d\d?)(?:[ T](\d\d?):(\d\d)(?::(\d\d))?)?$/.exec(text) || [];
    if (y) return Date.UTC(y, mo - 1, d, hh, mm, ss) - zone;
    const [, h, mi, s = 0] = /^(\d\d?):(\d\d)(?::(\d\d))?$/.exec(text) || [];
    if (h) return midnight + (Number(h) * 60 + Number(mi)) * MINUTE + Number(s) * 1000;
    throw new Fail("Failed to parse timestamp: " + text);
  }

  add("journalctl", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args.map((arg) => (/^-\d+$/.test(arg) ? "" : arg)).filter((arg, i) => arg || args[i] === ""), "-u --unit -n --lines -p --priority -S --since -U --until -t --identifier -o --output -g --grep --vacuum-size --vacuum-time --user-unit");
    // -b takes a boot number after it, or nothing.
    const all = [...m.journal].filter((one) => one.level < 8);
    const boots = [...new Set(all.map((one) => one.boot))];
    const mine = sh.uid && !m.groupsOf(m.user(sh.user)).some((gid) => ["adm", "systemd-journal", "wheel"].includes(m.groupName(gid)));
    if (opts.has("--flush")) {
      if (sh.uid) throw new Fail("Failed to flush: Access denied");
      keeping(m);
      return 0;
    }
    if (opts.has("--rotate", "--sync")) return 0;
    if (opts.has("--disk-usage")) {
      io.out("Archived and active journals take up 8M in the file system.\n");
      return 0;
    }
    if (opts.has("--vacuum-size", "--vacuum-time")) {
      io.out("Vacuuming done, freed 0B of archived journals from /var/log/journal.\n");
      return 0;
    }
    if (mine) {
      io.err("Hint: You are currently not seeing messages from other users and the system.\n      Users in groups 'adm', 'systemd-journal', 'wheel' can see all messages.\n      Pass -q to turn off this notice.\nNo journal files were opened due to insufficient permissions.\n");
      return 1;
    }
    const stamp = (time) => date(time, "%a %F %T %Z", m);
    if (opts.has("--list-boots")) {
      io.out(table([["IDX", "BOOT ID", "FIRST ENTRY", "LAST ENTRY"], ...boots.map((boot, i) => { const own = all.filter((one) => one.boot === boot); return [String(i - boots.length + 1), boot, stamp(own[0].time), stamp(own[own.length - 1].time)]; })], { right: [0] }));
      return 0;
    }
    let list = all;
    const bootAt = args.findIndex((arg) => /^-b/.test(arg) || arg.startsWith("--boot") || /^-[a-z]*b$/.test(arg));
    const rest = [...opts.rest];
    if (bootAt >= 0 || opts.has("-k", "--dmesg")) {
      const text = bootAt < 0 ? "0" : /^-b.*\d/.test(args[bootAt]) ? args[bootAt].slice(2) : args[bootAt].includes("=") ? args[bootAt].split("=")[1] : /^-?\d+$/.test(args[bootAt + 1] || "") ? args[bootAt + 1] : "0";
      const n = Number(text);
      const boot = boots[n <= 0 ? boots.length - 1 + n : n - 1];
      if (!boot) throw Object.assign(new Fail("No journal boot entry found for the specified boot (" + text + ")."), { bare: true });
      list = list.filter((one) => one.boot === boot);
      const at = rest.indexOf(text);
      if (at >= 0) rest.splice(at, 1);
    }
    if (opts.has("-k", "--dmesg")) list = list.filter((one) => one.tag === "kernel");
    const units = [...(opts.all["-u"] || []), ...(opts.all["--unit"] || [])].map(full);
    if (units.length) list = list.filter((one) => units.some((unit) => (unit.includes("*") ? RHEL.glob(unit).test(one.unit) : one.unit === unit)));
    const tag = opts.get("-t", "--identifier");
    if (tag) list = list.filter((one) => one.tag === tag);
    const level = opts.get("-p", "--priority");
    if (level) {
      const [from, to] = level.includes("..") ? level.split("..") : ["0", level];
      const n = (text) => (/^\d$/.test(text) ? Number(text) : LEVELS.indexOf(text.replace(/^error$/, "err").replace(/^warn$/, "warning")));
      if (n(to) < 0) throw new Fail("Unknown log level " + level);
      list = list.filter((one) => one.level >= Math.min(n(from), n(to)) && one.level <= Math.max(n(from), n(to)));
    }
    if (opts.has("-S", "--since")) list = list.filter((one) => one.time >= moment(m, opts.get("-S", "--since")));
    if (opts.has("-U", "--until")) list = list.filter((one) => one.time <= moment(m, opts.get("-U", "--until")));
    if (opts.has("-g", "--grep")) list = list.filter((one) => RHEL.pattern(opts.get("-g", "--grep"), { wide: true, flags: /[A-Z]/.test(opts.get("-g", "--grep")) ? "" : "i" }).test(one.text));
    for (const word of rest) {
      const [name, value] = word.split("=");
      if (value === undefined) {
        list = list.filter((one) => one.tag === name.split("/").pop());
        continue;
      }
      const test = { _PID: (one) => String(one.pid) === value, _COMM: (one) => one.tag === value, SYSLOG_IDENTIFIER: (one) => one.tag === value, _SYSTEMD_UNIT: (one) => one.unit === value, PRIORITY: (one) => String(one.level) === value, _UID: () => value === "0" }[name];
      if (test) list = list.filter(test);
    }
    const count = args.map((arg) => (/^-(\d+)$/.exec(arg) || [])[1]).find(Boolean) || opts.get("-n", "--lines") || (opts.has("-f", "--follow", "-e") ? (opts.has("-e") ? "1000" : "10") : "");
    if (count && count !== "all") list = list.slice(-Number(count));
    if (opts.has("-r", "--reverse")) list = [...list].reverse();
    if (!list.length) {
      io.out("-- No entries --\n");
      return 0;
    }
    const style = opts.get("-o", "--output");
    let boot = list[0].boot;
    for (const one of list) {
      if (one.boot !== boot) io.out("-- Boot " + one.boot + " --\n");
      boot = one.boot;
      io.out(style === "cat" ? one.text + "\n" : date(one.time, style === "short-iso" ? "%FT%T%z" : "%b %d %T", m) + " " + m.short + " " + one.tag + (one.pid ? "[" + one.pid + "]" : "") + ": " + one.text + "\n");
    }
    if (opts.has("-f", "--follow")) m.world.note("journalctl -f would wait here for new lines. This one shows the latest, then stops.");
    return 0;
  }, systemd);

  add("logger", function (sh, args, io) {
    const opts = options(args, "-p --priority -t --tag -f --file");
    const [facility, level] = (opts.get("-p", "--priority") || "user.notice").split(".");
    const n = LEVELS.indexOf((level || "").replace(/^error$/, "err").replace(/^warn$/, "warning"));
    if (n < 0) throw new Fail("unknown priority name: " + level);
    for (const line of opts.rest.length ? [opts.rest.join(" ")] : lines(io.in)) sh.m.log(opts.get("-t", "--tag") || sh.user, line, { facility, level: n, unit: "session-3.scope", pid: sh.m.nextPid + 1 });
  }, { pkg: "util-linux" });
  add("dmesg", (sh, args, io) => {
    if (sh.uid) throw new Fail("read kernel buffer failed: Operation not permitted");
    io.out(sh.m.journal.filter((one) => one.tag === "kernel" && one.boot === sh.m.bootId).map((one, i) => "[" + (i * 0.31).toFixed(6).padStart(12) + "] " + one.text + "\n").join(""));
  }, { pkg: "util-linux" });

  // ---------------------------------------------------------------- Unit files

  const full = (name) => (/\.(?:service|timer|target|socket|mount|automount|path|slice|swap)$/.test(name) ? name : name + ".service");
  const PLACES = ["/etc/systemd/system", "/run/systemd/system", "/usr/lib/systemd/system"];

  function parse(text) {
    const set = {};
    let part = null;
    for (const line of text.replace(/\\\n\s*/g, " ").split("\n")) {
      const head = /^\[([^\]]+)\]\s*$/.exec(line);
      const pair = /^\s*([A-Za-z]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (head) part = set[head[1]] = set[head[1]] || {};
      else if (pair && part && !/^\s*[#;]/.test(line)) (part[pair[1]] = pair[2] === "" ? [] : part[pair[1]] || []).push(...(pair[2] === "" ? [] : [pair[2]]));
    }
    return set;
  }

  // Finds a unit's file. A link to /dev/null means it's masked.
  function locate(m, name) {
    for (const place of PLACES) {
      for (const one of [name, name.replace(/@.*(\.\w+)$/, "@$1")]) {
        const path = place + "/" + one;
        try {
          const node = m.files.get(ROOT, path, false);
          if (node.type === "l" && node.target === "/dev/null") return { path, masked: true, time: node.time };
          const real = m.files.find(ROOT, path);
          if (real.node) return { path, node: real.node, time: real.node.time };
        } catch (error) {
          // It isn't in this directory.
        }
      }
    }
    return null;
  }

  // A unit as systemd last read it. A file that has changed since needs `systemctl daemon-reload`.
  function load(m, name) {
    const cached = m.loaded.get(name);
    if (cached) return cached;
    const found = locate(m, name);
    if (!found) {
      const mount = /\.mount$/.test(name) && fromFstab(m, name);
      return mount || null;
    }
    const unit = { name, path: found.path, masked: found.masked, time: m.world.now, set: {}, drops: [] };
    if (!found.masked) {
      let text = found.node.data;
      for (const place of ["/usr/lib/systemd/system", "/etc/systemd/system"]) {
        const dir = place + "/" + name + ".d";
        if (m.files.has(dir, "d")) for (const file of [...m.files.get(ROOT, dir).kids.keys()].filter((one) => one.endsWith(".conf")).sort()) {
          unit.drops.push(dir + "/" + file);
          text += "\n" + m.files.text(dir + "/" + file);
        }
      }
      const [, instance = ""] = /@(.*)\.\w+$/.exec(name) || [];
      unit.set = parse(text.replace(/%[iI]/g, instance).replace(/%n/g, name).replace(/%%/g, "%"));
    }
    m.loaded.set(name, unit);
    return unit;
  }
  const stale = (m, unit) => {
    const found = locate(m, unit.name);
    const drops = m.files.has("/etc/systemd/system/" + unit.name + ".d", "d") ? [...m.files.get(ROOT, "/etc/systemd/system/" + unit.name + ".d").kids.values()] : [];
    return Boolean(found && found.path !== unit.path) || Boolean(found && found.time > unit.time) || drops.some((node) => node.time > unit.time);
  };
  const first = (unit, part, key, otherwise = "") => ((unit.set[part] || {})[key] || []).slice(-1)[0] || otherwise;
  const list = (unit, part, key) => ((unit.set[part] || {})[key] || []).flatMap((one) => one.split(/\s+/)).filter(Boolean);
  const about = (unit) => first(unit, "Unit", "Description", unit.name);
  const called = (unit) => (about(unit) === unit.name ? unit.name : unit.name + " - " + about(unit));

  // "/srv/web" as "srv-web.mount", and a mount unit for a line in /etc/fstab.
  const escaped = (path) => (path === "/" ? "-" : path.slice(1).replace(/-/g, "\\x2d").replace(/\//g, "-")) + ".mount";
  function fromFstab(m, name) {
    const line = RHEL.fstab(m).find((one) => one.path && one.path[0] === "/" && escaped(one.path) === name) || m.files.mounts.map((one) => ({ path: one.path, source: one.source, type: one.volume.kind, options: "" })).find((one) => escaped(one.path) === name);
    if (!line) return null;
    return { name, path: "/etc/fstab", made: true, time: m.world.now, drops: [], set: { Unit: { Description: [line.path] }, Mount: { What: [line.source], Where: [line.path], Type: [line.type], Options: [line.options] } } };
  }

  // "enabled", "disabled", "static", "masked" and so on, from the links in /etc/systemd/system.
  function enabled(m, unit) {
    if (unit.masked) return "masked";
    if (unit.made) return "generated";
    const base = "/etc/systemd/system";
    const wants = m.files.get(ROOT, base).kids;
    for (const [name, node] of wants) if (/\.(?:wants|requires)$/.test(name) && node.kids && node.kids.has(unit.name)) return "enabled";
    if (list(unit, "Install", "Alias").some((name) => wants.has(name) && wants.get(name).type === "l")) return "enabled";
    const install = unit.set.Install || {};
    if (["WantedBy", "RequiredBy", "Alias", "Also"].some((key) => (install[key] || []).length)) return install.Also && !install.WantedBy && !install.RequiredBy && !install.Alias ? "indirect" : "disabled";
    return "static";
  }
  const preset = (unit) => (PRESET.has(unit.name) ? "enabled" : "disabled");

  function enable(m, io, name) {
    const unit = load(m, name);
    if (!unit) throw new Fail("Failed to enable unit: Unit " + name + " does not exist");
    if (unit.masked) throw new Fail("Failed to enable unit: Unit " + unit.path + " is masked");
    const link = (path) => {
      if (m.files.has(path)) return;
      m.files.put(path, "", { type: "l", mode: 0o777, target: unit.path });
      io.err("Created symlink '" + path + "' → '" + unit.path + "'.\n");
    };
    const install = unit.set.Install || {};
    if (!["WantedBy", "RequiredBy", "Alias", "Also"].some((key) => (install[key] || []).length)) {
      io.err("The unit files have no installation config (WantedBy=, RequiredBy=, UpheldBy=,\nAlso=, or Alias= settings in the [Install] section, and DefaultInstance= for\ntemplate units). This means they are not meant to be enabled or disabled using systemctl.\n \nPossible reasons for having these kinds of units are:\n• A unit may be statically enabled by being symlinked from another unit's\n  .wants/, .requires/, or .upholds/ directory.\n• A unit's purpose may be to act as a helper for some other unit which has\n  a requirement dependency on it.\n• A unit may be started when needed via activation (socket, path, timer,\n  D-Bus, udev, scripted systemctl call, ...).\n• In case of template units, the unit is meant to be enabled with some\n  instance name specified.\n");
      return;
    }
    for (const alias of list(unit, "Install", "Alias")) link("/etc/systemd/system/" + alias);
    for (const target of list(unit, "Install", "WantedBy")) link("/etc/systemd/system/" + target + ".wants/" + name);
    for (const target of list(unit, "Install", "RequiredBy")) link("/etc/systemd/system/" + target + ".requires/" + name);
    for (const other of list(unit, "Install", "Also")) if (load(m, other) && enabled(m, load(m, other)) === "disabled") enable(m, io, other);
  }

  function disable(m, io, name) {
    const unit = load(m, name);
    if (!unit) throw new Fail("Failed to disable unit: Unit " + name + " does not exist");
    const base = "/etc/systemd/system";
    const gone = [];
    for (const [dir, node] of m.files.get(ROOT, base).kids) {
      if (/\.(?:wants|requires)$/.test(dir) && node.kids && node.kids.has(name)) gone.push(base + "/" + dir + "/" + name);
      if (node.type === "l" && list(unit, "Install", "Alias").includes(dir)) gone.push(base + "/" + dir);
    }
    for (const path of gone) {
      m.files.remove(ROOT, path);
      io.err("Removed '" + path + "'.\n");
    }
    for (const other of list(unit, "Install", "Also")) if (load(m, other) && enabled(m, load(m, other)) === "enabled") disable(m, io, other);
  }

  // ---------------------------------------------------------------- Starting and stopping

  const { daemons } = RHEL;

  const state = (m, name) => m.units.get(name) || { active: "inactive", sub: "dead" };
  RHEL.Machine.prototype.active = function (name) {
    return state(this, full(name)).active === "active";
  };

  const fresh = (m, extra) => ({ active: "active", sub: "running", since: m.world.now, id: m.world.hex(32), ...extra });
  const note = (m, unit, text, level = 6) => m.log("systemd", text, { unit: unit.name, level });

  // A program a unit file names, and why it can't be run. SELinux keeps services out of people's own files.
  function program(m, user, path) {
    const node = m.files.has(path) ? m.files.get(ROOT, path) : null;
    if (!node) return "No such file or directory";
    if (node.type !== "f" || !m.files.may({ uid: user.uid, gid: user.gid, groups: m.groupsOf(user) }, node, 1) || !(node.mode & 0o111)) return "Permission denied";
    if (m.selinux === "enforcing" && /^(?:admin_home_t|user_home_t|user_tmp_t|default_t)$/.test(node.se)) return "Permission denied";
    return "";
  }

  // Runs the commands in a unit file. Gives { ok, status, code, pid, stayed }.
  function execute(m, unit, key, { log = true } = {}) {
    const who = first(unit, "Service", "User", "root");
    const user = m.user(who);
    const done = { ok: true, status: 0, pid: 0, command: "" };
    for (const raw of (unit.set.Service || {})[key] || []) {
      const [, marks, command] = /^([-@+!:]*)(.*)$/.exec(raw);
      m.nextPid += 2;
      Object.assign(done, { pid: m.nextPid, command });
      const short = "(" + command.split(/\s+/)[0].split("/").pop().slice(-8) + ")";
      const lose = (status, name, text, step) => {
        if (log) {
          for (const line of text) m.log(short, unit.name + ": " + line, { unit: unit.name, level: 3, pid: done.pid });
          note(m, unit, unit.name + ": Main process exited, code=exited, status=" + status + "/" + name, 5);
        }
        Object.assign(done, { ok: marks.includes("-"), status, name, step });
      };
      if (!user) {
        lose(217, "USER", ["Failed to determine user credentials: No such process", "Failed at step USER spawning " + command.split(/\s+/)[0] + ": No such process"]);
        break;
      }
      let [path] = command.split(/\s+/);
      if (!path.startsWith("/")) path = "/usr/bin/" + path;
      const why = program(m, user, path);
      if (why) {
        lose(203, "EXEC", ["Unable to locate executable '" + path + "': " + why, "Failed at step EXEC spawning " + path + ": " + why]);
        if (!done.ok) break;
        continue;
      }
      const env = Object.fromEntries(((unit.set.Service || {}).Environment || []).flatMap((line) => [...line.matchAll(/"?([A-Za-z_]\w*)=((?:[^"\s]|(?<=")[^"]*)*)"?/g)].map((hit) => [hit[1], hit[2]])));
      for (const file of list(unit, "Service", "EnvironmentFile")) for (const line of lines(m.files.text(file.replace(/^-/, "")))) if (/^\w+=/.test(line)) env[line.split("=")[0]] = line.slice(line.indexOf("=") + 1).replace(/^"(.*)"$/, "$1");
      const result = quiet(m, user, command, { cwd: first(unit, "Service", "WorkingDirectory", "/"), env, service: true });
      for (const line of lines(result.out + result.err)) m.log(path.split("/").pop(), line, { unit: unit.name, pid: done.pid });
      if (result.stayed) {
        done.stayed = true;
        return done;
      }
      if (result.status) {
        lose(result.status, result.status === 1 ? "FAILURE" : result.status === 2 ? "INVALIDARGUMENT" : "n/a", []);
        if (!done.ok) break;
      }
    }
    return done;
  }

  const JOB = (name) => "Job for " + name + " failed because the control process exited with error code.\nSee \"systemctl status " + name + "\" and \"journalctl -xeu " + name + "\" for details.";

  function start(m, name, { boot = false } = {}) {
    const unit = load(m, name);
    if (!unit) throw new Fail("Failed to start " + name + ": Unit " + name + " not found.", 5);
    if (unit.masked) throw new Fail("Failed to start " + name + ": Unit " + name + " is masked.");
    if (state(m, name).active === "active") return;
    for (const other of [...list(unit, "Unit", "Requires"), ...list(unit, "Unit", "Wants")]) {
      if (/\.(?:target|slice)$/.test(other)) continue;
      try {
        if (load(m, other)) start(m, other);
        else if (list(unit, "Unit", "Requires").includes(other)) throw new Fail("Failed to start " + name + ": Unit " + other + " not found.", 5);
      } catch (error) {
        if (!(error instanceof Fail) || list(unit, "Unit", "Requires").includes(other)) throw error;
      }
    }
    for (const other of list(unit, "Unit", "Conflicts")) if (state(m, other).active === "active") stop(m, other);
    const kind = name.split(".").pop();
    if (kind === "timer") {
      if (!unit.set.Timer) throw new Fail("Failed to start " + name + ": Unit " + name + " has a bad unit file setting.\nSee system logs and 'systemctl status " + name + "' for details.");
      const target = first(unit, "Timer", "Unit", name.replace(/timer$/, "service"));
      const bad = ((unit.set.Timer.OnCalendar || []).find((spec) => !calendar(spec)));
      if (bad || !load(m, target)) {
        if (bad) note(m, unit, unit.path + ":" + 5 + ": Failed to parse calendar specification, ignoring: " + bad, 4);
        throw new Fail("Failed to start " + name + ": Unit " + (bad ? name + " has a bad unit file setting" : target + " not found") + ".\nSee system logs and 'systemctl status " + name + "' for details.");
      }
      m.units.set(name, fresh(m, { sub: "waiting", last: state(m, name).last }));
      // One that should have run while the server was off runs now, if it's persistent.
      if (/^(?:yes|true|1|on)$/i.test(first(unit, "Timer", "Persistent")) && m.stamps.has(name) && (unit.set.Timer.OnCalendar || []).some((spec) => next(m, calendar(spec), m.stamps.get(name)) <= m.world.now)) fire(m, name, target);
      note(m, unit, "Started " + called(unit) + ".");
      return;
    }
    if (kind === "mount") {
      const at = first(unit, "Mount", "Where");
      if (m.files.mountAt(at)) return;
      try {
        if (!m.files.has(at)) m.files.put(at, "", { type: "d" });
        RHEL.mountOne(m, first(unit, "Mount", "What"), at, { type: first(unit, "Mount", "Type"), set: first(unit, "Mount", "Options") });
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        note(m, unit, "Failed to mount " + about(unit) + ".", 3);
        m.units.set(name, { active: "failed", sub: "failed", since: m.world.now, result: "exit-code" });
        throw new Fail("Job for " + name + " failed.\nSee \"systemctl status " + name + "\" and \"journalctl -xeu " + name + "\" for details.");
      }
      m.units.set(name, fresh(m, { sub: "mounted" }));
      return;
    }
    if (kind !== "service") {
      m.units.set(name, fresh(m, { sub: kind === "target" ? "active" : "listening" }));
      return;
    }
    const type = first(unit, "Service", "Type", (unit.set.Service || {}).ExecStart ? "simple" : "oneshot");
    const oneshot = type === "oneshot";
    const stays = /^(?:yes|true|1|on)$/i.test(first(unit, "Service", "RemainAfterExit"));
    const own = daemons.get(name);
    const builtin = own && unit.path.startsWith("/usr/lib/");
    const slow = /^(?:oneshot|notify|notify-reload|forking|dbus)$/.test(type);
    if (!builtin && !((unit.set.Service || {}).ExecStart || []).length) throw new Fail("Failed to start " + name + ": Unit " + name + " has a bad unit file setting.\nSee system logs and 'systemctl status " + name + "' for details.");
    note(m, unit, slow ? "Starting " + called(unit) + "..." : "Started " + called(unit) + ".");
    const failed = (extra) => {
      m.units.set(name, { active: "failed", sub: "failed", since: m.world.now, id: m.world.hex(32), result: "exit-code", ...extra });
      note(m, unit, unit.name + ": Failed with result 'exit-code'.", 4);
      if (type !== "simple" || builtin) note(m, unit, "Failed to start " + called(unit) + ".", 3);
      m.pathFailed = name;
      if (type === "simple" && !builtin) return;
      throw new Fail(JOB(name));
    };
    if (builtin) {
      const wrong = own.start && own.start(m);
      const command = first(unit, "Service", "ExecStart").replace(/^[-@!+:]*/, "").replace(/\s\$\{?\w+\}?/g, "");
      if (wrong) {
        m.nextPid += 2;
        for (const line of [wrong].flat()) m.log(command.split(" ")[0].split("/").pop(), line, { unit: name, level: 3, pid: m.nextPid });
        note(m, unit, unit.name + ": Main process exited, code=exited, status=1/FAILURE", 5);
        failed({ pid: m.nextPid, command, status: 1, name: "FAILURE" });
        return;
      }
      if (oneshot) {
        m.units.set(name, fresh(m, stays ? { sub: "exited", pid: (m.nextPid += 2), command, status: 0 } : { active: "inactive", sub: "dead", pid: m.nextPid, status: 0 }));
      } else {
        const who = first(unit, "Service", "User") || own.user;
        const user = (who && m.user(who)) || { name: "root", uid: 0 };
        const job = m.start({ user: user.name, uid: user.uid }, command, { daemon: true, unit: name, rss: own.rss || 6200 });
        const helpers = (own.helpers || []).map(([line, as]) => m.start({ user: as || "root", uid: as && m.user(as) ? m.user(as).uid : 0, pid: job.pid }, line, { daemon: true, unit: name }));
        m.units.set(name, fresh(m, { pid: job.pid, pids: [job.pid, ...helpers.map((one) => one.pid)], command }));
        if (own.says) for (const line of [own.says(m)].flat()) m.log(command.split(" ")[0].split("/").pop(), line, { unit: name });
      }
      if (slow) note(m, unit, (oneshot ? "Finished " : "Started ") + called(unit) + ".");
      return;
    }
    const before = execute(m, unit, "ExecStartPre");
    if (!before.ok) {
      failed({ pid: before.pid, command: before.command, status: before.status, name: before.name });
      return;
    }
    const ran = execute(m, unit, "ExecStart");
    if (!ran.ok) {
      failed({ pid: ran.pid, command: ran.command, status: ran.status, name: ran.name });
      return;
    }
    if (ran.stayed) {
      const user = m.user(first(unit, "Service", "User", "root"));
      const script = m.files.has(ran.command.split(" ")[0]) && /^#!/.test(m.files.text(ran.command.split(" ")[0]));
      const job = m.start({ user: user.name, uid: user.uid }, (script ? "/bin/bash " : "") + ran.command, { daemon: true, unit: name });
      m.units.set(name, fresh(m, { pid: job.pid, pids: [job.pid], command: ran.command }));
      if (oneshot) note(m, unit, "Started " + called(unit) + ".");
    } else {
      note(m, unit, unit.name + ": Deactivated successfully.");
      m.units.set(name, stays ? fresh(m, { sub: "exited", pid: ran.pid, command: ran.command, status: 0 }) : { active: "inactive", sub: "dead", since: m.world.now, pid: ran.pid, command: ran.command, status: 0 });
      if (oneshot) note(m, unit, "Finished " + called(unit) + ".");
    }
    execute(m, unit, "ExecStartPost");
    return boot;
  }

  function stop(m, name) {
    const unit = load(m, name);
    if (!unit) throw new Fail("Failed to stop " + name + ": Unit " + name + " not loaded.", 5);
    const now = state(m, name);
    if (name === "auditd.service") throw new Fail("Failed to stop auditd.service: Operation refused, unit auditd.service may be requested by dependency only (it is configured to refuse manual start/stop).\nSee system logs and 'systemctl status auditd.service' for details.", 4);
    if (now.active !== "active") return;
    if (name.endsWith(".mount")) {
      const found = m.files.mountAt(first(unit, "Mount", "Where"));
      if (found) RHEL.unmount(m, found);
    } else if (name.endsWith(".service")) {
      note(m, unit, "Stopping " + called(unit) + "...");
      const own = daemons.get(name);
      if (own && own.stop) own.stop(m);
      execute(m, unit, "ExecStop");
      for (const pid of now.pids || []) m.stop(pid);
      note(m, unit, unit.name + ": Deactivated successfully.");
    }
    m.units.set(name, { active: "inactive", sub: "dead", since: m.world.now, last: now.last });
    note(m, unit, "Stopped " + called(unit) + ".");
  }

  // What happens to a service when somebody ends its process.
  RHEL.ended = function (m, job, signal) {
    const name = job.unit;
    const unit = name && load(m, name);
    if (!unit) return;
    const now = state(m, name);
    if (now.pid !== job.pid) return;
    for (const pid of now.pids || []) m.stop(pid);
    const clean = signal === "TERM" || signal === "INT" || signal === "HUP";
    note(m, unit, unit.name + ": Main process exited, code=killed, status=" + { KILL: 9, TERM: 15, INT: 2, HUP: 1 }[signal] + "/" + signal, 5);
    const again = first(unit, "Service", "Restart", "no");
    m.units.set(name, clean ? { active: "inactive", sub: "dead", since: m.world.now } : { active: "failed", sub: "failed", since: m.world.now, result: "signal", pid: job.pid, command: now.command });
    if (!clean) note(m, unit, unit.name + ": Failed with result 'signal'.", 4);
    if (again === "always" || (again === "on-failure" && !clean)) {
      note(m, unit, unit.name + ": Scheduled restart job, restart counter is at 1.");
      m.units.set(name, { active: "inactive", sub: "dead" });
      start(m, name);
    }
  };

  // ---------------------------------------------------------------- Timers

  const WORDS = { minutely: "*-*-* *:*:00", hourly: "*-*-* *:00:00", daily: "*-*-* 00:00:00", weekly: "Mon *-*-* 00:00:00", monthly: "*-*-01 00:00:00", yearly: "*-01-01 00:00:00", annually: "*-01-01 00:00:00", quarterly: "*-01,04,07,10-01 00:00:00", semiannually: "*-01,07-01 00:00:00" };
  const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // Reads "Mon..Fri *-*-* 09:00", or gives nothing if systemd wouldn't take it.
  function calendar(text) {
    const words = (WORDS[text.toLowerCase()] || text).trim().split(/\s+/);
    const plan = { week: null, year: "*", month: "*", day: "*", hour: "0", minute: "0", second: "0" };
    let used = 0;
    if (/^[a-z]/i.test(words[0]) && words[0] !== "UTC") {
      plan.week = new Set();
      for (const one of words[used].split(",").filter(Boolean)) {
        const [a, b = a] = one.split("..").map((day) => WEEK.findIndex((name) => name.toLowerCase() === day.slice(0, 3).toLowerCase() && LONG[name].startsWith(day.toLowerCase())));
        if (a < 0 || b < 0) return null;
        for (let i = a; ; i = (i + 1) % 7) {
          plan.week.add(i);
          if (i === b) break;
        }
      }
      used += 1;
    }
    if (words[used] && /-/.test(words[used])) {
      const bits = words[used].split("-");
      if (bits.length === 2) bits.unshift("*");
      if (bits.length !== 3) return null;
      [plan.year, plan.month, plan.day] = bits;
      used += 1;
    }
    if (words[used] && words[used].includes(":")) {
      const bits = words[used].split(":");
      if (bits.length > 3) return null;
      [plan.hour, plan.minute, plan.second = "0"] = bits;
      used += 1;
    }
    if (words[used] === "UTC") used += 1;
    if (used !== words.length || !used) return null;
    const limits = { year: [1970, 2199], month: [1, 12], day: [1, 31], hour: [0, 23], minute: [0, 59], second: [0, 59] };
    for (const [name, [low, high]] of Object.entries(limits)) {
      const set = new Set();
      for (const one of plan[name].split(",")) {
        const [, a, b, step] = /^(\*|\d+)(?:\.\.(\d+))?(?:\/(\d+))?$/.exec(one) || [];
        if (a === undefined) return null;
        const from = a === "*" ? low : Number(a);
        const to = b ? Number(b) : a === "*" || step ? high : from;
        if (from < low || to > high) return null;
        for (let i = from; i <= to; i += Number(step || 1)) set.add(i);
      }
      plan[name + "s"] = set;
    }
    const pad = (value) => value.replace(/\b\d\b/g, "0$&");
    plan.normal = (plan.week ? shorten([...plan.week]) + " " : "") + plan.year + "-" + pad(plan.month) + "-" + pad(plan.day) + " " + [plan.hour, plan.minute, plan.second].map(pad).join(":");
    return plan;
  }
  const LONG = { Sun: "sunday", Mon: "monday", Tue: "tuesday", Wed: "wednesday", Thu: "thursday", Fri: "friday", Sat: "saturday" };
  function shorten(days) {
    const order = days.map((day) => (day + 6) % 7).sort((a, b) => a - b);
    const name = (day) => WEEK[(day + 1) % 7];
    const runs = [];
    for (const day of order) {
      const last = runs[runs.length - 1];
      if (last && last[1] === day - 1) last[1] = day;
      else runs.push([day, day]);
    }
    return runs.map(([a, b]) => (a === b ? name(a) : b - a === 1 ? name(a) + "," + name(b) : name(a) + ".." + name(b))).join(",");
  }

  // The next time a calendar entry comes round after a moment.
  function next(m, plan, after) {
    const zone = m.zone.minutes * MINUTE;
    let day = Math.floor((after + zone) / 86400000) * 86400000;
    for (let i = 0; i < 1900; i += 1, day += 86400000) {
      const d = new Date(day);
      if (!plan.years.has(d.getUTCFullYear()) || !plan.months.has(d.getUTCMonth() + 1) || !plan.days.has(d.getUTCDate()) || (plan.week && !plan.week.has(d.getUTCDay()))) continue;
      for (const h of plan.hours) for (const mi of plan.minutes) for (const s of plan.seconds) {
        const time = day + ((h * 60 + mi) * 60 + s) * 1000 - zone;
        if (time > after) return time;
      }
    }
    return Infinity;
  }

  // The time in words, such as "2h 46min".
  function gap(ms) {
    const s = Math.floor(Math.abs(ms) / 1000);
    if (s < 60) return s + "s";
    if (s < 3600) return Math.floor(s / 60) + "min" + (s < 600 && s % 60 ? " " + (s % 60) + "s" : "");
    if (s < 86400) return Math.floor(s / 3600) + "h" + (Math.floor(s / 60) % 60 && s < 6 * 3600 ? " " + (Math.floor(s / 60) % 60) + "min" : "");
    return plural(Math.floor(s / 86400), "day");
  }

  const span = (text) => [...text.matchAll(/(\d+)\s*([a-z]*)/gi)].reduce((sum, [, n, unit]) => sum + Number(n) * ({ "": 1000, s: 1000, sec: 1000, m: MINUTE, min: MINUTE, h: 60 * MINUTE, hr: 60 * MINUTE, hour: 60 * MINUTE, hours: 60 * MINUTE, d: 86400000, day: 86400000, days: 86400000, w: 604800000, minutes: MINUTE, minute: MINUTE }[unit.toLowerCase()] || 1000), 0);

  function due(m, name, unit, from) {
    const timer = unit.set.Timer || {};
    const now = state(m, name);
    const times = (timer.OnCalendar || []).map(calendar).filter(Boolean).map((plan) => next(m, plan, from));
    for (const text of timer.OnBootSec || []) times.push(m.booted + span(text) > from ? m.booted + span(text) : Infinity);
    for (const text of timer.OnActiveSec || []) times.push(now.since + span(text) > from ? now.since + span(text) : Infinity);
    for (const text of timer.OnUnitActiveSec || []) times.push(now.last ? Math.max(now.last + span(text), from + 1) : Infinity);
    return times.length ? Math.min(...times) : Infinity;
  }

  function fire(m, name, target) {
    const now = state(m, name);
    now.last = m.world.now;
    m.stamps.set(name, m.world.now);
    try {
      start(m, target);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
    }
  }

  // ---------------------------------------------------------------- systemctl

  const DOTS = { active: "●", inactive: "○", failed: "×", activating: "●" };
  const when = (m, time) => date(time, "%a %F %T %Z", m) + "; " + (gap(m.world.now - time) || "0s") + " ago";

  function showStatus(m, io, name, { count = 10 } = {}) {
    const unit = load(m, name);
    if (!unit) {
      io.err("Unit " + name + " could not be found.\n");
      return 4;
    }
    const now = state(m, name);
    if (!unit.masked && stale(m, unit)) io.err("Warning: The unit file, source configuration file or drop-ins of " + name + " changed on disk. Run 'systemctl daemon-reload' to reload units.\n");
    const label = (text, value) => io.out(text.padStart(11) + ": " + value + "\n");
    io.out(DOTS[now.active] + " " + called(unit) + "\n");
    const how = enabled(m, unit);
    label("Loaded", unit.masked ? "masked (Reason: Unit " + name + " is masked.)" : "loaded (" + unit.path + "; " + how + (how === "static" || how === "generated" ? "" : "; preset: " + preset(unit)) + ")");
    if (unit.drops.length) io.out("    Drop-In: " + unit.drops[0].split("/").slice(0, -1).join("/") + "\n             └─" + unit.drops.map((path) => path.split("/").pop()).join(", ") + "\n");
    label("Active", now.active + (now.active === "failed" ? " (Result: " + now.result + ")" : " (" + now.sub + ")") + (now.since && (now.active !== "inactive" || now.pid) ? " since " + when(m, now.since) : ""));
    if (now.id) label("Invocation", now.id);
    if (name.endsWith(".timer")) {
      const target = first(unit, "Timer", "Unit", name.replace(/timer$/, "service"));
      if (now.active === "active") {
        const at = due(m, name, unit, m.world.now);
        label("Trigger", at === Infinity ? "n/a" : date(at, "%a %F %T %Z", m) + "; " + gap(at - m.world.now) + " left");
      }
      label("Triggers", DOTS[state(m, target).active] + " " + target);
    }
    if (name.endsWith(".service")) {
      const timer = name.replace(/service$/, "timer");
      if (load(m, timer) && (m.units.has(timer))) label("TriggeredBy", DOTS[state(m, timer).active] + " " + timer);
      if (first(unit, "Unit", "Documentation")) label("Docs", first(unit, "Unit", "Documentation").split(" ")[0]);
      const word = now.command ? now.command.split(" ")[0].split("/").pop() : "";
      if (now.active === "failed" && now.status !== undefined) {
        label("Process", now.pid + " ExecStart=" + now.command + " (code=exited, status=" + now.status + "/" + now.name + ")");
        label("Main PID", now.pid + " (code=exited, status=" + now.status + "/" + now.name + ")");
      } else if (now.active === "failed") label("Main PID", now.pid + " (code=killed, signal=KILL)");
      else if (now.sub === "exited" || (now.active === "inactive" && now.pid)) {
        if (now.command) label("Process", now.pid + " ExecStart=" + now.command + " (code=exited, status=0/SUCCESS)");
        label("Main PID", now.pid + " (code=exited, status=0/SUCCESS)");
      } else if (now.active === "active") {
        const jobs = m.procs.filter((job) => (now.pids || []).includes(job.pid));
        label("Main PID", now.pid + " (" + word.slice(0, 15) + ")");
        label("Tasks", jobs.length + " (limit: 23136)");
        label("Memory", (jobs.reduce((sum, job) => sum + job.rss, 0) / 1024).toFixed(1) + "M");
        label("CPU", "48ms");
        io.out("     CGroup: /system.slice/" + name + "\n" + jobs.map((job, i) => "             " + (i === jobs.length - 1 ? "└─" : "├─") + job.pid + " " + job.command + "\n").join(""));
      }
    }
    if (name.endsWith(".mount")) {
      label("Where", first(unit, "Mount", "Where"));
      label("What", first(unit, "Mount", "What"));
    }
    const said = m.journal.filter((one) => one.unit === name && one.boot === m.bootId).slice(-count);
    if (said.length && count) io.out("\n" + said.map((one) => date(one.time, "%b %d %T", m) + " " + m.short + " " + one.tag + "[" + one.pid + "]: " + one.text + "\n").join(""));
    return now.active === "active" ? 0 : 3;
  }

  // Every unit with a file.
  function everyUnit(m) {
    const names = new Set();
    for (const place of PLACES) if (m.files.has(place, "d")) for (const [name, node] of m.files.get(ROOT, place).kids) if (/\.(?:service|timer|target|socket|mount|path)$/.test(name) && !node.kids && !/@\./.test(name)) names.add(name);
    names.delete("default.target");
    return [...names].sort(RHEL.byName);
  }

  const targetNow = (m) => { try { return m.files.get(ROOT, "/etc/systemd/system/default.target", false).target.split("/").pop(); } catch (error) { return "graphical.target"; } };

  add("systemctl", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-t --type --state -p --property -n --lines -s --signal --kill-whom -o --output -H -M --value-of");
    const [command = "list-units", ...rest] = opts.rest;
    const loud = opts.has("-q", "--quiet") ? { ...io, err: () => {}, out: () => {} } : io;
    const names = rest.map(full);
    const needRoot = (verb) => {
      if (sh.uid) throw new Fail("Failed to " + verb + " " + (names[0] || "") + ": Access denied" + (/^(?:start|stop|restart|reload)$/.test(verb) ? "\nSee system logs and 'systemctl status " + names[0] + "' for details." : ""), 4);
    };
    const eachUnit = function* (action) {
      let status = 0;
      for (const name of names) {
        try {
          yield* RHEL.finish(action(name));
        } catch (error) {
          if (!(error instanceof Fail)) throw error;
          io.err(error.message + "\n");
          status = error.status;
        }
      }
      return status;
    };
    if (opts.has("--failed")) opts.values["--state"] = "failed";
    if (["start", "stop", "restart", "reload", "try-restart", "reload-or-restart", "enable", "disable", "reenable", "mask", "unmask", "isolate", "is-active", "is-enabled", "is-failed", "cat", "edit", "kill", "set-default"].includes(command) && !rest.length) throw new Fail("Too few arguments.");
    switch (command) {
      case "status": {
        if (!names.length) {
          io.out("● " + m.short + "\n    State: " + ([...m.units.values()].some((one) => one.active === "failed") ? "degraded" : "running") + "\n    Units: " + m.units.size + " loaded (incl. loaded aliases)\n     Jobs: 0 queued\n   Failed: " + plural([...m.units.values()].filter((one) => one.active === "failed").length, "unit") + "\n    Since: " + when(m, m.booted) + "\n  systemd: 257-41.el10\n");
          return 0;
        }
        let status = 0;
        const count = opts.has("-n", "--lines") ? Number(opts.get("-n", "--lines")) : 10;
        names.forEach((name, i) => {
          if (i) io.out("\n");
          status = showStatus(m, io, name, { count }) || status;
        });
        return status;
      }
      case "start":
        needRoot("start");
        return yield* eachUnit((name) => { start(m, name); });
      case "stop":
        needRoot("stop");
        return yield* eachUnit((name) => { stop(m, name); });
      case "restart": case "try-restart": case "reload-or-restart":
        needRoot("restart");
        return yield* eachUnit((name) => {
          const unit = load(m, name);
          if (!unit) throw new Fail("Failed to restart " + name + ": Unit " + name + " not found.", 5);
          if (unit.masked) throw new Fail("Failed to restart " + name + ": Unit " + name + " is masked.");
          if (command === "try-restart" && state(m, name).active !== "active") return;
          if (stale(m, unit)) io.err("Warning: The unit file, source configuration file or drop-ins of " + name + " changed on disk. Run 'systemctl daemon-reload' to reload units.\n");
          stop(m, name);
          start(m, name);
        });
      case "reload":
        needRoot("reload");
        return yield* eachUnit((name) => {
          const unit = load(m, name);
          if (!unit) throw new Fail("Failed to reload " + name + ": Unit " + name + " not found.", 5);
          const own = daemons.get(name);
          if (!(unit.set.Service || {}).ExecReload && !(own && own.reload)) throw new Fail("Failed to reload " + name + ": Job type reload is not applicable for unit " + name + ".");
          if (state(m, name).active !== "active") throw new Fail(name + " is not active, cannot reload.");
          note(m, unit, "Reloading " + called(unit) + "...");
          if (own && own.reload) own.reload(m);
          note(m, unit, "Reloaded " + called(unit) + ".");
        });
      case "enable": case "disable": case "reenable":
        needRoot(command);
        return yield* eachUnit((name) => {
          if (command !== "enable") disable(m, loud, name);
          if (command !== "disable") enable(m, loud, name);
          if (opts.has("--now")) (command === "disable" ? stop : start)(m, name);
          else if (command === "disable" && state(m, name.replace(/service$/, "timer")).active === "active" && name.endsWith(".service") && load(m, name.replace(/service$/, "timer"))) io.err("Disabling '" + name + "', but its triggering units are still active:\n" + name.replace(/service$/, "timer") + "\n");
        });
      case "mask": case "unmask":
        needRoot(command);
        return yield* eachUnit((name) => {
          const path = "/etc/systemd/system/" + name;
          const found = locate(m, name);
          if (command === "mask") {
            if (found && found.masked) return;
            if (!found) io.err("Unit " + name + " does not exist, proceeding anyway.\n");
            if (m.files.has(path)) throw new Fail("Failed to mask unit: File '" + path + "' already exists.");
            m.files.put(path, "", { type: "l", mode: 0o777, target: "/dev/null" });
            loud.err("Created symlink '" + path + "' → '/dev/null'.\n");
            if (opts.has("--now") && state(m, name).active === "active") stop(m, name);
          } else if (found && found.masked) {
            m.files.remove(ROOT, path);
            loud.err("Removed '" + path + "'.\n");
          }
          m.loaded.delete(name);
        });
      case "is-active": case "is-failed": {
        const kinds = names.map((name) => state(m, name).active);
        if (!opts.has("-q", "--quiet")) io.out(kinds.map((kind) => kind + "\n").join(""));
        const wanted = command === "is-active" ? "active" : "failed";
        return kinds.includes(wanted) ? 0 : command === "is-active" ? (names.every((name) => !load(m, name)) ? 4 : 3) : 1;
      }
      case "is-enabled": {
        const kinds = names.map((name) => (load(m, name) ? enabled(m, load(m, name)) : "not-found"));
        if (!opts.has("-q", "--quiet")) io.out(kinds.map((kind) => kind + "\n").join(""));
        return kinds.some((kind) => /^(?:enabled|static|indirect|generated)$/.test(kind)) ? 0 : kinds.includes("not-found") ? 4 : 1;
      }
      case "daemon-reload":
        if (sh.uid) throw new Fail("Failed to reload daemon: Access denied");
        m.loaded.clear();
        m.reloaded = m.world.now;
        note(m, { name: "" }, "Reloading requested from client PID " + (m.nextPid + 1) + " ('systemctl')...");
        return 0;
      case "daemon-reexec":
        m.reloaded = m.world.now;
        return 0;
      case "reset-failed":
        for (const [name, one] of m.units) if (one.active === "failed" && (!names.length || names.includes(name))) m.units.delete(name);
        return 0;
      case "cat":
        return yield* eachUnit((name) => {
          const unit = load(m, name);
          if (!unit || !m.files.has(unit.path)) throw new Fail("No files found for " + name + ".");
          io.out("# " + unit.path + "\n" + m.files.text(unit.path) + unit.drops.map((path) => "\n# " + path + "\n" + m.files.text(path)).join("") + "\n");
        });
      case "edit": {
        needRoot("edit");
        const unit = load(m, names[0]);
        const whole = opts.has("--full");
        if (!unit && !opts.has("--force")) throw new Fail("No files found for " + names[0] + ".\nRun 'systemctl edit --force --full " + names[0] + "' to create a new unit.");
        const path = "/etc/systemd/system/" + names[0] + (whole ? "" : ".d/override.conf");
        // A drop-in opens between two comments. Only what's between them is kept, as systemd does it.
        const above = "### Editing " + path + "\n### Anything between here and the comment below will become the contents of the drop-in file\n\n";
        const below = "\n### Edits below this comment will be discarded\n";
        const had = m.files.text(path);
        const shown = !unit ? "" : "\n\n### " + unit.path + "\n" + m.files.text(unit.path).replace(/\n$/, "").split("\n").map((line) => "# " + line + "\n").join("");
        let text = yield whole || !unit ? { edit: path, text: had || (whole && unit ? m.files.text(unit.path) : "") } : { edit: path, text: above + (had || "\n") + below + shown, at: above.length + had.length };
        if (text === null && !whole) text = had;
        else if (text !== null && !whole && unit) text = text.split(/^### Edits below this comment will be discarded$/m)[0].replace(/^### (?:Editing|Anything between).*\n/gm, "").replace(/^\n+/, "");
        if (text === null || !text.trim()) {
          io.err(path + ": after editing, new contents are empty, not writing file.\n");
          return 0;
        }
        m.files.put(path, "").data = text.replace(/\n*$/, "\n");
        m.files.get(ROOT, path).time = m.world.now;
        m.loaded.clear();
        io.err("Successfully installed edited file '" + path + "'.\n");
        return 0;
      }
      case "show": {
        const unit = names[0] && load(m, names[0]);
        const now = state(m, names[0]);
        const all = { Id: names[0], Description: unit ? about(unit) : names[0], LoadState: unit ? (unit.masked ? "masked" : "loaded") : "not-found", ActiveState: now.active, SubState: now.sub, UnitFileState: unit ? enabled(m, unit) : "", FragmentPath: unit ? unit.path : "", MainPID: now.active === "active" && now.pid ? now.pid : 0, Restart: unit ? first(unit, "Service", "Restart", "no") : "no", User: unit ? first(unit, "Service", "User") : "", ExecMainStatus: now.status || 0, Result: now.result || "success" };
        const only = [...(opts.all["-p"] || []), ...(opts.all["--property"] || [])].flatMap((one) => one.split(","));
        for (const [key, value] of Object.entries(all)) if (!only.length || only.includes(key)) io.out((opts.has("--value") ? "" : key + "=") + value + "\n");
        return 0;
      }
      case "list-units": case "list-unit-files": {
        const kinds = (opts.get("-t", "--type") || "").split(",").filter(Boolean);
        const wanted = (opts.get("--state") || "").split(",").filter(Boolean);
        const okay = (name) => (!kinds.length || kinds.some((kind) => name.endsWith("." + kind))) && (!names.length || rest.some((word) => RHEL.glob(word.includes("*") || word.includes(".") ? word : word + ".service").test(name)));
        if (command === "list-unit-files") {
          const rows = everyUnit(m).filter(okay).map((name) => [name, enabled(m, load(m, name) || { name, set: {} }), load(m, name) && enabled(m, load(m, name)) === "static" ? "-" : preset({ name })]).filter((row) => !wanted.length || wanted.includes(row[1]));
          io.out(table([["UNIT FILE", "STATE", "PRESET"], ...rows]) + "\n" + rows.length + " unit files listed.\n");
          return 0;
        }
        const all = opts.has("-a", "--all");
        const shown = [...new Set([...m.units.keys(), ...(all ? everyUnit(m) : []), ...m.files.mounts.filter((one) => one.block).map((one) => escaped(one.path))])].filter(okay).map((name) => {
          const mounted = name.endsWith(".mount") && !m.units.has(name) && m.files.mounts.some((one) => escaped(one.path) === name);
          const now = mounted ? { active: "active", sub: "mounted" } : state(m, name);
          const unit = load(m, name);
          return [(now.active === "failed" ? "●" : " ") + " " + name, unit ? "loaded" : "not-found", now.active, now.sub, unit ? about(unit) : name];
        }).filter((row) => (wanted.length ? wanted.includes(row[2]) || wanted.includes(row[3]) : all || row[2] !== "inactive")).sort((a, b) => RHEL.byName(a[0].slice(2), b[0].slice(2)));
        io.out(table([["  UNIT", "LOAD", "ACTIVE", "SUB", "DESCRIPTION"], ...shown]));
        io.out((shown.length ? "\nLegend: LOAD   → Reflects whether the unit definition was properly loaded.\n        ACTIVE → The high-level unit activation state, i.e. generalization of SUB.\n        SUB    → The low-level unit activation state, values depend on unit type.\n" : "") + "\n" + shown.length + " loaded units listed." + (shown.length ? " Pass --all to see loaded but inactive units, too.\nTo show all installed unit files use 'systemctl list-unit-files'." : "") + "\n");
        return 0;
      }
      case "list-timers": {
        const rows = [...m.units].filter(([name, one]) => name.endsWith(".timer") && (one.active === "active" || opts.has("-a", "--all")) && (!names.length || rest.some((word) => name === word || name === word + ".timer"))).map(([name, one]) => {
          const unit = load(m, name);
          return { at: unit ? due(m, name, unit, m.world.now) : Infinity, name, one, target: unit ? first(unit, "Timer", "Unit", name.replace(/timer$/, "service")) : "" };
        }).sort((a, b) => a.at - b.at);
        const stamp = (time) => date(time, "%a %F %T %Z", m);
        io.out(table([["NEXT", "LEFT", "LAST", "PASSED", "UNIT", "ACTIVATES"], ...rows.map(({ at, name, one, target }) => [at === Infinity ? "-" : stamp(at), at === Infinity ? "-" : gap(at - m.world.now), one.last ? stamp(one.last) : "-", one.last ? gap(m.world.now - one.last) + " ago" : "-", name, target])], { right: [1] }) + "\n" + rows.length + " timers listed.\nPass --all to see loaded but inactive timers, too.\n");
        return 0;
      }
      case "list-dependencies": {
        const name = names.length ? (rest[0].includes(".") ? rest[0] : names[0]) : targetNow(m);
        const dir = "/etc/systemd/system/" + name + ".wants";
        const kids = m.files.has(dir, "d") ? [...m.files.get(ROOT, dir).kids.keys()].sort() : [];
        const unit = load(m, name);
        const deps = [...new Set([...(unit ? [...list(unit, "Unit", "Requires"), ...list(unit, "Unit", "Wants")] : []), ...kids])];
        io.out(name + "\n" + deps.map((one, i) => DOTS[one.endsWith(".target") ? "active" : state(m, one).active] + " " + (i === deps.length - 1 ? "└─" : "├─") + one + "\n").join(""));
        return 0;
      }
      case "kill": {
        needRoot("kill");
        const signal = (opts.get("-s", "--signal") || "TERM").replace(/^SIG/, "").replace(/^9$/, "KILL").replace(/^15$/, "TERM");
        return yield* eachUnit((name) => {
          const now = state(m, name);
          if (now.active !== "active") throw new Fail("Failed to kill unit " + name + ": Unit " + name + " not loaded.");
          RHEL.ended(m, m.procs.find((job) => job.pid === now.pid), signal);
        });
      }
      case "get-default":
        io.out(targetNow(m) + "\n");
        return 0;
      case "set-default": {
        needRoot("set default target");
        const name = rest[0].endsWith(".target") ? rest[0] : rest[0] + ".target";
        if (!load(m, name)) throw new Fail("Failed to set default target: Unit " + name + " does not exist");
        const path = "/etc/systemd/system/default.target";
        if (targetNow(m) !== name || !m.files.get(ROOT, "/etc/systemd/system").kids.has("default.target")) {
          if (m.files.get(ROOT, "/etc/systemd/system").kids.has("default.target")) {
            m.files.remove(ROOT, path);
            loud.err("Removed '" + path + "'.\n");
          }
          m.files.put(path, "", { type: "l", mode: 0o777, target: "/usr/lib/systemd/system/" + name });
          loud.err("Created symlink '" + path + "' → '/usr/lib/systemd/system/" + name + "'.\n");
        }
        return 0;
      }
      case "isolate": case "rescue": case "emergency": case "default": {
        needRoot("start");
        const name = command === "isolate" ? (rest[0].endsWith(".target") ? rest[0] : rest[0] + ".target") : command === "default" ? targetNow(m) : command + ".target";
        const unit = load(m, name);
        if (!unit) throw new Fail("Failed to start " + name + ": Unit " + name + " not found.", 5);
        if (!["multi-user.target", "graphical.target", "rescue.target", "emergency.target"].includes(name)) throw new Fail("Failed to start " + name + ": Operation refused, unit may not be isolated.\nSee system logs and 'systemctl status " + name + "' for details.", 4);
        if (m.trouble && command === "default") throw new Leave("exit", 0);
        yield* isolate(m, name, io);
        return 0;
      }
      case "reboot": case "poweroff": case "halt": case "soft-reboot":
        if (sh.uid && command !== "reboot") throw new Fail("Call to " + (command === "poweroff" ? "PowerOff" : "Halt") + " failed: Access denied");
        throw Object.assign(new Halt(m), { off: command !== "reboot" && command !== "soft-reboot" });
      default:
        throw new Fail("Unknown command verb '" + command + "'.");
    }
  }, systemd);

  // Moves to another target. Rescue and emergency stop nearly everything and ask for root's password.
  function* isolate(m, name, io) {
    m.target = name;
    if (name === "rescue.target" || name === "emergency.target") {
      for (const [one, now] of m.units) if (one.endsWith(".service") && now.active === "active" && !/^(?:systemd-|dbus|auditd)/.test(one)) stop(m, one);
      const mode = name.split(".")[0];
      m.units.set(name, fresh(m, { sub: "active" }));
      io.out("You are in " + mode + " mode. After logging in, type \"journalctl -xb\" to view\nsystem logs, \"systemctl reboot\" to reboot, or \"exit\"\nto continue bootup.\n");
      return;
    }
    bringUp(m, name);
  }

  // Starts everything a target wants.
  function bringUp(m, target) {
    const said = [];
    const seen = new Set();
    const go = (name) => {
      if (seen.has(name)) return;
      seen.add(name);
      if (name.endsWith(".target")) {
        m.units.set(name, fresh(m, { sub: "active" }));
        const base = { "graphical.target": ["multi-user.target"], "multi-user.target": ["basic.target", "timers.target", "network.target"], "rescue.target": [] }[name] || [];
        for (const one of base) go(one);
        for (const place of ["/usr/lib/systemd/system", "/etc/systemd/system"]) for (const kind of [".wants", ".requires"]) {
          const dir = place + "/" + name + kind;
          if (m.files.has(dir, "d")) for (const one of [...m.files.get(ROOT, dir).kids.keys()].sort((a, b) => order(a) - order(b) || RHEL.byName(a, b))) go(one);
        }
        said.push("[  OK  ] Reached target " + name + " - " + (load(m, name) ? about(load(m, name)) : name) + ".");
        return;
      }
      const unit = load(m, name);
      if (!unit || unit.masked) return;
      try {
        start(m, name, { boot: true });
        said.push("[  OK  ] Started " + called(unit) + ".");
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        said.push("[FAILED] Failed to start " + called(unit) + ".\nSee 'systemctl status " + name + "' for details.");
      }
    };
    go(target);
    return said;
  }
  const order = (name) => ["auditd.service", "rsyslog.service", "NetworkManager.service", "firewalld.service", "rpcbind.service", "nfs-server.service", "chronyd.service", "sshd.service"].indexOf(name) + 1 || 99;

  for (const [name, off] of [["reboot", false], ["poweroff", true], ["halt", true]]) add(name, (sh) => {
    if (sh.uid && off) throw new Fail("Call to PowerOff failed: Access denied");
    throw Object.assign(new Halt(sh.m), { off });
  }, { pkg: "systemd", where: "/usr/sbin" });
  add("shutdown", function (sh, args, io) {
    const opts = options(args);
    if (sh.uid) throw new Fail("Failed to set wall message, ignoring: Access denied\nCall to ScheduleShutdown failed: Access denied");
    const [time = "+1"] = opts.rest;
    if (opts.has("-c")) {
      sh.m.planned = 0;
      return;
    }
    const off = !opts.has("-r");
    if (time === "now" || time === "+0") throw Object.assign(new Halt(sh.m), { off });
    const at = /^\+\d+$/.test(time) ? sh.world.now + Number(time.slice(1)) * MINUTE : moment(sh.m, time);
    io.err((off ? "Shutdown" : "Reboot") + " scheduled for " + date(at, "%a %F %T %Z", sh.m) + ", use 'shutdown -c' to cancel.\n");
  }, { pkg: "systemd", where: "/usr/sbin" });
  add("init", function* (sh, args) {
    const to = args[0];
    if (to === "6" || to === "0") throw Object.assign(new Halt(sh.m), { off: to === "0" });
    yield* isolate(sh.m, { 1: "rescue.target", 3: "multi-user.target", 5: "graphical.target" }[to] || "multi-user.target", { out: sh.world.print });
  }, { pkg: "systemd", where: "/usr/sbin" });

  add("systemd-analyze", function (sh, args, io) {
    const { m } = sh;
    const [command, ...rest] = options(args, "--iterations").rest;
    if (command === "calendar") {
      for (const text of rest) {
        const plan = calendar(text);
        if (!plan) {
          io.err("Failed to parse calendar specification '" + text + "': Invalid argument\n");
          return 1;
        }
        let at = m.world.now;
        if (plan.normal !== text) io.out("  Original form: " + text + "\n");
        io.out("Normalized form: " + plan.normal + "\n");
        const count = Number(options(args, "--iterations").get("--iterations") || 1);
        for (let i = 0; i < count; i += 1) {
          at = next(m, plan, at);
          io.out((i ? "   Iteration #" + (i + 1) : "    Next elapse") + ": " + (at === Infinity ? "never" : date(at, "%a %F %T %Z", m)) + "\n" + (at === Infinity ? "" : "       From now: " + gap(at - m.world.now) + " left\n"));
          if (at === Infinity) break;
        }
      }
      return 0;
    }
    if (command === "verify") {
      for (const path of rest) {
        const text = m.files.read(sh, path);
        const set = parse(text);
        lines(text).forEach((line, i) => {
          if (line.trim() && !/^\s*[#;[]|=/.test(line)) io.err(sh.files.absolute(sh, path) + ":" + (i + 1) + ": Missing '=', ignoring line.\n");
        });
        const [command_] = ((set.Service || {}).ExecStart || [""])[0].replace(/^[-@+!:]+/, "").split(" ");
        if (command_ && !m.files.has(command_)) io.err(path.split("/").pop() + ": Command " + command_ + " is not executable: No such file or directory\n");
        for (const spec of (set.Timer || {}).OnCalendar || []) if (!calendar(spec)) io.err(sh.files.absolute(sh, path) + ": Failed to parse calendar specification, ignoring: " + spec + "\n");
      }
      return 0;
    }
    io.out("Startup finished in 1.204s (kernel) + 2.881s (initrd) + 9.337s (userspace) = 13.423s \nmulti-user.target reached after 9.320s in userspace.\n");
    return 0;
  }, systemd);

  // ---------------------------------------------------------------- at and cron

  const NAMES = { month: ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], day: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] };

  // The five time fields of a crontab line as sets. Throws the name of a bad one.
  function fields(text) {
    const words = { "@hourly": "0 * * * *", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@weekly": "0 0 * * 0", "@monthly": "0 0 1 * *", "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *" }[text] || text;
    const parts = words.split(/\s+/);
    const limits = [["minute", 0, 59], ["hour", 0, 23], ["day-of-month", 1, 31], ["month", 1, 12], ["day-of-week", 0, 7]];
    const sets = limits.map(([name, low, high], i) => {
      const set = new Set();
      for (const one of (parts[i] || "").toLowerCase().split(",")) {
        const [, a, b, step] = /^(\*|\w+)(?:-(\w+))?(?:\/(\d+))?$/.exec(one) || [];
        const n = (word) => (/^\d+$/.test(word) ? Number(word) : i === 3 ? NAMES.month.indexOf(word) + 1 || NaN : i === 4 && NAMES.day.includes(word) ? NAMES.day.indexOf(word) : NaN);
        const from = a === "*" ? low : n(a);
        const to = b ? n(b) : a === "*" || step ? high : from;
        if (!(from >= low && to <= high && from <= to) || step === "0") throw name;
        for (let at = from; at <= to; at += Number(step || 1)) set.add(i === 4 ? at % 7 : at);
      }
      return set;
    });
    return { sets, anyDay: parts[2][0] === "*", anyWeekday: parts[4][0] === "*" };
  }

  // The jobs in a crontab: [{ plan, user, command, boot }].
  function jobs(text, user) {
    const found = [];
    const env = {};
    lines(text).forEach((line, i) => {
      const clean = line.trim();
      if (!clean || clean[0] === "#") return;
      const set = /^(\w+)\s*=\s*(.*)$/.exec(clean);
      if (set) {
        env[set[1]] = set[2].replace(/^["'](.*)["']$/, "$1");
        return;
      }
      const [, time, rest] = /^(@\w+|(?:\S+\s+){4}\S+)\s+(.*)$/.exec(clean) || [];
      const fail = (name) => { throw Object.assign(new Error(name), { line: i + 1, field: name }); };
      if (!time) fail(/^@/.test(clean) ? "time specifier" : clean.split(/\s+/).length < 6 ? (/^[\d*]/.test(clean) ? "command" : "minute") : "minute");
      let who = user;
      let command = rest;
      if (!user) [, who, command] = /^(\S+)\s+(.*)$/.exec(rest) || fail("command");
      if (time === "@reboot") found.push({ boot: true, user: who, command, env: { ...env } });
      else {
        try {
          found.push({ plan: fields(time.replace(/\s+/g, " ")), user: who, command, env: { ...env } });
        } catch (name) {
          fail(name);
        }
      }
    });
    return found;
  }

  function matches(plan, d) {
    const [minute, hour, day, month, week] = plan.sets;
    if (!minute.has(d.getUTCMinutes()) || !hour.has(d.getUTCHours()) || !month.has(d.getUTCMonth() + 1)) return false;
    const a = day.has(d.getUTCDate());
    const b = week.has(d.getUTCDay());
    return plan.anyDay || plan.anyWeekday ? a && b : a || b;
  }

  function cronJobs(m) {
    const found = [];
    const take = (text, user) => {
      try {
        found.push(...jobs(text, user));
      } catch (error) {
        if (!error.line) throw error;
      }
    };
    if (m.files.has("/var/spool/cron", "d")) for (const [name, node] of m.files.get(ROOT, "/var/spool/cron").kids) take(node.data, name);
    take(m.files.text("/etc/crontab"), "");
    if (m.files.has("/etc/cron.d", "d")) for (const [name, node] of m.files.get(ROOT, "/etc/cron.d").kids) if (!/\.|~$/.test(name)) take(node.data, "");
    return found;
  }

  function runCron(m, job) {
    const user = m.user(job.user);
    if (!user) return;
    m.nextPid += 2;
    m.log("CROND", "(" + user.name + ") CMD (" + job.command + ")", { unit: "crond.service", pid: m.nextPid });
    // cron treats % as a new line, and what follows the first as input.
    const [command] = job.command.replace(/\\%/g, "\u0000").split("%");
    quiet(m, user, command.replace(/\u0000/g, "%"), { env: { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", SHELL: "/bin/sh", ...job.env } });
  }

  // May somebody use cron or at?
  function may(m, name, tool) {
    if (name === "root") return true;
    const listed = (path) => lines(m.files.text(path)).map((line) => line.trim()).includes(name);
    if (m.files.has("/etc/" + tool + ".allow")) return listed("/etc/" + tool + ".allow");
    return !listed("/etc/" + tool + ".deny");
  }

  add("crontab", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-u");
    const who = opts.get("-u") || sh.user;
    if (opts.has("-u") && sh.uid) throw Object.assign(new Fail("must be privileged to use -u"), {});
    if (!m.user(who)) {
      io.err("crontab:  user `" + who + "' unknown\n");
      return 1;
    }
    if (!may(m, sh.user, "cron")) {
      io.err("You (" + sh.user + ") are not allowed to use this program (crontab)\nSee crontab(1) for more information\n");
      return 1;
    }
    const path = "/var/spool/cron/" + who;
    if (opts.has("-l")) {
      if (!m.files.has(path)) {
        io.err("no crontab for " + who + "\n");
        return 1;
      }
      io.out(m.files.text(path));
      return 0;
    }
    if (opts.has("-r")) {
      if (!m.files.has(path)) {
        io.err("no crontab for " + who + "\n");
        return 1;
      }
      m.files.remove(ROOT, path);
      io.out("Backup of " + who + "'s previous crontab saved to " + (m.user(who).home) + "/.cache/crontab/crontab.bak\n");
      return 0;
    }
    const install = (text) => {
      try {
        jobs(text, who);
      } catch (error) {
        if (!error.line) throw error;
        io.err('"' + (opts.rest[0] || "/tmp/crontab.Xq2f1L") + '":' + error.line + ": bad " + error.field + "\n");
        return false;
      }
      if (text && !text.endsWith("\n")) text += "\n";
      m.files.put(path, "", { mode: 0o600, uid: m.user(who).uid, gid: m.user(who).gid }).data = text;
      m.log("crontab", "(" + sh.user + ") REPLACE (" + who + ")");
      return true;
    };
    if (opts.has("-e")) {
      const before = m.files.text(path);
      if (!before) io.err("no crontab for " + who + " - using an empty one\n");
      let text = before;
      for (;;) {
        const said = yield { edit: "/tmp/crontab.Xq2f1L", text };
        if (said === null || said === before) {
          io.err("crontab: no changes made to crontab\n");
          return 0;
        }
        text = said;
        if (install(text)) break;
        io.err("errors in crontab file, can't install.\n");
        if (!/^y/i.test((yield { ask: "Do you want to retry the same edit? (Y/N) " }) || "n")) return 1;
      }
      io.err((before ? "crontab: installing new crontab" : "crontab: installing new crontab") + "\n");
      return 0;
    }
    if (!opts.rest.length && !io.piped && io.in === "") throw new Fail("usage error: file name or - (for stdin) must be specified");
    if (!install(opts.rest[0] && opts.rest[0] !== "-" ? sh.files.read(sh, opts.rest[0]) : io.in)) {
      io.err("Invalid crontab file, can't install.\n");
      return 1;
    }
    return 0;
  }, { pkg: "cronie" });

  // "now + 5 minutes", "23:30", "4pm tomorrow" or "noon Friday" as a time.
  function whenAt(m, words) {
    const { now } = m.world;
    const zone = m.zone.minutes * MINUTE;
    let text = words.join(" ").toLowerCase().trim();
    const bad = () => { throw new Fail("Garbled time"); };
    let plus = 0;
    text = text.replace(/\s*\+\s*(\d+)\s*(min(?:ute)?s?|hours?|days?|weeks?)$/, (all, n, unit) => {
      plus = Number(n) * { m: MINUTE, h: 60 * MINUTE, d: 86400000, w: 604800000 }[unit[0]];
      return "";
    });
    if (text === "now") return now + plus;
    const local = Math.floor((now + zone) / 86400000) * 86400000;
    let day = null;
    let minutes = null;
    for (const word of text.split(/[\s,]+/).filter(Boolean)) {
      const clock = /^(\d\d?)(?::?(\d\d))?(am|pm)?$/.exec(word);
      const full_ = /^(\d{4})-(\d\d)-(\d\d)$/.exec(word);
      const slash = /^(\d\d?)\/(\d\d?)\/(\d\d(?:\d\d)?)$/.exec(word);
      if (full_) day = Date.UTC(full_[1], full_[2] - 1, full_[3]);
      else if (slash) day = Date.UTC(slash[3].length === 2 ? "20" + slash[3] : slash[3], slash[1] - 1, slash[2]);
      else if (clock && minutes === null) {
        let hour = Number(clock[1]);
        if (hour > 23 || Number(clock[2] || 0) > 59) throw new Fail("Problem in hours specification. Last token seen: " + word + "\nGarbled time");
        if (clock[3] === "pm" && hour < 12) hour += 12;
        if (clock[3] === "am" && hour === 12) hour = 0;
        minutes = hour * 60 + Number(clock[2] || 0);
      } else if (word === "noon") minutes = 720;
      else if (word === "midnight") minutes = 0;
      else if (word === "teatime") minutes = 960;
      else if (word === "today") day = local;
      else if (word === "tomorrow") day = local + 86400000;
      else if (word === "am" || word === "pm") minutes += word === "pm" && minutes < 720 ? 720 : 0;
      else if (word === "next" || word === "utc") continue;
      else {
        const n = Object.values(LONG).findIndex((name) => name === word || name.slice(0, 3) === word);
        if (n < 0) bad();
        day = local + ((n - new Date(local).getUTCDay() + 7) % 7 || 7) * 86400000;
      }
    }
    if (minutes === null) minutes = Math.floor(((now + zone) % 86400000) / MINUTE);
    let at = (day === null ? local : day) + minutes * MINUTE - zone;
    if (day === null && at <= now) at += 86400000;
    if (at + plus < now - MINUTE) throw new Fail("refusing to create job destined in the past");
    return at + plus;
  }

  const at = { pkg: "at" };
  const stampAt = (m, time) => date(Math.floor(time / MINUTE) * MINUTE, "%a %b %e %T %Y", m);
  function listAt(sh, io) {
    for (const job of sh.m.atJobs) if (!sh.uid || job.user === sh.user) io.out(job.id + "\t" + stampAt(sh.m, job.time) + " a " + job.user + "\n");
  }
  add("at", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-f -q -t -c -d -r");
    if (!may(m, sh.user, "at")) {
      io.err("You do not have permission to use at.\n");
      return 1;
    }
    if (opts.has("-l")) return listAt(sh, io);
    if (opts.has("-r", "-d")) return removeAt(sh, [opts.get("-r", "-d"), ...opts.rest], io);
    if (opts.has("-c")) {
      const job = m.atJobs.find((one) => String(one.id) === opts.get("-c"));
      if (!job) throw Object.assign(new Fail("Cannot find jobid " + opts.get("-c")), {});
      io.out("#!/bin/sh\n# atrun uid=" + m.user(job.user).uid + " gid=" + m.user(job.user).gid + "\n# mail " + job.user + " 0\numask 22\ncd " + job.cwd + " || {\n\t echo 'Execution directory inaccessible' >&2\n\t exit 1\n}\n" + job.text);
      return 0;
    }
    if (!opts.rest.length) {
      io.err("Garbled time\n");
      return 1;
    }
    let time;
    try {
      time = whenAt(m, opts.rest);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err((error.message.startsWith("refusing") ? "at: " : "") + error.message + "\n");
      return 1;
    }
    let text = "";
    if (opts.has("-f")) text = sh.files.read(sh, opts.get("-f"));
    else if (io.in || io.piped) text = io.in;
    else {
      io.err("warning: commands will be executed using /bin/sh\n");
      io.out("at " + stampAt(m, time) + "\n");
      for (;;) {
        const line = yield { ask: "at> ", end: true };
        if (line === null || line === "\u0004" || line === "^D" || line === "") {
          io.out("at> <EOT>\n");
          break;
        }
        text += line + "\n";
      }
    }
    if (!text.trim()) return 0;
    if (io.in || io.piped || opts.has("-f")) io.err("warning: commands will be executed using /bin/sh\n");
    m.atCount = (m.atCount || 0) + 1;
    m.atJobs.push({ id: m.atCount, time, text: text.replace(/\n*$/, "\n"), user: sh.user, cwd: sh.cwd });
    io.err("job " + m.atCount + " at " + stampAt(m, time) + "\n");
    if (!m.active("atd")) io.err("Can't open /run/atd.pid to signal atd. No atd running?\n");
    return 0;
  }, at);
  function removeAt(sh, ids, io) {
    let status = 0;
    for (const id of ids) {
      const i = sh.m.atJobs.findIndex((job) => String(job.id) === id && (!sh.uid || job.user === sh.user));
      if (i < 0) {
        io.err("Cannot find jobid " + id + "\n");
        status = 1;
      } else sh.m.atJobs.splice(i, 1);
    }
    return status;
  }
  add("atq", (sh, args, io) => listAt(sh, io), at);
  add("atrm", (sh, args, io) => removeAt(sh, args, io), at);

  // ---------------------------------------------------------------- Processes

  const SIGNALS = ["", "HUP", "INT", "QUIT", "ILL", "TRAP", "ABRT", "BUS", "FPE", "KILL", "USR1", "SEGV", "USR2", "PIPE", "ALRM", "TERM", "STKFLT", "CHLD", "CONT", "STOP", "TSTP", "TTIN", "TTOU", "URG", "XCPU", "XFSZ", "VTALRM", "PROF", "WINCH", "IO", "PWR", "SYS"];
  const signalOf = (text) => (/^\d+$/.test(text) ? SIGNALS[Number(text)] : SIGNALS.find((name) => name && name === text.toUpperCase().replace(/^SIG/, "")));

  function strike(m, job, signal) {
    if (["CONT", "WINCH", "URG", "CHLD", "USR1", "USR2"].includes(signal) || (signal === "HUP" && job.unit)) return;
    if (signal === "STOP" || signal === "TSTP") {
      job.stopped = true;
      job.cpu = 0;
      return;
    }
    if (job.pid === 1) return;
    m.stop(job.pid);
    if (job.unit) RHEL.ended(m, job, signal);
  }
  const mayStrike = (sh, job) => !sh.uid || sh.uid === job.uid;

  add("kill", function (sh, args, io) {
    const { m } = sh;
    if (args[0] === "-l" || args[0] === "-L") {
      if (args[1]) io.out((/^\d+$/.test(args[1]) ? SIGNALS[Number(args[1])] : SIGNALS.indexOf(signalOf(args[1]))) + "\n");
      else io.out(SIGNALS.slice(1).map((name, i) => String(i + 1).padStart(2) + ") SIG" + name + ((i + 1) % 5 ? "\t" : "\n")).join("") + "\n");
      return 0;
    }
    let signal = "TERM";
    const rest = [...args];
    if (rest[0] === "-s" || rest[0] === "-n") {
      signal = signalOf(rest[1]);
      rest.splice(0, 2);
    } else if (/^-[A-Za-z\d]/.test(rest[0] || "")) signal = signalOf(rest.shift().slice(1));
    if (!signal) throw new Fail(args[0].replace(/^-/, "") + ": invalid signal specification");
    if (!rest.length) throw new Fail("usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]", 2);
    let status = 0;
    for (const word of rest) {
      const job = word[0] === "%" ? m.jobs(sh)[Number(word.slice(1) || 1) - 1] : m.procs.find((one) => one.pid === Number(word));
      if (word[0] !== "%" && !/^\d+$/.test(word)) io.err(sh.label + "kill: " + word + ": arguments must be process or job IDs\n");
      else if (!job) io.err(sh.label + "kill: " + (word[0] === "%" ? word + ": no such job" : "(" + word + ") - No such process") + "\n");
      else if (!mayStrike(sh, job)) io.err(sh.label + "kill: (" + word + ") - Operation not permitted\n");
      else {
        strike(m, job, signal);
        continue;
      }
      status = 1;
    }
    return status;
  }, { builtin: true });

  const word = (job) => job.command.split(" ")[0].split("/").pop().replace(/^-/, "").replace(/:$/, "");
  const real = (job) => (word(job) === "bash" && /^\/bin\/bash \//.test(job.command) ? job.command.split(" ")[1].split("/").pop() : word(job)).slice(0, 15);
  function pick(sh, opts) {
    const who = opts.get("-u", "--euid", "-U");
    const test = opts.rest.length ? RHEL.pattern(opts.rest[0], { wide: true }) : null;
    return sh.m.procs.filter((job) => (!who || who.split(",").some((one) => job.user === one || String(job.uid) === one)) && (!test || (opts.has("-x") ? new RegExp("^(?:" + test.source + ")$") : test).test(opts.has("-f") ? job.command : real(job))));
  }
  add("pgrep", function (sh, args, io) {
    const opts = options(args, "-u -U --euid -d");
    const found = pick(sh, opts);
    if (opts.has("-c")) io.out(found.length + "\n");
    else io.out(found.map((job) => job.pid + (opts.has("-a") ? " " + job.command : opts.has("-l") ? " " + real(job) : "") + "\n").join(""));
    return found.length ? 0 : 1;
  }, { pkg: "procps-ng" });
  add("pkill", function (sh, args, io) {
    let signal = "TERM";
    const rest = args.filter((arg) => {
      const name = /^-(?:SIG)?([A-Z]{2,}|\d+)$/.exec(arg);
      if (name) signal = signalOf(name[1]);
      return !name;
    });
    const opts = options(rest, "-u -U --euid --signal");
    if (opts.has("--signal")) signal = signalOf(opts.get("--signal"));
    const found = pick(sh, opts);
    let hit = 0;
    for (const job of found) {
      if (!mayStrike(sh, job)) io.err("pkill: killing pid " + job.pid + " failed: Operation not permitted\n");
      else {
        strike(sh.m, job, signal);
        hit += 1;
      }
    }
    return hit ? 0 : 1;
  }, { pkg: "procps-ng" });
  add("killall", function (sh, args, io) {
    let signal = "TERM";
    const rest = args.filter((arg) => {
      const name = /^-(?:SIG)?([A-Z]{2,}|\d+)$/.exec(arg);
      if (name) signal = signalOf(name[1]);
      return !name;
    });
    let status = 0;
    for (const name of options(rest, "-u -s").rest) {
      const found = sh.m.procs.filter((job) => real(job) === name);
      if (!found.length) {
        io.err(name + ": no process found\n");
        status = 1;
      }
      for (const job of found) if (mayStrike(sh, job)) strike(sh.m, job, signal);
      else io.err(name + "(" + job.pid + "): Operation not permitted\n");
    }
    return status;
  }, { pkg: "psmisc" });

  // Everything `ps` and `top` can show about a process.
  const TOTAL = 3892280;
  function detail(m, job) {
    const spent = job.cpu ? Math.max(1, Math.floor((m.world.now - job.start) / 1000)) : 0;
    const clock = Math.floor(spent / 60) + ":" + String(spent % 60).padStart(2, "0");
    const old = m.world.now - job.start > 86400000;
    return { PID: job.pid, PPID: job.ppid, USER: job.user.length > 8 ? job.user.slice(0, 7) + "+" : job.user, UID: job.uid, "%CPU": job.cpu.toFixed(1), "%MEM": ((job.rss / TOTAL) * 100).toFixed(1), VSZ: 220000 + job.rss * 2, RSS: job.rss, TTY: job.tty, STAT: (job.stopped ? "T" : job.cpu ? "R" : "S") + (job.nice > 0 ? "N" : job.nice < 0 ? "<" : "") + (job.pid === 1 || job.unit ? "s" : ""), START: date(job.start, old ? "%b%d" : "%H:%M", m), TIME: clock, LONG: "00:" + String(Math.floor(spent / 60)).padStart(2, "0") + ":" + String(spent % 60).padStart(2, "0"), COMMAND: job.command, COMM: real(job), NI: job.nice, PRI: job.rt ? 40 + job.rt : 19 - job.nice, CLS: job.policy, RTPRIO: job.rt || "-", C: Math.round(job.cpu) };
  }
  add("ps", function (sh, args, io) {
    const { m } = sh;
    const bare = args.filter((arg) => /^[a-zA-Z]+$/.test(arg) && !/^-/.test(arg));
    const opts = options(args.filter((arg) => !bare.includes(arg) || args[args.indexOf(arg) - 1] === "-o" || /^-[upCoU]$/.test(args[args.indexOf(arg) - 1] || "")), "-o --format -p --pid -u --user -U -C --sort --ppid -L");
    const style = bare.find((arg) => !/^-[upCoU]$/.test(args[args.indexOf(arg) - 1] || "")) || "";
    let found = [...m.procs].sort((a, b) => a.pid - b.pid);
    m.nextPid += 1;
    found.push({ pid: m.nextPid, ppid: sh.pid || 1, user: sh.user, uid: sh.uid, command: "ps " + args.join(" "), nice: sh.nice || 0, cpu: 0, rss: 4100, tty: "pts/0", start: m.world.now, policy: "TS", rt: 0 });
    const only = opts.get("-p", "--pid");
    const who = opts.get("-u", "--user", "-U");
    if (only) found = found.filter((job) => only.split(",").includes(String(job.pid)));
    else if (opts.has("-C")) found = found.filter((job) => opts.get("-C").split(",").includes(real(job)));
    else if (who) found = found.filter((job) => job.user === who || String(job.uid) === who);
    else if (!opts.has("-e", "-A") && !/a|x/.test(style)) found = found.filter((job) => job.tty === "pts/0" && job.uid === sh.uid);
    const rows = found.map((job) => detail(m, job));
    const sort = opts.get("--sort");
    if (sort) {
      const down = sort[0] === "-";
      const key = { pcpu: "%CPU", cpu: "%CPU", "%cpu": "%CPU", pmem: "%MEM", mem: "%MEM", "%mem": "%MEM", rss: "RSS", pid: "PID", ni: "NI", nice: "NI", user: "USER" }[sort.replace(/^[-+]/, "").split(",")[0]] || "PID";
      rows.sort((a, b) => (Number.isNaN(Number(a[key])) ? RHEL.byName(a[key], b[key]) : a[key] - b[key]) * (down ? -1 : 1));
    }
    const heads = { pid: "PID", ppid: "PPID", user: "USER", uid: "UID", pcpu: "%CPU", "%cpu": "%CPU", cpu: "%CPU", pmem: "%MEM", "%mem": "%MEM", rss: "RSS", vsz: "VSZ", tty: "TT", stat: "STAT", s: "S", start: "STARTED", time: "TIME", etime: "ELAPSED", cmd: "CMD", args: "COMMAND", command: "COMMAND", comm: "COMMAND", ni: "NI", nice: "NI", pri: "PRI", cls: "CLS", class: "CLS", rtprio: "RTPRIO", label: "LABEL" };
    const from = { TT: "TTY", STARTED: "START", ELAPSED: "TIME", CMD: "COMMAND", S: "STAT" };
    let columns;
    if (opts.has("-o", "--format")) columns = [...(opts.all["-o"] || []), ...(opts.all["--format"] || [])].flatMap((one) => one.split(",")).map((one) => {
      const [name, title] = one.split("=");
      if (!heads[name.toLowerCase()]) throw new Fail("error: unknown user-defined format specifier \"" + name + '"\n\nUsage:\n ps [options]');
      return { title: title === undefined ? heads[name.toLowerCase()] : title, key: name.toLowerCase() === "comm" ? "COMM" : name.toLowerCase() === "time" ? "LONG" : from[heads[name.toLowerCase()]] || heads[name.toLowerCase()] };
    });
    else if (/u/.test(style)) columns = ["USER", "PID", "%CPU", "%MEM", "VSZ", "RSS", "TTY", "STAT", "START", "TIME", "COMMAND"].map((key) => ({ title: key, key }));
    else if (opts.has("-f")) columns = [["UID", "USER"], ["PID", "PID"], ["PPID", "PPID"], ["C", "C"], ["STIME", "START"], ["TTY", "TTY"], ["TIME", "LONG"], ["CMD", "COMMAND"]].map(([title, key]) => ({ title, key }));
    else if (opts.has("-l")) columns = [["S", "STAT"], ["UID", "UID"], ["PID", "PID"], ["PPID", "PPID"], ["C", "C"], ["PRI", "PRI"], ["NI", "NI"], ["TTY", "TTY"], ["TIME", "LONG"], ["CMD", "COMM"]].map(([title, key]) => ({ title, key }));
    else columns = [["PID", "PID"], ["TTY", "TTY"], /x|a/.test(style) ? ["STAT", "STAT"] : null, ["TIME", /x|a/.test(style) ? "TIME" : "LONG"], [/x|a/.test(style) ? "COMMAND" : "CMD", /x|a/.test(style) ? "COMMAND" : "COMM"]].filter(Boolean).map(([title, key]) => ({ title, key }));
    if (opts.has("-Z")) columns.unshift({ title: "LABEL", key: "LABEL" });
    for (const row of rows) row.LABEL = labelOf(m, m.procs.find((job) => job.pid === row.PID));
    const width = { PID: 7, PPID: 7, USER: 8, UID: 5, TTY: 8, NI: 3 };
    const right = columns.map((one, i) => (/^(?:PID|PPID|%CPU|%MEM|VSZ|RSS|NI|PRI|C|RTPRIO|LONG|TIME)$/.test(one.key) || (one.key === "UID") ? i : -1)).filter((i) => i >= 0);
    const bodies = rows.map((row) => columns.map((one, i) => { const text = String(row[one.key]); return width[one.key] ? (right.includes(i) ? text.padStart(width[one.key]) : text.padEnd(width[one.key])) : text; }));
    io.out(table([...(columns.every((one) => one.title === "") || opts.has("--no-headers", "--noheaders") ? [] : [columns.map((one) => one.title)]), ...bodies], { right }));
    return rows.length ? 0 : 1;
  }, { pkg: "procps-ng" });

  // The SELinux domain a process runs in.
  function labelOf(m, job) {
    if (!job || !job.unit) return !job || job.pid !== 1 ? "unconfined_u:unconfined_r:unconfined_t:s0-s0:c0.c1023" : "system_u:system_r:init_t:s0";
    const domain = { httpd: "httpd_t", nginx: "httpd_t", sshd: "sshd_t", crond: "crond_t", chronyd: "chronyd_t", firewalld: "firewalld_t", rsyslog: "syslogd_t", auditd: "auditd_t", NetworkManager: "NetworkManager_t", tuned: "tuned_t", mariadb: "mysqld_t", vsftpd: "ftpd_t", atd: "crond_t", autofs: "automount_t" }[job.unit.replace(".service", "")];
    return "system_u:system_r:" + (domain || "unconfined_service_t") + (/^(?:crond|sshd)_t$/.test(domain) ? ":s0-s0:c0.c1023" : ":s0");
  }

  add("top", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-n -d -p -u -o");
    const list_ = [...m.procs].filter((job) => (!opts.has("-u") || job.user === opts.get("-u")) && (!opts.has("-p") || opts.get("-p").split(",").includes(String(job.pid)))).sort((a, b) => (opts.get("-o") === "%MEM" ? b.rss - a.rss : b.cpu - a.cpu) || a.pid - b.pid);
    const busy = m.procs.filter((job) => job.cpu && !job.stopped);
    const load = Math.min(busy.length, 8);
    const idle = Math.max(0, 97 - busy.length * 50);
    io.out("top - " + date(m.world.now, "%T", m) + " up " + upFor(m) + ",  1 user,  load average: " + [load * 0.94 + 0.04, load * 0.6 + 0.03, load * 0.3 + 0.01].map((n) => n.toFixed(2)).join(", ") + "\nTasks: " + String(m.procs.length + 96).padStart(3) + " total,   " + (busy.length + 1) + " running, " + (m.procs.length + 95 - busy.length) + " sleeping,   0 stopped,   0 zombie\n%Cpu(s): " + (100 - idle - 1.2).toFixed(1).padStart(4) + " us,  1.2 sy,  0.0 ni, " + idle.toFixed(1) + " id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st \nMiB Mem :   3801.1 total,   2803.9 free,    418.3 used,    812.4 buff/cache     \nMiB Swap:   2048.0 total,   2048.0 free,      0.0 used.   3382.8 avail Mem \n\n    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n");
    for (const job of list_.slice(0, 14)) io.out(String(job.pid).padStart(7) + " " + (job.user.length > 8 ? job.user.slice(0, 7) + "+" : job.user).padEnd(8) + " " + (job.rt ? String(-1 - job.rt) : String(20 + job.nice)).padStart(3) + " " + String(job.nice).padStart(3) + " " + String(220000 + job.rss * 2).padStart(7) + " " + String(job.rss).padStart(6) + " " + String(Math.round(job.rss * 0.7)).padStart(6) + " " + (job.stopped ? "T" : job.cpu ? "R" : "S") + " " + job.cpu.toFixed(1).padStart(5) + " " + ((job.rss / TOTAL) * 100).toFixed(1).padStart(5) + " " + detail(m, job).TIME.padStart(6) + ".42 " + real(job) + "\n");
    if (!opts.has("-b")) m.world.note("top would keep updating until you press q. This one shows a single screen, then stops.");
  }, { pkg: "procps-ng" });

  const upFor = (m) => {
    const minutes = Math.max(1, Math.floor((m.world.now - m.booted) / MINUTE));
    return minutes < 60 ? minutes + " min" : minutes < 1440 ? Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0") : plural(Math.floor(minutes / 1440), "day");
  };
  add("uptime", (sh, args, io) => io.out(args[0] === "-s" ? date(sh.m.booted, "%F %T", sh.m) + "\n" : args[0] === "-p" ? "up " + plural(Math.max(1, Math.floor((sh.m.world.now - sh.m.booted) / MINUTE)), "minute") + "\n" : " " + date(sh.world.now, "%T", sh.m) + " up " + upFor(sh.m) + ",  1 user,  load average: " + (sh.m.procs.filter((job) => job.cpu).length * 0.94 + 0.04).toFixed(2) + ", 0.03, 0.01\n"), { pkg: "procps-ng" });

  add("nice", function* (sh, args, io) {
    let by = 10;
    const rest = [...args];
    if (rest[0] === "-n") by = Number(rest.splice(0, 2)[1]);
    else if (/^-n-?\d+$/.test(rest[0] || "")) by = Number(rest.shift().slice(2));
    else if (/^--adjustment=/.test(rest[0] || "")) by = Number(rest.shift().split("=")[1]);
    else if (/^--?\d+$/.test(rest[0] || "")) by = Number(rest.shift().slice(1));
    if (Number.isNaN(by)) throw new Fail("invalid adjustment ‘" + args[1] + "’", 125);
    const now = sh.nice || 0;
    if (!rest.length) {
      io.out(now + "\n");
      return 0;
    }
    if (by < 0 && sh.uid) {
      io.err("nice: cannot set niceness: Permission denied\n");
      by = 0;
    }
    sh.nice = Math.max(-20, Math.min(19, now + by));
    try {
      return yield* sh.call(rest, io);
    } finally {
      sh.nice = now;
    }
  });
  add("renice", function (sh, args, io) {
    const opts = options(args.map((arg, i) => (i === 0 && /^-\d+$/.test(arg) ? "\u0001" + arg : arg)), "-n --priority -u --user");
    let to = opts.get("-n", "--priority");
    const rest = [...opts.rest];
    if (to === undefined) to = rest.shift();
    to = Number(String(to).replace("\u0001", ""));
    const who = opts.get("-u", "--user");
    if (Number.isNaN(to) || (!rest.length && !who)) throw new Fail("not enough arguments");
    let status = 0;
    if (who) for (const job of sh.m.procs.filter((one) => one.user === who)) job.nice = to;
    if (who) io.out(sh.m.user(who).uid + " (user ID) old priority 0, new priority " + to + "\n");
    for (const id of rest) {
      const job = sh.m.procs.find((one) => String(one.pid) === id);
      if (!job) io.err("renice: failed to get priority for " + id + " (process ID): No such process\n");
      else if (sh.uid && (job.uid !== sh.uid || to < job.nice)) io.err("renice: failed to set priority for " + id + " (process ID): " + (job.uid === sh.uid ? "Permission denied" : "Operation not permitted") + "\n");
      else {
        const was = job.nice;
        job.nice = Math.max(-20, Math.min(19, to));
        io.out(id + " (process ID) old priority " + was + ", new priority " + job.nice + "\n");
        continue;
      }
      status = 1;
    }
    return status;
  }, { pkg: "util-linux" });
  const POLICY = { TS: "SCHED_OTHER", FF: "SCHED_FIFO", RR: "SCHED_RR", B: "SCHED_BATCH", IDL: "SCHED_IDLE" };
  add("chrt", function* (sh, args, io) {
    const opts = options(args, "", { stop: false });
    const kind = opts.has("-f", "--fifo") ? "FF" : opts.has("-b", "--batch") ? "B" : opts.has("-i", "--idle") ? "IDL" : opts.has("-o", "--other") ? "TS" : "RR";
    if (opts.has("-m", "--max")) {
      io.out("SCHED_OTHER min/max priority\t: 0/0\nSCHED_FIFO min/max priority\t: 1/99\nSCHED_RR min/max priority\t: 1/99\nSCHED_BATCH min/max priority\t: 0/0\nSCHED_IDLE min/max priority\t: 0/0\n");
      return 0;
    }
    const rest = [...opts.rest];
    if (opts.has("-p", "--pid")) {
      const id = rest.pop();
      const job = sh.m.procs.find((one) => String(one.pid) === id);
      if (!job) throw new Fail("failed to get pid " + id + "'s policy: No such process");
      if (!rest.length) {
        io.out("pid " + id + "'s current scheduling policy: " + POLICY[job.policy] + "\npid " + id + "'s current scheduling priority: " + job.rt + "\n");
        return 0;
      }
      if (sh.uid) throw new Fail("failed to set pid " + id + "'s policy: Operation not permitted");
      const n = Number(rest[0]);
      if ((kind === "FF" || kind === "RR") ? !(n >= 1 && n <= 99) : n !== 0) throw new Fail("unsupported priority value for the policy: " + rest[0] + ": see --max for valid range");
      Object.assign(job, { policy: kind, rt: n });
      return 0;
    }
    const n = Number(rest.shift());
    const count = sh.m.procs.length;
    const status = yield* sh.call(rest, io);
    for (const job of sh.m.procs.slice(count)) Object.assign(job, { policy: kind, rt: n });
    return status;
  }, { pkg: "util-linux" });

  // ---------------------------------------------------------------- Tuning

  const PROFILES = [["accelerator-performance", "Throughput performance based tuning with disabled higher latency STOP states"], ["aws", "Optimize for aws ec2 instances"], ["balanced", "General non-specialized tuned profile"], ["balanced-battery", "Balanced profile biased towards power savings changes for battery"], ["desktop", "Optimize for the desktop use-case"], ["hpc-compute", "Optimize for HPC compute workloads"], ["intel-sst", "Configure for Intel Speed Select Base Frequency"], ["latency-performance", "Optimize for deterministic performance at the cost of increased power consumption"], ["network-latency", "Optimize for deterministic performance at the cost of increased power consumption, focused on low latency network performance"], ["network-throughput", "Optimize for streaming network throughput, generally only necessary on older CPUs or 40G+ networks"], ["optimize-serial-console", "Optimize for serial console use."], ["powersave", "Optimize for low power consumption"], ["throughput-performance", "Broadly applicable tuning that provides excellent performance across a variety of common server workloads"], ["virtual-guest", "Optimize for running inside a virtual guest"], ["virtual-host", "Optimize for running KVM guests"]];
  const ACTIVE = "/etc/tuned/active_profile";
  add("tuned-adm", function (sh, args, io) {
    const { m } = sh;
    const [command, ...rest] = args;
    const now = m.files.text(ACTIVE).trim();
    const line = now ? "Current active profile: " + now + "\n" : "No current active profile.\n";
    const own = m.files.has("/etc/tuned/profiles", "d") ? [...m.files.get(ROOT, "/etc/tuned/profiles").kids.keys()].filter((name) => m.files.has("/etc/tuned/profiles/" + name + "/tuned.conf")).map((name) => [name, (/summary\s*=\s*(.*)/.exec(m.files.text("/etc/tuned/profiles/" + name + "/tuned.conf")) || [])[1] || ""]) : [];
    const all = [...PROFILES, ...own].sort((a, b) => RHEL.byName(a[0], b[0]));
    const down = () => {
      if (m.active("tuned")) return false;
      io.err("Cannot talk to TuneD daemon via DBus. Is TuneD daemon running?\n");
      return true;
    };
    switch (command) {
      case "active":
        if (!m.active("tuned")) io.err("It seems that tuned daemon is not running, preset profile is not activated.\nPreset profile: " + (now || "none") + "\n");
        else io.out(line);
        return 0;
      case "list": {
        down();
        io.out("Available profiles:\n" + all.map(([name, text]) => "- " + name.padEnd(27) + " - " + text + "\n").join("") + line);
        return 0;
      }
      case "recommend":
        io.out("virtual-guest\n");
        return 0;
      case "profile": case "profile_info": {
        if (sh.uid) throw Object.assign(new Fail("You are not authorized to do this"), {});
        const want = rest.join(" ") || "virtual-guest";
        const bad = want.split(" ").find((name) => !all.some(([one]) => one === name));
        if (bad) {
          io.err("Requested profile '" + bad + "' doesn't exist.\n");
          return 1;
        }
        if (down()) return 1;
        m.files.put(ACTIVE, "").data = want + "\n";
        m.files.put("/etc/tuned/profile_mode", "").data = "manual\n";
        return 0;
      }
      case "off":
        if (sh.uid) throw Object.assign(new Fail("You are not authorized to do this"), {});
        m.files.put(ACTIVE, "").data = "\n";
        return 0;
      case "verify":
        io.out(now ? "Verification succeeded, current system settings match the preset profile.\nSee TuneD log file ('/var/log/tuned/tuned.log') for details.\n" : "No current active profile.\n");
        return 0;
      default:
        throw new Fail("usage: tuned-adm [-h] [--version] [--debug] [--async] [--timeout TIMEOUT] [--loglevel LOGLEVEL] {list,active,off,profile,profile_info,recommend,verify,auto_profile,profile_mode} ...", 2);
    }
  }, { pkg: "tuned", where: "/usr/sbin" });

  // ---------------------------------------------------------------- The clock

  // The time servers in chrony's settings.
  function sources(m) {
    return lines(m.files.text("/etc/chrony.conf")).map((line) => /^\s*(server|pool|peer)\s+(\S+)/.exec(line)).filter(Boolean).flatMap(([, kind, name]) => {
      if (kind === "pool") return [1, 2, 3, 4].map((n) => ({ name: "ntp" + n + "." + name.replace(/^\d\./, ""), ok: true, stratum: 2 }));
      const server = m.world.machine(name);
      return [{ name, ok: server ? server.active("chronyd") || server.serves === "ntp" : Boolean((m.world.clocks || []).includes(name)), stratum: 3 }];
    });
  }
  const synced = (m) => m.active("chronyd") && (m.clock || []).some((one) => one.ok);

  add("chronyc", function (sh, args, io) {
    const { m } = sh;
    const [command] = args.filter((arg) => arg[0] !== "-");
    if (!m.active("chronyd")) {
      io.err("506 Cannot talk to daemon\n");
      return 1;
    }
    const all = m.clock || [];
    const best = all.find((one) => one.ok);
    if (command === "sources") {
      io.out("MS Name/IP address         Stratum Poll Reach LastRx Last sample               \n===============================================================================\n");
      const shown = (name) => (args.includes("-n") && (RHEL.resolve(m, name) || {}).address) || name;
      all.forEach((one, i) => io.out((one.ok ? "^" + (one === best ? "*" : "+") : "^?") + " " + shown(one.name).slice(0, 27).padEnd(27) + " " + (one.ok ? one.stratum : 0) + "   6   " + (one.ok ? "377" : "  0") + "   " + (one.ok ? String(21 + i * 9).padStart(3) : "  -") + "   " + (one.ok ? "+" + (112 + i * 37) + "us[ +" + (140 + i * 41) + "us] +/-   11ms" : "  +0ns[   +0ns] +/-    0ns") + "\n"));
      return 0;
    }
    if (command === "tracking") {
      io.out("Reference ID    : " + (best ? "AC19FE0A (" + best.name + ")" : "00000000 ()") + "\nStratum         : " + (best ? best.stratum + 1 : 0) + "\nRef time (UTC)  : " + (best ? new Date(m.world.now - 24000).toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+) (\S+).*/, "$1 $3 $2 $5 $4") : "Thu Jan 01 00:00:00 1970") + "\nSystem time     : 0.000021337 seconds fast of NTP time\nLast offset     : +0.000084027 seconds\nRMS offset      : 0.000301762 seconds\nFrequency       : 5.329 ppm slow\nLeap status     : " + (best ? "Normal" : "Not synchronised") + "\n");
      return 0;
    }
    if (command === "makestep") {
      io.out("200 OK\n");
      return 0;
    }
    io.err("Unrecognized command\n");
    return 1;
  }, { pkg: "chrony" });

  add("timedatectl", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-p --property");
    const [command = "status", value] = opts.rest;
    const root_ = () => {
      if (sh.uid) throw new Fail("Failed to " + command.replace("set-", "set ") + ": Access denied");
    };
    switch (command) {
      case "status": case "show": {
        const { name, minutes } = m.zone;
        const sign = (minutes < 0 ? "-" : "+") + String(Math.floor(Math.abs(minutes) / 60)).padStart(2, "0") + String(Math.abs(minutes) % 60).padStart(2, "0");
        if (command === "show") {
          const shown = ("Timezone=" + m.zoneName + "\nLocalRTC=no\nCanNTP=yes\nNTP=" + (m.active("chronyd") ? "yes" : "no") + "\nNTPSynchronized=" + (synced(m) ? "yes" : "no") + "\n");
          const only = opts.get("-p", "--property");
          io.out(shown.split("\n").filter((row) => row && (!only || only.split(",").includes(row.split("=")[0]))).map((row) => (opts.has("--value") ? row.slice(row.indexOf("=") + 1) : row) + "\n").join(""));
          return 0;
        }
        const utc = date(m.world.now, "%a %F %T");
        io.out("               Local time: " + date(m.world.now, "%a %F %T %Z", m) + "\n           Universal time: " + utc + " UTC\n                 RTC time: " + utc + "\n                Time zone: " + m.zoneName + " (" + name + ", " + sign + ")\nSystem clock synchronized: " + (synced(m) ? "yes" : "no") + "\n              NTP service: " + (m.active("chronyd") ? "active" : "inactive") + "\n          RTC in local TZ: no\n");
        return 0;
      }
      case "list-timezones":
        io.out(zones().join("\n") + "\n");
        return 0;
      case "set-timezone":
        root_();
        if (!value || !RHEL.isZone(value)) throw Object.assign(new Fail("Failed to set time zone: Invalid or not installed time zone '" + value + "'"), { bare: true });
        m.files.put("/etc/localtime", "", { type: "l", mode: 0o777, target: "../usr/share/zoneinfo/" + value });
        m.files.get(ROOT, "/etc", false).kids.get("localtime").target = "../usr/share/zoneinfo/" + value;
        return 0;
      case "set-ntp": {
        root_();
        const on = { true: true, yes: true, 1: true, on: true, false: false, no: false, 0: false, off: false }[value];
        if (on === undefined) throw new Fail("Failed to parse NTP setting: " + value);
        if (on) {
          enable(m, { err: () => {} }, "chronyd.service");
          start(m, "chronyd.service");
        } else {
          stop(m, "chronyd.service");
          disable(m, { err: () => {} }, "chronyd.service");
        }
        return 0;
      }
      case "set-time": {
        root_();
        if (m.active("chronyd")) throw new Fail("Failed to set time: Automatic time synchronization is enabled");
        m.world.now = moment(m, args.slice(1).join(" "));
        return 0;
      }
      default:
        throw new Fail("Unknown command verb '" + command + "'.");
    }
  }, systemd);
  function zones() {
    try {
      return [...Intl.supportedValuesOf("timeZone"), "UTC"].filter((name, i, all) => all.indexOf(name) === i).sort(RHEL.byName);
    } catch (error) {
      return ["America/New_York", "Asia/Tokyo", "Australia/Brisbane", "Australia/Sydney", "Europe/London", "UTC"];
    }
  }

  // ---------------------------------------------------------------- The bootloader

  const KERNEL = "6.12.0-295.el10.x86_64";
  const ENTRY = (m) => "/boot/loader/entries/" + m.files.text("/etc/machine-id").trim() + "-" + KERNEL + ".conf";
  // GRUB reads the entry from the boot partition itself, which isn't mounted while the server is starting.
  const optionsOf = (m) => {
    const node = ENTRY(m).split("/").slice(2).reduce((at, name) => at && at.kids && at.kids.get(name), m.own.boot.fs.volume.root);
    return (/^options (.*)$/m.exec(node ? node.data : "") || [])[1] || "";
  };
  const setOptions = (m, text) => {
    const node = m.files.get(ROOT, ENTRY(m));
    node.data = node.data.replace(/^options .*$/m, () => "options " + text);
    node.time = m.world.now;
  };
  add("grubby", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "--info --args --remove-args --update-kernel --set-default --set-default-index --add-kernel --remove-kernel");
    if (sh.uid) throw new Fail("Permission denied");
    if (opts.has("--default-kernel")) io.out("/boot/vmlinuz-" + KERNEL + "\n");
    if (opts.has("--default-index")) io.out("0\n");
    if (opts.has("--default-title")) io.out("Red Hat Enterprise Linux (" + KERNEL + ") 10.3 (Coughlan)\n");
    const which = opts.get("--info") || opts.get("--update-kernel");
    if (which && !["ALL", "DEFAULT", "0", "/boot/vmlinuz-" + KERNEL].includes(which)) throw Object.assign(new Fail("The param " + which + " is incorrect"), { bare: true });
    if (opts.has("--info")) {
      const [root_, ...rest] = optionsOf(m).split(" ");
      io.out("index=0\nkernel=\"/boot/vmlinuz-" + KERNEL + "\"\nargs=\"" + rest.join(" ") + "\"\nroot=\"" + root_.replace("root=", "") + "\"\ninitrd=\"/boot/initramfs-" + KERNEL + ".img $tuned_initrd\"\ntitle=\"Red Hat Enterprise Linux (" + KERNEL + ") 10.3 (Coughlan)\"\nid=\"" + ENTRY(m).split("/").pop().replace(/\.conf$/, "") + "\"\n");
    }
    if (opts.has("--update-kernel")) {
      let list_ = optionsOf(m).split(" ");
      const key = (one) => one.split("=")[0];
      for (const one of (opts.get("--remove-args") || "").split(" ").filter(Boolean)) list_ = list_.filter((old) => (one.includes("=") ? old !== one : key(old) !== one));
      for (const one of (opts.get("--args") || "").split(" ").filter(Boolean)) {
        const at_ = list_.findIndex((old) => key(old) === key(one));
        if (at_ >= 0 && one.includes("=")) list_[at_] = one;
        else if (at_ < 0) list_.push(one);
      }
      setOptions(m, list_.join(" "));
      // With ALL, the arguments for kernels installed later change too.
      if (which === "ALL") {
        const node = m.files.get(ROOT, "/etc/default/grub");
        node.data = node.data.replace(/^GRUB_CMDLINE_LINUX=.*$/m, () => 'GRUB_CMDLINE_LINUX="' + list_.filter((one) => !/^root=|^ro$|^\$/.test(one)).join(" ") + '"');
      }
    }
    return 0;
  }, { pkg: "grubby", where: "/usr/sbin" });
  add("grub2-mkconfig", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-o --output");
    if (sh.uid) throw new Fail("You must run this as root");
    const to = opts.get("-o", "--output");
    const seconds = (/^GRUB_TIMEOUT=["']?(\d+)/m.exec(m.files.text("/etc/default/grub")) || [])[1] || "5";
    const text = "#\n# DO NOT EDIT THIS FILE\n#\n# It is automatically generated by grub2-mkconfig using templates\n# from /etc/grub.d and settings from /etc/default/grub\n#\nset timeout=" + seconds + "\nblscfg\n";
    if (opts.has("--update-bls-cmdline")) {
      const line = (/^GRUB_CMDLINE_LINUX="?([^"\n]*)"?/m.exec(m.files.text("/etc/default/grub")) || [])[1] || "";
      setOptions(m, optionsOf(m).split(" ").slice(0, 2).join(" ") + " " + line);
    }
    if (!to) {
      io.out(text);
      return;
    }
    io.err("Generating grub configuration file ...\nAdding boot menu entry for UEFI Firmware Settings ...\ndone\n");
    sh.files.write(sh, to, text);
  }, { pkg: "grub2-tools", where: "/usr/sbin" });
  add("grub2-editenv", (sh, args, io) => io.out("saved_entry=" + ENTRY(sh.m).split("/").pop().replace(/\.conf$/, "") + "\nmenu_auto_hide=1\nboot_success=1\n"), { pkg: "grub2-tools" });

  // ---------------------------------------------------------------- Starting the server, on its own screen

  // What happens after a Halt: the server goes down, and comes back unless it was switched off. `away` is for one
  // reached over ssh, whose own screen nobody sees.
  function* restart({ machine: m, off }, io, { away = false, menu = false } = {}) {
    m.halt();
    if (off) {
      m.world.note(m.short + " is off.");
      return;
    }
    if (away) m.boot();
    else yield* powerOn(m, io, { menu });
  }

  // Everything from power on to the login prompt. With `menu`, it stops at the boot menu, where "e" edits the entry.
  function* powerOn(m, io, { menu = false } = {}) {
    let once = null;
    if (menu) {
      const text = () => "load_video\nset gfxpayload=keep\ninsmod gzio\nlinux ($root)/vmlinuz-" + KERNEL + " " + optionsOf(m) + "\ninitrd ($root)/initramfs-" + KERNEL + ".img\n";
      io.out("\n  Red Hat Enterprise Linux (" + KERNEL + ") 10.3 (Coughlan)\n  UEFI Firmware Settings\n\n  Use the up and down keys to change the selection.\n  Press 'e' to edit the selected item, or 'c' for a command prompt.\n\n");
      for (;;) {
        const key = ((yield { ask: "Type e to edit the first entry, or press Enter to start it: " }) || "").trim();
        if (key !== "e") break;
        const said = yield { edit: "the boot entry", text: text(), boot: true };
        if (said === null) continue;
        once = (/^\s*linux\s+\S+\s*(.*)$/m.exec(said.replace(/\\\n\s*/g, "")) || [])[1] || "";
        break;
      }
    }
    m.kernelArgs = once === null ? optionsOf(m) : once;
    if (/\brd\.break\b/.test(m.kernelArgs)) return yield* early(m, io);
    if (/\binit=\/(?:usr\/)?bin\/(?:ba)?sh\b/.test(m.kernelArgs)) return yield* onlyBash(m, io);
    io.out(m.boot().map((line) => line + "\n").join(""));
    const asked = (/\bsystemd\.unit=(\S+)/.exec(m.kernelArgs) || [])[1] || (/(?:^| )(?:single|s|1)(?: |$)/.test(m.kernelArgs) ? "rescue.target" : /\bemergency\b/.test(m.kernelArgs) ? "emergency.target" : "");
    if (m.trouble || asked === "rescue.target" || asked === "emergency.target" || ["rescue.target", "emergency.target"].includes(targetNow(m))) return yield* maintenance(m, io, m.trouble || asked === "emergency.target" ? "emergency" : "rescue");
    return null;
  }

  // Asks for root's password, then gives a root shell. Leaving it carries on starting up.
  function* maintenance(m, io, mode) {
    for (;;) {
      io.out("You are in " + mode + " mode. After logging in, type \"journalctl -xb\" to view\nsystem logs, \"systemctl reboot\" to reboot, or \"exit\"\nto continue bootup.\n");
      io.out("Give root password for maintenance\n");
      for (;;) {
        const said = yield { ask: "(or press Control-D to continue): ", secret: true };
        if (said === null || m.checkPassword("root", said) === "ok") {
          if (said === null) break;
          yield* RHEL.session(m, m.user("root"), { io });
          break;
        }
        io.out("Login incorrect\n\n");
      }
      m.trouble = null;
      const said = RHEL.mountAll(m);
      if (!m.trouble) {
        bringUp(m, targetNow(m) === mode + ".target" ? "multi-user.target" : targetNow(m));
        if (RHEL.netStart) RHEL.netStart(m);
        return null;
      }
      io.out(said.map((line) => line + "\n").join(""));
    }
  }

  // With rd.break, the server stops before its own disk is in charge: that's at /sysroot, and can only be read.
  function* early(m, io) {
    const mounts = [...m.files.mounts];
    const own = mounts[0];
    const memory = new RHEL.Volume("rootfs", { size: 0, mode: 0o755 });
    for (const name of ["usr", "bin", "sbin", "lib", "lib64", "etc"]) memory.root.kids.set(name, own.volume.root.kids.get(name));
    for (const name of ["sysroot", "proc", "sys", "dev", "run", "tmp"]) memory.root.kids.set(name, new RHEL.Node("d", { mode: 0o755 }));
    m.files.mounts = [{ path: "/", volume: memory, source: "none", options: "rw" }, { ...own, path: "/sysroot", options: own.options.replace(/^rw/, "ro") }];
    const was = { selinux: m.selinux, up: m.up };
    Object.assign(m, { selinux: "disabled", unlabelled: true, up: true, early: true });
    io.out("Generating \"/run/initramfs/rdsosreport.txt\"\n\nEntering emergency mode. Exit the shell to continue.\nType \"journalctl\" to view system logs.\nYou might want to save \"/run/initramfs/rdsosreport.txt\" to a USB stick or /boot\nafter mounting them and attach it to a bug report.\n\n\n");
    io.out("Press Enter for maintenance\n");
    yield { ask: "(or press Control-D to continue): " };
    const shell = new Shell(m, m.user("root"), { login: true });
    shell.cwd = "/";
    shell.sign = "sh-5.2# ";
    try {
      yield* RHEL.interactive(shell);
    } finally {
      const now = m.files.mounts.find((one) => one.path === "/sysroot");
      m.files.mounts = [own];
      if (now) own.volume.readonly = false;
      Object.assign(m, was, { unlabelled: false, early: false });
    }
    m.kernelArgs = m.kernelArgs.replace(/\s*\brd\.break\b/, "");
    io.out(m.boot().map((line) => line + "\n").join(""));
    return m.trouble ? yield* maintenance(m, io, "emergency") : null;
  }

  add("chroot", function* (sh, args, io) {
    const { m } = sh;
    const [dir, ...rest] = args;
    if (sh.uid) throw new Fail("cannot change root directory to '" + dir + "': Operation not permitted", 125);
    if (!dir || !sh.isDir(dir)) throw new Fail("cannot change root directory to '" + dir + "': No such file or directory", 125);
    const path = sh.files.absolute(sh, dir);
    const kept = m.files.mounts;
    const inner = kept.filter((one) => one.path === path || one.path.startsWith(path + "/")).map((one) => { const copy = { ...one, path: one.path.slice(path.length) || "/" }; copy.outer = one; return copy; });
    if (!inner.some((one) => one.path === "/")) inner.unshift({ ...m.files.mountOf(path), path: "/", volume: new RHEL.Volume("xfs", { root: sh.files.get(sh, dir) }) });
    m.files.mounts = inner;
    try {
      const shell = new Shell(m, m.user("root") || { name: "root", uid: 0, gid: 0, home: "/root" }, { login: true });
      shell.cwd = "/";
      shell.sign = "sh-5.2# ";
      if (rest.length) return yield* shell.call(rest, io);
      return yield* RHEL.interactive(shell);
    } finally {
      for (const one of inner) if (one.outer) one.outer.options = one.options;
      m.files.mounts = kept;
    }
  }, { where: "/usr/sbin" });

  // With init=/bin/bash, there is nothing running but a shell, and the disk can only be read.
  function* onlyBash(m, io) {
    const own = m.files.mounts[0];
    own.options = own.options.replace(/^rw/, "ro");
    const was = m.selinux;
    Object.assign(m, { up: true, selinux: "disabled", unlabelled: true, early: true });
    const shell = new Shell(m, m.user("root"), { login: true });
    shell.cwd = "/";
    shell.sign = "bash-5.2# ";
    try {
      yield* RHEL.interactive(shell);
    } catch (error) {
      if (!(error instanceof GoOn)) throw error;
    } finally {
      own.options = own.options.replace(/^ro/, "rw");
      Object.assign(m, { selinux: was, unlabelled: false, early: false });
    }
    m.kernelArgs = m.kernelArgs.replace(/\s*\binit=\S+/, "");
    io.out(m.boot().map((line) => line + "\n").join(""));
    return m.trouble ? yield* maintenance(m, io, "emergency") : null;
  }

  // `exec /sbin/init` from that shell carries on starting the server.
  class GoOn {}
  add(["systemd"], (sh) => {
    if (sh.m.early) throw new GoOn();
    throw new Fail("Trying to run as user instance, but $XDG_RUNTIME_DIR is not set.");
  }, { pkg: "systemd", where: "/usr/lib/systemd" });

  add("uname", function (sh, args, io) {
    const opts = options(args);
    const all = { "-s": "Linux", "-n": sh.m.hostname, "-r": KERNEL, "-v": "#1 SMP PREEMPT_DYNAMIC Thu Dec 10 11:50:22 UTC 2026", "-m": "x86_64", "-o": "GNU/Linux" };
    const wanted = opts.has("-a", "--all") ? Object.keys(all) : Object.keys(all).filter((flag) => opts.has(flag));
    io.out((wanted.length ? wanted : ["-s"]).map((flag) => all[flag]).join(" ") + "\n");
  });

  // ---------------------------------------------------------------- The services RHEL comes with

  // package: [unit, description, command, wanted by, extra settings]. The ones in PRESET are on from the start.
  const UNITS = {
    systemd: [["systemd-journald.service", "Journal Service", "/usr/lib/systemd/systemd-journald", ""], ["getty@tty1.service", "Getty on tty1", "/sbin/agetty -o '-- \\u' --noreset --noclear - linux", "getty.target"], ["systemd-tmpfiles-clean.service", "Cleanup of Temporary Directories", "/usr/bin/true", "", "Type=oneshot"], ["systemd-logind.service", "User Login Management", "/usr/lib/systemd/systemd-logind", ""]],
    cronie: [["crond.service", "Command Scheduler", "/usr/sbin/crond -n $CRONDARGS", "multi-user.target", "ExecReload=/bin/kill -URG $MAINPID\nKillMode=process\nRestart=on-failure\nRestartSec=30s"]],
    at: [["atd.service", "Deferred execution scheduler", "/usr/sbin/atd -f $OPTS", "multi-user.target"]],
    "openssh-server": [["sshd.service", "OpenSSH server daemon", "/usr/sbin/sshd -D $OPTIONS", "multi-user.target", "Type=notify\nExecReload=/bin/kill -HUP $MAINPID\nKillMode=process\nRestart=on-failure\nRestartSec=42s"]],
    firewalld: [["firewalld.service", "firewalld - dynamic firewall daemon", "/usr/sbin/firewalld --nofork --nopid $FIREWALLD_ARGS", "multi-user.target", "ExecReload=/bin/kill -HUP $MAINPID"]],
    chrony: [["chronyd.service", "NTP client/server", "/usr/sbin/chronyd -n $OPTIONS", "multi-user.target"]],
    tuned: [["tuned.service", "Dynamic System Tuning Daemon", "/usr/sbin/tuned -l -P", "multi-user.target"]],
    rsyslog: [["rsyslog.service", "System Logging Service", "/usr/sbin/rsyslogd -n $SYSLOGD_OPTIONS", "multi-user.target", "Type=notify"]],
    audit: [["auditd.service", "Security Audit Logging Service", "/usr/sbin/auditd", "multi-user.target", "", "RefuseManualStop=yes"]],
    NetworkManager: [["NetworkManager.service", "Network Manager", "/usr/sbin/NetworkManager --no-daemon", "multi-user.target", "Type=dbus\nExecReload=/usr/bin/busctl call org.freedesktop.NetworkManager\nRestart=on-failure"]],
    httpd: [["httpd.service", "The Apache HTTP Server", "/usr/sbin/httpd $OPTIONS -DFOREGROUND", "multi-user.target", "Type=notify\nExecReload=/usr/sbin/httpd $OPTIONS -k graceful"]],
    nginx: [["nginx.service", "The nginx HTTP and reverse proxy server", "/usr/sbin/nginx", "multi-user.target", "Type=forking\nExecReload=/usr/sbin/nginx -s reload"]],
    "mariadb-server": [["mariadb.service", "MariaDB 10.11 database server", "/usr/libexec/mariadbd --basedir=/usr $MYSQLD_OPTS", "multi-user.target", "Type=notify\nUser=mysql\nRestart=on-abort"]],
    vsftpd: [["vsftpd.service", "Vsftpd ftp daemon", "/usr/sbin/vsftpd /etc/vsftpd/vsftpd.conf", "multi-user.target", "Type=forking"]],
    autofs: [["autofs.service", "Automounts filesystems on demand", "/usr/sbin/automount $OPTIONS --foreground --dont-check-daemon", "multi-user.target", "Type=notify\nExecReload=/usr/bin/kill -HUP $MAINPID"]],
    rpcbind: [["rpcbind.service", "RPC Bind", "/usr/bin/rpcbind $RPCBIND_OPTIONS -w -f", "multi-user.target"]],
    "nfs-utils": [["nfs-server.service", "NFS server and services", "/usr/sbin/rpc.nfsd", "multi-user.target", "Type=oneshot\nRemainAfterExit=yes\nExecReload=/usr/sbin/exportfs -r"], ["nfs-client.target", "NFS client services", null, "multi-user.target"]],
    podman: [["podman.service", "Podman API Service", "/usr/bin/podman system service", ""]],
    logrotate: [["logrotate.service", "Rotate log files", "/usr/bin/true", "", "Type=oneshot"], ["logrotate.timer", "Daily rotation of log files", "OnCalendar=daily\nAccuracySec=1h\nPersistent=true", "timers.target"]],
    dnf: [["dnf-makecache.service", "dnf makecache", "/usr/bin/true", "", "Type=oneshot"], ["dnf-makecache.timer", "dnf makecache --timer", "OnBootSec=10min\nOnUnitActiveSec=1h", "timers.target"]],
  };
  const PRESET = new Set("crond.service atd.service sshd.service firewalld.service chronyd.service tuned.service rsyslog.service auditd.service NetworkManager.service nfs-client.target logrotate.timer dnf-makecache.timer getty@tty1.service systemd-tmpfiles-clean.timer".split(" "));
  const TARGETS = { "multi-user.target": "Multi-User System", "graphical.target": "Graphical Interface", "rescue.target": "Rescue Mode", "emergency.target": "Emergency Mode", "basic.target": "Basic System", "timers.target": "Timer Units", "network.target": "Network", "network-online.target": "Network is Online", "sockets.target": "Socket Units", "getty.target": "Login Prompts", "remote-fs.target": "Remote File Systems", "local-fs.target": "Local File Systems", "reboot.target": "System Reboot", "poweroff.target": "System Power Off", "halt.target": "System Halt", "sysinit.target": "System Initialization" };

  // The ports a web server's settings ask for, and where its pages are. `only` has the ports that listen on one
  // address, and `sites` the ports whose pages are somewhere else, because of a <VirtualHost>.
  function httpdConf(m) {
    const texts = [m.files.text("/etc/httpd/conf/httpd.conf")];
    if (m.files.has("/etc/httpd/conf.d", "d")) for (const [name, node] of [...m.files.get(ROOT, "/etc/httpd/conf.d").kids].sort()) if (name.endsWith(".conf")) texts.push(node.data);
    const text = texts.join("\n").replace(/^\s*#.*$/gm, "");
    const listens = [...text.matchAll(/^\s*Listen\s+(?:([\d.]+|\[.*\]):)?(\d+)/gim)];
    const ports = [...new Set(listens.map((hit) => Number(hit[2])))];
    const only = new Map(ports.flatMap((port) => {
      const mine = listens.filter((hit) => Number(hit[2]) === port);
      return mine.every((hit) => hit[1] && hit[1] !== "0.0.0.0") ? [[port, mine[0][1]]] : [];
    }));
    const root_ = (part) => ([...part.matchAll(/^\s*DocumentRoot\s+"?([^"\n]+?)"?\s*$/gim)].pop() || [])[1];
    const HOST = /<VirtualHost\s+[^>]*?:(\d+)\s*>([\s\S]*?)<\/VirtualHost>/gi;
    const sites = new Map([...text.matchAll(HOST)].reverse().map(([, port, part]) => [Number(port), root_(part)]).filter(([, where]) => where));
    const dir = root_(text.replace(HOST, "")) || "/var/www/html";
    const granted = [...text.matchAll(/<Directory\s+"?([^">]+?)\/?"?>([\s\S]*?)<\/Directory>/gi)].filter((hit) => /Require\s+all\s+granted/i.test(hit[2])).map((hit) => hit[1]);
    const open = [...text.matchAll(/^\s*<(\/?)(\w+)[^>]*>\s*$/gm)].reduce((stack, [, close, name]) => { if (close) stack.pop(); else stack.push(name); return stack; }, []);
    const bad = lines(texts[0]).findIndex((line) => line.trim() && !/^\s*(?:#|<|(?:ServerRoot|Listen|Include\w*|User|Group|ServerAdmin|ServerName|AllowOverride|Require|DocumentRoot|Options|DirectoryIndex|ErrorLog|LogLevel|LogFormat|CustomLog|ScriptAlias|TypesConfig|Add\w+|MIMEMagicFile|EnableSendfile|EnableMMAP|Alias|LoadModule|Order|Allow|Deny|Redirect|KeepAlive|Timeout)\b)/i.test(line));
    return { ports, only, sites, dir, granted, bad, open };
  }
  // `only` maps a port to the one address it listens on, if it doesn't listen on all of them.
  function listenOn(m, domain, ports, name, only = new Map()) {
    for (const port of ports) {
      const other = [...(m.listening || new Map())].find(([one, who]) => one === port && who !== name);
      if (other) return { port, why: "(98)Address already in use" };
      if (!RHEL.mayBind(m, domain, port)) return { port, why: "(13)Permission denied" };
    }
    for (const port of ports) {
      m.listening.set(port, name);
      if (only.has(port)) m.only.set(port, only.get(port));
      else m.only.delete(port);
    }
    return null;
  }
  const quietly = (m, name) => { for (const [port, who] of [...m.listening]) if (who === name) m.listening.delete(port); };

  daemon("httpd", {
    helpers: [["/usr/sbin/httpd -DFOREGROUND", "apache"], ["/usr/sbin/httpd -DFOREGROUND", "apache"]],
    says: (m) => "Server configured, listening on: port " + httpdConf(m).ports.join(", port "),
    start(m) {
      const { ports, only, dir, bad } = httpdConf(m);
      if (bad >= 0) return ["AH00526: Syntax error on line " + (bad + 1) + " of /etc/httpd/conf/httpd.conf:", "Invalid command '" + lines(m.files.text("/etc/httpd/conf/httpd.conf"))[bad].trim().split(/\s+/)[0] + "', perhaps misspelled or defined by a module not included in the server configuration"];
      if (!m.files.has(dir, "d")) return ["AH00526: Syntax error on line " + (lines(m.files.text("/etc/httpd/conf/httpd.conf")).findIndex((line) => /^\s*DocumentRoot/.test(line)) + 1) + " of /etc/httpd/conf/httpd.conf:", "DocumentRoot '" + dir + "' is not a directory, or is not readable"];
      const wrong = listenOn(m, "httpd_t", ports, "httpd", only);
      return wrong ? [wrong.why + ": AH00072: make_sock: could not bind to address [::]:" + wrong.port, wrong.why + ": AH00072: make_sock: could not bind to address 0.0.0.0:" + wrong.port, "no listening sockets available, shutting down", "AH00015: Unable to open logs"] : "";
    },
    stop: (m) => quietly(m, "httpd"),
    reload(m) {
      quietly(m, "httpd");
      const { ports, only } = httpdConf(m);
      listenOn(m, "httpd_t", ports, "httpd", only);
    },
  });
  daemon("nginx", {
    helpers: [["nginx: worker process", "nginx"]],
    start(m) {
      const ports = [...m.files.text("/etc/nginx/nginx.conf").replace(/^\s*#.*$/gm, "").matchAll(/^\s*listen\s+(?:\[::\]:)?(\d+)/gm)].map((hit) => Number(hit[1]));
      const wrong = listenOn(m, "httpd_t", [...new Set(ports)], "nginx");
      return wrong ? ["nginx: [emerg] bind() to 0.0.0.0:" + wrong.port + " failed (" + wrong.why.replace(/^\((\d+)\)(.*)$/, "$1: $2") + ")"] : "";
    },
    stop: (m) => quietly(m, "nginx"),
  });
  daemon("vsftpd", { start: (m) => (listenOn(m, "ftpd_t", [21], "vsftpd") ? ["could not bind listening IPv4 socket"] : ""), stop: (m) => quietly(m, "vsftpd") });
  daemon("mariadb", { rss: 98000, start: (m) => (listenOn(m, "mysqld_t", [3306], "mariadb") ? ["Can't start server: Bind on TCP/IP port. Got error: 98: Address already in use"] : ""), stop: (m) => quietly(m, "mariadb") });
  daemon("rpcbind", { start: (m) => { m.listening.set(111, "rpcbind"); }, stop: (m) => quietly(m, "rpcbind") });
  daemon("nfs-server", {
    start(m) {
      m.shared = RHEL.exportsOf(m).filter((one) => m.files.has(one.path));
      m.listening.set(2049, "nfs-server");
    },
    stop(m) {
      m.shared = [];
      quietly(m, "nfs-server");
    },
    reload(m) { m.shared = RHEL.exportsOf(m).filter((one) => m.files.has(one.path)); },
  });
  daemon("autofs", { start: (m) => { RHEL.autofsStart(m); }, stop: (m) => RHEL.autofsStop(m), reload(m) { RHEL.autofsStop(m); RHEL.autofsStart(m); } });
  daemon("chronyd", { user: "chrony", start: (m) => { m.clock = sources(m); }, stop: (m) => { m.clock = []; }, says: (m) => (synced(m) ? "Selected source " + m.clock.find((one) => one.ok).name : "chronyd version 4.9 starting") });
  daemon("rsyslog", { start: (m) => { m.rules = rules(m); }, says: () => '[origin software="rsyslogd" swVersion="8.2604.0-10.el10"] start' });
  daemon("systemd-journald", { start: (m) => { keeping(m); } });
  daemon("tuned", { rss: 38000, start(m) { if (!m.files.has(ACTIVE)) m.files.put(ACTIVE, "virtual-guest\n"); } });
  daemon("crond atd auditd systemd-logind getty@tty1 podman systemd-tmpfiles-clean logrotate dnf-makecache", {});

  const CHRONY = "# Use public servers from the pool.ntp.org project.\n# Please consider joining the pool (https://www.pool.ntp.org/join.html).\npool 2.rhel.pool.ntp.org iburst\n\n# Use NTP servers from DHCP.\nsourcedir /run/chrony-dhcp\n\n# Record the rate at which the system clock gains/losses time.\ndriftfile /var/lib/chrony/drift\n\n# Allow the system clock to be stepped in the first three updates\n# if its offset is larger than 1 second.\nmakestep 1.0 3\n\n# Enable kernel synchronization of the real-time clock (RTC).\nrtcsync\n\n# Specify file containing keys for NTP authentication.\n#keyfile /etc/chrony.keys\n\n# Save NTS keys and cookies.\nntsdumpdir /var/lib/chrony\n\n# Specify directory for log files.\nlogdir /var/log/chrony\n";
  const HTTPD = `# This is the main Apache HTTP server configuration file.
ServerRoot "/etc/httpd"

# Listen: Allows you to bind Apache to specific IP addresses and/or
# ports, instead of the default.
#Listen 12.34.56.78:80
Listen 80

Include conf.modules.d/*.conf

User apache
Group apache

ServerAdmin root@localhost
#ServerName www.example.com:80

<Directory />
    AllowOverride none
    Require all denied
</Directory>

# DocumentRoot: The directory out of which you will serve your
# documents.
DocumentRoot "/var/www/html"

# Relax access to content within /var/www.
<Directory "/var/www">
    AllowOverride None
    # Allow open access:
    Require all granted
</Directory>

# Further relax access to the default document root:
<Directory "/var/www/html">
    Options Indexes FollowSymLinks
    AllowOverride None
    Require all granted
</Directory>

<IfModule dir_module>
    DirectoryIndex index.html
</IfModule>

<Files ".ht*">
    Require all denied
</Files>

ErrorLog "logs/error_log"
LogLevel warn

AddDefaultCharset UTF-8
EnableSendfile on

# Load config files in the "/etc/httpd/conf.d" directory, if any.
IncludeOptional conf.d/*.conf
`;

  // The accounts some packages bring.
  const ACCOUNTS = { "httpd-filesystem": ["apache", 48, "Apache", "/usr/share/httpd"], "nginx-core": ["nginx", 984, "Nginx web server", "/var/lib/nginx"], "mariadb-server": ["mysql", 27, "MySQL Server", "/var/lib/mysql"], rpcbind: ["rpc", 32, "Rpcbind Daemon", "/var/lib/rpcbind"], "nfs-utils": ["rpcuser", 29, "RPC Service User", "/var/lib/nfs"] };

  RHEL.part({
    late: true,
    setup(m) {
      Object.assign(m, { journal: [], units: new Map(), loaded: new Map(), listening: new Map(), only: new Map(), stamps: new Map(), atJobs: [], reloaded: 0, bootId: m.world.hex(32), checked: m.world.now });
      const { files } = m;
      for (const path of ["/etc/systemd/system", "/etc/systemd/system/multi-user.target.wants", "/etc/systemd/system/timers.target.wants", "/var/spool/cron", "/etc/cron.d", "/etc/cron.daily", "/etc/cron.hourly", "/etc/cron.weekly", "/etc/cron.monthly", "/etc/rsyslog.d"]) files.put(path, "", { type: "d", mode: path === "/var/spool/cron" ? 0o700 : 0o755 });
      for (const [name, text] of Object.entries(TARGETS)) files.put("/usr/lib/systemd/system/" + name, "[Unit]\nDescription=" + text + "\n" + (/^(?:multi|graph|resc|emerg)/.test(name) ? "AllowIsolate=yes\n" : ""));
      files.put("/etc/systemd/system/default.target", "", { type: "l", mode: 0o777, target: "/usr/lib/systemd/system/multi-user.target" });
      files.put("/usr/lib/systemd/journald.conf", "#  This file is part of systemd.\n#\n# Use 'systemd-analyze cat-config systemd/journald.conf' to display the full config.\n#\n# See journald.conf(5) for details.\n\n[Journal]\n#Storage=auto\n#Compress=yes\n#Seal=yes\n#SystemMaxUse=\n#MaxRetentionSec=0\nAudit=\n");
      files.put("/etc/crontab", "SHELL=/bin/bash\nPATH=/sbin:/bin:/usr/sbin:/usr/bin\nMAILTO=root\n\n# For details see man 4 crontabs\n\n# Example of job definition:\n# .---------------- minute (0 - 59)\n# |  .------------- hour (0 - 23)\n# |  |  .---------- day of month (1 - 31)\n# |  |  |  .------- month (1 - 12) OR jan,feb,mar,apr ...\n# |  |  |  |  .---- day of week (0 - 6) (Sunday=0 or 7) OR sun,mon,tue,wed,thu,fri,sat\n# |  |  |  |  |\n# *  *  *  *  * user-name  command to be executed\n\n");
      files.put("/etc/rsyslog.conf", "# rsyslog configuration file\n\n# Include all config files in /etc/rsyslog.d/\ninclude(file=\"/etc/rsyslog.d/*.conf\" mode=\"optional\")\n\n#### RULES ####\n\n# Log anything (except mail) of level info or higher.\n# Don't log private authentication messages!\n*.info;mail.none;authpriv.none;cron.none action(type=\"omfile\" file=\"/var/log/messages\")\n\n# The authpriv file has restricted access.\nauthpriv.* action(type=\"omfile\" file=\"/var/log/secure\")\n\n# Log all the mail messages in one place.\nmail.* action(type=\"omfile\" file=\"/var/log/maillog\" sync=\"on\")\n\n# Log cron stuff\ncron.* action(type=\"omfile\" file=\"/var/log/cron\")\n\n# Everybody gets emergency messages\n*.emerg action(type=\"omusrmsg\" users=\"*\")\n\n# Save boot messages also to boot.log\nlocal7.* action(type=\"omfile\" file=\"/var/log/boot.log\")\n");
      for (const name of ["messages", "secure", "cron", "maillog", "boot.log"]) files.put("/var/log/" + name, "", { mode: 0o600 });
      files.put("/boot/vmlinuz-" + KERNEL, "", { mode: 0o755 }).bulk = 17 * 2 ** 20;
      files.put("/boot/initramfs-" + KERNEL + ".img", "", { mode: 0o600 }).bulk = 41 * 2 ** 20;
      const line = "resume=UUID=" + m.own.swap.fs.uuid + " rd.lvm.lv=rhel/root rd.lvm.lv=rhel/swap crashkernel=2G-64G:256M,64G-:512M rhgb quiet";
      files.put(ENTRY(m), "title Red Hat Enterprise Linux (" + KERNEL + ") 10.3 (Coughlan)\nversion " + KERNEL + "\nlinux /vmlinuz-" + KERNEL + "\ninitrd /initramfs-" + KERNEL + ".img $tuned_initrd\noptions root=/dev/mapper/rhel-root ro " + line + " $tuned_params\ngrub_users $grub_users\ngrub_arg --unrestricted\ngrub_class rhel\n");
      files.put("/etc/default/grub", 'GRUB_TIMEOUT=5\nGRUB_DISTRIBUTOR="$(sed \'s, release .*$,,g\' /etc/system-release)"\nGRUB_DEFAULT=saved\nGRUB_DISABLE_SUBMENU=true\nGRUB_TERMINAL_OUTPUT="console"\nGRUB_CMDLINE_LINUX="' + line + '"\nGRUB_DISABLE_RECOVERY="true"\nGRUB_ENABLE_BLSCFG=true\n');
      files.put("/boot/grub2/grub.cfg", "set timeout=5\nblscfg\n", { mode: 0o600 });
      m.kernelArgs = "root=/dev/mapper/rhel-root ro " + line;
      m.cmdline = () => "BOOT_IMAGE=(hd0,gpt2)/vmlinuz-" + KERNEL + " " + m.kernelArgs.replace(/ ?\$tuned_params/, "");
    },
    install(m, name) {
      const { files } = m;
      const account = ACCOUNTS[name];
      if (account && !m.user(account[0])) RHEL.makeUser(m, account[0], { uid: account[1], about: account[2], home: account[3], shell: "/sbin/nologin", system: true, makeHome: false });
      if (name === "systemd") {
        files.put("/usr/lib/systemd/system/systemd-tmpfiles-clean.timer", "[Unit]\nDescription=Daily Cleanup of Temporary Directories\n\n[Timer]\nOnBootSec=15min\nOnUnitActiveSec=1d\n");
        files.put("/usr/lib/systemd/system/timers.target.wants/systemd-tmpfiles-clean.timer", "", { type: "l", mode: 0o777, target: "../systemd-tmpfiles-clean.timer" });
        files.put("/usr/lib/systemd/system/basic.target.wants/systemd-journald.service", "", { type: "l", mode: 0o777, target: "../systemd-journald.service" });
        files.put("/usr/lib/systemd/system/multi-user.target.wants/systemd-logind.service", "", { type: "l", mode: 0o777, target: "../systemd-logind.service" });
      }
      for (const [unit, text, command, wanted, extra = "", more = ""] of UNITS[name] || []) {
        const kind = unit.split(".").pop();
        const body = kind === "timer" ? "[Timer]\n" + command + "\n" : kind === "target" ? "" : "[Service]\n" + (extra ? extra.split("\n").filter((line) => /^Type|^User/.test(line)).map((line) => line + "\n").join("") : "") + "ExecStart=" + command + "\n" + (extra ? extra.split("\n").filter((line) => line && !/^Type|^User/.test(line)).map((line) => line + "\n").join("") : "");
        files.put("/usr/lib/systemd/system/" + unit, "[Unit]\nDescription=" + text + "\n" + (more ? more + "\n" : "") + "\n" + body + (wanted ? "\n[Install]\nWantedBy=" + wanted + "\n" : ""));
        const binary = kind === "service" && command.split(" ")[0].replace(/^\/(s?bin)\//, "/usr/$1/");
        if (binary && !files.has(binary)) files.put(binary, "\u007fELF\n", { mode: 0o755 });
        if (PRESET.has(unit) && wanted) files.put("/etc/systemd/system/" + wanted + ".wants/" + unit, "", { type: "l", mode: 0o777, target: "/usr/lib/systemd/system/" + unit });
        m.loaded.delete(unit);
        // Services that come on by themselves start when they're installed, but only if the server is up.
      }
      if (name === "chrony") files.put("/etc/chrony.conf", CHRONY);
      if (name === "tuned") files.put(ACTIVE, "virtual-guest\n");
      if (name === "cronie") files.put("/etc/cron.deny", "");
      if (name === "at") files.put("/etc/at.deny", "");
      if (name === "crontabs") files.put("/etc/cron.d/0hourly", "# Run the hourly jobs\nSHELL=/bin/bash\nPATH=/sbin:/bin:/usr/sbin:/usr/bin\nMAILTO=root\n01 * * * * root run-parts /etc/cron.hourly\n");
      if (name === "httpd-core" || name === "httpd") {
        if (!files.has("/etc/httpd/conf/httpd.conf")) files.put("/etc/httpd/conf/httpd.conf", HTTPD);
        for (const path of ["/etc/httpd/conf.d", "/etc/httpd/conf.modules.d", "/var/www/html", "/var/www/cgi-bin"]) files.put(path, "", { type: "d" });
        files.put("/etc/httpd/conf.d/welcome.conf", "# This configuration file enables the default \"Welcome\" page if there\n# is no default index page present for the root URL.\n<LocationMatch \"^/+$\">\n    Options -Indexes\n    ErrorDocument 403 /.noindex.html\n</LocationMatch>\n");
        files.put("/var/log/httpd", "", { type: "d", mode: 0o700 });
        files.put("/var/log/httpd/access_log", "");
        files.put("/var/log/httpd/error_log", "");
      }
      if (name === "nginx-core") {
        files.put("/etc/nginx/nginx.conf", "user nginx;\nworker_processes auto;\nerror_log /var/log/nginx/error.log notice;\npid /run/nginx.pid;\n\nevents {\n    worker_connections 1024;\n}\n\nhttp {\n    include             /etc/nginx/mime.types;\n    default_type        application/octet-stream;\n    include /etc/nginx/conf.d/*.conf;\n\n    server {\n        listen       80;\n        listen       [::]:80;\n        server_name  _;\n        root         /usr/share/nginx/html;\n    }\n}\n");
        files.put("/usr/share/nginx/html/index.html", "<!DOCTYPE html>\n<title>Test Page for the HTTP Server</title>\n");
      }
      if (name === "vsftpd") files.put("/etc/vsftpd/vsftpd.conf", "anonymous_enable=NO\nlocal_enable=YES\nwrite_enable=YES\nlisten=NO\nlisten_ipv6=YES\n", { mode: 0o600 });
      if (m.settled) for (const [unit] of UNITS[name] || []) if (PRESET.has(unit) && unit.endsWith(".service") && name === "at") m.units.delete(unit);
    },
    uninstall(m, name) {
      for (const [unit] of UNITS[name] || []) {
        if (state(m, unit).active === "active") for (const pid of state(m, unit).pids || []) m.stop(pid);
        const own = daemons.get(unit);
        if (own && own.stop && state(m, unit).active === "active") own.stop(m);
        m.units.delete(unit);
        m.loaded.delete(unit);
        const io = { err: () => {} };
        if (load(m, unit)) disable(m, io, unit);
        if (m.files.has("/usr/lib/systemd/system/" + unit)) m.files.remove(ROOT, "/usr/lib/systemd/system/" + unit);
        m.loaded.delete(unit);
      }
    },
    boot(m) {
      if (m.settled) m.bootId = m.world.hex(32);
      m.loaded.clear();
      m.units.clear();
      m.listening.clear();
      m.reloaded = m.world.now;
      m.checked = m.world.now;
      const early_ = [];
      m.log("kernel", "Linux version " + KERNEL + " (mockbuild@x86-64-03.build.eng.rdu2.redhat.com) #1 SMP PREEMPT_DYNAMIC");
      m.log("kernel", "Command line: " + m.cmdline());
      m.log("kernel", "SELinux:  policy capability network_peer_controls=1");
      for (const block of m.disks.values()) m.log("kernel", "virtio_blk virtio" + [...m.disks.values()].indexOf(block) + ": [" + block.name + "] " + block.size / 512 + " 512-byte logical blocks");
      if (m.files.has("/.autorelabel")) early_.push(...RHEL.relabel(m));
      const asked = (/\bsystemd\.unit=(\S+)/.exec(m.kernelArgs) || [])[1] || targetNow(m);
      m.target = asked;
      const said = bringUp(m, ["rescue.target", "emergency.target"].includes(asked) ? "basic.target" : asked);
      note(m, { name: "" }, "Startup finished in 1.204s (kernel) + 2.881s (initrd) + 9.337s (userspace) = 13.423s.");
      for (const job of cronJobs(m)) if (job.boot && m.active("crond")) runCron(m, job);
      m.settled = true;
      return [...early_, ...said];
    },
    down(m) {
      if (m.units.size) for (const [name, now] of [...m.units]) if (now.active === "active" && name.endsWith(".service")) {
        const own = daemons.get(name);
        if (own && own.stop) own.stop(m);
      }
      note(m, { name: "" }, "Shutting down.");
      if (!m.kept) m.journal = [];
    },
    // As the clock moves on, whatever is due runs.
    tick(m) {
      const from = m.checked;
      m.checked = m.world.now;
      const kept = m.world.now;
      const zone = m.zone.minutes * MINUTE;
      const events = [];
      if (m.active("atd")) for (const job of m.atJobs.filter((one) => one.time <= kept)) {
        events.push([job.time, () => {
          m.atJobs.splice(m.atJobs.indexOf(job), 1);
          if (m.user(job.user)) quiet(m, m.user(job.user), job.text, { cwd: job.cwd });
        }]);
      }
      if (m.active("crond")) {
        const list_ = cronJobs(m).filter((job) => job.plan);
        let minute = Math.floor(from / MINUTE) + 1;
        // Only the last two days are looked at, however far the clock has moved.
        minute = Math.max(minute, Math.floor(kept / MINUTE) - 2880);
        for (; list_.length && minute * MINUTE <= kept; minute += 1) {
          const d = new Date(minute * MINUTE + zone);
          const time = minute * MINUTE;
          for (const job of list_) if (matches(job.plan, d) && !/^run-parts/.test(job.command)) events.push([time, () => runCron(m, job)]);
        }
      }
      for (const [name, now] of m.units) {
        if (!name.endsWith(".timer") || now.active !== "active") continue;
        const unit = load(m, name);
        if (!unit) continue;
        const target = first(unit, "Timer", "Unit", name.replace(/timer$/, "service"));
        let at_ = due(m, name, unit, from);
        for (let i = 0; at_ <= kept && i < 200; i += 1) {
          const time = at_;
          events.push([time, () => fire(m, name, target)]);
          now.last = time;
          at_ = due(m, name, unit, time);
        }
      }
      events.sort((a, b) => a[0] - b[0]);
      for (const [time, run] of events) {
        m.world.now = Math.max(time, from);
        run();
      }
      m.world.now = kept;
    },
  });

  Object.assign(RHEL, { everyUnit, quiet, Stay, powerOn, restart, bootOptions: optionsOf, startUnit: start, stopUnit: stop, loadUnit: load, unitEnabled: enabled, enableUnit: enable, disableUnit: disable, calendar, httpdConf, moment, cronFields: fields, targetNow, upFor });
})(typeof globalThis === "undefined" ? window : globalThis);
