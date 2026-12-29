// Breaks the network with every fault, checks that it breaks what its ticket says, then fixes it as a reader would.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { page, pages, dataIn, seeded, text, IOS, TicketDesk } = require("./site.js");
const { REJECTED, TYPED, tap } = require("./tapping.js");

const URL = "/labs/ccna-fault-tickets/";
const { html } = page(URL);
const [data] = dataIn(html, "data-tickets>");
const desk = new TicketDesk(data);
const named = (id) => data.faults.find((fault) => fault.id === id);
const ids = (services) => services.map(({ id }) => id);

// A ticket for the network with nothing wrong in it.
const healthy = () => {
  const none = { ...data.faults[0], id: "none", breaks: [], break: {} };
  return new TicketDesk({ ...data, faults: [none] }).start(none, 0);
};

// Types lines on a device. Everything has to be accepted.
function enter(session, on, lines) {
  for (const line of lines.trim().split("\n")) {
    const { out, error } = session.run(on, line);
    assert.equal(error, null, line);
    assert.ok(!REJECTED.test(out), on + " turned down \"" + line + "\":\n" + out);
  }
}

function repair(ticket) {
  for (const { on, commands } of ticket.fault.fix) enter(ticket.session, on, commands);
}

test("everything works when nothing is broken", () => {
  assert.deepEqual(ids(healthy().broken()), []);
});

test("every device takes the whole network setup", () => {
  const session = new IOS.Session({ lab: { ...data.network, tasks: [] }, setup: {} });
  for (const [device, parts] of Object.entries(data.setup)) {
    if (!data.network.consoles.includes(device)) continue;
    enter(session, device, "enable\nconfigure terminal\n" + parts.join("\n"));
  }
});

test("the faults are filled in", () => {
  assert.equal(new Set(ids(data.faults)).size, data.faults.length, "two faults share an id");
  const services = ids(data.services);
  const visible = text(html.replace(/<script[\s\S]*?<\/script>/g, ""));
  data.levels.forEach((level, index) => assert.ok(desk.at(index + 1).length > 1, level.name + " needs more faults"));
  for (const { id, level, title, about, from, text: said, breaks, hints, guide } of data.faults) {
    assert.ok(data.levels[level - 1], id + " has no level");
    assert.ok(title && about && from && said, id + " is missing some words");
    assert.equal(hints.length, 3, id + " needs three hints");
    assert.ok(breaks.length && breaks.every((one) => services.includes(one)), id + " breaks something that isn't in services");
    assert.ok(pages.some(({ url }) => url === data.guides[guide].url), id + " links to a guide that isn't there");
    assert.ok(!visible.includes(title), "the page gives away " + id);
  }
});

for (const fault of data.faults) {
  test("fault " + fault.id + ": it breaks what the ticket says, and the fix works", () => {
    const ticket = desk.start(fault, 0);
    for (const [device, lines] of Object.entries(fault.break)) enter(healthy().session, device, "enable\nconfigure terminal\n" + lines);
    assert.deepEqual(ids(ticket.broken()), fault.breaks);
    repair(ticket);
    assert.deepEqual(ticket.close(1000), { fixed: true, still: [], fresh: [] });
  });

  test("fault " + fault.id + ": its hints use commands that work", () => {
    const { session } = desk.start(fault, 0);
    const commands = fault.hints.join("\n").match(/\bshow(?: (?!(?:on|and|in|for)\b)[\w/|-]+(?:\.\d+)?)+/g) || [];
    for (const command of commands) {
      const works = data.network.consoles.some((device) => {
        session.run(device, "enable");
        return !REJECTED.test(session.run(device, command).out);
      });
      assert.ok(works, "nothing takes \"" + command + "\"");
    }
  });

  test("fault " + fault.id + ": its fix can be tapped", () => {
    const { session } = desk.start(fault, 0);
    for (const { on, commands } of fault.fix) {
      for (const line of commands.trim().split("\n").map((one) => one.trim())) {
        const typed = tap(session, on, line);
        // Nobody can offer the name of a VLAN, because you make it up.
        assert.ok(!typed.length || TYPED.test(line) || line.startsWith("name "), "\"" + line + "\" needs typing: " + typed.join(" "));
        session.run(on, line);
      }
    }
  });
}

test("a PC offers the names it can ping", () => {
  const { session } = desk.start(named("port-shut"), 0);
  assert.ok(session.offers("PC1", "ping ").words.includes("www.example.com"));
});

// ---- The rules

test("hints and closing early cost points, and being quick earns them", () => {
  const ticket = desk.start(desk.at(1)[0], 0);
  const minutes = data.levels[0].minutes * 60000;
  assert.deepEqual(ticket.score(0), { base: 100, hints: 0, early: 0, quick: 50, total: 150 });
  assert.equal(ticket.score(minutes / 2).quick, 25);
  assert.equal(ticket.score(minutes * 9).total, 100, "being slow costs nothing but the bonus");
  assert.equal(ticket.hint(), ticket.fault.hints[0]);
  assert.equal(ticket.close(minutes).fixed, false);
  assert.deepEqual(ticket.score(minutes), { base: 100, hints: 20, early: 10, quick: 0, total: 70 });
});

