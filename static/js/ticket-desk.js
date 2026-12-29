// The rules of the fault tickets: which fault you get, what it's worth, and whether it's fixed. There is no page
// code here. tickets.js draws it. Each data file, such as data/tickets.toml, has a network and its faults.
//
//   const desk = new TicketDesk(data);           // as templates/tickets.html writes it
//   const ticket = desk.start(desk.deal(1));     // or desk.resume(saved)
//   ticket.session.run("SW1", "show vlan brief");
//   ticket.hint();                               // the next hint, which costs points
//   ticket.close();                              // { fixed, still, fresh }
//   ticket.score();                              // { base, hints, early, quick, total }
//
// A ticket is fixed when everything in `services` works again, whichever way you did it. That's checked on a copy
// of the network, so the check leaves nothing behind in a counter or a table. A copy of a Linux server restarts
// first, so a fix has to last.
(function (root) {
  "use strict";

  // Shares of what a ticket is worth: what each hint and each early close takes off, the least a fixed ticket can
  // be worth without its bonus, and the most that being quick adds.
  const HINT = 0.2;
  const EARLY = 0.1;
  const LEAST = 0.2;
  const QUICK = 0.5;

  function printOf(text) {
    let print = 5381;
    for (let i = 0; i < text.length; i += 1) print = (print * 33 + text.charCodeAt(i)) % 4294967296;
    return print;
  }

  // ---- The two kinds of network. Each has `build`, which gives the network with a fault in it and types `log` on
  // it again, and `broken`, which gives the services that don't work there. A page only loads one simulator.

  // Switches and routers, in the CCNA tickets.
  function cisco({ IOS }) {
    // It remembers what was typed, so it can be typed again after a reload.
    class Consoles extends IOS.Session {
      restart() {
        super.restart();
        this.log = [];
      }

      run(device, text) {
        this.log.push([device, text]);
        return super.run(device, text);
      }
    }

    return {
      build({ data, words }, fault, log) {
        const setup = Object.fromEntries(Object.entries(data.setup).map(([device, parts]) => [device, [...parts, ...[fault.break[device]].filter(Boolean)]]));
        const session = new Consoles({ lab: { ...data.network, logs: fault.logs || {}, tasks: [], words }, setup });
        log.forEach(([device, text]) => session.run(device, text));
        return session;
      },
      broken: ({ data }, { net }) => data.services.filter(({ check }) => !IOS.taskDone(net, { state: [check] })),
    };
  }

  // Linux servers, in every other series. The session already remembers what was typed.
  function linux({ RHEL }) {
    class Servers extends RHEL.Session {
      // `join` is what the servers need once they can all reach each other, and then the fault goes in. An Ansible
      // project is run once after that, so its servers look the way the broken project leaves them.
      restart() {
        super.restart();
        for (const steps of [this.lab.join || {}, this.lab.break]) {
          for (const [name, text] of Object.entries(steps)) {
            const m = this.world.machines.get(name);
            const { status, err } = RHEL.quiet(m, m.user("root"), text);
            if (status) (this.faults = this.faults || []).push(name + ": " + (err || "status " + status));
          }
        }
        const { user, consoles, grade } = this.lab;
        const control = this.world.machines.get(consoles[0]);
        if (grade) RHEL.quiet(control, control.user(user), grade.run);
        Object.assign(this.world, { text: "", notes: [] });
      }
    }

    return {
      build({ data, words }, fault, log) {
        const { network, services, setups } = data;
        // Each service is a task, so the session can check them. The first one has every fix, for the words to tap.
        const tasks = services.map(({ check }, index) => ({ on: network.consoles[0], check, answer: index ? "" : words.join("\n") }));
        return new Servers({ lab: { ...network, break: fault.break, tasks }, setups }, { plain: true, log });
      },
      broken({ data }, session) {
        const { passed } = session.marks();
        return data.services.filter((service, index) => !passed[index]);
      },
    };
  }

  class TicketDesk {
    constructor(data) {
      this.data = data;
      this.levels = data.levels;
      this.kind = (data.network.servers ? linux : cisco)(root);
      // Changes when the network or a fault does, so what was typed isn't replayed on the wrong one.
      this.print = printOf(JSON.stringify([data.network, data.setup, data.faults]));
      // The words on offer first when you tap on a phone. They're from every fault, so they give nothing away.
      this.words = data.faults.flatMap(({ fix }) => fix.map(({ commands }) => commands));
    }

    // Levels count from 1.
    at(level) {
      return this.data.faults.filter((fault) => fault.level === level);
    }

    // The ones at a level that aren't in `best`.
    left(level, best) {
      return this.at(level).filter(({ id }) => !best[id]);
    }

    // The first level with something left to fix, or the hardest once there's nothing.
    next(best) {
      const found = this.levels.findIndex((level, index) => this.left(index + 1, best).length);
      return found < 0 ? this.levels.length : found + 1;
    }

    // Picks a fault. The ones you haven't fixed come first, and never the `last` one if there's another.
    deal(level, { best = {}, last = "", random = Math.random } = {}) {
      const left = this.left(level, best);
      const from = left.length ? left : this.at(level);
      const others = from.filter(({ id }) => id !== last);
      const pool = others.length ? others : from;
      return pool[Math.floor(random() * pool.length)];
    }

    start(fault, now = Date.now()) {
      return new Ticket(this, { fault: fault.id, began: now, hints: 0, early: 0, log: [] });
    }

    // Carries on with what save() gave, or null if there's nothing to carry on with.
    resume(saved) {
      return saved && saved.print === this.print ? new Ticket(this, saved) : null;
    }
  }

  class Ticket {
    constructor(desk, { fault, began, hints, early, log }) {
      Object.assign(this, { desk, began, hints, early, old: log, ended: null });
      this.fault = desk.data.faults.find(({ id }) => id === fault);
      this.level = desk.levels[this.fault.level - 1];
    }

    // The network is built when it's first needed.
    get session() {
      if (!this.live) this.live = this.build(this.old);
      return this.live;
    }

    build(log) {
      return this.desk.kind.build(this.desk, this.fault, log);
    }

    took(now = Date.now()) {
      return Math.max(0, (this.ended || now) - this.began);
    }

    // The hints you've seen.
    get shown() {
      return this.fault.hints.slice(0, this.hints);
    }

    hint() {
      if (this.hints < this.fault.hints.length) this.hints += 1;
      return this.shown[this.hints - 1];
    }

    // What the ticket is worth if it's fixed now, and how that adds up. `hints` and `early` are what they cost.
    score(now = Date.now()) {
      const { points, minutes } = this.level;
      const part = (share) => Math.round(points * share);
      const kept = Math.max(part(LEAST), points - part(HINT) * this.hints - part(EARLY) * this.early);
      const hints = Math.min(points - kept, part(HINT) * this.hints);
      const quick = Math.round(points * QUICK * Math.max(0, 1 - this.took(now) / (minutes * 60000)));
      return { base: points, hints, early: points - kept - hints, quick, total: kept + quick };
    }

    get cost() {
      return { hint: Math.round(this.level.points * HINT), early: Math.round(this.level.points * EARLY) };
    }

    // The services that don't work.
    broken() {
      return this.desk.kind.broken(this.desk, this.build(this.session.log));
    }

    // Closes the ticket if everything works. If not, it costs points: `still` is what this fault broke, and `fresh`
    // is what worked when the ticket came in.
    close(now = Date.now()) {
      const broken = this.broken();
      if (broken.length) this.early += 1;
      else this.ended = now;
      const ours = ({ id }) => this.fault.breaks.includes(id);
      return { fixed: !broken.length, still: broken.filter(ours), fresh: broken.filter((one) => !ours(one)) };
    }

    // Hands the ticket back without fixing it.
    giveUp(now = Date.now()) {
      this.ended = now;
    }

    save() {
      const { fault, began, hints, early, desk } = this;
      return { fault: fault.id, began, hints, early, log: this.live ? this.live.log : this.old, print: desk.print };
    }
  }

  root.TicketDesk = TicketDesk;
})(typeof globalThis === "undefined" ? window : globalThis);
