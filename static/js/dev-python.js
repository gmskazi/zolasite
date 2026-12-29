// Real Python for the CCNA Automation labs. This is CPython, built for browsers by the Pyodide project, with the
// real requests library and Cisco's own Meraki and Webex ones. Only the network is simulated: a socket opened
// here ends at RHEL.dial() in dev-web.js, so nothing a script sends leaves the page.
//
//   await RHEL.python.load();               // several megabytes, so a lab asks before it does this
//   python3 devices.py                      // then it's an ordinary command in the practice terminal
//
// A script sees the files under its home directory, /tmp and where it's run from. What it changes is copied back
// when it ends. One that runs for too long is stopped, because it would freeze the page.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, add } = RHEL;
  const SECONDS = 5;

  const BOOT = String.raw`
import builtins, code, io, json, linecache, os, runpy, socket, ssl, sys, time, traceback, types
import _lab

SITE = "/usr/local/lib/python3.14/site-packages"
LIBRARY = [path for path in sys.path if path] + [SITE]
sys.dont_write_bytecode = True
# Libraries take another path in a browser, and here the network is the one below.
sys.platform = "linux"
real_import_time = time.monotonic

# ---- The network

names = {}

def getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    host = host.decode() if isinstance(host, bytes) else host
    address = _lab.lookup(host)
    if not address:
        raise socket.gaierror(-2, "Name or service not known")
    names[address] = host
    return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, int(port or 0)))]

class Wire:
    """A socket to a simulated server. It understands HTTP, and nothing else."""

    def __init__(self, family=2, type=1, proto=0, fileno=None):
        self.family, self.type, self.proto = family, type, proto
        self.timeout, self.sent, self.inbox, self.tls = None, b"", io.BytesIO(), False
        self.host = self.port = None

    def settimeout(self, seconds): self.timeout = seconds
    def gettimeout(self): return self.timeout
    def setblocking(self, flag): self.timeout = None if flag else 0
    def setsockopt(self, *rest): pass
    def getsockopt(self, *rest): return 0
    def bind(self, address): raise PermissionError(13, "The practice servers can't listen from Python")
    def fileno(self): return -1
    def close(self): pass
    def shutdown(self, how): pass
    def detach(self): return -1
    def getpeername(self): return (self.host, self.port)
    def getsockname(self): return ("192.168.50.10", 41022)
    def __enter__(self): return self
    def __exit__(self, *rest): self.close()

    def connect(self, address):
        host, port = address[0], int(address[1])
        if not host.replace(".", "").isdigit():
            host = getaddrinfo(host, port)[0][4][0]
        why = _lab.dial(names.get(host, host), port)
        if why == "timeout":
            raise TimeoutError("timed out") if self.timeout else TimeoutError(110, "Connection timed out")
        if why == "refused":
            raise ConnectionRefusedError(111, "Connection refused")
        if why:
            raise OSError(113, "No route to host")
        self.host, self.port = names.get(host, host), port

    def connect_ex(self, address):
        try:
            self.connect(address)
        except OSError as error:
            return error.errno or 11
        return 0

    def sendall(self, data, flags=0): self.sent += bytes(data)
    def send(self, data, flags=0):
        self.sendall(data)
        return len(data)

    def answer(self):
        head, gap, body = self.sent.partition(b"\r\n\r\n")
        if not gap:
            return
        self.sent = b""
        first, *lines = head.decode("latin-1").split("\r\n")
        method, path, version = first.split(" ", 2)
        headers = [line.split(": ", 1) for line in lines]
        if any(name.lower() == "transfer-encoding" for name, value in headers):
            parts, rest = b"", body
            while rest:
                size, more = rest.split(b"\r\n", 1)
                size = int(size, 16)
                parts, rest = parts + more[:size], more[size + 2:]
                if not size:
                    break
            body = parts
        got = json.loads(_lab.send(self.host, self.port, self.tls, method, path, json.dumps(headers), body.decode("utf-8", "replace")))
        data = got["body"].encode()
        heads = [pair for pair in got["headers"] if pair[0].lower() not in ("content-length", "connection")]
        heads += [["Content-Length", str(len(data))], ["Connection", "close"]]
        text = "HTTP/1.1 %d %s\r\n" % (got["status"], got["name"]) + "".join("%s: %s\r\n" % tuple(pair) for pair in heads) + "\r\n"
        self.inbox = io.BytesIO(text.encode("latin-1") + (b"" if method == "HEAD" else data))

    def recv(self, size, flags=0):
        self.answer()
        return self.inbox.read(size)

    def recv_into(self, buffer, size=0, flags=0):
        data = self.recv(size or len(buffer))
        buffer[:len(data)] = data
        return len(data)

    def makefile(self, mode="r", buffering=None, **more):
        self.answer()
        return self.inbox if "b" in mode else io.TextIOWrapper(self.inbox, **more)

    # What a TLS socket has as well.
    def version(self): return "TLSv1.3"
    def cipher(self): return ("TLS_AES_256_GCM_SHA384", "TLSv1.3", 256)
    def selected_alpn_protocol(self): return None
    def getpeercert(self, binary_form=False):
        return b"" if binary_form else {"subject": ((("commonName", self.host),),), "subjectAltName": (("DNS", self.host),)}
    def unwrap(self): return self

def wrap_socket(self, sock, server_side=False, do_handshake_on_connect=True, suppress_ragged_eofs=True, server_hostname=None, session=None):
    problem = _lab.certificate(sock.host, sock.port)
    if problem == "none":
        raise ssl.SSLError(1, "[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1081)")
    if problem and self.verify_mode != ssl.CERT_NONE:
        raise ssl.SSLCertVerificationError(1, "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: " + problem + " (_ssl.c:1081)")
    sock.tls = True
    return sock

socket.socket, socket.getaddrinfo = Wire, getaddrinfo
socket.gethostbyname = lambda host: getaddrinfo(host, 0)[0][4][0]
ssl.SSLContext.wrap_socket = wrap_socket
# This build of the ssl module leaves out a setting that urllib3 reads.
ssl.SSLContext.hostname_checks_common_name = True

# ---- Time. Waiting would freeze the page, so a wait only moves the lab's own clock.

def sleep(seconds):
    _lab.sleep(float(seconds))

time.sleep = sleep

# ---- Stopping a script that never ends

class TooLong(BaseException):
    pass

deadline = [0]

def watch(*rest):
    if deadline[0] and real_import_time() > deadline[0]:
        deadline[0] = 0
        raise TooLong

monitor = sys.monitoring
monitor.use_tool_id(4, "lab")
monitor.register_callback(4, monitor.events.JUMP, watch)
monitor.register_callback(4, monitor.events.PY_START, watch)

# ---- Running

class Out(io.TextIOBase):
    encoding, errors = "utf-8", "strict"

    def __init__(self, kind):
        self.kind = kind

    def writable(self): return True

    def write(self, text):
        if not isinstance(text, str):
            raise TypeError("write() argument must be str, not " + type(text).__name__)
        _lab.print(self.kind, text)
        return len(text)

class Asked(io.StringIO):
    """What's piped to the script. Nobody can answer a question from input() while it runs."""

def ask(prompt=""):
    sys.stdout.write(str(prompt))
    line = sys.stdin.readline()
    if not line:
        raise EOFError("EOF when reading a line")
    return line.rstrip("\n")

builtins.input = ask

def begin(argv, env, cwd, stdin, first):
    os.environ.clear()
    os.environ.update(env)
    os.chdir(cwd)
    sys.argv = list(argv)
    sys.path[:] = [first] + LIBRARY
    sys.stdin, sys.stdout, sys.stderr = Asked(stdin), Out("out"), Out("err")
    linecache.clearcache()
    for name, module in list(sys.modules.items()):
        where = getattr(module, "__file__", None) or ""
        if where.startswith(("/home/", "/root/", "/tmp/")) or where.startswith(cwd.rstrip("/") + "/"):
            del sys.modules[name]
    # One script's settings aren't there for the next.
    for name in ("logging", "warnings"):
        if name in sys.modules:
            reset(name)

def reset(name):
    if name == "warnings":
        import warnings
        warnings.resetwarnings()
        for kind in (DeprecationWarning, PendingDeprecationWarning, ImportWarning, ResourceWarning):
            warnings.simplefilter("ignore", kind, append=True)
        for module in list(sys.modules.values()):
            getattr(module, "__dict__", {}).pop("__warningregistry__", None)
    else:
        import logging
        for handler in list(logging.root.handlers):
            logging.root.removeHandler(handler)
        logging.root.setLevel(logging.WARNING)

def report(error):
    trace = error.__traceback__
    while trace and trace.tb_frame.f_code.co_filename in ("<lab>", "<frozen runpy>"):
        trace = trace.tb_next
    sys.stderr.write("".join(traceback.format_exception(type(error), error, trace)))

def guarded(work, seconds):
    deadline[0] = real_import_time() + seconds
    monitor.set_events(4, monitor.events.JUMP | monitor.events.PY_START)
    try:
        work()
        return 0
    except SystemExit as error:
        if error.code is None or isinstance(error.code, int):
            return error.code or 0
        sys.stderr.write(str(error.code) + "\n")
        return 1
    except TooLong:
        _lab.stopped()
        return 130
    except BaseException as error:
        deadline[0] = 0
        report(error)
        return 1
    finally:
        deadline[0] = 0
        monitor.set_events(4, 0)

def run(how, what, args, env, cwd, stdin, seconds):
    args, env = json.loads(args), json.loads(env)
    if how == "module":
        begin([what, *args], env, cwd, stdin, cwd)
        return guarded(lambda: runpy._run_module_as_main(what), seconds)
    begin([what if how == "file" else "-c", *args], env, cwd, stdin, os.path.dirname(os.path.join(cwd, what)) if how == "file" else "")
    main = types.ModuleType("__main__")
    sys.modules["__main__"] = main

    def work():
        if how == "file":
            main.__file__ = what
            with open(what, encoding="utf-8") as script:
                source = script.read()
        else:
            source = what
        exec(compile(source, what if how == "file" else "<string>", "exec"), main.__dict__)

    return guarded(work, seconds)

talk = [None]
ended = [False]

def talk_begin(env, cwd):
    begin([""], json.loads(env), cwd, "", "")
    main = types.ModuleType("__main__")
    sys.modules["__main__"] = main
    talk[0] = code.InteractiveConsole(main.__dict__, "<stdin>")

def talk_line(line, seconds):
    more = [False]

    def work():
        try:
            more[0] = talk[0].push(line)
        except SystemExit:
            ended[0] = True

    ended[0] = False
    guarded(work, seconds)
    return "end" if ended[0] or line.strip() in ("exit", "quit") else "more" if more[0] else ""
`;

  let py = null;
  let loading = null;
  let calls = null;
  let now = null;

  // ---------------------------------------------------------------- Loading

  // `base` is where the files are. `read` gets one of them as bytes, for the tests, which have no web server.
  function load(base = RHEL.python.path, read) {
    loading = loading || start(base, read).catch((error) => { loading = null; throw error; });
    return loading;
  }

  async function start(base, read = async (name) => new Uint8Array(await (await fetch(base + name)).arrayBuffer())) {
    const [{ loadPyodide }, packages] = await Promise.all([import(base + "pyodide.mjs"), read("packages.zip")]);
    const made = await loadPyodide({ indexURL: base, stdout() {}, stderr() {} });
    made.unpackArchive(packages, "zip", { extractDir: "/usr/local/lib/python3.14/site-packages" });
    made.registerJsModule("_lab", {
      lookup: (host) => RHEL.lookup(now.sh.m, host) || "",
      dial: (host, port) => RHEL.dial(now.sh.m, host, port).why || "",
      certificate: (host, port) => RHEL.certificate(now.sh.m, host, port),
      send: (host, port, tls, method, path, headers, body) => JSON.stringify(RHEL.send(now.sh.m, { host, port, tls, method, path, headers: JSON.parse(headers), body })),
      print: (kind, text) => now.io[kind](text),
      sleep: (seconds) => { now.sh.world.now += seconds * 1000; now.slept += seconds; },
      stopped: () => now.sh.world.note("The script ran for " + SECONDS + " seconds, so the simulator stopped it. Look for a loop that never ends."),
    });
    const space = made.globals.get("dict")();
    made.runPython(BOOT, { globals: space, filename: "<lab>" });
    calls = { run: space.get("run"), begin: space.get("talk_begin"), line: space.get("talk_line") };
    py = made;
  }

  // ---------------------------------------------------------------- Files

  const SKIP = /\/\.git(?:\/|$)/;

  // The directories a script can see, without any that are inside another.
  function shared(sh) {
    const all = [...new Set([sh.home || "/root", "/tmp", sh.cwd])].filter((dir) => dir !== "/" && sh.files.has(dir, "d"));
    return all.filter((dir) => !all.some((other) => other !== dir && dir.startsWith(other + "/")));
  }

  function clear(path) {
    const { FS } = py;
    for (const name of FS.readdir(path).filter((one) => one !== "." && one !== "..")) {
      const at = path + "/" + name;
      const { mode } = FS.lstat(at);
      if (FS.isDir(mode)) {
        FS.chmod(at, 0o755);
        clear(at);
        FS.rmdir(at);
      } else FS.unlink(at);
    }
  }

  // Copies the server's files to Python's, and gives what it copied.
  function give(sh) {
    const { FS } = py;
    const given = new Map();
    // The last script may have run in one of these, and a directory can't be removed from inside it.
    FS.chdir("/");
    for (const dir of shared(sh)) {
      FS.mkdirTree(dir);
      if (dir !== "/tmp") clear(dir);
      sh.files.walk(ROOT, dir, (path, node) => {
        if (SKIP.test(path)) return false;
        if (path === dir) return true;
        if (node.type === "d") {
          if (!FS.analyzePath(path).exists) FS.mkdir(path);
          given.set(path, null);
          return sh.files.may(sh, node, 5);
        }
        if (node.type === "l") {
          FS.symlink(node.target, path);
          given.set(path, node.target);
          return false;
        }
        if (node.type !== "f") return false;
        FS.writeFile(path, node.data);
        given.set(path, node.data);
        if (!sh.files.may(sh, node, 4)) FS.chmod(path, 0);
        else if (!sh.files.may(sh, node, 2)) FS.chmod(path, 0o444);
        return false;
      });
    }
    return given;
  }

  // Copies back what the script made, changed or removed.
  function take(sh, given) {
    const { FS } = py;
    const seen = new Set();
    const visit = (path) => {
      for (const name of FS.readdir(path).filter((one) => one !== "." && one !== "..")) {
        const at = path + "/" + name;
        const { mode } = FS.lstat(at);
        seen.add(at);
        if (FS.isDir(mode)) {
          if (!given.has(at)) sh.files.make(sh, at, "d");
          visit(at);
        } else if (FS.isFile(mode) && mode & 0o400) {
          const data = FS.readFile(at, { encoding: "utf8" });
          if (given.get(at) !== data) sh.files.write(sh, at, data);
        }
      }
    };
    for (const dir of shared(sh)) visit(dir);
    for (const path of [...given.keys()].reverse()) if (!seen.has(path)) sh.files.remove(sh, path);
  }

  // ---------------------------------------------------------------- The commands

  const environment = (sh) => JSON.stringify(Object.fromEntries([...sh.exports].map((name) => [name, sh.vars.get(name) ?? ""])));

  function within(sh, io, work) {
    if (!py) throw new Fail("Python hasn't loaded yet. Choose Load Python above the terminal.", 1);
    const before = now;
    now = { sh, io, slept: 0 };
    const given = give(sh);
    try {
      return work();
    } finally {
      take(sh, given);
      if (now.slept) sh.world.note("The script waited " + Math.round(now.slept * 10) / 10 + " seconds, which the simulator skips.");
      now = before;
    }
  }

  function* repl(sh, io) {
    within(sh, io, () => calls.begin(environment(sh), sh.cwd));
    io.out("Python 3.14.2 on linux\nType \"help\", \"copyright\", \"credits\" or \"license\" for more information.\n");
    let more = false;
    for (;;) {
      const line = yield { ask: more ? "... " : ">>> " };
      if (line === "^D") return 0;
      if (line === null) {
        io.err("KeyboardInterrupt\n");
        within(sh, io, () => calls.begin(environment(sh), sh.cwd));
        more = false;
        continue;
      }
      const said = within(sh, io, () => calls.line(line, SECONDS));
      if (said === "end") return 0;
      more = said === "more";
    }
  }

  add("python3 python", function* (sh, args, io) {
    let [first, ...rest] = args;
    while (/^-[uBEsIOq]+$/.test(first || "")) [first, ...rest] = rest;
    if (first === "-V" || first === "--version") {
      io.out("Python 3.14.2\n");
      return 0;
    }
    const go = (how, what, more, stdin = io.in) => within(sh, io, () => calls.run(how, what, JSON.stringify(more), environment(sh), sh.cwd, stdin || "", SECONDS));
    if (first === "-c" || first === "-m") {
      const [what, ...more] = rest;
      if (what === undefined) {
        io.err("Argument expected for the " + first + " option\nusage: python3 [option] ... [-c cmd | -m mod | file | -] [arg] ...\nTry `python3 -h' for more information.\n");
        return 2;
      }
      if (first === "-m" && what === "pip") return RHEL.commands.get("pip3").run(sh, more, io);
      return go(first === "-c" ? "code" : "module", what, more);
    }
    if (!first && !io.in) return yield* repl(sh, io);
    if (!first || first === "-") return go("code", io.in, rest, "");
    if (first.startsWith("-")) {
      io.err("unknown option " + first + "\nusage: python3 [option] ... [-c cmd | -m mod | file | -] [arg] ...\nTry `python3 -h' for more information.\n");
      return 2;
    }
    let node;
    try {
      node = sh.files.get(sh, first);
      if (node.type === "d") {
        io.err("/usr/bin/python3: can't find '__main__' module in '" + sh.files.absolute(sh, first) + "'\n");
        return 1;
      }
      if (!sh.files.may(sh, node, 4)) throw new Fail("Permission denied");
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err("python3: can't open file '" + sh.files.absolute(sh, first) + "': [Errno " + (node ? 13 : 2) + "] " + (node ? "Permission denied" : "No such file or directory") + "\n");
      return 2;
    }
    return go("file", first, rest);
  }, { pkg: "python3", bare: false });

  // The packages that come with it. There's nowhere to get others from.
  const PACKAGES = RHEL.pythonPackages = { certifi: "2026.11.20", "charset-normalizer": "3.5.3", idna: "3.22", meraki: "4.7.0", PyJWT: "2.15.1", PyYAML: "6.0.5", requests: "2.34.2", "requests-toolbelt": "1.0.0", urllib3: "2.8.1", webexpythonsdk: "2.0.6", xmltodict: "1.1.1" };

  add("pip3 pip", function (sh, args, io) {
    const [what, ...rest] = args;
    const names = rest.filter((one) => !one.startsWith("-"));
    const find = (name) => Object.keys(PACKAGES).find((one) => one.toLowerCase().replace(/_/g, "-") === name.replace(/[=<>~!].*$/, "").toLowerCase().replace(/_/g, "-"));
    if (what === "--version" || what === "-V") {
      io.out("pip 26.1 from /usr/local/lib/python3.14/site-packages/pip (python 3.14)\n");
      return 0;
    }
    if (what === "list" || what === "freeze") {
      const wide = Math.max(...Object.keys(PACKAGES).map((name) => name.length));
      const all = Object.entries(PACKAGES).sort(([a], [b]) => a.toLowerCase().localeCompare(b.toLowerCase()));
      io.out(what === "freeze" ? all.map(([name, version]) => name + "==" + version + "\n").join("") : "Package".padEnd(wide) + " Version\n" + "-".repeat(wide) + " ----------\n" + all.map(([name, version]) => name.padEnd(wide) + " " + version + "\n").join(""));
      return 0;
    }
    if (what === "install") {
      const files = [];
      rest.forEach((one, at) => { if (one === "-r" || one === "--requirement") files.push(rest[at + 1]); });
      const wanted = [...names.filter((one) => !files.includes(one)), ...files.flatMap((file) => sh.files.read(sh, file).split("\n").map((line) => line.replace(/#.*$/, "").trim()).filter(Boolean))];
      if (!wanted.length) throw new Fail("ERROR: You must give at least one requirement to install (see \"pip help install\")");
      for (const name of wanted) {
        const known = find(name);
        if (!known) {
          sh.world.note("This terminal only has the packages in pip list.");
          io.err("ERROR: Could not find a version that satisfies the requirement " + name + " (from versions: none)\nERROR: No matching distribution found for " + name + "\n");
          return 1;
        }
        io.out("Requirement already satisfied: " + name + " in /usr/local/lib/python3.14/site-packages (" + PACKAGES[known] + ")\n");
      }
      return 0;
    }
    throw new Fail(what ? "ERROR: unknown command \"" + what + "\"" : "Usage: pip <command> [options]");
  }, { pkg: "python3", bare: true });

  // `size` is what a visitor downloads. tests/python.test.js checks it against the files.
  RHEL.python = { load, path: "/python/314.0.8/", size: "8 MB", get ready() { return Boolean(py); } };
})(typeof globalThis === "undefined" ? window : globalThis);
