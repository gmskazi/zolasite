// The rules of a hands-on practice exam: how long is left, what a saved one needs to carry on, and how it's
// marked. There is no page code here. paper.js draws it, and rhel-session.js has the servers.
//
//   const paper = new Paper(data);          // as templates/components/paper.html writes it
//   const sitting = paper.start();          // or paper.resume(saved)
//   sitting.session.run("servera", "...");  // tasks can be done in any order
//   sitting.finish();                       // { score, items, failed, runs, took }
//
// As in the real exam, nothing says whether a task is right until the end. Then every server restarts, and each
// task is checked, so a change that doesn't last scores nothing. An RHCE exam also has `grade` in data/rhce.toml: the
// managed nodes are built again, the playbooks are run on them, and `runs` has what each one printed.
(function (root) {
  "use strict";

  function printOf(text) {
    let print = 5381;
    for (let i = 0; i < text.length; i += 1) print = (print * 33 + text.charCodeAt(i)) % 4294967296;
    return print;
  }

  class Paper {
    constructor(data) {
      this.data = data;
      this.length = data.lab.minutes * 60000;
      // Changes when the tasks do, so what was typed isn't replayed on the wrong ones.
      this.print = printOf(JSON.stringify(data.lab));
    }

    start(now = Date.now()) {
      return new Sitting(this, { began: now, ends: now + this.length, log: [], at: 0, flags: [] });
    }

    // Carries on with what save() gave, or null if the time is up or the tasks have changed.
    resume(saved, now = Date.now()) {
      return saved && saved.print === this.print && saved.ends > now ? new Sitting(this, saved) : null;
    }
  }

  class Sitting {
    constructor(paper, { began, ends, log, at, flags }) {
      Object.assign(this, { paper, began, ends, at, over: false });
      this.flags = new Set(flags);
      this.old = log;
    }

    // The servers are built when they're first needed. What was typed before is typed again.
    get session() {
      if (!this.live) this.live = new root.RHEL.Session(this.paper.data, { plain: true, log: this.old });
      return this.live;
    }

    get tasks() {
      return this.paper.data.lab.tasks;
    }

    left(now = Date.now()) {
      return this.ends - now;
    }

    // Marks a task as one you've finished. It's only for keeping track, and doesn't count for anything.
    flag(index, on) {
      if (on) this.flags.add(index);
      else this.flags.delete(index);
    }

    save() {
      const { began, ends, at, flags, paper } = this;
      return { began, ends, at, flags: [...flags], log: this.live ? this.live.log : this.old, print: paper.print };
    }

    finish(now = Date.now()) {
      this.over = true;
      const { failed, runs, passed } = this.session.marks();
      const items = this.tasks.map((task, index) => ({ task, passed: passed[index] }));
      return { items, failed, runs, score: Math.round((100 * passed.filter(Boolean).length) / passed.length), took: Math.min(this.paper.length, now - this.began) };
    }
  }

  root.Paper = Paper;
})(typeof globalThis === "undefined" ? window : globalThis);
