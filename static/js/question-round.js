// The rules of a practice round on a guide's questions: what's asked, the points, and which questions the visitor
// knows. There is no page code here. rounds.js draws it, and exam-sitting.js has the rules of the timed test.
//
//   const questions = new Questions(exam, { known: { vlans: ["1x2y3z"] }, best: 40 });
//   const round = questions.start();
//   round.answer(["VLAN 10"]);     // { result: "right", points: 10, share: 1 }, and why is in round.question.why
//   round.next();                  // the next question, or null when that was the last
//   round.finish();                // { first, missed, isBest }
//
// A question is known once it's right first time. It's remembered by its guide and a print of what it says, so a
// guide's test and the full practice exam agree, and changing a question makes it unknown again. Labs aren't asked:
// the guides have those with their own tasks. The time and the shuffling can be passed in, so tests can fix both.
(function (root) {
  "use strict";

  const { points: shareOf, shuffle, printOf } = root.Exam;
  const SIZE = 10;
  const TRIES = 2;
  const FIRST = 10;
  const SECOND = 5;
  const IN_A_ROW = 2;

  class Questions {
    constructor(exam, { known = {}, best = 0 } = {}) {
      this.exam = exam;
      this.best = best;
      this.all = exam.data.exams.flatMap(({ id, topic, guide, questions }, i) => questions.flatMap((question, j) => (question.lab ? [] : [{
        place: [i, j], id, topic, guide, question, print: printOf(JSON.stringify([question.q, question.right || question.targets])).toString(36),
      }])));
      this.known = new Set(this.all.filter((one) => (known[one.id] || []).includes(one.print)));
    }

    // The prints of the known questions, for each guide.
    save() {
      const saved = {};
      for (const { id } of this.all) saved[id] = saved[id] || [];
      for (const { id, print } of this.known) saved[id].push(print);
      return saved;
    }

    // How many are known for each guide.
    get topics() {
      return this.exam.data.exams.flatMap(({ id, topic, guide }) => {
        const mine = this.all.filter((one) => one.id === id);
        return mine.length ? [{ topic, guide, known: mine.filter((one) => this.known.has(one)).length, total: mine.length }] : [];
      });
    }

    // Takes what a timed test found out. A question that wasn't reached says nothing about what they know.
    learn(items) {
      for (const { place, answer, mark } of items) {
        const found = answer && this.all.find((one) => String(one.place) === String(place));
        if (!found) continue;
        if (mark === 1) this.known.add(found);
        else this.known.delete(found);
      }
    }

    // Asks what they don't know first, and fills the round with what they do. `only` asks those questions and
    // nothing else, and doesn't count towards their best score.
    start({ only = null, random = Math.random } = {}) {
      const isKnown = (one) => this.known.has(one);
      const picked = only || [
        ...shuffle(this.all.filter((one) => !isKnown(one)), random),
        ...shuffle(this.all.filter(isKnown), random),
      ].slice(0, SIZE);
      return new Round(this, shuffle(picked, random), !only);
    }
  }

  class Round {
    constructor(questions, asked, counts) {
      // One mark for each question answered: "first", "second" or "missed".
      Object.assign(this, { questions, asked, counts, at: 0, tries: 0, points: 0, streak: 0, marks: [] });
    }

    get now() {
      return this.asked[this.at] || null;
    }

    get question() {
      return this.now && this.now.question;
    }

    // Whether this question is finished with, right or not.
    get isSettled() {
      return this.marks.length > this.at;
    }

    // "wrong" leaves another try, and "missed" doesn't. `share` is how much of the answer was right.
    answer(given) {
      const share = shareOf(this.question, given);
      this.tries += 1;
      if (share === 1) return { result: "right", points: this.settle(this.tries === 1 ? "first" : "second"), share };
      this.streak = 0;
      if (this.tries < TRIES) return { result: "wrong", points: 0, share };
      this.settle("missed");
      return { result: "missed", points: 0, share };
    }

    settle(mark) {
      const { known } = this.questions;
      const points = { first: FIRST + IN_A_ROW * this.streak, second: SECOND, missed: 0 }[mark];
      if (mark === "first") {
        this.streak += 1;
        known.add(this.now);
      } else {
        this.streak = 0;
        known.delete(this.now);
      }
      this.points += points;
      this.marks.push(mark);
      return points;
    }

    next() {
      this.at += 1;
      this.tries = 0;
      return this.question;
    }

    finish() {
      const isBest = this.counts && this.points > this.questions.best;
      if (isBest) this.questions.best = this.points;
      return {
        first: this.marks.filter((mark) => mark === "first").length,
        missed: this.asked.filter((one, at) => this.marks[at] !== "first"),
        isBest,
      };
    }
  }

  Object.assign(Questions, { SIZE, FIRST, SECOND, IN_A_ROW });
  root.Questions = Questions;
})(typeof globalThis === "undefined" ? window : globalThis);
