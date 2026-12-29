// Users, groups, passwords and privileges for the simulated RHEL servers. Everything is kept in /etc/passwd,
// /etc/shadow, /etc/group and /etc/sudoers, as on a real server, so editing those files works too. The messages
// are copied from a real CentOS Stream 10 system.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, Shell, add, options, date, interactive, glob } = RHEL;

  const admin = { pkg: "shadow-utils", where: "/usr/sbin" };
  const DAY = 86400000;

  // ---- Changing the files

  const today = (m) => Math.floor(m.world.now / DAY);
  const save = (m, path, rows) => m.files.write(ROOT, path, rows.map((row) => row.join(":") + "\n").join(""));
  const shadow = (m, name) => m.lines("/etc/shadow").find(([one]) => one === name);

  // Changes the row for a name with `change(row)`.
  function edit(m, path, name, change) {
    const rows = m.lines(path);
    const row = rows.find(([one]) => one === name);
    if (row) change(row);
    save(m, path, rows);
  }
  const drop = (m, path, name) => save(m, path, m.lines(path).filter(([one]) => one !== name));
  const append = (m, path, row) => m.files.write(ROOT, path, row.join(":") + "\n", true);

  function mustBeRoot(sh, name, path = "/etc/passwd") {
    if (sh.uid) throw new Fail("Permission denied.\n" + name + ": cannot lock " + path + "; try again later.");
  }

  function nextId(m, list, system) {
    const taken = new Set(list);
    if (system) {
      for (let id = 999; id > 200; id -= 1) if (!taken.has(id)) return id;
    }
    const most = Math.max(999, ...list.filter((id) => id >= 1000 && id < 60000));
    return most + 1;
  }

  // Days since 1970 from YYYY-MM-DD, or a number of days. -1 or nothing turns it off.
  function day(text, name) {
    if (text === "" || text === "-1") return "";
    if (/^\d+$/.test(text)) return text;
    const time = /^\d{4}-\d\d-\d\d$/.test(text) ? Date.parse(text + "T00:00:00Z") : NaN;
    if (Number.isNaN(time)) throw new Fail("invalid date '" + text + "'" + (name === "chage" ? "" : ""), 3);
    return String(Math.floor(time / DAY));
  }

  const groupsNamed = (m, text) => text.split(",").filter(Boolean).map((name) => {
    const group = m.group(name);
    if (!group) throw new Fail("group '" + name + "' does not exist", 6);
    return group.name;
  });

  function join(m, user, groups) {
    for (const name of groups) edit(m, "/etc/group", name, (row) => { row[3] = [...new Set([...(row[3] || "").split(",").filter(Boolean), user])].join(","); });
  }
  function leave(m, user, keep = []) {
    const rows = m.lines("/etc/group");
    for (const row of rows) if (!keep.includes(row[0])) row[3] = (row[3] || "").split(",").filter((one) => one && one !== user).join(",");
    save(m, "/etc/group", rows);
  }

  // Makes a user, for useradd and for setting up a lab. Gives anything it warns about.
  function makeUser(m, name, { uid, group, groups = [], about = "", home, shell = "/bin/bash", system = false, makeHome = !system, password, expires = "", inactive = "" } = {}) {
    const said = [];
    const id = uid === undefined ? nextId(m, m.users.map((user) => user.uid), system) : uid;
    let gid;
    if (group === undefined) {
      gid = m.group(id) || m.allGroups.some((one) => one.gid === id) ? nextId(m, m.allGroups.map((one) => one.gid), system) : id;
      append(m, "/etc/group", [name, "x", gid, ""]);
      append(m, "/etc/gshadow", [name, "!", "", ""]);
    } else {
      ({ gid } = m.group(group));
    }
    const place = home || "/home/" + name;
    append(m, "/etc/passwd", [name, "x", id, gid, about, place, shell]);
    append(m, "/etc/shadow", [name, password ? m.hash(password) : system ? "!*" : "!", today(m), system ? "" : 0, system ? "" : 99999, system ? "" : 7, inactive, expires, ""]);
    join(m, name, groups);
    if (makeHome) {
      if (m.files.has(place)) {
        said.push("useradd: warning: the home directory " + place + " already exists.\nuseradd: Not copying any file from skel directory into it.\n");
      } else {
        const mode = parseInt((/^HOME_MODE\s+(\d+)/m.exec(m.files.text("/etc/login.defs")) || [])[1] || "700", 8);
        const node = m.files.put(place, "", { type: "d", mode, uid: id, gid });
        for (const [file, from] of m.files.get(ROOT, "/etc/skel").kids) {
          const copy = RHEL.clone(from, (one) => Object.assign(one, { uid: id, gid }));
          node.kids.set(file, copy);
          if (RHEL.labels) RHEL.labels.restore(m, place + "/" + file);
        }
      }
      if (!m.files.has("/var/spool/mail/" + name)) m.files.put("/var/spool/mail/" + name, "", { mode: 0o660, uid: id, gid: 12 });
    }
    return said;
  }

  // ---------------------------------------------------------------- Users

  add("useradd adduser", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-u --uid -g --gid -G --groups -c --comment -d --home-dir --home -s --shell -e --expiredate -f --inactive -k --skel -p --password -K -b --base-dir");
    if (opts.has("-D", "--defaults")) {
      const now = m.files.text("/etc/default/useradd");
      if (opts.has("-s", "-b", "-e", "-f", "-g")) {
        mustBeRoot(sh, "useradd");
        const names = { "-s": "SHELL", "-b": "HOME", "-e": "EXPIRE", "-f": "INACTIVE", "-g": "GROUP" };
        m.files.write(ROOT, "/etc/default/useradd", Object.entries(names).reduce((text, [flag, name]) => (opts.has(flag) ? text.replace(new RegExp("^" + name + "=.*$", "m"), name + "=" + opts.get(flag)) : text), now));
        return 0;
      }
      const value = (name) => (new RegExp("^" + name + "=(.*)$", "m").exec(now) || [])[1] || "";
      io.out("GROUP=" + value("GROUP") + "\nGROUPS=\nHOME=" + value("HOME") + "\nINACTIVE=" + value("INACTIVE") + "\nEXPIRE=" + value("EXPIRE") + "\nSHELL=" + value("SHELL") + "\nSKEL=/etc/skel\nUSRSKEL=/usr/etc/skel\nCREATE_MAIL_SPOOL=yes\nLOG_INIT=yes\n");
      return 0;
    }
    const [name] = opts.rest;
    if (!name) throw new Fail("Usage: useradd [options] LOGIN", 2);
    mustBeRoot(sh, "useradd");
    if (!/^[a-z_][a-z0-9_.-]*\$?$/i.test(name)) throw new Fail("invalid user name '" + name + "'", 3);
    if (m.user(name) && m.users.some((user) => user.name === name)) throw new Fail("user '" + name + "' already exists", 9);
    const group = opts.get("-g", "--gid");
    if (group !== undefined && !m.group(group)) throw new Fail("group '" + group + "' does not exist", 6);
    const own = !opts.has("-N", "--no-user-group") && group === undefined;
    if (own && m.allGroups.some((one) => one.name === name)) throw new Fail("group " + name + " exists - if you want to add this user to that group, use the -g option.", 9);
    const uid = opts.get("-u", "--uid");
    if (uid !== undefined && !/^\d+$/.test(uid)) throw new Fail("invalid user ID '" + uid + "'", 3);
    if (uid !== undefined && !opts.has("-o") && m.users.some((user) => user.uid === Number(uid))) throw new Fail("UID " + uid + " is not unique", 4);
    const groups = groupsNamed(m, opts.get("-G", "--groups") || "");
    const shell = opts.get("-s", "--shell") || (/^SHELL=(.*)$/m.exec(m.files.text("/etc/default/useradd")) || [])[1] || "/bin/bash";
    if (shell && !/\/nologin$|\/(?:ba)?sh$/.test(shell) && !m.files.has(shell)) io.err("useradd: Warning: missing or non-executable shell '" + shell + "'\n");
    const system = opts.has("-r", "--system");
    const said = makeUser(m, name, { uid: uid === undefined ? undefined : Number(uid), group: own ? undefined : group || "users", groups, about: opts.get("-c", "--comment") || "", home: opts.get("-d", "--home-dir", "--home"), shell, system, makeHome: opts.has("-M", "--no-create-home") ? false : system ? opts.has("-m", "--create-home") : true, expires: opts.has("-e", "--expiredate") ? day(opts.get("-e", "--expiredate")) : "", inactive: opts.get("-f", "--inactive") || "" });
    if (opts.has("-p", "--password")) edit(m, "/etc/shadow", name, (row) => { row[1] = opts.get("-p", "--password"); });
    said.forEach((text) => io.err(text));
    m.log("useradd", "new user: name=" + name + ", UID=" + m.user(name).uid + ", GID=" + m.user(name).gid + ", home=" + m.user(name).home + ", shell=" + shell);
    return 0;
  }, admin);

  add("usermod", function (sh, args) {
    const { m } = sh;
    const opts = options(args, "-u --uid -g --gid -G --groups -c --comment -d --home -s --shell -l --login -e --expiredate -f --inactive -p --password");
    const [name] = opts.rest;
    if (!name || opts.rest.length > 1) throw new Fail("Usage: usermod [options] LOGIN", 2);
    mustBeRoot(sh, "usermod");
    const user = m.users.find((one) => one.name === name);
    if (!user) throw new Fail("user '" + name + "' does not exist", 6);
    if (opts.has("-a", "--append") && !opts.has("-G", "--groups")) throw new Fail("-a flag is only allowed with the -G flag", 2);
    const row = (change) => edit(m, "/etc/passwd", name, change);
    if (opts.has("-G", "--groups")) {
      const groups = groupsNamed(m, opts.get("-G", "--groups"));
      if (opts.has("-r", "--remove")) leave(m, name, m.allGroups.map((group) => group.name).filter((one) => !groups.includes(one)));
      else {
        if (!opts.has("-a", "--append")) leave(m, name, groups);
        join(m, name, groups);
      }
    }
    if (opts.has("-g", "--gid")) {
      const group = m.group(opts.get("-g", "--gid"));
      if (!group) throw new Fail("group '" + opts.get("-g", "--gid") + "' does not exist", 6);
      row((one) => { one[3] = group.gid; });
    }
    if (opts.has("-u", "--uid")) {
      const uid = Number(opts.get("-u", "--uid"));
      if (m.users.some((one) => one.uid === uid && one.name !== name)) throw new Fail("UID '" + uid + "' already exists", 4);
      row((one) => { one[2] = uid; });
      if (m.files.has(user.home)) m.files.walk(ROOT, user.home, (path, node) => { if (node.uid === user.uid) node.uid = uid; });
    }
    if (opts.has("-c", "--comment")) row((one) => { one[4] = opts.get("-c", "--comment"); });
    if (opts.has("-s", "--shell")) row((one) => { one[6] = opts.get("-s", "--shell"); });
    if (opts.has("-d", "--home")) {
      const to = opts.get("-d", "--home");
      row((one) => { one[5] = to; });
      if (opts.has("-m", "--move-home") && m.files.has(user.home) && !m.files.has(to)) {
        const from = m.files.find(ROOT, user.home);
        const target = m.files.find(ROOT, to);
        from.parent.kids.delete(from.name);
        target.parent.kids.set(target.name, from.node);
      }
    }
    if (opts.has("-e", "--expiredate")) edit(m, "/etc/shadow", name, (one) => { one[7] = day(opts.get("-e", "--expiredate")); });
    if (opts.has("-f", "--inactive")) edit(m, "/etc/shadow", name, (one) => { one[6] = opts.get("-f", "--inactive"); });
    if (opts.has("-p", "--password")) edit(m, "/etc/shadow", name, (one) => { one[1] = opts.get("-p", "--password"); });
    if (opts.has("-L", "--lock")) edit(m, "/etc/shadow", name, (one) => { if (one[1][0] !== "!") one[1] = "!" + one[1]; });
    if (opts.has("-U", "--unlock")) {
      if (shadow(m, name)[1] === "!") throw new Fail("unlocking the user's password would result in a passwordless account.\nYou should set a password with usermod -p to unlock this user's password.", 1);
      edit(m, "/etc/shadow", name, (one) => { one[1] = one[1].replace(/^!/, ""); });
    }
    if (opts.has("-l", "--login")) {
      const to = opts.get("-l", "--login");
      if (m.users.some((one) => one.name === to)) throw new Fail("user '" + to + "' already exists", 9);
      const rows = m.lines("/etc/group");
      for (const one of rows) one[3] = (one[3] || "").split(",").map((who) => (who === name ? to : who)).join(",");
      save(m, "/etc/group", rows);
      edit(m, "/etc/shadow", name, (one) => { one[0] = to; });
      row((one) => { one[0] = to; });
    }
    return 0;
  }, admin);

  add("userdel", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args);
    const [name] = opts.rest;
    if (!name) throw new Fail("Usage: userdel [options] LOGIN", 2);
    mustBeRoot(sh, "userdel");
    const user = m.users.find((one) => one.name === name);
    if (!user) throw new Fail("user '" + name + "' does not exist", 6);
    const running = m.procs.find((job) => job.uid === user.uid);
    if (running) {
      const said = "user " + name + " is currently used by process " + running.pid;
      if (!opts.has("-f", "--force")) throw new Fail(said, 8);
      io.err("userdel: " + said + "\n");
    }
    drop(m, "/etc/passwd", name);
    drop(m, "/etc/shadow", name);
    leave(m, name);
    const group = m.allGroups.find((one) => one.name === name);
    if (group && !m.users.some((one) => one.gid === group.gid)) {
      drop(m, "/etc/group", name);
      drop(m, "/etc/gshadow", name);
    }
    if (opts.has("-r", "--remove")) {
      for (const path of ["/var/spool/mail/" + name, user.home]) {
        if (!m.files.has(path)) continue;
        if (m.files.get(ROOT, path).uid !== user.uid) io.err("userdel: " + path + " not owned by " + name + ", not removing\n");
        else m.files.remove(ROOT, path);
      }
    }
    return 0;
  }, admin);

  // ---------------------------------------------------------------- Groups

  add("groupadd", function (sh, args) {
    const { m } = sh;
    const opts = options(args, "-g --gid -U --users");
    const [name] = opts.rest;
    if (!name) throw new Fail("Usage: groupadd [options] GROUP", 2);
    mustBeRoot(sh, "groupadd", "/etc/group");
    if (m.allGroups.some((group) => group.name === name)) {
      if (opts.has("-f", "--force")) return 0;
      throw new Fail("group '" + name + "' already exists", 9);
    }
    const gid = opts.get("-g", "--gid");
    if (gid !== undefined && m.allGroups.some((group) => group.gid === Number(gid)) && !opts.has("-o")) throw new Fail("GID '" + gid + "' already exists", 4);
    append(m, "/etc/group", [name, "x", gid === undefined ? nextId(m, m.allGroups.map((group) => group.gid), opts.has("-r", "--system")) : Number(gid), ""]);
    append(m, "/etc/gshadow", [name, "!", "", ""]);
    if (opts.has("-U", "--users")) opts.get("-U", "--users").split(",").forEach((user) => join(m, user, [name]));
    return 0;
  }, admin);

  add("groupmod", function (sh, args) {
    const { m } = sh;
    const opts = options(args, "-g --gid -n --new-name");
    const [name] = opts.rest;
    mustBeRoot(sh, "groupmod", "/etc/group");
    const group = m.allGroups.find((one) => one.name === name);
    if (!group) throw new Fail("group '" + name + "' does not exist", 6);
    if (opts.has("-g", "--gid")) {
      const gid = Number(opts.get("-g", "--gid"));
      if (m.allGroups.some((one) => one.gid === gid && one.name !== name)) throw new Fail("GID '" + gid + "' already exists", 4);
      edit(m, "/etc/group", name, (row) => { row[2] = gid; });
      const rows = m.lines("/etc/passwd");
      for (const row of rows) if (Number(row[3]) === group.gid) row[3] = gid;
      save(m, "/etc/passwd", rows);
    }
    if (opts.has("-n", "--new-name")) {
      const to = opts.get("-n", "--new-name");
      if (m.allGroups.some((one) => one.name === to)) throw new Fail("group '" + to + "' already exists", 9);
      edit(m, "/etc/group", name, (row) => { row[0] = to; });
      edit(m, "/etc/gshadow", name, (row) => { row[0] = to; });
    }
    return 0;
  }, admin);

  add("groupdel", function (sh, args) {
    const { m } = sh;
    const [name] = options(args).rest;
    mustBeRoot(sh, "groupdel", "/etc/group");
    const group = m.allGroups.find((one) => one.name === name);
    if (!group) throw new Fail("group '" + name + "' does not exist", 6);
    const user = m.users.find((one) => one.gid === group.gid);
    if (user) throw new Fail("cannot remove the primary group of user '" + user.name + "'", 8);
    drop(m, "/etc/group", name);
    drop(m, "/etc/gshadow", name);
    return 0;
  }, admin);

  add("gpasswd", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-a --add -d --delete -M --members -A");
    const [group] = opts.rest;
    if (!m.allGroups.some((one) => one.name === group)) throw new Fail("group '" + group + "' does not exist in /etc/group", 1);
    if (sh.uid) throw new Fail("Permission denied.");
    const user = opts.get("-a", "--add", "-d", "--delete");
    if (user && !m.user(user)) throw new Fail("user '" + user + "' does not exist", 3);
    if (opts.has("-a", "--add")) {
      io.out("Adding user " + user + " to group " + group + "\n");
      join(m, user, [group]);
    } else if (opts.has("-d", "--delete")) {
      io.out("Removing user " + user + " from group " + group + "\n");
      if (!m.group(group).members.includes(user)) throw new Fail("user '" + user + "' is not a member of '" + group + "'", 3);
      leave(m, user, m.allGroups.map((one) => one.name).filter((one) => one !== group));
    } else if (opts.has("-M", "--members")) {
      edit(m, "/etc/group", group, (row) => { row[3] = opts.get("-M", "--members"); });
    }
    return 0;
  }, { pkg: "shadow-utils" });

  // ---------------------------------------------------------------- Passwords

  // What's wrong with a new password, if anything.
  function weak(password, name) {
    if (password.length < 8) return "The password is shorter than 8 characters";
    if (new Set(password).size < 5) return "The password contains less than 5 different characters";
    if (name && password.toLowerCase().includes(name.toLowerCase())) return "The password contains the user name in some form";
    if (/^(?:password|redhat|qwerty|letmein|welcome)\d*$/i.test(password)) return "The password fails the dictionary check - it is based on a dictionary word";
    return "";
  }

  function setPassword(m, name, password) {
    edit(m, "/etc/shadow", name, (row) => {
      row[1] = m.hash(password);
      row[2] = today(m);
    });
  }

  function status(m, name) {
    const [, field, changed, min, max, warn, inactive] = shadow(m, name);
    return name + " " + (/^[!*]/.test(field) ? "L" : field ? "P" : "NP") + " " + new Date(Number(changed) * DAY).toISOString().slice(0, 10) + " " + (min || 0) + " " + (max || 99999) + " " + (warn || 7) + " " + (inactive || -1) + "\n";
  }

  add("passwd", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-n --mindays -x --maxdays -w --warndays -i --inactive");
    const name = opts.rest[0] || sh.user;
    if (!m.users.some((user) => user.name === name)) throw new Fail("user '" + name + "' does not exist");
    if (sh.uid && name !== sh.user) throw new Fail("You may not view or modify password information for " + name + ".");
    if (opts.has("-S", "--status")) {
      io.out(status(m, name));
      return 0;
    }
    if (opts.has("-l", "-u", "-d", "-e", "-n", "-x", "-w", "-i", "--lock", "--unlock", "--delete", "--expire", "--mindays", "--maxdays", "--warndays", "--inactive")) {
      if (sh.uid) throw new Fail("Permission denied.");
      if (opts.has("-u", "--unlock") && shadow(m, name)[1] === "!") throw new Fail("unlocking the password would result in a passwordless account.\nYou should set a password with usermod -p to unlock the password of this account.", 3);
      edit(m, "/etc/shadow", name, (row) => {
        if (opts.has("-l", "--lock") && row[1][0] !== "!") row[1] = "!" + row[1];
        if (opts.has("-u", "--unlock")) row[1] = row[1].replace(/^!/, "");
        if (opts.has("-d", "--delete")) row[1] = "";
        if (opts.has("-e", "--expire")) row[2] = 0;
        for (const [at, ...names] of [[3, "-n", "--mindays"], [4, "-x", "--maxdays"], [5, "-w", "--warndays"], [6, "-i", "--inactive"]]) if (opts.has(...names)) row[at] = opts.get(...names);
      });
      io.out("passwd: password changed.\n");
      return 0;
    }
    const quit = () => { throw new Fail("Authentication token manipulation error\npasswd: password unchanged", 10); };
    if (opts.has("-s", "--stdin")) {
      if (sh.uid) throw new Fail("Permission denied.");
      setPassword(m, name, io.in.split("\n")[0]);
      io.out("passwd: password updated successfully\n");
      return 0;
    }
    if (sh.uid && m.checkPassword(name, yield { ask: "Current password: ", secret: true }) !== "ok") quit();
    const first = yield { ask: "New password: ", secret: true };
    const wrong = weak(first, name);
    if (wrong) {
      io.err("BAD PASSWORD: " + wrong + "\n");
      if (sh.uid) quit();
    }
    if ((yield { ask: "Retype new password: ", secret: true }) !== first) {
      io.err("Sorry, passwords do not match.\n");
      quit();
    }
    setPassword(m, name, first);
    io.out("passwd: password updated successfully\n");
    return 0;
  }, { pkg: "passwd" });

  add("chpasswd", function (sh, args, io) {
    if (sh.uid) throw new Fail("Permission denied.");
    const opts = options(args);
    for (const line of io.in.split("\n").filter(Boolean)) {
      const at = line.indexOf(":");
      const name = line.slice(0, at);
      if (at < 0) throw new Fail("line 1: missing new password");
      if (!sh.m.user(name)) throw new Fail("(user " + name + ") pam_chauthtok() failed, error:\nAuthentication token manipulation error\nchpasswd: (line 1, user " + name + ") password not changed");
      if (opts.has("-e")) edit(sh.m, "/etc/shadow", name, (row) => { row[1] = line.slice(at + 1); row[2] = today(sh.m); });
      else setPassword(sh.m, name, line.slice(at + 1));
    }
  }, admin);

  add("chage", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-d --lastday -E --expiredate -I --inactive -m --mindays -M --maxdays -W --warndays");
    const [name] = opts.rest;
    if (!name) throw new Fail("Usage: chage [options] LOGIN", 2);
    if (sh.uid && !(opts.has("-l", "--list") && name === sh.user)) throw new Fail("Permission denied.");
    const row = shadow(m, name);
    if (!row) throw new Fail("user '" + name + "' does not exist in /etc/passwd");
    const show = (days) => (days ? date(Number(days) * DAY, "%b %d, %Y") : "never");
    if (opts.has("-l", "--list")) {
      const [, , last, min, max, warn, inactive, expires] = row;
      const forced = last === "0";
      const over = max && max !== "" ? Number(last) + Number(max) : 0;
      const line = (label, value) => label + "\t".repeat(Math.max(1, Math.ceil((56 - label.length) / 8))) + ": " + value + "\n";
      io.out(line("Last password change", forced ? "password must be changed" : show(last)) + line("Password expires", forced ? "password must be changed" : show(over)) + line("Password inactive", forced ? "password must be changed" : inactive && over ? show(over + Number(inactive)) : "never") + line("Account expires", show(expires))
        + line("Minimum number of days between password change", min || 0) + line("Maximum number of days between password change", max || -1) + line("Number of days of warning before password expires", warn || -1));
      return 0;
    }
    const change = (at, value) => edit(m, "/etc/shadow", name, (one) => { one[at] = value; });
    const flags = [[2, "-d", "--lastday", day], [3, "-m", "--mindays"], [4, "-M", "--maxdays"], [5, "-W", "--warndays"], [6, "-I", "--inactive"], [7, "-E", "--expiredate", day]];
    if (!flags.some(([, a, b]) => opts.has(a, b))) {
      io.out("Changing the aging information for " + name + "\nEnter the new value, or press ENTER for the default\n\n");
      const iso = (days) => (days ? new Date(Number(days) * DAY).toISOString().slice(0, 10) : "-1");
      const list = [[3, "Minimum Password Age", row[3] || 0], [4, "Maximum Password Age", row[4] || 99999], [2, "Last Password Change (YYYY-MM-DD)", iso(row[2]), true], [5, "Password Expiration Warning", row[5] || 7], [6, "Password Inactive", row[6] || -1], [7, "Account Expiration Date (YYYY-MM-DD)", iso(row[7]), true]];
      for (const [at, label, now, isDay] of list) {
        const said = yield { ask: "\t" + label + " [" + now + "]: " };
        if (said) change(at, isDay ? day(said, "chage") : said);
      }
      return 0;
    }
    for (const [at, a, b, turn] of flags) {
      if (!opts.has(a, b)) continue;
      const said = opts.get(a, b);
      if (!turn && !/^-?\d+$/.test(said)) throw new Fail("invalid numeric argument '" + said + "'", 2);
      change(at, turn ? turn(said, "chage") : said === "-1" ? "" : said);
    }
    return 0;
  }, { pkg: "shadow-utils" });

  // ---------------------------------------------------------------- Who's who

  add("id", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args);
    const user = opts.rest[0] ? m.user(opts.rest[0]) : { name: sh.user, uid: sh.uid, gid: sh.gid };
    if (!user) throw new Fail("‘" + opts.rest[0] + "’: no such user");
    const groups = opts.rest[0] ? m.groupsOf(user) : sh.groups;
    if (opts.has("-Z")) io.out(m.domain ? "unconfined_u:unconfined_r:unconfined_t:s0-s0:c0.c1023\n" : "");
    else if (opts.has("-u")) io.out((opts.has("-n") ? user.name : user.uid) + "\n");
    else if (opts.has("-g")) io.out((opts.has("-n") ? m.groupName(user.gid) : user.gid) + "\n");
    else if (opts.has("-G")) io.out(groups.map((gid) => (opts.has("-n") ? m.groupName(gid) : gid)).join(" ") + "\n");
    else io.out("uid=" + user.uid + "(" + user.name + ") gid=" + user.gid + "(" + m.groupName(user.gid) + ") groups=" + groups.map((gid) => gid + "(" + m.groupName(gid) + ")").join(",") + (opts.rest[0] || m.selinux === "disabled" ? "" : " context=unconfined_u:unconfined_r:unconfined_t:s0-s0:c0.c1023") + "\n");
  });
  add("groups", function (sh, args, io) {
    if (!args.length) io.out(sh.groups.map((gid) => sh.m.groupName(gid)).join(" ") + "\n");
    return RHEL.each("groups", args, io, (name) => {
      const user = sh.m.user(name);
      if (!user) throw new Fail("no such user");
      io.out(name + " : " + sh.m.groupsOf(user).map((gid) => sh.m.groupName(gid)).join(" ") + "\n");
    }, (name) => "'" + name + "'");
  });
  add("whoami", (sh, args, io) => io.out(sh.user + "\n"));
  add("logname", (sh, args, io) => io.out((sh.first || sh.user) + "\n"));
  add("tty", (sh, args, io) => io.out("/dev/pts/0\n"));
  add("who", (sh, args, io) => io.out((sh.first || sh.user).padEnd(8) + " pts/0        " + date(sh.m.booted + 60000, "%F %R", sh.m) + " (172.25.250.9)\n"));
  add("w", function (sh, args, io) {
    const up = Math.floor((sh.world.now - sh.m.booted) / 60000);
    io.out(" " + date(sh.world.now, "%T", sh.m) + " up " + up + " min,  1 user,  load average: 0.08, 0.03, 0.01\nUSER     TTY      LOGIN@   IDLE   JCPU   PCPU WHAT\n" + (sh.first || sh.user).padEnd(8) + " pts/0    " + date(sh.m.booted + 60000, "%R", sh.m) + "    0.00s  0.03s  0.00s w\n");
  }, { pkg: "procps-ng" });
  add("last lastlog", (sh, args, io) => io.out((sh.first || sh.user).padEnd(8) + " pts/0        172.25.250.9     " + date(sh.m.booted + 60000, "%a %b %e %R", sh.m) + "   still logged in\nreboot   system boot  6.12.0-295.el10. " + date(sh.m.booted, "%a %b %e %R", sh.m) + "   still running\n"), { pkg: "util-linux" });

  add("getent", function (sh, args, io) {
    const [base, ...keys] = args;
    if (base === "hosts" || base === "ahosts") {
      const found = keys.map((key) => RHEL.resolve && RHEL.resolve(sh.m, key)).filter(Boolean);
      found.forEach((one) => io.out(one.address.padEnd(16) + one.name + "\n"));
      return found.length ? 0 : 2;
    }
    const path = { passwd: "/etc/passwd", group: "/etc/group", shadow: "/etc/shadow", gshadow: "/etc/gshadow", services: "/etc/services" }[base];
    if (!path) throw new Fail("Unknown database: " + base, 1);
    if (/shadow/.test(base) && sh.uid) return 2;
    const rows = sh.m.lines(path);
    if (!keys.length) rows.forEach((row) => io.out(row.join(":") + "\n"));
    let missed = false;
    for (const key of keys) {
      const row = rows.find((one) => one[0] === key || (path !== "/etc/shadow" && one[2] === key));
      if (row) io.out(row.join(":") + "\n");
      else missed = true;
    }
    return missed ? 2 : 0;
  }, { pkg: "bash" });

  add("newgrp", function* (sh, args) {
    const group = sh.m.group(args[0]);
    if (!group) throw new Fail("group '" + args[0] + "' does not exist");
    if (sh.uid && !group.members.includes(sh.user) && sh.gid !== group.gid) throw new Fail("Permission denied");
    const child = sh.fork();
    child.gid = group.gid;
    if (!child.groups.includes(group.gid)) child.groups.push(group.gid);
    return yield* interactive(child);
  }, { pkg: "shadow-utils" });

  // ---------------------------------------------------------------- Becoming somebody else

  // Lets somebody in who has given the right password, unless the account has run out. A password that has to be
  // changed is changed first.
  function* admit(m, user, io, { name = "su", skip = false } = {}) {
    const [, , last, , max, , inactive, expires] = shadow(m, user.name) || [];
    if (expires && Number(expires) <= today(m)) {
      io.err("Your account has expired; please contact your system administrator.\n");
      throw new Fail("User account has expired");
    }
    const old = max && last && Number(last) + Number(max) < today(m);
    if (old && inactive && Number(last) + Number(max) + Number(inactive) < today(m)) {
      io.err("Your account has expired; please contact your system administrator.\n");
      throw new Fail("User account has expired");
    }
    if (skip || (last !== "0" && !old)) return;
    io.err(last === "0" ? "You are required to change your password immediately (administrator enforced).\n" : "You are required to change your password immediately (password expired).\n");
    const stop = () => { throw new Fail("Authentication token manipulation error"); };
    if (m.checkPassword(user.name, yield { ask: "Current password: ", secret: true }) !== "ok") stop();
    const first = yield { ask: "New password: ", secret: true };
    const wrong = weak(first, user.name);
    if (wrong) {
      io.err("BAD PASSWORD: " + wrong + "\n");
      stop();
    }
    if ((yield { ask: "Retype new password: ", secret: true }) !== first) {
      io.err("Sorry, passwords do not match.\n");
      stop();
    }
    setPassword(m, user.name, first);
    m.log(name, "password changed for " + user.name);
  }

  // A shell for a user, having read their start-up files.
  function* session(m, user, { login = true, from = null, io, command = null, quiet = false }) {
    if (/nologin$|\/false$/.test(user.shell)) {
      io.err("This account is currently not available.\n");
      return 1;
    }
    const shell = new Shell(m, user, { login, from });
    shell.login = login;
    shell.first = from ? from.first || from.user : user.name;
    const silent = { in: "", out: () => {}, err: quiet ? () => {} : io.err };
    if (login) {
      for (const path of ["/etc/profile", user.home + "/.bash_profile"]) if (m.files.has(path)) yield* shell.source(m.files.text(path), silent, path);
    } else if (command === null && m.files.has(user.home + "/.bashrc")) {
      yield* shell.source(m.files.text(user.home + "/.bashrc"), silent, user.home + "/.bashrc");
    }
    if (command !== null) return yield* shell.script_("bash", [], io, command);
    if (login && !m.files.has(user.home, "d")) io.err("su: warning: cannot change directory to " + user.home + ": No such file or directory\n");
    const job = m.start(shell, login ? "-bash" : "bash", { shell: null });
    shell.pid = job.pid;
    try {
      return yield* interactive(shell);
    } finally {
      m.stop(job.pid);
    }
  }

  add("su", function* (sh, args, io) {
    const { m } = sh;
    const login = args.some((arg) => /^(?:-|-l|--login)$/.test(arg));
    const opts = options(args.filter((arg) => arg !== "-"), "-c --command -s");
    const name = opts.rest[0] || "root";
    const user = m.users.find((one) => one.name === name);
    if (!user) throw new Fail("user " + name + " does not exist or the user entry does not contain all the required fields");
    if (sh.uid) {
      // Something piped in stands for typing it, which is how a lab checks a password.
      const password = io.in ? io.in.split("\n")[0] : yield { ask: "Password: ", secret: true };
      const result = m.checkPassword(name, password);
      if (result !== "ok" && result !== "none") throw new Fail("Authentication failure");
    }
    yield* admit(m, user, io, { skip: !sh.uid });
    m.log("su", "(to " + name + ") " + sh.user + " on pts/0");
    return yield* session(m, opts.has("-s") ? { ...user, shell: opts.get("-s") } : user, { login: login || opts.has("-l"), from: sh, io, command: opts.has("-c", "--command") ? opts.get("-c", "--command") : null });
  }, { pkg: "util-linux" });

  // ---- sudo

  const RUNS = /^(?:\(([^():]*)(?::([^()]*))?\)\s*)?((?:(?:NOPASSWD|PASSWD|NOEXEC|SETENV|EXEC):\s*)*)(.*)$/;

  const TAG = /^(?:NO)?(?:PASSWD|EXEC|SETENV|FOLLOW|INTERCEPT|LOG_INPUT|LOG_OUTPUT|MAIL):$/;

  // Where a sudo rule goes wrong, as { at, long, says }, or null when it's fine.
  function slip(line) {
    const parts = [...line.matchAll(/[=(),]|(?:NO)?(?:PASSWD|EXEC|SETENV|FOLLOW|INTERCEPT|LOG_INPUT|LOG_OUTPUT|MAIL):|[^\s=(),]+/g)].map((hit) => ({ at: hit.index + 1, word: hit[0] }));
    let i = 0;
    const is = (wanted) => i < parts.length && wanted.test(parts[i].word);
    const here = (says) => ({ at: i < parts.length ? parts[i].at : line.trimEnd().length + 1, long: i < parts.length ? parts[i].word.length : 1, says: says || "syntax error" });
    const names = () => {
      for (;;) {
        if (!is(/^[^=(),]/) || is(TAG)) return false;
        i++;
        if (!is(/^,$/)) return true;
        i++;
      }
    };
    if (!names() || !names() || !is(/^=$/)) return here();
    i++;
    for (;;) {
      if (is(/^\($/)) {
        i++;
        if (!is(/^\)$/) && (!names() || !is(/^\)$/))) return here();
        i++;
      }
      while (is(TAG)) i++;
      if (is(/^!?(?:\/|sudoedit$)/)) while (i < parts.length && !is(/^,$/)) i++;
      else if (is(/^!?[A-Z][A-Z0-9_]*$/)) i++;
      else return here(is(/^[^=(),]/) ? "expected a fully-qualified path name" : "");
      if (i === parts.length) return null;
      if (!is(/^,$/)) return here();
      i++;
    }
  }

  // Reads /etc/sudoers, or another file like it, and what it includes. Gives { rules, problems, seen }.
  function sudoers(m, start = "/etc/sudoers") {
    const rules = [];
    const alias = {};
    const problems = [];
    const seen = [];
    const readOne = (path) => {
      const node = m.files.get(ROOT, path);
      const before = problems.length;
      const text = node.data.replace(/\\\n\s*/g, " ");
      text.split("\n").forEach((line, i) => {
        const clean = line.trim();
        const include = /^[@#]include(dir)?\s+(\S+)/.exec(clean);
        if (include) {
          if (include[1]) {
            if (m.files.has(include[2], "d")) for (const [name, kid] of [...m.files.get(ROOT, include[2]).kids].sort()) if (kid.type === "f" && !/[.~]/.test(name)) readOne(include[2] + "/" + name);
          } else if (m.files.has(include[2])) readOne(include[2]);
          return;
        }
        if (!clean || clean[0] === "#" || /^Defaults/.test(clean)) return;
        const named = /^(Cmnd|User|Host|Runas)_Alias\s+([A-Z]\w*)\s*=\s*(.+)$/.exec(clean);
        if (named) {
          alias[named[2]] = named[3].split(",").map((one) => one.trim());
          return;
        }
        const rule = /^((?:%?[\w.-]+|ALL)(?:\s*,\s*%?[\w.-]+)*)\s+([\w.,-]+)\s*=\s*(.+)$/.exec(clean);
        const [, runas, group, tags = "", list = ""] = rule ? RUNS.exec(rule[3]) || [] : [];
        const wanted = list.split(/\s*,\s*/);
        const wrong = slip(line);
        const fine = !wrong && rule && list && !/[()]/.test(list) && wanted.every((one) => /^!?(?:ALL|[A-Z]\w*|\/\S+(?: .*)?|sudoedit .*|(?:NOPASSWD|PASSWD):\s*(?:ALL|\/.*))$/.test(one));
        if (!fine) {
          problems.push({ path, line: i + 1, at: 1, long: 1, says: "syntax error", ...wrong, text: line });
          return;
        }
        rules.push({ who: rule[1].split(/\s*,\s*/), runas: runas === undefined ? "root" : runas || "root", group, free: /NOPASSWD:/.test(tags), list: wanted.flatMap((one) => alias[one] || [one]), tags, text: rule[3] });
      });
      if (problems.length === before) seen.push({ path, mode: node.mode });
    };
    readOne(start);
    return { rules, problems, seen };
  }

  const applies = (m, rule, user) => rule.who.some((one) => one === "ALL" || one === user.name || (one[0] === "%" && m.groupsOf(user).includes((m.group(one.slice(1)) || {}).gid)));

  // The last rule that covers a command, or null.
  function allowed(m, user, words, as) {
    const path = words[0];
    let found = null;
    for (const rule of sudoers(m).rules) {
      if (!applies(m, rule, user)) continue;
      if (rule.runas !== "ALL" && !rule.runas.split(",").map((one) => one.trim()).includes(as)) continue;
      for (const one of rule.list) {
        const not = one[0] === "!";
        const free = /^NOPASSWD:/.test(one) || rule.free;
        const wanted = one.replace(/^!|^(?:NOPASSWD|PASSWD):\s*/g, "");
        const [command, ...rest] = wanted.split(" ");
        const real = command.replace(/^\/(s?bin)\//, "/usr/$1/");
        const match = wanted === "ALL" || ((glob(real).test(path) || (real.endsWith("/") && path.startsWith(real))) && (!rest.length || glob(rest.join(" ")).test(words.slice(1).join(" "))));
        if (match) found = not ? null : { ...rule, free };
      }
    }
    return found;
  }

  const LECTURE = "\nWe trust you have received the usual lecture from the local System\nAdministrator. It usually boils down to these three things:\n\n    #1) Respect the privacy of others.\n    #2) Think before you type.\n    #3) With great power comes great responsibility.\n\nFor security reasons, the password you type will not be visible.\n\n";
  const DEFAULTS = "    !visiblepw, always_set_home, match_group_by_gid, always_query_group_plugin,\n    env_reset, env_keep=\"COLORS DISPLAY HOSTNAME HISTSIZE KDEDIR LS_COLORS\",\n    secure_path=/sbin\\:/bin\\:/usr/sbin\\:/usr/bin\n";

  // Asks for a password up to three times, unless it was given in the last five minutes.
  function* prove(sh, io, { silent = false, stdin = false } = {}) {
    const { m } = sh;
    m.tickets = m.tickets || new Map();
    if (sh.world.now - (m.tickets.get(sh.uid) || -Infinity) < 300000) return true;
    if (silent) throw new Fail("a password is required");
    m.lectured = m.lectured || new Set();
    if (!m.lectured.has(sh.uid) && !stdin) io.err(LECTURE);
    for (let i = 0; i < 3; i += 1) {
      const password = stdin ? io.in.split("\n")[i] : yield { ask: "[sudo] password for " + sh.user + ": ", secret: true };
      if (password !== undefined && m.checkPassword(sh.user, password) === "ok") {
        m.tickets.set(sh.uid, sh.world.now);
        m.lectured.add(sh.uid);
        return true;
      }
      if (i < 2) io.err("Sorry, try again.\n");
    }
    throw new Fail("3 incorrect password attempts");
  }

  add("sudo", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-u --user -g -U", { stop: true });
    if (opts.has("-k", "-K") && m.tickets) m.tickets.delete(sh.uid);
    if (opts.has("-k", "-K") && !opts.rest.length) return 0;
    const me = m.user(sh.user) || { name: sh.user, uid: sh.uid, gid: sh.gid };
    const bad = sudoers(m).problems;
    if (bad.length) for (const one of bad) io.err(trouble(one));
    if (opts.has("-l", "--list")) {
      const who = opts.has("-U") ? m.user(opts.get("-U")) : me;
      if (!who) throw new Fail("unknown user " + opts.get("-U"));
      const rules = sudoers(m).rules.filter((rule) => applies(m, rule, who));
      if (sh.uid && !rules.some((rule) => rule.free)) yield* prove(sh, io);
      if (!rules.length && opts.has("-U")) {
        io.out("User " + who.name + " is not allowed to run sudo on " + m.short + ".\n");
        return 0;
      }
      if (!rules.length) {
        io.out("Sorry, user " + who.name + " may not run sudo on " + m.short + ".\n");
        return 1;
      }
      io.out("Matching Defaults entries for " + who.name + " on " + m.short + ":\n" + DEFAULTS + "\nUser " + who.name + " may run the following commands on " + m.short + ":\n" + rules.map((rule) => "    (" + rule.runas + (rule.group ? " : " + rule.group : "") + ") " + (rule.free ? "NOPASSWD: " : "") + rule.list.join(", ") + "\n").join(""));
      return 0;
    }
    if (opts.has("-v")) {
      if (sh.uid) yield* prove(sh, io);
      return 0;
    }
    const as = opts.get("-u", "--user") || "root";
    const target = m.user(as.replace(/^#/, ""));
    if (!target) throw new Fail("unknown user " + as + "\nsudo: error initializing audit plugin sudoers_audit");
    const whole = opts.has("-i", "--login") || opts.has("-s", "--shell");
    const words = opts.rest.length ? opts.rest : whole ? [target.shell] : null;
    if (!words) throw new Fail("usage: sudo -h | -K | -k | -V\nusage: sudo -l [-AkNnS] [-g group] [-h host] [-p prompt] [-U user]\n            [-u user] [command [arg ...]]\nusage: sudo [-AbEHkNnPS] [-u user] [VAR=value] [-i | -s] [command [arg ...]]");
    const look = sh.fork();
    look.set("PATH", "/usr/sbin:/usr/bin");
    const path = words[0].includes("/") ? sh.files.absolute(sh, words[0]).replace(/^\/(s?bin)\//, "/usr/$1/") : look.which(words[0]);
    const full = [path || words[0], ...words.slice(1)];
    const rule = sh.uid ? allowed(m, me, full, target.name) : { free: true };
    if (!rule || !rule.free) yield* prove(sh, io, { silent: opts.has("-n"), stdin: opts.has("-S") });
    if (!rule) {
      const listed = sudoers(m).rules.some((one) => applies(m, one, me));
      const shown = full.join(" ").replace(/^\/usr\/(s?bin)/, "/$1");
      m.log("sudo", sh.user + " : " + (listed ? "command not allowed" : "user NOT in sudoers") + " ; TTY=pts/0 ; PWD=" + sh.cwd + " ; USER=" + target.name + " ; COMMAND=" + full.join(" "));
      io.err(listed ? "Sorry, user " + sh.user + " is not allowed to execute '" + shown + "' as " + target.name + " on " + m.short + ".\n" : sh.user + " is not in the sudoers file.\n");
      return 1;
    }
    if (!path) throw new Fail(words[0] + ": command not found");
    m.log("sudo", sh.user + " : TTY=pts/0 ; PWD=" + sh.cwd + " ; USER=" + target.name + " ; COMMAND=" + full.join(" "));
    if (whole) return yield* session(m, target, { login: opts.has("-i", "--login"), from: sh, io, command: opts.rest.length ? opts.rest.join(" ") : null });
    const child = new Shell(m, target, { from: sh });
    child.set("PATH", "/usr/sbin:/usr/bin", true);
    child.set("SUDO_USER", sh.user, true);
    child.first = sh.first || sh.user;
    child.nice = sh.nice;
    return yield* child.launch(path, words.slice(1), io, words[0]);
  }, { pkg: "sudo" });

  const trouble = ({ path, line, at, long, says, text }) => path + ":" + line + ":" + at + ": " + says + "\n" + text + "\n" + " ".repeat(at - 1) + "^" + "~".repeat(long - 1) + "\n";

  add("visudo", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-f --file");
    if (sh.uid) throw new Fail("/etc/sudoers: Permission denied");
    const path = opts.get("-f", "--file") || (opts.has("-c") ? opts.rest[0] : "") || "/etc/sudoers";
    if (opts.has("-c", "--check")) {
      sh.files.get(sh, path);
      const whole = path[0] === "/" ? path : sh.cwd.replace(/\/$/, "") + "/" + path;
      const { problems, seen } = sudoers(m, whole);
      problems.forEach((one) => io.err(trouble({ ...one, path: one.path === whole ? path : one.path })));
      if (problems.length) return 1;
      if (path !== "/etc/sudoers") {
        io.out(path + ": parsed OK\n");
        return 0;
      }
      let status_ = 0;
      for (const one of seen) {
        const wrong = one.mode & 0o7777 & ~0o440;
        if (wrong) {
          io.err(one.path + ": bad permissions, should be mode 0440\n");
          status_ = 1;
        } else io.out(one.path + ": parsed OK\n");
      }
      return status_;
    }
    const before = m.files.text(path, "");
    const existed = m.files.has(path);
    let text = before;
    for (;;) {
      text = yield { edit: path, text };
      if (text === null) return 0;
      if (text && !text.endsWith("\n")) text += "\n";
      if (existed) m.files.write(ROOT, path, text);
      else m.files.put(path, text, { mode: 0o640 });
      const wrong = sudoers(m).problems.filter((one) => one.path === path);
      if (!wrong.length) return 0;
      io.err(trouble(wrong[0]));
      const answer = yield { ask: "What now? " };
      if (/^e/i.test(answer)) continue;
      if (/^Q/.test(answer)) return 0;
      if (existed) m.files.write(ROOT, path, before);
      else m.files.remove(ROOT, path);
      return 1;
    }
  }, { pkg: "sudo", where: "/usr/sbin" });

  Object.assign(RHEL, { makeUser, setPassword, admit, session, sudoers, sudoAllows: allowed });
})(typeof globalThis === "undefined" ? window : globalThis);
