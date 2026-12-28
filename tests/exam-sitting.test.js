// How a sitting behaves: drawing, timing, resuming and marking.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { seeded, Exam } = require("./site.js");

const choose = (q, right = ["yes"], extra = {}) => ({ q, right, wrong: ["no", "maybe", "never"], why: ".", ...extra });
const MATCH = { q: "match", targets: [{ name: "A", items: ["a1", "a2"] }, { name: "B", items: ["b1"] }], extra: ["c"], why: "." };
const LAB = { q: "lab", lab: "small", why: "." };
const VERSIONS = [
  { id: "v11", name: "v1.1", until: "2027-02-02", sections: [{ name: "One", share: 50 }, { name: "Two", share: 50 }] },
  { id: "v20", name: "v2.0", until: "2099-12-31", sections: [{ name: "Only", share: 100 }] },
];
const guide = (n, questions, v11 = n) => ({ id: "g" + n, topic: "Guide " + n, guide: "/g" + n + "/", v11, v20: 1, questions });
const short = (questions, count = questions.length) => new Exam({ id: "g1", minutes: 12, count, most: 6, versions: [], exams: [guide(1, questions)], labs: {} });
const NOW = Date.parse("2026-12-28T10:00:00Z");

// Answers every question with `reply(question)`, then finishes.
function sit(sitting, reply, now) {
  while (sitting.number < sitting.total) sitting.answer(reply(sitting.question));
  return sitting.finish(now);
}

test("multiple choice is right or wrong", () => {
  const two = choose("two", ["x", "y"]);
  assert.equal(Exam.points(two, ["y", "x"]), 1);
  assert.equal(Exam.points(two, ["x"]), 0);
  assert.equal(Exam.points(two, ["x", "no"]), 0);
  assert.equal(Exam.points(two, undefined), 0);
});

test("matching and labs can earn part of a mark", () => {
  assert.equal(Exam.points(MATCH, [["a2", "a1"], ["b1"]]), 1);
  assert.equal(Exam.points(MATCH, [["a1", "c"], ["a2"]]), 1 / 3);
  assert.equal(Exam.points(MATCH, [[], []]), 0);
  assert.equal(Exam.points(LAB, [true, false, true, true]), 0.75);
});

test("an unfinished answer says what's missing", () => {
  assert.equal(Exam.unfinished(choose("one"), ["no"]), "");
  assert.match(Exam.unfinished(choose("one"), []), /haven't answered/);
  assert.match(Exam.unfinished(choose("two", ["x", "y"]), ["x"]), /wants two answers, and you've chosen one\./);
  assert.match(Exam.unfinished(MATCH, [[], []]), /haven't answered/);
  assert.equal(Exam.unfinished(MATCH, [["a1"], ["b1"]]), "1 place is still empty.");
  assert.equal(Exam.unfinished(MATCH, [["a1"], []]), "2 places are still empty.");
  assert.equal(Exam.unfinished(MATCH, [["a1", "a2"], ["b1"]]), "");
  assert.match(Exam.unfinished(LAB, [true]), /Check your work/);
});

test("the score counts every question, reached or not", () => {
  const sitting = short([choose("1"), choose("2"), choose("3"), MATCH]).start({ now: NOW });
  sitting.answer(sitting.question.right || [["a1", "a2"], ["b1"]]);
  const { score, right, part, wrong, items } = sitting.finish(NOW + 60000);
  assert.deepEqual([score, right, part, wrong, items.length], [25, 1, 0, 3, 4]);
  assert.ok(sitting.over);
});

test("the clock starts at the full time, and the time taken never goes past it", () => {
  const sitting = short([choose("1")]).start({ now: NOW });
  assert.equal(sitting.left(NOW), 12 * 60000);
  assert.equal(sitting.left(NOW + 60000), 11 * 60000);
  assert.equal(sitting.finish(NOW + 99 * 60000).took, 12 * 60000);
});

test("a saved test carries on where it was, with the clock still running", () => {
  const exam = short([choose("1"), choose("2"), choose("3")]);
  const first = exam.start({ now: NOW });
  first.answer(["yes"]);
  const saved = JSON.parse(JSON.stringify(first.save()));
  const again = exam.resume(saved, NOW + 5 * 60000);
  assert.equal(again.number, 1);
  assert.deepEqual(again.question, first.question);
  assert.equal(again.left(NOW + 5 * 60000), 7 * 60000);
  assert.equal(sit(again, () => ["yes"], NOW + 6 * 60000).score, 100);
});

test("a saved test is dropped when the time is up or the questions have changed", () => {
  const exam = short([choose("1"), choose("2")]);
  const saved = exam.start({ now: NOW }).save();
  assert.equal(exam.resume(saved, NOW + 12 * 60000), null);
  assert.equal(short([choose("1"), choose("changed")]).resume(saved, NOW), null);
  assert.equal(exam.resume(null, NOW), null);
  assert.equal(exam.resume(undefined, NOW), null);
});

test("a guide's test always has its labs and matching", () => {
  const exam = short([LAB, MATCH, ...Array.from({ length: 12 }, (_, i) => choose("q" + i))], 5);
  for (let seed = 0; seed < 50; seed += 1) {
    const { order } = exam.start({ random: seeded(seed) });
    assert.equal(order.length, 5);
    assert.ok(order.some((place) => exam.at(place).lab) && order.some((place) => exam.at(place).targets));
  }
});

test("a guide's test says when a question is in only one version", () => {
  const only = (question) => short([question]).start().only;
  assert.equal(only(choose("both")), "");
  assert.equal(only(choose("old", ["yes"], { v20: 0 })), "v1.1");
  assert.equal(only(choose("new", ["yes"], { v11: 0 })), "v2.0");
});

const many = (n, extra) => Array.from({ length: n }, (_, i) => choose("q" + i, ["yes"], extra));
const full = new Exam({ id: "all", minutes: 120, count: 100, most: 2, versions: VERSIONS, exams: [guide(1, [LAB, LAB, LAB, ...many(70)]), guide(2, many(60)), guide(3, many(60, { v20: 0 }), 0)], labs: {} });

test("a full exam gives each section its share, and reports on each", () => {
  const sitting = full.start({ version: "v11", random: seeded(1) });
  assert.equal(sitting.order.filter((place) => full.at(place).lab).length, 2);
  assert.ok(sitting.order.every((place) => place[0] !== 2), "a question that isn't in v1.1 was drawn");
  const { sections, topics } = sit(sitting, (question) => (question.right ? question.right : [true]));
  assert.deepEqual(sections, [{ name: "One", share: 50, score: 100 }, { name: "Two", share: 50, score: 100 }]);
  assert.deepEqual(topics.map(({ topic, number, score }) => [topic, number, score]), [["Guide 1", 1, 100], ["Guide 2", 2, 100]]);
});

test("the version offered first is the last one taken, if it can still be taken", () => {
  const name = (last, date) => full.usual(last, Date.parse(date)).name;
  assert.equal(name(undefined, "2026-12-28T00:00:00Z"), "v1.1");
  assert.equal(name("v2.0", "2026-12-28T00:00:00Z"), "v2.0");
  assert.equal(name("v1.1", "2027-03-01T00:00:00Z"), "v2.0");
  assert.equal(short([choose("1")]).usual(undefined), null);
});
