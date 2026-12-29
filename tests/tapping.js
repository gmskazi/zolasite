// Builds a command the way a phone does, by tapping what a console offers. The lab and fault ticket tests share it.
"use strict";

const assert = require("node:assert/strict");
const { IOS } = require("./site.js");

// How a device turns down a command, apart from a ping that is meant to fail.
const REJECTED = /^\s*\^|^% (?:Invalid|Incomplete|Ambiguous)|not recognized|command not found|isn't a form/m;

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

module.exports = { REJECTED, TYPED, tap };
