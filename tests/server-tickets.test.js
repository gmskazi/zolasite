// The fault tickets that run on simulated servers: RHCSA, RHCE, CCNA Automation and CCNA Cybersecurity. Breaks the
// servers with every fault, checks that it breaks what its ticket says, then fixes it as a reader would.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ROOT, page, pages, dataIn, text, loadPython, TicketDesk } = require("./site.js");

const GAMES = ["rhcsa", "rhce", "ccna-automation", "ccna-cybersecurity"].map(function (name) {
  const url = "/labs/" + name + "-fault-tickets/";
  const { html } = page(url);
  const [data] = dataIn(html, "data-tickets>");
  return { name, url, html, data, desk: new TicketDesk(data), python: Boolean(data.network.needs?.includes("python")) };
});
// How a server turns down a command. A hint can print an error on purpose, so any other error is fine there.
const REJECTED = /command not found|isn't a form|No such file|cannot /;
const UNKNOWN = /command not found|isn't a form/;
const ids = (services) => services.map(({ id }) => id);
const ready = (game) => (game.python ? loadPython() : null);

// The servers with nothing wrong with them.
function healthy({ data }) {
  const none = { ...data.faults[0], id: "none", breaks: [], break: {} };
  return new TicketDesk({ ...data, faults: [none] }).start(none, 0);
}

function repair({ fault, session }) {
  for (const { on, commands } of fault.fix) {
    for (const line of commands.trim().split("\n")) {
      const { out, error } = session.run(on, line);
      assert.equal(error, null, "\"" + line + "\" broke the simulator");
      assert.ok(!REJECTED.test(out), on + " turned down \"" + line + "\":\n" + out);
    }
  }
}

for (const game of GAMES) {
  const { name, url, html, data, desk } = game;

  test(name + ": everything works when nothing is broken", async () => {
    await ready(game);
    const ticket = healthy(game);
    assert.equal(ticket.session.faults, undefined, "the setup didn't run cleanly");
    assert.deepEqual(ids(ticket.broken()), []);
  });

  test(name + ": the faults are filled in", () => {
    assert.equal(new Set(ids(data.faults)).size, data.faults.length, "two faults share an id");
    const services = ids(data.services);
    const visible = text(html.replace(/<script[\s\S]*?<\/script>/g, ""));
    data.levels.forEach((level, index) => assert.ok(desk.at(index + 1).length > 1, level.name + " needs more faults"));
    for (const { works, broken, id } of data.services) assert.ok(works && broken, id + " is missing some words");
    for (const { id, level, title, about, from, text: said, breaks, hints, guide, fix } of data.faults) {
      assert.ok(data.levels[level - 1], id + " has no level");
      assert.ok(title && about && from && said && fix.length, id + " is missing some words");
      assert.equal(hints.length, 3, id + " needs three hints");
      assert.ok(breaks.length && breaks.every((one) => services.includes(one)), id + " breaks something that isn't in services");
      assert.ok(pages.some((one) => one.url === data.guides[guide].url), id + " links to a guide that isn't there");
      assert.ok(!visible.includes(title), "the page gives away " + id);
    }
  });

  for (const fault of data.faults) {
    test(name + ", fault " + fault.id + ": it breaks what the ticket says, and the fix works", async () => {
      await ready(game);
      const ticket = desk.start(fault, 0);
      assert.equal(ticket.session.faults, undefined, "the fault didn't go in cleanly");
      assert.deepEqual(ids(ticket.broken()), fault.breaks);
      repair(ticket);
      assert.deepEqual(ticket.close(1000), { fixed: true, still: [], fresh: [] });
    });

    test(name + ", fault " + fault.id + ": its hints use commands that work", async () => {
      await ready(game);
      const { session } = desk.start(fault, 0);
      const commands = [...fault.hints[1].matchAll(/`([^`]+)`/g)].map((match) => match[1]);
      assert.ok(commands.length, "the second hint has nothing to type");
      for (const command of commands) {
        const works = data.network.consoles.some(function (server) {
          const { out, error } = session.run(server, command);
          return !error && !UNKNOWN.test(out);
        });
        assert.ok(works, "nothing takes \"" + command + "\"");
      }
    });
  }

  test(name + ": an open ticket carries on after a reload", async () => {
    await ready(game);
    const ticket = desk.start(data.faults[0], 1000);
    ticket.hint();
    repair(ticket);
    const saved = JSON.parse(JSON.stringify(ticket.save()));
    const again = desk.resume(saved);
    assert.deepEqual([again.fault.id, again.hints, again.took(4000)], [data.faults[0].id, 1, 3000]);
    assert.equal(again.close(5000).fixed, true);
  });

  // The tests load every script, and a page loads only the ones that its `needs` asks for.
  test(name + ": it works with only the scripts on its own page", (t) => {
    const names = [...html.matchAll(/<script src="\/js\/([\w-]+\.js)/g)].map((match) => match[1]);
    if (game.python) {
      assert.ok(names.includes("dev-python.js"), url + " doesn't load Python");
      return t.skip("Python only loads once, so its scripts are checked in the browser");
    }
    const alone = vm.createContext({ TextEncoder, TextDecoder, atob, btoa, URL, URLSearchParams });
    for (const file of names.filter((one) => /^(?:rhel|dev|soc|ticket-desk)/.test(one))) new vm.Script(fs.readFileSync(path.join(ROOT, "static/js", file), "utf8")).runInContext(alone);
    const ticket = new alone.TicketDesk(data).start(data.faults[0], 0);
    for (const { on, commands } of data.faults[0].fix) for (const line of commands.trim().split("\n")) ticket.session.run(on, line);
    assert.equal(ticket.close(1000).fixed, true);
  });
}

test("the Labs page links to every game", () => {
  for (const { url } of GAMES) assert.ok(page("/labs/").html.includes(url + '"'), url);
});
