// The Python that some of the CCNA Automation labs run. It's real, so what matters here is that the files are all
// there, that the page is honest about their size, and that a script can't freeze the page or leave it.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { ROOT, linuxLabs, loadPython, RHEL } = require("./site.js");

const folder = path.join(ROOT, "static", RHEL.python.path);
const session = () => {
  const { lab, setups } = linuxLabs.find((one) => one.lab.id === "ccnaauto-requests");
  return new RHEL.Session({ lab, setups });
};

test("the download is the size that a lab says it is", () => {
  // Cloudflare compresses what it can. A .zip is compressed already.
  const sizes = fs.readdirSync(folder).filter((name) => /\.(?:mjs|wasm|zip|json)$/.test(name)).map((name) => {
    const bytes = fs.readFileSync(path.join(folder, name));
    return name.endsWith(".zip") ? bytes.length : zlib.gzipSync(bytes).length;
  });
  const megabytes = sizes.reduce((sum, size) => sum + size, 0) / 1e6;
  assert.equal(Math.round(megabytes) + " MB", RHEL.python.size);
});

test("a script that never ends is stopped", async () => {
  await loadPython();
  const lab = session();
  lab.run(lab.lab.tasks[0].on, "printf 'while True:\\n    pass\\n' > forever.py");
  assert.match(lab.run(lab.lab.tasks[0].on, "python3 forever.py; echo after").out, /after/);
});

test("a script can only reach the simulated network", async () => {
  await loadPython();
  const lab = session();
  lab.run(lab.lab.tasks[0].on, "printf 'import requests\\nrequests.get(\"https://www.cisco.com\", timeout=5)\\n' > out.py");
  assert.match(lab.run(lab.lab.tasks[0].on, "python3 out.py").out, /ConnectionError|NameResolutionError/);
});

test("a script in a folder runs as often as you like", async () => {
  await loadPython();
  const lab = session();
  const [{ on }] = lab.lab.tasks;
  lab.run(on, "mkdir -p ~/tools && cd ~/tools && echo 'print(6 * 7)' > sum.py");
  for (let turn = 1; turn <= 3; turn += 1) assert.equal(lab.run(on, "python3 sum.py").out.trim(), "42", "run " + turn);
});