test("a ticket is always worth something", () => {
  const ticket = desk.start(desk.at(3)[0], 0);
  for (let turn = 0; turn < 5; turn += 1) ticket.hint();
  assert.equal(ticket.hints, 3, "there are only three hints to pay for");
  ticket.early = 9;
  const { base, hints, early, total } = ticket.score(1e9);
  assert.equal(total, 40);
  assert.equal(base - hints - early, total, "the breakdown has to add up");
});

test("the clock stops when a ticket is closed or handed back", () => {
  const fixed = desk.start(named("port-shut"), 0);
  repair(fixed);
  fixed.close(5000);
  assert.equal(fixed.took(90000), 5000);
  const back = desk.start(named("port-shut"), 0);
  back.giveUp(7000);
  assert.equal(back.took(90000), 7000);
});

test("closing a ticket says what you broke on the way", () => {
  const ticket = desk.start(named("switch-gateway"), 0);
  repair(ticket);
  enter(ticket.session, "R2", "enable\nconfigure terminal\ninterface g0/2\nshutdown\nend");
  const { fixed, still, fresh } = ticket.close(1000);
  assert.equal(fixed, false);
  assert.deepEqual(still, []);
  assert.deepEqual(ids(fresh), ["staff-web", "guest-web"]);
});

test("letting guests into the staff network doesn't count as a fix", () => {
  const ticket = desk.start(named("acl-permit"), 0);
  enter(ticket.session, "R1", "enable\nconfigure terminal\ninterface g0/0.20\nno ip access-group GUESTS-IN in\nend");
  assert.deepEqual(ids(ticket.close(1000).fresh), ["guest-blocked"]);
});

test("another way to fix a fault counts too", () => {
  const ticket = desk.start(named("acl-permit"), 0);
  enter(ticket.session, "R1", "enable\nconfigure terminal\nip access-list extended GUESTS-IN\npermit ip any any\nend");
  assert.equal(ticket.close(1000).fixed, true);
});

test("checking a ticket leaves nothing behind", () => {
  const ticket = desk.start(named("switch-gateway"), 0);
  const look = () => { ticket.session.run("R2", "enable"); return ticket.session.run("R2", "show ip nat translations").out; };
  const before = look();
  ticket.close(1000);
  assert.equal(look(), before);
});

test("unfixed faults are dealt first, and never the same one twice in a row", () => {
  const random = seeded(7);
  const best = {};
  const total = desk.at(2).length;
  let last = "";
  for (let turn = 0; turn < total; turn += 1) {
    const fault = desk.deal(2, { best, last, random });
    assert.ok(!best[fault.id], fault.id + " came up again");
    best[fault.id] = { points: 1 };
    last = fault.id;
  }
  assert.equal(desk.left(2, best).length, 0);
  for (let turn = 0; turn < 50; turn += 1) {
    const { id } = desk.deal(2, { best, last, random });
    assert.notEqual(id, last);
    last = id;
  }
});

test("the next level is the first with something left", () => {
  const all = (level) => Object.fromEntries(desk.at(level).map(({ id }) => [id, { points: 1 }]));
  assert.equal(desk.next({}), 1);
  assert.equal(desk.next(all(1)), 2);
  assert.equal(desk.next({ ...all(1), ...all(2), ...all(3) }), 3);
});

test("an open ticket carries on after a reload", () => {
  const ticket = desk.start(named("wrong-vlan"), 1000);
  ticket.hint();
  ticket.close(2000);
  repair(ticket);
  const saved = JSON.parse(JSON.stringify(ticket.save()));
  const again = desk.resume(saved);
  assert.deepEqual([again.fault.id, again.hints, again.early, again.took(4000)], ["wrong-vlan", 1, 1, 3000]);
  assert.deepEqual(again.save(), saved, "saving before the network is built keeps what was typed");
  assert.equal(again.close(5000).fixed, true);
  assert.equal(desk.resume(null), null);
  assert.equal(desk.resume({ ...saved, print: 1 }), null, "the network has changed since");
});

test("starting again puts the fault back", () => {
  const ticket = desk.start(named("wrong-vlan"), 0);
  repair(ticket);
  ticket.session.restart();
  assert.deepEqual(ids(ticket.broken()), named("wrong-vlan").breaks);
  assert.deepEqual(ticket.save().log, []);
});

test("the Labs page and the troubleshooting guide link to the tickets", () => {
  for (const url of ["/labs/", "/blog/2026/ccna-troubleshooting/"]) assert.ok(page(url).html.includes(URL + '"'), url);
});
