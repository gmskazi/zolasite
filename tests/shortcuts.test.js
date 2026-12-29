// The shortcuts in data/shortcuts.toml, as the home page, the cheatsheet and the guides show them. Zola
// itself stops if a keyboard names a shortcut or a key that isn't in the data.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { page, pages, dataIn, text, Shortcuts } = require("./site.js");

// The longest text that fits on a key of the home page keyboard.
const LONGEST = 40;
const [apps] = dataIn(page("/").html, '<main id="main" class="bench">');
const cheatsheet = page("/blog/2025/cheatsheet/").html;

test("the home page has apps, and each has shortcuts", () => {
  assert.ok(apps.length > 0);
  for (const app of apps) assert.ok(app.shortcuts.length > 0, app.name);
});

for (const app of apps) {
  test(app.name + ": text fits on a key, and nothing is listed twice", () => {
    for (const { press, does } of app.shortcuts) assert.ok(does.length <= LONGEST, press.join("+") + " is too long for a key (" + does.length + " characters, " + LONGEST + " at most): " + does);
    const all = app.shortcuts.map((shortcut) => shortcut.press.join("+"));
    assert.deepEqual(all.filter((press, i) => all.indexOf(press) !== i), []);
  });

  test(app.name + ": its link goes to its part of the cheatsheet", () => {
    assert.ok(cheatsheet.includes('id="' + app.anchor + '"'), "the cheatsheet has no heading with the id " + app.anchor);
  });
}

// ---- Phones, where the home page and the search list everything in the cheatsheet

const onPhones = Shortcuts.read(JSON.stringify(apps));

for (const app of onPhones) {
  test(app.name + ": phones list every shortcut in the cheatsheet once", () => {
    const listed = app.groups.flatMap((group) => group.shortcuts);
    for (const shortcut of app.shortcuts) assert.ok(listed.includes(shortcut), shortcut.id + " is on the keyboard but in none of the groups");
    assert.equal(new Set(listed.map((shortcut) => shortcut.id)).size, listed.length, "something is listed twice");
    for (const { id, caps } of listed) assert.ok(caps.length && caps.every(Boolean), id + " has an empty keycap");
    const part = text(cheatsheet).split('id="' + app.anchor + '"')[1].split("<h2")[0];
    for (const { name } of app.groups) assert.ok(part.includes(name), "the cheatsheet has no group called " + name);
  });
}

test("each step of a shortcut gets its own keycap", () => {
  const read = (keys) => Shortcuts.capsOf(keys).map((cap) => (cap === Shortcuts.OR ? "or" : cap));
  assert.deepEqual(read("Shift+Cmd+d"), ["Shift", "Cmd", "d"]);
  assert.deepEqual(read("Cmd++"), ["Cmd", "+"]);
  assert.deepEqual(read("space+fb"), ["Space", "f", "b"]);
  assert.deepEqual(read("alt-home / alt-end"), ["Opt", "Home", "or", "Opt", "End"]);
  assert.deepEqual(read("ctrl+space=>g"), ["Ctrl", "Space", "g"]);
});

test("search finds shortcuts that have all of the words", () => {
  const found = (words) => Shortcuts.find(onPhones, words).map(({ app, found }) => app.name + " " + found.length);
  assert.ok(found("split pane").some((line) => line.startsWith("Rex ")));
  assert.deepEqual(found("rex split pane").map((line) => line.split(" ")[0]), ["Rex"]);
  assert.deepEqual(found("nothing says this"), []);
  assert.deepEqual(found("  "), []);
});

// static/js/search.js reads [data-shortcuts] from the page it's on, or from the home page if there's none.
test("search can read the shortcuts on every page that has them", () => {
  const found = pages.flatMap(({ url, html }) => [...html.matchAll(/<script [^>]*data-shortcuts>([\s\S]*?)<\/script>/g)].map(([, json]) => ({ url, json })));
  assert.ok(found.some(({ url }) => url === "/"));
  for (const { url, json } of found) assert.doesNotThrow(() => Shortcuts.read(json), url + " has shortcuts that search can't read");
});
