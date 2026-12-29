// The rules of a practice test: which questions are drawn, how long is left, what a saved test needs to
// carry on, and what every answer scores. There is no page code here. exam.js draws it.
//
//   const exam = new Exam(data);                       // as templates/components/exam.html writes it
//   const sitting = exam.start({ version: "v20" });    // or exam.resume(saved)
//   sitting.answer(["VLAN 10"]);                       // moves on to the next question
//   sitting.finish();                                  // { score, right, part, wrong, took, ... }
//
// A guide's test has no versions, and takes `count` of its own questions. The full exam draws from every
// guide for one version of the exam, with each section given the share Cisco gives it.
//
// An answer is a list. Multiple choice: the options chosen. Matching: a list of items for each target. A
// lab: whether each task is done. The time and the shuffling can be passed in, so tests can fix both.
(function (root) {
  "use strict";

  const NUMBERS = ["none", "one", "two", "three", "four"];
  const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");
  const same = (a, b) => a.length === b.length && a.every((item) => b.includes(item));
  const percent = (list) => Math.round((100 * list.reduce((sum, points) => sum + points, 0)) / list.length);

  function shuffle(list, random = Math.random) {
    const items = [...list];
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function printOf(text) {
    let print = 5381;
    for (let i = 0; i < text.length; i += 1) print = (print * 33 + text.charCodeAt(i)) % 4294967296;
    return print;
  }

  // Between 0 and 1. Labs and matching can earn part of a mark.
  function points(question, answer) {
    if (!answer) return 0;
    if (question.right) return same(answer, question.right) ? 1 : 0;
    if (question.lab) return answer.filter(Boolean).length / answer.length;
    const total = question.targets.flatMap((target) => target.items).length;
    return question.targets.reduce((sum, target, at) => sum + (answer[at] || []).filter((item) => target.items.includes(item)).length, 0) / total;
  }

  // What to say about an answer that isn't finished, or "" if it is.
  function unfinished(question, answer) {
    // Saying which tasks aren't done would give the answer away.
    if (question.lab) return "Check your work in this lab first.";
    const nothing = "You haven't answered this question.";
    if (question.right) {
      const wanted = question.right.length;
      if (!answer.length) return nothing;
      return answer.length === wanted ? "" : "This question wants " + NUMBERS[wanted] + " answers, and you've chosen " + (NUMBERS[answer.length] || answer.length) + ".";
    }
    const places = question.targets.flatMap((target) => target.items).length;
    const empty = places - answer.flat().length;
    if (empty === places) return nothing;
    return empty ? plural(empty, "place") + (empty === 1 ? " is" : " are") + " still empty." : "";
  }

  class Exam {
    constructor(data) {
      this.data = data;
      this.versions = data.versions;
      this.length = data.minutes * 60000;
      // Changes when the questions do, so a saved test isn't matched to the wrong ones.
      this.print = printOf(JSON.stringify(data));
    }

    // Questions are known by their place: [guide, question].
    at([guide, question]) {
      return this.data.exams[guide].questions[question];
    }

    // Which section of a version a question belongs to, counting from 1. 0 means it isn't in that version.
    sectionOf(place, version) {
      const own = this.at(place)[version];
      return own === undefined ? this.data.exams[place[0]][version] : own;
    }

    // The one version of the CCNA that has a question, by name. "" if both do. The other exams only have one
    // version, so they don't say.
    onlyIn(place) {
      if (["v20", "v11"].every((id) => this.sectionOf(place, id) === undefined)) return "";
      return !this.sectionOf(place, "v20") ? "v1.1" : !this.sectionOf(place, "v11") ? "v2.0" : "";
    }

    // The version they took last time, by name, or else the first that can still be taken.
    usual(last, now = Date.now()) {
      const open = this.versions.filter((one) => now < new Date(one.until + "T23:59:59").getTime());
      return open.find((one) => one.name === last) || open[0] || null;
    }

    draw(version, random) {
      const { data } = this;
      const at = (place) => this.at(place);
      const places = shuffle(data.exams.flatMap((exam, i) => exam.questions.map((question, j) => [i, j])), random);
      const labs = places.filter((place) => at(place).lab);
      const rest = places.filter((place) => !at(place).lab);
      if (!version) {
        const matching = rest.filter((place) => at(place).targets);
        return shuffle([...labs, ...matching, ...rest.filter((place) => at(place).right)].slice(0, data.count), random);
      }
      const picked = labs.filter((place) => this.sectionOf(place, version.id)).slice(0, data.most);
      version.sections.forEach((section, i) => {
        const mine = (place) => this.sectionOf(place, version.id) === i + 1;
        picked.push(...rest.filter(mine).slice(0, section.share - picked.filter(mine).length));
      });
      return shuffle(picked, random);
    }

    start({ version = "", now = Date.now(), random = Math.random } = {}) {
      const found = this.versions.find((one) => one.id === version) || null;
      return new Sitting(this, { order: this.draw(found, random), version: found ? found.id : "", answers: [], began: now, ends: now + this.length });
    }

    // Carries on with what a sitting's save() gave, or null if the time is up or the questions have changed.
    resume(saved, now = Date.now()) {
      return saved && saved.print === this.print && saved.ends > now ? new Sitting(this, saved) : null;
    }
  }

  class Sitting {
    constructor(exam, { order, version, answers, began, ends }) {
      Object.assign(this, { exam, order, began, ends, over: false });
      this.version = exam.versions.find((one) => one.id === version) || null;
      this.answers = [...answers];
    }

    // The question being asked, counting from 0.
    get number() {
      return this.answers.length;
    }

    get total() {
      return this.order.length;
    }

    get isLast() {
      return this.number === this.total - 1;
    }

    get question() {
      return this.exam.at(this.order[this.number]);
    }

    // In a guide's test, the one version of the CCNA that has this question. A full exam is all one version.
    get only() {
      return this.version ? "" : this.exam.onlyIn(this.order[this.number]);
    }

    left(now = Date.now()) {
      return this.ends - now;
    }

    unfinished(answer) {
      return unfinished(this.question, answer);
    }

    answer(given) {
      this.answers.push(given);
    }

    save() {
      const { order, answers, began, ends } = this;
      return { order, version: this.version ? this.version.id : "", answers, began, ends, print: this.exam.print };
    }

    // Ends the test, and marks it. Questions that weren't reached score nothing.
    finish(now = Date.now()) {
      const { exam, order, version } = this;
      this.over = true;
      const items = order.map((place, index) => {
        const { topic, guide } = exam.data.exams[place[0]];
        const question = exam.at(place);
        return { place, question, topic, guide, answer: this.answers[index], mark: points(question, this.answers[index]) };
      });
      const scoreOf = (some) => percent(some.map((item) => item.mark));
      const count = (test) => items.filter((item) => test(item.mark)).length;
      return {
        items,
        score: scoreOf(items),
        right: count((mark) => mark === 1),
        part: count((mark) => mark > 0 && mark < 1),
        wrong: count((mark) => mark === 0),
        took: Math.min(exam.length, now - this.began),
        // The real report gives a score for each section of the exam.
        sections: version ? version.sections.map(({ name, share }, i) => ({ name, share, score: scoreOf(items.filter((item) => exam.sectionOf(item.place, version.id) === i + 1)) })) : [],
        // Then by guide, so it's clear what to read again.
        topics: exam.data.exams.flatMap(({ topic, guide }, i) => {
          const mine = items.filter((item) => item.place[0] === i);
          return mine.length ? [{ topic, guide, number: i + 1, score: scoreOf(mine) }] : [];
        }),
      };
    }
  }

  Object.assign(Exam, { NUMBERS, plural, shuffle, printOf, points, unfinished });
  root.Exam = Exam;
})(typeof globalThis === "undefined" ? window : globalThis);
