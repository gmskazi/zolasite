+++
title = 'RHCE 6 - Templates and files'
description = 'Write Jinja2 templates that fit each server, change single lines and blocks in a file, and copy files both ways with Ansible.'
date = '2026-12-29T01:55:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ['Linux']
tags = ['RHCE', 'Ansible', 'Red Hat']

[extra]
search_title = "Ansible templates (Jinja2), lineinfile and copy"
keycap = 'j2'
author = 'Aito Nakajima'
series = 'RHCE'
area = 'Templates and secrets'
+++

Two servers can need slightly different versions of the same file. A template is a file with gaps in it, and Ansible fills them in for each server as it goes.

**Exam objectives:** Create and use templates to create customised configuration files. Deploy files to managed nodes. Work with file content.

## Pick the right module

| Job | Module |
| --- | --- |
| Copy a file as it is, or write a few words | `ansible.builtin.copy` |
| Write a file with values filled in | `ansible.builtin.template` |
| Make sure of one line in a file you don't own | `ansible.builtin.lineinfile` |
| Add several lines to one | `ansible.builtin.blockinfile` |
| Change every match in a file | `ansible.builtin.replace` |
| Directories, links, owners and modes | `ansible.builtin.file` |
| Bring a file back to the control node | `ansible.builtin.fetch` |
| Unpack an archive on the server | `ansible.builtin.unarchive` |

If you're responsible for the whole file, use a template. Editing single lines is for files that something else also looks after.

## Copy a file

```yaml
    - name: Copy the settings
      ansible.builtin.copy:
        src: files/app.conf
        dest: /etc/app.conf
        owner: root
        group: root
        mode: '0644'
        backup: true
```

`src` is on the control node, beside the playbook. Add `remote_src: true` when it's already on the managed node. `backup: true` keeps the old one, with the date in its name.

`content:` takes the place of `src:` for something short. Finish it with `\n` inside double quotes, or the file has no line ending.

A trailing `/` on a directory matters. `src: site/` copies what's inside it, and `src: site` copies the directory too.

## Write a template

Give it the ending `.j2`, and keep it in a directory called `templates`, where Ansible looks for it:

{% raw %}

```jinja
# {{ ansible_managed }}
Listen {{ site_port }}
<VirtualHost *:{{ site_port }}>
    ServerName {{ ansible_facts['fqdn'] }}
    DocumentRoot /var/www/html
{% if site_admin is defined %}
    ServerAdmin {{ site_admin }}
{% endif %}
</VirtualHost>
```

{% endraw %}

```yaml
    - name: Write the site's settings
      ansible.builtin.template:
        src: site.conf.j2
        dest: /etc/httpd/conf.d/site.conf
        mode: '0644'
      notify: Restart Apache
```

| In a template | What it does |
| --- | --- |
| {% raw %}`{{ name }}`{% endraw %} | Puts in a value |
| {% raw %}`{% if … %}`{% endraw %} … {% raw %}`{% endif %}`{% endraw %} | Keeps the lines between only if it's true |
| {% raw %}`{% for … %}`{% endraw %} … {% raw %}`{% endfor %}`{% endraw %} | Repeats them |
| {% raw %}`{# … #}`{% endraw %} | A comment that isn't copied |

`ansible_managed` puts in the words Ansible managed, so nobody edits the file by hand.

For a file that could lock you out, add `validate`. It checks the new file before it replaces the old one, with `%s` where the file's name goes. For `sshd_config` it's `validate: sshd -t -f %s`, and for `sudoers` it's `validate: visudo -cf %s`.

## Loop inside a template

This makes a line for every server in the inventory:

{% raw %}

```jinja
{% for host in groups['all'] %}
{{ hostvars[host]['ansible_facts']['default_ipv4']['address'] }} {{ hostvars[host]['ansible_facts']['fqdn'] }} {{ hostvars[host]['ansible_facts']['hostname'] }}
{% endfor %}
```

{% endraw %}

It needs facts from every server, even those that don't get the file. So put a play in front that only collects them:

```yaml
- name: Collect facts from every server
  hosts: all
```

If you leave that out and run it for one group, it stops with an undefined variable. It's an easy mistake to make, because it works when you run it for every group.

## Change values on the way

A filter goes after a `|`:

| Filter | What it gives |
| --- | --- |
| {% raw %}`{{ port \| default(80) }}`{% endraw %} | 80, if `port` isn't set |
| {% raw %}`{{ name \| upper }}`{% endraw %} | Capitals |
| {% raw %}`{{ users \| join(', ') }}`{% endraw %} | A list as one line |
| {% raw %}`{{ size \| int }}`{% endraw %} | A number |
| {% raw %}`{{ config \| to_nice_yaml }}`{% endraw %} | A variable, written as YAML |
| {% raw %}`{{ groups['web'] \| length }}`{% endraw %} | How many |

## Change part of a file

```yaml
    - name: Turn off root's password over SSH
      ansible.builtin.lineinfile:
        path: /etc/ssh/sshd_config
        regexp: '^#?PermitRootLogin'
        line: PermitRootLogin no
        validate: sshd -t -f %s
      notify: Restart SSH
```

`regexp` finds the line to change. If several match, only the last one changes. If none does, the line is added at the end. Make sure that `regexp` also matches the new line. If it doesn't, and you change `line` later, the old line stays and you get both.

`blockinfile` adds several lines between two marker comments, so that it can find them next time:

```yaml
    - name: Add the lab's servers
      ansible.builtin.blockinfile:
        path: /etc/hosts
        block: |
          192.168.50.21 node1.lab.example.com node1
          192.168.50.22 node2.lab.example.com node2
```

The `|` keeps the line breaks. With `>`, the lines are joined into one.

## Make directories and links

```yaml
    - name: Make a shared directory
      ansible.builtin.file:
        path: /srv/shared
        state: directory
        group: ops
        mode: '2770'
        setype: httpd_sys_content_t

    - name: Link to it
      ansible.builtin.file:
        src: /srv/shared
        dest: /var/www/html/shared
        state: link
```

`state: absent` deletes, and that includes everything in a directory. `setype` sets the SELinux type, but a relabel undoes it. [Guide 11](@/blog/2026/rhce_storage.md) has the way that lasts.

## Bring files back

```yaml
    - name: Fetch the release file
      ansible.builtin.fetch:
        src: /etc/redhat-release
        dest: releases/
```

Each server's copy goes in its own directory: `releases/node1/etc/redhat-release`. With `flat: true` they'd all have the same name, so put {% raw %}`{{ inventory_hostname }}`{% endraw %} in `dest`.

## Practice lab

{{ <rhel_lab id="rhce-templates" /> }}

## Test yourself

{{ <quiz id="rhce-templates" /> }}

## Sources

- Red Hat: [EX294 objectives](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux)
- Ansible: [Templating](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_templating.html), [filters](https://docs.ansible.com/projects/ansible-core/2.16/playbook_guide/playbooks_filters.html), [template](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/template_module.html), [copy](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/copy_module.html) and [lineinfile](https://docs.ansible.com/projects/ansible-core/2.16/collections/ansible/builtin/lineinfile_module.html)
- On the control node: `ansible-doc ansible.builtin.template`, `ansible-doc ansible.builtin.blockinfile`
