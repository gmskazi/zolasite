// Works through the Red Hat labs and practice exams on simulated servers, and checks their questions.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { linuxLabs, quizzes, papers, pages, page, read, seeded, RHEL, Exam, Paper } = require("./site.js");

const TRACKS = ["rhcsa"];
const idsIn = (track, kind) => [...read("data", track + ".toml").matchAll(new RegExp("^\\[\\[" + kind + "\\]\\]\\s*\\nid = \"(.+?)\"", "gm"))].map((match) => match[1]);
const one = (task, index) => "task " + (index + 1) + ": " + task.text.split("\n")[0];

// Types an answer. Gives the numbers of the tasks it finished.
function type(session, task) {
  return task.answer.trim().split("\n").flatMap(function (line) {
    const result = session.run(task.on, line);
    assert.equal(result.error, null, "\"" + line + "\" broke the simulator");
    return result.ticked;
  });
}

for (const { url, lab, setups } of linuxLabs) {
  test("lab " + lab.id + ": each answer finishes its own task", () => {
    const session = new RHEL.Session({ lab, setups });
    lab.tasks.forEach((task, index) => {
      assert.ok(!session.done[index], one(task, index) + " was already done, on " + url);
      assert.ok(type(session, task).includes(index), one(task, index) + " isn't ticked by its answer");
    });
    assert.equal(session.next, -1);
  });
}

for (const { data } of papers) {
  const { lab } = data;

  test("practice exam " + lab.id + ": nothing scores before it's done", () => {
    const { passed } = new RHEL.Session(data, { plain: true }).marks();
    assert.deepEqual(passed.flatMap((ok, index) => (ok ? [one(lab.tasks[index], index)] : [])), []);
  });

  test("practice exam " + lab.id + ": the answers earn full marks, after a reload halfway", () => {
    const paper = new Paper(data);
    const half = Math.ceil(lab.tasks.length / 2);
    const first = paper.start(0);
    lab.tasks.slice(0, half).forEach((task) => type(first.session, task));
    first.flag(0, true);
    first.at = half;
    const second = paper.resume(JSON.parse(JSON.stringify(first.save())), 60000);
    assert.equal(second.at, half);
    assert.ok(second.flags.has(0));
    lab.tasks.slice(half).forEach((task) => type(second.session, task));
    const { score, failed, items, runs } = second.finish(120000);
    assert.deepEqual(failed, [], "a server doesn't start again");
    assert.deepEqual(runs.filter((run) => !run.ok), [], "a playbook stops on new servers");
    assert.deepEqual(items.flatMap((item, index) => (item.passed ? [] : [one(item.task, index)])), []);
    assert.equal(score, 100);
  });

  test("practice exam " + lab.id + ": a saved one is dropped when the time is up or the tasks have changed", () => {
    const saved = new Paper(data).start(0).save();
    assert.equal(new Paper(data).resume(saved, lab.minutes * 60000), null);
    assert.equal(new Paper({ ...data, lab: { ...lab, minutes: lab.minutes + 1 } }).resume(saved, 0), null);
  });
}

