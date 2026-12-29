// The rules of practicing an app's shortcuts in the cheatsheet: what's asked, whether what was pressed is right,
// the points, and what the visitor knows. There is no page code here. board.js draws it.
//
//   const practice = new Practice(app, { shifted, saved });   // an app from Shortcuts.read
//   const round = practice.start();
//   round.question.does;                                      // "Split pane right"
//   round.press({ mods: ["Cmd"], key: "d" });                 // { result: "right", points: 10, ... }
//   round.finish();                                           // once round.question is null
//
// Keys are pressed one after another, never held, because a browser acts on Cmd+W before a page can stop it. A
// stroke is one key with the modifiers pressed before it, so Ctrl+Space then g is two strokes. `shifted` says which
// key makes a character, such as "|": "\\". The time and the shuffling can be passed in, so tests can fix both.
(function (root) {
  "use strict";

  const MODIFIERS = ["Ctrl", "Opt", "Shift", "Cmd"];
  const SIZE = 10;
  const TRIES = 2;
  const CHOICES = 4;
  const FIRST = 10;
  const SECOND = 5;
  const IN_A_ROW = 2;
  const QUICK = 5;
  const QUICK_TIME = 4000;

  const nameOf = (mods) => MODIFIERS.filter((one) => mods.includes(one)).join(" ");
  const fits = (wanted, stroke) => Boolean(wanted) && wanted.mods === nameOf(stroke.mods) && wanted.keys.includes(stroke.key);

  function shuffle(list, random) {
    const items = [...list];
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  // ["Ctrl", "Space", "P"] becomes [{ mods: "Ctrl", keys: ["space"] }, { mods: "Shift", keys: ["p"] }].
  function strokesOf(shortcut, shifted) {
    const strokes = [];
    let mods = [];
    shortcut.press.forEach(function (label, at) {
      if (MODIFIERS.includes(label)) {
        mods.push(label);
        return;
      }
      const isCapital = label.length === 1 && label !== label.toLowerCase();
      if (isCapital || shifted[label]) mods.push("Shift");
      const isLast = at === shortcut.press.length - 1;
      strokes.push({ mods: nameOf(mods), keys: isLast ? shortcut.keys : [shifted[label] || label.toLowerCase()] });
      mods = [];
    });
    return strokes;
  }

  class Practice {
    constructor(app, { shifted = {}, saved = null } = {}) {
      this.app = app;
      this.answers = app.shortcuts.map((shortcut) => ({ shortcut: shortcut, strokes: strokesOf(shortcut, shifted) }));

      // Two shortcuts that do the same thing are one question with two right answers.
      const questions = new Map();
      this.answers.forEach(function (answer) {
        const { does } = answer.shortcut;
        if (!questions.has(does)) questions.set(does, { does: does, answers: [] });
        questions.get(does).answers.push(answer);
      });
      this.questions = [...questions.values()];

      const { known = [], best = 0 } = saved || {};
      this.known = new Set(known.filter((does) => questions.has(does)));
      this.best = best;
    }

    save() {
      return { known: [...this.known], best: this.best };
    }

    // The shortcut that these strokes press, if there is one.
    find(strokes) {
      const found = this.answers.find((answer) => answer.strokes.length === strokes.length && answer.strokes.every((wanted, at) => fits(wanted, strokes[at])));
      return found ? found.shortcut : null;
    }

    uses(stroke) {
      return this.answers.some((answer) => answer.strokes.some((wanted) => fits(wanted, stroke)));
    }

    // Asks what they don't know first, and fills the round with what they do. `only` asks those questions and
    // nothing else, and doesn't count towards their best score.
    start({ only = null, random = Math.random, now = Date.now } = {}) {
      const isKnown = (question) => this.known.has(question.does);
      const picked = only || [
        ...shuffle(this.questions.filter((question) => !isKnown(question)), random),
        ...shuffle(this.questions.filter(isKnown), random),
      ].slice(0, SIZE);
      return new Round(this, { questions: shuffle(picked, random), counts: !only, now: now });
    }

    // For phones, which have no keyboard to press: one right answer among others. An app without enough of its
    // own borrows some from `others`.
    choicesFor(question, others, random = Math.random) {
      const pressOf = (shortcut) => shortcut.press.join("+");
      const taken = new Set(question.answers.map((answer) => pressOf(answer.shortcut)));
      const wrong = [...shuffle(this.app.shortcuts, random), ...shuffle(others, random)].filter(function (shortcut) {
        const isNew = !taken.has(pressOf(shortcut));
        taken.add(pressOf(shortcut));
        return isNew;
      });
      return shuffle([question.answers[0].shortcut, ...wrong.slice(0, CHOICES - 1)], random);
    }
  }

  class Round {
    constructor(practice, { questions, counts, now }) {
      Object.assign(this, { practice, questions, counts, now, points: 0, streak: 0, longest: 0 });
      // One for each question answered: "first", "second" or "shown".
      this.marks = [];
      this.ask();
    }

    ask() {
      this.asked = this.now();
      this.typed = [];
      this.tries = 0;
      this.isShown = false;
    }

    get question() {
      return this.questions[this.marks.length] || null;
    }

    // What to press next, once the answer has been given away.
    get hint() {
      if (!this.isShown) return null;
      return this.question.answers[0].strokes[this.typed.length];
    }

    // Whether this would be right so far. It doesn't count as pressing it.
    isNext(stroke) {
      const typed = [...this.typed, stroke];
      return this.question.answers.some((answer) => typed.every((one, at) => fits(answer.strokes[at], one)));
    }

    // "more" means right so far. "wrong" leaves another try and "shown" doesn't. `did` is what they pressed instead.
    press(stroke) {
      this.typed.push(stroke);
      const { typed } = this;
      const left = this.question.answers.filter((answer) => typed.every((one, at) => fits(answer.strokes[at], one)));
      if (left.some((answer) => answer.strokes.length === typed.length)) return this.settle();
      if (left.length) return { result: "more" };
      this.typed = [];
      return this.miss(this.practice.find(typed));
    }

    choose(shortcut) {
      return this.question.answers.some((answer) => answer.shortcut === shortcut) ? this.settle() : this.miss(shortcut);
    }

    // Gives the answer away. They still have to press it.
    show() {
      this.tries = TRIES;
      this.streak = 0;
      this.typed = [];
      this.isShown = true;
    }

    miss(did) {
      this.tries += 1;
      this.streak = 0;
      if (this.tries >= TRIES) this.isShown = true;
      return { result: this.isShown ? "shown" : "wrong", did: did };
    }

    settle() {
      const { does } = this.question;
      const { known } = this.practice;
      const isQuick = this.tries === 0 && this.now() - this.asked < QUICK_TIME;
      let points = 0;
      if (this.tries === 0) {
        points = FIRST + IN_A_ROW * this.streak + (isQuick ? QUICK : 0);
        this.streak += 1;
        this.longest = Math.max(this.longest, this.streak);
        known.add(does);
      } else {
        if (!this.isShown) points = SECOND;
        known.delete(does);
      }
      this.points += points;
      this.marks.push(this.tries === 0 ? "first" : this.isShown ? "shown" : "second");
      this.ask();
      return { result: "right", points: points, isQuick: isQuick };
    }

    finish() {
      const isBest = this.counts && this.points > this.practice.best;
      if (isBest) this.practice.best = this.points;
      return {
        first: this.marks.filter((mark) => mark === "first").length,
        missed: this.questions.filter((question, at) => this.marks[at] !== "first"),
        isBest: isBest,
      };
    }
  }

  root.Practice = Practice;
})(typeof globalThis === "undefined" ? window : globalThis);
