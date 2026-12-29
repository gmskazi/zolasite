+++
title = 'RHCE 10 - Software, services, users and jobs'
description = 'The Ansible modules for repositories, packages, services, the firewall, users, SSH keys, cron jobs and default targets, with an example of each.'
date = '2026-12-29T01:35:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Ansible packages, users and cron for RHCE (EX294)"
keycap = 'jobs'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Everyday RHEL jobs'
+++

Now it's RHCSA again, without logging in. Each of these is one job you already know how to do by hand, and the module that does it.

**Exam objectives:** Use Ansible modules for software packages and repositories, services, firewall rules, task scheduling, and users and groups.

## Add a repository

```yaml
    - name: Trust our key
      ansible.builtin.rpm_key:
        key: http://content.lab.example.com/RPM-GPG-KEY-lab
        state: present

    - name: Add the repository
      ansible.builtin.yum_repository:
        name: lab
        description: Lab packages
        baseurl: http://content.lab.example.com/lab
        enabled: true
        gpgcheck: true
        gpgkey: http://content.lab.example.com/RPM-GPG-KEY-lab
```

`name` is the ID in square brackets, and it names the file too: `/etc/yum.repos.d/lab.repo`. `description` is what a `.repo` file calls `name`. To put several in one file, give each the same `file: exam`.

## Install packages

```yaml
    - name: Install the tools
      ansible.builtin.dnf:
        name:
          - tmux
          - tree
        state: present

    - name: Install a whole group
      ansible.builtin.dnf:
        name: "@Development Tools"
        state: present

    - name: Update everything
      ansible.builtin.dnf:
        name: "*"
        state: latest
```

`present` is happy with any version. `latest` updates, and `absent` removes. Put a group's name after an `@`, and keep it in quotes.

## Run a service

```yaml
    - name: Start Apache now and at boot
      ansible.builtin.service:
        name: httpd
        state: started
        enabled: true
```

To have it running now and after a restart, you need both lines. `state` is about now, and `enabled` is about after a restart. The other states are `stopped`, `restarted` and `reloaded`. Keep the last two for handlers, because they do something every time.

Use `ansible.builtin.systemd_service` when you need something that only systemd has, such as `daemon_reload: true` after you add a unit file, or `masked: true`.

## Open the firewall

{% raw %}

```yaml
    - name: Allow the services
      ansible.posix.firewalld:
        service: "{{ item }}"
        permanent: true
        immediate: true
        state: enabled
      loop:
        - http
        - https

    - name: Allow the extra port
      ansible.posix.firewalld:
        port: 8080/tcp
        permanent: true
        immediate: true
        state: enabled
```

{% endraw %}

`permanent` on its own changes only the saved rules. `immediate` changes what's running too. Leave one out, and it either stops working at the next restart or doesn't start until then.

## Make users and groups

```yaml
    - name: Make the group
      ansible.builtin.group:
        name: ops
        gid: 5000

    - name: Make kim
      ansible.builtin.user:
        name: kim
        uid: 2001
        groups:
          - ops
          - wheel
        append: true
        shell: /bin/bash
```

`groups` is the list of extra groups. Without `append: true`, kim is taken out of every other one. `group`, without the s, is the main group. The group has to exist first, so its task goes above.

For a user to go, use `state: absent`, with `remove: true` to delete the home directory as well. [Guide 7](@/blog/2026/rhce_vault.md) sets passwords.

## Give out SSH keys and sudo

{% raw %}

```yaml
    - name: Let kim log in with a key
      ansible.posix.authorized_key:
        user: kim
        key: "{{ lookup('file', 'files/kim.pub') }}"

    - name: Let ops use sudo
      ansible.builtin.copy:
        content: "%ops ALL=(ALL) ALL\n"
        dest: /etc/sudoers.d/ops
        mode: '0440'
        validate: /usr/sbin/visudo -cf %s
```

{% endraw %}

`lookup` reads the file on the control node. `validate` stops a mistake from getting into sudo's settings, where it could lock everyone out. This rule asks people for their own password. Only add `NOPASSWD:` for an account that has to work by itself.

## Schedule jobs

```yaml
    - name: Run the report at night
      ansible.builtin.cron:
        name: Nightly report
        user: kim
        minute: '30'
        hour: '2'
        weekday: 1-5
        job: /usr/local/bin/report
```

You have to give it a `name`. That goes in as a comment, and it's how Ansible finds the job again. If you change the name later, you get a second job. Leave a time out and it means every one: with no `hour`, this would run 24 times a day.

`cron_file: report` writes to `/etc/cron.d` instead, and then `user` is required. For a job that runs once, there's `ansible.posix.at`:

```yaml
    - name: Clean up in 20 minutes
      ansible.posix.at:
        command: /usr/local/bin/cleanup
        count: 20
        units: minutes
```

## Set what it starts into

No module does this, so make the same link that `systemctl set-default` would:

```yaml
    - name: Start without a desktop
      ansible.builtin.file:
        src: /usr/lib/systemd/system/multi-user.target
        dest: /etc/systemd/system/default.target
        state: link
```

This is better than `command: systemctl set-default multi-user.target`, which says `changed` every time.

## Restart, and wait

```yaml
    - name: Restart the server
      ansible.builtin.reboot:
        reboot_timeout: 300
```

It restarts the server, waits for it to come back, and then carries on with the next task.

## Test your work in the same file

```yaml
- name: Check the site
  hosts: localhost
  become: false
  tasks:
    - name: Ask for the home page
      ansible.builtin.uri:
        url: http://node1
        return_content: true
      register: page
      failed_when: "'Shop' not in page.content"
```

`localhost` is always there, even when it isn't in the inventory. This tests what a visitor would see, with the firewall in the way.

## Practice lab

{{ <rhel_lab id="rhce-admin" /> }}

## Test yourself

{{ <quiz id="rhce-admin" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [yum_repository](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/yum_repository_module.html), [dnf](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/dnf_module.html), [service](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/service_module.html), [user](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/user_module.html), [cron](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/cron_module.html) and [ansible.posix](https://docs.ansible.com/projects/ansible/latest/collections/ansible/posix/index.html)
- On the control node: `ansible-doc ansible.builtin.cron`, `ansible-doc ansible.posix.firewalld`
