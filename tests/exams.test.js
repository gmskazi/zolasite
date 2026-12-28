// The questions in data/exams.toml, as the pages carry them.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { exams, pages, seeded, Exam } = require("./site.js");

const { data: all } = exams.find(({ data }) => data.id === "all");
const DRAWS = 300;

// Collects every problem, so one run shows them all.
function none(problems) {
  assert.equal(problems.length, 0, "\n" + problems.join("\n"));
}

const questions = all.exams.flatMap((exam) => exam.questions.map((question) => ({ exam, question, where: exam.id + ": " + question.q })));

test("every question is complete", () => {
  none(questions.flatMap(({ question, where }) => {
    const wrong = [];
    const say = (test_, message) => { if (!test_) wrong.push(where + "\n  " + message); };
    const kinds = ["right", "targets", "lab"].filter((kind) => question[kind]);
    say(question.why, "has no explanation (`why`)");
    say(kinds.length === 1, "should have one of `right`, `targets` and `lab`, and has " + (kinds.join(" and ") || "none"));
    for (const line of (question.exhibit || "").split("\n")) say(line.length <= 82, "has an exhibit line over 82 characters: " + line);
    const texts = [question.q, question.why, ...(question.right || []), ...(question.wrong || []), ...(question.targets || []).flatMap((target) => [target.name, ...target.items]), ...(question.extra || [])];
    for (const text of texts) say(text.split("`").length % 2, "has a ` without a partner: " + text);
    return wrong;
  }));
});

test("every option is different, and the number to choose is clear", () => {
  none(questions.filter(({ question }) => question.right).flatMap(({ question, where }) => {
    const { right, wrong, q } = question;
    const options = [...right, ...wrong];
    const found = [];
    if (new Set(options).size !== options.length) found.push(where + "\n  has the same option twice");
    if (!right.length) found.push(where + "\n  has no right answer");
    if (right.length === 1 && options.length !== 4) found.push(where + "\n  should have four options");
    if (right.length > 1 && (right.length !== 2 || options.length !== 5 || !/two/i.test(q))) found.push(where + "\n  should say \"two\", and have two right options out of five");
    return found;
  }));
});

test("every item to match is different", () => {
  none(questions.filter(({ question }) => question.targets).flatMap(({ question, where }) => {
    const items = [...question.targets.flatMap((target) => target.items), ...(question.extra || [])];
    return new Set(items).size === items.length ? [] : [where + "\n  has the same item twice"];
  }));
});

test("every section number exists in its version", () => {
  none(all.versions.flatMap((version) => questions.flatMap(({ exam, question, where }) => {
    const section = question[version.id] === undefined ? exam[version.id] : question[version.id];
    return Number.isInteger(section) && section >= 0 && section <= version.sections.length ? [] : [where + "\n  has " + version.id + " = " + section + ", and " + version.name + " has " + version.sections.length + " sections"];
  })));
});

test("every version's sections add up to 100", () => {
  for (const { name, sections } of all.versions) assert.equal(sections.reduce((sum, section) => sum + section.share, 0), 100, name);
});

for (const version of all.versions) {
  test("a full " + version.name + " exam can always be drawn", () => {
    const exam = new Exam(all);
    for (let seed = 0; seed < DRAWS; seed += 1) {
      const { order } = exam.start({ version: version.id, random: seeded(seed) });
      assert.equal(order.length, all.count);
      assert.equal(new Set(order.map(String)).size, all.count, "a question was drawn twice");
      version.sections.forEach((section, i) => {
        assert.equal(order.filter((place) => exam.sectionOf(place, version.id) === i + 1).length, section.share, section.name);
      });
      assert.ok(order.filter((place) => exam.at(place).lab).length <= all.most);
    }
  });
}

for (const { url, data } of exams.filter((one) => one.data.id !== "all")) {
  test("the test on " + url + " can always be drawn", () => {
    const exam = new Exam(data);
    for (let seed = 0; seed < 50; seed += 1) {
      const { order } = exam.start({ random: seeded(seed) });
      assert.equal(new Set(order.map(String)).size, data.count);
    }
    assert.equal(data.exams[0].guide, url, "`guide` should be this page");
  });
}

test("every guide with questions shows its test", () => {
  const shown = exams.map(({ data }) => data.id);
  none(all.exams.filter((exam) => !shown.includes(exam.id)).map((exam) => exam.id + " has questions, and no guide shows them"));
  none(all.exams.filter((exam) => !pages.some((page) => page.url === exam.guide)).map((exam) => exam.id + " links to " + exam.guide + ", which isn't a page"));
});
