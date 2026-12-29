// Practice rounds on the guides' questions: points, streaks, and what they remember that you know.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { pages, seeded, exams, quizzes, fullExams, Exam, Questions } = require("./site.js");

const all = [...exams, ...quizzes, ...fullExams];
const choose = (q, right = ["yes"]) => ({ q, right, wrong: ["no", "maybe", "never"], why: "." });
const MATCH = { q: "match", targets: [{ name: "A", items: ["a1", "a2"] }, { name: "B", items: ["b1"] }], why: "." };
const small = (count, extra = []) => new Exam({ id: "g", minutes: 1, count, most: 0, versions: [], labs: {}, exams: [{ id: "one", topic: "One", guide: "/one/", questions: [...Array.from({ length: count }, (_, at) => choose("q" + at)), ...extra] }] });
const right = (question) => question.right || question.targets.map(({ items }) => items);
const wrong = (question) => (question.right ? question.wrong.slice(0, question.right.length) : question.targets.map(() => []));
const start = (exam, saved, options) => {
  const questions = new Questions(exam, saved);
  return { questions, round: questions.start({ random: seeded(1), ...options }) };
};
const play = (round, reply) => {
  const said = [];
  do {
    let one;
    do one = round.answer(reply(round.question)); while (one.result === "wrong");
    said.push(one);
  } while (round.next());
  return said;
};

test("points grow with each right answer in a row", () => {
  const { questions, round } = start(small(4));
  assert.deepEqual(play(round, right).map(({ points }) => points), [10, 12, 14, 16]);
  assert.deepEqual([round.points, round.streak], [52, 4]);
  assert.deepEqual(round.finish(), { first: 4, missed: [], isBest: true });
  assert.equal(questions.best, 52);
  assert.equal(questions.known.size, 4);
});

test("a second try earns less and ends the streak, and a second miss gives the answer", () => {
  const { questions, round } = start(small(3));
  round.answer(right(round.question));
  round.next();
  assert.equal(round.answer(wrong(round.question)).result, "wrong");
  assert.equal(round.isSettled, false);
  assert.deepEqual(round.answer(right(round.question)), { result: "right", points: 5, share: 1 });
  assert.equal(round.streak, 0);
  round.next();
  round.answer(wrong(round.question));
  assert.deepEqual(round.answer(wrong(round.question)), { result: "missed", points: 0, share: 0 });
  assert.equal(round.isSettled, true);
  assert.equal(round.next(), null);
  assert.deepEqual(round.marks, ["first", "second", "missed"]);
  assert.equal(round.finish().missed.length, 2);
  assert.equal(questions.known.size, 1);
});

test("a round is ten questions, and the ones you don't know come first", () => {
  const exam = small(14);
  const { questions, round } = start(exam);
  assert.equal(round.asked.length, 10);
  play(round, right);
  const next = questions.start({ random: seeded(2) });
  assert.equal(next.asked.filter((one) => !round.asked.includes(one)).length, 4);
  assert.equal(new Set(next.asked).size, 10);
});

test("going over the ones you missed doesn't count as a best round", () => {
  const { questions, round } = start(small(3));
  play(round, wrong);
  const { missed } = round.finish();
  const again = questions.start({ only: missed, random: seeded(3) });
  play(again, right);
  assert.equal(again.finish().isBest, false);
  assert.equal(questions.best, 0);
  assert.equal(questions.known.size, 3);
});

test("what you know is saved, and forgotten when the question changes or you miss it", () => {
  const exam = small(3);
  const { questions, round } = start(exam);
  play(round, right);
  const saved = JSON.parse(JSON.stringify({ known: questions.save(), best: 36 }));
  assert.equal(new Questions(exam, saved).known.size, 3);
  exam.data.exams[0].questions[0].q = "changed";
  const later = start(exam, saved);
  assert.equal(later.questions.known.size, 2);
  play(later.round, wrong);
  assert.equal(later.questions.known.size, 0);
});

test("a timed test adds to what you know, except what it didn't get to", () => {
  const exam = small(3);
  const questions = new Questions(exam);
  questions.learn([{ place: [0, 0], answer: ["yes"], mark: 1 }, { place: [0, 1], answer: ["no"], mark: 0 }, { place: [0, 2], mark: 0 }]);
  assert.equal(questions.known.size, 1);
  assert.deepEqual(questions.topics, [{ topic: "One", guide: "/one/", known: 1, total: 3 }]);
});

test("matching counts as right only when it's all right, and labs aren't asked", () => {
  const { questions, round } = start(small(0, [MATCH, { q: "lab", lab: "x", why: "." }]));
  assert.equal(questions.all.length, 1);
  const some = round.answer([["a1"], ["b1"]]);
  assert.deepEqual([some.result, some.points], ["wrong", 0]);
  assert.equal(round.answer(right(MATCH)).points, 5);
});

test("every test on the site has a round that can be played and won", () => {
  assert.ok(all.length > 80);
  for (const { url, data } of all) {
    const exam = new Exam(data);
    const { questions, round } = start(exam);
    assert.equal(new Set(questions.all.map(({ id, print }) => id + print)).size, questions.all.length, url + " has two questions with the same print");
    assert.equal(play(round, right).filter(({ result }) => result !== "right").length, 0, url);
    assert.ok(pages.find((one) => one.url === url).html.includes("data-round-start"), url + " has nowhere to start a round");
  }
});

test("a guide's round and the full practice exam agree on what you know", () => {
  for (const [guides, full] of [[exams.filter(({ data }) => data.id !== "all"), exams.find(({ data }) => data.id === "all")], ...fullExams.map((one) => [quizzes.filter(({ data }) => one.data.exams.some(({ id }) => id === data.id)), one])]) {
    const { data } = guides[0];
    const { questions, round } = start(new Exam(data));
    play(round, right);
    const known = new Questions(new Exam(full.data), { known: questions.save() }).known.size;
    assert.equal(known, questions.known.size, data.id + " and " + full.data.id);
  }
});
