// Ansible for the practice servers: settings, inventories, playbooks, roles and vaults. It reads the files a student
// writes and runs them against the other servers in the lab, with the modules in rhel-modules.js. The wording and
// layout of its output are copied from ansible-core 2.16 on CentOS Stream 10.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, Shell, add, options, lines, glob, YamlError, Vaulted, places, Env, JinjaError, Undefined, isMap, Broken, modules, quoteWord } = RHEL;

  // Ansible giving up: "ERROR! …".
  class Stop extends Error {
    constructor(message, status = 1) {
      super(message);
      this.status = status;
    }
  }

  const list = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]);
  const commas = (value) => list(value).flatMap((one) => (typeof one === "string" ? one.split(",") : [one])).map((one) => (typeof one === "string" ? one.trim() : one)).filter((one) => one !== "");
  const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : isMap(value) ? Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, sorted(value[key])])) : value instanceof Undefined ? null : value);
  const dump = (value, nice) => RHEL.json(sorted(value), nice);
  const dirname = (path) => path.split("/").slice(0, -1).join("/") || "/";
  const tidy = (path) => {
    const out = [];
    for (const part of path.split("/")) if (part === "..") out.pop(); else if (part && part !== ".") out.push(part);
    return "/" + out.join("/");
  };
  const wrap = (text, width = 79) => {
    const out = [];
    let line = "";
    for (const word of text.split(" ")) {
      let rest = word;
      if (line && line.length + 1 + rest.length > width) {
        // textwrap breaks after a hyphen when it can.
        const cut = rest.lastIndexOf("-", width - line.length - 2);
        if (cut > 0 && /[a-z]-[a-z]/i.test(rest.slice(cut - 1, cut + 2))) {
          line += " " + rest.slice(0, cut + 1);
          rest = rest.slice(cut + 1);
        }
        out.push(line);
        line = rest;
      } else line += (line ? " " : "") + rest;
      while (line.length > width) {
        const cut = line.lastIndexOf("-", width - 1);
        const at = cut > 10 ? cut + 1 : width;
        out.push(line.slice(0, at));
        line = line.slice(at);
      }
    }
    return [...out, line].join("\n");
  };
  const warning = (io, text) => io.err(wrap("[WARNING]: " + text) + "\n");
  const banner = (text) => "\n" + text + " " + "*".repeat(Math.max(3, 79 - text.length)) + "\n";
  // key=value words, as after `-a` and in a one-line task.
  function pairs(text) {
    const out = {};
    const free = [];
    for (const word of String(text).match(/(?:[^\s"']+=)?(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\{\{.*?\}\}|[^\s"'{]|\{(?!\{))+/g) || []) {
      const [, key, value] = /^([A-Za-z_][\w.]*)=([\s\S]*)$/.exec(word) || [];
      if (key) {
        const real = value.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
        out[key] = /^".*"$/s.test(real) ? real.slice(1, -1).replace(/\\(.)/g, "$1") : /^'.*'$/s.test(real) ? real.slice(1, -1) : real;
      }
      else free.push(word);
    }
    return { out, free: free.join(" ") };
  }

  // ---------------------------------------------------------------- Files and their errors

  function where(sh, file, line, column) {
    const text = sh.m.files.has(file) ? sh.m.files.text(file) : "";
    const all = text.split("\n");
    if (all[all.length - 1] === "") all.pop();
    const [before, here] = line > all.length ? [all[all.length - 2] || "", all[all.length - 1] || ""] : [all[line - 2] || "", all[line - 1] || ""];
    let more = "";
    if (here.includes("\t")) more = "There appears to be a tab character at the start of the line.\n\nYAML does not use tabs for formatting. Tabs should be replaced with spaces.\n\nFor example:\n    - name: update tooling\n      vars:\n        version: 1.2.3\n#    ^--- there is a tab there.\n\nShould be written as:\n    - name: update tooling\n      vars:\n        version: 1.2.3\n# ^--- all spaces here.\n";
    else if (here.includes("{{") && here.includes("}}")) more = "We could be wrong, but this one looks like it might be an issue with\nmissing quotes. Always quote template expression brackets when they\nstart a value. For instance:\n\n    with_items:\n      - {{ foo }}\n\nShould be written as:\n\n    with_items:\n      - \"{{ foo }}\"\n";
    return "\n\nThe error appears to be in '" + file + "': line " + line + ", column " + column + ", but may\nbe elsewhere in the file depending on the exact syntax problem.\n\nThe offending line appears to be:\n\n" + before + "\n" + here + "\n" + " ".repeat(Math.max(0, column - 1)) + "^ here\n" + more;
  }
  const spot = (sh, file, value) => {
    const at = value && typeof value === "object" ? places.get(value) : null;
    return at && file ? where(sh, file, at.line, at.column) : "";
  };

  function parse(sh, text, file) {
    try {
      return RHEL.yaml(text);
    } catch (error) {
      if (!(error instanceof YamlError)) throw error;
      throw new Stop("We were unable to read either as JSON nor YAML, these are the errors we got from each:\nJSON: Expecting value: line 1 column 1 (char 0)\n\nSyntax Error while loading YAML.\n  " + error.message + where(sh, file, error.line, error.column).replace(/\n$/, ""), 4);
    }
  }

  // ---------------------------------------------------------------- Vaults

  const HEAD = /^\$ANSIBLE_VAULT;1\.[12];AES256(?:;(\S+))?\s*\n/;
  const vaults = (world) => (world.vaults = world.vaults || new Map());
  const tight = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean).slice(1).join("");
  function lock(world, text, secret) {
    const size = 2 * (64 + 1 + 64 + 1 + 2 * (Math.floor(unescape(encodeURIComponent(text)).length / 16) + 1) * 16);
    let hex = "";
    while (hex.length < size) hex += 3 + String(Math.floor(world.random() * 10));
    vaults(world).set(hex, { text, password: secret.password });
    return "$ANSIBLE_VAULT;1." + (secret.id && secret.id !== "default" ? "2;AES256;" + secret.id : "1;AES256") + "\n" + hex.match(/.{1,80}/g).join("\n") + "\n";
  }
  function unlock(world, text, secrets) {
    const one = vaults(world).get(tight(text));
    return one && secrets.some((secret) => secret.password === one.password) ? one.text : null;
  }
  const vaultFlags = ["--vault-password-file", "--vault-pass-file", "--vault-id"];
  const askVault = (opts) => opts.has("--ask-vault-pass", "--ask-vault-password", "-J");
  // The passwords the options and settings give, asking for any that must be typed.
  function* secretsFrom(sh, opts, conf, io, making) {
    const out = [];
    const prompt = function* (id) {
      const named = id === "default" ? "" : " (" + id + ")";
      const lead = making ? "New " + (named ? "vault" : "Vault") + " password" : "Vault password";
      const said = (yield { ask: lead + named + ": ", secret: true }) || "";
      if (making && ((yield { ask: "Confirm " + (named ? "new vault" : "New Vault") + " password" + named + ": ", secret: true }) || "") !== said) {
        warning(io, "Error in vault password prompt (" + id + "): Passwords do not match");
        throw new Stop("Passwords do not match");
      }
      out.push({ id, password: said });
    };
    const file = (id, name) => {
      const path = sh.files.absolute(sh, name.replace(/^~/, sh.vars.get("HOME")));
      if (!sh.m.files.has(path)) throw new Stop("The vault password file " + path + " was not found");
      const node = sh.files.get(sh, path);
      let text = sh.files.read(sh, path);
      if (node.mode & 0o111) text = RHEL.quiet(sh.m, sh.m.user(sh.user), quoteWord(path)).out;
      if (!text.trim()) throw new Stop("Invalid vault password was provided from file (" + path + ")");
      out.push({ id, password: text.trim() });
    };
    for (const one of opts.all["--vault-id"] || []) {
      const [, id = "default", from] = /^(?:([^@]*)@)?(.+)$/.exec(one);
      if (from === "prompt" || from === "prompt_ask_vault_pass") yield* prompt(id || "default");
      else file(id || "default", from);
    }
    for (const one of [...(opts.all["--vault-password-file"] || []), ...(opts.all["--vault-pass-file"] || [])]) file("default", one);
    if (!out.length && conf.vault_password_file) file("default", conf.at(conf.vault_password_file));
    if (askVault(opts)) yield* prompt("default");
    return out;
  }

  // ---------------------------------------------------------------- Settings

  const TRUE = (value) => /^(?:true|yes|on|1)$/i.test(String(value));
  const SETTINGS = {
    inventory: ["ANSIBLE_INVENTORY", "DEFAULT_HOST_LIST"], remote_user: ["ANSIBLE_REMOTE_USER", "DEFAULT_REMOTE_USER"], host_key_checking: ["ANSIBLE_HOST_KEY_CHECKING", "HOST_KEY_CHECKING"], roles_path: ["ANSIBLE_ROLES_PATH", "DEFAULT_ROLES_PATH"], collections_path: ["ANSIBLE_COLLECTIONS_PATH", "COLLECTIONS_PATHS"], collections_paths: ["ANSIBLE_COLLECTIONS_PATHS", "COLLECTIONS_PATHS"], vault_password_file: ["ANSIBLE_VAULT_PASSWORD_FILE", "DEFAULT_VAULT_PASSWORD_FILE"], ask_pass: ["ANSIBLE_ASK_PASS", "DEFAULT_ASK_PASS"], forks: ["ANSIBLE_FORKS", "DEFAULT_FORKS"], gathering: ["ANSIBLE_GATHERING", "DEFAULT_GATHERING"], interpreter_python: ["ANSIBLE_PYTHON_INTERPRETER", "INTERPRETER_PYTHON"], private_key_file: ["ANSIBLE_PRIVATE_KEY_FILE", "DEFAULT_PRIVATE_KEY_FILE"], remote_port: ["ANSIBLE_REMOTE_PORT", "DEFAULT_REMOTE_PORT"], timeout: ["ANSIBLE_TIMEOUT", "DEFAULT_TIMEOUT"], ask_vault_pass: ["ANSIBLE_ASK_VAULT_PASS", "DEFAULT_ASK_VAULT_PASS"], log_path: ["ANSIBLE_LOG_PATH", "DEFAULT_LOG_PATH"], stdout_callback: ["ANSIBLE_STDOUT_CALLBACK", "DEFAULT_STDOUT_CALLBACK"], retry_files_enabled: ["ANSIBLE_RETRY_FILES_ENABLED", "RETRY_FILES_ENABLED"], deprecation_warnings: ["ANSIBLE_DEPRECATION_WARNINGS", "DEPRECATION_WARNINGS"], nocows: ["ANSIBLE_NOCOWS", "ANSIBLE_NOCOWS"],
    become: ["ANSIBLE_BECOME", "DEFAULT_BECOME", "privilege_escalation"], become_user: ["ANSIBLE_BECOME_USER", "DEFAULT_BECOME_USER", "privilege_escalation"], become_method: ["ANSIBLE_BECOME_METHOD", "DEFAULT_BECOME_METHOD", "privilege_escalation"], become_ask_pass: ["ANSIBLE_BECOME_ASK_PASS", "DEFAULT_BECOME_ASK_PASS", "privilege_escalation"],
  };
  const BOOLEANS = new Set(["host_key_checking", "ask_pass", "ask_vault_pass", "become", "become_ask_pass", "retry_files_enabled", "deprecation_warnings", "nocows"]);

  function settings(sh, io) {
    const { files } = sh.m;
    const home = sh.vars.get("HOME") || "/";
    const here = sh.cwd === "/" ? "/ansible.cfg" : sh.cwd + "/ansible.cfg";
    let path = null;
    const env = sh.vars.get("ANSIBLE_CONFIG");
    const can = (one) => {
      try {
        return files.has(one, "f") && files.may(sh, files.get(sh, one), 4);
      } catch (error) {
        return false;
      }
    };
    if (env) {
      const one = sh.files.absolute(sh, env);
      path = files.has(one, "d") ? one + "/ansible.cfg" : one;
      if (!can(path)) path = null;
    }
    if (!path && can(here)) {
      if (files.get(ROOT, sh.cwd).mode & 0o002) {
        if (io) warning(io, "Ansible is being run in a world writable directory (" + sh.cwd + "), ignoring it as an ansible.cfg source. For more information see https://docs.ansible.com/ansible/devel/reference_appendices/config.html#cfg-in-world-writable-dir");
      } else path = here;
    }
    if (!path && can(home + "/.ansible.cfg")) path = home + "/.ansible.cfg";
    if (!path && can("/etc/ansible/ansible.cfg")) path = "/etc/ansible/ansible.cfg";
    const set = {};
    const from = {};
    if (path) {
      let section = "";
      let last = "";
      lines(files.text(path)).forEach((line, i) => {
        if (/^\s*(?:[#;].*)?$/.test(line)) return;
        const head = /^\[([^\]]+)\]\s*(?:[#;].*)?$/.exec(line);
        const pair = /^([^=:]+?)\s*[=:]\s*(.*?)\s*$/.exec(line);
        if (head) section = head[1];
        else if (/^\s+\S/.test(line) && last) set[section][last] += "\n" + line.trim();
        else if (!section) throw new Stop("Error reading config file (" + path + "): File contains no section headers.\nfile: '" + path + "', line: " + (i + 1) + "\n" + RHEL.repr(line + "\n"), 5);
        else if (!pair) throw new Stop("Error reading config file (" + path + "): Source contains parsing errors: '" + path + "'\n\t[line " + String(i + 1).padStart(2) + "]: " + RHEL.repr(line + "\n"), 5);
        else {
          last = pair[1].toLowerCase();
          (set[section] = set[section] || {})[last] = pair[2].replace(/\s+;.*$/, "").replace(/^(["'])(.*)\1$/, "$2");
        }
      });
    }
    const conf = { path, set, from, home, dir: path ? dirname(path) : sh.cwd };
    for (const [name, [variable, , section = "defaults"]] of Object.entries(SETTINGS)) {
      const said = sh.vars.get(variable);
      if (said !== undefined && said !== "") {
        conf[name] = said;
        from[name] = "env: " + variable;
      } else if (set[section] && set[section][name] !== undefined) {
        conf[name] = set[section][name];
        from[name] = path;
      }
      if (conf[name] !== undefined && BOOLEANS.has(name)) conf[name] = TRUE(conf[name]);
    }
    // Paths in the file are from where the file is.
    conf.at = (one) => (one[0] === "/" ? one : one[0] === "~" ? one.replace(/^~/, home) : tidy(conf.dir + "/" + one));
    conf.roles = (conf.roles_path ? conf.roles_path.split(":").map(conf.at) : [home + "/.ansible/roles", "/usr/share/ansible/roles", "/etc/ansible/roles"]);
    const paths = conf.collections_path || conf.collections_paths;
    conf.collections = paths ? paths.split(":").map(conf.at) : [home + "/.ansible/collections", "/usr/share/ansible/collections"];
    return conf;
  }

  // ---------------------------------------------------------------- Inventories

  // A value beside a host in an INI file: a number, a list and True are what they look like.
  function literal(text) {
    if (/^-?\d+$/.test(text)) return /^-?0\d/.test(text) ? text : Number(text);
    if (/^-?\d+\.\d+$/.test(text)) return Number(text);
    if (text === "True" || text === "False") return text === "True";
    if (text === "None") return null;
    if (/^(["']).*\1$/.test(text)) return text.slice(1, -1);
    if (/^[[{].*[\]}]$/.test(text)) {
      try {
        return RHEL.yaml(text);
      } catch (error) {
        return text;
      }
    }
    return text;
  }
  // web[01:03] is web01, web02 and web03.
  function spread(name) {
    const hit = /^(.*?)\[(\w+):(\w+)(?::(\d+))?\](.*)$/.exec(name);
    if (!hit) return [name];
    const [, before, a, b, step = "1", after] = hit;
    const out = [];
    if (/^\d+$/.test(a)) for (let i = Number(a); i <= Number(b); i += Number(step)) out.push(String(i).padStart(a[0] === "0" ? a.length : 0, "0"));
    else for (let i = a.charCodeAt(0); i <= b.charCodeAt(0); i += Number(step)) out.push(String.fromCharCode(i));
    return out.flatMap((one) => spread(after).map((rest) => before + one + rest));
  }

  class Inventory {
    constructor(sh) {
      this.sh = sh;
      this.hosts = new Map();
      this.groups = new Map();
      this.group("all");
      this.group("ungrouped");
      this.groups.get("all").children.push("ungrouped");
      this.sources = [];
      this.parsed = false;
    }

    group(name) {
      if (!this.groups.has(name)) this.groups.set(name, { name, hosts: [], children: [], vars: {} });
      return this.groups.get(name);
    }

    host(name) {
      if (!this.hosts.has(name)) this.hosts.set(name, { name, vars: {} });
      return this.hosts.get(name);
    }

    put(group, host) {
      const one = this.group(group);
      if (!one.hosts.includes(host)) one.hosts.push(host);
    }

    // Every host in a group and the groups under it.
    members(name) {
      if (name === "all") return [...this.hosts.keys()];
      const one = this.groups.get(name);
      if (!one) return [];
      return [...new Set([...one.hosts, ...one.children.flatMap((child) => this.members(child))])];
    }

    // A host's groups, the most general first.
    groupsOf(host) {
      const depth = (name, seen = []) => Math.max(0, ...[...this.groups.values()].filter((one) => one.children.includes(name) && !seen.includes(one.name)).map((one) => 1 + depth(one.name, [...seen, name])));
      const top = [...this.groups.keys()].filter((name) => name !== "all" && this.members(name).includes(host));
      return top.sort((a, b) => depth(a) - depth(b) || (Number((this.groups.get(a).vars.ansible_group_priority) || 1) - Number((this.groups.get(b).vars.ansible_group_priority) || 1)) || (a < b ? -1 : 1));
    }

    finish() {
      const all = this.groups.get("all");
      const children = new Set([...this.groups.values()].flatMap((one) => (one.name === "all" ? [] : one.children)));
      for (const name of this.groups.keys()) if (name !== "all" && !children.has(name) && !all.children.includes(name)) all.children.push(name);
      const loose = this.groups.get("ungrouped");
      const placed = new Set([...this.groups.values()].filter((one) => one.name !== "all" && one.name !== "ungrouped").flatMap((one) => one.hosts));
      loose.hosts = [...new Set([...loose.hosts, ...all.hosts, ...this.hosts.keys()])].filter((name) => !placed.has(name));
      return this;
    }

    ini(text, path) {
      let [section, kind] = ["ungrouped", "hosts"];
      const pending = new Map();
      lines(text).forEach((line, i) => {
        const fail = (why) => { throw new Error(path + ":" + (i + 1) + ": " + why); };
        const row = line.trim();
        if (!row || /^[#;]/.test(row)) return;
        const head = /^\[([^:\]\s]+)(?::(\w+))?\]\s*(?:#.*)?$/.exec(row);
        if (head) {
          [, section, kind = "hosts"] = head;
          if (!["hosts", "children", "vars"].includes(kind)) fail("Section [" + section + ":" + kind + "] has unknown type: " + kind);
          if (kind === "vars" && !this.groups.has(section)) pending.set(section, { line: i + 1, kind });
          else {
            this.group(section);
            if (pending.has(section)) pending.delete(section);
          }
          return;
        }
        if (row[0] === "[" && !row.includes("]")) throw new Error("not enough values to unpack (expected 3, got 2)");
        if (row[0] === "[") fail("Invalid section entry: '" + row + "'. Please make sure that there are no spaces in the section entry, and that there are no other invalid characters");
        if (kind === "vars") {
          const pair = /^([^\s=]+)\s*=\s*(.*?)(?:\s+#.*)?$/.exec(row);
          if (!pair) fail("Expected key=value, got: " + row);
          this.group(section).vars[pair[1]] = literal(pair[2]);
        } else if (kind === "children") {
          const name = row.split(/\s/)[0];
          if (!this.groups.has(name)) pending.set(name, { line: i + 1, parent: section, kind });
          this.group(name);
          if (!this.group(section).children.includes(name)) this.group(section).children.push(name);
        } else {
          const { out, free } = pairs(row.replace(/\s+#.*$/, ""));
          const [name, ...more] = free.split(/\s+/);
          if (more.length) fail("Expected key=value host variable assignment, got: " + more[0]);
          for (const host of spread(name)) {
            const [, bare, port] = /^([^:]+):(\d+)$/.exec(host) || [null, host];
            const one = this.host(bare);
            if (port) one.vars.ansible_port = Number(port);
            for (const [key, value] of Object.entries(out)) one.vars[key] = literal(String(value));
            this.put(section, bare);
          }
        }
      });
      for (const [name, one] of pending) throw new Error(path + ":" + one.line + ": Section [" + (one.kind === "vars" ? name + ":vars] not valid for undefined group: " + name : one.parent + ":children] includes undefined group: " + name));
    }

    yaml(data) {
      if (!isMap(data)) throw new Error("Parsed empty YAML file");
      const go = (name, body) => {
        const group = this.group(name);
        if (body === null) return;
        if (!isMap(body)) throw new Error('Invalid "' + name + '" entry for "' + name + '" group, requires a dictionary, found "' + typeof body + '" instead.');
        for (const [key, value] of Object.entries(body)) {
          if (value === null && ["vars", "children", "hosts"].includes(key)) continue;
          if (["vars", "children", "hosts"].includes(key) && !isMap(value)) throw new Error('Invalid "' + key + '" entry for "' + name + '" group, requires a dictionary, found "<class \'ansible.parsing.yaml.objects.Ansible' + (Array.isArray(value) ? "Sequence" : "Unicode") + "'>\" instead.");
          if (key === "vars") Object.assign(group.vars, value);
          else if (key === "children") for (const [child, inner] of Object.entries(value)) {
            if (!group.children.includes(child)) group.children.push(child);
            go(child, inner);
          } else if (key === "hosts") for (const [host, vars] of Object.entries(value)) for (const one of spread(host)) {
            Object.assign(this.host(one).vars, vars || {});
            this.put(name, one);
          }
        }
      };
      for (const [name, body] of Object.entries(data)) go(name, body);
    }

    read(path, io) {
      const { sh } = this;
      const { files } = sh.m;
      const unable = () => warning(io, "Unable to parse " + path + " as an inventory source");
      if (!files.has(path)) return unable();
      this.sources.push(path);
      if (files.has(path, "d")) {
        let any = false;
        for (const name of [...files.get(sh, path).kids.keys()].sort()) {
          if (/^\.|~$|\.(?:orig|bak|ini|cfg|retry|pyc|pyo)$/.test(name) && !/\.ini$/.test(name)) continue;
          if (name === "group_vars" || name === "host_vars") continue;
          this.read(path + "/" + name, io);
          any = true;
        }
        if (!any) unable();
        return undefined;
      }
      let text;
      try {
        text = files.read(sh, path);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        return unable();
      }
      if (/\.(?:ya?ml|json)$/.test(path) || /^---/.test(text)) {
        try {
          this.yaml(parse(sh, text, path));
          this.parsed = true;
          return undefined;
        } catch (error) {
          warning(io, " * Failed to parse " + path + " with yaml plugin: " + error.message.replace(/\n/g, " ").trimEnd());
          return unable();
        }
      }
      const kept = [this.hosts, this.groups];
      this.hosts = new Map([...this.hosts].map(([key, one]) => [key, { ...one, vars: { ...one.vars } }]));
      this.groups = new Map([...this.groups].map(([key, one]) => [key, { ...one, hosts: [...one.hosts], children: [...one.children], vars: { ...one.vars } }]));
      try {
        this.ini(text, path);
        this.parsed = true;
      } catch (error) {
        [this.hosts, this.groups] = kept;
        let first = "Parsed empty YAML file";
        try {
          parse(sh, text, path);
        } catch (other) {
          first = other.message.replace(/line 1 column 1 \(char 0\)/, "line 1 column 2 (char 1)");
        }
        warning(io, " * Failed to parse " + path + " with yaml plugin: " + first.replace(/\n/g, " ").trimEnd());
        warning(io, " * Failed to parse " + path + " with ini plugin: " + error.message);
        unable();
      }
      return undefined;
    }

    // The hosts a pattern means: web, db*, all:!web, web:&prod, ~regex, web[0].
    match(pattern, io) {
      let out = [];
      const parts = list(pattern).flatMap((one) => String(one).split(/,|:(?![^[]*\])/)).map((one) => one.trim()).filter(Boolean);
      const order = [...parts.filter((one) => !/^[!&]/.test(one)), ...parts.filter((one) => one[0] === "&"), ...parts.filter((one) => one[0] === "!")];
      if (order.length && /^[!&]/.test(order[0])) order.unshift("all");
      for (const part of order) {
        const bare = part.replace(/^[!&]/, "");
        const [, name, from, to] = /^(.+?)\[(-?\d+)(?:[:-](-?\d*))?\]$/.exec(bare) || [null, bare];
        const test = name[0] === "~" ? RHEL.pyRegex(name.slice(1)) : glob(name);
        let found = name === "all" || name === "*" ? [...this.members("all")] : [...this.groups.keys()].filter((one) => test.test(one)).flatMap((one) => this.members(one));
        if (!found.length || /[*?[~]/.test(name)) found = [...new Set([...found, ...[...this.hosts.keys()].filter((one) => test.test(one))])];
        if (!found.length && /^(?:localhost|127\.0\.0\.1|::1)$/.test(name)) {
          this.implicit = { name, vars: { ansible_connection: "local" }, implicit: true };
          found = [name];
        }
        if (!found.length && !this.groups.has(name) && io) warning(io, "Could not match supplied host pattern, ignoring: " + name);
        if (from !== undefined) found = to === undefined ? found.slice(Number(from)).slice(0, 1) : found.slice(Number(from), to === "" ? undefined : Number(to) + 1);
        if (part[0] === "!") out = out.filter((one) => !found.includes(one));
        else if (part[0] === "&") out = out.filter((one) => found.includes(one));
        else out = [...new Set([...out, ...found])];
      }
      return out;
    }
  }

  function inventory(sh, opts, conf, io) {
    const given = [...(opts.all["-i"] || []), ...(opts.all["--inventory"] || [])];
    const made = new Inventory(sh);
    const from = given.length ? given : conf.inventory ? conf.inventory.split(",").filter(Boolean).map((one) => conf.at(one.trim())) : ["/etc/ansible/hosts"];
    for (const one of from) {
      if (one.includes(",")) {
        for (const host of one.split(",").filter(Boolean)) {
          made.host(host.trim());
          made.put("ungrouped", host.trim());
        }
        made.parsed = true;
      } else if (one === "/etc/ansible/hosts" && !given.length && !conf.inventory && !lines(sh.m.files.text(one)).some((line) => /^\s*[^#\s]/.test(line))) made.empty = true;
      else made.read(sh.files.absolute(sh, one.replace(/^~/, sh.vars.get("HOME"))), io);
    }
    if (!made.parsed && !made.empty) warning(io, "No inventory was parsed, only implicit localhost is available");
    return made.finish();
  }

  // ---------------------------------------------------------------- One run of ansible

  const MAGIC = "__omit_place_holder__c0ffee";
  const FACTFREE = new Set(["debug", "fail", "assert", "set_fact", "include_tasks", "import_tasks", "include_role", "import_role", "include_vars", "meta", "add_host", "group_by", "pause", "set_stats"].map((one) => "ansible.builtin." + one));
  // Modules that other collections took from ansible-core, which still finds them by their old names.
  const MOVED = {};
  for (const name of modules.keys()) if (!name.startsWith("ansible.builtin.")) MOVED[name.split(".").pop()] = name;
  // Real modules that these labs don't have.
  const REAL = new Set("add_host apt apt_key apt_repository assemble async_status debconf deb822_repository dpkg_selections expect gather_facts git group_by iptables known_hosts mount_facts pip set_stats subversion sysvinit validate_argument_spec".split(" ").map((one) => "ansible.builtin." + one).concat("ansible.posix.acl", "ansible.posix.firewalld_info", "ansible.posix.patch", "ansible.posix.sysctl", "ansible.posix.rhel_facts"));

  class Run {
    constructor(sh, io, opts, conf, stock, secrets = []) {
      Object.assign(this, { sh, io, opts, conf, stock, secrets, conns: new Map(), found: new Set(), facts: new Map(), live: new Map(), stats: new Map(), playbook: "", dir: sh.cwd, extra: {}, warned: new Set() });
      this.check = opts.has("-C", "--check");
      this.diff = opts.has("-D", "--diff");
      this.loud = opts.loud || 0;
      this.control = { m: sh.m, who: sh };
      this.files = new Map();
      this.become = null;
    }

    warn(text) {
      if (this.warned.has(text)) return;
      this.warned.add(text);
      warning(this.io, text);
    }

    decrypt(text, name) {
      if (!this.secrets.length) throw new Stop("Attempting to decrypt but no vault secrets found");
      const out = unlock(this.sh.world, text, this.secrets);
      if (out === null) throw new Stop("Decryption failed (no vault secrets were found that could decrypt)" + (name ? " on " + name : ""));
      return out;
    }

    // A YAML file, opened first if a vault protects it.
    load(path) {
      const { sh } = this;
      let text = sh.m.files.read(sh, path);
      if (HEAD.test(text)) text = this.decrypt(text, path);
      return parse(sh, text, path);
    }

    // group_vars and host_vars, beside the inventory and beside the playbook.
    beside(kind, name) {
      const key = kind + "/" + name;
      if (this.files.has(key)) return this.files.get(key);
      const { files } = this.sh.m;
      const out = {};
      const dirs = [...new Set([...this.stock.sources.map((one) => (files.has(one, "d") ? one : dirname(one))), this.dir])];
      const take = (path) => {
        const data = this.load(path);
        if (data === null) return;
        if (!isMap(data)) throw new Stop("failed to combine variables, expected dicts but got a 'dict' and a '" + (Array.isArray(data) ? "AnsibleSequence" : "AnsibleUnicode") + "': \n{}\n" + dump(data));
        Object.assign(out, data);
      };
      for (const dir of dirs) {
        const base = dir + "/" + kind + "/" + name;
        for (const end of ["", ".yml", ".yaml", ".json"]) {
          if (files.has(base + end, "d") && !end) {
            const go = (at) => { for (const one of [...files.get(ROOT, at).kids.keys()].sort()) if (one[0] !== "." && files.has(at + "/" + one, "d")) go(at + "/" + one); else if (/(?:^[^.]+|\.(?:ya?ml|json))$/.test(one)) take(at + "/" + one); };
            go(base);
          } else if (files.has(base + end, "f")) take(base + end);
        }
      }
      this.files.set(key, out);
      return out;
    }

    // Variables from the inventory.
    stockVars(name) {
      const host = this.stock.hosts.get(name) || this.stock.implicit || { vars: {} };
      const out = { ...this.stock.groups.get("all").vars, ...this.beside("group_vars", "all") };
      const groups = this.stock.groupsOf(name);
      for (const group of groups) Object.assign(out, this.stock.groups.get(group).vars, this.beside("group_vars", group));
      return Object.assign(out, host.vars, this.beside("host_vars", name));
    }

    // Everything a task can see on one server, in Ansible's order.
    vars(name, play = {}, task = {}) {
      const { stock } = this;
      const self = this;
      const gathered = this.facts.get(name) || {};
      const live = this.live.get(name) || {};
      const role = task.role || null;
      const out = {};
      for (const one of play.usedRoles || (role ? [role] : [])) Object.assign(out, one.defaults);
      if (role) Object.assign(out, role.defaults);
      Object.assign(out, this.stockVars(name));
      Object.assign(out, gathered, { ansible_facts: Object.fromEntries(Object.entries(gathered).map(([key, value]) => [key.replace(/^ansible_(?!local$)/, ""), value]).concat(gathered.ansible_local ? [["ansible_local", gathered.ansible_local]] : [])) });
      Object.assign(out, play.vars || {}, play.asked || {}, play.filed && play.filed.get(name));
      for (const one of play.usedRoles || (role ? [role] : [])) Object.assign(out, one.vars);
      if (role) Object.assign(out, role.vars);
      Object.assign(out, task.vars || {}, live, role ? role.params : {}, task.given || {}, this.extra);
      const active = play.active || [name];
      Object.assign(out, {
        inventory_hostname: name, inventory_hostname_short: name.split(".")[0], group_names: stock.groupsOf(name).filter((one) => one !== "ungrouped").sort(), groups: Object.fromEntries([...stock.groups.keys()].map((one) => [one, stock.members(one)])), playbook_dir: this.dir, inventory_dir: stock.sources[0] ? dirname(stock.sources[0]) : null, inventory_file: stock.sources[0] || null, ansible_check_mode: this.check, ansible_diff_mode: this.diff, ansible_version: { full: "2.16.20", major: 2, minor: 16, revision: 20, string: "2.16.20" }, omit: MAGIC, play_hosts: active, ansible_play_hosts: active, ansible_play_hosts_all: play.every || active, ansible_play_batch: active, ansible_play_name: play.name, ansible_playbook_python: "/usr/bin/python3.12", ansible_verbosity: this.loud, ansible_run_tags: ["all"], ansible_skip_tags: [], ansible_forks: 5,
        ...(role ? { role_name: role.name.split(".").pop(), ansible_role_name: role.name, role_path: role.path, ansible_play_role_names: (play.usedRoles || []).map((one) => one.name) } : {}),
      });
      const others = {};
      for (const other of new Set([...stock.hosts.keys(), name])) Object.defineProperty(others, other, { enumerable: true, configurable: true, get: () => self.settled(self.vars(other, { ...play, hostless: true }, {}), other) });
      if (!play.hostless) out.hostvars = others;
      return out;
    }

    settled(vars, name) {
      const env = this.env(vars, name);
      return new Proxy(vars, { get: (target, key) => (typeof key === "string" && Object.prototype.hasOwnProperty.call(target, key) ? env.settle(target[key]) : target[key]) });
    }

    env(vars, name) {
      const { sh } = this;
      const { files } = sh.m;
      let depth = 0;
      const text = (path) => { const data = files.read(sh, path); return HEAD.test(data) ? this.decrypt(data, path) : data; };
      const seek = (one, kind = "files") => { const all = [...(this.near || [this.dir]).flatMap((dir) => [dir + "/" + kind + "/" + one, dir + "/" + one])]; return one[0] === "/" ? (files.has(one) ? one : null) : one[0] === "~" ? one.replace(/^~/, sh.vars.get("HOME")) : all.find((path) => files.has(path)) || null; };
      const missing = (kind, one, what) => new JinjaError("An unhandled exception occurred while running the lookup plugin '" + kind + "'. Error was a <class 'ansible.errors.AnsibleError'>, original message: " + what);
      const looks = {
        file: (one) => { const path = seek(one); if (!path) throw missing("file", one, "could not locate file in lookup: " + one + ". could not locate file in lookup: " + one); return text(path).replace(/\n+$/, ""); },
        template: (one) => { const path = seek(one, "templates"); if (!path) throw missing("template", one, "the template file " + one + " could not be found for the lookup"); return env.render(text(path), vars); },
        env: (one) => sh.vars.get(one) || "", pipe: (one) => RHEL.quiet(sh.m, sh.m.user(sh.user), one, { cwd: this.dir }).out.replace(/\n+$/, ""),
        vars: (one) => (one in vars ? env.settle(vars[one]) : (() => { throw missing("vars", one, "No variable found with this name: " + one); })()),
        password: (one) => { const [path, ...rest] = one.split(/\s+/); const full = path === "/dev/null" ? "" : path[0] === "/" ? path : this.dir + "/" + path; if (full && files.has(full)) return files.text(full).split("\n")[0].replace(/ salt=.*/, ""); const size = Number((/length=(\d+)/.exec(rest.join(" ")) || [0, 20])[1]); const made = Array.from({ length: size }, () => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789.,:-_"[Math.floor(sh.world.random() * 61)]).join(""); if (full) files.write(sh, full, made + "\n"); return made; },
        items: (one) => list(one).flat(), list: (one) => list(one), dict: (one) => Object.entries(one).map(([key, value]) => ({ key, value })), lines: (one) => lines(RHEL.quiet(sh.m, sh.m.user(sh.user), one).out),
        fileglob: (one) => { const at = one[0] === "/" ? one : null; const dirs = at ? [dirname(at)] : (this.near || [this.dir]).flatMap((dir) => [dirname(dir + "/files/" + one), dirname(dir + "/" + one)]); for (const dir of dirs) if (files.has(dir, "d")) { const found = [...files.get(sh, dir).kids.keys()].filter((each) => glob(one.split("/").pop()).test(each) && files.has(dir + "/" + each, "f")).map((each) => dir + "/" + each); if (found.length) return found; } return []; },
        first_found: (one) => { const found = list(isMap(one) ? one.files : one).map((each) => seek(each)).find(Boolean); if (!found) throw missing("first_found", "", "No file was found when using first_found."); return found; },
        url: (one) => { try { return RHEL.webPage(sh.m, one).body; } catch (error) { throw missing("url", one, "Failed lookup url for " + one + " : <urlopen error " + error.message + ">"); } },
        sequence: (one) => { const set = Object.fromEntries(String(one).split(/\s+/).map((pair) => pair.split("="))); const out = []; for (let i = Number(set.start || 1); i <= Number(set.end || set.count); i += Number(set.stride || 1)) out.push((set.format || "%d").replace(/%0?(\d*)[dx]/, (whole, width) => String(i).padStart(Number(width) || 0, "0"))); return out; },
      };
      const look = (many) => ([kind, ...rest]) => {
        const plugin = String(kind).replace(/^ansible\.builtin\./, "");
        if (!looks[plugin]) throw new JinjaError("lookup plugin (" + kind + ") not found");
        const out = rest.flatMap((one) => { const got = looks[plugin](one); return Array.isArray(got) ? got : [got]; });
        return many ? out : out.length === 1 ? out[0] : out.every((one) => typeof one === "string") ? out.join(",") : out;
      };
      const env = new Env(vars, {
        functions: { lookup: look(false), query: look(true), q: look(true), now: () => new Date(sh.world.now).toISOString().replace("T", " ").replace("Z", "") },
        decrypt: (one) => this.decrypt(one),
        settle: (value) => {
          if (!(typeof value === "string" ? /\{[{%]/.test(value) : value && typeof value === "object")) return value;
          if (depth > 40) throw new JinjaError("recursive loop detected in template string: " + (typeof value === "string" ? value : "") + ". maximum recursion depth exceeded");
          depth += 1;
          try {
            return RHEL.fill(value, env, vars);
          } finally {
            depth -= 1;
          }
        },
        include: (one) => { const path = seek(one, "templates"); if (!path) throw new JinjaError(one); return text(path); },
        hash: (value, kind = "sha512", salt) => sh.m.hash(String(value), { sha512: "$6$", sha256: "$5$", md5: "$1$", bcrypt: "$2b$12$" }[kind] + (salt || Array.from({ length: 16 }, () => "./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(sh.world.random() * 64)]).join(""))),
        random: () => sh.world.random(),
      });
      void name;
      return env;
    }

    // ---- Getting to a server

    *connect(name, vars, env, how) {
      const get = (key) => (vars[key] === undefined ? undefined : env.settle(vars[key]));
      const kind = get("ansible_connection") || how.connection || (/^(?:localhost|127\.0\.0\.1)$/.test(name) && !this.stock.hosts.has(name) ? "local" : "ssh");
      const address = String(get("ansible_host") || name);
      const user = String(get("ansible_user") || get("ansible_ssh_user") || how.user || this.conf.remote_user || "");
      const key = [name, address, user, kind].join(" ");
      let at = this.conns.get(key);
      if (!at || at.m.stuck || !at.m.up) {
        if (kind === "local") at = { m: this.sh.m, user: this.sh.m.user(this.sh.user), local: true, address: "localhost" };
        else {
          let said = "";
          const { io } = this;
          const listen = { in: "", out: () => {}, err: (more) => { said += more; } };
          const given = opt(this.opts, "--private-key", "--key-file") || get("ansible_ssh_private_key_file") || (this.conf.private_key_file && this.conf.at(this.conf.private_key_file));
          const set = { passwordauthentication: "no" };
          const words = RHEL.splitWords([get("ansible_ssh_common_args"), get("ansible_ssh_extra_args")].filter(Boolean).join(" "));
          words.forEach((word, i) => { const pair = /^(?:-o)?\s*(\w+)=(.+)$/.exec(word === "-o" ? words[i + 1] || "" : word); if (pair) set[pair[1].toLowerCase()] = pair[2]; });
          if (this.conf.host_key_checking === false) set.stricthostkeychecking = "no";
          try {
            const run = RHEL.sshLogin(this.sh, address, listen, { port: get("ansible_port") || get("ansible_ssh_port") || this.conf.remote_port, keys: given ? [String(given)] : [], as: user, set, quiet: true });
            let step = run.next();
            while (!step.done) {
              if (this.sh.quiet || io.quiet) step = run.next(null);
              else {
                io.err(said);
                said = "";
                step = run.next(yield step.value);
              }
            }
            at = { ...step.value, address, remote: user };
          } catch (error) {
            if (!(error instanceof Fail)) throw error;
            throw new Broken("Failed to connect to the host via ssh: " + (said.replace(/\n/g, "\r\n") + error.message), { unreachable: true });
          }
        }
        this.conns.set(key, at);
      }
      return at;
    }

    // The account a task runs as, through sudo when it's told to become someone.
    account(at, how, vars, env) {
      const get = (key) => (vars[key] === undefined ? undefined : env.settle(vars[key]));
      const wants = get("ansible_become") !== undefined ? RHEL.yes(get("ansible_become")) : how.become;
      if (!wants) return at.user;
      const as = String(get("ansible_become_user") || how.becomeUser || "root");
      const { m } = at;
      const target = m.user(as);
      const mine = at.user;
      if (mine.uid === 0 && target) return target;
      const word = get("ansible_become_password") ?? get("ansible_become_pass") ?? get("ansible_sudo_pass") ?? this.become;
      const rule = RHEL.sudoAllows(m, mine, ["/bin/sh", "-c", "echo BECOME-SUCCESS"], as);
      if (!(rule && rule.free)) {
        if (word === null || word === undefined) throw new Broken("Missing sudo password", { rc: -1, bare: true });
        if (m.checkPassword(mine.name, String(word)) !== "ok") throw new Broken("Incorrect sudo password", { rc: -1, bare: true });
        if (!rule) throw new Broken("MODULE FAILURE\nSee stdout/stderr for the exact error", { module_stderr: mine.name + " is not in the sudoers file.\n", module_stdout: "", rc: 1 });
      }
      if (!target) throw new Broken("MODULE FAILURE\nSee stdout/stderr for the exact error", { module_stderr: "sudo: unknown user " + as + "\nsudo: error initializing audit plugin sudoers_audit\n", module_stdout: "", rc: 1 });
      m.log("sudo", mine.name + " : PWD=" + mine.home + " ; USER=" + as + " ; COMMAND=/bin/sh -c 'echo BECOME-SUCCESS ; /usr/bin/python3'", {});
      return target;
    }

    // One module on one server. Gives its result, or throws a Broken.
    *module(name, module, args, { vars, env, how, near }) {
      const at = yield* this.connect(name, vars, env, how);
      const user = this.account(at, how, vars, env);
      const who = new Shell(at.m, user, { login: true });
      who.quiet = true;
      const run = {
        m: at.m, who, host: name, address: at.address, remote: at.remote, local: Boolean(at.local), home: user.home, check: how.check, diff: how.diff, diffs: [], control: this.control, places: near,
        sh: (text, { cwd } = {}) => RHEL.quiet(at.m, user, text, { cwd, env: how.environment }),
        exists: (path) => { try { who.files.get(who, who.files.absolute(who, String(path).replace(/^~/, who.home)), true); return true; } catch (error) { return false; } },
        change: (does) => (how.check ? true : (does(), true)), warn: (text) => this.warn(text), decrypt: (text, path) => this.decrypt(text, path),
        render: (text, more) => env.render(text, { ...vars, ...more }),
      };
      const start = this.found.has(name) || at.implicit || vars.ansible_python_interpreter || this.conf.interpreter_python || module === "ansible.builtin.raw" || (this.stock.implicit && this.stock.implicit.name === name) ? {} : { ansible_facts: { discovered_interpreter_python: "/usr/bin/python3" } };
      const out = {};
      try {
        const clean = RHEL.checkArgs(module, args);
        Object.assign(out, modules.get(module)(run, clean));
        this.found.add(name);
        Object.assign(out, { ansible_facts: start.ansible_facts || out.ansible_facts ? { ...out.ansible_facts, ...start.ansible_facts } : undefined });
      } catch (error) {
        if (!(error instanceof Broken) && !(error instanceof Fail)) throw error;
        const extra = error.extra || {};
        // The template and copy actions stop before they reach the server.
        const early = extra.exception !== undefined;
        if (!early) this.found.add(name);
        throw Object.assign(new Broken(error.message, { changed: false, ...(early ? {} : start), ...extra }), { diffs: run.diffs });
      }
      if (at.m !== this.sh.m && !at.m.up) this.conns.clear();
      Object.defineProperty(out, "diffs", { value: run.diffs, enumerable: false });
      return out;
    }

    resolve(name, file, task) {
      const full = name.includes(".") ? name : modules.has("ansible.builtin." + name) || FACTFREE.has("ansible.builtin." + name) ? "ansible.builtin." + name : MOVED[name] || "ansible.builtin." + name;
      const known = full.startsWith("ansible.builtin.") ? modules.has(full) || FACTFREE.has(full) : modules.has(full) && this.conf.collections.some((path) => this.sh.m.files.has(path + "/ansible_collections/" + full.split(".").slice(0, 2).join("/")));
      const legacy = full.startsWith("ansible.legacy.") ? "ansible.builtin." + full.slice(15) : "";
      if (legacy && modules.has(legacy)) return legacy;
      // RHEL's own roles bring the modules they need.
      if (known || (file && file.startsWith("/usr/share/ansible/") && modules.has(full))) return full;
      if (REAL.has(full)) this.sh.world.note("Ansible has the module " + full + ", but the simulator doesn't.");
      else if (/^community\.general\.\w+$|^ansible\.posix\.\w+$/.test(full) && !modules.has(full) && this.conf.collections.some((path) => this.sh.m.files.has(path + "/ansible_collections/" + full.split(".").slice(0, 2).join("/")))) this.sh.world.note("The simulator only has some of the modules in this collection. " + full + " isn't one of them.");
      throw new Stop("couldn't resolve module/action '" + name + "'. This often indicates a misspelling, missing collection, or incorrect module path." + (task ? spot(this.sh, file, task) : ""), 4);
    }
  }
  const opt = (opts, ...names) => { for (const name of names) if (opts.get(name) !== undefined) return opts.get(name); return undefined; };

  // ---------------------------------------------------------------- Reading a playbook

  const COMMON = ["name", "vars", "tags", "become", "become_user", "become_method", "become_flags", "become_exe", "environment", "when", "ignore_errors", "ignore_unreachable", "no_log", "check_mode", "diff", "any_errors_fatal", "run_once", "delegate_to", "delegate_facts", "connection", "remote_user", "port", "module_defaults", "collections", "throttle", "timeout", "debugger"];
  const TASK = new Set([...COMMON, "register", "changed_when", "failed_when", "loop", "loop_control", "until", "retries", "delay", "notify", "listen", "args", "async", "poll", "action", "local_action"]);
  const PLAY = new Set([...COMMON.filter((one) => !["when", "delegate_to", "delegate_facts"].includes(one)), "hosts", "tasks", "pre_tasks", "post_tasks", "handlers", "roles", "vars_files", "vars_prompt", "gather_facts", "gather_subset", "gather_timeout", "fact_path", "serial", "max_fail_percentage", "force_handlers", "strategy", "order", "user"]);
  const BLOCK = new Set([...COMMON, "block", "rescue", "always", "notify"]);
  const FREE = new Set(["command", "shell", "raw", "script", "include_tasks", "import_tasks", "include_vars", "meta", "import_playbook"].map((one) => "ansible.builtin." + one));
  const kindOf = (value) => (Array.isArray(value) ? "<class 'ansible.parsing.yaml.objects.AnsibleSequence'>" : isMap(value) ? "<class 'ansible.parsing.yaml.objects.AnsibleMapping'>" : value === null ? "<class 'NoneType'>" : typeof value === "string" ? "<class 'ansible.parsing.yaml.objects.AnsibleUnicode'>" : typeof value === "boolean" ? "<class 'bool'>" : "<class 'int'>");

  class Reader {
    constructor(run) {
      this.run = run;
      this.sh = run.sh;
    }

    fail(message, file, thing) { throw new Stop(message + spot(this.sh, file, thing), 4); }

    playbook(path) {
      const data = this.run.load(path);
      if (data === null) throw new Stop("Empty playbook, nothing to do", 0);
      if (!Array.isArray(data)) this.fail("A playbook must be a list of plays, got a " + kindOf(data) + " instead: " + path, path, data);
      return data.flatMap((one) => {
        if (!isMap(one)) this.fail("playbook entries must be either valid plays or 'import_playbook' statements", path, data);
        const other = one.import_playbook ?? one["ansible.builtin.import_playbook"];
        if (other !== undefined) {
          const next = tidy(other[0] === "/" ? other : dirname(path) + "/" + other);
          if (!this.sh.m.files.has(next)) throw new Stop("Unable to retrieve file contents\nCould not find or access '" + next + "' on the Ansible Controller.\nIf you are using a module and expect the file to exist on the remote, see the remote_src option");
          return this.playbook(next).map((play) => ({ ...play, vars: { ...play.vars, ...(one.vars || {}) }, tags: [...play.tags, ...commas(one.tags)] }));
        }
        return [this.play(one, path)];
      });
    }

    play(raw, file) {
      for (const key of Object.keys(raw)) if (!PLAY.has(key)) this.fail("'" + key + "' is not a valid attribute for a Play", file, raw);
      if (raw.hosts === undefined) throw new Stop("the field 'hosts' is required but was not set", 4);
      if (raw.hosts === null || raw.hosts === "" || (Array.isArray(raw.hosts) && !raw.hosts.length)) this.fail("Hosts list cannot be empty. Please check your playbook", file, raw);
      if (raw.vars !== undefined && raw.vars !== null && !isMap(raw.vars) && !Array.isArray(raw.vars)) this.fail("Vars in a Play must be specified as a dictionary, or a list of dictionaries", file, raw);
      const play = { raw, file, name: raw.name || list(raw.hosts).join(","), hosts: raw.hosts, vars: Array.isArray(raw.vars) ? Object.assign({}, ...raw.vars) : raw.vars || {}, tags: commas(raw.tags), usedRoles: [], handlers: [] };
      const base = { file, dir: dirname(file), vars: {}, tags: play.tags, when: [], role: null, inherit: raw };
      play.pre = this.tasks(raw.pre_tasks, base, raw);
      play.roles = list(raw.roles).flatMap((one) => {
        const spec = isMap(one) ? one : { role: one };
        const name = spec.role || spec.name;
        if (!name) this.fail("role definitions must contain a role name", file, isMap(one) ? one : raw.roles);
        const { role: _role, name: _name, tags, when, vars, become, become_user: becomeUser, delegate_to: _to, ...params } = spec;
        void [_role, _name, _to];
        return this.role(name, { ...base, tags: [...base.tags, ...commas(tags)], when: list(when).map((test) => ({ test, file, task: spec })), inherit: { ...raw, ...(become !== undefined ? { become } : {}), ...(becomeUser ? { become_user: becomeUser } : {}) } }, { params: { ...params, ...(vars || {}) }, play, at: isMap(one) ? one : raw.roles });
      });
      play.tasks = this.tasks(raw.tasks, base, raw);
      play.post = this.tasks(raw.post_tasks, base, raw);
      // The play's own handlers are looked for first.
      play.handlers.push(...this.tasks(raw.handlers, { ...base, handler: true }, raw));
      return play;
    }

    findRole(name, base) {
      const { files } = this.sh.m;
      const short = name.split(".");
      if (short.length === 3) for (const path of this.run.conf.collections) {
        const at = path + "/ansible_collections/" + short[0] + "/" + short[1] + "/roles/" + short[2];
        if (files.has(at, "d")) return at;
      }
      const looked = [this.run.dir + "/roles", ...this.run.conf.roles, this.run.dir];
      for (const one of name[0] === "/" ? [""] : looked) if (files.has(one + "/" + name, "d")) return tidy(one + "/" + name);
      if (/[/.]/.test(name) && files.has(tidy(this.run.dir + "/" + name), "d")) return tidy(this.run.dir + "/" + name);
      void base;
      return { looked };
    }

    // A role's tasks, with its handlers and variables ready.
    role(name, base, { params = {}, play, at, from = {}, dynamic = false } = {}) {
      const path = this.findRole(String(name), base);
      if (typeof path !== "string") {
        let near = spot(this.sh, base.file, at);
        // A role's name on a line of its own is what the message points to.
        const row = lines(this.sh.m.files.text(base.file)).findIndex((line) => new RegExp("^\\s*-?\\s*(?:(?:role|name):\\s*)?[\"']?" + String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"']?\\s*$").test(line));
        if (row >= 0) near = where(this.sh, base.file, row + 1, /^(\s*(?:-\s*)?)/.exec(lines(this.sh.m.files.text(base.file))[row])[1].length + 1);
        throw new Stop("the role '" + name + "' was not found in " + [...new Set(path.looked)].join(":") + near, 4);
      }
      const { files } = this.sh.m;
      const read = (dir, file = "main") => {
        const found = [file, file + ".yml", file + ".yaml", file + ".json"].map((one) => path + "/" + dir + "/" + one).find((one) => files.has(one, "f"));
        if (!found) {
          if (file !== "main") throw new Stop("Could not find specified file in role: " + dir + "/" + file);
          return [null, path + "/" + dir + "/main.yml"];
        }
        return [this.run.load(found), found];
      };
      const role = { name: String(name).split("/").pop(), path, params, defaults: read("defaults", from.defaults)[0] || {}, vars: read("vars", from.vars)[0] || {} };
      const inner = { ...base, role, dir: path };
      const out = [];
      const [meta] = read("meta");
      for (const one of list(meta && meta.dependencies)) {
        const spec = isMap(one) ? one : { role: one };
        const { role: other, name: again, vars, ...rest } = spec;
        const done = play && play.usedRoles.some((each) => each.name === (other || again));
        if (!done) out.push(...this.role(other || again, base, { params: { ...rest, ...(vars || {}) }, play, at }));
      }
      if (play) {
        const [handlers, handled] = read("handlers", from.handlers);
        const known = play.handlers.some((one) => one.role && one.role.path === path);
        if (!known) play.handlers.push(...this.tasks(handlers, { ...inner, file: handled, handler: true }, handlers));
        if (!dynamic) play.usedRoles.push(role);
      }
      const [tasks, file] = read("tasks", from.tasks);
      out.push(...this.tasks(tasks, { ...inner, file }, tasks));
      return out;
    }

    tasks(raw, base, owner) {
      if (raw === undefined || raw === null) return [];
      if (!Array.isArray(raw)) this.fail("A malformed block was encountered while loading tasks: " + RHEL.repr(raw) + " should be a list or None but is " + kindOf(raw), base.file, owner);
      return raw.flatMap((one) => {
        if (!isMap(one)) this.fail("The task '" + (one === null ? "None" : one) + "' is not a valid task: " + "tasks must be a dictionary", base.file, raw);
        return one.block !== undefined || one.rescue !== undefined || one.always !== undefined ? [this.block(one, base)] : this.task(one, base);
      });
    }

    inner(raw, base) {
      return { ...base, vars: { ...base.vars, ...(raw.vars || {}) }, tags: [...base.tags, ...commas(raw.tags)], when: [...base.when, ...list(raw.when).map((test) => ({ test, file: base.file, task: raw }))], inherit: { ...base.inherit, ...Object.fromEntries(Object.entries(raw).filter(([key]) => COMMON.includes(key) && !["name", "vars", "tags", "when"].includes(key))) } };
    }

    block(raw, base) {
      for (const key of Object.keys(raw)) if (!BLOCK.has(key)) this.fail("'" + key + "' is not a valid attribute for a Block", base.file, raw);
      for (const key of ["rescue", "always"]) if (raw[key] !== undefined && raw.block === undefined) this.fail("'" + key + "' keyword cannot be used without 'block'", base.file, raw);
      const inner = this.inner(raw, base);
      return { block: this.tasks(raw.block, inner, raw), rescue: raw.rescue === undefined ? null : this.tasks(raw.rescue, inner, raw), always: this.tasks(raw.always, inner, raw), name: raw.name };
    }

    task(raw, base) {
      const { file } = base;
      let given = raw;
      if (raw.action !== undefined || raw.local_action !== undefined) {
        const { action, local_action: local, ...rest } = raw;
        const what = action ?? local;
        const [name, ...words] = isMap(what) ? [what.module] : String(what).split(/\s+/);
        const { module: _module, ...args } = isMap(what) ? what : {};
        void _module;
        given = { ...rest, [name]: isMap(what) ? args : words.join(" "), ...(local !== undefined ? { delegate_to: "localhost" } : {}) };
        places.set(given, places.get(raw));
      }
      const keys = Object.keys(given).filter((key) => !TASK.has(key) && !/^with_/.test(key));
      if (keys.length > 1) this.fail("conflicting action statements: " + keys.slice(0, 2).join(", "), file, raw);
      if (!keys.length) this.fail("no module/action detected in task.", file, raw);
      const [name] = keys;
      const module = this.run.resolve(name, file, raw);
      let args = given[name];
      if (typeof args === "string") {
        if (FREE.has(module)) {
          const { out, free } = pairs(args);
          const own = module.endsWith("command") || module.endsWith("shell") || module.endsWith("script") ? ["creates", "removes", "chdir", "executable", "warn", "stdin"] : ["file"];
          const kept = Object.fromEntries(Object.entries(out).filter(([key]) => own.includes(key)));
          args = Object.keys(kept).length ? { ...kept, free_form: own.reduce((text, key) => text.replace(new RegExp("(?:^|\\s)" + key + "=(?:\"[^\"]*\"|'[^']*'|\\S+)"), ""), args).trim() } : { free_form: args };
          void free;
        } else {
          const { out, free } = pairs(args);
          if (free && !/^\{\{/.test(args)) this.fail("this task '" + name + "' has extra params, which is only allowed in the following modules: ansible.builtin.command, ansible.builtin.import_role, ansible.builtin.import_tasks, ansible.builtin.include, ansible.builtin.include_role, ansible.builtin.include_tasks, ansible.builtin.include_vars, ansible.builtin.meta, ansible.builtin.raw, ansible.builtin.role, ansible.builtin.script, ansible.builtin.set_fact, ansible.builtin.shell, ansible.builtin.win_command, ansible.builtin.win_shell, ansible.windows.win_command, ansible.windows.win_shell, command, import_role, import_tasks, include, include_role, include_tasks, include_vars, meta, raw, role, script, set_fact, shell, win_command, win_shell", file, raw);
          args = out;
        }
      } else if (Array.isArray(args)) this.fail("unexpected parameter type in action: " + kindOf(args), file, raw);
      args = { ...(args || {}), ...(given.args || {}) };
      const inner = this.inner(given, base);
      const loops = Object.keys(given).filter((key) => key === "loop" || /^with_/.test(key));
      const task = { raw: given, file, name: given.name ? String(given.name) : "", said: name, module, args, role: base.role, vars: inner.vars, tags: inner.tags, when: inner.when, set: inner.inherit, loop: loops.length ? { how: loops[0], over: given[loops[0]], control: given.loop_control || {} } : null, dir: base.dir, handler: base.handler };
      if (module === "ansible.builtin.import_tasks") {
        const other = args.file || args.free_form;
        const path = this.beside(String(other), base);
        if (!path) throw new Stop("Unable to retrieve file contents\nCould not find or access '" + tidy((base.role ? base.role.path + "/tasks" : dirname(file)) + "/" + other) + "' on the Ansible Controller.\nIf you are using a module and expect the file to exist on the remote, see the remote_src option");
        const data = this.run.load(path);
        return this.tasks(data, { ...inner, file: path }, data);
      }
      if (module === "ansible.builtin.import_role") {
        if (!args.name && !args.role) this.fail("'name' is a required field for import_role.", file, raw);
        return this.role(args.name || args.role, inner, { params: given.vars || {}, play: base.play || this.current, at: raw, from: { tasks: (args.tasks_from || "main").replace(/\.ya?ml$/, ""), vars: args.vars_from, defaults: args.defaults_from, handlers: args.handlers_from } });
      }
      return [task];
    }

    beside(name, base) {
      const { files } = this.sh.m;
      if (name[0] === "/") return files.has(name, "f") ? name : null;
      return [...(base.role ? [base.role.path + "/tasks/" + name] : []), dirname(base.file) + "/" + name, this.run.dir + "/" + name].map(tidy).find((one) => files.has(one, "f")) || null;
    }
  }

  // ---------------------------------------------------------------- Running one

  // Results without what a person doesn't need to see.
  const shown = (result) => Object.fromEntries(Object.entries(result).filter(([key, value]) => value !== undefined && !["failed", "unreachable", "skipped", "item_label", "exception", "bare", "warnings"].includes(key) && !(key === "ansible_facts" && !value)));

  class Player extends Run {
    out(text) { this.io.out(text); }

    count(name, what, by = 1) {
      if (!this.stats.has(name)) this.stats.set(name, { ok: 0, changed: 0, unreachable: 0, failed: 0, skipped: 0, rescued: 0, ignored: 0 });
      this.stats.get(name)[what] += by;
    }

    // How a task runs, from the task, its block and its play down to the settings.
    how(task, play, env, vars) {
      const get = (key) => (task.set[key] === undefined || task.set[key] === null ? undefined : RHEL.fill(task.set[key], env, vars));
      const become = get("become");
      const flag = this.opts.has("-b", "--become");
      return { become: become !== undefined ? RHEL.yes(become) : flag || Boolean(this.conf.become), becomeUser: get("become_user") || opt(this.opts, "--become-user") || this.conf.become_user, user: get("remote_user") || get("user") || opt(this.opts, "-u", "--user"), connection: get("connection") || opt(this.opts, "-c", "--connection"), check: get("check_mode") !== undefined ? RHEL.yes(get("check_mode")) : this.check, diff: get("diff") !== undefined ? RHEL.yes(get("diff")) : this.diff, ignore: RHEL.yes(get("ignore_errors") ?? false), hide: RHEL.yes(get("no_log") ?? false), environment: Object.assign({}, ...list(get("environment"))) };
    }

    wanted(tags) {
      const only = commas(this.opts.all["-t"] || []).concat(commas(this.opts.all["--tags"] || []));
      const not = commas(this.opts.all["--skip-tags"] || []);
      const mine = tags.length ? tags.map(String) : ["untagged"];
      let run = true;
      if (only.length) run = mine.includes("always") || only.some((one) => one === "all" ? !mine.includes("never") : one === "tagged" ? tags.length && !mine.includes("never") : mine.includes(one));
      else if (mine.includes("never")) run = false;
      if (run && not.length) run = !(not.some((one) => (one === "tagged" ? tags.length : one === "always" ? mine.includes("always") : one === "all" ? !mine.includes("always") : mine.includes(one))));
      return Boolean(run);
    }

    // Whether every condition holds. A broken one is the task's failure.
    holds(tests, env, vars) {
      for (const { test, file, task } of tests) {
        if (test === true || test === null) continue;
        if (test === false) return { no: "Conditional result was False", test };
        const text = String(test);
        try {
          if (/\{[{%]/.test(text)) this.warn("conditional statements should not include jinja2 templating delimiters such as {{ }} or {% %}. Found: " + text);
          let value = /\{[{%]/.test(text) ? RHEL.fill(text, env, vars) : env.run(text, vars);
          // A string from a variable is a condition too.
          if (typeof value === "string" && /^[A-Za-z_][\w.]*$/.test(text.trim()) && value && !/\s/.test(value)) value = /^(?:true|yes)$/i.test(value) ? true : /^(?:false|no)$/i.test(value) ? false : env.run(value, vars);
          if (value instanceof Undefined) throw new JinjaError(value.message || "'" + text.trim() + "' is undefined", true);
          if (!RHEL.truth(value)) return { no: "Conditional result was False", test: text };
        } catch (error) {
          if (!(error instanceof JinjaError)) throw error;
          const row = file ? this.row(file, task, "when", text) : null;
          const why = error.undefined ? "error while evaluating conditional (" + text + "): " + error.message + ". " + error.message : "template error while templating string: " + error.message + ". String: {% if " + text + " %} True {% else %} False {% endif %}. " + error.message;
          throw new Broken("The conditional check '" + text + "' failed. The error was: " + why + (row ? where(this.sh, file, row.line, row.column) : ""), { bare: true });
        }
      }
      return null;
    }

    // Where a key's value is in the file, looking down from the task.
    row(file, task, key, text) {
      const at = places.get(task);
      if (!at) return null;
      const all = this.sh.m.files.text(file).split("\n");
      for (let i = at.line - 1; i < all.length; i += 1) {
        const hit = new RegExp("^(\\s*(?:-\\s+)?" + key + ":\\s*)(\\S.*)?$").exec(all[i]);
        if (!hit) continue;
        if (hit[2]) return { line: i + 1, column: hit[1].length + 1 };
        for (let j = i + 1; j < all.length; j += 1) {
          const item = /^(\s*-\s+)(.*)$/.exec(all[j]);
          if (item && item[2].replace(/^["']|["']$/g, "").includes(text.slice(0, 12))) return { line: j + 1, column: item[1].length + 1 };
        }
        return { line: i + 1, column: 1 };
      }
      return null;
    }

    undefinedIn(error, task) {
      if (error instanceof JinjaError && !error.undefined) {
        const { message } = error;
        const whole = /^Unexpected templating type error occurred on \([\s\S]*?\): ((?:unsupported|can only|'\S+' not)[\s\S]*)$/.exec(message);
        if (whole) return new Broken(message + ". " + whole[1], { bare: true });
        return new Broken(/^(?:An unhandled|recursive)/.test(message) ? message : "template error while templating string: " + message + (error.source ? ". String: " + error.source : "") + ". " + message, { bare: true });
      }
      return new Broken("The task includes an option with an undefined variable. The error was: " + error.message + ". " + error.message + spot(this.sh, task.file, task.raw), { bare: true });
    }

    items(loop, env, vars, task) {
      const kind = loop.how === "loop" ? "" : loop.how.slice(5);
      let over = RHEL.fill(loop.over, env, vars);
      if (over instanceof Undefined) throw new JinjaError(over.message || "undefined", true);
      const bad = () => { throw new Broken("Invalid data passed to '" + (kind || "loop") + "', it requires a list, got this instead: " + (typeof over === "string" ? over : RHEL.repr(over)) + ". Hint: If you passed a list/dict of just one element, try adding wantlist=True to your lookup invocation or use q/query instead of lookup.", { bare: true }); };
      void task;
      if (!kind) return Array.isArray(over) ? over : bad();
      if (kind === "items") return list(over).flat();
      if (kind === "list") return list(over);
      if (kind === "dict") return isMap(over) ? Object.entries(over).map(([key, value]) => ({ key, value })) : bad();
      if (kind === "indexed_items") return list(over).flat().map((one, i) => [i, one]);
      if (kind === "together") return over[0].map((one, i) => over.map((each) => each[i] ?? null));
      if (kind === "nested" || kind === "cartesian") return over.reduce((all, more) => all.flatMap((one) => list(more).map((each) => [...one, each])), [[]]);
      if (kind === "subelements") return list(over[0]).flatMap((one) => String(over[1]).split(".").reduce((value, key) => value[key], one).map((each) => [one, each]));
      return list(over).flatMap((one) => env.tools.functions.query([kind, one]));
    }

    // One go at a task on one server, for one item of its loop.
    *once(task, play, name, item) {
      const vars = this.vars(name, play, task);
      const loopVar = (task.loop && task.loop.control.loop_var) || "item";
      if (item) {
        vars[loopVar] = item.value;
        if (task.loop.control.index_var) vars[task.loop.control.index_var] = item.index;
        vars.ansible_loop_var = loopVar;
        vars.ansible_loop = { index: item.index + 1, index0: item.index, first: item.index === 0, last: item.index === item.length - 1, length: item.length };
      }
      const env = this.env(vars, name);
      const dress = (result) => (item ? { ...result, [loopVar]: item.value, ansible_loop_var: loopVar } : result);
      this.near = [...(task.role ? [task.role.path, task.role.path + "/tasks"] : []), dirname(task.file || this.dir + "/x"), this.dir];
      let how = { ignore: false, hide: false };
      try {
        const no = this.holds(task.when, env, vars);
        if (no) return dress({ changed: false, false_condition: no.test, skip_reason: no.no, skipped: true });
        how = this.how(task, play, env, vars);
      } catch (error) {
        if (error instanceof Broken) return dress({ failed: true, msg: error.message, how });
        if (error instanceof JinjaError) return dress({ failed: true, msg: this.undefinedIn(error, task).message, how });
        throw error;
      }
      // The first try, then the retries.
      const again = task.raw.until !== undefined || task.raw.retries !== undefined;
      const tries = again ? 1 + Math.max(0, Number(RHEL.fill(task.raw.retries ?? 3, env, vars))) : 1;
      let result;
      for (let go = 1; go <= tries; go += 1) {
        try {
          result = yield* this.act(task, play, name, vars, env, how);
        } catch (error) {
          if (error instanceof JinjaError) result = { failed: true, msg: this.undefinedIn(error, task).message };
          else if (error instanceof Broken) {
            const { bare, unreachable, ...extra } = error.extra;
            result = { ...(bare ? {} : { changed: false }), ...extra, ...(unreachable ? { changed: false, unreachable: true } : { failed: true }), msg: extra.msg ?? error.message };
            if (bare && result.rc !== undefined && !extra.changed) delete result.rc;
            if (error.diffs) Object.defineProperty(result, "diffs", { value: error.diffs, enumerable: false });
          } else throw error;
        }
        if (result.unreachable) break;
        const seen = { ...vars, ...(task.raw.register ? { [task.raw.register]: { failed: false, changed: false, ...result } } : {}) };
        const test = (value) => list(value).every((one) => { if (typeof one === "boolean") return one; const got = env.run(String(one), seen); if (got instanceof Undefined) throw new JinjaError(got.message, true); return RHEL.truth(got); });
        try {
          if (task.raw.failed_when !== undefined && !result.skipped) {
            const failed = list(task.raw.failed_when).length ? test(task.raw.failed_when) : false;
            result = { ...result, failed, failed_when_result: failed };
            if (!failed) delete result.failed;
          }
          if (task.raw.changed_when !== undefined && !result.skipped) result = { ...result, changed: test(task.raw.changed_when) };
          if (again) {
            const good = task.raw.until !== undefined ? test(task.raw.until) : !result.failed;
            result.attempts = go;
            if (good) break;
            if (go === tries) {
              result.attempts = tries - 1;
              result.failed = true;
              break;
            }
            this.out("FAILED - RETRYING: [" + name + "]: " + (this.title(task, env, vars)) + " (" + (tries - go) + " retries left).\n");
            this.sh.world.now += Number(RHEL.fill(task.raw.delay ?? 5, env, vars)) * 1000;
          }
        } catch (error) {
          if (!(error instanceof JinjaError)) throw error;
          const key = task.raw.failed_when !== undefined ? "failed_when" : task.raw.until !== undefined ? "until" : "changed_when";
          const text = String(list(task.raw[key])[0]);
          result = { failed: true, msg: "The conditional check '" + text + "' failed. The error was: error while evaluating conditional (" + text + "): " + error.message + ". " + error.message };
          break;
        }
      }
      if (item) {
        let label = item.value;
        if (task.loop.control.label !== undefined) label = RHEL.fill(task.loop.control.label, env, vars);
        Object.defineProperty(result, "label", { value: typeof label === "string" ? label : RHEL.repr(label), enumerable: false });
      }
      Object.defineProperty(result, "how", { value: how, enumerable: false });
      return Object.defineProperties(dress(result), { diffs: { value: result.diffs || [], enumerable: false }, label: { value: result.label, enumerable: false }, how: { value: how, enumerable: false }, always: { value: result.always, enumerable: false }, more: { value: result.more, enumerable: false } });
    }

    title(task, env, vars) {
      const said = task.name || (/^\{\{/.test(task.said) ? "" : task.said);
      let text = said;
      if (/\{\{/.test(said)) {
        try {
          text = String(RHEL.fill(said, env, vars));
        } catch (error) {
          text = said;
        }
      }
      return (task.role ? task.role.name + " : " : "") + text;
    }

    // The task itself: some happen here, and the rest are modules on the server.
    *act(task, play, name, vars, env, how) {
      const args = {};
      for (const [key, value] of Object.entries(task.args)) {
        if (task.module === "ansible.builtin.debug" && key === "var") args[key] = value;
        else if (task.module === "ansible.builtin.assert" && key === "that") args[key] = value;
        else {
          const full = RHEL.fill(value, env, vars);
          if (full instanceof Undefined) throw new JinjaError(full.message, true);
          if (full !== MAGIC) args[key] = Array.isArray(full) ? full.filter((one) => one !== MAGIC) : isMap(full) ? Object.fromEntries(Object.entries(full).filter(([, one]) => one !== MAGIC)) : full;
        }
      }
      const show = (result) => Object.defineProperty(result, "always", { value: true, enumerable: false });
      const { module } = task;
      const strange = (known) => { const extra = Object.keys(args).filter((key) => !known.includes(key)); if (extra.length) throw new Broken("Unsupported parameters for (" + module + ") module: " + extra.join(", ") + ". Supported parameters include: " + known.sort().join(", ") + "."); };
      switch (module.replace("ansible.builtin.", "")) {
        case "debug": {
          strange(["msg", "var", "verbosity"]);
          if (args.msg !== undefined && args.var !== undefined) throw new Broken("'msg' and 'var' are incompatible options", { bare: true });
          if (Number(args.verbosity || 0) > this.loud) return { changed: false, skipped: true, skipped_reason: "Verbosity threshold not met." };
          if (args.var !== undefined) {
            if (typeof args.var !== "string") return show({ changed: false, [RHEL.repr(args.var)]: RHEL.fill(args.var, env, vars) });
            const text = String(args.var).replace(/^\{\{\s*|\s*\}\}$/g, "");
            let value;
            try {
              value = env.run(text, vars);
              if (value instanceof Undefined) value = "VARIABLE IS NOT DEFINED!";
            } catch (error) {
              if (!(error instanceof JinjaError)) throw error;
              value = error.undefined ? "VARIABLE IS NOT DEFINED!" + (this.loud ? ": " + error.message : "") : (() => { throw error; })();
            }
            return show({ changed: false, [args.var]: value });
          }
          return show({ changed: false, msg: args.msg ?? "Hello world!" });
        }
        case "fail": throw new Broken(String(args.msg ?? "Failed as requested from task"));
        case "assert": {
          if (args.that === undefined) throw new Broken("conditional required in \"that\" string", { bare: true });
          for (const one of list(args.that)) {
            let good;
            try {
              const got = typeof one === "string" ? env.run(one.replace(/^\{\{|\}\}$/g, ""), vars) : one;
              if (got instanceof Undefined) throw new JinjaError(got.message, true);
              good = RHEL.truth(got);
            } catch (error) {
              if (!(error instanceof JinjaError)) throw error;
              throw new Broken("The conditional check '" + one + "' failed. The error was: error while evaluating conditional (" + one + "): " + error.message + ". " + error.message, { bare: true });
            }
            if (!good) return show({ assertion: one, changed: false, evaluated_to: false, failed: true, msg: args.fail_msg ?? args.msg ?? "Assertion failed" });
          }
          return show({ changed: false, msg: args.success_msg ?? "All assertions passed" });
        }
        case "set_fact": {
          const { cacheable, ...facts } = args;
          void cacheable;
          if (!Object.keys(facts).length) throw new Broken("No key/value pairs provided, at least one is required for this action to succeed", { bare: true });
          this.learn(name, facts);
          return { ansible_facts: facts, changed: false };
        }
        case "include_vars": {
          const { files } = this.sh.m;
          const file = args.file || args.free_form;
          const dir = args.dir;
          const find = (one) => (String(one)[0] === "/" ? (files.has(one) ? one : null) : this.near.flatMap((at) => [at + "/vars/" + one, at + "/" + one]).find((each) => files.has(each)));
          const path = find(dir || file);
          if (!path) throw new Broken("Could not find or access '" + file + "' on the Ansible Controller.\nIf you are using a module and expect the file to exist on the remote, see the remote_src option", { ansible_facts: {}, ansible_included_var_files: [] });
          const paths = dir ? [...files.get(ROOT, path).kids.keys()].sort().filter((one) => /\.(?:ya?ml|json)$/.test(one)).map((one) => path + "/" + one) : [path];
          const facts = Object.assign({}, ...paths.map((one) => this.load(one) || {}));
          const all = args.name ? { [args.name]: facts } : facts;
          this.learn(name, all);
          return { ansible_facts: all, ansible_included_var_files: paths, changed: false };
        }
        case "add_host": {
          const host = args.name || args.hostname || args.host;
          this.stock.host(host);
          const { name: _a, hostname: _b, host: _c, groups, group, ...rest } = args;
          void [_a, _b, _c];
          Object.assign(this.stock.host(host).vars, rest);
          for (const one of commas(groups || group || "ungrouped")) this.stock.put(one, host);
          this.stock.finish();
          return { add_host: { groups: commas(groups || group), host_name: host, host_vars: rest }, changed: true };
        }
        case "group_by": {
          const key = String(args.key).replace(/ /g, "-");
          this.stock.put(key, name);
          this.stock.finish();
          return { add_group: key, changed: true, parent_groups: ["all"] };
        }
        case "pause": {
          const seconds = Number(args.seconds || 0) + 60 * Number(args.minutes || 0);
          const start = this.sh.world.now;
          let said = "";
          if (seconds) {
            this.out("Pausing for " + seconds + " seconds" + (args.prompt ? " (output is hidden)" : "") + "\n(ctrl+C then 'C' = continue early, ctrl+C then 'A' = abort)\n");
            this.sh.world.now += seconds * 1000;
          } else said = (yield { ask: "[" + this.title(task, env, vars) + "]\n" + (args.prompt || "Press enter to continue, Ctrl+C to interrupt") + ":\n", secret: args.echo === false }) || "";
          return { changed: false, delta: seconds, echo: args.echo !== false, rc: 0, start: new Date(start).toISOString().replace("T", " ").replace("Z", "000"), stderr: "", stdout: "Paused for " + (seconds / 60).toFixed(2) + " minutes", stop: new Date(this.sh.world.now).toISOString().replace("T", " ").replace("Z", "000"), user_input: said };
        }
        case "set_stats": return { ansible_stats: { aggregate: true, data: args.data, per_host: false }, changed: false };
        default:
      }
      const to = task.set.delegate_to === undefined ? null : String(RHEL.fill(task.set.delegate_to, env, vars));
      let [server, seen] = [name, vars];
      if (to && to !== name) {
        server = to;
        const theirs = this.stock.hosts.has(to) ? this.stockVars(to) : { ...(/^(?:localhost|127\.0\.0\.1)$/.test(to) ? { ansible_connection: "local" } : {}) };
        seen = { ...vars };
        for (const key of Object.keys(vars)) if (/^ansible_(?:host|port|user|connection|become|ssh_)/.test(key)) delete seen[key];
        for (const [key, value] of Object.entries(theirs)) if (/^ansible_(?:host|port|user|connection|become|ssh_)/.test(key)) seen[key] = value;
      }
      const result = yield* this.module(server, module, args, { vars: seen, env, how, near: this.near });
      if (result.ansible_facts && !(result.ansible_facts.discovered_interpreter_python && Object.keys(result.ansible_facts).length === 1)) this.learn(name, result.ansible_facts, true);
      return result;
    }

    learn(name, facts, gathered) {
      const where_ = gathered ? this.facts : this.live;
      const into = where_.get(name) || {};
      for (const [key, value] of Object.entries(facts)) into[gathered && !/^ansible_/.test(key) && key !== "packages" && key !== "services" && !/^getent_/.test(key) ? "ansible_" + key : key] = value;
      where_.set(name, into);
    }

    // ---- What the screen shows

    say(task, name, result, { item = false } = {}) {
      const to = task.set.delegate_to ? (() => { const vars = this.vars(name, {}, task); try { return String(RHEL.fill(task.set.delegate_to, this.env(vars, name), vars)); } catch (error) { return ""; } })() : "";
      const address = to && this.stock.hosts.has(to) ? this.stock.hosts.get(to).vars.ansible_host : "";
      const at = "[" + name + (to ? " -> " + to + (address ? "(" + address + ")" : "") : "") + "]";
      const { how = {} } = result;
      for (const one of result.diffs || []) if (how.diff) this.out(this.showDiff(one, task));
      const hidden = how.hide ? { censored: "the output has been hidden due to the fact that 'no_log: true' was specified for this result", ...(result.changed !== undefined ? { changed: result.changed } : {}) } : null;
      const body = hidden || shown(result);
      if (task.module === "ansible.builtin.debug") {
        delete body.changed;
        if (item && task.args.var === undefined) {
          delete body.ansible_loop_var;
          delete body[(task.loop.control.loop_var) || "item"];
        }
      }
      const label = item ? (hidden ? "(censored due to no_log)" : result.label) : "";
      const text = (nice) => " => " + dump(body, nice ? 4 : 0);
      const loud = this.loud && !hidden;
      if (result.unreachable) this.out("fatal: " + at + ": UNREACHABLE!" + " => " + dump({ ...body, unreachable: true }) + "\n");
      else if (result.failed) {
        if (result.exception && !hidden) this.io.err("An exception occurred during task execution. To see the full traceback, use -vvv. The error was: " + result.exception + "\n");
        this.out(item ? "failed: " + at + " (item=" + label + ")" + text(result.always) + "\n" : "fatal: " + at + ": FAILED!" + text(result.always) + "\n");
      } else if (result.skipped) this.out("skipping: " + at + (item ? " => (item=" + label + ") " : "") + (loud ? text() : "") + "\n");
      else this.out((result.changed ? "changed: " : "ok: ") + at + (item ? " => (item=" + label + ")" : "") + (result.always || loud ? text(result.always) : "") + "\n");
    }

    showDiff({ before, after, path }, task) {
      const kind = task.module.split(".").pop();
      const heads = kind === "copy" ? ["before" + (before ? ": " + path : ""), "after" + (task.args.src ? ": " + (this.near.flatMap((dir) => [dir + "/files/" + task.args.src, dir + "/" + task.args.src]).find((one) => this.sh.m.files.has(one)) || task.args.src) : ": " + path)] : kind === "template" ? ["before" + (before ? ": " + path : ""), "after: " + this.sh.vars.get("HOME") + "/.ansible/tmp/ansible-local-4021k2v8xw/tmp" + this.sh.world.hex(8) + "/" + String(task.args.src).split("/").pop()] : ["before: " + path + " (content)", "after: " + path + " (content)"];
      const [a, b] = [lines(before), lines(after)];
      return "--- " + heads[0] + "\n+++ " + heads[1] + "\n" + unified(a, b) + "\n";
    }

    // ---- Tasks, in order, on every server at once

    // Gives the servers that are still going.
    *walk(items, play, hosts, rescuable = false) {
      let going = [...hosts];
      const lost = [];
      for (const item of items) {
        if (play.over || !going.length) break;
        if (item.block) {
          const first = yield* this.walk(item.block, play, going, rescuable || item.rescue !== null);
          let failed = going.filter((name) => !first.includes(name) && !play.gone.has(name));
          let good = first;
          if (item.rescue && failed.length) {
            for (const name of failed) {
              this.count(name, "rescued");
              this.count(name, "failed", -1);
            }
            const saved = yield* this.walk(item.rescue, play, failed, rescuable);
            good = going.filter((name) => first.includes(name) || saved.includes(name));
            failed = failed.filter((name) => !saved.includes(name));
          }
          const last = item.always.length ? yield* this.walk(item.always, play, going.filter((name) => good.includes(name) || failed.includes(name)), rescuable) : null;
          if (last) good = good.filter((name) => last.includes(name));
          lost.push(...going.filter((name) => !good.includes(name)));
          going = good;
        } else {
          const good = yield* this.task(item, play, going);
          lost.push(...going.filter((name) => !good.includes(name)));
          going = good;
        }
      }
      return going;
    }

    *task(task, play, hosts) {
      if (!this.wanted(task.tags)) return hosts;
      const start = opt(this.opts, "--start-at-task");
      if (start && !this.started) {
        if (glob(start).test(task.name) || task.name === start || (task.role && glob(start).test(task.role.name + " : " + task.name))) this.started = true;
        else return hosts;
      }
      const [first] = hosts;
      const vars = this.vars(first, play, task);
      const env = this.env(vars, first);
      const title = this.title(task, env, vars);
      const lead = task.handler ? "RUNNING HANDLER [" : "TASK [";
      const short = task.module.replace("ansible.builtin.", "");
      const once = RHEL.yes(task.set.run_once ?? false);
      if (short === "meta") return yield* this.meta(task, play, hosts, lead + title + "]");
      this.out(banner(lead + title + "]"));
      if (short === "include_tasks" || short === "include_role") return yield* this.include(task, play, hosts, short);
      const good = [];
      for (const name of once ? [first] : hosts) {
        const result = yield* this.host(task, play, name);
        const { how = {} } = result;
        if (task.raw.register) for (const each of once ? hosts : [name]) (this.live.get(each) || this.live.set(each, {}).get(each))[task.raw.register] = { failed: false, changed: false, ...Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined)) };
        if (result.unreachable) {
          this.count(name, "unreachable");
          play.gone.add(name);
          continue;
        }
        if (result.failed) {
          if (how.ignore) {
            this.out("...ignoring\n");
            this.count(name, "ok");
            if (result.changed) this.count(name, "changed");
            this.count(name, "ignored");
            good.push(name);
          } else {
            this.count(name, "failed");
            (this.live.get(name) || this.live.set(name, {}).get(name)).ansible_failed_result = result;
            this.live.get(name).ansible_failed_task = { name: task.name, action: task.said };
            if (RHEL.yes(task.set.any_errors_fatal ?? false)) play.stop = true;
          }
          continue;
        }
        good.push(name);
        if (result.skipped) this.count(name, "skipped");
        else {
          this.count(name, "ok");
          if (result.changed) {
            this.count(name, "changed");
            this.notify(task, play, name, env, vars);
          }
        }
      }
      if (play.stop) {
        this.out(banner("NO MORE HOSTS LEFT"));
        play.over = true;
        return [];
      }
      return once ? (good.length || play.gone.has(first) ? hosts.filter((name) => !play.gone.has(name)) : []) : good;
    }

    // A task on one server, through all of its loop.
    *host(task, play, name) {
      if (!task.loop) {
        const result = yield* this.once(task, play, name, null);
        this.say(task, name, result);
        return result;
      }
      let items;
      const vars = this.vars(name, play, task);
      const env = this.env(vars, name);
      try {
        items = this.items(task.loop, env, vars, task);
      } catch (error) {
        // A condition that's already false is reason enough not to look.
        let result;
        if (error instanceof JinjaError || error instanceof Broken) {
          let no = null;
          try {
            no = this.holds(task.when.filter(({ test }) => !/\bitem\b/.test(String(test))), env, vars);
          } catch (other) {
            if (!(other instanceof Broken)) throw other;
          }
          result = no ? { changed: false, false_condition: no.test, skip_reason: no.no, skipped: true } : { failed: true, msg: error instanceof Broken ? error.message : this.undefinedIn(error, task).message };
        } else throw error;
        Object.defineProperty(result, "how", { value: this.how(task, play, env, vars), enumerable: false });
        this.say(task, name, result);
        return result;
      }
      const results = [];
      let index = 0;
      for (const value of items) {
        const one = yield* this.once(task, play, name, { value, index, length: items.length });
        if (task.loop.control.pause) this.sh.world.now += Number(task.loop.control.pause) * 1000;
        results.push(one);
        this.say(task, name, one, { item: true });
        index += 1;
        if (one.unreachable) break;
      }
      const all = { changed: results.some((one) => one.changed), msg: "All items completed", results: results.map((one) => ({ failed: false, ...one })) };
      if (results.some((one) => one.failed)) Object.assign(all, { failed: true, msg: "One or more items failed" });
      else if (!results.length) Object.assign(all, { skipped: true, skipped_reason: "No items in the list", msg: undefined });
      else if (results.every((one) => one.skipped)) Object.assign(all, { skipped: true, msg: "All items skipped" });
      if (all.skipped) this.out("skipping: [" + name + "]\n");
      return Object.defineProperty(all, "how", { value: (results[0] && results.find((one) => one.failed) || results[0] || {}).how || {}, enumerable: false });
    }

    *include(task, play, hosts, short) {
      const good = [];
      const groups = new Map();
      for (const name of hosts) {
        const vars = this.vars(name, play, task);
        const env = this.env(vars, name);
        const values = task.loop ? this.items(task.loop, env, vars, task) : [undefined];
        good.push(name);
        for (const value of values) {
          const mine = { ...vars, ...(value === undefined ? {} : { [(task.loop.control.loop_var) || "item"]: value }) };
          let failed = null;
          try {
            const no = this.holds(task.when, env, mine);
            if (no) {
              this.out("skipping: [" + name + "]\n");
              this.count(name, "skipped");
              continue;
            }
            const said = String(RHEL.fill(short === "include_role" ? task.args.name || task.args.role : task.args.file || task.args.free_form, env, mine));
            const given = value === undefined ? {} : { [(task.loop.control.loop_var) || "item"]: value };
            if (short === "include_tasks") {
              const reader = new Reader(this);
              const path = reader.beside(said, { role: task.role, file: task.file });
              if (!path) failed = "Could not find or access '" + tidy((task.role ? task.role.path + "/tasks" : dirname(task.file)) + "/" + said) + "' on the Ansible Controller.";
              else {
                const key = path + " " + RHEL.repr(value === undefined ? null : value);
                if (!groups.has(key)) groups.set(key, { path, value, given, hosts: [] });
                groups.get(key).hosts.push(name);
              }
            } else {
              const key = said + " " + RHEL.repr(value === undefined ? null : value);
              if (!groups.has(key)) groups.set(key, { role: said, value, given, hosts: [] });
              groups.get(key).hosts.push(name);
            }
          } catch (error) {
            if (!(error instanceof JinjaError) && !(error instanceof Broken)) throw error;
            failed = error instanceof Broken ? error.message : this.undefinedIn(error, task).message;
          }
          if (failed) {
            this.out("fatal: [" + name + "]: FAILED! => " + dump(short === "include_tasks" && /^Could/.test(failed) ? { reason: failed } : { msg: failed }) + "\n");
            this.count(name, "failed");
            good.splice(good.indexOf(name), 1);
            break;
          }
        }
      }
      let going = good;
      const reader = new Reader(this);
      reader.current = play;
      const base = { file: task.file, dir: task.dir, vars: { ...task.vars }, tags: [], when: [], role: task.role, inherit: { ...task.set, ...(task.args.apply || {}) } };
      const ready = [];
      for (const one of groups.values()) {
        const inner = { ...base, tags: [...play.tags, ...commas((task.args.apply || {}).tags)] };
        if (one.path) {
          this.out("included: " + one.path + " for " + one.hosts.join(", ") + (one.value === undefined ? "" : " => (item=" + (typeof one.value === "string" ? one.value : RHEL.repr(one.value)) + ")") + "\n");
          for (const name of one.hosts) this.count(name, "ok");
          const data = this.load(one.path);
          ready.push([one, reader.tasks(data, { ...inner, file: one.path }, data)]);
        } else {
          ready.push([one, reader.role(one.role, inner, { params: { ...(task.raw.vars || {}) }, play, dynamic: true, at: task.raw, from: { tasks: (task.args.tasks_from || "main").replace(/\.ya?ml$/, ""), vars: task.args.vars_from, defaults: task.args.defaults_from } })]);
        }
      }
      for (const [one, tasks] of ready) {
        const give = (item) => (item.block ? { ...item, block: item.block.map(give), rescue: item.rescue && item.rescue.map(give), always: item.always.map(give) } : { ...item, given: { ...(item.given || {}), ...one.given } });
        const mine = one.hosts.filter((name) => going.includes(name));
        const left = yield* this.walk(tasks.map(give), play, mine);
        going = going.filter((name) => !mine.includes(name) || left.includes(name));
      }
      return going;
    }

    notify(task, play, name, env, vars) {
      for (const one of list(RHEL.fill(task.set.notify ?? task.raw.notify, env, vars)).flat()) {
        const mine = this.handlersFor(play, String(one), env, vars);
        if (!mine.length) throw new Stop("The requested handler '" + one + "' was not found in either the main handlers list nor in the listening handlers list");
        for (const handler of mine) {
          if (!play.told.has(handler)) play.told.set(handler, new Set());
          play.told.get(handler).add(name);
        }
      }
    }

    handlersFor(play, word, env, vars) {
      const named = play.handlers.filter((one) => one.name && (this.title({ ...one, role: null }, env, vars) === word || (one.role && one.role.name + " : " + one.name === word)));
      const listening = play.handlers.filter((one) => list(one.raw && one.raw.listen).includes(word));
      return [...(named.length ? [named[named.length - 1]] : []), ...listening];
    }

    *flush(play, hosts) {
      let going = hosts;
      for (const handler of play.handlers) {
        const told = play.told.get(handler);
        if (!told) continue;
        play.told.delete(handler);
        const mine = going.filter((name) => told.has(name));
        if (!mine.length) continue;
        const left = yield* this.task({ ...handler, tags: ["always"] }, play, mine);
        going = going.filter((name) => !mine.includes(name) || left.includes(name));
      }
      return going;
    }

    *meta(task, play, hosts, title) {
      const what = String(task.args.free_form || "").trim();
      const no = [];
      const yes = [];
      for (const name of hosts) {
        const vars = this.vars(name, play, task);
        (this.holds(task.when, this.env(vars, name), vars) ? no : yes).push(name);
      }
      if (no.length && what !== "flush_handlers") this.out(banner(title) + no.map((name) => "skipping: [" + name + "]\n").join(""));
      if (what === "flush_handlers") return yield* this.flush(play, hosts);
      if (yes.length && /^end_/.test(what)) this.out(banner(title));
      if (what === "end_play") {
        if (yes.length) {
          play.over = true;
          play.kept = hosts;
        }
        return hosts;
      }
      if (what === "end_host") {
        for (const name of yes) play.ended.add(name);
        return hosts.filter((name) => !yes.includes(name));
      }
      if (what === "clear_facts") for (const name of yes) this.facts.delete(name);
      else if (what === "clear_host_errors" || what === "noop" || what === "reset_connection" || what === "refresh_inventory") {
        if (what === "reset_connection") this.conns.clear();
      } else throw new Stop("invalid meta action requested: " + what + spot(this.sh, task.file, task.raw));
      return hosts;
    }

    // ---- Plays

    *play(play, limit) {
      const bare = this.vars("localhost", { hostless: true, vars: play.vars }, {});
      const pattern = RHEL.fill(play.hosts, this.env(bare, "localhost"), bare);
      let hosts = this.stock.match(pattern, this.io);
      if (limit) hosts = hosts.filter((name) => limit.includes(name));
      hosts = hosts.filter((name) => !this.dead.has(name));
      let title = play.name;
      if (/\{\{/.test(String(title))) {
        try {
          title = RHEL.fill(title, this.env(bare, "localhost"), bare);
        } catch (error) {
          title = play.name;
        }
      }
      const { raw } = play;
      play.asked = {};
      for (const one of list(raw.vars_prompt)) {
        if (this.extra[one.name] !== undefined) continue;
        const hide = one.private === undefined ? true : RHEL.yes(one.private);
        const ask = (one.prompt || "input for " + one.name) + (one.default !== undefined && one.default !== null ? " [" + one.default + "]" : "") + ": ";
        let said = yield { ask, secret: hide };
        while (one.confirm && (yield { ask: "confirm " + ask, secret: hide }) !== said) {
          this.out("***** VALUES ENTERED DO NOT MATCH ****\n");
          said = yield { ask, secret: hide };
        }
        said = said || (one.default ?? "");
        play.asked[one.name] = one.encrypt ? this.sh.m.hash(String(said), "$6$" + this.sh.world.hex(16)) : said;
      }
      if (!hosts.length) {
        this.out(banner("PLAY [" + title + "]") + "skipping: no hosts matched\n");
        return true;
      }
      const sizes = list(raw.serial === undefined ? 0 : RHEL.fill(raw.serial, this.env(bare), bare)).map((one) => (/%$/.test(String(one)) ? Math.max(1, Math.floor(hosts.length * parseInt(one, 10) / 100)) : Number(one)));
      let rest = [...hosts];
      let turn = 0;
      while (rest.length) {
        const size = sizes[Math.min(turn, sizes.length - 1)] || rest.length;
        const batch = rest.slice(0, size);
        rest = rest.slice(size);
        turn += 1;
        this.out(banner("PLAY [" + title + "]"));
        Object.assign(play, { active: batch, every: hosts, gone: new Set(), ended: new Set(), told: new Map(), over: false, stop: false, filed: new Map() });
        for (const name of batch) {
          this.count(name, "ok", 0);
          const vars = this.vars(name, play, {});
          const env = this.env(vars, name);
          const all = {};
          for (const one of list(raw.vars_files)) {
            const tries = list(one).map((each) => { const said = String(RHEL.fill(each, env, vars)); return said[0] === "/" ? said : [dirname(play.file) + "/vars/" + said, dirname(play.file) + "/" + said].find((path) => this.sh.m.files.has(path)) || said; });
            const path = tries.find((each) => this.sh.m.files.has(each));
            if (!path) continue;
            let data;
            try {
              data = this.load(path);
            } catch (error) {
              if (error instanceof Stop && /decrypt/.test(error.message)) throw new Stop(/no vault secrets found/.test(error.message) ? "Invalid vars_file '" + path + "'.. Attempting to decrypt but no vault secrets found" : error.message.replace(/ on .*$/, "") + " on " + path, 4);
              throw error;
            }
            Object.assign(all, data || {});
          }
          play.filed.set(name, all);
        }
        const gather = raw.gather_facts === undefined ? this.conf.gathering !== "explicit" : RHEL.yes(raw.gather_facts);
        let going = batch;
        if (gather && !(this.conf.gathering === "smart" && batch.every((name) => this.facts.has(name))) && !(opt(this.opts, "--start-at-task") && !this.started && false)) {
          const setup = { raw: { name: "Gathering Facts" }, name: "Gathering Facts", said: "setup", module: "ansible.builtin.setup", args: {}, role: null, vars: {}, tags: ["always"], when: [], set: Object.fromEntries(Object.entries(raw).filter(([key]) => COMMON.includes(key) && key !== "tags" && key !== "ignore_errors")), loop: null, file: play.file, dir: this.dir };
          const wanted = play.tags.length === 0 || this.wanted(play.tags) || this.wanted([]);
          const only = (this.opts.all["-t"] || this.opts.all["--tags"]) && ![play.pre, play.roles, play.tasks, play.post].flat().some((one) => this.anyWanted(one));
          const start = opt(this.opts, "--start-at-task");
          if (wanted && !only) {
            const kept = this.started;
            if (start) this.started = true;
            going = yield* this.task(setup, play, going);
            this.started = kept;
          }
        }
        for (const part of [play.pre, [...play.roles, ...play.tasks], play.post]) {
          if (play.over) break;
          going = yield* this.walk(part, play, going);
          if (play.over && !play.stop) break;
          const failed = batch.filter((name) => !going.includes(name) && !play.gone.has(name) && !play.ended.has(name));
          if (RHEL.yes(raw.force_handlers ?? false) || this.opts.has("--force-handlers")) yield* this.flush(play, [...going, ...failed]);
          else going = yield* this.flush(play, going);
        }
        const out = play.over && !play.stop ? [] : batch.filter((name) => !going.includes(name) && !play.ended.has(name));
        for (const name of out) if ((this.stats.get(name) || {}).failed || play.gone.has(name)) this.dead.add(name);
        if (out.length === batch.length && out.every((name) => this.dead.has(name))) {
          if (rest.length) this.out(banner("NO MORE HOSTS LEFT"));
          return false;
        }
      }
      return true;
    }

    anyWanted(item) {
      return item.block ? [...item.block, ...(item.rescue || []), ...item.always].some((one) => this.anyWanted(one)) : this.wanted(item.tags);
    }

    *book(path) {
      this.playbook = path;
      this.dir = dirname(path);
      this.files.clear();
      this.dead = this.dead || new Set();
      const reader = new Reader(this);
      const plays = reader.playbook(path);
      return plays;
    }

    recap() {
      this.out(banner("PLAY RECAP"));
      let status = 0;
      for (const name of [...this.stats.keys()].sort()) {
        const one = this.stats.get(name);
        if (!Object.values(one).some(Boolean)) continue;
        this.out(name.padEnd(26) + " : " + ["ok", "changed", "unreachable", "failed", "skipped", "rescued", "ignored"].map((key) => key + "=" + String(one[key]).padEnd(4)).join(" ") + "\n");
        if (one.failed) status |= 2;
        if (one.unreachable) status |= 4;
      }
      this.out("\n");
      return status;
    }
  }

  // The lines that changed, with three around them.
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

  // ---------------------------------------------------------------- The commands

  const SHARED = ["-i", "--inventory", "-u", "--user", "--private-key", "--key-file", "-c", "--connection", "-T", "--timeout", "-l", "--limit", "-e", "--extra-vars", "-f", "--forks", "--become-user", "--become-method", "--become-password-file", "--become-pass-file", "--connection-password-file", "-M", "--module-path", "--ssh-common-args", "--ssh-extra-args", ...vaultFlags];
  const FLAGS = "-b --become -K --ask-become-pass -k --ask-pass -C --check -D --diff -v -vv -vvv -vvvv --verbose --version -h --help --list-hosts --syntax-check -J --ask-vault-pass --ask-vault-password --flush-cache --force-handlers --list-tasks --list-tags --step -o --one-line".split(" ");

  // Every ansible command stops the same way.
  const command = (names, takes, does, pkg = "ansible-core") => add(names, function* (sh, args, io) {
    try {
      if (args.includes("--version")) {
        version(sh, io, names.split(" ")[0]);
        return 0;
      }
      const spread_ = args.flatMap((one) => (/^-v{2,}$/.test(one) ? [...one.slice(1)].map(() => "-v") : [one]));
      let opts;
      try {
        opts = options(spread_, takes.join(" "));
        opts.loud = spread_.filter((one) => one === "-v" || one === "--verbose").length;
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err("usage: " + names + " [-h] [--version] …\n" + names + ": error: " + error.message.split("\n")[0] + "\n");
        return 2;
      }
      const bad = [...opts.flags].find((one) => !(one in opts.values) && !FLAGS.includes(one) && !(does.flags || []).includes(one));
      if (bad) {
        io.err("usage: " + names + " [-h] [--version] …\n" + names + ": error: unrecognized arguments: " + bad + "\n");
        return 2;
      }
      return (yield* does(sh, opts, io)) || 0;
    } catch (error) {
      if (error instanceof Stop) {
        io.err("ERROR! " + error.message.replace(/\n$/, "") + "\n");
        return error.status;
      }
      if (error instanceof JinjaError) {
        io.err("ERROR! " + error.message + "\n");
        return 1;
      }
      throw error;
    }
  }, { pkg });

  function version(sh, io, name) {
    const conf = settings(sh, io);
    io.out(name + " [core 2.16.20]\n  config file = " + (conf.path || "None") + "\n  configured module search path = ['" + conf.home + "/.ansible/plugins/modules', '/usr/share/ansible/plugins/modules']\n  ansible python module location = /usr/lib/python3.12/site-packages/ansible\n  ansible collection location = " + conf.collections.join(":") + "\n  executable location = /usr/bin/" + name + "\n  python version = 3.12.16 (main, Nov 18 2026, 00:00:00) [GCC 14.4.1 20260724 (Red Hat 14.4.1-4)] (/usr/bin/python3)\n  jinja version = 3.1.6\n  libyaml = True\n");
  }

  // The questions asked before anything runs, and the extra variables.
  function* prepare(sh, opts, io, Kind) {
    const conf = settings(sh, io);
    const ask = opts.has("-k", "--ask-pass") || conf.ask_pass;
    let ssh = null;
    let word = null;
    if (ask) ssh = yield { ask: "SSH password: ", secret: true };
    if (opts.has("-K", "--ask-become-pass") || (conf.become_ask_pass && !opts.has("--list-hosts"))) {
      word = yield { ask: "BECOME password" + (ask ? "[defaults to SSH password]" : "") + ": ", secret: true };
      if (!word && ssh) word = ssh;
    }
    const file = opt(opts, "--become-password-file", "--become-pass-file");
    if (file) {
      const path = sh.files.absolute(sh, file);
      if (!sh.m.files.has(path)) throw new Stop("The password file " + path + " was not found");
      word = sh.files.read(sh, path).trim();
    }
    const secrets = yield* secretsFrom(sh, opts, conf, io);
    const stock = inventory(sh, opts, conf, io);
    const run = new Kind(sh, io, opts, conf, stock, secrets);
    run.become = word;
    if (ask) run.needsPass = true;
    for (const one of [...(opts.all["-e"] || []), ...(opts.all["--extra-vars"] || [])]) {
      if (one[0] === "@") {
        const path = sh.files.absolute(sh, one.slice(1));
        if (!sh.m.files.has(path)) throw new Stop("Unable to retrieve file contents\nCould not find or access '" + path + "' on the Ansible Controller.\nIf you are using a module and expect the file to exist on the remote, see the remote_src option");
        Object.assign(run.extra, run.load(path) || {});
      } else if (/^\s*[[{]/.test(one)) Object.assign(run.extra, parse(sh, one, "<string>"));
      else Object.assign(run.extra, pairs(one).out);
    }
    return run;
  }
  const noPass = (run) => { if (run.needsPass) throw new Broken("to use the 'ssh' connection type with passwords or pkcs11_provider, you must install the sshpass program", { rc: -1, bare: true }); };

  function* limitOf(run) {
    const said = opt(run.opts, "-l", "--limit");
    if (said === undefined) return null;
    const hosts = run.stock.match(said, run.io);
    if (!hosts.length) throw new Stop("Specified inventory, host pattern and/or --limit leaves us with no hosts to target.");
    return hosts;
  }

  // ansible web -m ping
  function* adhoc(sh, opts, io) {
    if (!opts.rest.length) {
      io.err("usage: ansible [-h] [--version] [-v] [-b] [--become-method BECOME_METHOD]\n               [--become-user BECOME_USER] [-K] [-i INVENTORY] [--list-hosts]\n               [-l SUBSET] [-P POLL_INTERVAL] [-B SECONDS] [-o] [-t TREE]\n               [--private-key PRIVATE_KEY_FILE] [-u REMOTE_USER]\n               [-c CONNECTION] [-T TIMEOUT] [-C] [-D] [-e EXTRA_VARS]\n               [--vault-id VAULT_IDS] [-J | --vault-password-file FILES]\n               [-f FORKS] [-M MODULE_PATH] [-a MODULE_ARGS] [-m MODULE_NAME]\n               pattern\nansible: error: the following arguments are required: pattern\n");
      return 2;
    }
    const run = yield* prepare(sh, opts, io, Player);
    const { stock } = run;
    if (!stock.hosts.size && !/^(?:localhost|127\.0\.0\.1)$/.test(opts.rest[0])) warning(io, "provided hosts list is empty, only localhost is available. Note that the implicit localhost does not match 'all'");
    const limit = yield* limitOf(run);
    let hosts = stock.match(opts.rest[0], io);
    if (limit) hosts = hosts.filter((name) => limit.includes(name));
    if (opts.has("--list-hosts")) {
      if (!hosts.length) warning(io, "No hosts matched, nothing to do");
      io.out("  hosts (" + hosts.length + "):\n" + hosts.map((name) => "    " + name + "\n").join(""));
      return 0;
    }
    if (!hosts.length) {
      if (stock.hosts.size) warning(io, "No hosts matched, nothing to do");
      return 0;
    }
    const said = opt(opts, "-m", "--module-name") || "command";
    const words = opt(opts, "-a", "--args") || "";
    let module;
    try {
      module = run.resolve(said);
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      for (const name of hosts) io.out(name + " | FAILED! => {\n    \"msg\": \"The module " + said + " was not found in configured module paths\"\n}\n");
      return 2;
    }
    const short = module.replace("ansible.builtin.", "");
    if (["command", "shell"].includes(short) && !words) throw new Stop("No argument passed to " + said + " module");
    let args;
    if (/^\s*\{/.test(words) && !/^\s*\{\{/.test(words)) args = parse(sh, words, "<string>");
    else {
      const { out, free } = pairs(words);
      if (["command", "shell", "raw", "script", "include_vars"].includes(short)) {
        const own = ["creates", "removes", "chdir", "executable", "stdin", "cmd"];
        const kept = Object.fromEntries(Object.entries(out).filter(([key]) => own.includes(key)));
        args = { ...kept, ...(kept.cmd ? {} : { free_form: own.reduce((text, key) => text.replace(new RegExp("(?:^|\\s)" + key + "=(?:\"[^\"]*\"|'[^']*'|\\S+)"), ""), words).trim() }) };
      } else {
        if (free) throw new Stop("this task '" + said + "' has extra params, which is only allowed in the following modules: ansible.builtin.command, ansible.builtin.import_role, ansible.builtin.import_tasks, ansible.builtin.include, ansible.builtin.include_role, ansible.builtin.include_tasks, ansible.builtin.include_vars, ansible.builtin.meta, ansible.builtin.raw, ansible.builtin.role, ansible.builtin.script, ansible.builtin.set_fact, ansible.builtin.shell, ansible.builtin.win_command, ansible.builtin.win_shell, ansible.windows.win_command, ansible.windows.win_shell, command, import_role, import_tasks, include, include_role, include_tasks, include_vars, meta, raw, role, script, set_fact, shell, win_command, win_shell");
        args = out;
      }
    }
    if (run.loud) io.out((run.conf.path ? "Using " + run.conf.path : "No config file found; using defaults") + (run.conf.path ? " as config file" : "") + "\n");
    const task = { raw: {}, name: "", said, module, args, role: null, vars: {}, tags: [], when: [], set: {}, loop: null, file: "", dir: sh.cwd };
    const play = { vars: {}, active: hosts, gone: new Set() };
    run.dir = sh.cwd;
    let status = 0;
    for (const name of hosts) {
      let result;
      run.near = [sh.cwd, "."];
      if (run.needsPass) {
        try {
          noPass(run);
        } catch (error) {
          result = { failed: true, msg: error.message, rc: -1 };
        }
      }
      if (!result) result = yield* run.once(task, play, name, null);
      const body = shown(result);
      const plain = ["command", "shell", "raw", "script"].includes(short) && !result.unreachable;
      for (const one of result.diffs || []) if (run.diff) io.out(run.showDiff(one, task));
      if (result.exception) io.err("An exception occurred during task execution. To see the full traceback, use -vvv. The error was: " + result.exception + "\n");
      if (result.unreachable) {
        io.out(name + " | UNREACHABLE! => " + dump({ ...body, unreachable: true }, 4) + "\n");
        status |= 4;
      } else if (plain && (result.rc !== undefined || /sudo password|sshpass/.test(result.msg))) {
        const words_ = result.failed ? "FAILED" : result.changed ? "CHANGED" : "SUCCESS";
        const text = [result.stdout, result.stderr].filter(Boolean).join("\n");
        io.out(name + " | " + words_ + " | rc=" + (result.rc ?? -1) + " >>\n" + text + (result.failed && result.msg ? (text ? "" : "") + result.msg : "") + "\n");
        if (result.failed) status |= 2;
      } else {
        io.out(name + " | " + (result.failed ? "FAILED!" : result.skipped ? "SKIPPED" : result.changed ? "CHANGED" : "SUCCESS") + (result.skipped ? "\n" : " => " + dump(short === "debug" ? { msg: body.msg, ...Object.fromEntries(Object.entries(body).filter(([key]) => key !== "changed")) } : body, 4) + "\n"));
        if (result.failed) status |= 2;
      }
    }
    return status;
  }
  adhoc.flags = ["-o", "--one-line"];

  function* playbook(sh, opts, io) {
    if (!opts.rest.length) {
      io.err("usage: ansible-playbook [-h] [--version] [-v] [--private-key PRIVATE_KEY_FILE]\n                        [-u REMOTE_USER] [-c CONNECTION] [-T TIMEOUT]\n                        [-b] [--become-user BECOME_USER] [-K] [-t TAGS]\n                        [--skip-tags SKIP_TAGS] [-C] [-D] [-i INVENTORY]\n                        [--list-hosts] [-l SUBSET] [-e EXTRA_VARS]\n                        [--vault-id VAULT_IDS] [-J | --vault-password-file FILES]\n                        [-f FORKS] [--syntax-check] [--list-tasks] [--list-tags]\n                        [--step] [--start-at-task START_AT_TASK]\n                        playbook [playbook ...]\nansible-playbook: error: the following arguments are required: playbook\n");
      return 2;
    }
    const books = opts.rest.map((one) => [one, sh.files.absolute(sh, one)]);
    for (const [said, path] of books) {
      if (!sh.m.files.has(path)) throw new Stop("the playbook: " + said + " could not be found");
      if (sh.m.files.has(path, "d")) throw new Stop("the playbook: " + said + " does not appear to be a file");
    }
    const run = yield* prepare(sh, opts, io, Player);
    if (run.loud) io.out((run.conf.path ? "Using " + run.conf.path + " as config file" : "No config file found; using defaults") + "\n");
    if (!run.stock.hosts.size) warning(io, "provided hosts list is empty, only localhost is available. Note that the implicit localhost does not match 'all'");
    const limit = yield* limitOf(run);
    if (opts.has("--step")) sh.world.note("The simulator doesn't have --step, so it ran every task.");
    for (const [said, path] of books) {
      let plays;
      try {
        plays = yield* run.book(path);
      } catch (error) {
        if (error instanceof Fail) throw new Stop("an error occurred while trying to read the file '" + path + "': [Errno 13] Permission denied: b'" + path + "'. [Errno 13] Permission denied: b'" + path + "'");
        throw error;
      }
      if (opts.has("--syntax-check", "--list-tasks", "--list-hosts", "--list-tags")) {
        io.out("\nplaybook: " + said + "\n");
        if (opts.has("--syntax-check")) continue;
        plays.forEach((play, i) => {
          io.out("\n  play #" + (i + 1) + " (" + list(play.hosts).join(",") + "): " + (play.raw.name || list(play.hosts).join(",")) + "\tTAGS: [" + play.tags.join(",") + "]\n");
          if (opts.has("--list-hosts")) {
            let hosts = run.stock.match(play.hosts, io);
            if (limit) hosts = hosts.filter((name) => limit.includes(name));
            io.out("    pattern: " + RHEL.repr(list(play.hosts)) + "\n    hosts (" + hosts.length + "):" + (hosts.length ? "\n      " + hosts.join("\n      ") : "") + "\n");
          }
          const all = [];
          const go = (item) => (item.block ? [...item.block, ...(item.rescue || []), ...item.always].forEach(go) : run.wanted(item.tags) && item.module !== "ansible.builtin.meta" && all.push(item));
          [play.pre, play.roles, play.tasks, play.post].flat().forEach(go);
          if (opts.has("--list-tasks")) io.out("    tasks:\n" + all.map((task) => "      " + (task.role ? task.role.name + " : " : "") + (task.name || task.said) + "\tTAGS: [" + [...new Set(task.tags)].sort().join(", ") + "]\n").join(""));
          if (opts.has("--list-tags")) io.out("      TASK TAGS: [" + [...new Set(all.flatMap((task) => task.tags))].sort().join(", ") + "]\n");
        });
        continue;
      }
      for (const play of plays) if (!(yield* run.play(play, limit))) break;
    }
    if (opts.has("--syntax-check", "--list-tasks", "--list-hosts", "--list-tags")) return 0;
    return run.recap();
  }
  playbook.flags = [];

  function* stockCommand(sh, opts, io) {
    if (!opts.has("--list", "--graph", "--host")) throw new Stop("No action selected, at least one of --host, --graph or --list needs to be specified.");
    const run = yield* prepare(sh, opts, io, Player);
    const { stock } = run;
    const only = opt(opts, "-l", "--limit");
    const keep = only ? stock.match(only, io) : null;
    const mine = (name) => !keep || keep.includes(name);
    const plain = (name) => { const vars = run.stockVars(name); return Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, value instanceof Vaulted ? { __ansible_vault: "$ANSIBLE_VAULT…" } : value])); };
    if (opt(opts, "--host") !== undefined) {
      const name = opt(opts, "--host");
      if (!stock.hosts.has(name)) throw new Stop("You must pass a single valid host to --host parameter");
      io.out(opts.has("-y", "--yaml") ? RHEL.toYaml(sorted(plain(name)), 2) : dump(plain(name), 4) + "\n");
      return 0;
    }
    if (opts.has("--graph")) {
      const vars = (set, depth) => (opts.has("--vars") ? Object.keys(set).sort().map((key) => "  |".repeat(depth) + "--{" + key + " = " + (typeof set[key] === "string" ? set[key] : RHEL.repr(set[key])) + "}\n").join("") : "");
      const go = (name, depth) => {
        const group = stock.groups.get(name);
        if (!group) throw new Stop("Pattern must be valid group name when using --graph");
        let out = depth ? "  |".repeat(depth) + "--@" + name + ":\n" : "@" + name + ":\n";
        for (const child of group.children) out += go(child, depth + 1);
        for (const host of name === "all" ? [] : group.hosts.filter(mine)) out += "  |".repeat(depth + 1) + "--" + host + "\n" + vars(plain(host), depth + 2);
        return out + vars({ ...group.vars, ...run.beside("group_vars", name) }, depth + 1);
      };
      io.out(go(opts.rest[0] || "all", 0));
      return 0;
    }
    if (opts.has("-y", "--yaml")) {
      const seen = new Set();
      const go = (name) => {
        const group = stock.groups.get(name);
        const out = {};
        const kids = group.children.filter((child) => stock.members(child).some(mine)).sort();
        if (kids.length) out.children = Object.fromEntries(kids.map((child) => [child, go(child)]));
        if (name !== "all" && group.hosts.length) out.hosts = Object.fromEntries(group.hosts.filter(mine).sort().map((host) => { const first = !seen.has(host); seen.add(host); return [host, first ? sorted(plain(host)) : {}]; }));
        return out;
      };
      io.out(RHEL.toYaml({ all: go("all") }, 2));
      return 0;
    }
    const out = { _meta: { hostvars: {} }, all: { children: stock.groups.get("all").children } };
    for (const name of stock.hosts.keys()) if (mine(name) && Object.keys(plain(name)).length) out._meta.hostvars[name] = plain(name);
    for (const group of stock.groups.values()) {
      if (group.name === "all") continue;
      const one = { ...(group.children.length ? { children: group.children } : {}), ...(group.hosts.filter(mine).length ? { hosts: group.hosts.filter(mine) } : {}) };
      if (Object.keys(one).length) out[group.name] = one;
    }
    io.out(dump(out, 4) + "\n");
    return 0;
  }
  stockCommand.flags = ["--list", "--graph", "--vars", "-y", "--yaml", "--export"];

  function* config(sh, opts, io) {
    const conf = settings(sh, io);
    const what = opts.rest[0];
    if (what === "view") {
      if (!conf.path) throw new Stop("Invalid or no config file was supplied");
      io.out(sh.files.read(sh, conf.path));
      return 0;
    }
    if (what === "dump") {
      const rows = [["CONFIG_FILE", conf.path ? "" : "default", conf.path || "None"]];
      const DEFAULTS = { HOST_KEY_CHECKING: "True", DEFAULT_BECOME: "False", DEFAULT_BECOME_ASK_PASS: "False", DEFAULT_BECOME_METHOD: "sudo", DEFAULT_BECOME_USER: "root", DEFAULT_FORKS: "5", DEFAULT_HOST_LIST: "['/etc/ansible/hosts']", DEFAULT_GATHERING: "implicit", DEFAULT_REMOTE_USER: "None", DEFAULT_TIMEOUT: "10", DEFAULT_VAULT_PASSWORD_FILE: "None", DEFAULT_ROLES_PATH: RHEL.repr(conf.roles), COLLECTIONS_PATHS: RHEL.repr(conf.collections), INTERPRETER_PYTHON: "auto" };
      const seen = new Set();
      for (const [name, [variable, label]] of Object.entries(SETTINGS)) {
        if (conf.from[name] && !seen.has(label)) {
          seen.add(label);
          const value = conf[name];
          const show = name === "inventory" ? RHEL.repr(value.split(",").map((one) => conf.at(one.trim()))) : name === "roles_path" ? RHEL.repr(conf.roles) : /^collections_path/.test(name) ? RHEL.repr(conf.collections) : name === "vault_password_file" || name === "private_key_file" || name === "log_path" ? conf.at(value) : typeof value === "boolean" ? (value ? "True" : "False") : value;
          rows.push([label, conf.from[name], show]);
        }
        void variable;
      }
      if (!opts.has("--only-changed", "--changed-only") && opt(opts, "--only-changed") === undefined) for (const [label, value] of Object.entries(DEFAULTS)) if (!seen.has(label)) rows.push([label, "default", value]);
      io.out(rows.sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([label, from, value]) => label + "(" + from + ") = " + value + "\n").join(""));
      if (!opts.has("--only-changed", "--changed-only")) sh.world.note("The real list is much longer. This one has the settings the labs use.");
      return 0;
    }
    if (what === "init") {
      const off = opts.has("--disabled") ? ";" : "";
      io.out("[defaults]\n" + [["ask_pass", "False"], ["become_ask_pass", ""], ["collections_path", "{{ ANSIBLE_HOME ~ \"/collections:/usr/share/ansible/collections\" }}"], ["forks", "5"], ["gathering", "implicit"], ["host_key_checking", "True"], ["inventory", "/etc/ansible/hosts"], ["remote_user", ""], ["roles_path", "{{ ANSIBLE_HOME ~ \"/roles:/usr/share/ansible/roles:/etc/ansible/roles\" }}"], ["timeout", "10"], ["vault_password_file", ""]].filter(([, value]) => value !== "" || off).map(([key, value]) => off + key + "=" + value + "\n\n").join("") + "\n[privilege_escalation]\n" + [["become", "False"], ["become_ask_pass", "False"], ["become_method", "sudo"], ["become_user", "root"]].map(([key, value]) => off + key + "=" + value + "\n\n").join(""));
      sh.world.note("The real file lists every setting, with a comment about each. This one has the settings the labs use.");
      return 0;
    }
    io.err("usage: ansible-config [-h] [--version] [-v] {list,dump,view,init,validate} ...\n");
    return what ? 2 : 0;
  }
  config.flags = ["--only-changed", "--changed-only", "--disabled"];

  function* vault(sh, opts, io) {
    const [what, ...names] = opts.rest;
    const conf = settings(sh, io);
    const { files, world } = sh;
    const path = (name) => sh.files.absolute(sh, name);
    if (!["encrypt", "decrypt", "view", "edit", "create", "rekey", "encrypt_string"].includes(what)) {
      io.err("usage: ansible-vault [-h] [--version] [-v]\n                     {create,decrypt,edit,view,encrypt,encrypt_string,rekey}\n                     ...\nansible-vault: error: " + (what ? "argument action: invalid choice: '" + what + "' (choose from 'create', 'decrypt', 'edit', 'view', 'encrypt', 'encrypt_string', 'rekey')" : "the following arguments are required: action") + "\n");
      return 2;
    }
    const making = /^(?:encrypt|create|encrypt_string)$/.test(what);
    if (["create", "edit", "rekey", "decrypt", "view"].includes(what) && !names.length && what !== "decrypt") throw new Stop("ansible-vault " + what + (what === "create" ? " can take only one filename argument" : ": the following arguments are required: file_name"), 5);
    // With nothing said about a password, it asks.
    const quietly = vaultFlags.some((one) => opts.all[one]) || conf.vault_password_file || askVault(opts);
    const asked = quietly ? opts : Object.assign(Object.create(Object.getPrototypeOf(opts)), opts, { has: (...flags) => flags.includes("--ask-vault-pass") || opts.has(...flags), all: opts.all, get: opts.get });
    const secrets = yield* secretsFrom(sh, asked, conf, io, making);
    const wanted = opt(opts, "--encrypt-vault-id");
    const secret = secrets.find((one) => one.id === wanted) || secrets[0];
    const read = (name) => {
      const at = path(name);
      if (!sh.m.files.has(at)) throw new Stop("Unable to read source file (" + at + "): [Errno 2] No such file or directory: '" + at + "'");
      return sh.files.read(sh, at);
    };
    const open = (name, text) => {
      if (!HEAD.test(text)) throw new Stop("input is not vault encrypted data. " + path(name) + " is not a vault encrypted file for " + path(name));
      const out = unlock(world, text, secrets);
      if (out === null) throw new Stop("Decryption failed (no vault secrets were found that could decrypt) on " + name + " for " + name);
      return out;
    };
    const write = (name, text) => {
      const at = path(name);
      const there = sh.m.files.has(at);
      sh.files.write(sh, at, text);
      if (!there || what !== "decrypt") sh.files.get(sh, at).mode = 0o600;
    };
    if (what === "encrypt_string") {
      const typed = names[0] === undefined;
      let text = typed ? io.in : names[0];
      if (typed && !io.in && !io.piped) {
        io.err("Reading plaintext input from stdin. (ctrl-d to end input, twice if your content does not already have a newline)\n");
        text = (yield { ask: "" }) || "";
      }
      // --name goes with a value on the command line, and --stdin-name with one that's typed or piped in.
      const name = typed ? opt(opts, "--stdin-name") : opt(opts, "-n", "--name");
      if (secrets.length && !quietly) void 0;
      const body = lock(world, text, secret).trimEnd().split("\n");
      if (!name && !names[0]) io.err("");
      io.out((name ? name + ": " : "") + "!vault |\n" + body.map((line) => "          " + line).join("\n") + "\n");
      if (io.out === world.print) io.err("Encryption successful\n");
      return 0;
    }
    if (what === "create") {
      const [name] = names;
      if (sh.m.files.has(path(name))) throw new Stop(name + " exists, please use 'edit' instead");
      const dir = dirname(path(name));
      if (!sh.m.files.has(dir)) throw new Stop(dir + " does not exist, and could not be created."); 
      const text = yield { edit: path(name), text: "" };
      if (text === null) return 0;
      write(name, lock(world, text, secret));
      return 0;
    }
    if (what === "view") {
      for (const name of names) io.out(open(name, read(name)));
      return 0;
    }
    if (what === "edit") {
      const [name] = names;
      const text = open(name, read(name));
      const next = yield { edit: path(name), text };
      if (next !== null && next !== text) write(name, lock(world, next, secrets.find((one) => (vaults(world).get(tight(read(name))) || {}).password === one.password) || secret));
      return 0;
    }
    if (what === "rekey") {
      const texts = names.map((name) => [name, open(name, read(name))]);
      // The new password comes from --new-vault-password-file, or the file that ansible.cfg names. Only without both is
      // it the one that's typed, though --ask-vault-pass asks for it anyway.
      const file = opt(opts, "--new-vault-password-file") || (conf.vault_password_file && conf.at(conf.vault_password_file));
      let next;
      if (file) {
        const at = path(file);
        if (!sh.m.files.has(at)) throw new Stop("The vault password file " + at + " was not found");
        next = { id: "default", password: sh.files.read(sh, at).trim() };
        if (secrets[0] && secrets[0].password === next.password) world.note("The password is the same as before, because ansible.cfg names a password file and rekey takes the new one from there. Give it another with --new-vault-password-file.");
      }
      if (!file || (askVault(opts) && opt(opts, "--new-vault-password-file") === undefined)) {
        const said = (yield { ask: "New Vault password: ", secret: true }) || "";
        if (((yield { ask: "Confirm New Vault password: ", secret: true }) || "") !== said) {
          warning(io, "Error in vault password prompt (default): Passwords do not match");
          throw new Stop("Passwords do not match");
        }
        next = next || { id: "default", password: said };
      }
      for (const [name, text] of texts) write(name, lock(world, text, next));
      io.err("Rekey successful\n");
      return 0;
    }
    const target = opt(opts, "--output");
    for (const name of names.length ? names : ["-"]) {
      const text = name === "-" ? io.in || "" : read(name);
      if (what === "encrypt" && HEAD.test(text)) throw new Stop("input is already encrypted");
      const out = what === "encrypt" ? lock(world, text, secret) : open(name, text);
      if (target === "-" || name === "-") io.out(out);
      else write(target || name, out);
    }
    void files;
    if (io.out === world.print) io.err((what === "encrypt" ? "Encryption" : "Decryption") + " successful\n");
    return 0;
  }
  vault.flags = ["--prompt", "-p", "--show-input"];

  command("ansible", [...SHARED, "-m", "--module-name", "-a", "--args", "-P", "--poll", "-B", "--background", "-t", "--tree"], adhoc);
  command("ansible-playbook", [...SHARED, "-t", "--tags", "--skip-tags", "--start-at-task"], playbook);
  command("ansible-inventory", [...SHARED, "--host", "--output", "--playbook-dir"], stockCommand);
  command("ansible-config", ["-c", "--config", "-t", "--type", "-f", "--format"], config);
  command("ansible-vault", [...vaultFlags, "--encrypt-vault-id", "--output", "-n", "--name", "--stdin-name", "--new-vault-password-file", "--new-vault-id"], vault);

  Object.assign(RHEL, { ansible: { Stop, Run, Player, Reader, Inventory, settings, inventory, command, version, prepare, playbook, stockCommand, warning, wrap, dump, opt, SHARED, tidy, dirname, unlock, lock, HEAD, parse, unified } });
})(typeof globalThis === "undefined" ? window : globalThis);
