+++
title = "CCNA Automation 11 - DevOps and CI/CD"
description = "Follow a change through a CI/CD pipeline, for an app and for a network, and see what DevOps, agile and lean really mean."
date = '2026-12-29T04:20:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Automation"]

[extra]
search_title = "CI/CD, DevOps, CML and pyATS: CCNA Automation"
keycap = "CI"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Apps and security"
+++

CI/CD is how a change gets from somebody's computer into use, without anyone copying files by hand. It started with software, and it works just as well for a network. This guide covers the idea, the culture around it, and the tools for testing a network before you touch the real one.

**Exam topics:** 1.4 agile, lean and waterfall, 4.4 and 5.4 CI/CD pipelines, 4.12 DevOps, and 5.3 network simulation and test tools.

## Three ways to run a project

| | Waterfall | Agile | Lean |
| --- | --- | --- | --- |
| The idea | One stage at a time, each finished before the next | Small pieces, delivered often, with feedback after each | Do only what the customer values, and cut everything else |
| When the user sees something | At the end | Every few weeks | As soon as possible |
| If the plan changes | It's hard and expensive | That's expected | Decisions are left as late as is sensible |
| Good for | Work that's well understood and won't change | Work where you learn as you go | Any process with waiting, handovers and unused work in it |

**Waterfall** goes through requirements, design, building, testing and maintenance, in that order.

**Agile** is a set of values, from a manifesto written in 2001. It puts people, working software, the customer and dealing with change ahead of process and plans. **Scrum** is one way to do it. The team works in **sprints** of up to a month, and has a product backlog, a short meeting each day, and a review at the end.

**Lean** came from making cars. **Kanban** is one of its tools: a board that shows each piece of work, with a limit on how many can be in progress at once.

## DevOps

Developers are asked to change things. Operations people are asked to keep things running. If they're separate teams, those two goals fight. **DevOps** makes one team responsible for both.

One way to remember its ideas is five letters, **CALMS**:

| | |
| --- | --- |
| Culture | People share responsibility, and nobody is blamed for a mistake that the process allowed |
| Automation | Anything done more than a few times is done by a machine |
| Lean | Small changes, and little work in progress |
| Measurement | You measure how often you release, how often it fails, and how long it takes to fix |
| Sharing | What one team learns, the others hear about |

DevOps is a way of working. A pipeline is a tool that helps with it, and buying one doesn't give you the other.

## The pipeline

- **Continuous integration (CI):** everybody merges small changes often, and each one is built and tested automatically.
- **Continuous delivery (CD):** every change that passes is ready to release. A person decides when.
- **Continuous deployment (CD too):** every change that passes goes out by itself.

**Delivery has a button, and deployment doesn't.** They share an abbreviation, so read the question carefully.

```text
 Commit --> Build --> Test --> Package --> Staging --> Production
   |          |         |         |           |            |
  Git      compile   unit and   image or   a copy of    then watch
           and lint  security   archive    production   it closely
                     tests
```

If any stage fails, the pipeline stops and tells the person who made the change.

| Part | What it does | Examples |
| --- | --- | --- |
| Source control | Holds the code, and starts the pipeline when it changes | GitHub, GitLab |
| CI server, or runner | Runs each stage | GitHub Actions, GitLab CI/CD, Jenkins |
| Tests | Decide whether a change can go on | `unittest`, linters, security scanners |
| Artifact repository | Stores what was built, so that every place gets the same thing | A container registry |
| Deployment | Puts it in place | Ansible, Kubernetes |
| Monitoring | Says whether it's working, so you can go back quickly | |

The pipeline itself is a file in the repository, usually YAML:

```yaml
stages: [check, test, deploy]

lint:
  stage: check
  script:
    - yamllint .
    - ansible-lint site.yml

unit tests:
  stage: test
  script:
    - python3 -m unittest

deploy to production:
  stage: deploy
  script:
    - ansible-playbook site.yml
  when: manual
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
      when: manual
```

That's in GitLab's style. Read it like any YAML: three stages in order, a job in each, and a last one that waits for somebody to press a button. If `lint` fails, nothing after it runs.

## The same thing for a network

| Stage | For an app | For a network |
| --- | --- | --- |
| Commit | Code | Device settings, VLAN lists, playbooks |
| Check | Compile and lint | Lint the YAML, and check for duplicate addresses |
| Test | Unit tests | Build the change in a simulated network, and test that traffic still flows |
| Deploy | Replace the containers | Run the playbook, on a few devices first |
| Verify | Watch for errors | Compare routes and neighbours with how they were before |

### What a team gets from it

- Mistakes are found before they reach a real device.
- Every change is made the same way, whoever makes it.
- Changes are smaller, so they're easier to understand and to undo.
- There's a record of what was changed, tested and approved.

## Test a network before you change it

**Cisco Modeling Labs (CML)** runs virtual routers, switches and servers in a topology that you draw. It has a REST API, so a pipeline can build a network, test a change in it, and take it down again. There's a free version for small topologies.

**pyATS** is Cisco's test framework for networks, in Python. Its library, which used to be called Genie, knows how to read the output of `show` commands.

| Part of pyATS | What it does |
| --- | --- |
| Testbed file | A YAML file that lists your devices and how to log in to them |
| `parse` | Runs one `show` command, and turns its text into data |
| `learn` | Collects everything about one feature, such as OSPF, in the same layout for every platform |
| `diff` | Compares two snapshots, so you can see what a change really did |

Here's the usual pattern. Take a snapshot, make the change, take another, and compare them. If a neighbour has gone missing, the pipeline fails and the change is undone.

## Test yourself

{{ <quiz id="ccnaauto-cicd" /> }}

## Sources

- [The Agile manifesto](https://agilemanifesto.org/) and [the Scrum guide](https://scrumguides.org/scrum-guide.html)
- Atlassian: [the CALMS framework](https://www.atlassian.com/devops/frameworks/calms-framework)
- Martin Fowler: [continuous integration](https://martinfowler.com/articles/continuousIntegration.html) and [continuous delivery](https://martinfowler.com/bliki/ContinuousDelivery.html)
- GitLab: [the pipeline file](https://docs.gitlab.com/ci/yaml/)
- Cisco: [Modeling Labs](https://developer.cisco.com/modeling-labs/) and [getting started with pyATS](https://pubhub.devnetcloud.com/media/pyats-getting-started/docs/intro/introduction.html)

Next: [security for apps](@/blog/2026/ccna_automation_app_security.md).
