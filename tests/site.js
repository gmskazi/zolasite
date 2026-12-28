// What the tests share: the built pages, and the scripts that run without a browser.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");

for (const name of ["ios", "ios-shell", "ios-ansible", "lab-session", "exam-sitting", "shortcuts"]) require(path.join(ROOT, "static/js", name + ".js"));

const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), "utf8");

// Every page Zola built, as { url, html }.
const pages = fs.readdirSync(PUBLIC, { recursive: true })
  .filter((file) => path.basename(file) === "index.html")
  .map((file) => ({ url: "/" + file.replace(/\\/g, "/").replace(/index\.html$/, ""), html: read("public", file) }));

function page(url) {
  const found = pages.find((one) => one.url === url);
  if (!found) throw new Error("Zola didn't build " + url);
  return found;
}

// The JSON in every <script> that follows `marker` on a page, as the page's own scripts read it.
function dataIn(html, marker) {
  return html.split(marker).slice(1).map((part) => JSON.parse(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/.exec(part)[1]));
}

const text = (html) => html.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x2F;/g, "/").replace(/&amp;/g, "&");

const labs = pages.flatMap(({ url, html }) => dataIn(html, 'class="lab"').map((lab) => ({ url, ...lab })));
const exams = pages.flatMap(({ url, html }) => dataIn(html, 'class="exam"').map((data) => ({ url, data })));

// A repeatable stand-in for Math.random.
function seeded(seed) {
  let state = seed;
  return function () {
    state = (state + 0x6d2b79f5) % 4294967296;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = { read, pages, page, dataIn, text, labs, exams, seeded, IOS: globalThis.IOS, Exam: globalThis.Exam, Shortcuts: globalThis.Shortcuts };
