+++
title = 'RHCE 5 - Loops, conditions, handlers and failure'
description = 'Repeat an Ansible task with a loop, run it only when it applies, restart a service only when needed, and decide what happens when a task fails.'
date = '2026-12-29T02:00:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Ansible loops, when, handlers and block/rescue"
keycap = 'when'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Playbooks'
+++

Tasks run from top to bottom, on every server in the play, until one fails. These are the five ways to change that.

**Exam objectives:** Loops. Conditional tasks. Handling task failure. Use conditionals to control play execution. Configure error handling.

## Repeat a task with a loop

{% raw %}

```yaml
    - name: Make each user
      ansible.builtin.user:
        name: "{{ item.name }}"
        uid: "{{ item.uid }}"
      loop:
        - name: kim
          uid: 2001
        - name: lee
          uid: 2002
```

{% endraw %}

`item` is the current one. The list can come from a variable, with {% raw %}`loop: "{{ staff }}"`{% endraw %}. For a dictionary, use {% raw %}`loop: "{{ ports | dict2items }}"`{% endraw %}, then `item.key` and `item.value`.

Some modules take a list themselves, and that's faster than a loop. `ansible.builtin.dnf` installs a whole list in one go:

```yaml
    - name: Install the tools
      ansible.builtin.dnf:
        name:
          - tmux
          - tree
        state: present
```

To shorten what each pass prints, add {% raw %}`loop_control: { label: "{{ item.name }}" }`{% endraw %}. You may also see `with_items` in older playbooks. It does nearly the same as `loop`.

## Run a task only when it applies

```yaml
    - name: Install Apache
      ansible.builtin.dnf:
        name: httpd
        state: present
      when: "'web' in group_names"
```

`when` is already an expression, so it doesn't need {% raw %}`{{ }}`{% endraw %}. These cover most of what you'll need:

| Test | What it means |
| --- | --- |
| `ansible_facts['distribution'] == 'RedHat'` | They're the same |
| `ansible_facts['memtotal_mb'] >= 1024` | A number comparison |
| `site_port is defined` | Somebody has set it |
| `result.rc != 0` | An earlier task's exit status |
| `'web' in group_names` | It's in the list |
| `enable_site \| bool` | Text such as `yes` counts as true |
| `result is changed`, `result is failed` | How an earlier task went |

Put several in a list, and they all have to be true. Use `or` inside one line for either.

With a loop, `when` is tested for each item.

## Restart a service only when something changed

A handler is a task that waits to be told:

```yaml
  tasks:
    - name: Write the settings
      ansible.builtin.template:
        src: site.conf.j2
        dest: /etc/httpd/conf.d/site.conf
      notify: Restart Apache

  handlers:
    - name: Restart Apache
      ansible.builtin.service:
        name: httpd
        state: restarted
```

It runs only if the task that notifies it says `changed`. It runs once, however many tasks notified it, when the play's roles and tasks are done. `pre_tasks` and `post_tasks` each have a turn of their own. The name after `notify` has to match the handler's `name`, or its `listen`.

If a later task fails, the handler doesn't run on that server, even though the file has changed. `force_handlers: true` in the play makes it run anyway. To run it earlier, add this task:

```yaml
    - name: Restart now if it's needed
      ansible.builtin.meta: flush_handlers
```

## Decide what counts as failure

When a task fails, Ansible stops working on that server and carries on with the others. You can change that for one task:

| Setting | What it does |
| --- | --- |
| `ignore_errors: true` | Prints the error and carries on |
| `failed_when: "'ERROR' in result.stdout"` | Fails when you say so |
| `failed_when: false` | Never fails |
| `changed_when: result.rc == 2` | Decides whether it counts as a change |
| `any_errors_fatal: true` (in the play) | One failure stops every server |

Commands are the usual reason. `grep` gives a status of 1 when it finds nothing, and Ansible would call that a failure:

```yaml
    - name: See whether the site is in maintenance
      ansible.builtin.command: grep -q maintenance /etc/site.conf
      register: site
      changed_when: false
      failed_when: site.rc > 1
```

## Try something, and have a plan B

A `block` is a group of tasks. If one of them fails, `rescue` runs, and `always` runs either way:

{% raw %}

```yaml
    - name: Make a volume, or say why not
      block:
        - name: Make the volume
          ansible.builtin.command: lvcreate -n scans -L 200M fast
      rescue:
        - name: Say that there's no such disk
          ansible.builtin.debug:
            msg: "Could not make it: {{ ansible_failed_result.stderr }}"
      always:
        - name: Record that this ran
          ansible.builtin.copy:
            content: "Tried to make the volume\n"
            dest: /root/tried
            mode: '0600'
```

{% endraw %}

If `rescue` works, the server counts as `rescued`, not `failed`, and the play carries on. `when` and `become` on a block apply to everything in it, so it's also a tidy way to put one condition on several tasks.

## Stop on purpose

Check that a server is fit for the job before you change it:

```yaml
    - name: Check the memory
      ansible.builtin.assert:
        that:
          - ansible_facts['memtotal_mb'] >= 1024
        fail_msg: This server needs at least 1 GB of memory
```

`ansible.builtin.fail` with a `when` does the same job. To leave quietly instead, use `ansible.builtin.meta: end_host`.

## Wait for something

```yaml
    - name: Wait for the site to answer
      ansible.builtin.uri:
        url: http://localhost:8080/
      register: page
      until: page.status == 200
      retries: 10
      delay: 3
```

This tries once, then up to 10 more times, 3 seconds apart.

## Practice lab

{{ <rhel_lab id="rhce-control" /> }}

## Test yourself

{{ <quiz id="rhce-control" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [Loops](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_loops.html), [conditionals](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_conditionals.html), [handlers](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_handlers.html), [error handling](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_error_handling.html) and [blocks](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_blocks.html)
- On the control node: `ansible-doc -t keyword loop`, `ansible-doc -t keyword until`
