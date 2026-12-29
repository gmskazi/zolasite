// The keyboards in the cheatsheet, and the rules of practicing on them.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { page, dataIn, text, seeded, Practice, Shortcuts } = require("./site.js");

const cheatsheet = page("/blog/2025/cheatsheet/").html;
const [data] = dataIn(cheatsheet, '<main id="main"');
const apps = Shortcuts.read(JSON.stringify(data));

const keys = [...text(cheatsheet.split("<template data-key-rows>")[1].split("</template>")[0]).matchAll(/data-key="(.+?)"\s+(?:data-shift="(.+?)"\s)?/g)].map(([, id, shift]) => ({ id, shift }));
const shifted = Object.fromEntries(keys.filter((key) => key.shift).map((key) => [key.shift, key.id]));

const start = (app, saved, options) => {
  const practice = new Practice(app, { shifted, saved });
  return { practice, round: practice.start({ random: seeded(1), now: () => 0, ...options }) };
};
// Presses a whole answer, and gives what the last key did.
const answer = (round, { strokes } = round.question.answers[0]) => strokes.map((one) => round.press({ mods: one.mods.split(" "), key: one.keys[0] })).pop();
const NOTHING = { mods: ["Ctrl", "Opt", "Shift", "Cmd"], key: "'" };

test("every app has a keyboard under its own heading in the cheatsheet", () => {
  assert.ok(apps.length > 5);
  for (const app of apps) {
    const part = cheatsheet.split('<h2 id="' + app.anchor + '"')[1];
    assert.ok(part, "the cheatsheet has no heading with the id " + app.anchor);
    assert.ok(part.split("<h2")[0].includes('data-board="' + app.id + '"'), app.name + " has no keyboard");
  }
});

for (const app of apps) {
  test(app.name + ": every shortcut can be pressed, and is the right answer to its own question", () => {
    const { practice } = start(app);
    for (const { shortcut, strokes } of practice.answers) {
      for (const { keys: options } of strokes) for (const key of options) assert.ok(keys.some(({ id }) => id === key), shortcut.id + " needs " + key + ", which isn't on the keyboard");
      const pressed = strokes.map((one) => ({ mods: one.mods.split(" "), key: one.keys[0] }));
      assert.equal(practice.find(pressed), shortcut, shortcut.id + " is pressed the same way as another");
      const round = practice.start({ only: practice.questions.filter(({ does }) => does === shortcut.does), now: () => 0 });
      assert.equal(answer(round, { strokes }).result, "right", shortcut.id);
    }
  });

  test(app.name + ": phones get one right answer among four", () => {
    const { practice } = start(app);
    const others = apps.filter((one) => one !== app).flatMap((one) => one.shortcuts);
    for (const question of practice.questions) {
      const choices = practice.choicesFor(question, others, seeded(2));
      assert.equal(new Set(choices.map((one) => one.press.join("+"))).size, 4, question.does);
      assert.equal(choices.filter((one) => question.answers.some(({ shortcut }) => shortcut === one)).length, 1, question.does);
    }
  });
}

test("a range such as 1–9 is every one of those number keys", () => {
  const ranges = apps.flatMap((app) => app.shortcuts).filter(({ press }) => press.at(-1).startsWith("1–"));
  assert.ok(ranges.length > 2);
  for (const { id, press, keys: lit } of ranges) assert.deepEqual(lit, Array.from({ length: Number(press.at(-1).slice(2)) }, (_, at) => String(at + 1)), id);
});

const rex = apps.find(({ id }) => id === "rex");

test("a perfect round earns more for each one in a row, and for being quick", () => {
  const { practice, round } = start(rex);
  const points = [];
  while (round.question) points.push(answer(round).points);
  assert.deepEqual(points, [15, 17, 19, 21, 23, 25, 27, 29, 31, 33]);
  assert.deepEqual({ ...round.finish() }, { first: 10, missed: [], isBest: true });
  assert.equal(practice.best, 240);
  assert.equal(practice.known.size, 10);

  let time = 0;
  const slow = start(rex, null, { now: () => (time += 5000) }).round;
  assert.deepEqual([answer(slow).points, answer(slow).points], [10, 12]);
});

test("a miss gets another try, then the answer, which still has to be pressed", () => {
  const { practice, round } = start(rex, { known: rex.shortcuts.map(({ does }) => does), best: 50 });
  const { does } = round.question;
  assert.ok(practice.known.has(does));
  assert.deepEqual(round.press(NOTHING), { result: "wrong", did: null });
  assert.equal(round.hint, null);
  assert.equal(answer(round).points, 5);
  assert.ok(!practice.known.has(does), "a miss means it isn't known any more");

  round.press(NOTHING);
  assert.equal(round.press(NOTHING).result, "shown");
  assert.deepEqual(round.hint, round.question.answers[0].strokes[0]);
  assert.equal(answer(round).points, 0);
  round.show();
  assert.equal(answer(round).points, 0);
  assert.deepEqual(round.marks, ["second", "shown", "shown"]);
  assert.equal(answer(round).points, 15, "the run starts again after a miss");
});

test("a wrong answer says what it does instead", () => {
  const { practice } = start(rex);
  const find = (does) => practice.questions.find((question) => question.does === does);
  const round = practice.start({ only: [find("Split pane right")], now: () => 0 });
  assert.equal(answer(round, find("New tab").answers[0]).did.does, "New tab");
});

test("either of two shortcuts for the same thing is right", () => {
  const { practice } = start(rex);
  const [question] = practice.questions.filter((one) => one.does === "Next tab");
  assert.equal(question.answers.length, 2);
  for (const one of question.answers) assert.equal(answer(practice.start({ only: [question], now: () => 0 }), one).result, "right");
});

test("a round asks what isn't known first, and remembers it for next time", () => {
  const all = [...new Set(rex.shortcuts.map(({ does }) => does))];
  const unknown = all.slice(0, 4);
  const { round } = start(rex, { known: all.slice(4), best: 0 });
  const asked = round.questions.map(({ does }) => does);
  assert.equal(asked.length, 10);
  for (const does of unknown) assert.ok(asked.includes(does), does);

  const { practice } = start(rex, { known: ["Split pane right", "Something that was removed"], best: 7 });
  assert.deepEqual(practice.save(), { known: ["Split pane right"], best: 7 });
});

test("going over the ones you missed doesn't change your best score", () => {
  const { practice, round } = start(rex, { known: [], best: 1 });
  round.show();
  while (round.question) answer(round);
  const { missed } = round.finish();
  assert.equal(missed.length, 1);
  const { best } = practice;
  const again = practice.start({ only: missed, now: () => 0 });
  answer(again);
  assert.equal(again.finish().isBest, false);
  assert.equal(practice.best, best);
});
