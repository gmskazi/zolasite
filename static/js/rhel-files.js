// The files of a simulated RHEL server, for the RHCSA and RHCE labs: directories, permissions, links and
// mounted file systems. rhel-shell.js reads commands, and the other rhel-*.js files are the commands.
//
//   const files = new RHEL.Files(world);
//   files.write(who, "/etc/motd", "Hello\n");      // `who` is { uid, gid, groups, umask, cwd }
//   files.read(who, "/etc/motd");
//
// A path is followed through whatever is mounted on it. A problem is thrown as a RHEL.Fail, with the words
// the real command would use, such as "Permission denied".
(function (root) {
  "use strict";

  const RHEL = root.RHEL || (root.RHEL = {});

  // What a command says when it can't go on. `status` is its exit status.
  class Fail extends Error {
    constructor(message, status = 1) {
      super(message);
      this.status = status;
    }
  }

  const NONE = "No such file or directory";
  const DENIED = "Permission denied";
  const NOT_DIR = "Not a directory";

  let count = 100;
  class Node {
    constructor(type, { mode, uid = 0, gid = 0, data = "", target = "", se = "unlabeled_t", time = 0, rdev = "" }) {
      count += 1;
      Object.assign(this, { ino: count, type, mode, uid, gid, target, se, time, rdev, links: 1, owner: "system_u" });
      if (type === "d") this.kids = new Map();
      else this.data = data;
    }

    get size() {
      if (this.type === "d") return this.kids.size > 40 ? 4096 : 6 + [...this.kids.keys()].reduce((sum, name) => sum + name.length + 12, 0);
      if (this.type === "l") return this.target.length;
      return this.bulk || new TextEncoder().encode(this.data).length;
    }
  }

  // A file system: one that a disk holds, one another server shares, or a temporary one.
  class Volume {
    constructor(kind, options = {}) {
      Object.assign(this, { kind, readonly: false, size: 0 }, options);
      this.root = options.root || new Node("d", { mode: options.mode || 0o755, se: options.se || "unlabeled_t", time: options.time || 0 });
    }
  }

  const ROOT = { uid: 0, gid: 0, groups: [0], umask: 0o022, cwd: "/" };

  class Files {
    constructor(world) {
      this.world = world;
      this.mounts = [];
    }

    // ---- Paths

    // The absolute path, with "." and ".." worked out by name.
    absolute(who, path) {
      const parts = [];
      for (const part of (path.startsWith("/") ? path : who.cwd + "/" + path).split("/")) {
        if (part === "..") parts.pop();
        else if (part && part !== ".") parts.push(part);
      }
      return "/" + parts.join("/");
    }

    // The file system mounted last at a path.
    mountAt(path) {
      return this.mounts.filter((mount) => mount.path === path).pop();
    }

    // The mount a path is on.
    mountOf(path) {
      return this.mounts.filter((mount) => path === mount.path || path.startsWith(mount.path === "/" ? "/" : mount.path + "/")).sort((a, b) => a.path.length - b.path.length || this.mounts.indexOf(a) - this.mounts.indexOf(b)).pop();
    }

    // Finds { node, parent, name, path }. `node` is null if only the last part is missing. With `follow`
    // false, a link at the end is the answer, not what it points to.
    find(who, path, follow = true, depth = 0) {
      if (depth > 20) throw new Fail("Too many levels of symbolic links");
      if (!path) throw new Fail(NONE);
      if (this.watch) this.watch(this.absolute(who, path));
      const wanted = this.absolute(who, path).split("/").filter(Boolean);
      let at = "/";
      let node = this.mountAt("/").volume.root;
      let parent = null;
      let name = "/";
      for (let i = 0; i < wanted.length; i += 1) {
        if (node.type !== "d") throw new Fail(NOT_DIR);
        if (!this.may(who, node, 1)) throw new Fail(DENIED);
        name = wanted[i];
        parent = node;
        const last = i === wanted.length - 1;
        const next = node.kids.get(name) || null;
        const here = (at === "/" ? "" : at) + "/" + name;
        if (!next && last) return { node: null, parent, name, path: here };
        if (!next) throw new Fail(NONE);
        if (next.type === "l" && (follow || !last)) {
          const target = next.target.startsWith("/") ? next.target : (at === "/" ? "" : at) + "/" + next.target;
          return this.find(who, target + (last ? "" : "/" + wanted.slice(i + 1).join("/")), follow, depth + 1);
        }
        const mount = next.type === "d" && this.mountAt(here);
        node = mount ? mount.volume.root : next;
        at = here;
      }
      if (/.\/$/.test(path) && node.type !== "d") throw new Fail(NOT_DIR);
      return { node, parent, name, path: at };
    }

    get(who, path, follow = true) {
      const { node } = this.find(who, path, follow);
      if (!node) throw new Fail(NONE);
      return node;
    }

    has(path, type) {
      try {
        const { node } = this.find(ROOT, path);
        return Boolean(node) && (!type || node.type === type);
      } catch (error) {
        return false;
      }
    }

    // ---- Permissions

    // `want` is 4 to read, 2 to write and 1 to go into or run.
    may(who, node, want) {
      if (who.uid === 0) return want !== 1 || node.type === "d" || Boolean(node.mode & 0o111);
      const shift = node.uid === who.uid ? 6 : who.groups.includes(node.gid) ? 3 : 0;
      return ((node.mode >> shift) & want) === want;
    }

    writable(path) {
      const mount = this.mountOf(path);
      if (mount && (mount.volume.readonly || mount.options.split(",").includes("ro"))) throw new Fail("Read-only file system");
    }

    // Adding to or taking from a directory. In a sticky one, only an owner can take a file away.
    mayChange(who, parent, node) {
      if (!this.may(who, parent, 3)) throw new Fail(DENIED);
      if (node && parent.mode & 0o1000 && who.uid && who.uid !== node.uid && who.uid !== parent.uid) throw new Fail("Operation not permitted");
    }

    // Who somebody counts as on a file system another server shares: root there is nobody in particular.
    as(who, path) {
      const mount = who.uid === 0 && this.mountOf(path);
      return mount && mount.volume.squash ? { ...who, uid: 65534, gid: 65534, groups: [65534] } : who;
    }

    // ---- Reading and writing

    read(who, path) {
      const node = this.get(who, path);
      if (node.type === "d") throw new Fail("Is a directory");
      if (!this.may(who, node, 4)) throw new Fail(DENIED);
      return node.live ? node.live() : node.data;
    }

    // The text of a file, or `otherwise` if it isn't there, for commands reading their own settings.
    text(path, otherwise = "") {
      try {
        return this.read(ROOT, path);
      } catch (error) {
        return otherwise;
      }
    }

    make(who, path, type, extra = {}) {
      const found = this.find(who, path, type !== "l");
      if (found.node) throw new Fail("File exists");
      this.writable(found.path);
      const me = this.as(who, found.path);
      this.mayChange(me, found.parent);
      const setgid = found.parent.mode & 0o2000;
      const usual = type === "d" ? 0o777 : 0o666;
      const node = new Node(type, {
        mode: type === "l" ? 0o777 : (usual & ~who.umask) | (type === "d" ? setgid : 0),
        uid: me.uid,
        gid: setgid ? found.parent.gid : me.gid,
        time: this.world.now,
        se: this.labelFor ? this.labelFor(found.path, type, found.parent) : found.parent.se,
        ...extra,
      });
      node.owner = who.uid === 0 && who.system ? "system_u" : "unconfined_u";
      found.parent.kids.set(found.name, node);
      found.parent.time = this.world.now;
      return node;
    }

    write(who, path, data, append = false) {
      const { node, path: real } = this.find(who, path);
      if (!node) {
        this.make(who, path, "f", { data });
        return;
      }
      if (node.type === "d") throw new Fail("Is a directory");
      if (node.sink) return;
      this.writable(real);
      if (!this.may(this.as(who, real), node, 2)) throw new Fail(DENIED);
      node.data = append ? node.data + data : data;
      delete node.bulk;
      node.time = this.world.now;
    }

    remove(who, path) {
      const { node, parent, name, path: real } = this.find(who, path, false);
      if (!node) throw new Fail(NONE);
      this.writable(real);
      if (this.mountAt(real)) throw new Fail("Device or resource busy");
      this.mayChange(this.as(who, real), parent, node);
      parent.kids.delete(name);
      parent.time = this.world.now;
      node.links -= 1;
    }

    // ---- For setting up a server, where nothing is refused

    // Makes a file and any directories above it.
    put(path, data = "", { type = "f", mode = type === "d" ? 0o755 : 0o644, uid = 0, gid = 0, ...extra } = {}) {
      const parts = path.split("/").filter(Boolean);
      let node = this.mountAt("/").volume.root;
      let at = "";
      parts.forEach((part, i) => {
        const last = i === parts.length - 1;
        at += "/" + part;
        let next = node.kids.get(part);
        if (!next || (last && type !== "d")) {
          const kind = last ? type : "d";
          next = new Node(kind, { mode: last ? mode : 0o755, uid: last ? uid : 0, gid: last ? gid : 0, data, time: this.world.now, ...(last ? extra : {}) });
          if (this.labelFor) next.se = this.labelFor(at, kind, node, true);
          node.kids.set(part, next);
        } else if (last) {
          Object.assign(next, { mode, uid, gid });
        }
        const mount = next.type === "d" && this.mountAt(at);
        node = mount ? mount.volume.root : next;
      });
      return node;
    }

    // Calls `visit(path, node)` for everything at and under a path, as `find` lists it.
    walk(who, path, visit, node = this.get(who, path, false), depth = 0) {
      if (visit(path, node, depth) === false || node.type !== "d") return;
      if (!this.may(who, node, 5)) throw new Fail(DENIED);
      const names = [...node.kids.keys()];
      for (const name of names) {
        const child = (path === "/" ? "" : path.replace(/\/$/, "")) + "/" + name;
        const mount = this.mountAt(this.absolute(who, child));
        this.walk(who, child, visit, mount ? mount.volume.root : node.kids.get(name), depth + 1);
      }
    }
  }

  // A copy of a file or a whole directory, with its own contents.
  function clone(node, change = () => {}) {
    const copy = new Node(node.type, { ...node, data: node.data });
    copy.owner = node.owner;
    if (node.bulk) copy.bulk = node.bulk;
    change(copy, node);
    if (node.kids) for (const [name, child] of node.kids) copy.kids.set(name, clone(child, change));
    return copy;
  }

  // "-rwxr-sr-t" from a node, and a mode from "u+x,g=rw" or "2770".
  function letters({ type, mode }) {
    const three = (bits, special, letter) => (bits & 4 ? "r" : "-") + (bits & 2 ? "w" : "-") + (special ? (bits & 1 ? letter : letter.toUpperCase()) : bits & 1 ? "x" : "-");
    return (type === "f" ? "-" : type) + three(mode >> 6, mode & 0o4000, "s") + three(mode >> 3, mode & 0o2000, "s") + three(mode, mode & 0o1000, "t");
  }

  function modeFrom(text, old, isDir, umask = 0o022) {
    if (/^[0-7]{1,4}$/.test(text)) {
      // Digits leave a directory's set-GID bit on unless there are five of them, or it's cleared by letter.
      const value = parseInt(text, 8);
      return isDir && text.length < 5 ? value | (old & 0o6000) : value;
    }
    if (/^0[0-7]{4}$/.test(text)) return parseInt(text, 8);
    let mode = old;
    for (const clause of text.split(",")) {
      const [, who, rest] = /^([ugoa]*)((?:[-+=][rwxXst]*|[-+=][ugo])+)$/.exec(clause) || [];
      if (!rest) throw new Fail("invalid mode: ‘" + text + "’");
      const wide = !who || who.includes("a");
      const on = (letter) => wide || who.includes(letter);
      for (const [, sign, what] of rest.matchAll(/([-+=])([rwxXstugo]*)/g)) {
        let bits = 0;
        const copied = { u: mode >> 6, g: mode >> 3, o: mode }[what];
        const three = copied !== undefined ? copied & 7 : (what.includes("r") ? 4 : 0) | (what.includes("w") ? 2 : 0) | (what.includes("x") || (what.includes("X") && (isDir || mode & 0o111)) ? 1 : 0);
        if (on("u")) bits |= three << 6 | (what.includes("s") ? 0o4000 : 0);
        if (on("g")) bits |= three << 3 | (what.includes("s") ? 0o2000 : 0);
        if (on("o")) bits |= three;
        if (what.includes("t") && (wide || who.includes("o"))) bits |= 0o1000;
        if (!who) bits &= ~umask;
        const mask = (on("u") ? 0o4700 : 0) | (on("g") ? 0o2070 : 0) | (on("o") ? 0o1007 : 0);
        if (sign === "+") mode |= bits;
        else if (sign === "-") mode &= ~bits;
        else mode = (mode & ~(isDir ? mask & 0o777 : mask)) | bits;
      }
    }
    return mode;
  }

  // Each rhel-*.js file adds a part to every server. rhel-machine.js says what a part can have.
  const parts = [];
  const part = (one) => { parts.push(one); };

  // What the services RHEL comes with do: daemon("httpd", { start(machine), stop(machine), reload(machine) }).
  // start() gives what went wrong, if anything did.
  const daemons = new Map();
  const daemon = (names, does) => { for (const name of names.split(" ")) daemons.set(name + ".service", does); };

  Object.assign(RHEL, { parts, part, daemons, daemon, Fail, Node, Volume, Files, ROOT, clone, letters, modeFrom });
})(typeof globalThis === "undefined" ? window : globalThis);
