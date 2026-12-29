// How guides are laid out by templates/components/sections.html, and what search engines read about each page.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { pages, text } = require("./site.js");

const LONG_CODE = 40;
const guides = pages.filter(({ url }) => /^\/blog\/\d+\/[^/]+\/$/.test(url));
const partsOf = (html) => html.split('<div class="part part--').slice(1).map((part) => ({ kind: /^\w+/.exec(part)[0], html: part }));

test("every section gets a layout that suits what's in it", () => {
  for (const { url, html } of guides) {
    for (const part of partsOf(html)) {
      const has = (tag) => new RegExp("<" + tag + "[ >]").test(part.html.split('class="tag-list')[0]);
      const special = /class="(?:lab|exam|exam paper)"/.test(part.html);
      const wanted = special ? ["wide"] : has("pre") || has("table") ? ["split", "sheet"] : ["text"];
      assert.ok(wanted.includes(part.kind), url + " has a section laid out as " + part.kind + ", not " + wanted.join(" or "));
    }
  }
});

test("only long code, or a block straight after a heading, takes the full width", () => {
  let wide = 0;
  for (const { url, html } of guides) {
    for (const part of partsOf(html).filter(({ kind }) => kind === "split")) {
      for (const [block, first, , mark, inside] of part.html.matchAll(/(<\/h2>\s*)?<(pre|table)( data-wide)?[^>]*>([\s\S]*?)<\/\2>/g)) {
        const wanted = Boolean(first) || inside.split('class="giallo-l"').length - 1 > LONG_CODE;
        assert.equal(Boolean(mark), wanted, url + " at " + block.slice(0, 120));
        wide += Number(wanted);
      }
    }
  }
  assert.ok(wide > 0);
});

test("every page has its own title and description, and guides say enough", () => {
  const seen = new Map();
  for (const { url, html } of pages.filter((page) => !/<meta name="robots" content="noindex/.test(page.html))) {
    const title = text(/<title>([\s\S]*?)<\/title>/.exec(html)[1]);
    const description = text(/<meta name="description" content="([^"]*)"/.exec(html)[1]);
    assert.ok(title.length <= 70, url + " has a title of " + title.length + " characters");
    for (const words of [title, description]) {
      assert.ok(!seen.has(words), url + " and " + seen.get(words) + " both say \"" + words + "\"");
      seen.set(words, url);
    }
    if (guides.some((guide) => guide.url === url)) assert.ok(description.length >= 50 && description.length <= 165, url + " has a description of " + description.length + " characters, and search results show 50 to 165");
  }
});

test("no box in a network diagram hides a label", () => {
  const WIDE = 7; // about how wide a letter is
  const number = (tag, name) => Number(new RegExp(" " + name + '="([-\\d.]+)"').exec(tag)[1]);
  let labels = 0;
  for (const { url, html } of pages) {
    for (const [svg] of html.matchAll(/<svg class="network"[\s\S]*?<\/svg>/g)) {
      const boxes = [...svg.matchAll(/<rect [^>]*>/g)].map(([tag]) => ({ x: number(tag, "x"), y: number(tag, "y"), width: number(tag, "width"), height: number(tag, "height") }));
      for (const [tag, words] of svg.matchAll(/<text class="network-link"[^>]*>([^<]*)/g)) {
        const width = text(words).length * WIDE;
        const left = number(tag, "x") - (/"middle"/.test(tag) ? width / 2 : /"end"/.test(tag) ? width : 0);
        const y = number(tag, "y");
        const hidden = boxes.some((box) => left < box.x + box.width && left + width > box.x && y > box.y && y - 10 < box.y + box.height);
        assert.ok(!hidden, url + " has the label \"" + text(words) + "\" behind a box");
        assert.ok(y - 10 >= 0, url + " has the label \"" + text(words) + "\" off the top");
        labels += 1;
      }
    }
  }
  assert.ok(labels > 0);
});