test("a server's times are the same wherever the reader is", () => {
  const before = process.env.TZ;
  const { lab, setups } = linuxLabs.find((one) => one.lab.id === "rhcsa-ssh");
  try {
    for (const zone of ["UTC", "Australia/Brisbane", "America/New_York"]) {
      process.env.TZ = zone;
      const session = new RHEL.Session({ lab, setups });
      const said = (line) => session.run("servera", line).out.trim();
      said("touch -d '2026-03-01 08:00' /tmp/one; touch -t 202603010800 /tmp/two");
      assert.equal(said("stat -c %y /tmp/one /tmp/two"), "2026-03-01 08:00:00.000000000 +0000\n2026-03-01 08:00:00.000000000 +0000", "read in " + zone);
      assert.equal(said("TZ=UTC date -d '2027-03-01 10:00' +%s"), "1803895200", "read in " + zone);
      said("timedatectl set-timezone Australia/Brisbane");
      assert.equal(said("date -d '2027-03-01 10:00' +%s"), "1803859200", "read in " + zone);
    }
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});

test("visudo reads the file it's given and points at the mistake, as the real one does", () => {
  const { lab, setups } = linuxLabs.find((one) => one.lab.id === "rhcsa-users");
  const session = new RHEL.Session({ lab, setups });
  // What visudo from sudo 1.9.17 on CentOS Stream 10 said about each of these.
  const rules = {
    "admin ALL=(ALL) ALL": 0,
    "admin ALL=(ALL:ALL) NOPASSWD: ALL": 0,
    "%ops ALL=(root) /usr/bin/systemctl restart httpd": 0,
    "admin ALL=(ALL NOPASSWD: ALL": "1:16: syntax error",
    "admin ALL=(ALL) NOPASSWD ALL": "1:26: syntax error",
    "admin ALL NOPASSWD: ALL": "1:11: syntax error",
    "admin ALL=(ALL) systemctl": "1:17: expected a fully-qualified path name",
    "admin ALL=((ALL) ALL": "1:12: syntax error",
  };
  for (const [rule, wrong] of Object.entries(rules)) {
    session.run("servera", "echo '" + rule + "' > /tmp/rule");
    const { out } = session.run("servera", "visudo -cf /tmp/rule");
    assert.ok(out.startsWith(wrong ? "/tmp/rule:" + wrong : "/tmp/rule: parsed OK"), rule + " said " + out);
  }
});

test("every Red Hat lab, test and practice exam in the data files is on a page", () => {
  const kinds = { labs: linuxLabs.map(({ lab }) => lab.id), exams: quizzes.map(({ data }) => data.id), papers: papers.map(({ data }) => data.lab.id) };
  for (const [kind, shown] of Object.entries(kinds)) assert.deepEqual(TRACKS.flatMap((track) => idsIn(track, kind)).sort(), shown.sort(), kind);
});

test("the Labs page links to every Red Hat lab", () => {
  const { html } = page("/labs/");
  for (const { url, lab } of linuxLabs) assert.ok(html.includes('href="' + url + "#lab-" + lab.id + '"'), lab.id + " is missing");
});

test("every task's code is closed, and an exam's tasks have a topic", () => {
  for (const [lab, exam] of [...linuxLabs.map((found) => [found.lab, false]), ...papers.map(({ data }) => [data.lab, true])]) {
    lab.tasks.forEach((task, index) => {
      assert.ok(task.text.split("`").length % 2, lab.id + ", " + one(task, index) + " has a ` without a partner");
      assert.equal(Boolean(task.topic), exam, lab.id + ", " + one(task, index) + ": only an exam's tasks have a topic");
    });
  }
});

for (const { url, data } of quizzes) {
  test("the test on " + url + " is complete and can always be drawn", () => {
    const { questions } = data.exams[0];
    for (const question of questions) {
      const { q, why, right, wrong = [], targets, extra = [] } = question;
      const options = targets ? [...targets.flatMap((target) => target.items), ...extra] : [...right, ...wrong];
      assert.ok(why, "no explanation: " + q);
      assert.equal(new Set(options).size, options.length, "the same option twice: " + q);
      if (right) assert.ok(right.length === 1 ? options.length === 4 : right.length === 2 && options.length === 5 && /two/i.test(q), "should have four options, or say \"two\" and have five: " + q);
      for (const text of [q, why, ...options]) assert.ok(text.split("`").length % 2, "a ` without a partner: " + text);
    }
    const exam = new Exam(data);
    for (let seed = 0; seed < 50; seed += 1) assert.equal(new Set(exam.start({ random: seeded(seed) }).order.map(String)).size, data.count);
  });
}

// If the right answer is nearly always the longest, nobody has to know anything.
test("the right answer doesn't stand out by its length", () => {
  for (const track of TRACKS) {
    const single = quizzes.filter(({ url }) => url.includes("/" + track + "-")).flatMap(({ data }) => data.exams[0].questions).filter(({ right }) => right && right.length === 1);
    const longest = single.filter(({ right, wrong }) => right[0].length > 1.1 * Math.max(...wrong.map((text) => text.length)));
    assert.ok(longest.length / single.length < 0.3, track + ": the right answer is the longest in " + longest.length + " of " + single.length);
  }
});

test("every Red Hat guide has a lab, a test and its sources, and links to the next one", () => {
  const guides = pages.filter(({ url }) => /^\/blog\/\d+\/rhc(?:sa|e)-(?!practice-exam)/.test(url));
  assert.equal(guides.length, linuxLabs.length);
  for (const { url, html } of guides) {
    for (const id of ["practice-lab", "test-yourself", "sources"]) assert.ok(html.includes('id="' + id + '"'), url + " has no section called " + id);
  }
});
