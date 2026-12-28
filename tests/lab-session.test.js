// How a lab session behaves, on a lab small enough to follow.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { IOS } = require("./site.js");

const LAB = {
  id: "small",
  devices: { R1: "router", PC1: "host" },
  cables: ["R1 g0/0 - PC1"],
  hosts: { PC1: { ip: "10.0.0.10", gateway: "10.0.0.1" } },
  consoles: ["R1", "PC1"],
  tasks: [
    { on: "R1", text: "Name it", config: ["R1 | | hostname Edge"], answer: "" },
    { on: "R1", text: "Look at it", ran: "R1 | show ip interface brief", after: true, answer: "" },
  ],
};
const open = (options) => new IOS.Session({ lab: LAB, setup: {} }, options);
const type = (session, device, lines) => lines.map((line) => session.run(device, line));

test("a finished task stays ticked, but marks() says what's true now", () => {
  const session = open();
  const [, , named] = type(session, "R1", ["enable", "configure terminal", "hostname Edge"]);
  assert.deepEqual(named.ticked, [0]);
  type(session, "R1", ["hostname R1"]);
  assert.deepEqual(session.done, [true, false]);
  assert.deepEqual(session.marks(), [false, false]);
});

test("a task marked `after` waits for the ones before it", () => {
  const session = open();
  const [, early] = type(session, "R1", ["enable", "show ip interface brief"]);
  assert.deepEqual(early.ticked, []);
  const last = type(session, "R1", ["configure terminal", "hostname Edge", "end", "show ip interface brief"]).pop();
  assert.deepEqual(last.ticked, [1]);
  assert.equal(session.next, -1);
});

test("starting again clears the network, the ticks and the history", () => {
  const session = open();
  assert.ok(session.untouched);
  type(session, "R1", ["enable", "configure terminal", "hostname Edge"]);
  assert.ok(!session.untouched);
  session.restart();
  assert.ok(session.untouched);
  assert.deepEqual(session.done, [false, false]);
  assert.equal(session.prompt("R1"), "Router>");
});

test("a password is never shown or kept in the history", () => {
  const session = new IOS.Session({ lab: LAB, setup: { R1: ["enable secret open"] } });
  session.run("R1", "enable");
  assert.ok(session.asking("R1").secret);
  assert.equal(session.help("R1", ""), null);
  const typed = session.run("R1", "open");
  assert.equal(typed.text, "");
  assert.equal(session.prompt("R1"), "Router#");
  assert.equal(session.recall("R1", -1), "enable");
  assert.equal(session.recall("R1", -1), null);
});

test("each device has its own history", () => {
  const session = open();
  type(session, "R1", ["enable", "show clock", "show clock"]);
  session.run("PC1", "ipconfig");
  assert.equal(session.recall("R1", -1), "show clock");
  assert.equal(session.recall("R1", -1), "enable");
  assert.equal(session.recall("R1", 1), "show clock");
  assert.equal(session.recall("R1", 1), "");
  assert.equal(session.recall("PC1", -1), "ipconfig");
});

test("Tab finishes a word", () => {
  const session = open();
  assert.equal(session.complete("R1", "ena").trim(), "enable");
});

test("copied prompts come off pasted lines", () => {
  assert.deepEqual(
    IOS.Session.lines("R1(config-if)# no shutdown\nC:\\> ping 10.0.0.1\nadmin@CTRL:~$ ls\r\n description To # SW1"),
    ["no shutdown", "ping 10.0.0.1", "ls", " description To # SW1"],
  );
});

test("what can be tapped next follows the line so far", () => {
  const session = open();
  const offers = (line) => session.offers("R1", line);
  assert.ok(offers("").words.includes("enable"));
  assert.deepEqual(offers("ena").words, ["enable"]);
  assert.ok(offers("enable").ends);
  type(session, "R1", ["enable", "configure terminal"]);
  assert.ok(offers("hostname ").typed, "a name has to be typed");
  assert.ok(!offers("hostname ").ends);
  type(session, "R1", ["interface g0/0"]);
  assert.ok(offers("ip address ").keys.includes("."), "an address gets the number keys");
  assert.ok(!offers("ip address 10.0.0.1 ").ends, "the mask is still to come");
  assert.ok(offers("ip address 10.0.0.1 255.255.255.0").ends);
});

test("a question from a device can take its usual answer", () => {
  const session = open();
  type(session, "R1", ["enable", "copy running-config startup-config"]);
  assert.ok(session.asking("R1"));
  assert.ok(session.offers("R1", "").ends);
});

test("Undo takes off one word, or the one being typed", () => {
  const { Session } = IOS;
  assert.equal(Session.add("", "show"), "show ");
  assert.equal(Session.add("sh", "show"), "show ");
  assert.equal(Session.undo("show ip "), "show ");
  assert.equal(Session.undo("show"), "");
});
