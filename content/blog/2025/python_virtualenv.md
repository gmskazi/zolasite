+++
title = 'Python - Virtual environment creation on MacOS'
description = "Create, activate and leave a Python virtual environment on a Mac, then set up tox, Poetry and pyenv to work together."
date = '2025-03-06T05:00:00Z'
updated = '2026-12-28'
draft = false
in_search_index = true

[taxonomies]
categories = ['Mac']
tags = ['Tools', 'Terminal', 'Python']

[extra]
search_title = "How to create and activate a Python venv on Mac"
keycap = 'python'
author = 'Aito Nakajima'
+++

These days I let `mise` and `uv` handle this for new projects, as in [Getting Started with mise on macOS](@/blog/2026/getting_started_with_mise.md). This page covers doing it by hand, and the tools I used before.

## Create and activate a virtual environment

A Mac runs Python as `python3`. Check that you have it:

```bash
python3 --version
```

If that fails, install it with `brew install python`.

Go to your project's folder and create the virtual environment. The second `venv` is the name of the folder it makes:

```bash
python3 -m venv venv
```

Activate it. Your prompt then starts with `(venv)`, and `python` and `pip` use the copies in that folder:

```bash
source venv/bin/activate
```

You have to activate it again in each new terminal window. When you're finished, leave it with:

```bash
deactivate
```

## Install packages in it

With the virtual environment active, install what your project needs:

```bash
pip install -r requirements.txt --upgrade
```

See which packages have newer versions:

```bash
pip list --outdated
```

Update one:

```bash
pip install -U package_name
```

Then save the versions you have. Make sure you don't have any **compatibility issues or dependency conflicts** first.

```bash
pip freeze > requirements.txt
```

If `pip` says `externally-managed-environment`, the virtual environment isn't active. Homebrew's Python doesn't let you install packages outside one.

## Automate it with tox, Poetry and pyenv

These all need to be installed on your Mac.

- [**tox**](https://tox.wiki/en/latest/) is used for automating the virtual env creation, running commands, linting, etc.
- [**poetry**](https://python-poetry.org/docs/) is used for Python package management and is used in conjunction with tox.
- [**pyenv**](https://github.com/pyenv/pyenv) is used for Python Version Management, to easily switch between different versions of Python, [**commands**](https://github.com/pyenv/pyenv/blob/master/COMMANDS.md#pyenv-local) that can be used with pyenv.

## Files that are needed at the top level of your repository

- **tox.ini** is the main file that you edit to make changes.
- **pyproject.toml** should be edited using the poetry command but can be edited by hand if needed.
- **poetry.lock** should be edited using the poetry command and shouldn't be edited by hand.

## Poetry Notes

To first create the pyproject.toml file run

```bash
poetry init
```

If Poetry isn't installing the packages in the current directory

```bash
poetry env remove python
poetry config virtualenvs.in-project true
```

## Running tox

To run tox, cd to the folder that has the tox.ini file and run

```bash
tox
```

If you want to activate the virtual environment manually.

```bash
source .tox/py31*/bin/activate
```
