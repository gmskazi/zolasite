// Whether the colours in sass/main.scss can be read, in every keycap set. DESIGN.md explains each token.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { read, page, pages, exams } = require("./site.js");

const TONES = [1, 2, 3, 4, 5].map((tone) => "tone-" + tone);
const scss = read("sass/main.scss");

// A mixin's tokens by name, with any mixin it includes.
function tokensOf(name) {
  const body = new RegExp("@mixin " + name + " \\{([\\s\\S]*?)\\n\\}").exec(scss)[1];
  const included = [...body.matchAll(/@include ([\w-]+);/g)].map((match) => tokensOf(match[1]));
  return Object.assign({}, ...included, Object.fromEntries([...body.matchAll(/--([\w-]+): ([^;]+);/g)].map((match) => [match[1], match[2]])));
}

function channels(colour) {
  const hex = colour.slice(1);
  return (hex.length === 3 ? [...hex].map((one) => one + one) : hex.match(/../g)).map((pair) => parseInt(pair, 16));
}

const mix = (colour, base, share) => channels(colour).map((value, i) => value * share + channels(base)[i] * (1 - share));

function luminance(rgb) {
  const [r, g, b] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one, other) {
  const [light, dark] = [one, other].map((colour) => luminance(typeof colour === "string" ? channels(colour) : colour)).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

for (const name of ["slate", "carbon", "moss"]) {
  const set = tokensOf(name);
  const bright = tokensOf("bright-tones");
  const check = (what, one, other, least) => assert.ok(contrast(one, other) >= least, what + " is " + contrast(one, other).toFixed(2) + ":1, and needs " + least);

  test(name + ": text can be read on everything it sits on", () => {
    check("--ink on --ground", set.ink, set.ground, 4.5);
    check("--ink on --case", set.ink, set.case, 4.5);
    check("--ink on --key", set.ink, set.key, 4.5);
    check("--muted on --ground", set.muted, set.ground, 4.5);
    check("--mod-text on --mod", set["mod-text"], set.mod, 4.5);
    check("--lit-text on --lit", set["lit-text"], set.lit, 4.5);
    check("--panel-text on --panel", set["panel-text"], set.panel, 4.5);
    check("--panel-text on --panel-key", set["panel-text"], set["panel-key"], 4.5);
    check("--panel-muted on --panel", set["panel-muted"], set.panel, 4.5);
  });

  test(name + ": every subject colour works as a key, a heading and a band", () => {
    const base = set[/var\(--(.+)\)/.exec(set["band-base"])[1]];
    for (const tone of TONES) {
      check("--tone-text on --" + tone, set["tone-text"], set[tone], 4.5);
      // Section headings are large, so 3:1 is enough.
      check("--" + tone + " on --ground", set[tone], set.ground, 3);
      check("--" + tone + " on --case", set[tone], set.case, 3);
      check("the bright --" + tone + " on --panel", bright[tone], set.panel, 3);
      check("--ink on the band of --" + tone, set.ink, mix(set[tone], base, parseInt(set["band-mix"], 10) / 100), 4.5);
    }
  });
}

// The colours in code come from Zola's theme, and sass/main.scss changes the ones that are too dark for --panel.
test("every colour in a guide's code can be read, in every keycap set", () => {
  const changed = {};
  for (const [, picked, colour] of scss.matchAll(/\.content pre span([^{]*)\{\s*color: ([^;! ]+) !important;/g)) {
    for (const [hex] of picked.matchAll(/#[0-9A-F]{6}/g)) changed[hex] = colour;
  }
  assert.ok(Object.keys(changed).length > 1, "no colours are changed in sass/main.scss");
  for (const { url, html } of pages) {
    for (const [code] of html.matchAll(/<pre[\s\S]*?<\/pre>/g)) {
      for (const hex of new Set([...code.matchAll(/style="color: (#[0-9A-F]{6})/g)].map((match) => match[1]))) {
        for (const name of ["slate", "carbon", "moss"]) {
          const set = tokensOf(name);
          const token = /var\(--(.+)\)/.exec(changed[hex] || "");
          const ratio = contrast(token ? set[token[1]] : changed[hex] || hex, set.panel);
          assert.ok(ratio >= 4.5, url + " has code in " + hex + ", which is " + ratio.toFixed(2) + ":1 in " + name);
        }
      }
    }
  }
});

test("every guide, topic and tag has a subject colour", () => {
  for (const { url, html } of pages) {
    for (const [tag, tone] of html.matchAll(/<[^>]*data-tone="([^"]*)"[^>]*>/g)) {
      assert.match(tone, /^[0-5]$/, url + ": " + tag);
      // Only an app and its keyboards can have the set's own colour.
      if (tone === "0") assert.match(tag, /swatch-key|class="(?:keyboard|board)"/, url + ": " + tag);
    }
  }
});

test("a CCNA guide's colour is the part of the exam its questions are from", () => {
  const all = exams.find(({ data }) => data.id === "all").data;
  for (const { guide, v11, v20 } of all.exams) {
    // The areas in zola.toml are the sections of v2.0. In v1.1, security is on its own (5), before automation (6).
    const area = v20 || [1, 2, 3, 4, 4, 5][v11 - 1];
    assert.ok(page(guide).html.includes('<div class="shell-main" data-tone="' + area + '">'), guide + " should have the area with the number " + area);
  }
});
