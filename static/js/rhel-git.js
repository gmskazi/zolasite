// Git for the practice servers: enough to clone a playbook project, change it, and push it back.
// Everything lives in ordinary files under .git, so copying a project copies its history too.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, add, options, lines, date, plural } = RHEL;
  const VERSION = "2.52.0";

  // Stops with a message and git's exit status.
  class Quit extends Error {
    constructor(message, status = 128) {
      super(message);
      this.status = status;
    }
  }
  const fatal = (message) => new Quit("fatal: " + message);
  const hints = (text) => text.split("\n").map((line) => ("hint: " + line).replace(/^hint: $/, "hint:")).join("\n");
  const zero = "0".repeat(40);

  // SHA-1, so a file gets the same ID here as it would from real Git.
  const encode = (text) => new TextEncoder().encode(text);
  function sha1(bytes) {
    const turn = (n, by) => (n << by) | (n >>> (32 - by));
    const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 4, bytes.length * 8);
    let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    for (let at = 0; at < padded.length; at += 64) {
      const w = [];
      for (let i = 0; i < 80; i += 1) w[i] = i < 16 ? view.getInt32(at + i * 4) : turn(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      let [a, b, c, d, e] = h;
      for (let i = 0; i < 80; i += 1) {
        const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
        [a, b, c, d, e] = [(turn(a, 5) + f + e + k + w[i]) | 0, a, turn(b, 30), c, d];
      }
      h = [h[0] + a, h[1] + b, h[2] + c, h[3] + d, h[4] + e];
    }
    return h.map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
  }
  const digest = (kind, data) => { const body = encode(data); const head = encode(kind + " " + body.length + "\0"); const all = new Uint8Array(head.length + body.length); all.set(head); all.set(body, head.length); return sha1(all); };
  const blobId = (data) => digest("blob", data);

  // ---------------------------------------------------------------- A repository on a machine

  class Repo {
    // `who` is a shell, or an account on the server the repository is on.
    constructor(m, who, dir, work) {
      Object.assign(this, { m, who, dir, work });
    }

    has(path) { return this.m.files.has(this.dir + "/" + path); }
    text(path, otherwise = "") { return this.has(path) ? this.m.files.read(this.who, this.dir + "/" + path) : otherwise; }
    write(path, data) {
      const parts = (this.dir + "/" + path).split("/").slice(1, -1);
      parts.forEach((part, i) => { const at = "/" + parts.slice(0, i + 1).join("/"); if (!this.m.files.has(at)) this.m.files.make(this.who, at, "d"); });
      this.m.files.write(this.who, this.dir + "/" + path, data);
    }
    drop(path) { if (this.has(path)) this.m.files.remove(this.who, this.dir + "/" + path); }

    get head() { return this.text("HEAD").trim().replace(/^ref: refs\/heads\//, ""); }
    ref(name) { return this.text("refs/" + name).trim(); }
    get commit() { return /^[0-9a-f]{40}$/.test(this.head) ? this.head : this.ref("heads/" + this.head); }
    set commit(id) { if (/^[0-9a-f]{40}$/.test(this.head)) this.write("HEAD", id + "\n"); else this.write("refs/heads/" + this.head, id + "\n"); }
    branches(kind = "heads") {
      const base = this.dir + "/refs/" + kind;
      const out = [];
      if (this.m.files.has(base, "d")) this.m.files.walk(ROOT, base, (path, node) => { if (node.type === "f") out.push(path.slice(base.length + 1)); return true; });
      return out.sort();
    }
    save(kind, value) {
      const data = kind === "blob" ? value : JSON.stringify(value);
      const id = kind === "blob" ? blobId(data) : digest(kind, data);
      if (!this.has("objects/" + id.slice(0, 2) + "/" + id.slice(2))) this.write("objects/" + id.slice(0, 2) + "/" + id.slice(2), data);
      return id;
    }
    load(id) { return this.text("objects/" + id.slice(0, 2) + "/" + id.slice(2)); }
    read(id) { return JSON.parse(this.load(id)); }
    tree(id) { return id ? this.read(id).tree : {}; }
    get index() { return JSON.parse(this.text("index", "{}") || "{}"); }
    set index(value) { this.write("index", JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))))); }

    // Every commit that led to this one, newest first.
    past(id) {
      const seen = new Map();
      const todo = id ? [id] : [];
      while (todo.length) {
        const one = todo.shift();
        if (seen.has(one)) continue;
        const commit = this.read(one);
        seen.set(one, commit);
        todo.push(...commit.parents);
      }
      return [...seen].map(([key, commit]) => ({ id: key, ...commit })).sort((a, b) => b.time - a.time || b.depth - a.depth);
    }
    base(a, b) {
      const mine = new Set(this.past(a).map((one) => one.id));
      const found = this.past(b).find((one) => mine.has(one.id));
      return found ? found.id : "";
    }

    config() { return parseConfig(this.text("config")); }
    // Files on disk, leaving out .git and anything ignored.
    files() {
      const out = {};
      const { m, work } = this;
      m.files.walk(ROOT, work, (path, node) => {
        if (path === work) return true;
        const name = path.slice(work.length + 1);
        if (name === ".git" || (node.type === "d" && m.files.has(path + "/.git"))) return false;
        if (node.type === "d") return true;
        out[name] = { data: node.type === "l" ? node.target : String(node.data), x: Boolean(node.mode & 0o100), link: node.type === "l", node };
        return true;
      });
      return out;
    }
    ignored(name) {
      const parts = name.split("/");
      let hit = false;
      for (let deep = 0; deep < parts.length; deep += 1) {
        const dir = parts.slice(0, deep).join("/");
        const file = this.work + "/" + (dir ? dir + "/" : "") + ".gitignore";
        if (!this.m.files.has(file)) continue;
        for (const line of lines(this.m.files.text(file))) {
          const rule = line.trim();
          if (!rule || rule[0] === "#") continue;
          const not = rule[0] === "!";
          const want = rule.replace(/^!/, "");
          const only = want.endsWith("/");
          const glob = want.replace(/\/$/, "");
          const rest = parts.slice(deep);
          const fits = (path, isDir) => (!only || isDir) && RHEL.glob(glob.replace(/^\//, "").replace(/\*\*\//g, "*")).test(glob.includes("/") ? path : path.split("/").pop());
          if (rest.some((_, i) => fits(rest.slice(0, i + 1).join("/"), i < rest.length - 1))) hit = !not;
        }
      }
      return hit;
    }
    put(name, id, x) {
      const path = this.work + "/" + name;
      const parts = path.split("/").slice(1, -1);
      parts.forEach((part, i) => { const at = "/" + parts.slice(0, i + 1).join("/"); if (!this.m.files.has(at)) this.m.files.make(this.who, at, "d"); });
      this.m.files.write(this.who, path, this.load(id));
      const node = this.m.files.get(this.who, path);
      node.mode = x ? node.mode | 0o111 : node.mode & ~0o111;
    }
    take(name) {
      const path = this.work + "/" + name;
      if (this.m.files.has(path)) this.m.files.remove(this.who, path);
      let up = path.replace(/\/[^/]*$/, "");
      while (up !== this.work && this.m.files.has(up, "d") && !this.m.files.get(ROOT, up).kids.size) {
        this.m.files.remove(this.who, up, true);
        up = up.replace(/\/[^/]*$/, "");
      }
    }
    // Makes the files on disk and the index match a commit.
    checkout(from, to) {
      const [old, next] = [this.tree(from), this.tree(to)];
      const { index } = this;
      const now = this.files();
      const lost = Object.keys({ ...old, ...next }).filter((name) => same(old[name], next[name]) === false && ((now[name] && !(old[name] && blobId(now[name].data) === old[name][0]) && !(next[name] && blobId(now[name].data) === next[name][0])) || (index[name] && old[name] && !same(index[name], old[name]) && !same(index[name], next[name]))));
      if (lost.length) return lost;
      for (const name of Object.keys({ ...old, ...next })) {
        if (same(old[name], next[name])) continue;
        if (!next[name]) {
          this.take(name);
          delete index[name];
        } else {
          this.put(name, next[name][0], next[name][1]);
          index[name] = next[name];
        }
      }
      this.index = index;
      return [];
    }
  }
  const same = (a, b) => (!a && !b) || Boolean(a && b && a[0] === b[0] && Boolean(a[1]) === Boolean(b[1]));

  // ---------------------------------------------------------------- Settings

  function parseConfig(text) {
    const out = [];
    let section = "";
    for (const line of lines(text)) {
      const head = /^\s*\[(\S+?)(?:\s+"(.*)")?\]/.exec(line);
      const pair = /^\s*([\w.-]+)\s*(?:=\s*(.*?))?\s*$/.exec(line);
      if (head) section = head[1].toLowerCase() + (head[2] === undefined ? "" : "." + head[2]);
      else if (pair && !/^\s*[#;]/.test(line)) out.push([section + "." + pair[1].toLowerCase(), (pair[2] === undefined ? "true" : pair[2]).replace(/^"(.*)"$/, "$1")]);
    }
    return out;
  }
  function setConfig(text, key, value, { more = false } = {}) {
    const parts = key.split(".");
    const name = parts.pop();
    const [top, ...sub] = parts;
    const head = "[" + top + (sub.length ? ' "' + sub.join(".") + '"' : "") + "]";
    const all = lines(text);
    const at = all.findIndex((line) => line.trim().toLowerCase() === head.toLowerCase());
    if (at < 0) return value === null ? text : text + head + "\n\t" + name + " = " + value + "\n";
    let end = at + 1;
    while (end < all.length && !/^\s*\[/.test(all[end])) end += 1;
    const mine = all.findIndex((line, i) => i > at && i < end && line.trim().toLowerCase().startsWith(name.toLowerCase() + " "));
    if (value === null) {
      if (mine > 0) all.splice(mine, 1);
      if (end - at <= 2) all.splice(at, 1);
    } else if (mine > 0 && !more) all[mine] = "\t" + name + " = " + value;
    else all.splice(end, 0, "\t" + name + " = " + value);
    return all.join("\n") + (all.length ? "\n" : "");
  }
  const homeConfig = (sh) => sh.vars.get("HOME") + "/.gitconfig";
  function setting(sh, repo, key) {
    const all = [...parseConfig(sh.m.files.text(homeConfig(sh))), ...(repo ? repo.config() : [])].filter(([name]) => name.toLowerCase() === key.toLowerCase());
    return all.length ? all[all.length - 1][1] : null;
  }

  // ---------------------------------------------------------------- Finding the repository

  function open(sh, from = sh.cwd) {
    const { files } = sh.m;
    let at = from;
    for (;;) {
      const inside = (at === "/" ? "" : at) + "/.git";
      const bare = files.has(at + "/HEAD", "f") && files.has(at + "/refs", "d");
      if (files.has(inside + "/HEAD") || bare) {
        const repo = new Repo(sh.m, sh, bare ? at : inside, bare ? "" : at);
        const { uid } = files.get(ROOT, at);
        const safe = parseConfig(files.text(homeConfig(sh))).filter(([name]) => name === "safe.directory").map(([, value]) => value);
        if (uid !== sh.uid && !(sh.uid === 0 && uid === Number(sh.vars.get("SUDO_UID"))) && !safe.includes(at) && !safe.includes("*")) throw fatal("detected dubious ownership in repository at '" + at + "'\nTo add an exception for this directory, call:\n\n\tgit config --global --add safe.directory " + at);
        return repo;
      }
      if (at === "/") throw fatal("not a git repository (or any of the parent directories): .git");
      at = at.replace(/\/[^/]*$/, "") || "/";
    }
  }
  function create(m, who, at, { bare = false, branch = "master" } = {}) {
    const repo = new Repo(m, who, bare ? at : at + "/.git", bare ? "" : at);
    repo.write("HEAD", "ref: refs/heads/" + branch + "\n");
    repo.write("config", "[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = " + bare + "\n" + (bare ? "" : "\tlogallrefupdates = true\n"));
    repo.write("description", "Unnamed repository; edit this file 'description' to name the repository.\n");
    for (const dir of ["hooks", "info", "objects", "refs/heads", "refs/tags"]) {
      const parts = (repo.dir + "/" + dir).split("/").slice(1);
      parts.forEach((part, i) => { const path = "/" + parts.slice(0, i + 1).join("/"); if (!m.files.has(path)) m.files.make(who, path, "d"); });
    }
    return repo;
  }

  // Opens the other end: a path on this server, or one reached over SSH.
  function* remote(sh, url, io) {
    const lost = "Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.";
    if (/^https?:/.test(url)) {
      const [, host] = /^https?:\/\/([^/]+)/.exec(url);
      sh.world.note("Practice servers can clone from a path, or over SSH: user@server:/path.");
      throw fatal("unable to access '" + url.replace(/\/?$/, "/") + "': Could not resolve host: " + host.replace(/:\d+$/, ""));
    }
    const over = /^ssh:\/\/(?:([^@/]+)@)?([^/:]+)(?::(\d+))?(\/.*)$/.exec(url) || (/^[^/]*:/.test(url) && !/^file:/.test(url) ? [0, ...(/^(?:([^@]+)@)?([^:]+):(.*)$/.exec(url) || []).slice(1, 3), "", url.replace(/^[^:]*:/, "")] : null);
    if (over) {
      const [, user, host, port, path] = over;
      let far;
      try {
        far = yield* RHEL.sshLogin(sh, (user ? user + "@" : "") + host, io, { port });
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        throw new Quit(error.message.replace(/\n$/, "") + "\nfatal: " + lost);
      }
      const home = far.user.home;
      const at = path.replace(/^~\//, home + "/").replace(/^\/~\//, home + "/");
      const full = (at[0] === "/" ? at : home + "/" + at).replace(/\/$/, "");
      const who = far.m.files.as ? { ...ROOT, uid: far.user.uid, gid: far.user.gid, groups: far.m.groupsOf(far.user), umask: 0o022 } : ROOT;
      return bareOf(far.m, who, full, url, "fatal: '" + path + "' does not appear to be a git repository\nfatal: " + lost);
    }
    const at = sh.files.absolute(sh, url.replace(/^file:\/\//, "").replace(/^~/, sh.vars.get("HOME"))).replace(/(.)\/$/, "$1");
    return bareOf(sh.m, sh, at, url, null);
  }
  function bareOf(m, who, at, url, message) {
    const dir = [at, at + ".git", at + "/.git"].find((one) => m.files.has(one + "/HEAD", "f"));
    if (!dir) throw message ? new Quit(message) : fatal("'" + url + "' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.");
    const repo = new Repo(m, who, dir, dir.endsWith("/.git") ? dir.slice(0, -5) : "");
    repo.read_ = repo.head;
    return repo;
  }
  function carry(from, to, id) {
    for (const commit of from.past(id)) {
      if (to.has("objects/" + commit.id.slice(0, 2) + "/" + commit.id.slice(2))) continue;
      for (const [blob] of Object.values(commit.tree)) if (!to.has("objects/" + blob.slice(0, 2) + "/" + blob.slice(2))) to.write("objects/" + blob.slice(0, 2) + "/" + blob.slice(2), from.load(blob));
      to.write("objects/" + commit.id.slice(0, 2) + "/" + commit.id.slice(2), from.load(commit.id));
    }
  }

  // ---------------------------------------------------------------- Showing changes

  const short = (id) => id.slice(0, 7);
  const mode = (entry) => (entry && entry[1] ? "100755" : "100644");
  // Pairs a deleted file with a new one that holds the same thing.
  function changes(old, next) {
    const out = [];
    for (const name of Object.keys({ ...old, ...next }).sort()) {
      if (same(old[name], next[name])) continue;
      out.push({ name, was: old[name], now: next[name], kind: !old[name] ? "new file" : !next[name] ? "deleted" : "modified" });
    }
    for (const one of out.filter((each) => each.kind === "deleted")) {
      const twin = out.find((each) => each.kind === "new file" && !each.from && each.now[0] === one.was[0]);
      if (!twin) continue;
      Object.assign(twin, { kind: "renamed", from: one.name, was: one.was });
      one.gone = true;
    }
    return out.filter((one) => !one.gone);
  }
  const rowsOf = (text) => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));
  function counts(repo, one, text = null) {
    const before = one.was ? rowsOf(repo.load(one.was[0])) : [];
    const after = one.now ? rowsOf(text === null ? repo.load(one.now[0]) : text) : [];
    const body = RHEL.unified(before, after);
    return { body, plus: lines(body).filter((line) => line[0] === "+").length, minus: lines(body).filter((line) => line[0] === "-").length };
  }
  function patch(repo, list, readNow = null) {
    let out = "";
    for (const one of list) {
      const text = readNow ? readNow(one.name) : null;
      const { body } = counts(repo, one, text);
      const [a, b] = [one.from || one.name, one.name];
      out += "diff --git a/" + a + " b/" + b + "\n";
      if (one.kind === "renamed") {
        out += "similarity index 100%\nrename from " + a + "\nrename to " + b + "\n";
        continue;
      }
      const ids = short(one.was ? one.was[0] : zero) + ".." + short(one.now ? one.now[0] : zero);
      if (one.kind === "new file") out += "new file mode " + mode(one.now) + "\nindex " + ids + "\n";
      else if (one.kind === "deleted") out += "deleted file mode " + mode(one.was) + "\nindex " + ids + "\n";
      else if (mode(one.was) !== mode(one.now)) out += "old mode " + mode(one.was) + "\nnew mode " + mode(one.now) + "\n" + (one.was[0] === one.now[0] ? "" : "index " + ids + "\n");
      else out += "index " + ids + " " + mode(one.now) + "\n";
      if (body) out += "--- " + (one.was ? "a/" + a : "/dev/null") + "\n+++ " + (one.now ? "b/" + b : "/dev/null") + "\n" + body;
    }
    return out;
  }
  function summary(repo, list, { graph = false } = {}) {
    let [plus, minus] = [0, 0];
    const rows = list.map((one) => { const got = counts(repo, one); plus += got.plus; minus += got.minus; return { label: one.from ? one.from + " => " + one.name : one.name, n: got.plus + got.minus, marks: "+".repeat(got.plus) + "-".repeat(got.minus) }; });
    const wide = Math.max(0, ...rows.map((row) => row.label.length));
    const tall = Math.max(0, ...rows.map((row) => String(row.n).length));
    const bar = graph ? rows.map((row) => (" " + row.label.padEnd(wide) + " | " + String(row.n).padStart(tall) + " " + (row.marks.length > 60 ? row.marks.slice(0, 60) : row.marks)).trimEnd() + "\n").join("") : "";
    const parts = [" " + plural(list.length, "file") + " changed"];
    if (plus || !minus) parts.push(plural(plus, "insertion") + "(+)");
    if (minus || !plus) parts.push(plural(minus, "deletion") + "(-)");
    const text = parts.join(", ").replace(/insertion\(/, "insertion(").replace(/(\d+) insertion(s?)\(\+\)/, "$1 insertion$2(+)");
    return bar + (list.length ? text + "\n" : "") + list.map((one) => (one.kind === "new file" ? " create mode " + mode(one.now) + " " + one.name + "\n" : one.kind === "deleted" ? " delete mode " + mode(one.was) + " " + one.name + "\n" : one.kind === "renamed" ? " rename " + one.from + " => " + one.name + " (100%)\n" : "")).join("");
  }
  const when = (time, m) => date(time, "%a %b %e %H:%M:%S %Y %z", m).replace(/ {2}/, " ");
  const describe = (sh, one) => "commit " + one.id + "\n" + (one.parents.length > 1 ? "Merge: " + one.parents.map(short).join(" ") + "\n" : "") + "Author: " + one.author + "\nDate:   " + when(one.time, sh.m) + "\n\n" + one.message.replace(/\n$/, "").split("\n").map((line) => ("    " + line).trimEnd()).join("\n") + "\n";

  // What's different between the last commit, the index and the files on disk.
  // A file with a conflict, against both sides at once. The first column is for this branch, and the second for
  // the one being merged.
  function combined(repo, name, data) {
    const sides = [repo.commit, repo.text("MERGE_HEAD").trim()].map((id) => repo.tree(id)[name]);
    const rows = data.replace(/\n$/, "").split("\n");
    const texts = sides.map((side) => (side ? repo.load(side[0]).replace(/\n$/, "").split("\n") : []));
    // Which rows of the file are also in each side, in order.
    const kept = texts.map((text) => {
      const best = Array.from({ length: text.length + 1 }, () => new Array(rows.length + 1).fill(0));
      for (let i = text.length - 1; i >= 0; i -= 1) for (let j = rows.length - 1; j >= 0; j -= 1) best[i][j] = text[i] === rows[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
      const pairs = new Map();
      for (let i = 0, j = 0; i < text.length && j < rows.length;) {
        if (text[i] === rows[j]) { pairs.set(j, i); i += 1; j += 1; } else if (best[i + 1][j] >= best[i][j + 1]) i += 1;
        else j += 1;
      }
      return pairs;
    });
    const changed = rows.map((row, j) => (kept.every((pairs) => pairs.has(j)) ? -1 : j)).filter((j) => j >= 0);
    const start = Math.max(0, changed[0] - 3);
    const end = Math.min(rows.length, changed[changed.length - 1] + 4);
    const spans = kept.map((pairs) => { const mine = [...pairs].filter(([j]) => j >= start && j < end).map(([, i]) => i); return mine.length ? "-" + (mine[0] + 1) + "," + mine.length : "-0,0"; });
    return "diff --cc " + name + "\nindex " + sides.map((side) => short(side ? side[0] : zero)).join(",") + ".." + short(zero) + "\n--- a/" + name + "\n+++ b/" + name + "\n@@@ " + spans.join(" ") + " +" + (start + 1) + "," + (end - start) + " @@@\n" + rows.slice(start, end).map((row, at) => kept.map((pairs) => (pairs.has(start + at) ? " " : "+")).join("") + row + "\n").join("");
  }

  // The order --graph uses: each branch in one piece, with the branch that was merged first.
  function byBranch(list) {
    const left = new Map(list.map((one) => [one.id, 0]));
    for (const one of list) for (const id of one.parents) if (left.has(id)) left.set(id, left.get(id) + 1);
    const ready = list.filter((one) => !left.get(one.id)).reverse();
    const out = [];
    while (ready.length) {
      const one = ready.pop();
      out.push(one);
      for (const id of one.parents) if (left.has(id)) {
        left.set(id, left.get(id) - 1);
        if (!left.get(id)) ready.push(list.find((each) => each.id === id));
      }
    }
    return out;
  }

  // The lines git log --graph draws beside each commit: [before, after], where `after` are lines on their own.
  function graphOf(list) {
    let open = [];
    return list.map((one) => {
      let at = open.indexOf(one.id);
      if (at < 0) at = open.push(one.id) - 1;
      const merge = one.parents.length > 1;
      const row = open.map((id, i) => (i === at ? "*" : "|")).join(" ") + (merge ? "   " : " ");
      const after = [];
      if (merge) {
        after.push(open.map((id, i) => (i === at ? "|\\" : i > at ? " \\" : "| ")).join("") + "  ");
        open.splice(at, 1, ...one.parents);
      } else if (one.parents.length) open[at] = one.parents[0];
      else open.splice(at, 1);
      const twice = open.findIndex((id, i) => open.indexOf(id) !== i);
      if (twice > 0) {
        after.push(open.map((id, i) => (i < twice ? "|" : i === twice ? "/" : " /")).join("") + "  ");
        open.splice(twice, 1);
      }
      return [row, after];
    });
  }

  function look(repo) {
    const { index } = repo;
    const now = repo.files();
    const staged = changes(repo.tree(repo.commit), Object.fromEntries(Object.entries(index).map(([name, one]) => [name, one.length > 2 ? one : one])));
    const clash = Object.keys(index).filter((name) => index[name][2]);
    const loose = [];
    for (const [name, one] of Object.entries(index)) {
      if (!now[name]) loose.push({ name, was: one, kind: "deleted" });
      else if (blobId(now[name].data) !== one[0] || Boolean(now[name].x) !== Boolean(one[1])) loose.push({ name, was: one, now: [blobId(now[name].data), now[name].x], kind: "modified" });
    }
    const fresh = Object.keys(now).filter((name) => !index[name] && !repo.ignored(name));
    // A directory with nothing tracked in it is shown as one line.
    const top = new Set();
    for (const name of fresh) {
      const parts = name.split("/");
      let deep = 1;
      while (deep < parts.length && Object.keys(index).some((one) => one.startsWith(parts.slice(0, deep).join("/") + "/"))) deep += 1;
      top.add(parts.slice(0, deep).join("/") + (deep < parts.length ? "/" : ""));
    }
    return { staged: staged.filter((one) => !clash.includes(one.name)), loose: loose.filter((one) => !clash.includes(one.name)), fresh: [...top].sort(), clash, now, index };
  }
  const upstream = (repo) => { const conf = Object.fromEntries(repo.config()); const [far, ref] = [conf["branch." + repo.head + ".remote"], conf["branch." + repo.head + ".merge"]]; return far && ref ? { far, name: ref.replace("refs/heads/", ""), ref: far + "/" + ref.replace("refs/heads/", "") } : null; };
  function distance(repo) {
    const up = upstream(repo);
    const far = up && repo.ref("remotes/" + up.ref);
    if (!far || !repo.commit) return up ? { up, far } : null;
    const [mine, theirs] = [repo.past(repo.commit).map((one) => one.id), repo.past(far).map((one) => one.id)];
    return { up, far, ahead: mine.filter((id) => !theirs.includes(id)).length, behind: theirs.filter((id) => !mine.includes(id)).length };
  }
  function tracking(repo) {
    const at = distance(repo);
    if (!at || !at.far) return "";
    const { up, ahead, behind } = at;
    if (ahead && behind) return "Your branch and '" + up.ref + "' have diverged,\nand have " + ahead + " and " + behind + " different commits each, respectively.\n  (use \"git pull\" if you want to integrate the remote branch with yours)\n";
    if (ahead) return "Your branch is ahead of '" + up.ref + "' by " + plural(ahead, "commit") + ".\n  (use \"git push\" to publish your local commits)\n";
    if (behind) return "Your branch is behind '" + up.ref + "' by " + plural(behind, "commit") + ", and can be fast-forwarded.\n  (use \"git pull\" to update your local branch)\n";
    return "Your branch is up to date with '" + up.ref + "'.\n";
  }
  const LETTER = { "new file": "A", modified: "M", deleted: "D", renamed: "R" };
  function status(repo, { initial = "No commits yet", all = false } = {}) {
    const { staged, loose, fresh, clash } = look(repo);
    const detached = /^[0-9a-f]{40}$/.test(repo.head);
    const track = tracking(repo);
    let out = (detached ? "HEAD detached at " + short(repo.head) : "On branch " + repo.head) + "\n" + track + (repo.commit ? "" : "\n" + initial + "\n");
    const merging = repo.has("MERGE_HEAD");
    const blocks = [];
    if (merging) blocks.push(clash.length ? "You have unmerged paths.\n  (fix conflicts and run \"git commit\")\n  (use \"git merge --abort\" to abort the merge)\n" : "All conflicts fixed but you are still merging.\n  (use \"git commit\" to conclude merge)\n");
    if (staged.length) blocks.push("Changes to be committed:\n" + (merging ? "" : repo.commit ? "  (use \"git restore --staged <file>...\" to unstage)\n" : "  (use \"git rm --cached <file>...\" to unstage)\n") + staged.map((one) => "\t" + (one.kind + ":").padEnd(12) + (one.from ? one.from + " -> " : "") + one.name + "\n").join(""));
    if (clash.length) blocks.push("Unmerged paths:\n  (use \"git add <file>...\" to mark resolution)\n" + clash.map((name) => "\tboth modified:   " + name + "\n").join(""));
    if (loose.length) blocks.push("Changes not staged for commit:\n  (use \"git add" + (loose.some((one) => one.kind === "deleted") ? "/rm" : "") + " <file>...\" to update what will be committed)\n  (use \"git restore <file>...\" to discard changes in working directory)\n" + loose.map((one) => "\t" + (one.kind + ":").padEnd(12) + one.name + "\n").join(""));
    if (fresh.length) blocks.push("Untracked files:\n  (use \"git add <file>...\" to include in what will be committed)\n" + fresh.map((name) => "\t" + name + "\n").join(""));
    void all;
    if (blocks.length) out += (track || !repo.commit ? "\n" : "") + blocks.join("\n");
    if (staged.length || (merging && !clash.length)) return out + "\n";
    const end = loose.length || clash.length ? "no changes added to commit (use \"git add\" and/or \"git commit -a\")" : fresh.length ? "nothing added to commit but untracked files present (use \"git add\" to track)" : repo.commit ? "nothing to commit, working tree clean" : "nothing to commit (create/copy files and use \"git add\" to track)";
    return out + (blocks.length || track || !repo.commit ? "\n" : "") + end + "\n";
  }

  // ---------------------------------------------------------------- Commands

  const inRepo = (sh, repo, said) => {
    const full = sh.files.absolute(sh, said).replace(/(.)\/$/, "$1");
    if (full !== repo.work && !full.startsWith(repo.work + "/")) throw fatal(said + ": '" + said + "' is outside repository at '" + repo.work + "'");
    return full === repo.work ? "" : full.slice(repo.work.length + 1);
  };
  const under = (name, at) => at === "" || name === at || name.startsWith(at + "/");
  function who(sh, repo) {
    const [name, email] = [setting(sh, repo, "user.name"), setting(sh, repo, "user.email")];
    if (name && email) return name + " <" + email + ">";
    throw new Quit("Author identity unknown\n\n*** Please tell me who you are.\n\nRun\n\n  git config --global user.email \"you@example.com\"\n  git config --global user.name \"Your Name\"\n\nto set your account's default identity.\nOmit --global to set the identity only in this repository.\n\nfatal: " + (email ? "unable to auto-detect name (got '')" : "unable to auto-detect email address (got '" + sh.user + "@" + sh.m.name + ".(none)')"));
  }
  function record(sh, repo, tree, parents, message, author) {
    const clean = Object.fromEntries(Object.entries(tree).map(([name, one]) => [name, [one[0], Boolean(one[1])]]));
    const depth = Math.max(0, ...parents.map((id) => repo.read(id).depth)) + 1;
    return repo.save("commit", { tree: clean, parents, author, time: Math.floor(sh.world.now / 1000) * 1000, message: message.replace(/\n*$/, "\n"), depth });
  }
  // Brings another commit into this branch.
  function join(sh, repo, id, label, io, { message, ffOnly = false } = {}) {
    const mine = repo.commit;
    if (!mine) {
      repo.checkout("", id);
      repo.commit = id;
      return 0;
    }
    const base = repo.base(mine, id);
    if (base === id) {
      io.out("Already up to date.\n");
      return 0;
    }
    if (base === mine) {
      const list = changes(repo.tree(mine), repo.tree(id));
      const lost = repo.checkout(mine, id);
      if (lost.length) throw new Quit("Updating " + short(mine) + ".." + short(id) + "\nerror: Your local changes to the following files would be overwritten by merge:\n" + lost.map((name) => "\t" + name + "\n").join("") + "Please commit your changes or stash them before you merge.\nAborting", 1);
      repo.commit = id;
      io.out("Updating " + short(mine) + ".." + short(id) + "\nFast-forward\n" + summary(repo, list, { graph: true }));
      return 0;
    }
    if (ffOnly) throw new Quit(hints("Diverging branches can't be fast-forwarded, you need to either:\n\n\tgit merge --no-ff\n\nor:\n\n\tgit rebase\n\nDisable this message with \"git config set advice.diverging false\"") + "\nfatal: Not possible to fast-forward, aborting.");
    const [was, ours, theirs] = [repo.tree(base), repo.tree(mine), repo.tree(id)];
    const { index } = repo;
    const clash = [];
    for (const name of Object.keys({ ...ours, ...theirs, ...was })) {
      if (same(ours[name], theirs[name]) || same(was[name], theirs[name])) continue;
      if (same(was[name], ours[name])) {
        if (theirs[name]) {
          repo.put(name, ...theirs[name]);
          index[name] = theirs[name];
        } else {
          repo.take(name);
          delete index[name];
        }
        continue;
      }
      io.out("Auto-merging " + name + "\n");
      const text = (tree) => (tree[name] ? repo.load(tree[name][0]) : "");
      const merged = weave(rowsOf(text(was)), rowsOf(text(ours)), rowsOf(text(theirs)), label);
      const data = merged.rows.join("\n") + "\n";
      const saved = repo.save("blob", data);
      repo.put(name, saved, (ours[name] || theirs[name])[1]);
      index[name] = [saved, false];
      if (merged.clash) {
        clash.push(name);
        index[name].push("clash");
        io.out("CONFLICT (" + (was[name] ? "content" : "add/add") + "): Merge conflict in " + name + "\n");
      }
    }
    repo.index = index;
    if (clash.length) {
      repo.write("MERGE_HEAD", id + "\n");
      repo.write("MERGE_MSG", message + "\n");
      io.out("Automatic merge failed; fix conflicts and then commit the result.\n");
      return 1;
    }
    const made = record(sh, repo, index, [mine, id], message, who(sh, repo));
    repo.commit = made;
    io.out("Merge made by the 'ort' strategy.\n" + summary(repo, changes(ours, repo.tree(made)), { graph: true }));
    return 0;
  }
  // Puts two sets of changes to the same lines together, marking the parts that disagree.
  function weave(base, a, b, label) {
    const match = (x, y) => { const table = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0)); for (let i = x.length - 1; i >= 0; i -= 1) for (let j = y.length - 1; j >= 0; j -= 1) table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]); const pairs = new Map(); let [i, j] = [0, 0]; while (i < x.length && j < y.length) if (x[i] === y[j]) pairs.set(i++, j++); else if (table[i + 1][j] >= table[i][j + 1]) i += 1; else j += 1; return pairs; };
    const [toA, toB] = [match(base, a), match(base, b)];
    const rows = [];
    let [i, j, k, clash] = [0, 0, 0, false];
    for (;;) {
      let next = i;
      while (next < base.length && !(toA.has(next) && toB.has(next))) next += 1;
      const [endA, endB] = next < base.length ? [toA.get(next), toB.get(next)] : [a.length, b.length];
      const [old, mine, yours] = [base.slice(i, next), a.slice(j, endA), b.slice(k, endB)].map((part) => part.join("\n"));
      const [partA, partB] = [a.slice(j, endA), b.slice(k, endB)];
      if (mine === yours || yours === old) rows.push(...partA);
      else if (mine === old) rows.push(...partB);
      else {
        clash = true;
        rows.push("<<<<<<< HEAD", ...partA, "=======", ...partB, ">>>>>>> " + label);
      }
      if (next >= base.length) break;
      rows.push(base[next]);
      [i, j, k] = [next + 1, endA + 1, endB + 1];
    }
    return { rows, clash };
  }

  const urlOf = (repo, name) => (repo.config().find(([key]) => key === "remote." + name + ".url") || [])[1];
  function* fetchFrom(sh, repo, name, io) {
    const url = urlOf(repo, name);
    if (!url) throw fatal("'" + name + "' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.");
    const far = yield* remote(sh, url, io);
    let said = "";
    for (const branch of far.branches()) {
      const id = far.ref("heads/" + branch);
      const had = repo.ref("remotes/" + name + "/" + branch);
      if (had === id) continue;
      carry(far, repo, id);
      repo.write("refs/remotes/" + name + "/" + branch, id + "\n");
      said += had ? "   " + short(had) + ".." + short(id) + "  " + branch.padEnd(10) + " -> " + name + "/" + branch + "\n" : " * [new branch]      " + branch.padEnd(10) + " -> " + name + "/" + branch + "\n";
    }
    if (said) io.err("From " + url.replace(/\.git\/?$/, "") + "\n" + said);
    repo.write("FETCH_HEAD", "");
    return far;
  }

  const COMMANDS = {
    init(sh, args, io) {
      const opts = options(args, "-b --initial-branch");
      const at = sh.files.absolute(sh, opts.rest[0] || ".").replace(/(.)\/$/, "$1");
      const bare = opts.has("--bare");
      const again = sh.m.files.has(at + (bare ? "" : "/.git") + "/HEAD");
      const branch = opts.get("-b", "--initial-branch") || setting(sh, null, "init.defaultBranch");
      if (!again) {
        if (!branch) io.err(hints("Using 'master' as the name for the initial branch. This default branch name\nwill change to \"main\" in Git 3.0. To configure the initial branch name\nto use in all of your new repositories, which will suppress this warning,\ncall:\n\n\tgit config --global init.defaultBranch <name>\n\nNames commonly chosen instead of 'master' are 'main', 'trunk' and\n'development'. The just-created branch can be renamed via this command:\n\n\tgit branch -m <name>\n\nDisable this message with \"git config set advice.defaultBranchName false\"") + "\n");
        create(sh.m, sh, at, { bare, branch: branch || "master" });
      }
      io.out((again ? "Reinitialized existing" : "Initialized empty") + " Git repository in " + at + (bare ? "" : "/.git").replace(/^$/, "") + "/\n");
      return 0;
    },

    *clone(sh, args, io) {
      const opts = options(args, "-b --branch -o --origin --depth");
      const [url, said] = opts.rest;
      if (!url) throw fatal("You must specify a repository to clone.");
      const local = !/^[^/]*:|^https?:/.test(url);
      const name = said || url.replace(/\/$/, "").split(/[/:]/).pop().replace(/\.git$/, "");
      const at = sh.files.absolute(sh, name).replace(/(.)\/$/, "$1");
      if (sh.m.files.has(at) && (!sh.m.files.has(at, "d") || sh.m.files.get(ROOT, at).kids.size)) throw fatal("destination path '" + name + "' already exists and is not an empty directory.");
      if (local && !["", ".git", "/.git"].some((end) => sh.m.files.has(sh.files.absolute(sh, url) + end + "/HEAD"))) throw fatal("repository '" + url + "' does not exist");
      io.err("Cloning into '" + name + "'...\n");
      const far = yield* remote(sh, url, io);
      const head = opts.get("-b", "--branch") || far.head;
      const tip = far.ref("heads/" + head);
      if (opts.get("-b", "--branch") && !tip) throw fatal("Remote branch " + head + " not found in upstream origin");
      const repo = create(sh.m, sh, at, { branch: head });
      const full = local ? sh.files.absolute(sh, url).replace(/(.)\/$/, "$1") : url;
      repo.write("config", repo.text("config") + '[remote "origin"]\n\turl = ' + full + "\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n" + '[branch "' + head + '"]\n\tremote = origin\n\tmerge = refs/heads/' + head + "\n");
      if (!far.branches().length) {
        io.err("warning: You appear to have cloned an empty repository.\n" + (local ? "done.\n" : ""));
        return 0;
      }
      for (const branch of far.branches()) {
        const id = far.ref("heads/" + branch);
        carry(far, repo, id);
        repo.write("refs/remotes/origin/" + branch, id + "\n");
      }
      if (!local) {
        const all = new Set(far.branches().flatMap((branch) => far.past(far.ref("heads/" + branch)).flatMap((one) => [one.id, ...Object.values(one.tree).map(([id]) => id)])));
        const n = all.size + far.past(tip).length;
        io.err("remote: Enumerating objects: " + n + ", done.\nremote: Counting objects: 100% (" + n + "/" + n + "), done.\nremote: Total " + n + " (delta 0), reused 0 (delta 0), pack-reused 0 (from 0)\nReceiving objects: 100% (" + n + "/" + n + "), done.\n");
      }
      if (tip) {
        repo.checkout("", tip);
        repo.commit = tip;
      }
      if (local) io.err("done.\n");
      return 0;
    },

    status(sh, args, io) {
      const repo = open(sh);
      if (!repo.work) throw fatal("this operation must be run in a work tree");
      const opts = options(args);
      if (!opts.has("-s", "--short", "--porcelain", "-b", "--branch") && !args.includes("-sb")) {
        io.out(status(repo));
        return 0;
      }
      const { staged, loose, fresh, clash } = look(repo);
      if (opts.has("-b", "--branch")) {
        const at = distance(repo);
        const far = at && [at.ahead && "ahead " + at.ahead, at.behind && "behind " + at.behind].filter(Boolean).join(", ");
        io.out("## " + (repo.commit ? repo.head : "No commits yet on " + repo.head) + (at ? "..." + at.up.ref + (far ? " [" + far + "]" : "") : "") + "\n");
      }
      const rows = new Map(clash.map((name) => [name, "UU"]));
      for (const one of staged) rows.set((one.from ? one.from + " -> " : "") + one.name, LETTER[one.kind] + " ");
      for (const one of loose) {
        const key = [...rows.keys()].find((each) => each === one.name || each.endsWith(" -> " + one.name)) || one.name;
        rows.set(key, (rows.get(key) || "  ")[0] + LETTER[one.kind]);
      }
      io.out([...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, two]) => two + " " + name + "\n").join("") + fresh.map((name) => "?? " + name + "\n").join(""));
      return 0;
    },

    add(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      const all = opts.has("-A", "--all", "-u", "--update");
      if (!opts.rest.length && !all) {
        io.err("Nothing specified, nothing added.\n" + hints("Maybe you wanted to say 'git add .'?\nDisable this message with \"git config set advice.addEmptyPathspec false\"") + "\n");
        return 0;
      }
      const { index } = repo;
      const now = repo.files();
      const paths = opts.rest.length ? opts.rest : [repo.work];
      const barred = [];
      for (const said of paths) {
        const at = inRepo(sh, repo, said);
        const hits = [...new Set([...Object.keys(now), ...Object.keys(index)])].filter((name) => under(name, at));
        if (!hits.length && !sh.m.files.has(repo.work + "/" + at, "d")) throw fatal("pathspec '" + said + "' did not match any files");
        if (at && repo.ignored(at) && !index[at] && !opts.has("-f", "--force")) {
          barred.push(said);
          continue;
        }
        for (const name of hits) {
          if (!now[name]) delete index[name];
          else if (index[name] || (!opts.has("-u", "--update") && (opts.has("-f", "--force") || !repo.ignored(name)))) {
            if (!sh.m.files.may(sh, now[name].node, 4)) throw new Quit("error: open(\"" + name + "\"): Permission denied\nerror: unable to index file '" + name + "'\nfatal: adding files failed");
            index[name] = [repo.save("blob", now[name].data), now[name].x];
          }
        }
      }
      repo.index = index;
      if (barred.length) throw new Quit("The following paths are ignored by one of your .gitignore files:\n" + barred.join("\n") + "\n" + hints("Use -f if you really want to add them.\nDisable this message with \"git config set advice.addIgnoredFile false\""), 1);
      return 0;
    },

    *commit(sh, args, io) {
      const repo = open(sh);
      const opts = options(args.flatMap((arg) => (/^-[aqsv]+m$/.test(arg) ? [...arg.slice(1)].map((one) => "-" + one) : [arg])), "-m --message -F --file --author");
      const seen = look(repo);
      if (seen.clash.length) {
        io.out(seen.clash.map((name) => "U\t" + name + "\n").join(""));
        throw new Quit("error: Committing is not possible because you have unmerged files.\n" + hints("Fix them up in the work tree, and then use 'git add/rm <file>'\nas appropriate to mark resolution and make a commit.") + "\nfatal: Exiting because of an unresolved conflict.");
      }
      const { index } = repo;
      const take = opts.has("-a", "--all") ? seen.loose : [];
      if (opts.rest.length) {
        const ats = opts.rest.map((said) => { const at = inRepo(sh, repo, said); if (!Object.keys(index).some((name) => under(name, at))) throw new Quit("error: pathspec '" + said + "' did not match any file(s) known to git", 1); return at; });
        take.push(...seen.loose.filter((one) => ats.some((at) => under(one.name, at))));
      }
      for (const one of take) {
        if (one.kind === "deleted") delete index[one.name];
        else index[one.name] = [repo.save("blob", seen.now[one.name].data), seen.now[one.name].x];
      }
      const amend = opts.has("--amend");
      const last = repo.commit;
      if (amend && !last) throw fatal("You have nothing to amend.");
      const merging = repo.has("MERGE_HEAD");
      const parents = amend ? repo.read(last).parents : [...(last ? [last] : []), ...(merging ? [repo.text("MERGE_HEAD").trim()] : [])];
      const list = changes(repo.tree(parents[0]), index);
      if (!amend && !merging && !list.length && !opts.has("--allow-empty")) {
        io.out(status(repo, { initial: "Initial commit" }));
        return 1;
      }
      const author = who(sh, repo);
      let message = (opts.all["-m"] || opts.all["--message"] || []).join("\n\n");
      if (!opts.has("-m", "--message")) {
        const start = amend ? repo.read(last).message : merging ? repo.text("MERGE_MSG") : "\n";
        if (opts.has("--no-edit")) message = start;
        else {
          const notes = "\n# Please enter the commit message for your changes. Lines starting\n# with '#' will be ignored, and an empty message aborts the commit.\n#\n" + status(repo).trimEnd().split("\n").map((line) => ("# " + line).trimEnd()).join("\n") + "\n#\n";
          const text = sh.quiet || io.quiet ? null : yield { edit: repo.dir + "/COMMIT_EDITMSG", text: start + notes.replace(/^\n/, "") };
          message = (text || "").split("\n").filter((line) => line[0] !== "#").join("\n").trim();
        }
      }
      if (!message.trim()) throw new Quit("Aborting commit due to empty commit message.", 1);
      repo.index = index;
      const id = record(sh, repo, index, parents, message, author);
      repo.commit = id;
      repo.write("COMMIT_EDITMSG", message + "\n");
      repo.drop("MERGE_HEAD");
      repo.drop("MERGE_MSG");
      if (!opts.has("-q", "--quiet")) io.out("[" + repo.head.replace(/^([0-9a-f]{40})$/, "detached HEAD") + (parents.length ? "" : " (root-commit)") + " " + short(id) + "] " + message.split("\n")[0] + "\n" + (amend ? " Date: " + when(sh.world.now, sh.m) + "\n" : "") + (merging ? "" : summary(repo, list)));
      return 0;
    },

    *push(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      const set = opts.has("-u", "--set-upstream");
      const up = upstream(repo);
      let [name, said] = opts.rest;
      if (!name) {
        const names = [...new Set(repo.config().filter(([key]) => /^remote\..*\.url$/.test(key)).map(([key]) => key.split(".")[1]))];
        name = up ? up.far : names.includes("origin") ? "origin" : names.length === 1 ? names[0] : "";
        if (!name) throw fatal("No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>\n");
        if (!up) throw fatal("The current branch " + repo.head + " has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream " + name + " " + repo.head + "\n\nTo have this happen automatically for branches without a tracking\nupstream, see 'push.autoSetupRemote' in 'git help config'.\n");
      } else if (!said && !up) throw fatal("The current branch " + repo.head + " has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream " + name + " " + repo.head + "\n\nTo have this happen automatically for branches without a tracking\nupstream, see 'push.autoSetupRemote' in 'git help config'.\n");
      const [from, to = from] = (said || repo.head).replace("HEAD", repo.head).split(":");
      const url = urlOf(repo, name) || (/[/:]/.test(name) ? name : "");
      if (!url) throw fatal("'" + name + "' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.");
      const id = repo.ref("heads/" + from);
      if (!id) throw new Quit("error: src refspec " + from + " does not match any\nerror: failed to push some refs to '" + url + "'", 1);
      const far = yield* remote(sh, url, io);
      const had = far.ref("heads/" + to);
      const track = () => {
        if (!set) return;
        repo.write("config", setConfig(setConfig(repo.text("config"), "branch." + from + ".remote", name), "branch." + from + ".merge", "refs/heads/" + to));
        io.out("branch '" + from + "' set up to track '" + name + "/" + to + "'.\n");
      };
      if (had === id) {
        io.err("Everything up-to-date\n");
        track();
        return 0;
      }
      const force = opts.has("-f", "--force", "--force-with-lease");
      if (had && !force && !repo.past(id).some((one) => one.id === had)) {
        const known = repo.has("objects/" + had.slice(0, 2) + "/" + had.slice(2));
        io.err("To " + url + "\n ! [rejected]        " + from + " -> " + to + (known ? " (non-fast-forward)" : " (fetch first)") + "\nerror: failed to push some refs to '" + url + "'\n" + hints(known ? "Updates were rejected because the tip of your current branch is behind\nits remote counterpart. If you want to integrate the remote changes,\nuse 'git pull' before pushing again.\nSee the 'Note about fast-forwards' in 'git push --help' for details." : "Updates were rejected because the remote contains work that you do not\nhave locally. This is usually caused by another repository pushing to\nthe same ref. If you want to integrate the remote changes, use\n'git pull' before pushing again.\nSee the 'Note about fast-forwards' in 'git push --help' for details.") + "\n");
        return 1;
      }
      if (far.work && far.head === to) throw new Quit("remote: error: refusing to update checked out branch: refs/heads/" + to + "\nTo " + url + "\n ! [remote rejected] " + from + " -> " + to + " (branch is currently checked out)\nerror: failed to push some refs to '" + url + "'", 1);
      try {
        carry(repo, far, id);
        far.write("refs/heads/" + to, id + "\n");
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        throw new Quit("error: insufficient permission for adding an object to repository database ./objects\nfatal: failed to write object\nerror: remote unpack failed: unpack-objects abnormal exit\nTo " + url + "\n ! [remote rejected] " + from + " -> " + to + " (unpacker error)\nerror: failed to push some refs to '" + url + "'", 1);
      }
      repo.write("refs/remotes/" + name + "/" + to, id + "\n");
      io.err("To " + url + "\n" + (had ? (repo.past(id).some((one) => one.id === had) ? "   " + short(had) + ".." + short(id) + "  " : " + " + short(had) + "..." + short(id) + " ") + from + " -> " + to + (repo.past(id).some((one) => one.id === had) ? "" : " (forced update)") : " * [new branch]      " + from + " -> " + to) + "\n");
      track();
      return 0;
    },

    *fetch(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      yield* fetchFrom(sh, repo, opts.rest[0] || (upstream(repo) || { far: "origin" }).far, io);
      return 0;
    },

    *pull(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      const up = upstream(repo);
      const [name = up && up.far, branch = up && up.name] = opts.rest;
      if (!name || !branch) {
        if (name && urlOf(repo, name)) yield* fetchFrom(sh, repo, name, io);
        throw new Quit("There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\nSee git-pull(1) for details.\n\n    git pull <remote> <branch>\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=<remote>/<branch> " + repo.head + "\n", 1);
      }
      yield* fetchFrom(sh, repo, name, io);
      const id = repo.ref("remotes/" + name + "/" + branch);
      if (!id) throw fatal("couldn't find remote ref " + branch);
      const mine = repo.commit;
      const base = mine && repo.base(mine, id);
      if (mine && base !== mine && base !== id) {
        const rebase = opts.has("--rebase", "-r") || (!opts.has("--no-rebase", "--ff-only") && /^(?:true|yes)$/.test(setting(sh, repo, "pull.rebase") || ""));
        const chosen = opts.has("--rebase", "-r", "--no-rebase", "--ff-only", "--ff", "--no-ff") || setting(sh, repo, "pull.rebase") || setting(sh, repo, "pull.ff");
        if (!chosen) throw new Quit(hints("You have divergent branches and need to specify how to reconcile them.\nYou can do so by running one of the following commands sometime before\nyour next pull:\n\n  git config pull.rebase false  # merge\n  git config pull.rebase true   # rebase\n  git config pull.ff only       # fast-forward only\n\nYou can replace \"git config\" with \"git config --global\" to set a default\npreference for all repositories. You can also pass --rebase, --no-rebase,\nor --ff-only on the command line to override the configured default per\ninvocation.") + "\nfatal: Need to specify how to reconcile divergent branches.");
        if (rebase) {
          const mineOnly = repo.past(mine).filter((one) => !repo.past(id).some((each) => each.id === one.id)).reverse();
          const seen = look(repo);
          if (seen.staged.length || seen.loose.length) throw new Quit("error: cannot pull with rebase: You have unstaged changes.\nerror: Please commit or stash them.");
          let at = id;
          for (const one of mineOnly) {
            const tree = { ...repo.tree(at) };
            for (const change of changes(repo.tree(one.parents[0]), one.tree)) {
              if (!same(repo.tree(at)[change.from || change.name], change.was)) throw new Quit("CONFLICT (content): Merge conflict in " + change.name + "\nerror: could not apply " + short(one.id) + "... " + one.message.trim(), 1);
              if (change.from) delete tree[change.from];
              if (change.now) tree[change.name] = change.now;
              else delete tree[change.name];
            }
            at = record(sh, repo, tree, [at], one.message, one.author);
          }
          repo.checkout(mine, at);
          repo.commit = at;
          io.err("Rebasing (" + mineOnly.length + "/" + mineOnly.length + ")Successfully rebased and updated refs/heads/" + repo.head + ".\n");
          return 0;
        }
      }
      return join(sh, repo, id, id, io, { ffOnly: opts.has("--ff-only"), message: "Merge branch '" + branch + "' of " + urlOf(repo, name).replace(/\.git$/, "") });
    },

    merge(sh, args, io) {
      const repo = open(sh);
      const opts = options(args, "-m");
      if (opts.has("--abort")) {
        if (!repo.has("MERGE_HEAD")) throw fatal("There is no merge to abort (MERGE_HEAD missing).");
        const { index } = repo;
        const tree = repo.tree(repo.commit);
        for (const name of Object.keys({ ...index, ...tree })) if (tree[name]) repo.put(name, ...tree[name]); else repo.take(name);
        repo.index = tree;
        repo.drop("MERGE_HEAD");
        repo.drop("MERGE_MSG");
        return 0;
      }
      if (opts.has("--continue")) {
        if (!repo.has("MERGE_HEAD")) throw fatal("There is no merge in progress (MERGE_HEAD missing).");
        return COMMANDS.commit(sh, ["--no-edit"], io);
      }
      if (look(repo).clash.length) throw new Quit("error: Merging is not possible because you have unmerged files.\n" + hints("Fix them up in the work tree, and then use 'git add/rm <file>'\nas appropriate to mark resolution and make a commit.") + "\nfatal: Exiting because of an unresolved conflict.");
      if (repo.has("MERGE_HEAD")) throw fatal("You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.");
      const [name] = opts.rest;
      const id = name && find(repo, name);
      if (!id) throw new Quit("merge: " + (name || "") + " - not something we can merge", 1);
      return join(sh, repo, id, name, io, { message: opts.get("-m") || "Merge branch '" + name + "'", ffOnly: opts.has("--ff-only") });
    },

    log(sh, args, io) {
      const repo = open(sh);
      const style = args.map((arg) => /^--(?:format|pretty)=(?:t?format:)?(.*)$/.exec(arg)).find(Boolean);
      args = args.filter((arg) => !/^--(?:format|pretty)=/.test(arg));
      const opts = options(args.flatMap((arg) => (/^-\d+$/.test(arg) ? ["-n", arg.slice(1)] : [arg])), "-n --max-count");
      if (!repo.commit) throw fatal("your current branch '" + repo.head + "' does not have any commits yet");
      const start = opts.rest[0] ? find(repo, opts.rest[0]) : repo.commit;
      if (!start) throw fatal("ambiguous argument '" + opts.rest[0] + "': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'");
      const all = repo.past(start).slice(0, Number(opts.get("-n", "--max-count") || Infinity));
      if (style && style[1] !== "oneline") {
        const parts = (one) => ({ H: one.id, h: short(one.id), s: one.message.split("\n")[0], n: "\n", "%": "%", an: one.author.replace(/ <.*/, ""), ae: one.author.replace(/^.*<|>$/g, "") });
        io.out(all.map((one) => style[1].replace(/%(an|ae|[Hhsn%])/g, (whole, key) => parts(one)[key]) + "\n").join(""));
      } else if (opts.has("--oneline") || style) {
        if (opts.has("--graph")) all.splice(0, all.length, ...byBranch(all));
        const drawn = opts.has("--graph") ? graphOf(all) : all.map(() => ["", []]);
        io.out(all.map((one, i) => drawn[i][0] + (style ? one.id : short(one.id)) + " " + one.message.split("\n")[0] + "\n" + drawn[i][1].map((row) => row + "\n").join("")).join(""));
      }
      else io.out(all.map((one) => describe(sh, one) + (opts.has("--stat") ? "\n" + summary(repo, changes(repo.tree(one.parents[0]), one.tree), { graph: true }).replace(/^ (?:create|delete|rename) .*\n/gm, "") : opts.has("-p", "--patch") ? "\n" + patch(repo, changes(repo.tree(one.parents[0]), one.tree)) : "")).join("\n"));
      return 0;
    },

    "ls-tree"(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      const id = find(repo, opts.rest[0] || "");
      if (!id) throw fatal("Not a valid object name " + (opts.rest[0] || ""));
      const names = Object.keys(repo.tree(id)).sort();
      io.out([...new Set(opts.has("-r") ? names : names.map((one) => one.split("/")[0]))].map((one) => one + "\n").join(""));
      return 0;
    },

    show(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      // main:tools.yml is a file, as it was in that commit.
      const file = /^([^:]*):(.+)$/.exec(opts.rest[0] || "");
      if (file && find(repo, file[1] || "HEAD")) {
        const kept = repo.tree(find(repo, file[1] || "HEAD"))[file[2]];
        if (!kept) throw fatal("path '" + file[2] + "' does not exist in '" + file[1] + "'");
        io.out(repo.load(kept[0]));
        return 0;
      }
      const id = find(repo, opts.rest[0] || "HEAD");
      if (!id) throw fatal(repo.commit ? "ambiguous argument '" + opts.rest[0] + "': unknown revision or path not in the working tree." : "your current branch '" + repo.head + "' does not have any commits yet");
      const one = { id, ...repo.read(id) };
      const list = changes(repo.tree(one.parents[0]), one.tree);
      io.out(describe(sh, one) + "\n" + (opts.has("--stat") ? summary(repo, list, { graph: true }).replace(/^ (?:create|delete|rename) .*\n/gm, "") : patch(repo, list)));
      return 0;
    },

    diff(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      const seen = look(repo);
      const ats = opts.rest.filter((one) => !find(repo, one)).map((said) => inRepo(sh, repo, said));
      const wanted = (one) => !ats.length || ats.some((at) => under(one.name, at));
      const from = opts.rest.map((one) => find(repo, one)).filter(Boolean);
      if (from.length) {
        if (opts.has("--stat", "--name-only") && from[1]) {
          const list = changes(repo.tree(from[0]), repo.tree(from[1])).filter(wanted);
          io.out(opts.has("--stat") ? summary(repo, list, { graph: true }).replace(/^ (?:create|delete|rename) .*\n/gm, "") : list.map((one) => one.name + "\n").join(""));
          return 0;
        }
        const next = from[1] ? repo.tree(from[1]) : Object.fromEntries(Object.entries(seen.now).filter(([name]) => seen.index[name]).map(([name, one]) => [name, [blobId(one.data), one.x]]));
        io.out(patch(repo, changes(repo.tree(from[0]), next).filter(wanted), from[1] ? null : (name) => (seen.now[name] || { data: "" }).data));
        return 0;
      }
      if (opts.has("--staged", "--cached")) io.out(patch(repo, seen.staged.filter(wanted)));
      else if (opts.has("--name-only")) io.out(seen.loose.filter(wanted).map((one) => one.name + "\n").join(""));
      else io.out(seen.clash.filter((name) => wanted({ name })).map((name) => combined(repo, name, seen.now[name].data)).join("") + patch(repo, seen.loose.filter(wanted), (name) => (seen.now[name] || { data: "" }).data));
      return 0;
    },

    restore(sh, args, io) {
      void io;
      const repo = open(sh);
      const opts = options(args, "-s --source");
      if (!opts.rest.length) throw fatal("you must specify path(s) to restore");
      const { index } = repo;
      const source = opts.get("-s", "--source") ? repo.tree(find(repo, opts.get("-s", "--source"))) : null;
      const staged = opts.has("--staged", "-S");
      const work = opts.has("--worktree", "-W") || !staged;
      const last = source || repo.tree(repo.commit);
      for (const said of opts.rest) {
        const at = inRepo(sh, repo, said);
        const names = Object.keys({ ...(staged ? { ...last, ...index } : source || index) }).filter((name) => under(name, at));
        if (!names.length) throw new Quit("error: pathspec '" + said + "' did not match any file(s) known to git", 1);
        for (const name of names) {
          if (staged) {
            if (last[name]) index[name] = last[name];
            else delete index[name];
          }
          const want = staged || source ? last[name] : index[name];
          if (work && want) repo.put(name, want[0], want[1]);
        }
      }
      if (staged) repo.index = index;
      return 0;
    },

    rm(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      const { index } = repo;
      const seen = look(repo);
      for (const said of opts.rest) {
        const at = inRepo(sh, repo, said);
        const names = Object.keys(index).filter((name) => under(name, at));
        if (!names.length) throw fatal("pathspec '" + said + "' did not match any files");
        if (!index[at] && !opts.has("-r")) throw fatal("not removing '" + said + "' recursively without -r");
        for (const name of names) {
          if (!opts.has("--cached", "-f", "--force") && seen.loose.some((one) => one.name === name && one.kind === "modified")) throw new Quit("error: the following file has local modifications:\n    " + name + "\n(use --cached to keep the file, or -f to force removal)", 1);
          if (!opts.has("--cached", "-f", "--force") && seen.staged.some((one) => one.name === name)) throw new Quit("error: the following file has changes staged in the index:\n    " + name + "\n(use --cached to keep the file, or -f to force removal)", 1);
          delete index[name];
          if (!opts.has("--cached")) repo.take(name);
          io.out("rm '" + name + "'\n");
        }
      }
      repo.index = index;
      return 0;
    },

    mv(sh, args, io) {
      void io;
      const repo = open(sh);
      const opts = options(args);
      if (opts.rest.length < 2) throw new Quit("usage: git mv [-v] [-f] [-n] [-k] <source> <destination>\n   or: git mv [-v] [-f] [-n] [-k] <source>... <destination-directory>", 129);
      const [from, to] = [inRepo(sh, repo, opts.rest[0]), inRepo(sh, repo, opts.rest[1])];
      const { index } = repo;
      const into = sh.m.files.has(repo.work + "/" + to, "d") ? (to ? to + "/" : "") + from.split("/").pop() : to;
      const names = Object.keys(index).filter((name) => under(name, from));
      if (!names.length) throw fatal((sh.m.files.has(repo.work + "/" + from) ? "not under version control" : "bad source") + ", source=" + from + ", destination=" + into);
      for (const name of names) {
        const next = into + name.slice(from.length);
        const data = repo.files()[name];
        const was = index[name];
        delete index[name];
        repo.put(next, was[0], was[1]);
        if (data) sh.m.files.write(sh, repo.work + "/" + next, data.data);
        repo.take(name);
        index[next] = was;
      }
      repo.index = index;
      return 0;
    },

    branch(sh, args, io) {
      const repo = open(sh);
      const opts = options(args, "-u --set-upstream-to");
      const [name, other] = opts.rest;
      if (opts.has("--show-current")) {
        if (!/^[0-9a-f]{40}$/.test(repo.head)) io.out(repo.head + "\n");
        return 0;
      }
      if (opts.has("-u", "--set-upstream-to")) {
        const [far, ...rest] = opts.get("-u", "--set-upstream-to").split("/");
        if (!repo.ref("remotes/" + far + "/" + rest.join("/"))) throw fatal("the requested upstream branch '" + far + "/" + rest.join("/") + "' does not exist");
        repo.write("config", setConfig(setConfig(repo.text("config"), "branch." + (name || repo.head) + ".remote", far), "branch." + (name || repo.head) + ".merge", "refs/heads/" + rest.join("/")));
        io.out("branch '" + (name || repo.head) + "' set up to track '" + far + "/" + rest.join("/") + "'.\n");
        return 0;
      }
      if (opts.has("-d", "-D", "--delete")) {
        for (const one of opts.rest) {
          const id = repo.ref("heads/" + one);
          if (!id) throw new Quit("error: branch '" + one + "' not found", 1);
          if (one === repo.head) throw new Quit("error: cannot delete branch '" + one + "' used by worktree at '" + repo.work + "'", 1);
          if (!opts.has("-D") && !repo.past(repo.commit).some((each) => each.id === id)) throw new Quit("error: the branch '" + one + "' is not fully merged\n" + hints("If you are sure you want to delete it, run 'git branch -D " + one + "'\nDisable this message with \"git config set advice.forceDeleteBranch false\""), 1);
          repo.drop("refs/heads/" + one);
          io.out("Deleted branch " + one + " (was " + short(id) + ").\n");
        }
        return 0;
      }
      if (opts.has("-m", "-M", "--move")) {
        const [from, to] = other ? [name, other] : [repo.head, name];
        const id = repo.ref("heads/" + from);
        if (id) {
          repo.write("refs/heads/" + to, id + "\n");
          if (from !== to) repo.drop("refs/heads/" + from);
        }
        if (from === repo.head) repo.write("HEAD", "ref: refs/heads/" + to + "\n");
        repo.write("config", repo.text("config").replace('[branch "' + from + '"]', '[branch "' + to + '"]'));
        return 0;
      }
      if (name) {
        if (repo.ref("heads/" + name)) throw fatal("a branch named '" + name + "' already exists");
        const id = find(repo, other || "HEAD");
        if (!id) throw fatal("not a valid object name: '" + (other || repo.head) + "'");
        repo.write("refs/heads/" + name, id + "\n");
        return 0;
      }
      const mine = opts.has("-r") ? [] : repo.branches();
      const far = opts.has("-a", "--all", "-r") ? repo.branches("remotes") : [];
      const wide = Math.max(0, ...mine.map((one) => one.length));
      io.out(mine.map((one) => (one === repo.head ? "* " : "  ") + (opts.has("-v", "-vv") ? one.padEnd(wide) + " " + short(repo.ref("heads/" + one)) + " " + repo.read(repo.ref("heads/" + one)).message.split("\n")[0] : one) + "\n").join("") + far.map((one) => "  " + (opts.has("-r") ? "" : "remotes/") + one + "\n").join(""));
      return 0;
    },

    switch(sh, args, io) {
      const repo = open(sh);
      const opts = options(args, "-c --create -C");
      const fresh = opts.get("-c", "--create", "-C");
      const name = fresh || (opts.rest[0] === "-" ? repo.text("PREVIOUS").trim() : opts.rest[0]);
      if (!name) throw fatal("missing branch or commit argument");
      const was = repo.head;
      if (fresh) {
        if (repo.ref("heads/" + name) && !opts.has("-C")) throw fatal("a branch named '" + name + "' already exists");
        const id = opts.rest[0] ? find(repo, opts.rest[0]) : repo.commit;
        if (id && id !== repo.commit) repo.checkout(repo.commit, id);
        if (id) repo.write("refs/heads/" + name, id + "\n");
        repo.write("HEAD", "ref: refs/heads/" + name + "\n");
        repo.write("PREVIOUS", was + "\n");
        io.err("Switched to a new branch '" + name + "'\n");
        return 0;
      }
      let id = repo.ref("heads/" + name);
      const far = !id && repo.branches("remotes").find((one) => one.replace(/^[^/]*\//, "") === name);
      if (!id && !far) throw fatal("invalid reference: " + name);
      if (name === was) {
        io.err("Already on '" + name + "'\n");
        io.out(tracking(repo));
        return 0;
      }
      if (far) {
        id = repo.ref("remotes/" + far);
        repo.write("refs/heads/" + name, id + "\n");
        repo.write("config", setConfig(setConfig(repo.text("config"), "branch." + name + ".remote", far.split("/")[0]), "branch." + name + ".merge", "refs/heads/" + name));
      }
      const lost = repo.checkout(repo.commit, id);
      if (lost.length) throw new Quit("error: Your local changes to the following files would be overwritten by checkout:\n" + lost.map((one) => "\t" + one + "\n").join("") + "Please commit your changes or stash them before you switch branches.\nAborting", 1);
      repo.write("HEAD", "ref: refs/heads/" + name + "\n");
      repo.write("PREVIOUS", was + "\n");
      if (far) io.out("branch '" + name + "' set up to track '" + far + "'.\n");
      io.err("Switched to " + (far ? "a new branch" : "branch") + " '" + name + "'\n");
      io.out(look(repo).staged.map((one) => LETTER[one.kind] + "\t" + one.name + "\n").join("") + (far ? "" : tracking(repo)));
      return 0;
    },

    checkout(sh, args, io) {
      const opts = options(args, "-b -B");
      if (opts.has("-b", "-B")) return COMMANDS.switch(sh, ["-c", opts.get("-b", "-B"), ...opts.rest], io);
      const repo = open(sh);
      const [name] = opts.rest;
      if (!args.includes("--") && name && (repo.ref("heads/" + name) || repo.branches("remotes").some((one) => one.replace(/^[^/]*\//, "") === name))) return COMMANDS.switch(sh, [name], io);
      if (args.includes("--") || sh.m.files.has(sh.files.absolute(sh, name || "."))) return COMMANDS.restore(sh, opts.rest, io);
      throw new Quit("error: pathspec '" + name + "' did not match any file(s) known to git", 1);
    },

    reset(sh, args, io) {
      const repo = open(sh);
      const opts = options(args);
      const id = opts.rest[0] ? find(repo, opts.rest[0]) : repo.commit;
      if (!id) return COMMANDS.restore(sh, ["--staged", ...opts.rest], io);
      const was = repo.commit;
      if (opts.has("--hard")) {
        const { index } = repo;
        const tree = repo.tree(id);
        for (const name of Object.keys({ ...index, ...tree })) if (tree[name]) repo.put(name, ...tree[name]); else repo.take(name);
        repo.index = tree;
        repo.commit = id;
        io.out("HEAD is now at " + short(id) + " " + repo.read(id).message.split("\n")[0] + "\n");
        return 0;
      }
      if (!opts.has("--soft")) repo.index = repo.tree(id);
      if (id !== was) repo.commit = id;
      const { loose } = look(repo);
      if (!opts.has("--soft") && loose.length) io.out("Unstaged changes after reset:\n" + loose.map((one) => LETTER[one.kind] + "\t" + one.name + "\n").join(""));
      return 0;
    },

    remote(sh, args, io) {
      const repo = open(sh);
      const [what, name, url] = args.filter((arg) => arg[0] !== "-");
      const all = repo.config().filter(([key]) => /^remote\..*\.url$/.test(key)).map(([key, value]) => [key.slice(7, -4), value]);
      if (!what || (what === "show" && !name)) {
        io.out(all.map(([one, at]) => (args.includes("-v") ? one + "\t" + at + " (fetch)\n" + one + "\t" + at + " (push)\n" : one + "\n")).join(""));
        return 0;
      }
      const there = all.some(([one]) => one === name);
      if (what === "add") {
        if (!url) throw new Quit("usage: git remote add [<options>] <name> <url>", 129);
        if (there) throw new Quit("error: remote " + name + " already exists.", 3);
        repo.write("config", repo.text("config") + '[remote "' + name + '"]\n\turl = ' + url + "\n\tfetch = +refs/heads/*:refs/remotes/" + name + "/*\n");
        return 0;
      }
      if (!there) throw new Quit("error: No such remote" + (what === "get-url" || what === "set-url" ? " '" + name + "'" : ": '" + name + "'"), 2);
      if (what === "get-url") io.out(urlOf(repo, name) + "\n");
      else if (what === "set-url") repo.write("config", setConfig(repo.text("config"), "remote." + name + ".url", url));
      else if (what === "remove" || what === "rm") {
        let skip = false;
        repo.write("config", lines(repo.text("config")).filter((line) => { if (/^\[/.test(line)) skip = line === '[remote "' + name + '"]' || (/^\[branch/.test(line) && upstream(repo) && upstream(repo).far === name); return !skip; }).join("\n") + "\n");
        for (const branch of repo.branches("remotes")) if (branch.startsWith(name + "/")) repo.drop("refs/remotes/" + branch);
      } else throw new Quit("error: unknown subcommand: `" + what + "'", 129);
      return 0;
    },

    *config(sh, args, io) {
      const said = args.map((arg) => arg);
      const verb = /^(?:get|set|unset|list|edit)$/.test(said[0]) ? "--" + said.shift() : "";
      const opts = options(said, "");
      const global = opts.has("--global");
      const system = opts.has("--system");
      let repo = null;
      try {
        repo = open(sh);
      } catch (error) {
        if (!(error instanceof Quit)) throw error;
      }
      const path = system ? "/etc/gitconfig" : homeConfig(sh);
      const read = () => (global || system ? sh.m.files.text(path) : repo ? repo.text("config") : "");
      const save = (text) => { if (global || system) sh.files.write(sh, path, text); else if (repo) repo.write("config", text); else throw fatal("not in a git directory"); };
      const [key, value] = opts.rest;
      if (verb === "--list" || opts.has("--list", "-l")) {
        const all = global || system || opts.has("--local") ? parseConfig(read()) : [...parseConfig(sh.m.files.text(homeConfig(sh))), ...(repo ? repo.config() : [])];
        io.out(all.map(([name, one]) => name + "=" + one + "\n").join(""));
        return 0;
      }
      if (verb === "--edit" || opts.has("--edit", "-e")) {
        const text = yield { edit: global ? path : repo.dir + "/config", text: read() };
        if (text !== null) save(text);
        return 0;
      }
      if (!key) throw new Quit("usage: git config list [<file-option>] [<display-option>] [--includes]\n   or: git config get [<file-option>] [<display-option>] [--includes] [--all] <name>\n   or: git config set [<file-option>] [--type=<type>] [--all] <name> <value>", 129);
      if (!key.includes(".")) throw new Quit("error: key does not contain a section: " + key, 1);
      if (verb === "--unset" || opts.has("--unset", "--unset-all")) save(setConfig(read(), key, null));
      else if (value !== undefined) save(setConfig(read(), key, value, { more: opts.has("--add") }));
      else {
        const found = global || system ? (parseConfig(read()).filter(([name]) => name.toLowerCase() === key.toLowerCase()).pop() || [])[1] : setting(sh, repo, key);
        if (found === null || found === undefined) return 1;
        io.out(found + "\n");
      }
      return 0;
    },

    "ls-files"(sh, args, io) {
      void args;
      io.out(Object.keys(open(sh).index).map((name) => name + "\n").join(""));
      return 0;
    },
    "rev-parse"(sh, args, io) {
      const repo = open(sh);
      if (args.includes("--show-toplevel")) io.out(repo.work + "\n");
      else if (args.includes("--abbrev-ref")) io.out(repo.head + "\n");
      else {
        const id = find(repo, args.filter((arg) => arg[0] !== "-")[0] || "HEAD");
        if (!id) throw fatal("ambiguous argument '" + args[args.length - 1] + "': unknown revision or path not in the working tree.");
        io.out((args.includes("--short") ? short(id) : id) + "\n");
      }
      return 0;
    },
  };

  // The commit a name stands for: a branch, a remote branch, HEAD, HEAD~1 or the start of an ID.
  function find(repo, name) {
    const [, start, back] = /^(.*?)(?:~(\d*)|\^)?$/.exec(name);
    let id = start === "HEAD" || start === "@" ? repo.commit : repo.ref("heads/" + start) || repo.ref("remotes/" + start) || "";
    if (!id && /^[0-9a-f]{4,40}$/.test(start)) id = ([...repo.branches().map((one) => repo.ref("heads/" + one)), ...repo.branches("remotes").map((one) => repo.ref("remotes/" + one))].flatMap((tip) => repo.past(tip)).find((one) => one.id.startsWith(start)) || { id: "" }).id;
    let steps = /[~^]/.test(name) ? Number(back || 1) : 0;
    while (id && steps) {
      id = repo.read(id).parents[0] || "";
      steps -= 1;
    }
    return id;
  }

  const USAGE = "usage: git [-v | --version] [-h | --help] [-C <path>] [-c <name>=<value>]\n           [--git-dir=<path>] [--work-tree=<path>] <command> [<args>]\n\nThese are common Git commands used in various situations:\n\nstart a working area (see also: git help tutorial)\n   clone      Clone a repository into a new directory\n   init       Create an empty Git repository or reinitialize an existing one\n\nwork on the current change (see also: git help everyday)\n   add        Add file contents to the index\n   mv         Move or rename a file, a directory, or a symlink\n   restore    Restore working tree files\n   rm         Remove files from the working tree and from the index\n\nexamine the history and state (see also: git help revisions)\n   diff       Show changes between commits, commit and working tree, etc\n   log        Show commit logs\n   show       Show various types of objects\n   status     Show the working tree status\n\ngrow, mark and tweak your common history\n   branch     List, create, or delete branches\n   commit     Record changes to the repository\n   merge      Join two or more development histories together\n   reset      Reset current HEAD to the specified state\n   switch     Switch branches\n\ncollaborate (see also: git help workflows)\n   fetch      Download objects and refs from another repository\n   pull       Fetch from and integrate with another repository or a local branch\n   push       Update remote refs along with associated objects\n";

  add("git", function* (sh, args, io) {
    let shell = sh;
    let rest = args;
    while (rest[0] === "-C") {
      const at = sh.files.absolute(sh, rest[1]);
      if (!sh.m.files.has(at, "d")) {
        io.err("fatal: cannot change to '" + rest[1] + "': No such file or directory\n");
        return 128;
      }
      shell = Object.create(sh, { cwd: { value: at } });
      rest = rest.slice(2);
    }
    const [name, ...more] = rest;
    if (name === "--version" || name === "-v" || name === "version") {
      io.out("git version " + VERSION + "\n");
      return 0;
    }
    if (!name || name === "help" || name === "--help") {
      io.out(USAGE);
      return name ? 0 : 1;
    }
    const run = Object.prototype.hasOwnProperty.call(COMMANDS, name) && COMMANDS[name];
    if (!run) {
      io.err("git: '" + name + "' is not a git command. See 'git --help'.\n");
      if (/^(?:stash|rebase|tag|bisect|cherry-pick|blame|revert|worktree|grep|apply|clean)$/.test(name)) sh.world.note("The simulator doesn't have git " + name + ". The labs don't need it.");
      return 1;
    }
    try {
      // -q leaves out everything but problems.
      const quiet = /^(?:init|clone|push|pull|fetch|merge|switch|checkout|reset)$/.test(name) && more.some((arg) => /^(?:-q|--quiet)$/.test(arg));
      const said = quiet ? { ...io, out() {}, err: (text) => { const left = text.split(/(?<=\n)/).filter((line) => /^(?:fatal|error|warning|hint):|rejected/.test(line)).join(""); if (left) io.err(left); } } : io;
      const done = run(shell, quiet ? more.filter((arg) => !/^(?:-q|--quiet)$/.test(arg)) : more, said);
      return done && typeof done === "object" ? yield* done : done;
    } catch (error) {
      if (!(error instanceof Quit)) {
        if (!(error instanceof Fail)) throw error;
        io.err("fatal: " + error.message + "\n");
        return 128;
      }
      io.err(error.message + "\n");
      return error.status;
    }
  }, { pkg: "git-core" });

  // Makes a repository with some history on a server, for a lab.
  RHEL.gitRepo = function (m, at, { commits = [], owner = "root", branch = "main" } = {}) {
    const repo = create(m, ROOT, at, { bare: true, branch });
    let last = "";
    let tree = {};
    commits.forEach(({ message, author = "Kim Lee <kim@lab.example.com>", files = {}, days = 0 }, i) => {
      tree = { ...tree };
      for (const [name, data] of Object.entries(files)) {
        if (data === null) delete tree[name];
        else tree[name] = [repo.save("blob", data), false];
      }
      last = repo.save("commit", { tree, parents: last ? [last] : [], author, time: m.world.now - (days || commits.length - i) * 86400000, message: message + "\n", depth: i + 1 });
    });
    if (last) repo.write("refs/heads/" + branch, last + "\n");
    const user = m.user(owner);
    if (user) m.files.walk(ROOT, at, (path, node) => { Object.assign(node, { uid: user.uid, gid: user.gid }); return true; });
    return repo;
  };
})(typeof globalThis === "undefined" ? window : globalThis);
