// What the tests share: the built pages, and the scripts that run without a browser.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");

const RHEL = ["files", "shell", "text", "selinux", "machine", "users", "software", "storage", "network", "services", "yaml", "modules", "ansible", "roles", "git", "session"].map((name) => "rhel-" + name);
for (const name of ["ios", "ios-shell", "ios-ansible", "lab-session", ...RHEL, "exam-sitting", "paper-sitting", "shortcuts", "practice"]) require(path.join(ROOT, "static/js", name + ".js"));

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

// `labs` and `exams` are the Cisco ones. The Red Hat guides have `linuxLabs`, `quizzes` and `papers`.
const redHat = (url) => /^\/blog\/\d+\/rhc(?:sa|e)-/.test(url);
const onPages = (marker) => pages.flatMap(({ url, html }) => dataIn(html, marker).map((data) => ({ url, data })));
const allLabs = onPages('class="lab"').map(({ url, data }) => ({ url, ...data }));
const allExams = onPages('class="exam"');
const labs = allLabs.filter(({ url }) => !redHat(url));
const linuxLabs = allLabs.filter(({ url }) => redHat(url));
const exams = allExams.filter(({ url }) => !redHat(url));
const quizzes = allExams.filter(({ url }) => redHat(url));
const papers = onPages('class="exam paper"');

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

module.exports = {
  read, pages, page, dataIn, text, labs, exams, linuxLabs, quizzes, papers, seeded,
  IOS: globalThis.IOS, RHEL: globalThis.RHEL, Exam: globalThis.Exam, Paper: globalThis.Paper, Shortcuts: globalThis.Shortcuts, Practice: globalThis.Practice,
};
