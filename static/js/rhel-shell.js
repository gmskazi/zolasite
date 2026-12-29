// A small bash for the simulated RHEL servers. It parses a line or a script, then runs it: quoting, pipes,
// redirection, here-documents, globs, variables, $(...), $((...)), if, for, while, case, functions and [[ ]].
//
// Everything that runs is a generator, because a command can stop to ask for something. It yields one of:
//   { prompt }                 the shell is waiting for the next line
//   { ask, secret }            a command is waiting for an answer, such as a password
//   { edit, text }             an editor is open on a file. The answer is the new text, or null to give up
// and is carried on with the answer. RHEL.interactive() is the shell a terminal talks to.
//
// Commands are added with RHEL.add("cp mv", function (sh, args, io) { ... }, { pkg }). They write with io.out()
// and io.err(), read io.in, throw RHEL.Fail to stop, and give an exit status, where nothing means 0.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail } = RHEL;

  class Incomplete extends Error {}
  class Syntax extends Error {}
  // How "exit", "return", "break" and "continue" get out of whatever is running.
  class Leave {
    constructor(kind, value = 0) {
      this.kind = kind;
      this.value = value;
    }
  }
  // The server went down while a command was running.
  class Halt {
    constructor(machine) {
      this.machine = machine;
    }
  }

  // ---------------------------------------------------------------- Parsing

  const CLOSERS = ["then", "elif", "else", "fi", "do", "done", "esac", "}", ")", ";;"];

  class Parser {
    constructor(source) {
      this.s = source;
      this.i = 0;
      this.waiting = [];
    }

    end() {
      return this.i >= this.s.length;
    }

    // Skips spaces, comments and joined lines, and new lines too with `lines`.
    skip(lines) {
      for (;;) {
        const c = this.s[this.i];
        if (c === " " || c === "\t" || c === "\r") this.i += 1;
        else if (c === "\\" && this.s[this.i + 1] === "\n") this.i += 2;
        else if (c === "#") while (!this.end() && this.s[this.i] !== "\n") this.i += 1;
        else if (c === "\n" && lines) this.newline();
        else return;
      }
    }

    newline() {
      this.i += 1;
      for (const doc of this.waiting.splice(0)) {
        let text = "";
        for (;;) {
          if (this.end()) throw new Incomplete();
          const stop = this.s.indexOf("\n", this.i);
          let line = this.s.slice(this.i, stop < 0 ? undefined : stop);
          this.i = stop < 0 ? this.s.length : stop + 1;
          if (doc.tabs) line = line.replace(/^\t+/, "");
          if (line === doc.end) break;
          if (stop < 0) throw new Incomplete();
          text += line + "\n";
        }
        doc.word = doc.quoted ? [{ k: "lit", s: text, q: true }] : new Parser(text).inside(null);
      }
    }

    at(text) {
      return this.s.startsWith(text, this.i);
    }

    // The bare word here, for spotting "if" and "done", without moving past it.
    bare() {
      const found = /^(?:;;|[^\s;&|<>()"'`$\\]+|[(){}])/.exec(this.s.slice(this.i, this.i + 80));
      return found ? found[0] : "";
    }

    expect(word) {
      this.skip(true);
      if (this.end()) throw new Incomplete();
      if (this.bare() !== word) throw new Syntax(this.bare() || this.s[this.i]);
      this.i += word.length;
    }

    list(closers = []) {
      const items = [];
      for (;;) {
        this.skip(true);
        if (this.end()) {
          if (closers.length) throw new Incomplete();
          return { t: "list", items };
        }
        const word = this.bare();
        if (closers.includes(word)) return { t: "list", items };
        if (CLOSERS.includes(word)) throw new Syntax(word);
        const item = { node: this.pipeline(), op: ";" };
        items.push(item);
        this.skip();
        if (this.at("&&") || this.at("||")) {
          item.op = this.s.slice(this.i, this.i + 2);
          this.i += 2;
          this.skip(true);
          if (this.end()) throw new Incomplete();
        } else if (this.at(";;")) {
          if (!closers.includes(";;")) throw new Syntax(";;");
        } else if (this.at(";")) {
          this.i += 1;
        } else if (this.at("&")) {
          item.op = "&";
          this.i += 1;
        } else if (!this.end() && !this.at("\n") && !closers.includes(this.bare())) {
          throw new Syntax(this.bare() || this.s[this.i]);
        }
      }
    }

    pipeline() {
      this.skip();
      let not = false;
      if (/^!\s/.test(this.s.slice(this.i, this.i + 2))) {
        not = true;
        this.i += 1;
      }
      const stages = [this.command()];
      for (;;) {
        this.skip();
        if (!this.at("|") || this.at("||")) break;
        this.i += this.at("|&") ? 2 : 1;
        this.skip(true);
        if (this.end()) throw new Incomplete();
        stages.push(this.command());
      }
      return stages.length > 1 || not ? { t: "pipe", stages, not } : stages[0];
    }

    command() {
      this.skip();
      const word = this.bare();
      const node = this.compound(word);
      if (node) {
        node.redirs = [];
        for (;;) {
          this.skip();
          const redir = this.redirect();
          if (!redir) return node;
          node.redirs.push(redir);
        }
      }
      return this.simple();
    }

    compound(word) {
      const take = () => { this.i += word.length; };
      const body = (...closers) => this.list(closers);
      if (word === "if") {
        take();
        const arms = [];
        let other = null;
        for (;;) {
          const test = body("then");
          this.expect("then");
          const run = body("elif", "else", "fi");
          arms.push({ test, run });
          const next = this.bare();
          this.i += next.length;
          if (next === "elif") continue;
          if (next === "else") {
            other = body("fi");
            this.expect("fi");
          }
          return { t: "if", arms, other };
        }
      }
      if (word === "while" || word === "until") {
        take();
        const test = body("do");
        this.expect("do");
        const run = body("done");
        this.expect("done");
        return { t: "while", until: word === "until", test, run };
      }
      if (word === "for") {
        take();
        this.skip();
        const name = this.bare();
        this.i += name.length;
        let words = null;
        this.skip(true);
        if (this.bare() === "in") {
          this.i += 2;
          words = [];
          for (;;) {
            this.skip();
            if (this.end()) throw new Incomplete();
            if (this.at(";") || this.at("\n")) break;
            words.push(this.word());
          }
        }
        if (this.at(";")) this.i += 1;
        this.expect("do");
        const run = body("done");
        this.expect("done");
        return { t: "for", name, words, run };
      }
      if (word === "case") {
        take();
        this.skip();
        const subject = this.word();
        this.expect("in");
        const arms = [];
        for (;;) {
          this.skip(true);
          if (this.end()) throw new Incomplete();
          if (this.bare() === "esac") {
            this.i += 4;
            return { t: "case", subject, arms };
          }
          if (this.at("(")) this.i += 1;
          const patterns = [];
          for (;;) {
            this.skip();
            patterns.push(this.word());
            this.skip();
            if (!this.at("|")) break;
            this.i += 1;
          }
          this.expect(")");
          arms.push({ patterns, run: body(";;", "esac") });
          if (this.at(";;")) this.i += 2;
        }
      }
      if (word === "{") {
        take();
        const run = body("}");
        this.expect("}");
        return { t: "group", run };
      }
      if (this.at("((")) {
        const stop = this.s.indexOf("))", this.i);
        if (stop < 0) throw new Incomplete();
        const text = this.s.slice(this.i + 2, stop);
        this.i = stop + 2;
        return { t: "math", text };
      }
      if (word === "(") {
        take();
        const run = body(")");
        this.expect(")");
        return { t: "sub", run };
      }
      if (word === "[[") {
        take();
        const words = [];
        for (;;) {
          this.skip(true);
          if (this.end()) throw new Incomplete();
          if (this.at("]]")) {
            this.i += 2;
            return { t: "cond", words };
          }
          const mark = /^(?:&&|\|\||[()<>])/.exec(this.s.slice(this.i, this.i + 2));
          if (mark) {
            this.i += mark[0].length;
            words.push(mark[0]);
          } else {
            const last = words[words.length - 1];
            words.push(this.word(last && last.length === 1 && last[0].s === "=~"));
          }
        }
      }
      const func = /^(?:function\s+([\w-]+)\s*(?:\(\s*\))?|([\w-]+)\s*\(\s*\))\s*\{/.exec(this.s.slice(this.i));
      if (func) {
        this.i += func[0].length;
        const run = body("}");
        this.expect("}");
        return { t: "func", name: func[1] || func[2], run };
      }
      return null;
    }

    redirect() {
      const found = /^(\d?)(<<<|<<-?|>>|>&|<&|>\||>|<|&>>|&>)/.exec(this.s.slice(this.i, this.i + 4));
      if (!found) return null;
      this.i += found[0].length;
      const [, fd, op] = found;
      const redir = { op, fd: fd === "" ? (op[0] === "<" ? 0 : 1) : Number(fd) };
      this.skip();
      if (this.end() || this.at("\n")) throw new Syntax("newline");
      if (op === "<<" || op === "<<-") {
        const word = this.word();
        const doc = { end: word.map((part) => part.s).join(""), quoted: word.some((part) => part.q), tabs: op === "<<-" };
        this.waiting.push(doc);
        redir.doc = doc;
        redir.op = "<<";
      } else {
        redir.word = this.word();
      }
      return redir;
    }

    simple() {
      const node = { t: "cmd", sets: [], words: [], redirs: [] };
      for (;;) {
        this.skip();
        if (this.end() || /[\n;|)]/.test(this.s[this.i])) break;
        const redir = this.redirect();
        if (redir) {
          node.redirs.push(redir);
          continue;
        }
        if (this.at("&")) break;
        if (this.at("(")) throw new Syntax("(");
        const set = !node.words.length && /^([A-Za-z_]\w*)(\+?=)/.exec(this.s.slice(this.i, this.i + 80));
        if (set) {
          this.i += set[0].length;
          const blank = this.end() || /[\s;&|)]/.test(this.s[this.i]);
          node.sets.push({ name: set[1], more: set[2] === "+=", word: blank ? [] : this.word() });
          continue;
        }
        node.words.push(this.word());
      }
      if (this.waiting.length && this.end()) throw new Incomplete();
      if (!node.words.length && !node.sets.length && !node.redirs.length) throw new Syntax(this.s[this.i] || "newline");
      return node;
    }

    // One word, as a list of parts: { k: "lit" | "var" | "cmd" | "math", q: quoted }.
    word(pattern = false) {
      const parts = [];
      const add = (s, q) => {
        const last = parts[parts.length - 1];
        if (last && last.k === "lit" && last.q === q) last.s += s;
        else parts.push({ k: "lit", s, q });
      };
      for (;;) {
        const c = this.s[this.i];
        if (c === undefined || /\s/.test(c) || (/[;&|<>()]/.test(c) && !(pattern && /[|()]/.test(c)))) break;
        this.i += 1;
        if (c === "\\") {
          if (this.end()) throw new Incomplete();
          if (this.s[this.i] !== "\n") add(this.s[this.i], true);
          this.i += 1;
        } else if (c === "'") {
          const stop = this.s.indexOf("'", this.i);
          if (stop < 0) throw new Incomplete();
          add(this.s.slice(this.i, stop), true);
          this.i = stop + 1;
        } else if (c === '"') {
          const inner = this.inside('"');
          if (!inner.length) add("", true);
          parts.push(...inner);
        } else if (c === "$" && this.s[this.i] === "'") {
          const stop = this.s.indexOf("'", this.i + 1);
          if (stop < 0) throw new Incomplete();
          add(this.s.slice(this.i + 1, stop).replace(/\\n/g, "\n").replace(/\\t/g, "\t"), true);
          this.i = stop + 1;
        } else if (c === "$" || c === "`") {
          const part = this.dollar(c, false);
          if (part.k === "lit") add(part.s, false);
          else parts.push(part);
        } else {
          add(c, false);
        }
      }
      return parts;
    }

    // Text where only $, ` and \ mean something: between double quotes, or in a here-document.
    inside(close) {
      const parts = [];
      let text = "";
      const flush = () => {
        if (text) parts.push({ k: "lit", s: text, q: true });
        text = "";
      };
      for (;;) {
        if (this.end()) {
          if (close) throw new Incomplete();
          break;
        }
        const c = this.s[this.i];
        this.i += 1;
        if (c === close) break;
        if (c === "\\" && /[$`"\\\n]/.test(this.s[this.i] || "") && (close || this.s[this.i] !== '"')) {
          if (this.s[this.i] !== "\n") text += this.s[this.i];
          this.i += 1;
        } else if (c === "$" || c === "`") {
          const part = this.dollar(c, true);
          if (part.k === "lit") {
            text += part.s;
          } else {
            flush();
            parts.push(part);
          }
        } else {
          text += c;
        }
      }
      flush();
      return parts;
    }

    dollar(c, q) {
      if (c === "`") {
        const stop = this.s.indexOf("`", this.i);
        if (stop < 0) throw new Incomplete();
        const text = this.s.slice(this.i, stop);
        this.i = stop + 1;
        return { k: "cmd", run: new Parser(text).list(), q };
      }
      if (this.at("((")) {
        let depth = 0;
        let at = this.i;
        for (; at < this.s.length; at += 1) {
          if (this.s[at] === "(") depth += 1;
          if (this.s[at] === ")") depth -= 1;
          if (!depth) break;
        }
        if (depth) throw new Incomplete();
        const text = this.s.slice(this.i + 2, at - 1);
        this.i = at + 1;
        return { k: "math", text, q };
      }
      if (this.at("(")) {
        this.i += 1;
        const run = this.list([")"]);
        this.expect(")");
        return { k: "cmd", run, q };
      }
      if (this.at("{")) {
        const found = /^\{(#?)([A-Za-z_]\w*|[@*#?$!0-9])(?:(:?[-=+?]|%%?|##?|\/\/?|\^\^?|,,?|:)([^}]*))?\}/.exec(this.s.slice(this.i));
        if (!found) {
          if (!this.s.slice(this.i).includes("}")) throw new Incomplete();
          throw new Syntax("bad substitution");
        }
        this.i += found[0].length;
        return { k: "var", name: found[2], size: Boolean(found[1]), op: found[3] || "", rest: found[4] || "", q };
      }
      const found = /^(?:[A-Za-z_]\w*|[@*#?$!0-9-])/.exec(this.s.slice(this.i));
      if (!found) return { k: "lit", s: "$", q };
      this.i += found[0].length;
      return { k: "var", name: found[0], op: "", rest: "", q };
    }
  }

  // ---------------------------------------------------------------- Patterns

  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

  // A glob as a regular expression. In a file name, * stops at a slash.
  function globSource(text, isPath) {
    let out = "";
    for (let i = 0; i < text.length; i += 1) {
      const c = text[i];
      const shut = c === "[" ? text.indexOf("]", i + 2) : -1;
      if (c === "\\" && i + 1 < text.length) {
        i += 1;
        out += escape(text[i]);
      } else if (c === "*") out += isPath ? "[^/]*" : "[\\s\\S]*";
      else if (c === "?") out += isPath ? "[^/]" : "[\\s\\S]";
      else if (shut > 0) {
        out += "[" + text.slice(i + 1, shut).replace(/^!/, "^").replace(/\\/g, "\\\\").replace(/\[:(\w+):/g, "") + "]";
        i = shut;
      } else out += escape(c);
    }
    return out;
  }
  const glob = (text) => new RegExp("^" + globSource(text, false) + "$");

  // ---------------------------------------------------------------- Running

  const commands = new Map();

  // Adds commands. `pkg` is the package they come from, and `where` is the directory. Errors start with the
  // command's name, unless it's `bare`.
  function add(names, run, { pkg = "coreutils", where = "/usr/bin", builtin = false, bare = false } = {}) {
    for (const name of [names].flat().join(" ").split(" ")) commands.set(name, { name, run, pkg, where, builtin, bare });
  }

  // A running shell: who is using it, where they are, and its variables.
  class Shell {
    constructor(machine, user, { login = false, from = null } = {}) {
      Object.assign(this, { m: machine, host: machine.short, args: [], name: "bash", status: 0, system: false, quiet: false });
      this.become(user);
      this.umask = 0o022;
      this.vars = new Map();
      this.exports = new Set();
      this.funcs = new Map();
      this.aliases = new Map([["ll", "ls -l"]]);
      const home = user.home || "/";
      this.cwd = login || !from ? (machine.files.has(home, "d") ? home : "/") : from.cwd;
      if (from && !login) {
        for (const name of from.exports) this.set(name, from.vars.get(name), true);
        this.umask = from.umask;
      }
      const settings = { HOME: home, USER: user.name, LOGNAME: user.name, SHELL: user.shell || "/bin/bash", PWD: this.cwd, LANG: "en_US.UTF-8" };
      for (const [name, value] of Object.entries(settings)) this.set(name, value, true);
      if (!this.vars.has("PATH")) this.set("PATH", (user.uid ? home + "/.local/bin:" + home + "/bin:" : "") + (user.uid ? "/usr/local/bin:/usr/bin:/usr/local/sbin:/usr/sbin" : "/root/.local/bin:/root/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin"), true);
    }

    become(user) {
      Object.assign(this, { user: user.name, uid: user.uid, gid: user.gid, groups: this.m.groupsOf(user), home: user.home });
    }

    get files() {
      return this.m.files;
    }

    get world() {
      return this.m.world;
    }

    set(name, value, exported) {
      this.vars.set(name, String(value));
      if (exported) this.exports.add(name);
    }

    get prompt() {
      // A shell that hasn't read anybody's settings, as in the initramfs.
      if (this.sign) return this.sign;
      const here = this.cwd === this.home ? "~" : this.cwd === "/" ? "/" : this.cwd.split("/").pop();
      return "[" + this.user + "@" + this.host + " " + here + "]" + (this.uid ? "$ " : "# ");
    }

    // A copy for a subshell, whose changes don't come back.
    fork() {
      const copy = Object.create(Shell.prototype);
      Object.assign(copy, this, { vars: new Map(this.vars), exports: new Set(this.exports), funcs: new Map(this.funcs), args: [...this.args], groups: [...this.groups] });
      return copy;
    }

    // ---- Variables and words

    variable(name) {
      if (name === "?") return String(this.status);
      if (name === "#") return String(this.args.length);
      if (name === "$") return String(this.pid || 2213);
      if (name === "!") return String(this.last || "");
      if (name === "0") return this.name;
      if (name === "-") return "himBHs";
      if (name === "@" || name === "*") return this.args.join(" ");
      if (/^\d$/.test(name)) return this.args[Number(name) - 1];
      if (name === "UID" || name === "EUID") return String(this.uid);
      if (name === "HOSTNAME") return this.m.hostname;
      if (name === "RANDOM") return String(Math.floor(this.world.random() * 32768));
      if (name === "SECONDS") return "42";
      return this.vars.get(name);
    }

    * value(part) {
      const { name, op, rest } = part;
      const value = this.variable(name);
      if (part.size) return String((name === "@" || name === "*" ? this.args : value || "").length);
      if (!op) {
        if (value === undefined && this.nounset) throw new Fail(name + ": unbound variable", 1);
        return value === undefined ? "" : value;
      }
      const text = value === undefined ? "" : value;
      const inner = () => this.join(new Parser(rest).inside(null));
      const missing = op[0] === ":" ? !text : value === undefined;
      const kind = op.replace(":", "") || ":";
      if (kind === "-") return missing ? yield* inner() : text;
      if (kind === "+") return missing ? "" : yield* inner();
      if (kind === "=") {
        if (missing) this.set(name, yield* inner());
        return this.variable(name);
      }
      if (kind === "?") {
        if (missing) throw new Fail(name + ": " + (rest || "parameter null or not set"));
        return text;
      }
      if (kind === ":") {
        const [from, size] = rest.split(":").map((one) => this.math(one));
        return size === undefined ? text.slice(from) : text.slice(from, from + size);
      }
      if (kind[0] === "^") return kind === "^^" ? text.toUpperCase() : text.charAt(0).toUpperCase() + text.slice(1);
      if (kind[0] === ",") return text.toLowerCase();
      if (kind[0] === "/") {
        const [from, to = ""] = rest.split("/");
        return text.replace(new RegExp(globSource(from, false), kind === "//" ? "g" : ""), to);
      }
      const pattern = glob(yield* inner());
      const cuts = Array.from({ length: text.length + 1 }, (_, i) => i);
      if (kind[0] === "%") {
        const cut = (kind === "%%" ? cuts : cuts.reverse()).find((i) => pattern.test(text.slice(i)));
        return cut === undefined ? text : text.slice(0, cut);
      }
      const cut = (kind === "##" ? cuts.reverse() : cuts).find((i) => pattern.test(text.slice(0, i)));
      return cut === undefined ? text : text.slice(cut);
    }

    * part(part) {
      if (part.k === "lit") return part.s;
      if (part.k === "math") return String(this.math(yield* this.join(new Parser(part.text).inside(null))));
      if (part.k === "cmd") return (yield* this.capture(part.run)).replace(/\n+$/, "");
      return yield* this.value(part);
    }

    // What a list prints, for $(...).
    * capture(node) {
      let text = "";
      const copy = this.fork();
      const io = { in: "", out: (s) => { text += s; }, err: this.world.print };
      try {
        this.status = yield* copy.run(node, io);
      } catch (error) {
        if (!(error instanceof Leave) || error.kind !== "exit") throw error;
        this.status = error.value;
      }
      return text;
    }

    // A word as one string, with no splitting, as in an assignment or between quotes.
    * join(word) {
      let text = "";
      for (const [i, part] of word.entries()) {
        if (i === 0 && part.k === "lit" && !part.q && part.s[0] === "~") text += this.tilde(part.s);
        else text += yield* this.part(part);
      }
      return text;
    }

    tilde(text) {
      return text.replace(/^~([\w-]*)/, (all, name) => {
        const user = name ? this.m.user(name) : { home: this.vars.get("HOME") };
        return user ? user.home : all;
      });
    }

    // A word as the arguments it becomes: braces, then values, then splitting, then file names.
    * expand(word) {
      const all = [];
      for (const one of braces(word)) {
        const fields = [[]];
        let some = false;
        for (const [i, part] of one.entries()) {
          if (part.k === "var" && part.name === "@" && part.q && !part.size) {
            this.args.forEach((arg, n) => {
              if (n) fields.push([]);
              fields[fields.length - 1].push({ s: arg, q: true });
              some = true;
            });
            continue;
          }
          let text = i === 0 && part.k === "lit" && !part.q && part.s[0] === "~" ? this.tilde(part.s) : yield* this.part(part);
          if (part.q || part.k === "lit") {
            fields[fields.length - 1].push({ s: text, q: part.q });
            some = true;
            continue;
          }
          const ifs = this.vars.has("IFS") ? this.vars.get("IFS") : " \t\n";
          const edge = new RegExp("[" + escape(ifs || "\u0000") + "]+");
          const start = new RegExp("^" + edge.source).test(text);
          const stop = new RegExp(edge.source + "$").test(text);
          const bits = text.split(edge).filter(Boolean);
          if (start && fields[fields.length - 1].length) fields.push([]);
          bits.forEach((bit, n) => {
            if (n) fields.push([]);
            fields[fields.length - 1].push({ s: bit, q: false });
            some = true;
          });
          if (stop && bits.length) fields.push([]);
        }
        if (!some) continue;
        for (const field of fields) {
          if (!field.length) continue;
          const text = field.map((bit) => bit.s).join("");
          if (field.some((bit) => !bit.q && /[*?[]/.test(bit.s))) {
            const found = this.names(field.map((bit) => (bit.q ? bit.s.replace(/[*?[\\]/g, "\\$&") : bit.s)).join(""));
            all.push(...(found.length ? found : [text]));
          } else {
            all.push(text);
          }
        }
      }
      return all;
    }

    // The files a pattern matches, in order.
    names(pattern) {
      const parts = pattern.split("/");
      let found = [pattern.startsWith("/") ? "/" : ""];
      parts.filter((part, i) => part || i === parts.length - 1).forEach((part, i, list) => {
        const last = i === list.length - 1;
        found = found.flatMap((base) => {
          const plain = part.replace(/\\(.)/g, "$1");
          if (!/(?:^|[^\\])[*?[]/.test(part)) return this.exists(base + plain) ? [base + plain + (last ? "" : "/")] : [];
          let node;
          try {
            node = this.files.get(this, base || ".");
          } catch (error) {
            return [];
          }
          if (node.type !== "d" || !this.files.may(this, node, 4)) return [];
          const test = new RegExp("^" + globSource(part, true) + "$");
          return [...node.kids.keys()].filter((name) => test.test(name) && (part[0] === "." || name[0] !== ".")).sort(byName).map((name) => base + name).filter((path) => last || this.isDir(path)).map((path) => path + (last ? "" : "/"));
        });
      });
      return found;
    }

    exists(path) {
      try {
        return Boolean(this.files.find(this, path).node);
      } catch (error) {
        return false;
      }
    }

    isDir(path) {
      try {
        return this.files.get(this, path).type === "d";
      } catch (error) {
        return false;
      }
    }

    // Whole-number arithmetic, for $(( )) and (( )).
    math(text) {
      const tokens = String(text).match(/\d+|[A-Za-z_]\w*|\+\+|--|\*\*|[-+*/%]=|[<>=!]=|&&|\|\||[-+*/%()<>=!?:,]/g) || [];
      let i = 0;
      const number = (name) => Number(/^\d+$/.test(name) ? name : this.variable(name.replace(/^\$/, "")) || 0) || 0;
      const levels = [["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">="], ["+", "-"], ["*", "/", "%"], ["**"]];
      const apply = { "||": (a, b) => Number(Boolean(a || b)), "&&": (a, b) => Number(Boolean(a && b)), "==": (a, b) => Number(a === b), "!=": (a, b) => Number(a !== b), "<": (a, b) => Number(a < b), ">": (a, b) => Number(a > b), "<=": (a, b) => Number(a <= b), ">=": (a, b) => Number(a >= b), "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => { if (!b) throw new Fail("division by 0"); return Math.trunc(a / b); }, "%": (a, b) => a % b, "**": (a, b) => a ** b };
      const unary = () => {
        const token = tokens[i];
        i += 1;
        if (token === "-") return -unary();
        if (token === "+") return unary();
        if (token === "!") return Number(!unary());
        if (token === "(") {
          const value = whole();
          i += 1;
          return value;
        }
        if (token === "++" || token === "--") {
          const name = tokens[i];
          i += 1;
          this.set(name, number(name) + (token === "++" ? 1 : -1));
          return number(name);
        }
        if (/^[A-Za-z_]/.test(token || "") && (tokens[i] === "++" || tokens[i] === "--")) {
          const old = number(token);
          this.set(token, old + (tokens[i] === "++" ? 1 : -1));
          i += 1;
          return old;
        }
        return number(token || "0");
      };
      const level = (n) => {
        if (n === levels.length) return unary();
        let left = level(n + 1);
        while (levels[n].includes(tokens[i])) {
          const op = tokens[i];
          i += 1;
          left = apply[op](left, level(n + 1));
        }
        return left;
      };
      const whole = () => {
        if (/^[A-Za-z_]/.test(tokens[i] || "") && /^(?:[-+*/%]?=)$/.test(tokens[i + 1] || "")) {
          const [name, op] = [tokens[i], tokens[i + 1]];
          i += 2;
          const value = whole();
          this.set(name, op === "=" ? value : apply[op[0]](number(name), value));
          return number(name);
        }
        return level(0);
      };
      return whole();
    }

    // ---- Tests

    test(words, wide = false) {
      const file = (path, check) => {
        try {
          const { node } = this.files.find(this, path);
          return Boolean(node) && check(node);
        } catch (error) {
          return false;
        }
      };
      const one = {
        "-e": (a) => file(a, () => true), "-a": (a) => file(a, () => true),
        "-f": (a) => file(a, (node) => node.type === "f"), "-d": (a) => file(a, (node) => node.type === "d"),
        "-b": (a) => file(a, (node) => node.type === "b"), "-S": () => false,
        "-L": (a) => { try { return this.files.get(this, a, false).type === "l"; } catch (error) { return false; } },
        "-r": (a) => file(a, (node) => this.files.may(this, node, 4)), "-w": (a) => file(a, (node) => this.files.may(this, node, 2)), "-x": (a) => file(a, (node) => this.files.may(this, node, 1)),
        "-s": (a) => file(a, (node) => node.size > 0), "-u": (a) => file(a, (node) => node.mode & 0o4000), "-g": (a) => file(a, (node) => node.mode & 0o2000), "-k": (a) => file(a, (node) => node.mode & 0o1000),
        "-z": (a) => !a, "-n": (a) => Boolean(a), "-v": (a) => this.vars.has(a),
      };
      one["-h"] = one["-L"];
      const whole = (text) => {
        if (!/^\s*[-+]?\d+\s*$/.test(text)) throw new Fail(text + ": integer expression expected", 2);
        return Number(text);
      };
      const two = {
        "=": (a, b) => (wide ? glob(b).test(a) : a === b), "!=": (a, b) => (wide ? !glob(b).test(a) : a !== b),
        "-eq": (a, b) => whole(a) === whole(b), "-ne": (a, b) => whole(a) !== whole(b), "-lt": (a, b) => whole(a) < whole(b),
        "-le": (a, b) => whole(a) <= whole(b), "-gt": (a, b) => whole(a) > whole(b), "-ge": (a, b) => whole(a) >= whole(b),
        "<": (a, b) => a < b, ">": (a, b) => a > b,
        "-nt": (a, b) => file(a, (node) => !file(b, (other) => other.time >= node.time)), "-ot": (a, b) => file(b, (node) => !file(a, (other) => other.time >= node.time)),
        "-ef": (a, b) => file(a, (node) => file(b, (other) => other === node)),
        "=~": (a, b) => new RegExp(RHEL.extended ? RHEL.extended(b) : b).test(a),
      };
      two["=="] = two["="];
      let i = 0;
      const single = () => {
        const word = words[i];
        if (word === undefined) return false;
        if (word === "!") {
          i += 1;
          return !single();
        }
        if (word === "(") {
          i += 1;
          const value = any();
          i += 1;
          return value;
        }
        if (two[words[i + 1]] && words.length - i >= 3) {
          i += 3;
          return Boolean(two[words[i - 2]](word, words[i - 1]));
        }
        if (one[word] && words.length - i >= 2) {
          i += 2;
          return Boolean(one[word](words[i - 1]));
        }
        i += 1;
        return Boolean(word);
      };
      const both = () => {
        let value = single();
        while (words[i] === "-a" || words[i] === "&&") {
          i += 1;
          const next = single();
          value = value && next;
        }
        return value;
      };
      const any = () => {
        let value = both();
        while (words[i] === "-o" || words[i] === "||") {
          i += 1;
          const next = both();
          value = value || next;
        }
        return value;
      };
      const value = any();
      if (i < words.length) throw new Fail(words.length > 3 ? "too many arguments" : words[i] + ": binary operator expected", 2);
      return value;
    }

    // ---- Commands

    // Runs a parsed line. Gives its exit status.
    * run(node, io) {
      if (node.t === "list") {
        let status = 0;
        for (let i = 0; i < node.items.length; i += 1) {
          const { node: one, op } = node.items[i];
          status = op === "&" ? yield* this.behind(one, io) : yield* this.run(one, io);
          this.status = status;
          let next = op;
          // After a failed "&&", carry on past everything joined to it.
          while ((next === "&&" && status !== 0) || (next === "||" && status === 0)) {
            i += 1;
            next = node.items[i].op;
          }
          if (status && this.errexit && op === ";" && !this.testing) throw new Leave("exit", status);
        }
        return status;
      }
      if (node.t === "pipe") {
        let text = io.in;
        let status = 0;
        for (const [i, stage] of node.stages.entries()) {
          const last = i === node.stages.length - 1;
          let out = "";
          const shell = node.stages.length > 1 ? this.fork() : this;
          status = yield* shell.run(stage, { in: text, piped: i > 0 || io.piped, out: last ? io.out : (s) => { out += s; }, err: io.err });
          text = out;
        }
        return node.not ? Number(!status) : status;
      }
      if (node.redirs && node.redirs.length) {
        const wrapped = yield* this.redirect(node.redirs, io);
        if (!wrapped) return 1;
        return yield* this.run({ ...node, redirs: [] }, wrapped);
      }
      const test = function* (part) {
        const was = this.testing;
        this.testing = true;
        const status = yield* this.run(part, io);
        this.testing = was;
        return status === 0;
      }.bind(this);
      if (node.t === "if") {
        for (const arm of node.arms) if (yield* test(arm.test)) return yield* this.run(arm.run, io);
        return node.other ? yield* this.run(node.other, io) : 0;
      }
      if (node.t === "for") {
        let list = this.args;
        if (node.words) {
          list = [];
          for (const word of node.words) list.push(...(yield* this.expand(word)));
        }
        let status = 0;
        for (const item of list) {
          this.set(node.name, item);
          const turn = yield* this.turn(node.run, io);
          if (turn === null) break;
          status = turn;
        }
        return status;
      }
      if (node.t === "while") {
        let status = 0;
        for (let turns = 0; (yield* test(node.test)) !== node.until; turns += 1) {
          if (turns > 5000) throw new Fail("this loop never ends, so the simulator stopped it", 130);
          const turn = yield* this.turn(node.run, io);
          if (turn === null) break;
          status = turn;
        }
        return status;
      }
      if (node.t === "case") {
        const subject = yield* this.join(node.subject);
        for (const { patterns, run } of node.arms) {
          for (const pattern of patterns) {
            const text = pattern.map((part) => (part.k === "lit" && part.q ? part.s.replace(/[*?[\\]/g, "\\$&") : null));
            let source = "";
            for (const [i, part] of pattern.entries()) source += text[i] === null ? yield* this.part(part) : text[i];
            if (glob(source).test(subject)) return yield* this.run(run, io);
          }
        }
        return 0;
      }
      if (node.t === "group") return yield* this.run(node.run, io);
      if (node.t === "sub") {
        try {
          return yield* this.fork().run(node.run, io);
        } catch (error) {
          if (error instanceof Leave && error.kind === "exit") return error.value;
          throw error;
        }
      }
      if (node.t === "func") {
        this.funcs.set(node.name, node.run);
        return 0;
      }
      if (node.t === "math") return this.math(yield* this.join(new Parser(node.text).inside(null))) ? 0 : 1;
      if (node.t === "cond") {
        const words = [];
        for (const word of node.words) words.push(typeof word === "string" ? word : yield* this.join(word));
        return this.test(words, true) ? 0 : 1;
      }
      return yield* this.simple(node, io);
    }

    // One time round a loop. `null` means "break".
    * turn(node, io) {
      try {
        return yield* this.run(node, io);
      } catch (error) {
        if (error instanceof Leave && (error.kind === "break" || error.kind === "continue")) {
          if (error.value > 1) throw new Leave(error.kind, error.value - 1);
          return error.kind === "break" ? null : 0;
        }
        throw error;
      }
    }

    // A command with & after it. Anything that would keep going becomes a process.
    * behind(node, io) {
      const text = node.t === "cmd" ? (yield* this.words(node)) : [];
      const lasting = this.lasting(text);
      const job = this.m.start(lasting ? { ...lasting.as, pid: this.pid, user: this.user, uid: this.uid, umask: this.umask, nice: lasting.nice } : this, lasting ? lasting.command : text.join(" ") || "bash", lasting ? { comm: lasting.comm, busy: lasting.busy, typed: text.join(" ") } : {});
      if (this.umask !== undefined) job.shell = this;
      this.last = job.pid;
      if (this.interactive) io.err("[" + this.m.jobs(this).length + "] " + job.pid + "\n");
      if (!lasting) {
        yield* this.run(node, io);
        this.m.stop(job.pid);
      }
      return 0;
    }

    // What a command turns into if it would keep running, or null: one of a few that do, or a script that loops
    // for ever. nohup and nice give way to the command they start.
    lasting(words) {
      const rest = [...words];
      let nice = this.nice || 0;
      for (;;) {
        if (rest[0] === "nohup") rest.shift();
        else if (rest[0] === "nice") {
          rest.shift();
          const by = /^-n$/.test(rest[0] || "") ? rest.splice(0, 2)[1] : /^-n?-?\d+$/.test(rest[0] || "") ? rest.shift().replace(/^-n?/, "") : "10";
          nice = Math.min(19, nice + Number(by));
        } else break;
      }
      const [name = ""] = rest;
      if (commands.has(name)) return /^(?:sleep|yes|dd|tail|top|md5sum|sha256sum|cat)$/.test(name) ? { command: rest.join(" "), nice } : null;
      const path = name.includes("/") ? name : this.which(name);
      const node = path && this.exists(path) && this.files.get(this, path);
      const loop = node && node.type === "f" && this.files.may(this, node, 1) && /^#!\s*\S+/.test(node.data) && /\b(?:while|until)\s+(?:true|false|:|sleep\b)|for \(\(;;\)\)/.test(node.data);
      if (!loop) return null;
      const reader = node.data.split("\n")[0].slice(2).trim();
      return { command: [reader, path, ...rest.slice(1)].join(" "), comm: path.split("/").pop().slice(0, 15), busy: !/\bsleep\b/.test(node.data), nice };
    }

    * redirect(redirs, io) {
      const next = { ...io };
      try {
        for (const { op, fd, word, doc } of redirs) {
          if (op === "<<") {
            next.in = yield* this.join(doc.word);
            next.piped = true;
            continue;
          }
          const target = yield* this.join(word);
          if (op === "<<<") {
            next.in = target + "\n";
            next.piped = true;
          } else if (op === "<") {
            next.in = this.files.read(this, target);
            next.piped = true;
          } else if (op === ">&" && /^[12-]$/.test(target)) {
            const to = target === "-" ? () => {} : target === "1" ? next.out : next.err;
            if (fd === 2) next.err = to;
            else next.out = to;
          } else {
            const both = op[0] === "&" || op === ">&";
            const more = op.endsWith(">>");
            if (!more || !this.exists(target)) this.files.write(this, target, "", more);
            else this.files.write(this, target, "", true);
            const to = (s) => this.files.write(this, target, s, true);
            if (both || fd === 1) next.out = to;
            if (both || fd === 2) next.err = to;
          }
        }
        return next;
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        const { word } = redirs.find((one) => one.word) || {};
        io.err(this.label + (word ? (yield* this.join(word)) + ": " : "") + error.message + "\n");
        return null;
      }
    }

    // "bash: " in front of the shell's own messages, or the script's name and line.
    get label() {
      return (this.script ? this.name : "-bash".slice(this.login ? 0 : 1)) + ": ";
    }

    * words({ words }) {
      const all = [];
      for (const word of words) all.push(...(yield* this.expand(word)));
      return all;
    }

    * simple(node, io) {
      const before = this.status;
      this.captured = undefined;
      const sets = [];
      const words = yield* this.words(node);
      for (const { name, more, word } of node.sets) sets.push([name, (more ? this.variable(name) || "" : "") + (yield* this.join(word))]);
      if (!words.length) {
        for (const [name, value] of sets) this.set(name, value);
        // name=$(command) has the command's status.
        return node.sets.some(({ word }) => word.some((part) => part.k === "cmd")) ? this.status : 0;
      }
      this.status = before;
      const olds = sets.map(([name]) => [name, this.vars.get(name)]);
      for (const [name, value] of sets) this.set(name, value);
      try {
        // A quoted name, such as \\rm, is never an alias.
        return yield* this.call(words, io, node.words[0].some((part) => part.q));
      } finally {
        for (const [name, old] of olds) {
          if (old === undefined) this.vars.delete(name);
          else this.vars.set(name, old);
        }
      }
    }

    // Runs a command that has already been split into words.
    * call(words, io, plain) {
      const alias = this.aliases.get(words[0]);
      if (alias && !plain) words = [...alias.split(" "), ...words.slice(1)];
      const [name, ...args] = words;
      const func = this.funcs.get(name);
      if (func) {
        const was = this.args;
        this.args = args;
        try {
          return yield* this.run(func, io);
        } catch (error) {
          if (error instanceof Leave && error.kind === "return") return error.value;
          throw error;
        } finally {
          this.args = was;
        }
      }
      try {
        const known = !name.includes("/") && commands.get(name);
        if (known && known.builtin) return yield* finish(known.run(this, args, io));
        const path = name.includes("/") ? name : this.which(name);
        if (!path) {
          io.err(this.label + name + ": command not found\n");
          return 127;
        }
        return yield* this.launch(path, args, io, name);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        if (error.message) io.err((error.bare || (commands.get(name.split("/").pop()) || {}).bare ? "" : name.split("/").pop() + ": ") + error.message + "\n");
        return error.status;
      }
    }

    // The full path of a command, by looking through $PATH.
    which(name) {
      const known = commands.get(name);
      for (const place of (this.vars.get("PATH") || "").split(":")) {
        const path = place + "/" + name;
        if (known && known.where === place && !known.builtin && this.m.provides(known)) return path;
        try {
          const node = this.files.get(this, path);
          if (node.type === "f" && this.files.may(this, node, 1)) return path;
        } catch (error) {
          // It isn't in this directory.
        }
      }
      return null;
    }

    // Runs a program by its path: one of the simulator's, or a script somebody wrote.
    * launch(path, args, io, shown = path) {
      const real = this.files.absolute(this, path).replace(/^\/(s?bin)\//, "/usr/$1/");
      const known = commands.get(real.split("/").pop());
      if (known && real === known.where + "/" + known.name && this.m.provides(known)) return yield* finish(known.run(this, args, io));
      const complain = (message, status) => {
        io.err(this.label + shown + ": " + message + "\n");
        return status;
      };
      let node;
      try {
        node = this.files.get(this, path);
      } catch (error) {
        return complain(error.message, error.message.startsWith("No such") ? 127 : 126);
      }
      if (node.type === "d") return complain("Is a directory", 126);
      if (!this.files.may(this, node, 1)) return complain("Permission denied", 126);
      const [, runner] = /^#!\s*(\S+(?: \S+)?)/.exec(node.data) || [];
      if (runner && !/\/(?:ba)?sh$|env bash$/.test(runner)) return complain(runner.includes("python") ? "the simulator only runs bash scripts" : "cannot execute: required file not found", 127);
      return yield* this.script_(path, args, io);
    }

    // Runs a script in a new shell.
    * script_(path, args, io, text = this.files.read(this, path)) {
      const child = this.fork();
      for (const name of [...child.vars.keys()]) if (!child.exports.has(name)) child.vars.delete(name);
      Object.assign(child, { args, name: path, script: true, interactive: false, funcs: new Map(), aliases: new Map(), errexit: false, nounset: false });
      return yield* child.source(text, io, path);
    }

    // Runs text as commands, here for "source", or in a new shell for a script.
    * source(text, io, path) {
      let tree;
      try {
        tree = new Parser(text).list();
      } catch (error) {
        if (error instanceof Incomplete) io.err(path + ": line " + text.split("\n").length + ": syntax error: unexpected end of file\n");
        else if (error instanceof Syntax) io.err(path + ": syntax error near unexpected token `" + error.message + "'\n");
        else throw error;
        return 2;
      }
      try {
        return yield* this.run(tree, io);
      } catch (error) {
        if (error instanceof Leave && (error.kind === "return" || (error.kind === "exit" && this.script))) return error.value;
        throw error;
      }
    }
  }

  // A command is a plain function or a generator, and gives a number or nothing.
  function* finish(result) {
    const status = result && typeof result.next === "function" ? yield* result : result;
    return typeof status === "number" ? status : 0;
  }

  // {a,b} and {1..5} in a word, as the words they become.
  function braces(word) {
    for (const [at, part] of word.entries()) {
      if (part.k !== "lit" || part.q) continue;
      const range = /\{(-?\d+|[a-zA-Z])\.\.(-?\d+|[a-zA-Z])\}/.exec(part.s);
      const [before, after] = [word.slice(0, at), word.slice(at + 1)];
      const put = (start, middle, end) => [...before, ...(start ? [{ ...part, s: start }] : []), ...middle, ...(end ? [{ ...part, s: end }] : []), ...after];
      if (range) {
        const [from, to] = [range[1], range[2]];
        const digits = /\d/.test(from);
        const [a, b] = digits ? [Number(from), Number(to)] : [from.charCodeAt(0), to.charCodeAt(0)];
        const width = /^0\d/.test(from) ? from.length : 0;
        const list = Array.from({ length: Math.min(Math.abs(b - a) + 1, 2000) }, (_, i) => a + (b < a ? -i : i));
        return list.flatMap((n) => braces(put(part.s.slice(0, range.index), [{ k: "lit", s: digits ? String(n).padStart(width, "0") : String.fromCharCode(n), q: true }], part.s.slice(range.index + range[0].length))));
      }
      const open = part.s.indexOf("{");
      if (open < 0) continue;
      let depth = 0;
      const cuts = [];
      for (let i = open; i < part.s.length; i += 1) {
        if (part.s[i] === "{") depth += 1;
        if (part.s[i] === "," && depth === 1) cuts.push(i);
        if (part.s[i] === "}") {
          depth -= 1;
          if (!depth) {
            if (!cuts.length) break;
            return [open, ...cuts].flatMap((from, n) => braces(put(part.s.slice(0, open), [{ ...part, s: part.s.slice(from + 1, n < cuts.length ? cuts[n] : i) }], part.s.slice(i + 1))));
          }
        }
      }
    }
    return [word];
  }

  // As `ls` sorts: letters first, whatever their case.
  function byName(a, b) {
    const key = (text) => text.replace(/^\.+/, "").toLowerCase();
    return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a < b ? -1 : Number(a > b);
  }

  // The shell a terminal talks to. It ends when the visitor types exit, and gives the last status.
  function* interactive(shell) {
    const { world } = shell;
    shell.interactive = true;
    let typed = "";
    for (;;) {
      const line = yield { prompt: typed ? "> " : shell.prompt, shell };
      if (line === null) {
        // Ctrl+C drops what's been typed so far.
        typed = "";
        shell.status = 130;
        continue;
      }
      const io = { in: "", out: world.print, err: world.print };
      let tree;
      try {
        typed += line;
        tree = new Parser(typed).list();
      } catch (error) {
        if (error instanceof Incomplete) {
          typed += "\n";
          continue;
        }
        if (!(error instanceof Syntax)) throw error;
        world.print("-bash: syntax error near unexpected token `" + error.message.replace("\n", "newline") + "'\n");
        shell.status = 2;
        typed = "";
        continue;
      }
      typed = "";
      world.tick();
      try {
        shell.status = yield* shell.run(tree, io);
      } catch (error) {
        if (error instanceof Leave && error.kind === "exit") return error.value;
        if (error instanceof Fail) {
          world.print("-bash: " + error.message + "\n");
          shell.status = error.status;
        } else if (!(error instanceof Leave)) {
          throw error;
        }
      }
    }
  }

  Object.assign(RHEL, { Parser, Shell, Incomplete, Syntax, Leave, Halt, add, commands, glob, globSource, escape, finish, interactive, byName });
})(typeof globalThis === "undefined" ? window : globalThis);
