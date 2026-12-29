// YAML and Jinja2 for the Ansible labs: as much of both as playbooks and templates use, with the error messages
// Ansible gives.
//
//   RHEL.yaml(text)                 // the value, or a YamlError with the line and column
//   RHEL.jinja(text, vars, tools)   // a template filled in
(function (root) {
  "use strict";

  const { RHEL } = root;

  // ---------------------------------------------------------------- YAML

  class YamlError extends Error {
    constructor(problem, line, column) {
      super(problem);
      Object.assign(this, { line, column });
    }
  }
  // Text that a vault protects, until it's needed.
  class Vaulted {
    constructor(text) { this.text = text; }
  }
  // Where each map and list was in its file.
  const places = new WeakMap();
  const at = (value, line, column) => {
    if (value && typeof value === "object") places.set(value, { line, column });
    return value;
  };

  function plain(text) {
    if (/^(?:~|null|Null|NULL|)$/.test(text)) return null;
    if (/^(?:true|True|TRUE|yes|Yes|YES|on|On|ON)$/.test(text)) return true;
    if (/^(?:false|False|FALSE|no|No|NO|off|Off|OFF)$/.test(text)) return false;
    if (/^[-+]?0[0-7]+$/.test(text)) return parseInt(text, 8);
    if (/^[-+]?(?:0|[1-9]\d*)$/.test(text)) return Number(text);
    if (/^0x[0-9a-f]+$/i.test(text)) return parseInt(text, 16);
    if (/^[-+]?\d+\.\d*(?:e[-+]?\d+)?$/i.test(text)) return Number(text);
    return text;
  }

  // What ends a plain word: ": " or " #".
  function colonAt(text, from = 0) {
    for (let i = from; i < text.length; i += 1) {
      if (text[i] === "#" && (i === 0 || /\s/.test(text[i - 1]))) return -1;
      if (text[i] === ":" && (i + 1 === text.length || /\s/.test(text[i + 1]))) return i;
    }
    return -1;
  }
  const uncomment = (text) => text.replace(/(^|\s)#.*$/, "").replace(/\s+$/, "");

  class Yaml {
    constructor(text) {
      this.lines = text.replace(/\r/g, "").split("\n");
      if (this.lines[this.lines.length - 1] === "") this.lines.pop();
      this.i = 0;
    }

    fail(problem, line = this.i, column = 0) { throw new YamlError(problem, line + 1, column + 1); }

    // The next line with something on it: its indent, or -1 at the end.
    peek() {
      for (; this.i < this.lines.length; this.i += 1) {
        const line = this.lines[this.i];
        const [space] = /^[ \t]*/.exec(line);
        if (space.length === line.length || line[space.length] === "#") continue;
        if (space.includes("\t")) this.fail("found character that cannot start any token", this.i, space.indexOf("\t"));
        if (/^---(?:\s|$)/.test(line)) {
          if (this.started) return -1;
          if (line.length > 3 && line.slice(3).trim()[0] !== "#") this.lines[this.i] = "   " + line.slice(3);
          else continue;
        }
        if (/^\.\.\.(?:\s|$)/.test(line)) return -1;
        return /^ */.exec(this.lines[this.i])[0].length;
      }
      return -1;
    }

    document() {
      const indent = this.peek();
      if (indent < 0) return null;
      this.started = true;
      const flow = /^\s*[[{]/.test(this.lines[this.i]);
      const value = this.block(indent);
      const more = this.peek();
      if (more >= 0) this.fail(Array.isArray(value) && !flow ? "did not find expected '-' indicator" : "did not find expected <document start>", this.i, more);
      return value;
    }

    // Whatever starts at this column of the current line.
    block(indent) {
      const line = this.lines[this.i];
      if (/^-(?:\s|$)/.test(line.slice(indent))) return this.list(indent);
      if (this.keyAt(line, indent)) return this.map(indent);
      return this.scalar(indent, indent - 1);
    }

    // The key at a column: { key, end }, where `end` is just after the colon.
    keyAt(line, column) {
      const text = line.slice(column);
      const quoted = /^"((?:[^"\\]|\\.)*)"\s*:(?=\s|$)|^'((?:[^']|'')*)'\s*:(?=\s|$)/.exec(text);
      if (quoted) return { key: quoted[1] !== undefined ? this.unescape(quoted[1]) : quoted[2].replace(/''/g, "'"), end: column + quoted[0].length };
      if (/^["'[{|>@`%]/.test(text)) return null;
      const colon = colonAt(text);
      return colon < 0 ? null : { key: text.slice(0, colon).trim(), end: column + colon + 1 };
    }

    list(indent) {
      const items = at([], this.i + 1, indent + 1);
      for (;;) {
        const here = this.peek();
        if (here < indent) return items;
        const line = this.lines[this.i];
        if (here > indent || !/^-(?:\s|$)/.test(line.slice(indent))) {
          if (here === indent && this.keyAt(line, indent) && this.inMap === indent) return items;
          this.fail("did not find expected '-' indicator", this.i, here);
        }
        const rest = /^-(\s*)/.exec(line.slice(indent));
        const column = indent + rest[0].length;
        if (column >= line.length || line[column] === "#") {
          this.i += 1;
          const next = this.peek();
          items.push(next > indent ? this.block(next) : null);
          continue;
        }
        // "- name: x" starts a map whose column is where the name is.
        this.lines[this.i] = line.slice(0, indent) + " " + line.slice(indent + 1);
        const kept = this.inMap;
        this.inMap = undefined;
        items.push(this.value(column, indent));
        this.inMap = kept;
      }
    }

    map(indent) {
      const map = at({}, this.i + 1, indent + 1);
      for (;;) {
        const here = this.peek();
        if (here < indent) return map;
        const line = this.lines[this.i];
        if (here > indent) this.fail("did not find expected key", this.i, here);
        if (/^-(?:\s|$)/.test(line.slice(indent))) this.fail("did not find expected key", this.i, here);
        const found = this.keyAt(line, indent);
        if (!found) {
          if (/^[@`]/.test(line.slice(indent))) this.fail("found character that cannot start any token", this.i, indent);
          this.i += 1;
          const next = this.peek();
          // A key with no colon after it.
          if (next < 0) this.fail("could not find expected ':'", this.lines.length, 0);
          const colon = next > indent ? colonAt(this.lines[this.i]) : -1;
          this.fail("could not find expected ':'", this.i, colon >= 0 ? colon : next);
        }
        const { key, end } = found;
        const column = end + /^\s*/.exec(line.slice(end))[0].length;
        if (column >= line.length || line[column] === "#") {
          const from = this.i;
          this.i += 1;
          const next = this.peek();
          const kept = this.inMap;
          this.inMap = indent;
          if (next > indent || (next === indent && /^-(?:\s|$)/.test(this.lines[this.i].slice(indent)))) map[key] = this.block(next);
          else map[key] = null;
          this.inMap = kept;
          void from;
        } else map[key] = this.value(column, indent, true);
      }
    }

    // A value that starts part of the way along a line.
    value(column, indent, inline = false) {
      const line = this.lines[this.i];
      const text = line.slice(column);
      const tag = /^!(\S*)\s*/.exec(text);
      if (tag) {
        this.lines[this.i] = line.slice(0, column) + " ".repeat(tag[0].length) + text.slice(tag[0].length);
        const value = this.value(column + tag[0].length, indent, inline);
        return tag[1] === "vault" ? new Vaulted(String(value)) : value;
      }
      if (!inline && (/^-(?:\s|$)/.test(text) || this.keyAt(line, column))) return this.block(column);
      return this.scalar(column, indent);
    }

    scalar(column, indent) {
      const line = this.lines[this.i];
      const text = line.slice(column);
      const first = text[0];
      if (first === "|" || first === ">") return this.literal(text, indent);
      if (first === "\"" || first === "'") return this.quoted(column, indent);
      if (first === "[" || first === "{") return this.flow(column, indent);
      if (first === "@" || first === "`" || first === "%") this.fail(first === "%" ? "found character that cannot start any token" : "found character that cannot start any token", this.i, column);
      const colon = colonAt(text);
      if (colon >= 0) this.fail("mapping values are not allowed in this context", this.i, column + colon);
      const words = [uncomment(text).trim()];
      const ended = /(^|\s)#/.test(text);
      this.i += 1;
      // A plain value goes on over the lines that are further in.
      while (!ended && this.i < this.lines.length) {
        const next = this.lines[this.i];
        const space = /^\s*/.exec(next)[0].length;
        if (space === next.length) {
          this.i += 1;
          continue;
        }
        if (space <= indent || next[space] === "#") break;
        const mark = colonAt(next, space);
        if (mark >= 0) this.fail("mapping values are not allowed in this context", this.i, mark);
        words.push(uncomment(next).trim());
        this.i += 1;
      }
      return words.length > 1 ? words.join(" ") : plain(words[0]);
    }

    literal(head, indent) {
      const [, kind, how] = /^([|>])([-+\d]*)/.exec(head);
      const lines = [];
      let width = /\d/.test(how) ? indent + Number(/\d/.exec(how)[0]) : 0;
      this.i += 1;
      for (; this.i < this.lines.length; this.i += 1) {
        const line = this.lines[this.i];
        const space = /^ */.exec(line)[0].length;
        if (space === line.length) {
          lines.push(line.slice(width || line.length));
          continue;
        }
        if (!width) {
          if (space <= indent) break;
          width = space;
        }
        if (space < width) break;
        lines.push(line.slice(width));
      }
      let end = lines.length;
      while (end && !lines[end - 1].trim()) end -= 1;
      const tail = lines.slice(end);
      const body = lines.slice(0, end);
      let text = body.join("\n");
      if (kind === ">") {
        text = "";
        body.forEach((line, i) => {
          if (!i) text = line;
          else if (!line) text += "\n";
          else if (/^\s/.test(line) || /^\s/.test(body[i - 1])) text += "\n" + line;
          else text += (body[i - 1] ? " " : "") + line;
        });
      }
      if (!body.length) return "";
      return text + (how.includes("-") ? "" : "\n") + (how.includes("+") ? tail.map(() => "\n").join("") : "");
    }

    unescape(text) {
      return text.replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|\n|([\s\S]))/gi, (whole, x, u, c) => (x || u ? String.fromCharCode(parseInt(x || u, 16)) : { n: "\n", t: "\t", r: "\r", 0: "\0", e: "\x1b", a: "\x07", b: "\b" }[c] ?? c ?? ""));
    }

    // From a quote to the one that closes it, which may be lines further on.
    quoted(column, indent) {
      const { text, end, line } = this.string(column);
      const rest = uncomment(this.lines[line].slice(end));
      if (rest.trim()) this.fail("did not find expected key", line, end + /^\s*/.exec(rest)[0].length);
      this.i = line + 1;
      const next = this.peek();
      if (next > indent && indent >= 0 && this.keyAt(this.lines[this.i], next)) this.fail("did not find expected key", this.i, next);
      return text;
    }

    string(column, from = this.i) {
      const quote = this.lines[from][column];
      let out = "";
      let i = column + 1;
      let line = from;
      for (;;) {
        const text = this.lines[line];
        while (i < text.length) {
          if (quote === "\"" && text[i] === "\\") {
            out += text.slice(i, i + 2);
            i += 2;
          } else if (text[i] === quote) {
            if (quote === "'" && text[i + 1] === "'") {
              out += "'";
              i += 2;
            } else return { text: quote === "\"" ? this.unescape(out) : out, end: i + 1, line };
          } else {
            out += text[i];
            i += 1;
          }
        }
        line += 1;
        if (line >= this.lines.length) this.fail("found unexpected end of stream", this.lines.length, 0);
        out = out.replace(/\s+$/, "") + " ";
        i = /^\s*/.exec(this.lines[line])[0].length;
      }
    }

    // [a, b] and { a: b }.
    flow(column, indent) {
      let line = this.i;
      let i = column;
      const skip = () => {
        for (;;) {
          while (i < this.lines[line].length && /\s/.test(this.lines[line][i])) i += 1;
          if (i < this.lines[line].length && this.lines[line][i] !== "#") return this.lines[line][i];
          line += 1;
          i = 0;
          if (line >= this.lines.length) this.fail("did not find expected ',' or ']'", this.lines.length, 0);
        }
      };
      const one = () => {
        const start = skip();
        const [atLine, atColumn] = [line, i];
        if (start === "[") {
          const items = at([], line + 1, i + 1);
          i += 1;
          for (;;) {
            if (skip() === "]") {
              i += 1;
              return items;
            }
            items.push(one());
            const next = skip();
            if (next === ",") i += 1;
            else if (next !== "]") this.fail("did not find expected ',' or ']'", line, i);
          }
        }
        if (start === "{") {
          const map = at({}, line + 1, i + 1);
          i += 1;
          for (;;) {
            if (skip() === "}") {
              i += 1;
              return map;
            }
            if (this.lines[line][i] === "{") this.fail("found unacceptable key (unhashable type: 'AnsibleMapping')", line, i);
            const key = one();
            if (skip() === ":") {
              i += 1;
              skip();
              map[key] = /[,}]/.test(this.lines[line][i]) ? null : one();
            } else map[key] = null;
            const next = skip();
            if (next === ",") i += 1;
            else if (next !== "}") this.fail("did not find expected ',' or '}'", line, i);
          }
        }
        if (start === "\"" || start === "'") {
          const found = this.string(i, line);
          line = found.line;
          i = found.end;
          return found.text;
        }
        const text = this.lines[line];
        while (i < text.length && !/[,[\]{}]/.test(text[i]) && !(text[i] === ":" && (/[\s,}\]]/.test(text[i + 1] || " "))) && !(text[i] === "#" && /\s/.test(text[i - 1]))) i += 1;
        if (i === atColumn) this.fail("did not find expected node content", atLine, atColumn);
        return plain(text.slice(atColumn, i).trim());
      };
      const value = one();
      const rest = uncomment(this.lines[line].slice(i));
      if (rest.trim()) this.fail("did not find expected key", line, i + /^\s*/.exec(rest)[0].length);
      this.i = line + 1;
      void indent;
      return value;
    }
  }
  const yaml = (text) => new Yaml(text).document();

  // A value as YAML text, as to_nice_yaml writes it.
  function toYaml(value, indent = 4, depth = 0, compact = false) {
    const word = (one) => {
      if (one === null || one === undefined) return "null";
      if (typeof one === "boolean" || typeof one === "number") return String(one);
      if (one === "" || plain(one) !== one || /^[\s!&*?|>'"%@`{[\-#]|: |\s$| #|:$/.test(one)) return "'" + one.replace(/'/g, "''") + "'";
      return one.includes("\n") ? JSON.stringify(one) : one;
    };
    const pad = " ".repeat(depth);
    if (Array.isArray(value)) {
      if (!value.length) return "[]\n";
      return value.map((one) => {
        const inner = one && typeof one === "object" ? toYaml(one, indent, depth + 2, compact) : word(one) + "\n";
        return pad + "-   ".slice(0, compact ? 2 : 4) + (one && typeof one === "object" && Object.keys(one).length ? toYaml(one, indent, depth + (compact ? 2 : 4), compact).replace(/^\s+/, "") : inner);
      }).join("");
    }
    if (value && typeof value === "object") {
      const keys = Object.keys(value).sort();
      if (!keys.length) return "{}\n";
      return keys.map((key) => {
        const one = value[key];
        const big = one && typeof one === "object" && Object.keys(one).length;
        return pad + word(key) + ":" + (big ? "\n" + toYaml(one, indent, Array.isArray(one) ? depth : depth + indent, compact) : " " + (one && typeof one === "object" ? toYaml(one).trim() : word(one)) + "\n");
      }).join("");
    }
    return word(value) + "\n";
  }

  // ---------------------------------------------------------------- Jinja2: values

  // A name nobody has given a value. Using it is an error, but testing it isn't.
  class Undefined {
    constructor(why) { this.why = why; }
  }
  class JinjaError extends Error {
    // `source` is the template it happened in. Ansible puts its own words around both, in rhel-ansible.js.
    constructor(message, undefinedName = false, source = "") {
      super(message);
      this.undefined = undefinedName;
      this.source = source;
    }
  }
  const need = (value) => {
    if (value instanceof Undefined) throw new JinjaError(value.why, true);
    return value;
  };
  const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Undefined) && !(value instanceof Vaulted);

  // Values as Python writes them.
  function repr(value) {
    if (value === null || value === undefined) return "None";
    if (value === true) return "True";
    if (value === false) return "False";
    if (typeof value === "string") return value.includes("'") && !value.includes("\"") ? "\"" + value + "\"" : "'" + value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\t/g, "\\t") + "'";
    if (Array.isArray(value)) return "[" + value.map(repr).join(", ") + "]";
    if (isMap(value)) return "{" + Object.entries(value).map(([key, one]) => repr(key) + ": " + repr(one)).join(", ") + "}";
    return String(value);
  }
  const text = (value) => (typeof value === "string" ? value : value === null || value === undefined ? "" : repr(value));
  const truth = (value) => {
    need(value);
    if (Array.isArray(value)) return value.length > 0;
    return isMap(value) ? Object.keys(value).length > 0 : Boolean(value);
  };
  const same = (a, b) => (a !== null && b !== null && typeof a === "object" && typeof b === "object" ? repr(a) === repr(b) : a === b || (typeof a === "boolean" && typeof b === "number" && Number(a) === b) || (typeof b === "boolean" && typeof a === "number" && Number(b) === a));
  const list = (value) => (Array.isArray(need(value)) ? value : isMap(value) ? Object.keys(value) : typeof value === "string" ? [...value] : []);
  // JSON as Python writes it: with spaces, and sorted when it's for reading.
  function json(value, nice = 0, depth = 0) {
    const pad = nice ? "\n" + " ".repeat(nice * (depth + 1)) : "";
    const end = nice ? "\n" + " ".repeat(nice * depth) : "";
    if (value instanceof Vaulted) return JSON.stringify(value.text);
    if (Array.isArray(value)) return value.length ? "[" + pad + value.map((one) => json(one, nice, depth + 1)).join(nice ? "," + pad : ", ") + end + "]" : "[]";
    if (isMap(value)) {
      const keys = nice ? Object.keys(value).sort((a, b) => (a < b ? -1 : 1)) : Object.keys(value);
      return keys.length ? "{" + pad + keys.map((key) => JSON.stringify(key) + ": " + json(value[key], nice, depth + 1)).join(nice ? "," + pad : ", ") + end + "}" : "{}";
    }
    return JSON.stringify(value === undefined ? null : value).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  }

  // Python's regular expressions, near enough.
  const regex = (source, flags = "") => new RegExp(source.replace(/^\(\?([imsx]+)\)/, (whole, on) => { flags += on.replace(/x/g, ""); return ""; }).replace(/\(\?P</g, "(?<").replace(/\\Z/g, "$").replace(/\\A/g, "^"), flags);
  const swap = (replace) => String(replace).replace(/\$/g, "$$$$").replace(/\\g<(\w+)>/g, (whole, name) => (/^\d+$/.test(name) ? "$" + name : "$<" + name + ">")).replace(/\\(\d)/g, "$$$1");

  const utf8 = (value) => unescape(encodeURIComponent(value));
  const base64 = (value) => root.btoa(utf8(value));
  const unbase64 = (value) => decodeURIComponent(escape(root.atob(value)));
  const path = (value) => String(need(value));

  const attribute = (one, name) => String(name).split(".").reduce((value, key) => (value === undefined || value === null ? undefined : value[/^\d+$/.test(key) && Array.isArray(value) ? Number(key) : key]), one);
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const FILTERS = {
    default: (value, args, named) => (value instanceof Undefined || ((args[1] || named.boolean) && !truth(value)) ? (args.length ? args[0] : "") : value),
    mandatory: (value) => { if (value instanceof Undefined) throw new JinjaError("Mandatory variable " + value.why.replace(" is undefined", "") + " not defined."); return value; },
    upper: (value) => text(value).toUpperCase(), lower: (value) => text(value).toLowerCase(),
    capitalize: (value) => text(value).charAt(0).toUpperCase() + text(value).slice(1).toLowerCase(),
    title: (value) => text(value).toLowerCase().replace(/(^|[^a-z0-9'])([a-z])/g, (whole, a, b) => a + b.toUpperCase()),
    replace: (value, [a, b]) => text(value).split(a).join(b), trim: (value) => text(value).trim(),
    string: (value) => text(value), int: (value, [other = 0]) => { const n = parseInt(value, 10); return Number.isNaN(n) ? (value === true ? 1 : other) : n; },
    float: (value) => Number(value) || 0, abs: (value) => Math.abs(value), round: (value, [places_ = 0, how = "common"]) => { const by = 10 ** places_; return { common: Math.round, floor: Math.floor, ceil: Math.ceil }[how](value * by) / by; },
    bool: (value) => (typeof value === "string" ? /^(?:yes|on|1|true|t|y)$/i.test(value) : Boolean(value)),
    length: (value) => (isMap(value) ? Object.keys(value).length : value.length), list: (value) => [...list(value)],
    first: (value) => list(value)[0], last: (value) => list(value)[list(value).length - 1], min: (value) => [...list(value)].sort(compare)[0], max: (value) => [...list(value)].sort(compare).pop(),
    sum: (value, args, named) => list(value).reduce((sum, one) => sum + Number(named.attribute ? attribute(one, named.attribute) : one), named.start || 0),
    join: (value, [by = ""], named) => list(value).map((one) => text(named.attribute ? attribute(one, named.attribute) : one)).join(by),
    sort: (value, args, named) => { const sorted = [...list(value)].sort((a, b) => (named.attribute ? compare(attribute(a, named.attribute), attribute(b, named.attribute)) : compare(a, b))); return args[0] || named.reverse ? sorted.reverse() : sorted; },
    unique: (value) => list(value).filter((one, i, all) => all.findIndex((other) => same(one, other)) === i), reverse: (value) => (typeof value === "string" ? [...value].reverse().join("") : [...list(value)].reverse()),
    union: (value, [other]) => FILTERS.unique([...list(value), ...list(other)]), difference: (value, [other]) => list(value).filter((one) => !list(other).some((two) => same(one, two))), intersect: (value, [other]) => list(value).filter((one) => list(other).some((two) => same(one, two))),
    flatten: (value) => list(value).flat(Infinity), split: (value, [by]) => (by === undefined ? text(value).trim().split(/\s+/) : text(value).split(by)), splitlines: (value) => text(value).split("\n"),
    map: (value, args, named, env) => list(value).map((one) => { if (named.attribute !== undefined) { const found = attribute(one, named.attribute); return found === undefined ? ("default" in named ? named.default : new Undefined("'dict object' has no attribute '" + named.attribute + "'")) : found; } return env.filter(args[0], one, args.slice(1), {}); }),
    select: (value, [test, ...more], named, env) => list(value).filter((one) => (test ? env.test(test, one, more) : truth(one))), reject: (value, [test, ...more], named, env) => list(value).filter((one) => !(test ? env.test(test, one, more) : truth(one))),
    selectattr: (value, [name, test, ...more], named, env) => list(value).filter((one) => { const found = attribute(one, name); return test ? env.test(test, found === undefined ? new Undefined("'dict object' has no attribute '" + name + "'") : found, more) : found !== undefined && truth(found); }),
    rejectattr: (value, args, named, env) => { const kept = FILTERS.selectattr(value, args, named, env); return list(value).filter((one) => !kept.includes(one)); },
    combine: (value, others, named) => others.flat().reduce((all, one) => { const next = { ...all }; for (const [key, item] of Object.entries(one)) next[key] = named.recursive && isMap(next[key]) && isMap(item) ? FILTERS.combine(next[key], [item], named) : item; return next; }, value),
    dict2items: (value, args, named) => Object.entries(value).map(([key, one]) => ({ [named.key_name || "key"]: key, [named.value_name || "value"]: one })), items2dict: (value, args, named) => Object.fromEntries(list(value).map((one) => [one[named.key_name || "key"], one[named.value_name || "value"]])),
    items: (value) => Object.entries(value), dictsort: (value) => Object.entries(value).sort((a, b) => compare(a[0], b[0])), zip: (value, [other]) => list(value).slice(0, list(other).length).map((one, i) => [one, other[i]]),
    subelements_of: (value, [name]) => list(value).flatMap((one) => [attribute(one, name) ?? []].flat().map((sub) => [one, sub])),
    subelements: (value, [name]) => list(value).flatMap((one) => (attribute(one, name) || []).map((sub) => [one, sub])),
    ternary: (value, [a, b, c]) => (value === null && c !== undefined ? c : truth(value) ? a : b), random: (value, args, named, env) => list(value)[Math.floor(env.random() * list(value).length)],
    to_json: (value) => json(value), to_nice_json: (value, args, named) => json(value, named.indent || 4), from_json: (value) => JSON.parse(value), to_yaml: (value) => toYaml(value, 2, 0, true), to_nice_yaml: (value, args, named) => toYaml(value, named.indent || 4), from_yaml: (value) => yaml(value), tojson: (value) => json(value),
    b64encode: (value) => base64(value), b64decode: (value) => unbase64(value),
    basename: (value) => path(value).split("/").pop(), dirname: (value) => path(value).split("/").slice(0, -1).join("/") || (path(value)[0] === "/" ? "/" : ""), splitext: (value) => { const hit = /^(.*?)(\.[^./]*)?$/.exec(value); return [hit[1], hit[2] || ""]; }, realpath: path, expanduser: path,
    regex_replace: (value, [find, put = ""], named) => text(value).replace(regex(find, "g" + (named.ignorecase ? "i" : "") + (named.multiline ? "m" : "")), swap(put)), regex_search: (value, [find, ...groups]) => { const hit = regex(find).exec(text(value)); return hit ? (groups.length ? groups.map((one) => hit[Number(one.replace(/\D/g, ""))]) : hit[0]) : null; }, regex_findall: (value, [find]) => [...text(value).matchAll(regex(find, "g"))].map((hit) => (hit.length > 2 ? hit.slice(1) : hit[hit.length - 1])), regex_escape: (value) => text(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    indent: (value, [by = 4, first = false]) => text(value).split("\n").map((line, i) => (line && (i || first) ? " ".repeat(by) + line : line)).join("\n"), quote: (value) => (/^[\w@%+=:,./-]+$/.test(value) ? value : "'" + text(value).replace(/'/g, "'\"'\"'") + "'"), comment: (value) => "#\n" + text(value).split("\n").map((line) => "# " + line + "\n").join("") + "#",
    human_readable: (value) => { let n = Number(value); const units = ["Bytes", "KB", "MB", "GB", "TB"]; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i += 1; } return n.toFixed(2) + " " + units[i]; }, human_to_bytes: (value) => { const hit = /([\d.]+)\s*([KMGT]?)/i.exec(value); return Math.round(Number(hit[1]) * 1024 ** " KMGT".indexOf(hit[2].toUpperCase() || " ")); },
    password_hash: (value, [kind = "sha512", salt], named, env) => env.hash(text(value), kind, salt), hash: (value) => env0(text(value)), sha1: (value) => env0(text(value)), checksum: (value) => env0(text(value)), wordcount: (value) => text(value).split(/\s+/).filter(Boolean).length, center: (value, [width]) => { const s = text(value); const left = Math.floor((width - s.length) / 2); return left > 0 ? " ".repeat(left) + s + " ".repeat(width - s.length - left) : s; }, type_debug: (value) => (Array.isArray(value) ? "list" : isMap(value) ? "dict" : typeof value === "boolean" ? "bool" : typeof value === "number" ? (Number.isInteger(value) ? "int" : "float") : value === null ? "NoneType" : "str"),
    batch: (value, [size]) => { const out = []; for (let i = 0; i < value.length; i += size) out.push(value.slice(i, i + size)); return out; }, extract: (value, [from, more]) => { const found = from[value]; return more ? [more].flat().reduce((one, key) => one && one[key], found) : found; }, groupby: (value, [name]) => { const all = new Map(); for (const one of value) { const key = attribute(one, name); all.set(key, [...(all.get(key) || []), one]); } return [...all].sort((a, b) => compare(a[0], b[0])); }, product: (value, [other]) => list(value).flatMap((one) => list(other).map((two) => [one, two])),
  };
  Object.assign(FILTERS, { d: FILTERS.default, count: FILTERS.length, difference: FILTERS.difference });
  // A forty-digit number that stands for some text.
  function env0(value) {
    let out = "";
    for (let round = 0; round < 5; round += 1) {
      let hash = 2166136261 ^ (round * 7919);
      for (const c of value) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
      out += (Math.imul(hash ^ (hash >>> 15), 1540483477) >>> 0).toString(16).padStart(8, "0");
    }
    return out;
  }

  const TESTS = {
    defined: (value) => !(value instanceof Undefined), undefined: (value) => value instanceof Undefined, none: (value) => need(value) === null, string: (value) => typeof value === "string", number: (value) => typeof value === "number", integer: (value) => Number.isInteger(value), boolean: (value) => typeof value === "boolean", mapping: isMap, sequence: (value) => Array.isArray(value) || typeof value === "string" || isMap(value), iterable: (value) => Array.isArray(value) || typeof value === "string" || isMap(value),
    true: (value) => value === true, false: (value) => value === false, even: (value) => value % 2 === 0, odd: (value) => Math.abs(value % 2) === 1, divisibleby: (value, [by]) => value % by === 0, in: (value, [where]) => within(value, where), contains: (value, [what]) => within(what, value), sameas: (value, [other]) => value === other, equalto: (value, [other]) => same(value, other), "==": (value, [other]) => same(value, other), eq: (value, [other]) => same(value, other), ne: (value, [other]) => !same(value, other), "!=": (value, [other]) => !same(value, other), gt: (value, [other]) => value > other, ge: (value, [other]) => value >= other, lt: (value, [other]) => value < other, le: (value, [other]) => value <= other, ">": (value, [other]) => value > other, "<": (value, [other]) => value < other, ">=": (value, [other]) => value >= other, "<=": (value, [other]) => value <= other, lower: (value) => value === value.toLowerCase(), upper: (value) => value === value.toUpperCase(),
    match: (value, [find]) => regex("^(?:" + find + ")").test(value), search: (value, [find]) => regex(find).test(value), regex: (value, [find]) => regex(find).test(value),
    succeeded: (value) => !need(value).failed, success: (value) => !need(value).failed, failed: (value) => Boolean(need(value).failed), changed: (value) => Boolean(need(value).changed), skipped: (value) => Boolean(need(value).skipped), subset: (value, [all]) => value.every((one) => all.some((two) => same(one, two))), superset: (value, [some]) => some.every((one) => value.some((two) => same(one, two))), version: (value, [other, how = "=="]) => { const parts = (one) => String(one).split(/[.-]/).map((n) => (/^\d+$/.test(n) ? Number(n) : n)); const [a, b] = [parts(value), parts(other)]; let order = 0; for (let i = 0; i < Math.max(a.length, b.length) && !order; i += 1) order = compare(a[i] ?? 0, b[i] ?? 0); return { "==": order === 0, "=": order === 0, eq: order === 0, "!=": order !== 0, ne: order !== 0, ">": order > 0, gt: order > 0, ">=": order >= 0, ge: order >= 0, "<": order < 0, lt: order < 0, "<=": order <= 0, le: order <= 0 }[how]; },
  };
  TESTS.version_compare = TESTS.version;
  const within = (what, where) => {
    need(where);
    need(what);
    if (typeof where === "string") return where.includes(String(what));
    return Array.isArray(where) ? where.some((one) => same(one, what)) : isMap(where) ? what in where : false;
  };

  const METHODS = {
    string: { upper: (s) => s.toUpperCase(), lower: (s) => s.toLowerCase(), strip: (s, [c]) => (c ? s.replace(new RegExp("^[" + c.replace(/[\]\\^-]/g, "\\$&") + "]+|[" + c.replace(/[\]\\^-]/g, "\\$&") + "]+$", "g"), "") : s.trim()), lstrip: (s) => s.replace(/^\s+/, ""), rstrip: (s) => s.replace(/\s+$/, ""), split: (s, [by, n]) => (by === undefined ? s.trim().split(/\s+/) : n !== undefined ? [...s.split(by).slice(0, n), s.split(by).slice(n).join(by)] : s.split(by)), splitlines: (s) => s.replace(/\n$/, "").split("\n"), startswith: (s, [a]) => s.startsWith(a), endswith: (s, [a]) => s.endsWith(a), replace: (s, [a, b]) => s.split(a).join(b), join: (s, [all]) => all.map(text).join(s), find: (s, [a]) => s.indexOf(a), count: (s, [a]) => s.split(a).length - 1, isdigit: (s) => /^\d+$/.test(s), capitalize: (s) => FILTERS.capitalize(s), title: (s) => FILTERS.title(s), format: (s, args) => { let i = 0; return s.replace(/\{(\d*)\}/g, (whole, n) => text(args[n === "" ? i++ : Number(n)])); }, zfill: (s, [n]) => s.padStart(n, "0"), ljust: (s, [n]) => s.padEnd(n), rjust: (s, [n]) => s.padStart(n) },
    list: { append: (l, [a]) => { l.push(a); return null; }, extend: (l, [a]) => { l.push(...a); return null; }, index: (l, [a]) => l.findIndex((one) => same(one, a)), count: (l, [a]) => l.filter((one) => same(one, a)).length },
    map: { items: (m) => Object.entries(m), keys: (m) => Object.keys(m), values: (m) => Object.values(m), get: (m, [key, other = null]) => (key in m ? m[key] : other), update: (m, [other]) => { Object.assign(m, other); return null; } },
  };

  // ---------------------------------------------------------------- Jinja2: expressions

  function lex(source) {
    const tokens = [];
    const pattern = /\s+|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\d+\.\d+|\d+)|([A-Za-z_]\w*)|(\*\*|\/\/|==|!=|<=|>=|[-+*/%~|.,:()[\]{}<>=])/gy;
    let end = 0;
    for (let hit = pattern.exec(source); hit; hit = pattern.exec(source)) {
      end = pattern.lastIndex;
      if (hit[1]) tokens.push({ kind: "value", value: hit[1].slice(1, -1).replace(/\\(.)/g, (whole, c) => ({ n: "\n", t: "\t", "\\": "\\", "'": "'", "\"": "\"" }[c] ?? whole)) });
      else if (hit[2]) tokens.push({ kind: "value", value: Number(hit[2]) });
      else if (hit[3]) tokens.push({ kind: "name", value: hit[3] });
      else if (hit[4]) tokens.push({ kind: "op", value: hit[4] });
    }
    if (end < source.length) throw new JinjaError("unexpected char " + repr(source[end]) + " at " + end, false, source);
    return tokens;
  }

  class Expression {
    constructor(source, env) {
      Object.assign(this, { source, env, tokens: lex(source), i: 0 });
    }

    fail(what) { throw new JinjaError(what, false, (this.env.whole || this.source)); }
    peek(value) { const token = this.tokens[this.i]; return Boolean(token && token.value === value && token.kind !== "value"); }
    take(value) { if (!this.peek(value)) return false; this.i += 1; return true; }
    expect(value) { if (!this.take(value)) { const token = this.tokens[this.i]; this.fail(token ? "expected token " + repr(value) + ", got " + repr(token.kind === "name" || token.kind === "op" ? token.value : typeof token.value === "number" ? "integer" : "string") : "unexpected end of template, expected " + repr(value)); } }

    all() {
      if (!this.tokens.length) this.fail("Expected an expression, got 'end of print statement'");
      const run = this.either();
      if (this.i < this.tokens.length) this.fail("expected token 'end of print statement', got " + repr(String(this.tokens[this.i].value)));
      return run;
    }

    // Each part gives a function of the names in force, so that what isn't needed isn't worked out.
    either() {
      const value = this.or();
      if (!this.take("if")) return value;
      const test = this.or();
      const other = this.take("else") ? this.either() : () => new Undefined("the inline if-expression evaluated to false and no else section was defined.");
      return (vars) => (truth(test(vars)) ? value(vars) : other(vars));
    }

    or() {
      let left = this.and();
      while (this.take("or")) {
        const [a, b] = [left, this.and()];
        left = (vars) => { const value = a(vars); return truth(value) ? value : b(vars); };
      }
      return left;
    }

    and() {
      let left = this.not();
      while (this.take("and")) {
        const [a, b] = [left, this.not()];
        left = (vars) => { const value = a(vars); return truth(value) ? b(vars) : value; };
      }
      return left;
    }

    not() {
      if (!this.take("not")) return this.compared();
      const value = this.not();
      return (vars) => !truth(value(vars));
    }

    compared() {
      let left = this.sum();
      for (;;) {
        const op = ["==", "!=", "<=", ">=", "<", ">", "in"].find((one) => this.peek(one)) || (this.peek("not") && (this.tokens[this.i + 1] || {}).value === "in" ? "not in" : "");
        if (!op) return left;
        this.i += op === "not in" ? 2 : 1;
        const [a, b] = [left, this.sum()];
        left = (vars) => {
          const [x, y] = [need(a(vars)), need(b(vars))];
          if (op === "in") return within(x, y);
          if (op === "not in") return !within(x, y);
          if (op === "==") return same(x, y);
          if (op === "!=") return !same(x, y);
          if (typeof x !== typeof y) throw new JinjaError("Unexpected templating type error occurred on (" + (this.env.whole || this.source) + "): '" + op + "' not supported between instances of '" + FILTERS.type_debug(x) + "' and '" + FILTERS.type_debug(y) + "'");
          return op === "<" ? x < y : op === ">" ? x > y : op === "<=" ? x <= y : x >= y;
        };
      }
    }

    sum() {
      let left = this.term();
      for (;;) {
        const op = ["+", "-", "~"].find((one) => this.peek(one));
        if (!op) return left;
        this.i += 1;
        const [a, b] = [left, this.term()];
        left = (vars) => {
          const [x, y] = [need(a(vars)), need(b(vars))];
          if (op === "~") return text(x) + text(y);
          if (op === "-") return x - y;
          if (Array.isArray(x) && Array.isArray(y)) return [...x, ...y];
          if (typeof x !== typeof y) throw new JinjaError("Unexpected templating type error occurred on (" + (this.env.whole || this.source) + "): " + (typeof x === "string" ? "can only concatenate str (not \"" + FILTERS.type_debug(y) + "\") to str" : "unsupported operand type(s) for +: '" + FILTERS.type_debug(x) + "' and '" + FILTERS.type_debug(y) + "'"));
          return x + y;
        };
      }
    }

    term() {
      let left = this.unary();
      for (;;) {
        const op = ["*", "//", "/", "%", "**"].find((one) => this.peek(one));
        if (!op) return left;
        this.i += 1;
        const [a, b] = [left, this.unary()];
        left = (vars) => {
          const [x, y] = [need(a(vars)), need(b(vars))];
          if (op === "*") return typeof x === "string" ? x.repeat(y) : x * y;
          return op === "//" ? Math.floor(x / y) : op === "/" ? x / y : op === "%" ? ((x % y) + y) % y : x ** y;
        };
      }
    }

    unary() {
      if (this.take("-")) {
        const value = this.unary();
        return (vars) => -need(value(vars));
      }
      return this.piped(this.after(this.atom()));
    }

    atom() {
      const token = this.tokens[this.i];
      if (!token) this.fail("unexpected 'end of template'");
      this.i += 1;
      if (token.kind === "value") {
        let { value } = token;
        while (typeof value === "string" && this.tokens[this.i] && this.tokens[this.i].kind === "value" && typeof this.tokens[this.i].value === "string") value += this.tokens[this.i++].value;
        return () => value;
      }
      if (token.kind === "name") {
        const words = { true: true, false: false, none: null, True: true, False: false, None: null };
        if (token.value in words) return () => words[token.value];
        return (vars) => this.env.look(token.value, vars);
      }
      if (token.value === "(") {
        if (this.take(")")) return () => [];
        const first = this.either();
        if (!this.peek(",")) {
          this.expect(")");
          return first;
        }
        const items = [first];
        while (this.take(",")) if (!this.peek(")")) items.push(this.either());
        this.expect(")");
        return (vars) => items.map((one) => one(vars));
      }
      if (token.value === "[") {
        const items = [];
        while (!this.take("]")) {
          items.push(this.either());
          if (!this.peek("]")) this.expect(",");
        }
        return (vars) => items.map((one) => need(one(vars)));
      }
      if (token.value === "{") {
        const items = [];
        while (!this.take("}")) {
          const key = this.either();
          this.expect(":");
          items.push([key, this.either()]);
          if (!this.peek("}")) this.expect(",");
        }
        return (vars) => Object.fromEntries(items.map(([key, one]) => [key(vars), need(one(vars))]));
      }
      return this.fail("unexpected " + repr(token.value));
    }

    args() {
      const plain_ = [];
      const named = [];
      while (!this.take(")")) {
        const token = this.tokens[this.i];
        if (token && token.kind === "name" && (this.tokens[this.i + 1] || {}).value === "=" && this.tokens[this.i + 1].kind === "op") {
          this.i += 2;
          named.push([token.value, this.either()]);
        } else plain_.push(this.either());
        if (!this.peek(")")) this.expect(",");
      }
      return (vars) => [plain_.map((one) => one(vars)), Object.fromEntries(named.map(([name, one]) => [name, one(vars)]))];
    }

    // .name, [key], [1:2] and (…), as many as there are.
    after(value) {
      for (;;) {
        if (this.take(".")) {
          const name = String((this.tokens[this.i] || {}).value);
          this.i += 1;
          const before = value;
          if (this.take("(")) {
            const args = this.args();
            value = (vars) => {
              const thing = need(before(vars));
              const kind = typeof thing === "string" ? "string" : Array.isArray(thing) ? "list" : "map";
              if (kind === "map" && typeof thing[name] === "function") return thing[name](...args(vars));
              const method = METHODS[kind][name];
              if (!method) throw new JinjaError("'" + { string: "str", list: "list", map: "dict" }[kind] + " object' has no attribute '" + name + "'", true);
              return method(thing, ...args(vars));
            };
          } else value = (vars) => this.env.member(before(vars), name);
        } else if (this.take("[")) {
          const before = value;
          let from;
          if (!this.peek(":")) from = this.either();
          if (this.take(":")) {
            const to = this.peek("]") ? null : this.either();
            this.expect("]");
            value = (vars) => need(before(vars)).slice(from ? from(vars) : 0, to ? to(vars) : undefined);
          } else {
            this.expect("]");
            value = (vars) => this.env.member(before(vars), need(from(vars)));
          }
        } else if (this.take("(")) {
          const args = this.args();
          const before = value;
          value = (vars) => {
            const call = need(before(vars));
            if (typeof call !== "function") throw new JinjaError("'" + FILTERS.type_debug(call) + "' object is not callable");
            return call(...args(vars));
          };
        } else return value;
      }
    }

    piped(value) {
      for (;;) {
        if (this.take("|")) {
          let name = String((this.tokens[this.i] || {}).value);
          this.i += 1;
          while (this.take(".")) name = String(this.tokens[this.i++].value);
          const args = this.take("(") ? this.args() : () => [[], {}];
          const before = value;
          const { env } = this;
          if (!FILTERS[name]) this.fail("Could not load \"" + name + "\": '" + (name.includes(".") ? "Invalid plugin FQCN (" + name + "): Unknown filter" : name) + "'");
          value = (vars) => env.filter(name, before(vars), ...args(vars));
          value = this.after(value);
        } else if (this.take("is")) {
          const no = this.take("not");
          const token = this.tokens[this.i];
          if (!token) this.fail("unexpected 'end of template'");
          this.i += 1;
          let name = String(token.value);
          while (this.take(".")) name = String(this.tokens[this.i++].value);
          let args = () => [[]];
          if (this.take("(")) args = this.args();
          else if (this.tokens[this.i] && (this.tokens[this.i].kind === "value" || /^(?:in|sameas|match|search|contains|version|divisibleby|subset|superset|regex)$/.test(name)) && !/^(?:defined|undefined|none|string|number|mapping|failed|succeeded|changed|skipped)$/.test(name)) {
            const one = this.after(this.atom());
            args = (vars) => [[one(vars)]];
          }
          if (!TESTS[name]) this.fail("Could not load \"" + name + "\": 'Invalid plugin FQCN (" + name + "): Unknown test'");
          const before = value;
          const { env } = this;
          value = (vars) => env.test(name, before(vars), args(vars)[0]) !== no;
        } else return value;
      }
    }
  }

  // ---------------------------------------------------------------- Jinja2: templates

  // What an expression may use: names, filters and tests. `tools` can add functions, such as lookup.
  class Env {
    constructor(vars, tools = {}) {
      Object.assign(this, { vars, tools, random: tools.random || Math.random });
    }

    hash(value, kind, salt) { return this.tools.hash ? this.tools.hash(value, kind, salt) : value; }

    look(name, vars) {
      if (vars && name in vars) return this.settle(vars[name]);
      if (name in this.vars) return this.settle(this.vars[name]);
      if (this.tools.functions && name in this.tools.functions) return this.tools.functions[name];
      const own = { range: ([a, b, step = 1]) => { const [from, to] = b === undefined ? [0, a] : [a, b]; const out = []; for (let i = from; step > 0 ? i < to : i > to; i += step) out.push(i); return out; }, dict: (args, named) => named, namespace: (args, named) => ({ ...named }), omit: null };
      if (name in own) return own[name];
      return new Undefined("'" + name + "' is undefined");
    }

    // Variables may be made of other variables.
    settle(value) {
      if (value instanceof Vaulted) return this.tools.decrypt ? this.tools.decrypt(value.text) : value;
      return this.tools.settle ? this.tools.settle(value) : value;
    }

    member(thing, key) {
      need(thing);
      if (thing === null) throw new JinjaError("'None' has no attribute '" + key + "'", true);
      if (Array.isArray(thing) || typeof thing === "string") {
        const i = Number(key);
        const found = Number.isInteger(i) ? thing[i < 0 ? thing.length + i : i] : undefined;
        return found === undefined ? new Undefined(Number.isInteger(i) ? "list object has no element " + key : "'" + (typeof thing === "string" ? "str" : "list") + " object' has no attribute '" + key + "'") : this.settle(found);
      }
      if (isMap(thing) && Object.prototype.hasOwnProperty.call(thing, key)) return this.settle(thing[key]);
      return new Undefined("'" + (thing && thing.hostvars_ ? "ansible.vars.hostvars.HostVarsVars" : FILTERS.type_debug(thing)) + " object' has no attribute '" + key + "'");
    }

    filter(name, value, args = [], named = {}) {
      if (!FILTERS[name]) throw new JinjaError("No filter named '" + name + "'.", false, this.whole);
      if (name !== "default" && name !== "d" && name !== "mandatory") need(value);
      try {
        return FILTERS[name](value, args, named, this);
      } catch (error) {
        if (error instanceof JinjaError || error instanceof YamlError) throw error;
        throw new JinjaError("Unexpected templating type error occurred on (" + this.whole + "): " + error.message);
      }
    }

    test(name, value, args = []) {
      if (!/^(?:defined|undefined)$/.test(name)) need(value);
      return TESTS[name](value, args);
    }

    run(source, vars) { return new Expression(source.trim(), this).all()(vars); }

    // The text split into { text }, { print } and { tag } pieces, with the white space rules of Ansible's templates.
    pieces(source) {
      const out = [];
      const pattern = /\{\{([-+]?)([\s\S]*?)([-+]?)\}\}|\{%([-+]?)([\s\S]*?)([-+]?)%\}|\{#([-+]?)([\s\S]*?)([-+]?)#\}/g;
      let from = 0;
      let strip = "";
      const add = (value) => {
        if (strip === "-") value = value.replace(/^\s+/, "");
        else if (strip === "line") value = value.replace(/^\n/, "");
        if (value) out.push({ text: value });
      };
      for (let hit = pattern.exec(source); hit; hit = pattern.exec(source)) {
        let before = source.slice(from, hit.index);
        const [left, right] = [hit[1] || hit[4] || hit[7], hit[3] || hit[6] || hit[9]];
        if (left === "-") before = before.replace(/\s+$/, "");
        add(before);
        from = pattern.lastIndex;
        strip = right === "-" ? "-" : hit[2] === undefined && right !== "+" ? "line" : "";
        if (hit[2] !== undefined) out.push({ print: hit[2].trim() });
        else if (hit[5] !== undefined) {
          const tag = hit[5].trim();
          if (tag === "raw") {
            const end = /\{%[-+]?\s*endraw\s*[-+]?%\}/g;
            end.lastIndex = from;
            const stop = end.exec(source);
            if (!stop) throw new JinjaError("Missing end of raw directive", false, source);
            add(source.slice(from, stop.index));
            from = end.lastIndex;
            pattern.lastIndex = from;
            strip = "line";
          } else out.push({ tag });
        }
      }
      const rest = source.slice(from);
      const open = /\{\{|\{%|\{#/.exec(rest);
      if (open) {
        const inside = rest.slice(open.index + 2);
        const stray = /^[^{}]*\}/.test(inside);
        throw new JinjaError(open[0] === "{#" ? "Missing end of comment tag" : stray ? "unexpected '}'" : "unexpected end of template, expected 'end of " + (open[0] === "{{" ? "print statement" : "statement block") + "'.", false, source);
      }
      add(rest);
      return out;
    }

    render(source, vars = {}) {
      this.whole = source;
      const pieces = this.pieces(source);
      let i = 0;
      const until = (ends) => {
        const body = [];
        for (;;) {
          if (i >= pieces.length) {
            if (ends) throw new JinjaError("Unexpected end of template. Jinja was looking for the following tags: " + ends.map((one) => "'" + one + "'").join(" or ") + ". The innermost block that needs to be closed is '" + ends[ends.length - 1].slice(3) + "'.", false, source);
            return { body };
          }
          const piece = pieces[i++];
          if (piece.tag === undefined) {
            body.push(piece);
            continue;
          }
          const [, word, rest] = /^(\w+)\s*([\s\S]*)$/.exec(piece.tag) || [null, piece.tag, ""];
          if (ends && ends.includes(word)) return { body, word, rest };
          if (word === "for") {
            const [, names, over, only] = /^([\w\s,()]+?)\s+in\s+([\s\S]+?)(?:\s+if\s+([\s\S]+))?$/.exec(rest) || [];
            if (!names) throw new JinjaError("expected token 'in', got '" + ((/^for\s+[\w\s,()]*?\w\)?\s+(?!in\b)(\w+)/.exec(piece.tag) || [])[1] || "end of statement block") + "'", false, source);
            const main = until(["else", "endfor"]);
            const other = main.word === "else" ? until(["endfor"]).body : [];
            body.push({ names: names.replace(/[()]/g, "").split(",").map((one) => one.trim()), over: only && /\belse\b/.test(only) ? over + " if " + only : over, only: only && /\belse\b/.test(only) ? "" : only, main: main.body, other });
          } else if (word === "if") {
            const branches = [];
            let test = rest;
            for (;;) {
              const part = until(["elif", "else", "endif"]);
              branches.push({ test, body: part.body });
              if (part.word === "endif") break;
              test = part.word === "elif" ? part.rest : "true";
            }
            body.push({ branches });
          } else if (word === "set") {
            const [, name, value] = /^([\w.]+)\s*=\s*([\s\S]+)$/.exec(rest) || [];
            body.push({ name, value });
          } else if (word === "include") body.push({ include: rest });
          else throw new JinjaError("Encountered unknown tag '" + word + "'." + (ends ? " Jinja was looking for the following tags: " + ends.map((one) => "'" + one + "'").join(" or ") + ". The innermost block that needs to be closed is '" + ends[ends.length - 1].slice(3) + "'." : ""), false, source);
        }
      };
      const { body } = until(null);
      const out = (parts, scope) => parts.map((part) => {
        if (part.text !== undefined) return part.text;
        if (part.print !== undefined) return text(need(this.run(part.print, scope)));
        if (part.branches) {
          const hit = part.branches.find((one) => truth(this.run(one.test, scope)));
          return hit ? out(hit.body, scope) : "";
        }
        if (part.include) return this.tools.include ? this.render(this.tools.include(text(this.run(part.include, scope))), scope) : "";
        if (part.name) {
          const value = need(this.run(part.value, scope));
          const [first, key] = part.name.split(".");
          if (key) scope[first][key] = value;
          else scope[first] = value;
          return "";
        }
        let items = list(this.run(part.over, scope));
        const bind = (one) => (part.names.length > 1 ? Object.fromEntries(part.names.map((name, n) => [name, one[n]])) : { [part.names[0]]: one });
        if (part.only) items = items.filter((one) => truth(this.run(part.only, { ...scope, ...bind(one) })));
        if (!items.length) return out(part.other, scope);
        return items.map((one, n) => out(part.main, { ...scope, ...bind(one), loop: { index: n + 1, index0: n, first: n === 0, last: n === items.length - 1, length: items.length, revindex: items.length - n, previtem: items[n - 1], nextitem: items[n + 1] } })).join("");
      }).join("");
      return out(body, { ...vars });
    }
  }

  // Fills in a value from a playbook. "{{ x }}" on its own keeps the kind of thing x is.
  function fill(source, env, vars) {
    if (source instanceof Vaulted) return env.settle(source);
    if (typeof source !== "string") {
      if (Array.isArray(source)) return source.map((one) => fill(one, env, vars));
      if (isMap(source)) return Object.fromEntries(Object.entries(source).map(([key, one]) => [fill(key, env, vars), fill(one, env, vars)]));
      return source;
    }
    if (!/\{[{%#]/.test(source)) return source;
    const alone = /^\{\{((?:(?!\}\}|\{\{)[\s\S])*)\}\}$/.exec(source.trim());
    if (alone && source.trim() === source) {
      env.whole = source;
      return need(env.run(alone[1].replace(/^[-+]|[-+]$/g, ""), vars));
    }
    const filled = env.render(source, vars);
    // As text, what looks like a list or a map is read as one.
    if (/^\s*[[{][\s\S]*[\]}]\s*$/.test(filled) && !/^\{\{/.test(filled)) {
      try {
        return yaml(filled.replace(/\bNone\b/g, "null"));
      } catch (error) {
        if (!(error instanceof YamlError)) throw error;
      }
    }
    return filled;
  }

  const jinja = (source, vars, tools) => new Env(vars, tools).render(source);

  Object.assign(RHEL, { yaml, toYaml, YamlError, Vaulted, places, jinja, Env, JinjaError, Undefined, fill, repr, json, truth, isMap, digest: env0, pyRegex: regex, pySwap: swap });
})(typeof globalThis === "undefined" ? window : globalThis);
