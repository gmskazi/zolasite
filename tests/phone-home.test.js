// The home page on phones, which opens on the guides and keeps the shortcuts behind their own tab.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { page, read, text, ROOT } = require("./site.js");

const home = page("/").html;
const phoneGuides = home.split('<div class="phone-guides">')[1].split('<div class="bench-apps">')[0];

// Where every row of a list of guides leads, in order.
const rows = (html) => [...html.matchAll(/<a class="list-row post-series[^"]*" href="([^"]+)"|<h[23] class="post-row-title"><a href="([^"]+)"/g)].map((match) => match[1] || match[2]);

test("the phone home page lists what the Guides page lists on a phone", () => {
  // Phones hide the guides of a series there, because the series has its own row.
  const guides = page("/blog/").html.replace(/<article class="post-row post-row--series">[\s\S]*?<\/article>/g, "");
  assert.deepEqual(rows(phoneGuides), rows(guides));
  assert.ok(rows(phoneGuides).length > 8);
});

test("the CCNA study guides stay together, then the Red Hat ones, in every list", () => {
  const order = ["/tags/ccna/", "/tags/ccna-automation/", "/tags/ccna-cybersecurity/", "/tags/rhcsa/", "/tags/rhce/"];
  const lists = {
    "the Guides page": rows(page("/blog/").html),
    "the phone home page": rows(phoneGuides),
    "the topics on phones": [...home.split('<nav class="topic-chips')[1].split("</nav>")[0].matchAll(/href="([^"]+)"/g)].map((match) => match[1]),
    "the home page's side column": [...home.split('<nav class="bench-guides"')[1].split("</nav>")[0].matchAll(/href="([^"]+)"/g)].map((match) => match[1]),
  };
  for (const [name, urls] of Object.entries(lists)) assert.deepEqual(urls.filter((url) => url.startsWith("/tags/")), order, name);
  // A series that isn't in zola.toml would vanish from all of them.
  const used = fs.readdirSync(path.join(ROOT, "content/blog/2026")).flatMap((file) => (/^ *series[:=] *["'](.+?)["']/m.exec(read("content/blog/2026", file)) || []).slice(1));
  for (const name of new Set(used)) assert.ok(order.includes("/tags/" + name.toLowerCase().replaceAll(" ", "-") + "/"), name + " isn't in `series` in zola.toml");
});

test("every guide can be reached from the phone home page", () => {
  const listed = new Set(rows(phoneGuides).flatMap((url) => (url.startsWith("/tags/") ? rows(page(url).html) : [url])));
  for (const url of rows(page("/blog/").html).filter((url) => url.startsWith("/blog/"))) assert.ok(listed.has(url), url + " isn't listed");
});

test("Guides is the first tab and leads to the home page", () => {
  for (const url of ["/", "/blog/", "/labs/", "/tags/ccna/"]) {
    const bar = page(url).html.split('<nav class="bar tab-bar"')[1].split("</nav>")[0];
    const tabs = [...bar.matchAll(/<a class="tab" href="([^"]+)"([^>]*)>[\s\S]*?<\/svg>([^<]+)<\/a>/g)].map((match) => [text(match[3]).trim(), match[1], match[2].includes("aria-current")]);
    assert.deepEqual(tabs, [["Guides", "/", url !== "/labs/"], ["Shortcuts", "/#shortcuts", false], ["Labs", "/labs/", url === "/labs/"]], url);
  }
});

test("the address decides whether the guides or the shortcuts show", () => {
  const script = home.split("<script>").map((part) => part.split("</script>")[0]).find((part) => part.includes("chooseView"));
  const view = (hash) => {
    const root = { dataset: {} };
    vm.runInNewContext(script, { window: {}, location: { hash }, document: { documentElement: root } });
    return root.dataset.view;
  };
  for (const hash of ["", "#main", "#shortcuts-other"]) assert.equal(view(hash), "guides", hash);
  for (const hash of ["#shortcuts", "#app=rex", "#app=rex&group=Panes"]) assert.equal(view(hash), "shortcuts", hash);
});

test("the scripts and the styles switch to the phone layout at the same sizes", () => {
  const query = /const query = window\.matchMedia\("([^"]+)"\)/.exec(read("static/js/phone.js"))[1];
  assert.ok(read("sass/main.scss").includes("@media " + query + " {"), "sass/main.scss has no block for " + query);
});
