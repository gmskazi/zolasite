+++
title = "CCNA Automation 3 - Functions, classes and tests"
description = "Split Python into functions, classes and modules, write unit tests for it, and see what test-driven development and MVC give you."
date = '2026-12-29T05:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Python"]

[extra]
search_title = "Python unittest and TDD for CCNA Automation"
keycap = "test"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Code and Git"
+++

A script that works is a start. One that other people can read, change and trust takes a bit more: code in sensible pieces, and tests that prove each piece does its job.

**Exam topics:** 1.3 test-driven development, 1.5 functions, classes and modules, 1.6 MVC and Observer, and 4.5 writing a Python unit test.

## Why split code up

```python
# subnet.py
def usable_hosts(prefix):
    """How many addresses in an IPv4 subnet can be given to hosts."""
    return 2 ** (32 - prefix) - 2


class Device:
    def __init__(self, name, ip):
        self.name = name
        self.ip = ip

    def ssh_command(self):
        return f"ssh admin@{self.ip}"
```

| Piece | What it is | What it gives you |
| --- | --- | --- |
| Function | Named code that takes values and returns one | You write it once, use it anywhere, and fix it in one place |
| Class | A plan for objects that hold data and the code that works on it | Things that belong together stay together. A function inside a class is called a **method**. |
| Module | A file of Python that others can import | You can find things, share them between scripts, and test them alone |

To use them from another file in the same directory:

```python
from subnet import Device, usable_hosts

sw1 = Device("SW1", "10.1.0.11")
print(sw1.ssh_command())
print(usable_hosts(24))
```

It prints `ssh admin@10.1.0.11`, then `254`. The sum is only right for prefixes up to /30, because a /31 and a /32 have their own rules.

`sw1` is an **object**, or an instance of the class. `__init__` runs when you make one, and `self` is the object being worked on. You don't pass `self` yourself.

A function that does one job and gives the same answer for the same input is easy to test. One that also prints, asks a question and calls an API isn't.

## Write a unit test

A **unit test** checks one small piece of code by itself. Python comes with a module for them, `unittest`:

```python
# test_subnet.py
import unittest

from subnet import usable_hosts


class TestUsableHosts(unittest.TestCase):
    def test_slash_24(self):
        self.assertEqual(usable_hosts(24), 254)

    def test_slash_30(self):
        self.assertEqual(usable_hosts(30), 2)


if __name__ == "__main__":
    unittest.main()
```

The names matter:

- The class is based on `unittest.TestCase`.
- Every test is a method whose name **starts with `test`**. Anything else is never run.
- `python3 -m unittest` looks for files whose names start with `test`, and runs what's in them.

```text
..
----------------------------------------------------------------------
Ran 2 tests in 0.000s

OK
```

Each dot is a test that passed. `F` is one that failed, and `E` is one that stopped with an error.

| Method | Passes when |
| --- | --- |
| `assertEqual(a, b)` | They're equal |
| `assertTrue(x)`, `assertFalse(x)` | It's true, or false |
| `assertIn(a, b)` | `b` contains `a` |
| `assertIsNone(x)` | It's `None` |
| `assertRaises(ValueError)` | The code inside it raises that error |

`usable_hosts(40)` makes no sense, but the function above gives an answer anyway. Add a check at the start of it:

```python
    if not 0 <= prefix <= 30:
        raise ValueError("The prefix has to be from 0 to 30")
```

`assertRaises` is used with `with`, and proves that the check works:

```python
with self.assertRaises(ValueError):
    usable_hosts(40)
```

If several tests need the same thing first, put it in a method called `setUp`. It runs before each test.

You'll also see **pytest**, which isn't part of Python. Its tests can be plain functions with an ordinary `assert`, and it can run `unittest` tests too.

## Test-driven development

Test-driven development, or **TDD**, turns the usual order around. You write the test before the code:

1. **Red.** Write a small test for something the code can't do yet. Run it and watch it fail.
2. **Green.** Write just enough code to make it pass.
3. **Refactor.** Tidy the code without changing what it does. The tests tell you if you break it.

Then you go round again with the next small thing.

Watching it fail first isn't a formality. A test that passes before you've written the code isn't testing anything.

What you get is code that's covered by tests from the start, and a clear idea of what it should do before you write it. You also find mistakes minutes after you make them. It takes longer at first, and the tests have to be looked after along with the code.

## Two design patterns

A design pattern is a known answer to a problem that keeps coming up. The exam names two.

### MVC: model, view, controller

MVC splits an app into three parts:

| Part | Its job | In a network dashboard |
| --- | --- | --- |
| Model | The data, and the rules about it | The list of devices, and what makes a device "down" |
| View | What the user sees | The web page with a table of devices |
| Controller | Takes what the user does, and tells the others | Handles a click on "Restart" |

**What it's good for:** you can change the page without touching the data, use the same model for a web page and an API, and test each part alone. Different people can work on each.

### Observer

One object, the **subject**, keeps a list of others that want to know when something changes. They're the **observers**. When it changes, it tells all of them:

```python
class Link:
    def __init__(self):
        self.observers = []
        self.state = "up"

    def subscribe(self, observer):
        self.observers.append(observer)

    def set_state(self, state):
        self.state = state
        for observer in self.observers:
            observer(state)


link = Link()
link.subscribe(lambda state: print("Log:", state))
link.subscribe(lambda state: print("Send a message:", state))
link.set_state("down")
```

```text
Log: down
Send a message: down
```

**What it's good for:** the subject doesn't know or care who's listening, so you can add a new reaction without changing it. Nobody has to keep asking whether anything has changed. Webhooks and streaming telemetry are the same idea between computers.

## Practice lab

{{ <rhel_lab id="ccnaauto-tests" /> }}

## Test yourself

{{ <quiz id="ccnaauto-tests" /> }}

## Sources

- Python: [unittest](https://docs.python.org/3/library/unittest.html), [classes](https://docs.python.org/3/tutorial/classes.html) and [modules](https://docs.python.org/3/tutorial/modules.html)
- pytest: [running unittest tests](https://docs.pytest.org/en/stable/how-to/unittest.html)
- Martin Fowler: [test-driven development](https://martinfowler.com/bliki/TestDrivenDevelopment.html)
- MDN: [MVC](https://developer.mozilla.org/en-US/docs/Glossary/MVC)

Next: [Git, diffs and code review](@/blog/2026/ccna_automation_git.md).
