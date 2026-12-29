// What a shared link and a search engine get from each page: its own picture, and structured data that matches the page.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pages, page, text } = require("./site.js");
const { pictures, wordsIn, WIDTH, HEIGHT } = require("../tools/share-pictures.js");

const HOME = "https://nakatechlabs.com";
const hidden = (html) => /<meta name="robots" content="noindex/.test(html);
const listed = pages.filter(({ html }) => !hidden(html));
const meta = (html, name) => text(new RegExp('<meta property="' + name + '" content="([^"]*)"').exec(html)[1]);
const dataOn = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, json]) => JSON.parse(json)["@graph"]);
const kindOf = (graph, ...kinds) => graph.find((one) => kinds.includes(one["@type"]));

test("every page has its own share picture, with the words it has now", () => {
  const all = pictures();
  assert.equal(all.length, listed.length - 1, "every page but the home page has one");
  for (const { url, file, words } of all) {
    assert.deepEqual(wordsIn(file), words, "The share picture for " + url + " is missing or out of date. Run `mise run share`.");
    const png = fs.readFileSync(file);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [WIDTH, HEIGHT], url);
    const shown = new URL(meta(page(url).html, "og:image"));
    assert.equal(shown.origin + shown.pathname, HOME + "/images/share" + url.slice(0, -1) + ".png");
  }
});

test("every share picture a page names is on the site", () => {
  for (const { url, html } of pages) {
    const { pathname } = new URL(meta(html, "og:image"));
    assert.ok(fs.existsSync(path.join(__dirname, "../public", pathname)), url + " names " + pathname);
    assert.ok(meta(html, "og:image:alt"), url);
  }
});

test("every page in search results says what it is, and the rest say nothing", () => {
  for (const { url, html } of pages) {
    const found = dataOn(html);
    assert.equal(found.length, hidden(html) ? 0 : 1, url);
    if (hidden(html)) continue;
    const main = kindOf(found[0], "WebSite", "BlogPosting", "CollectionPage", "LearningResource");
    const wanted = url === "/" ? "WebSite" : /^\/labs\/./.test(url) ? "LearningResource" : /^\/blog\/\d+\/./.test(url) ? "BlogPosting" : "CollectionPage";
    assert.equal(main["@type"], wanted, url);
    assert.equal(main.url, HOME + url);
    if (main.image) assert.equal(main.image, meta(html, "og:image"), url);
  }
});

test("a list's structured data names pages that it links to", () => {
  const urls = new Set(pages.map(({ url }) => url));
  let lists = 0;
  for (const { url, html } of listed) {
    const { mainEntity: list } = kindOf(dataOn(html)[0], "CollectionPage") || {};
    if (!list) continue;
    lists += 1;
    assert.ok(list.itemListElement.length > 0, url);
    assert.equal(list.numberOfItems, list.itemListElement.length, url);
    list.itemListElement.forEach((item, i) => {
      const link = item.url.replace(HOME, "");
      assert.equal(item.position, i + 1, url);
      assert.ok(urls.has(link), url + " lists " + link + ", which isn't on the site");
      assert.ok(html.includes('href="' + link + '"'), url + " lists " + link + ", but doesn't link to it");
    });
  }
  assert.ok(lists > 0);
});

test("breadcrumbs lead to pages on the site", () => {
  const urls = new Set(pages.map(({ url }) => url));
  for (const { url, html } of listed) {
    const { itemListElement: crumbs = [] } = kindOf(dataOn(html)[0], "BreadcrumbList") || {};
    if (crumbs.length) assert.ok(crumbs.length > 1, url);
    crumbs.slice(0, -1).forEach(({ item }) => assert.ok(urls.has(item.replace(HOME, "")), url + " has a breadcrumb to " + item));
  }
});
