+++
title = "Practice labs"
description = "Practice on simulated switches, routers, Linux servers and APIs in your browser. Nothing here is real Cisco or Red Hat equipment or software."
template = "labs.html"
in_search_index = false

[extra]
search_title = "Free simulated labs: CCNA, Python, RHCSA and RHCE"

# One group of labs on the page for each series of study guides. `labs` has the labs, and `exam` is its practice exam.
# `game` is a section with something to play, if there is one.
[[extra.tracks]]
series = "CCNA"
title = "CCNA, on simulated switches and routers"
labs = "data/labs.toml"
exam = "blog/2026/ccna_practice_exam.md"
exam_title = "Full CCNA practice exam"
exam_note = "Questions and labs, against the clock"
game = "labs/ccna-fault-tickets/_index.md"
game_note = "Fix a broken network, for points"

[[extra.tracks]]
series = "CCNA Automation"
title = "CCNA Automation, with simulated APIs and real Python"
labs = "data/ccnaauto.toml"
exam = "blog/2026/ccna_automation_practice_exam.md"
exam_title = "CCNA Automation practice exam"
exam_note = "Questions from every guide, against the clock"
game = "labs/ccna-automation-fault-tickets/_index.md"
game_note = "Fix a broken project, for points"

[[extra.tracks]]
series = "CCNA Cybersecurity"
title = "CCNA Cybersecurity, with made-up logs and traffic"
labs = "data/ccnacbr.toml"
exam = "blog/2026/ccna_cybersecurity_practice_exam.md"
exam_title = "CCNA Cybersecurity practice exam"
exam_note = "Questions from every guide, against the clock"
game = "labs/ccna-cybersecurity-fault-tickets/_index.md"
game_note = "Clean up a hacked server, for points"

[[extra.tracks]]
series = "RHCSA"
title = "RHCSA, on simulated Linux servers"
labs = "data/rhcsa.toml"
exam = "blog/2026/rhcsa_practice_exam.md"
exam_title = "RHCSA practice exams"
exam_note = "Two sets of tasks, against the clock"
game = "labs/rhcsa-fault-tickets/_index.md"
game_note = "Fix two broken servers, for points"

[[extra.tracks]]
series = "RHCE"
title = "RHCE, with a simulated Ansible"
labs = "data/rhce.toml"
exam = "blog/2026/rhce_practice_exam.md"
exam_title = "RHCE practice exams"
exam_note = "Two sets of playbooks to write, against the clock"
game = "labs/rhce-fault-tickets/_index.md"
game_note = "Fix a broken Ansible project, for points"
+++
