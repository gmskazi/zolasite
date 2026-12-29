+++
title = "Practice labs"
description = "Practice on simulated switches, routers and Linux servers in your browser. Nothing here is real Cisco or Red Hat equipment or software."
template = "labs.html"
in_search_index = false

[extra]
search_title = "Free simulated labs for CCNA, RHCSA and RHCE"

# One group of labs on the page for each series of study guides. `labs` has the labs, and `exam` is its practice exam.
[[extra.tracks]]
series = "CCNA"
title = "CCNA, on simulated switches and routers"
labs = "data/labs.toml"
exam = "blog/2026/ccna_practice_exam.md"
exam_title = "Full CCNA practice exam"
exam_note = "Questions and labs, against the clock"

[[extra.tracks]]
series = "RHCSA"
title = "RHCSA, on simulated Linux servers"
labs = "data/rhcsa.toml"
exam = "blog/2026/rhcsa_practice_exam.md"
exam_title = "RHCSA practice exams"
exam_note = "Two sets of tasks, against the clock"

[[extra.tracks]]
series = "RHCE"
title = "RHCE, with a simulated Ansible"
labs = "data/rhce.toml"
exam = "blog/2026/rhce_practice_exam.md"
exam_title = "RHCE practice exams"
exam_note = "Two sets of playbooks to write, against the clock"
+++
