// Docker for the CCNA Automation labs. It's simulated: an image here is a copy of a few files, and the only
// program that keeps running in a container is a small web server, or sleep. It covers what the lesson needs:
// reading a Dockerfile, building it, and running, looking into and clearing up what it makes.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, Files, Volume, ROOT, add, options } = RHEL;

  const DEBIAN = 'PRETTY_NAME="Debian GNU/Linux 13 (trixie)"\nNAME="Debian GNU/Linux"\nVERSION_ID="13"\nID=debian\n';
  const ALPINE = 'NAME="Alpine Linux"\nID=alpine\nVERSION_ID=3.25.0\nPRETTY_NAME="Alpine Linux v3.25"\n';
  const PASSWD = "root:x:0:0:root:/root:/bin/sh\nnobody:x:65534:65534:nobody:/nonexistent:/usr/sbin/nologin\n";
  const GROUP = "root:x:0:\nnogroup:x:65534:\n";

  // What a registry has. `size` is in MB.
  const REGISTRY = {
    "python:3.14-slim": { size: 146, files: { "/etc/os-release": DEBIAN, "/etc/passwd": PASSWD, "/etc/group": GROUP, "/usr/local/bin/python3": "\u007fELF python\n" }, env: { PATH: "/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin", LANG: "C.UTF-8", PYTHON_VERSION: "3.14.11" }, cmd: ["python3"] },
    "alpine:3.25": { size: 8.66, files: { "/etc/os-release": ALPINE, "/etc/passwd": PASSWD, "/etc/group": GROUP }, env: { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" }, cmd: ["/bin/sh"] },
  };

  const state = (m) => (m.docker = m.docker || { images: [], containers: [] });
  const full = (name) => (/:[^/]*$/.test(name) ? name : name + ":latest");
  const wrong = (message, status = 1) => new Fail(message, status);
  const daemon = (message) => wrong("Error response from daemon: " + message);

  // A server's worth of files, copied so that a container's changes are its own.
  function disk(world, from) {
    const files = new Files(world);
    const volume = new Volume("overlay", { time: world.now });
    if (from) volume.root = RHEL.clone(from);
    files.mounts.push({ path: "/", volume, source: "overlay", options: "rw,relatime" });
    return files;
  }
  const rootOf = (files) => files.mounts[0].volume.root;

  function findImage(m, name) {
    const { images } = state(m);
    return images.find((one) => one.tags.includes(full(name))) || images.find((one) => /^[0-9a-f]{4,}$/.test(name) && one.id.startsWith(name));
  }

  function pull(m, name, io) {
    const known = REGISTRY[full(name)];
    if (!known) throw daemon("failed to resolve reference \"docker.io/library/" + full(name) + "\": docker.io/library/" + full(name) + ": not found");
    const { world } = m;
    const files = disk(world);
    for (const dir of ["/bin", "/etc", "/home", "/root", "/srv", "/tmp", "/usr/bin", "/var"]) files.put(dir, "", { type: "d", mode: dir === "/tmp" ? 0o1777 : 0o755 });
    // The ordinary commands. They're the ones this simulator already has.
    for (const one of RHEL.commands.values()) if (!one.builtin && /^(?:coreutils|grep|sed|gawk|findutils|bash)$/.test(one.pkg)) files.put(one.where + "/" + one.name, "\u007fELF " + one.name + "\n", { mode: 0o755 });
    for (const [path, text] of Object.entries(known.files)) files.put(path, text, { mode: /\/bin\//.test(path) ? 0o755 : 0o644 });
    const image = { id: world.hex(64), tags: [full(name)], made: world.now - 86400000 * 9, size: known.size, root: rootOf(files), env: { ...known.env }, cmd: known.cmd, entry: null, dir: "/", user: "", ports: [], steps: [{ text: "CMD " + JSON.stringify(known.cmd), size: 0 }, { text: "ADD rootfs.tar / # base image", size: known.size }] };
    state(m).images.push(image);
    if (io) io.out((/:/.test(name) ? "" : "Using default tag: latest\n") + full(name).split(":")[1] + ": Pulling from library/" + name.split(":")[0] + "\nDigest: sha256:" + world.hex(64) + "\nStatus: Downloaded newer image for " + full(name) + "\ndocker.io/library/" + full(name) + "\n");
    return image;
  }

  // ---------------------------------------------------------------- Running something inside

  // The practice machine as it looks from inside a container: other files, another name, and nothing else running.
  function inside(m, files, { id, env, dir, user }) {
    const box = Object.create(m);
    Object.assign(box, { files, hostname: id.slice(0, 12), nics: [], procs: [] });
    const account = !user || user === "root" ? { name: "root", uid: 0, gid: 0, home: "/root", shell: "/bin/sh" } : box.user(user);
    if (!account) throw daemon("unable to find user " + user + ": no matching entries in passwd file");
    return { box, account, env, dir };
  }

  function runIn({ box, account, env, dir }, text) {
    return RHEL.quiet(box, account, text, { cwd: dir, env });
  }

  const words = (list) => list.map((one) => (/^[\w./:=@%+,-]+$/.test(one) ? one : "'" + one.replace(/'/g, "'\\''") + "'")).join(" ");

  // The web server a command starts: { port, dir, local }, or null if it's an ordinary command that ends. A `local` one
  // only listens on 127.0.0.1 in its container.
  function serves(command, dir) {
    const list = command[0] === "sh" || command[0] === "/bin/sh" ? command[2].trim().split(/\s+/) : command;
    if (!/^python3?$/.test(list[0]) || list[1] === undefined || !list.includes("http.server")) return null;
    const rest = list.slice(list.indexOf("http.server") + 1);
    const at = rest.findIndex((one) => /^(?:-d|--directory)$/.test(one));
    const bind = rest.findIndex((one) => /^(?:-b|--bind)$/.test(one));
    const local = bind >= 0 && /^(?:127\.|localhost$)/.test(rest[bind + 1] || "");
    return { port: Number(rest.find((one) => /^\d+$/.test(one)) || 8000), dir: at >= 0 ? rest[at + 1] : dir, local };
  }

  // ---------------------------------------------------------------- Dockerfile

  function steps(text) {
    const rows = [];
    let held = "";
    text.split("\n").forEach((line, index) => {
      if (/^\s*#/.test(line) || (!line.trim() && !held)) return;
      const more = /\\\s*$/.test(line);
      held += line.replace(/\\\s*$/, " ");
      if (more) return;
      const [, word, rest = ""] = /^\s*(\S+)\s*([\s\S]*)$/.exec(held);
      rows.push({ word: word.toUpperCase(), said: word, rest: rest.trim(), line: index + 1, text: held.trim().replace(/\s+/g, " ") });
      held = "";
    });
    return rows;
  }

  const listed = (text) => {
    if (!text.startsWith("[")) return null;
    try {
      const list = JSON.parse(text);
      return Array.isArray(list) && list.every((one) => typeof one === "string") ? list : null;
    } catch (error) {
      return null;
    }
  };

  // The instruction that a misspelt one is closest to.
  function near(word) {
    const far = (a, b) => {
      let row = Array.from({ length: b.length + 1 }, (none, i) => i);
      for (const [i, one] of [...a].entries()) row = [...b].reduce((list, two, j) => [...list, Math.min(list[j] + 1, row[j + 1] + 1, row[j] + (one === two ? 0 : 1))], [i + 1]);
      return row[b.length];
    };
    return KNOWN.find((one) => far(word, one) <= 2) || "";
  }

  const KNOWN = ["ADD", "ARG", "CMD", "COPY", "ENTRYPOINT", "ENV", "EXPOSE", "FROM", "HEALTHCHECK", "LABEL", "RUN", "USER", "VOLUME", "WORKDIR"];

  function build(sh, args, io) {
    const { m, world } = sh;
    const opts = options(args, "-t --tag -f --file");
    const [where] = opts.rest;
    if (!where) throw wrong("ERROR: docker: 'docker buildx build' requires 1 argument\n\nUsage:  docker buildx build [OPTIONS] PATH | URL | -\n\nRun 'docker buildx build --help' for more information");
    const context = sh.files.absolute(sh, where);
    if (!sh.files.has(context, "d")) throw wrong("ERROR: failed to build: unable to prepare context: path \"" + where + "\" not found");
    const file = opts.get("-f", "--file") || context + "/Dockerfile";
    if (!sh.files.has(sh.files.absolute(sh, file))) throw wrong("ERROR: failed to build: failed to solve: failed to read dockerfile: open Dockerfile: no such file or directory");
    const source = sh.files.read(sh, file);
    const rows = steps(source);
    const heavy = rows.filter((step) => ["COPY", "ADD", "RUN", "WORKDIR"].includes(step.word));
    const fails = (step, message) => {
      const at = source.split("\n");
      const from = Math.max(0, step.line - 3);
      return wrong((/^(?:COPY|ADD|RUN)$/.test(step.word) ? "------\n > [" + (rows.filter((one) => heavy.includes(one) && one.line <= step.line).length + 1) + "/" + (heavy.length + 1) + "] " + step.text + ":\n------\n" : "") + file.split("/").pop() + ":" + step.line + "\n--------------------\n" + at.slice(from, step.line + 2).map((line, i) => String(from + i + 1).padStart(4) + " | " + (from + i + 1 === step.line ? ">>> " : "    ") + line).join("\n") + "\n--------------------\nERROR: failed to build: failed to solve: " + message);
    };
    if (!rows.length) throw wrong("ERROR: failed to build: failed to solve: the Dockerfile cannot be empty");
    const odd = rows.find((step) => !KNOWN.includes(step.word));
    if (odd) throw fails(odd, "dockerfile parse error on line " + odd.line + ": unknown instruction: " + odd.said + (near(odd.word) ? " (did you mean " + near(odd.word) + "?)" : ""));
    if (rows[0].word !== "FROM" && rows[0].word !== "ARG") throw fails(rows[0], "no build stage in current context");

    // What .dockerignore keeps out.
    const ignored = sh.files.has(context + "/.dockerignore") ? sh.files.read(sh, context + "/.dockerignore").split("\n").map((line) => line.trim().replace(/^\/|\/$/g, "")).filter((line) => line && !line.startsWith("#")) : [];
    const kept = (path) => !ignored.some((one) => RHEL.glob(one.replace(/^\*\*\//, "")).test(path) || path.startsWith(one + "/") || RHEL.glob(one.replace(/^\*\*\//, "")).test(path.split("/").pop()));

    const old = state(m).images;
    const shown = [" => [internal] load build definition from Dockerfile"];
    let image = null;
    let files = null;
    let count = 1;
    for (const step of rows) {
      const { word, rest, text } = step;
      const fill = (value) => value.replace(/\$\{?(\w+)\}?/g, (whole, name) => (image && image.env[name] !== undefined ? image.env[name] : ""));
      if (word === "FROM") {
        const [name] = rest.split(/\s+/);
        let base = findImage(m, name);
        try {
          base = base || pull(m, name);
        } catch (error) {
          throw fails(step, name + ": failed to resolve source metadata for docker.io/library/" + full(name) + ": docker.io/library/" + full(name) + ": not found");
        }
        files = disk(world, base.root);
        image = { ...base, tags: [], env: { ...base.env }, ports: [...base.ports], steps: [...base.steps], base: base.id };
        shown.push(" => [internal] load metadata for docker.io/library/" + full(name), " => [internal] load .dockerignore", " => [1/" + (heavy.length + 1) + "] FROM docker.io/library/" + full(name));
        continue;
      }
      let size = 0;
      if (heavy.includes(step)) {
        count += 1;
        // The same step on the same base is taken from the last build.
        const same = old.some((one) => one.steps.length > image.steps.length && one.steps[one.steps.length - 1 - image.steps.length].key === step.text + JSON.stringify(image.steps.map((each) => each.key || each.text)) + (word === "COPY" ? stamp(sh, context, rest) : ""));
        step.key = step.text + JSON.stringify(image.steps.map((each) => each.key || each.text)) + (word === "COPY" ? stamp(sh, context, rest) : "");
        shown.push(" => " + (same ? "CACHED " : "") + "[" + count + "/" + (heavy.length + 1) + "] " + text);
      }
      if (word === "WORKDIR") {
        image.dir = files.absolute({ cwd: image.dir }, fill(rest));
        if (!files.has(image.dir)) files.put(image.dir, "", { type: "d" });
      } else if (word === "COPY" || word === "ADD") {
        const parts = (listed(rest) || rest.split(/\s+/)).filter((one) => !one.startsWith("--"));
        const to = fill(parts.pop() || "");
        if (!parts.length) throw fails(step, "dockerfile parse error on line " + step.line + ": " + word + " requires at least two arguments, but only one was provided. Destination could not be determined");
        const dir = files.absolute({ cwd: image.dir }, to);
        for (const one of parts) {
          const from = sh.files.absolute({ cwd: context }, one);
          const node = (from === context || from.startsWith(context + "/")) && sh.files.has(from) && kept(from.slice(context.length + 1) || ".") ? sh.files.get(sh, from) : null;
          if (!node) throw fails(step, "failed to compute cache key: failed to calculate checksum of ref " + world.hex(8) + "::" + world.hex(12) + ": \"/" + one.replace(/^\.?\//, "").replace(/\/$/, "") + "\": not found");
          if (node.type === "d") {
            sh.files.walk(sh, from, (path, each) => {
              const name = path.slice(from.length + 1);
              if (name && !kept(path.slice(context.length + 1))) return false;
              files.put(dir + (name ? "/" + name : ""), each.data || "", { type: each.type, mode: each.mode });
              size += each.type === "f" ? each.size : 0;
              return true;
            });
          } else {
            const isDir = /\/$/.test(to) || to === "." || files.has(dir, "d") || parts.length > 1;
            files.put(isDir ? dir + "/" + one.split("/").pop() : dir, node.data, { mode: node.mode });
            size += node.size;
          }
        }
      } else if (word === "RUN") {
        const command = listed(rest) ? words(listed(rest)) : rest;
        const was = files.has("/etc/passwd") ? files.text("/etc/passwd") : "";
        let did;
        if (/^pip3? install\b/.test(command)) {
          const box = inside(m, files, { id: world.hex(12), env: image.env, dir: image.dir, user: image.user });
          const inner = new RHEL.Shell(box.box, box.account, { login: true });
          inner.cwd = image.dir;
          did = { status: 0, err: "" };
          try {
            did.status = RHEL.commands.get("pip3").run(inner, command.split(/\s+/).slice(1).filter((one) => one !== "--no-cache-dir"), { in: "", out() {}, err(more) { did.err += more; } });
          } catch (error) {
            if (!(error instanceof Fail)) throw error;
            did = { status: 1, err: error.message + "\n" };
          }
          size = 14000000;
        } else did = runIn(inside(m, files, { id: world.hex(12), env: image.env, dir: image.dir, user: image.user }), command);
        void was;
        if (did.status) {
          if (did.err || did.out) io.err((did.err || did.out).replace(/^(?=.)/gm, "0.214 "));
          throw fails(step, "process \"/bin/sh -c " + command + "\" did not complete successfully: exit code: " + did.status);
        }
      } else if (word === "ENV" || word === "LABEL" || word === "ARG") {
        const pairs = /^\w[\w.-]*=/.test(rest) ? [...rest.matchAll(/([\w.-]+)=("(?:[^"\\]|\\.)*"|'[^']*'|\S*)/g)].map(([, name, value]) => [name, value.replace(/^["']|["']$/g, "")]) : [[rest.split(/\s+/)[0], rest.replace(/^\S+\s*/, "")]];
        if (word !== "LABEL") for (const [name, value] of pairs) if (value || word === "ENV") image.env[name] = fill(value);
      } else if (word === "USER") image.user = fill(rest);
      else if (word === "EXPOSE") image.ports.push(...rest.split(/\s+/).map((one) => (one.includes("/") ? one : one + "/tcp")));
      else if (word === "CMD") image.cmd = listed(rest) || ["/bin/sh", "-c", rest];
      else if (word === "ENTRYPOINT") [image.entry, image.cmd] = [listed(rest) || ["/bin/sh", "-c", rest], null];
      image.steps = [{ text: word === "RUN" ? "RUN /bin/sh -c " + rest + " # buildkit" : word === "COPY" ? text + " # buildkit" : word === "CMD" || word === "ENTRYPOINT" ? word + " [" + (word === "CMD" ? image.cmd : image.entry).map((one) => JSON.stringify(one)).join(" ") + "]" : word === "EXPOSE" ? "EXPOSE " + rest.split(/\s+/).map((one) => (one.includes("/") ? one : one + "/tcp")).join(" ") : word === "WORKDIR" ? "WORKDIR " + image.dir : text, size: size / 1e6, key: step.key }, ...image.steps];
      image.size += size / 1e6;
    }
    image.root = rootOf(files);
    image.id = world.hex(64);
    image.made = world.now;
    for (const tag of opts.all["-t"] || opts.all["--tag"] || []) {
      for (const one of old) one.tags = one.tags.filter((each) => each !== full(tag));
      image.tags.push(full(tag));
    }
    old.push(image);
    shown.push(" => exporting to image", " => => exporting layers", " => => writing image sha256:" + image.id, ...image.tags.map((tag) => " => => naming to docker.io/library/" + tag.replace(/:latest$/, "")));
    if (!opts.has("-q", "--quiet")) io.err("[+] Building 1.4s (" + (heavy.length + 5) + "/" + (heavy.length + 5) + ") FINISHED\n" + shown.join("\n") + "\n");
    else io.out("sha256:" + image.id + "\n");
    return 0;
  }

  // Changes when a file that's copied does.
  function stamp(sh, context, rest) {
    let all = "";
    for (const one of rest.split(/\s+/).slice(0, -1)) {
      const from = sh.files.absolute({ cwd: context }, one);
      if (sh.files.has(from)) sh.files.walk(sh, from, (path, node) => { all += path + ":" + node.mode + ":" + (node.data || ""); return true; });
    }
    let print = 7;
    for (let i = 0; i < all.length; i += 1) print = (print * 31 + all.charCodeAt(i)) % 4294967296;
    return String(print);
  }

  // ---------------------------------------------------------------- Containers

  const NAMES = [["brave", "calm", "eager", "keen", "quiet"], ["curie", "hopper", "lovelace", "turing", "wozniak"]];
  const findBox = (m, name) => {
    const { containers } = state(m);
    return containers.find((one) => one.name === name) || containers.find((one) => /^[0-9a-f]+$/.test(name) && one.id.startsWith(name));
  };
  const needBox = (m, name) => {
    const found = findBox(m, name);
    if (!found) throw daemon("No such container: " + name);
    return found;
  };

  const ago = (ms) => {
    const seconds = Math.floor(ms / 1000);
    if (seconds < 1) return "Less than a second";
    if (seconds < 60) return seconds + (seconds === 1 ? " second" : " seconds");
    const minutes = Math.round(seconds / 60);
    if (minutes < 2) return "About a minute";
    if (minutes < 60) return minutes + " minutes";
    const hours = Math.round(minutes / 60);
    return hours < 2 ? "About an hour" : hours < 48 ? hours + " hours" : Math.round(hours / 24) + " days";
  };

  function start(m, box) {
    for (const { host } of box.publish) if (m.listening.has(host)) {
      box.status = "Created";
      throw wrong("docker: Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint " + box.name + " (" + box.id + "): Bind for 0.0.0.0:" + host + " failed: port is already allocated\n\nRun 'docker run --help' for more information", 125);
    }
    Object.assign(box, { up: true, since: m.world.now, code: 0 });
    for (const { host } of box.publish) m.listening.set(host, "docker-proxy");
  }
  function stop(m, box, code) {
    if (!box.up) return;
    Object.assign(box, { up: false, ended: m.world.now, code });
    for (const { host } of box.publish) m.listening.delete(host);
  }

  function* run(sh, args, io) {
    const { m, world } = sh;
    // Everything after the image's name is the command.
    const takes = ["-p", "--publish", "--name", "-e", "--env", "-v", "--volume", "-w", "--workdir", "-u", "--user", "--network", "--env-file", "--restart", "--entrypoint", "--memory", "-m", "--cpus"];
    let at = 0;
    while (at < args.length && args[at].startsWith("-")) at += takes.includes(args[at]) ? 2 : 1;
    const opts = options(args.slice(0, at), takes.join(" "));
    const [name, ...command] = args.slice(at);
    if (!name) throw wrong("docker: 'docker run' requires at least 1 argument\n\nUsage:  docker run [OPTIONS] IMAGE [COMMAND] [ARG...]\n\nSee 'docker run --help' for more information", 125);
    let image = findImage(m, name);
    if (!image) {
      io.err("Unable to find image '" + full(name) + "' locally\n");
      try {
        image = pull(m, name);
        io.err(full(name).split(":")[1] + ": Pulling from library/" + name.split(":")[0] + "\nStatus: Downloaded newer image for " + full(name) + "\n");
      } catch (error) {
        throw wrong("docker: Error response from daemon: pull access denied for " + name.split(":")[0] + ", repository does not exist or may require 'docker login': denied: requested access to the resource is denied\n\nRun 'docker run --help' for more information", 125);
      }
    }
    const { containers } = state(m);
    const label = opts.get("--name") || NAMES.map((list) => list[Math.floor(world.random() * list.length)]).join("_");
    const taken = containers.find((one) => one.name === label);
    if (taken) throw wrong("docker: Error response from daemon: Conflict. The container name \"/" + label + "\" is already in use by container \"" + taken.id + "\". You have to remove (or rename) that container to be able to reuse that name.\n\nRun 'docker run --help' for more information", 125);
    const env = { ...image.env };
    for (const pair of [...(opts.all["-e"] || []), ...(opts.all["--env"] || [])]) { const [key, ...rest] = pair.split("="); env[key] = rest.length ? rest.join("=") : sh.vars.get(key) || ""; }
    for (const path of opts.all["--env-file"] || []) for (const line of sh.files.read(sh, path).split("\n")) if (/^\w+=/.test(line)) env[line.split("=")[0]] = line.replace(/^\w+=/, "");
    const publish = [...(opts.all["-p"] || []), ...(opts.all["--publish"] || [])].map((text) => {
      const [, host, inner] = /^(?:\d+(?:\.\d+){3}:)?(?:(\d+):)?(\d+)(?:\/tcp)?$/.exec(text) || [];
      if (!inner) throw wrong("docker: invalid containerPort: " + text + "\n\nRun 'docker run --help' for more information", 125);
      return { host: Number(host || 32768 + containers.length), inner: Number(inner) };
    });
    const box = { id: world.hex(64), name: label, image, tag: findImage(m, name) === image && !/^[0-9a-f]{12,}$/.test(name) ? name : image.id.slice(0, 12), files: disk(world, image.root), env, dir: opts.get("-w", "--workdir") || image.dir, user: opts.get("-u", "--user") || image.user, publish, made: world.now, up: false, logs: "", gone: opts.has("--rm") };
    const entry = opts.get("--entrypoint") ? [opts.get("--entrypoint")] : image.entry || [];
    box.command = [...entry, ...(command.length ? command : image.cmd || [])];
    for (const text of [...(opts.all["-v"] || []), ...(opts.all["--volume"] || [])]) {
      const [from, to, how = "rw"] = text.split(":");
      const path = sh.files.absolute(sh, from);
      if (!from.startsWith("/") && !from.startsWith(".")) throw wrong("This simulator can only share a directory. Start it with / or ./", 125);
      if (!sh.files.has(path)) sh.files.make(ROOT, path, "d");
      if (!box.files.has(to)) box.files.put(to, "", { type: "d" });
      box.files.mounts.push({ path: to, volume: new Volume("bind", { root: sh.files.get(ROOT, path), readonly: how === "ro" }), source: path, options: how });
    }
    containers.push(box);
    try {
      start(m, box);
    } catch (error) {
      if (opts.has("-d", "--detach")) io.out(box.id + "\n");
      throw error;
    }
    const site = serves(box.command, box.dir);
    if (site) box.site = { ...site, dir: box.files.absolute({ cwd: box.dir }, site.dir) };
    const quiet = opts.has("-d", "--detach");
    if (site || /^(?:sleep|tail)$/.test(box.command[0])) {
      if (site && !opts.has("-d", "--detach")) {
        world.note("That container is a web server, so it keeps running and holds the terminal. Press Ctrl+C to stop it, or use -d to run it in the background.");
        yield { ask: "" };
        stop(m, box, 0);
        if (box.gone) containers.splice(containers.indexOf(box), 1);
        return 0;
      }
      if (quiet) io.out(box.id + "\n");
      return 0;
    }
    const interactive = opts.has("-t", "--tty") && /(?:^|\/)(?:ba)?sh$/.test(box.command[0]) && box.command.length === 1;
    if (interactive && !quiet) {
      yield* talk(sh, box, io);
      stop(m, box, 0);
    } else {
      const did = box.command.length ? perform(m, box, box.command) : { status: 0, out: "", err: "" };
      box.logs = did.err + did.out;
      stop(m, box, did.status);
      if (quiet) io.out(box.id + "\n");
      else {
        io.err(did.err);
        io.out(did.out);
      }
      if (box.gone) containers.splice(containers.indexOf(box), 1);
      return quiet ? 0 : did.status;
    }
    if (box.gone) containers.splice(containers.indexOf(box), 1);
    return 0;
  }

  // Runs a command to its end in a container, as `docker exec` does.
  function perform(m, box, command) {
    const where = inside(m, box.files, box);
    const text = /(?:^|\/)(?:ba)?sh$/.test(command[0]) && command[1] === "-c" ? command[2] : words(command);
    const first = text.trim().split(/\s+/)[0];
    if (/^python3 (?:-V|--version)$/.test(text.trim()) && box.env.PYTHON_VERSION) return { status: 0, out: "Python " + box.env.PYTHON_VERSION + "\n", err: "" };
    if (!RHEL.commands.has(first.split("/").pop()) && !box.files.has(first.includes("/") ? first : "/usr/local/bin/" + first)) return { status: 127, out: "", err: 'docker: Error response from daemon: failed to create task for container: failed to create shim task: OCI runtime create failed: runc create failed: unable to start container process: error during container init: exec: "' + first + '": executable file not found in $PATH\n\nRun \'docker run --help\' for more information\n' };
    return runIn(where, text);
  }

  // A shell inside a container.
  function* talk(sh, box, io) {
    const { box: inner, account, env, dir } = inside(sh.m, box.files, box);
    const shell = new RHEL.Shell(inner, account, { login: true });
    for (const [key, value] of Object.entries(env)) shell.set(key, value, true);
    shell.cwd = dir;
    for (;;) {
      const line = yield { ask: (account.uid ? "$ " : "# ") };
      if (line === null) continue;
      if (line === "^D" || /^\s*exit\b/.test(line)) return;
      const did = RHEL.quiet(inner, account, line.replace(/^\s*cd\s+(\S+)\s*$/, "cd $1 && pwd > /tmp/.at"), { cwd: shell.cwd, env });
      if (box.files.has("/tmp/.at")) {
        shell.cwd = box.files.text("/tmp/.at").trim();
        box.files.remove(ROOT, "/tmp/.at");
      }
      io.err(did.err);
      io.out(did.out);
    }
  }

  // ---------------------------------------------------------------- The other commands

  // Docker's tables: columns are at least 10 wide, with 3 spaces between them.
  function rowsOf(head, rows) {
    const all = [head, ...rows];
    const wide = head.map((name, i) => Math.max(10, ...all.map((row) => row[i].length + 3)));
    return all.map((row) => row.map((cell, i) => (i === row.length - 1 ? cell : cell.padEnd(wide[i]))).join("").trimEnd() + "\n").join("");
  }
  const mb = (size) => (size < 0.001 ? "0B" : size < 1 ? (size * 1000).toFixed(size < 0.01 ? 2 : 1).replace(/\.0+$/, "") + "kB" : (size < 100 ? size.toFixed(size < 10 ? 2 : 1) : Math.round(size)) + "MB");

  const COMMANDS = {
    build,
    run,
    pull(sh, args, io) {
      const name = options(args).rest[0];
      if (!name) throw wrong("docker: 'docker pull' requires 1 argument\n\nUsage:  docker pull [OPTIONS] NAME[:TAG|@DIGEST]\n\nRun 'docker pull --help' for more information");
      const have = findImage(sh.m, name);
      if (have) io.out(full(name).split(":")[1] + ": Pulling from library/" + name.split(":")[0] + "\nDigest: sha256:" + sh.world.hex(64) + "\nStatus: Image is up to date for " + full(name) + "\ndocker.io/library/" + full(name) + "\n");
      else pull(sh.m, name, io);
      return 0;
    },
    images(sh, args, io) {
      const opts = options(args, "--format");
      const list = [...state(sh.m).images].sort((a, b) => b.made - a.made).filter((one) => (one.tags.length || opts.has("-a", "--all")) && (!opts.rest[0] || one.tags.some((tag) => tag === full(opts.rest[0]) || tag.split(":")[0] === opts.rest[0])));
      const rows = list.flatMap((one) => (one.tags.length ? one.tags : ["<untagged>"]).map((tag) => [tag, one.id.slice(0, 12), mb(one.size).padStart(10), "0B".padStart(12), state(sh.m).containers.some((box) => box.image === one) ? "  U" : ""]));
      io.out(opts.has("-q", "--quiet") ? rows.map((row) => row[1] + "\n").join("") : rowsOf(["IMAGE", "ID", "DISK USAGE", "CONTENT SIZE", "EXTRA"], rows));
      return 0;
    },
    ps(sh, args, io) {
      const opts = options(args, "--format -f --filter");
      const wanted = /^name=(.*)$/.exec(opts.get("-f", "--filter") || "");
      const list = [...state(sh.m).containers].reverse().filter((one) => (one.up || opts.has("-a", "--all")) && (!wanted || one.name.includes(wanted[1])));
      const ports = (one) => (one.up ? [...one.publish.map(({ host, inner }) => "0.0.0.0:" + host + "->" + inner + "/tcp, [::]:" + host + "->" + inner + "/tcp"), ...one.image.ports.filter((port) => !one.publish.some(({ inner }) => inner + "/tcp" === port))].join(", ") : "");
      const said = (one) => { const text = '"' + one.command.join(" "); return text.length > 20 ? text.slice(0, 20) + '…"' : text + '"'; };
      const rows = list.map((one) => [one.id.slice(0, 12), one.tag, said(one), ago(sh.world.now - one.made) + " ago", one.up ? "Up " + ago(sh.world.now - one.since) : "Exited (" + one.code + ") " + ago(sh.world.now - one.ended) + " ago", ports(one), one.name]);
      io.out(opts.has("-q", "--quiet") ? rows.map((row) => row[0] + "\n").join("") : opts.get("--format") ? list.map((one, i) => opts.get("--format").replace(/\{\{\s*\.(\w+)\s*\}\}/g, (whole, key) => ({ ID: rows[i][0], Image: rows[i][1], Status: rows[i][4], Ports: rows[i][5], Names: rows[i][6] })[key] ?? whole) + "\n").join("") : rowsOf(["CONTAINER ID", "IMAGE", "COMMAND", "CREATED", "STATUS", "PORTS", "NAMES"], rows));
      return 0;
    },
    stop(sh, args, io) {
      for (const name of options(args, "-t --time").rest) {
        const box = needBox(sh.m, name);
        stop(sh.m, box, box.site ? 137 : 137);
        if (box.gone) state(sh.m).containers.splice(state(sh.m).containers.indexOf(box), 1);
        io.out(name + "\n");
      }
      return 0;
    },
    start(sh, args, io) {
      for (const name of options(args).rest) {
        const box = needBox(sh.m, name);
        if (!box.up) start(sh.m, box);
        if (!box.site && !/^(?:sleep|tail)$/.test(box.command[0])) { const did = perform(sh.m, box, box.command); box.logs += did.err + did.out; stop(sh.m, box, did.status); }
        io.out(name + "\n");
      }
      return 0;
    },
    rm(sh, args, io) {
      const opts = options(args);
      const { containers } = state(sh.m);
      for (const name of opts.rest) {
        const box = needBox(sh.m, name);
        if (box.up && !opts.has("-f", "--force")) throw daemon("cannot remove container \"" + name + "\": container is running: stop the container before removing or force remove");
        stop(sh.m, box, 137);
        containers.splice(containers.indexOf(box), 1);
        io.out(name + "\n");
      }
      return 0;
    },
    rmi(sh, args, io) {
      const opts = options(args);
      const { images, containers } = state(sh.m);
      for (const name of opts.rest) {
        const image = findImage(sh.m, name);
        if (!image) throw daemon("No such image: " + full(name));
        const user = containers.find((one) => one.image === image);
        if (user && (user.up || !opts.has("-f", "--force"))) throw daemon("conflict: unable to " + (user.up && opts.has("-f", "--force") ? "delete " + image.id.slice(0, 12) + " (cannot be forced)" : "remove repository reference \"" + name + "\" (must force)") + " - container " + user.id.slice(0, 12) + " is using its referenced image " + image.id.slice(0, 12));
        const tag = image.tags.includes(full(name)) ? full(name) : "";
        image.tags = tag ? image.tags.filter((one) => one !== tag) : [];
        if (tag) io.out("Untagged: " + tag + "\n");
        if (!image.tags.length) {
          images.splice(images.indexOf(image), 1);
          io.out("Deleted: sha256:" + image.id + "\n");
        }
      }
      return 0;
    },
    logs(sh, args, io) {
      io.out(needBox(sh.m, options(args, "-n --tail").rest[0] || "").logs);
      return 0;
    },
    * exec(sh, args, io) {
      let at = 0;
      while (at < args.length && args[at].startsWith("-")) at += /^(?:-u|--user|-w|--workdir|-e|--env)$/.test(args[at]) ? 2 : 1;
      const opts = options(args.slice(0, at), "-u --user -w --workdir -e --env");
      const [name, ...command] = args.slice(at);
      if (!command.length) throw wrong("docker: 'docker exec' requires at least 2 arguments\n\nUsage:  docker exec [OPTIONS] CONTAINER COMMAND [ARG...]\n\nSee 'docker exec --help' for more information");
      const box = needBox(sh.m, name);
      if (!box.up) throw daemon("container " + box.id + " is not running");
      const as = { ...box, files: box.files, user: opts.get("-u", "--user") || box.user, dir: opts.get("-w", "--workdir") || box.dir };
      if (opts.has("-t", "--tty") && /(?:^|\/)(?:ba)?sh$/.test(command[0]) && command.length === 1) {
        yield* talk(sh, as, io);
        return 0;
      }
      const did = perform(sh.m, as, command);
      if (did.status === 127) throw wrong('OCI runtime exec failed: exec failed: unable to start container process: exec: "' + command[0] + '": executable file not found in $PATH', 127);
      io.err(did.err);
      io.out(did.out);
      return did.status;
    },
    history(sh, args, io) {
      const name = options(args).rest[0] || "";
      const image = findImage(sh.m, name);
      if (!image) throw daemon("No such image: " + full(name));
      io.out(rowsOf(["IMAGE", "CREATED", "CREATED BY", "SIZE", "COMMENT"], image.steps.map((step, i) => [i ? "<missing>" : image.id.slice(0, 12), ago(sh.world.now - image.made) + " ago", step.text.length > 45 ? step.text.slice(0, 44) + "…" : step.text, mb(step.size), "buildkit.dockerfile.v0"])));
      return 0;
    },
    inspect(sh, args, io) {
      const name = options(args, "-f --format").rest[0] || "";
      const box = findBox(sh.m, name);
      const image = !box && findImage(sh.m, name);
      if (!box && !image) {
        io.out("[]\n");
        throw wrong("error: no such object: " + name);
      }
      const settings = (one) => ({ Env: Object.entries(one.env).map(([key, value]) => key + "=" + value), WorkingDir: one.dir === "/" ? "" : one.dir, User: one.user });
      io.out(JSON.stringify([box ? { Id: box.id, Name: "/" + box.name, State: { Status: box.up ? "running" : "exited", Running: box.up, ExitCode: box.code }, Image: "sha256:" + box.image.id, Config: { ...settings(box), Cmd: box.command, Image: box.tag }, NetworkSettings: { Ports: Object.fromEntries(box.publish.map(({ host, inner }) => [inner + "/tcp", [{ HostIp: "0.0.0.0", HostPort: String(host) }]])) } } : { Id: "sha256:" + image.id, RepoTags: image.tags, Config: { ...settings(image), Cmd: image.cmd, Entrypoint: image.entry, ExposedPorts: Object.fromEntries(image.ports.map((port) => [port, {}])) }, Os: "linux" }], null, 4) + "\n");
      return 0;
    },
    tag(sh, args) {
      const [from, to] = args;
      if (!to) throw wrong("docker: 'docker tag' requires 2 arguments\n\nUsage:  docker tag SOURCE_IMAGE[:TAG] TARGET_IMAGE[:TAG]\n\nRun 'docker tag --help' for more information");
      const image = findImage(sh.m, from || "");
      if (!image) throw daemon("No such image: " + full(from || ""));
      for (const one of state(sh.m).images) one.tags = one.tags.filter((tag) => tag !== full(to));
      image.tags.push(full(to));
      return 0;
    },
  };

  RHEL.package({ name: "docker-ce-cli", evr: "1:29.10.2-1.el10", arch: "x86_64", repo: "docker-ce-stable", download: 8600, size: 34000, summary: "The open-source application container engine", needs: [], wants: [] });
  add("docker", function* (sh, args, io) {
    let [what, ...rest] = args;
    if (what === "--version" || what === "-v") {
      io.out("Docker version 29.10.2, build 57d3ebd\n");
      return 0;
    }
    if (what === "image" && rest[0] === "ls") [what, ...rest] = ["images", ...rest.slice(1)];
    else if (what === "container" && rest[0] === "ls") [what, ...rest] = ["ps", ...rest.slice(1)];
    else if (what === "image" || what === "container") [what, ...rest] = [what === "image" && rest[0] === "rm" ? "rmi" : rest[0], ...rest.slice(1)];
    if (!COMMANDS[what]) {
      sh.world.note("This simulator knows: docker " + Object.keys(COMMANDS).join(", ") + ".");
      throw wrong("docker: unknown command: docker " + (what || "") + "\n\nRun 'docker --help' for more information");
    }
    const did = COMMANDS[what](sh, rest, io);
    return did && typeof did.next === "function" ? yield* did : did;
  }, { pkg: "docker-ce-cli", bare: true });

  // A page from a container's web server, for whoever connects to a port it's published on.
  RHEL.dockerSite = function (m, port, path) {
    const box = state(m).containers.find((one) => one.up && one.publish.some(({ host }) => host === port));
    if (!box) return null;
    const { inner } = box.publish.find(({ host }) => host === port);
    if (!box.site || box.site.port !== inner || box.site.local) return { reset: true };
    const [route] = path.split("?");
    let at = (box.site.dir === "/" ? "" : box.site.dir) + decodeURIComponent(route);
    if (box.files.has(at, "d")) at = at.replace(/\/$/, "") + "/index.html";
    const found = box.files.has(at);
    const status = found ? 200 : 404;
    const when = new Date(m.world.now).toISOString();
    box.logs += "192.168.65.1 - - [" + when.slice(8, 10) + "/" + new Date(m.world.now).toLocaleString("en-GB", { month: "short", timeZone: "UTC" }) + "/" + when.slice(0, 4) + " " + when.slice(11, 19) + '] ' + (found ? "" : 'code 404, message File not found\n192.168.65.1 - - [' + when.slice(8, 10) + "/" + new Date(m.world.now).toLocaleString("en-GB", { month: "short", timeZone: "UTC" }) + "/" + when.slice(0, 4) + " " + when.slice(11, 19) + '] ') + '"GET ' + path + ' HTTP/1.1" ' + status + " -\n";
    return { status, headers: { Server: "SimpleHTTP/0.6 Python/3.14.11", "Content-Type": found ? (/\.html$/.test(at) ? "text/html" : /\.json$/.test(at) ? "application/json" : "text/plain") : "text/html;charset=utf-8" }, body: found ? box.files.text(at) : '<!DOCTYPE HTML>\n<html lang="en">\n    <head>\n        <meta charset="utf-8">\n        <title>Error response</title>\n    </head>\n    <body>\n        <h1>Error response</h1>\n        <p>Error code: 404</p>\n        <p>Message: File not found.</p>\n        <p>Error code explanation: 404 - Nothing matches the given URI.</p>\n    </body>\n</html>\n' };
  };
})(typeof globalThis === "undefined" ? window : globalThis);
