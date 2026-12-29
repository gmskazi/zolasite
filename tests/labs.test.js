// Works through every lab on the site by typing its own answers, as a reader would.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { labs, exams, read, page, IOS } = require("./site.js");

// What a lab tells the reader to use, where it isn't cisco123.
const PASSWORDS = { security: { enable: "cisco", ssh: "ChangeMe-Lab1" } };
// How a device turns down a command, apart from a ping that is meant to fail.
const REJECTED = /^\s*\^|^% (?:Invalid|Incomplete|Ambiguous)|not recognized|command not found|isn't a form/m;

// Types an answer one line at a time, with any password it's asked for. Gives the tasks it finished.
function type(session, id, task) {
  const { enable = "cisco123", ssh = "cisco123" } = PASSWORDS[id] || {};
  const ticked = [];
  const enter = function (line) {
    const result = session.run(task.on, line);
    assert.equal(result.error, null, line);
    assert.ok(/ping/.test(line) || !REJECTED.test(result.out), task.on + " turned down \"" + line + "\":\n" + result.out);
    ticked.push(...result.ticked);
  };
  for (const line of task.answer.trim().split("\n")) {
    const remote = /^ssh/.test(line);
    enter(line);
    for (let asked = session.asking(task.on), turn = 0; asked; asked = session.asking(task.on), turn += 1) {
      assert.ok(turn < 20, "\"" + line + "\" never stops asking");
      enter(/assword/.test(asked.text) ? (remote ? ssh : enable) : "");
    }
    if (remote) enter("exit");
  }
  return ticked;
}

test("there are labs to check", () => assert.ok(labs.length >= 18));

for (const { url, lab, setup } of labs) {
  test("lab " + lab.id + ": each answer finishes its own task", () => {
    const session = new IOS.Session({ lab, setup });
    assert.deepEqual(session.marks().flatMap((done, i) => (done ? [i + 1] : [])), [], "tasks done before starting, on " + url);
    lab.tasks.forEach((task, index) => {
      assert.ok(!session.done[index], "task " + (index + 1) + " was already ticked: " + task.text);
      const ticked = type(session, lab.id, task);
      assert.ok(ticked.includes(index), "task " + (index + 1) + " isn't ticked by its answer: " + task.text);
    });
    assert.equal(session.next, -1);
  });
}

const examLabs = new Map(exams.flatMap(({ data }) => Object.entries(data.labs)));

for (const [id, found] of examLabs) {
  test("exam lab " + id + ": the answers earn full marks", () => {
    const session = new IOS.Session(found, { plain: true });
    assert.ok(!session.marks().includes(true), "some tasks are done before starting");
    for (const task of found.lab.tasks) {
      // Only what's true at the end is marked, so a task that needs a command to be run can't be.
      assert.equal(task.ran, undefined, "an exam can't mark `ran`: " + task.text);
      type(session, id, task);
    }
    assert.deepEqual(session.marks().flatMap((done, i) => (done ? [] : [i + 1])), [], "tasks not done at the end");
  });
}

test("every lab in the data files is on a page", () => {
  const idsIn = (file) => [...read("data", file).matchAll(/^\[\[labs\]\]\s*\nid = "(.+?)"/gm)].map((match) => match[1]);
  assert.deepEqual(idsIn("labs.toml").sort(), labs.map(({ lab }) => lab.id).sort());
  assert.deepEqual(idsIn("exams.toml").sort(), [...examLabs.keys()].sort());
});

// The message is the one IOS 15.9 gives in Cisco Modeling Labs. Cisco's documentation leaves the command off Catalyst switches.
test("a minimum password length works on a router, and a switch doesn't have the command", () => {
  const session = new IOS.Session({ lab: { devices: { R1: "router", SW1: "switch" }, cables: [], hosts: {}, consoles: ["R1", "SW1"], tasks: [] }, setup: {} });
  const run = (device, line) => session.run(device, line).out;
  for (const device of ["R1", "SW1"]) { run(device, "enable"); run(device, "configure terminal"); }
  assert.equal(run("R1", "security passwords min-length 12"), "");
  assert.match(run("R1", "enable secret tooshort"), /^% Invalid Password length - must contain 12 to 25 characters\. Password configuration failed$/);
  assert.match(run("R1", "enable secret ThisOneIsFarTooLongForTheRouter"), /^% Invalid Password length/);
  assert.equal(run("R1", "enable secret LongEnoughForThis"), "");
  assert.match(run("SW1", "security passwords min-length 12"), REJECTED);
});

// ---- Phones, where a command is built by tapping what `offers` gives

// The parts of an answer nobody can offer, because they're made up, looked for, or on another machine.
const TYPED = /password|secret|^description|^banner|^(?:ssh|copy|ansible|ansible-playbook|username|snmp-server|crypto|ip domain)\b|\| /;

// Builds a line from the words and keys on offer. Gives the words that had to be typed.
function tap(session, device, target) {
  const { Session } = IOS;
  const typed = [];
  let line = "";
  const press = function (characters, word) {
    for (const key of characters) {
      assert.ok(session.offers(device, line).keys.includes(key), "no key for \"" + key + "\" after \"" + line + "\"");
      line += key;
    }
    line += " ";
  };
  for (const word of target.split(/\s+/)) {
    const { words, keys } = session.offers(device, line);
    const [, kind, number] = /^([a-z]+)(\d.*)$/i.exec(word) || [];
    const same = words.find((one) => one.toLowerCase() === word.toLowerCase());
    const port = number && words.find((one) => /Ethernet|Loopback|Port-channel|Vlan/.test(one) && one.toLowerCase().startsWith(kind.toLowerCase()));
    if (same) {
      line = Session.add(line, same);
    } else if (port) {
      line = Session.add(line, port);
      press(number);
    } else if (keys && Array.from(word).every((key) => keys.includes(key))) {
      press(word);
    } else {
      typed.push(word);
      line = Session.add(line, word);
    }
  }
  assert.ok(session.offers(device, line.trimEnd()).ends, "Run isn't lit after \"" + line + "\"");
  return typed;
}

for (const [id, { lab, setup }] of [...labs.map((found) => [found.lab.id, found]), ...examLabs]) {
  test("lab " + id + ": its commands can be tapped", () => {
    const session = new IOS.Session({ lab, setup });
    for (const task of lab.tasks) {
      for (const line of IOS.Session.lines(task.answer.trim())) {
        const typed = tap(session, task.on, line.trim());
        assert.ok(!typed.length || TYPED.test(line), "\"" + line + "\" needs typing: " + typed.join(" "));
        type(session, id, { on: task.on, answer: line });
      }
    }
  });
}

test("the Labs page links to every lab", () => {
  const { html } = page("/labs/");
  for (const { url, lab } of labs) {
    assert.ok(html.includes('href="' + url + "#lab-" + lab.id + '"'), lab.id + " is missing");
    assert.ok(page(url).html.includes('id="lab-' + lab.id + '"'), url + " has nothing for that link to open");
  }
});
