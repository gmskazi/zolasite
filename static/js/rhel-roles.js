// The rest of the Ansible tools for the practice servers: ansible-galaxy, ansible-doc and ansible-navigator, the two
// collections the labs install, and small versions of four RHEL system roles.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, lines, part, moduleSpecs, COLLECTIONS } = RHEL;
  const { Stop, settings, command, warning, wrap, opt, tidy, dirname, parse, playbook, stockCommand, SHARED } = RHEL.ansible;

  // ---------------------------------------------------------------- What the documentation says

  // Written for the simulator: shorter than the real pages. Name | what it does | an example.
  const DOCS = {
    "ansible.builtin.add_host": "Add a host to the inventory while a playbook runs|name: serverz\ngroups: new",
    "ansible.builtin.assert": "Check that conditions are true, and fail if they aren't|that:\n  - ansible_memtotal_mb >= 1024\nfail_msg: This server needs at least 1 GB of memory",
    "ansible.builtin.blockinfile": "Add, change or remove a marked block of lines in a file|path: /etc/hosts\nblock: |\n  192.168.50.21 node1\n  192.168.50.22 node2",
    "ansible.builtin.command": "Run a command, without a shell|cmd: /usr/bin/make_database.sh\ncreates: /srv/database",
    "ansible.builtin.copy": "Copy files to managed nodes, or write text into a file|src: files/motd\ndest: /etc/motd\nowner: root\ngroup: root\nmode: '0644'",
    "ansible.builtin.cron": "Manage cron jobs|name: Nightly backup\nuser: root\nminute: '30'\nhour: '2'\njob: /usr/local/bin/backup.sh",
    "ansible.builtin.debug": "Show a message or a variable|msg: This server is {{ ansible_facts['hostname'] }}",
    "ansible.builtin.dnf": "Install, update and remove packages with dnf|name:\n  - httpd\n  - mod_ssl\nstate: present",
    "ansible.builtin.fail": "Stop with a message|msg: This play only supports RHEL 10",
    "ansible.builtin.fetch": "Copy files from managed nodes to the control node|src: /var/log/messages\ndest: logs/",
    "ansible.builtin.file": "Manage files, directories and links, with their owner and permissions|path: /srv/shared\nstate: directory\ngroup: ops\nmode: '2770'",
    "ansible.builtin.find": "List files that match a pattern, an age or a size|paths: /var/log\npatterns: '*.log'\nage: 7d",
    "ansible.builtin.get_url": "Download files over HTTP, HTTPS or FTP|url: http://content.lab.example.com/site.conf\ndest: /etc/site.conf\nmode: '0644'",
    "ansible.builtin.getent": "Look something up with getent|database: passwd\nkey: kim",
    "ansible.builtin.group": "Add and remove groups|name: ops\ngid: 5000\nstate: present",
    "ansible.builtin.group_by": "Make groups from facts|key: os_{{ ansible_facts['distribution'] }}",
    "ansible.builtin.hostname": "Set a server's host name|name: web1.lab.example.com",
    "ansible.builtin.import_role": "Bring in a role when the playbook is read|name: apache",
    "ansible.builtin.import_tasks": "Bring in a file of tasks when the playbook is read|file: users.yml",
    "ansible.builtin.include_role": "Run a role when the task is reached|name: apache",
    "ansible.builtin.include_tasks": "Run a file of tasks when the task is reached|file: users.yml",
    "ansible.builtin.include_vars": "Load variables from a file|file: vars/users.yml",
    "ansible.builtin.lineinfile": "Make sure one line is in a file, or isn't|path: /etc/ssh/sshd_config\nregexp: '^PermitRootLogin'\nline: PermitRootLogin no",
    "ansible.builtin.meta": "Tell Ansible to do something itself, such as run handlers now|flush_handlers",
    "ansible.builtin.package": "Install packages with whichever package manager the server has|name: tree\nstate: present",
    "ansible.builtin.package_facts": "Collect which packages are installed, as facts|manager: auto",
    "ansible.builtin.pause": "Wait for a time, or until somebody presses Enter|seconds: 10",
    "ansible.builtin.ping": "Check that Ansible can log in and use Python|",
    "ansible.builtin.raw": "Run a command without needing Python on the server|dnf -y install python3",
    "ansible.builtin.reboot": "Restart a server and wait for it to come back|reboot_timeout: 300",
    "ansible.builtin.replace": "Replace every match of a regular expression in a file|path: /etc/hosts\nregexp: 'old\\.example\\.com'\nreplace: new.example.com",
    "ansible.builtin.rpm_key": "Add or remove a GPG key in the RPM database|key: http://content.lab.example.com/RPM-GPG-KEY-lab\nstate: present",
    "ansible.builtin.script": "Copy a script to the server and run it there|cmd: scripts/check.sh --fast",
    "ansible.builtin.service": "Start, stop and enable services|name: httpd\nstate: started\nenabled: true",
    "ansible.builtin.service_facts": "Collect the state of every service, as facts|",
    "ansible.builtin.set_fact": "Set variables for a host|site_port: 8080",
    "ansible.builtin.setup": "Collect facts about servers|filter:\n  - ansible_distribution*",
    "ansible.builtin.shell": "Run a command through a shell, so pipes and redirection work|cmd: ps aux | wc -l > /tmp/count",
    "ansible.builtin.slurp": "Read a file from a managed node|src: /etc/machine-id",
    "ansible.builtin.stat": "Look at a file or a file system|path: /etc/passwd",
    "ansible.builtin.systemd_service": "Manage systemd units|name: httpd\nstate: restarted\ndaemon_reload: true",
    "ansible.builtin.tempfile": "Make a temporary file or directory|state: directory\nsuffix: build",
    "ansible.builtin.template": "Fill in a Jinja2 template and put it on managed nodes|src: vhost.conf.j2\ndest: /etc/httpd/conf.d/vhost.conf\nmode: '0644'\nvalidate: httpd -tf %s",
    "ansible.builtin.unarchive": "Unpack an archive, copying it from the control node first if needed|src: files/site.tar.gz\ndest: /var/www/html",
    "ansible.builtin.uri": "Ask a web service for a page, and check the answer|url: http://web1.lab.example.com/\nstatus_code: 200\nreturn_content: true",
    "ansible.builtin.user": "Manage user accounts|name: kim\nuid: 2001\ngroups: wheel\nappend: true\npassword: \"{{ user_password | password_hash('sha512') }}\"",
    "ansible.builtin.wait_for": "Wait for a port to open, or for a file|port: 8080\ntimeout: 60",
    "ansible.builtin.wait_for_connection": "Wait until Ansible can reach a server again|timeout: 300",
    "ansible.builtin.yum_repository": "Add and remove YUM repositories|name: lab\ndescription: Lab packages\nbaseurl: http://content.lab.example.com/lab\ngpgcheck: false",
    "ansible.posix.at": "Schedule a command to run once with at|command: /usr/local/bin/report.sh\ncount: 20\nunits: minutes",
    "ansible.posix.authorized_key": "Add or remove SSH public keys for an account|user: kim\nstate: present\nkey: \"{{ lookup('ansible.builtin.file', 'keys/kim.pub') }}\"",
    "ansible.posix.firewalld": "Allow services, ports and rich rules with firewalld|service: http\npermanent: true\nimmediate: true\nstate: enabled",
    "ansible.posix.mount": "Mount file systems, and manage /etc/fstab|path: /data\nsrc: LABEL=data\nfstype: xfs\nstate: mounted",
    "ansible.posix.seboolean": "Turn SELinux Booleans on and off|name: httpd_can_network_connect\nstate: true\npersistent: true",
    "ansible.posix.selinux": "Set the SELinux mode and policy|policy: targeted\nstate: enforcing",
    "ansible.posix.synchronize": "Copy directories with rsync|src: site/\ndest: /var/www/html/",
    "community.general.archive": "Make a compressed archive of files on a managed node|path: /etc\ndest: /root/etc.tar.gz",
    "community.general.filesystem": "Make a file system on a device|fstype: xfs\ndev: /dev/vg_data/lv_web",
    "community.general.flatpak": "Install and remove Flatpaks|name: org.example.Notes\nremote: lab",
    "community.general.flatpak_remote": "Manage Flatpak remotes|name: lab\nflatpakrepo_url: http://content.lab.example.com/lab.flatpakrepo",
    "community.general.lvg": "Manage LVM volume groups|vg: vg_data\npvs: /dev/vdb1\npesize: 8M",
    "community.general.lvol": "Manage LVM logical volumes|vg: vg_data\nlv: lv_web\nsize: 800m",
    "community.general.parted": "Manage partitions|device: /dev/vdb\nnumber: 1\nlabel: gpt\npart_end: 1GiB\nstate: present",
    "community.general.sefcontext": "Manage SELinux file context rules|target: '/srv/web(/.*)?'\nsetype: httpd_sys_content_t\nstate: present",
    "community.general.seport": "Manage SELinux port labels|ports: 8081\nproto: tcp\nsetype: http_port_t\nstate: present",
    "community.general.timezone": "Set the time zone|name: Australia/Brisbane",
  };
  const NOTES = {
    "ansible.builtin.command": "Characters such as $, |, < and > are passed on as they are. Use ansible.builtin.shell if you need them to work.",
    "ansible.builtin.file": "To set what's in a file, use ansible.builtin.copy or ansible.builtin.template.",
    "ansible.builtin.lineinfile": "For more than one line, use ansible.builtin.blockinfile or ansible.builtin.template.",
    "ansible.builtin.yum_repository": "This only writes the .repo file. It doesn't check that the repository works.",
    "ansible.posix.firewalld": "Nothing changes in the running firewall if only permanent is set. Set immediate as well, or reload firewalld.",
    "community.general.sefcontext": "This changes the rules, not the files. Run restorecon on the files afterwards.",
    "ansible.posix.selinux": "Turning SELinux off or back on only takes effect after a reboot. Check reboot_required in the result.",
  };
  // What common parameters mean.
  const OPTIONS = {
    owner: "The user who should own the file.", group: "The group that should own the file.", mode: "The permissions, such as '0644' or u=rw,g=r,o=r. Put quotes around a number so that YAML doesn't change it.", setype: "The type part of the SELinux context.", seuser: "The user part of the SELinux context.", serole: "The role part of the SELinux context.", selevel: "The level part of the SELinux context.", attributes: "Attributes, as shown by lsattr.", unsafe_writes: "Write to the file directly if it can't be swapped in one step.", backup: "Keep a copy of the old file, with the time in its name.", validate: "A command that checks the new file before it's used. %s is the file.", state: "Whether the thing should be there, and in what condition.", name: "What it's called.", path: "The file or directory on the managed node.", src: "Where it comes from.", dest: "Where it goes.", content: "The text to put in the file, instead of src.", remote_src: "Look for src on the managed node instead of the control node.", force: "Go ahead even if something is already there.", recurse: "Do the same to everything inside the directory.", follow: "Follow symbolic links.", creates: "A file. If it exists, the task is skipped.", removes: "A file. If it doesn't exist, the task is skipped.", chdir: "Change into this directory first.", executable: "The program to run it with.", regexp: "The regular expression to look for.", line: "The line that should be in the file.", block: "The lines to put between the markers.", insertafter: "Put it after the last line that matches this, or at EOF.", insertbefore: "Put it before the last line that matches this, or at BOF.", backrefs: "Let the line use groups from regexp, such as \\1.", create: "Make the file if it doesn't exist.", marker: "The marker lines. {mark} becomes BEGIN and END.",
    enabled: "Whether it's on.", daemon_reload: "Have systemd read its unit files again first.", masked: "Whether the unit is masked.", uid: "The user ID.", gid: "The group ID.", groups: "Extra groups for the user. Without append, the user leaves any others.", append: "Add to the user's groups instead of replacing them.", password: "The password, already hashed. The password_hash filter does this.", update_password: "Change the password always, or only when the user is made.", shell: "The login shell.", home: "The home directory.", comment: "The full name, or a description.", expires: "When the account expires, in seconds since 1970. -1 means never.", remove: "With state absent, delete the user's files too.", generate_ssh_key: "Make an SSH key pair for the user.", create_home: "Make the home directory.", system: "Make it a system account.", baseurl: "The address of the repository.", description: "The repository's name, as people see it.", gpgcheck: "Whether packages must be signed.", gpgkey: "Where the signing key is.", file: "The file to use.", permanent: "Change the saved settings, which are used after a reload or a reboot.", immediate: "Change the running firewall now, as well as the saved settings.", zone: "The firewalld zone. The default zone is used if you leave this out.", service: "The name of a service that firewalld knows.", port: "The port.", rich_rule: "A firewalld rich rule.", persistent: "Keep the change after a reboot.", policy: "The SELinux policy.", target: "The path, or a regular expression for paths.", ports: "Ports or ranges of ports.", proto: "The protocol.", fstype: "The kind of file system.", opts: "Options.", passno: "The order for checking the file system when the server starts.", dump: "Whether dump backs it up.", device: "The disk, such as /dev/vdb.", number: "The number of the partition.", label: "The kind of partition table. The default is msdos, so say gpt if you want one.", part_start: "Where the partition starts.", part_end: "Where the partition ends.", flags: "Partition flags, such as lvm.", vg: "The volume group.", pvs: "The physical volumes, separated by commas.", pesize: "The size of a physical extent.", lv: "The logical volume.", size: "How big it is. A number on its own is in megabytes, and 100%FREE takes what's left.", resizefs: "Grow the file system at the same time.", shrink: "Allow it to become smaller.", dev: "The device.", format: "The kind of compression.", minute: "The minute, 0 to 59 or *.", hour: "The hour, 0 to 23 or *.", day: "The day of the month.", month: "The month.", weekday: "The day of the week. Sunday is 0.", job: "The command to run.", special_time: "A nickname for a time, such as daily or reboot.", cron_file: "A file in /etc/cron.d to use instead of the user's crontab.", user: "The account.", url: "The web address.", status_code: "Status codes that count as success.", return_content: "Put the page into the result.", msg: "The message.", var: "A variable to show. Don't use {{ }}.", verbosity: "Only show it when you use this many -v.", that: "Conditions, written like when.", fail_msg: "What to say if a condition is false.", success_msg: "What to say if they're all true.", key: "The key.", exclusive: "Remove every other key.", command: "The command to run.", count: "How many units from now.", units: "The unit of time.", filter: "Only show facts whose names match.", autoremove: "Remove packages that nothing needs any more.", disable_gpg_check: "Install packages that aren't signed.", update_cache: "Read the repositories again first.", list: "List packages instead.", timeout: "How many seconds to wait.", flat: "Copy to dest without adding the server's name and the path.", free_form: "The command itself.", cmd: "The command to run.", argv: "The command as a list.", stdin: "Text to give the command.", paths: "Directories to look in.", patterns: "File names to look for.", age: "How old, such as 7d. -7d means newer than that.", file_type: "The kind of file.", data: "What to answer with.", flatpakrepo_url: "The address of the .flatpakrepo file.", remote: "The remote to install from.", method: "For everyone (system), or for one user.", replace: "What to put in its place.", directory_mode: "The permissions for new directories.", reboot_timeout: "How many seconds to wait for the server to come back.",
  };

  const installed = (sh, conf, name) => conf.collections.find((path) => sh.m.files.has(path + "/ansible_collections/" + name.split(".").slice(0, 2).join("/")));
  const known = (sh, conf) => Object.keys(DOCS).filter((name) => name.startsWith("ansible.builtin.") || installed(sh, conf, name));

  function page(sh, conf, name) {
    const [short, example] = DOCS[name].split("|");
    const at = name.startsWith("ansible.builtin.") ? "/usr/lib/python3.12/site-packages/ansible/modules/" + name.split(".").pop() + ".py" : installed(sh, conf, name) + "/ansible_collections/" + name.split(".").slice(0, 2).join("/") + "/plugins/modules/" + name.split(".").pop() + ".py";
    const pad = (text) => wrap(text, 70).split("\n").map((line) => "        " + line + "\n").join("");
    let out = "> " + name.toUpperCase() + "    (" + at + ")\n\n" + pad(short + "." + (NOTES[name] ? " " + NOTES[name] : "")) + "\nOPTIONS (= is mandatory):\n\n";
    for (const one of [...(moduleSpecs.get(name) || [])].sort((a, b) => (a.key < b.key ? -1 : 1))) {
      if (one.key[0] === "_") continue;
      out += (one.need ? "= " : "- ") + one.key + "\n" + pad(OPTIONS[one.key] || "See the real page for this one.") + (one.aliases.length ? "        aliases: [" + one.aliases.join(", ") + "]\n" : "") + (one.choices ? "        choices: [" + one.choices.join(", ") + "]\n" : "") + (one.other === undefined || one.other === null ? "" : "        default: " + one.other + "\n") + (one.type === "str" ? "" : "        type: " + one.type + "\n") + "\n";
    }
    out += "EXAMPLES:\n\n- name: " + short.replace(/, .*$/, "") + "\n  " + name + ":" + (/^\w+$/.test(example) ? " " + example : example ? "\n" + example.split("\n").map((line) => "    " + line).join("\n") : "") + "\n";
    return out;
  }

  function* doc(sh, opts, io) {
    const conf = settings(sh, io);
    const kind = opt(opts, "-t", "--type");
    if (kind && kind !== "module") {
      sh.world.note("The simulator only has the documentation for modules.");
      return 0;
    }
    const all = known(sh, conf);
    if (opts.has("-l", "--list", "-F", "--list_files")) {
      const some = opts.rest.length ? all.filter((name) => opts.rest.some((one) => name.startsWith(one + "."))) : all;
      const wide = Math.max(...some.map((name) => name.length), 0);
      const room = Math.max(20, 79 - wide - 5);
      io.out(some.sort().map((name) => { const text = DOCS[name].split("|")[0]; return name.padEnd(wide) + " " + (text.length > room ? text.slice(0, room) + "..." : text) + "\n"; }).join(""));
      sh.world.note("The real list has hundreds of modules. This one has those the labs use.");
      return 0;
    }
    if (!opts.rest.length) throw new Stop("Incorrect options passed");
    const texts = [];
    for (const said of opts.rest) {
      const name = [said, "ansible.builtin." + said.replace(/^ansible\.builtin\./, "").replace(/^systemd$/, "systemd_service").replace(/^yum$/, "dnf"), "ansible.posix." + said, "community.general." + said].find((one) => all.includes(one));
      if (!name) {
        warning(io, said + " was not found");
        if (COLLECTIONS[said.split(".").slice(0, 2).join(".")] && !installed(sh, conf, said)) sh.world.note("The collection " + said.split(".").slice(0, 2).join(".") + " isn't installed here.");
        continue;
      }
      if (opts.has("-s", "--snippet")) {
        const short = name.split(".").pop();
        texts.push("- name: " + DOCS[name].split("|")[0] + "\n  " + (name.startsWith("ansible.builtin.") ? short : name) + ":\n" + [...(moduleSpecs.get(name) || [])].sort((a, b) => (a.key < b.key ? -1 : 1)).filter((one) => one.key[0] !== "_").map((one) => { const words = wrap((one.need ? "(required) " : "") + (OPTIONS[one.key] || "See the real page."), 48).split("\n"); return "      " + (one.key + ":").padEnd(22) + " # " + words.join("\n" + " ".repeat(29) + "# ") + "\n"; }).join(""));
      } else texts.push(page(sh, conf, name));
    }
    if (texts.length) sh.world.note("These pages are written for the simulator, and are shorter than the real ones.");
    io.out(texts.join("\n\n"));
    return texts.length ? 0 : 1;
  }
  doc.flags = ["-l", "--list", "-s", "--snippet", "-F", "--list_files", "-j", "--json"];
  command("ansible-doc", ["-t", "--type", "-M", "--module-path", "-r", "--roles-path", "-e", "--entry-point", "--playbook-dir"], doc);

  // ---------------------------------------------------------------- Collections and roles to install

  // The archive of a collection, for a web server in a lab to give out.
  RHEL.collectionFile = function (name) {
    const [space, short] = name.split(".");
    const version = COLLECTIONS[name];
    const modules = Object.keys(DOCS).filter((one) => one.startsWith(name + "."));
    const entries = [["MANIFEST.json", RHEL.json({ collection_info: { name: short, namespace: space, version }, format: 1 }, 2) + "\n"], ["README.md", "# " + name + "\n"], ["meta/runtime.yml", "---\nrequires_ansible: '>=2.14.0'\n"], ...modules.map((one) => ["plugins/modules/" + one.split(".").pop() + ".py", "#!/usr/bin/python\n# " + DOCS[one].split("|")[0] + ".\n"])];
    return { name: name.replace(".", "-") + "-" + version + ".tar.gz", archive: { squash: "gz", entries: entries.map(([path, data]) => [path, Object.assign(new RHEL.Node("f", { mode: 0o644, uid: 0, gid: 0, time: Date.UTC(2026, 9, 1) }), { data })]) } };
  };

  const temp = (sh) => sh.vars.get("HOME") + "/.ansible/tmp/ansible-local-4021" + sh.world.hex(8) + "/tmp" + sh.world.hex(8);
  // A tar file from the web or from here.
  function bring(sh, url) {
    if (/^https?:/.test(url)) return RHEL.fetchNode(sh.m, url);
    const path = sh.files.absolute(sh, url.replace(/^file:\/\//, "").replace(/^~/, sh.vars.get("HOME")));
    return sh.m.files.has(path, "f") ? sh.files.get(sh, path) : null;
  }
  const put = (sh, path, data) => {
    sh.call(["mkdir", "-p", dirname(path)], { in: "", out: () => {}, err: () => {} });
    const files = sh.m.files;
    if (!files.has(dirname(path))) {
      const made = RHEL.quiet(sh.m, sh.m.user(sh.user), "mkdir -p " + RHEL.quoteWord(dirname(path)));
      if (made.status) throw new Stop(made.err.trim());
    }
    if (data !== null) files.write(sh, path, data);
  };

  function* collections(sh, opts, io, conf, wanted) {
    const given = opt(opts, "-p", "--collections-path");
    const into = given ? sh.files.absolute(sh, given.replace(/^~/, sh.vars.get("HOME"))) : conf.collections[0];
    if (given && !conf.collections.includes(into)) warning(io, "The specified collections path '" + into + "' is not part of the configured Ansible collections paths '" + conf.collections.join(":") + "'. The installed collection will not be picked up in an Ansible run, unless within a playbook-adjacent collections directory.");
    const ready = [];
    for (const one of wanted) {
      const from = one.source || one.name;
      if (!/\.tar\.gz$|^https?:|^file:|^\//.test(from)) {
        io.out("Starting galaxy collection install process\nProcess install dependency map\n");
        sh.world.note("The practice servers can't reach galaxy.ansible.com. Install the collection from the address the task gives you.");
        throw new Stop("Unknown error when attempting to call Galaxy at 'https://galaxy.ansible.com/api/': <urlopen error [Errno -2] Name or service not known>. <urlopen error [Errno -2] Name or service not known>");
      }
      const short = from.split("/").pop();
      if (/^https?:/.test(from)) io.out("Downloading " + from + " to " + temp(sh) + "/" + short.replace(/\.tar\.gz$/, "") + "-" + sh.world.hex(8) + "\n");
      const node = bring(sh, from);
      if (!node) throw new Stop(/^https?:/.test(from) ? "Failed to download collection tar from '" + from + "': HTTP Error 404: Not Found. HTTP Error 404: Not Found" : "Neither the collection requirement entry key 'name', nor 'source' point to a concrete resolvable collection artifact. Also 'name' is not an FQCN. A valid collection name must be in the format <namespace>.<collection>. Please make sure that the namespace and the collection name contain characters from [a-zA-Z0-9_] only.\n\n* " + from);
      const manifest = node.archive && (node.archive.entries || []).find(([path]) => path === "MANIFEST.json");
      if (!manifest) throw new Stop("Collection at '" + from + "' does not contain the required file MANIFEST.json.");
      const { namespace, name, version } = JSON.parse(manifest[1].data).collection_info;
      ready.push({ name: namespace + "." + name, version, node, path: into + "/ansible_collections/" + namespace + "/" + name });
    }
    io.out("Starting galaxy collection install process\n");
    const todo = ready.filter((one) => opts.has("--force", "-f") || !sh.m.files.has(one.path));
    if (!todo.length) {
      io.out("Nothing to do. All requested collections are already installed. If you want to reinstall them, consider using `--force`.\n");
      return 0;
    }
    io.out("Process install dependency map\nStarting collection install process\n");
    for (const one of todo) {
      io.out("Installing '" + one.name + ":" + one.version + "' to '" + one.path + "'\n");
      for (const [path, each] of one.node.archive.entries) put(sh, one.path + "/" + path, each.data);
      io.out(one.name + ":" + one.version + " was installed successfully\n");
    }
    return 0;
  }

  function* roles(sh, opts, io, conf, wanted) {
    const given = opt(opts, "-p", "--roles-path");
    const into = given ? sh.files.absolute(sh, given.replace(/^~/, sh.vars.get("HOME"))) : conf.roles[0];
    io.out("Starting galaxy role install process\n");
    for (const one of wanted) {
      const from = one.src || one.name;
      const name = one.src && one.name ? one.name : from.split("/").pop().replace(/\.(?:tar\.gz|tgz|git)$/, "");
      const path = into + "/" + name;
      if (sh.m.files.has(path) && !opts.has("--force", "-f")) {
        io.out("- " + name + (one.src || true ? " is already installed, skipping.\n" : ""));
        continue;
      }
      if (!/^https?:|^file:|^\/|\.(?:tar\.gz|tgz)$/.test(from)) {
        warning(io, "- " + from + " was NOT installed successfully: Unknown error when attempting to call Galaxy at 'https://galaxy.ansible.com/api': <urlopen error [Errno -2] Name or service not known>. <urlopen error [Errno -2] Name or service not known>");
        sh.world.note("The practice servers can't reach galaxy.ansible.com. Install the role from the address the task gives you.");
        throw new Stop("- you can use --ignore-errors to skip failed roles and finish processing the list.");
      }
      const remote = /^https?:|^file:/.test(from);
      if (remote) io.out("- downloading role from " + from + "\n");
      const node = bring(sh, from);
      if (!node || !node.archive || !node.archive.entries) {
        io.err(" [ERROR]: failed to download the file: HTTP Error 404: Not Found\n");
        warning(io, "- " + name + " was NOT installed successfully.");
        throw new Stop("- you can use --ignore-errors to skip failed roles and finish processing the list.");
      }
      io.out("- extracting " + name + " to " + path + "\n");
      // The role is what's in the directory at the top of the archive.
      const names = node.archive.entries.map(([path_]) => path_.replace(/^\.\//, "").replace(/\/$/, ""));
      const top = names.map((each) => /^(.*?)\/?(?:tasks|meta)\/main\.ya?ml$/.exec(each)).find(Boolean);
      const base = top && top[1] ? top[1] + "/" : "";
      node.archive.entries.forEach(([, each], i) => { const at = names[i]; if (at.startsWith(base) && at !== base.replace(/\/$/, "")) put(sh, path + "/" + at.slice(base.length) + (each.type === "d" ? "/." : ""), each.type === "d" ? null : each.data); });
      io.out("- " + name + " was installed successfully\n");
    }
    return 0;
  }

  const META = "galaxy_info:\n  author: your name\n  description: your role description\n  company: your company (optional)\n\n  license: license (GPL-2.0-or-later, MIT, etc)\n\n  min_ansible_version: 2.1\n\n  # platforms:\n  # - name: Fedora\n  #   versions:\n  #   - all\n\n  galaxy_tags: []\n\ndependencies: []\n  # List your role dependencies here, one per line. Be sure to remove the '[]' above,\n  # if you add dependencies to this list.\n";

  function* galaxy(sh, opts, io) {
    const conf = settings(sh, io);
    let [type, what, ...names] = opts.rest;
    const both = /^(?:install|list|init|remove|search|info|setup|login|import|delete)$/.test(type || "");
    if (both) {
      names = what === undefined ? names : [what, ...names];
      [type, what] = ["role", type];
    }
    if (!type) {
      io.err("usage: ansible-galaxy [-h] [--version] [-v] TYPE ...\nansible-galaxy: error: the following arguments are required: TYPE\n");
      return 2;
    }
    const { files } = sh.m;
    const file = opt(opts, "-r", "--requirements-file", "--role-file");
    if (what === "init") {
      const [name] = names;
      if (!name) {
        io.err("usage: ansible-galaxy " + type + " init [-h] [-s API_SERVER] [--token API_KEY] [-c]\nansible-galaxy " + type + " init: error: the following arguments are required: " + type + "_name\n");
        return 2;
      }
      const base = opt(opts, "--init-path") || ".";
      if (type === "collection") {
        const [space, short] = name.split(".");
        if (!short || !/^[a-z]\w*\.[a-z]\w*$/.test(name)) throw new Stop("Invalid collection name '" + name + "', name must be in the format <namespace>.<collection>. \nPlease make sure namespace and collection name contains characters from [a-zA-Z0-9_] only.");
        const at = sh.files.absolute(sh, base + "/" + space + "/" + short);
        for (const [path, data] of [["README.md", "# Ansible Collection - " + name + "\n\nDocumentation for the collection.\n"], ["galaxy.yml", "namespace: " + space + "\nname: " + short + "\nversion: 1.0.0\nreadme: README.md\nauthors:\n- your name <example@domain.com>\n"], ["meta/runtime.yml", "---\n"], ["plugins/README.md", "# Collections Plugins Directory\n"], ["docs/.", null], ["roles/.", null]]) put(sh, at + "/" + path, data);
        io.out("- Collection " + name + " was created successfully\n");
        return 0;
      }
      const at = sh.files.absolute(sh, base + "/" + name);
      if (files.has(at) && !opts.has("--force", "-f")) throw new Stop("- the directory " + base + "/" + name + " already exists. You can use --force to re-initialize this directory,\nhowever it will reset any main.yml files that may have\nbeen modified there already.");
      for (const [path, data] of [...["defaults", "handlers", "tasks", "vars"].map((dir) => [dir + "/main.yml", "---\n# " + dir + " file for " + name + "\n"]), ["meta/main.yml", META], ["README.md", "Role Name\n=========\n\nA brief description of the role goes here.\n\nRole Variables\n--------------\n\nExample Playbook\n----------------\n\n    - hosts: servers\n      roles:\n         - { role: username.rolename, x: 42 }\n"], ["tests/inventory", "localhost\n\n"], ["tests/test.yml", "---\n- hosts: localhost\n  remote_user: root\n  roles:\n    - " + name + "\n"], ["files/.", null], ["templates/.", null]]) put(sh, at + "/" + path, data);
      io.out("- Role " + name + " was created successfully\n");
      return 0;
    }
    if (what === "install") {
      let wanted = names.map((name) => ({ name }));
      let coll = [];
      if (file) {
        const path = sh.files.absolute(sh, file);
        if (!files.has(path)) throw new Stop("The requirements file '" + path + "' does not exist.");
        const data = parse(sh, sh.files.read(sh, path), path);
        if (data === null) throw new Stop("No requirements found in file '" + path + "'");
        const read = (one) => (typeof one === "string" ? { name: one } : { ...one });
        if (Array.isArray(data)) wanted = data.map(read);
        else {
          const extra = Object.keys(data).filter((key) => !["roles", "collections"].includes(key));
          if (extra.length) throw new Stop("Expecting only 'roles' and/or 'collections' as base keys in the requirements file. Found: " + extra.join(", "));
          wanted = (data.roles || []).map(read);
          coll = (data.collections || []).map(read);
        }
      }
      if (type === "collection") {
        if (!file) coll = wanted;
        if (!coll.length) throw new Stop("You must specify a collection name or a requirements file.");
        return yield* collections(sh, opts, io, conf, coll);
      }
      if (!wanted.length && !coll.length) throw new Stop("- you must specify a user/role name or a roles file");
      if (wanted.length) yield* roles(sh, opts, io, conf, wanted);
      if (coll.length && both) yield* collections(sh, opts, io, conf, coll);
      return 0;
    }
    if (what === "list" && type === "collection") {
      const [only] = names;
      let any = false;
      for (const path of conf.collections) {
        const base = path + "/ansible_collections";
        if (!files.has(base, "d")) continue;
        const rows = [];
        for (const [space, node] of files.get(ROOT, base).kids) if (node.type === "d") for (const name of node.kids.keys()) {
          const manifest = base + "/" + space + "/" + name + "/MANIFEST.json";
          if (files.has(manifest) && (!only || only === space + "." + name)) rows.push([space + "." + name, JSON.parse(files.text(manifest)).collection_info.version]);
        }
        if (!rows.length) continue;
        any = true;
        const [wide, tall] = [Math.max(10, ...rows.map((row) => row[0].length)), Math.max(7, ...rows.map((row) => row[1].length))];
        io.out("\n# " + base + "\n" + "Collection".padEnd(wide) + " " + "Version".padEnd(tall) + "\n" + "-".repeat(wide) + " " + "-".repeat(tall) + "\n" + rows.sort().map((row) => row[0].padEnd(wide) + " " + row[1].padEnd(tall) + "\n").join(""));
      }
      if (!any && only) throw new Stop("- unable to find " + only + " in collection paths");
      return 0;
    }
    if (what === "list") {
      const given = opt(opts, "-p", "--roles-path");
      for (const path of given ? [sh.files.absolute(sh, given)] : conf.roles) {
        if (!files.has(path, "d")) {
          warning(io, "- the configured path " + path + " does not exist.");
          continue;
        }
        const all = [...files.get(ROOT, path).kids.keys()].filter((name) => files.has(path + "/" + name, "d") && (!names.length || names.includes(name)));
        if (!names.length || all.length) io.out("# " + path + "\n" + all.map((name) => "- " + name + ", (unknown version)\n").join(""));
      }
      return 0;
    }
    if (what === "remove" && type === "role") {
      for (const name of names) {
        const at = conf.roles.map((path) => path + "/" + name).find((path) => files.has(path, "d"));
        if (!at) io.out("- " + name + " is not installed, skipping.\n");
        else {
          const gone = RHEL.quiet(sh.m, sh.m.user(sh.user), "rm -rf " + RHEL.quoteWord(at));
          if (gone.status) throw new Stop("Failed to remove role " + name + ": " + gone.err.trim());
          io.out("- successfully removed " + name + "\n");
        }
      }
      return 0;
    }
    if (/^(?:build|search|info|download|verify|publish|import|delete|setup)$/.test(what || "")) {
      sh.world.note("The simulator's ansible-galaxy has init, install, list and remove.");
      return 1;
    }
    io.err("usage: ansible-galaxy " + type + " [-h] ACTION ...\nansible-galaxy " + type + ": error: " + (what ? "argument ACTION: invalid choice: '" + what + "'" : "the following arguments are required: ACTION") + "\n");
    return 2;
  }
  galaxy.flags = ["--force", "-f", "--force-with-deps", "-n", "--no-deps", "--ignore-errors", "-i", "--ignore-certs", "--offline", "-U", "--upgrade", "--pre", "-g", "--keep-scm-meta"];
  command("ansible-galaxy", ["-r", "--requirements-file", "--role-file", "-p", "--roles-path", "--collections-path", "--init-path", "-s", "--server", "--token", "--api-key", "--timeout"], galaxy);

  // ---------------------------------------------------------------- ansible-navigator

  const NAV = {
    "ansible-navigator": { ansible: { config: { help: 0, path: 0 }, cmdline: 0, doc: { help: 0, plugin: 0 }, inventory: { help: 0, entries: 0 }, playbook: { path: 0 } }, "ansible-builder": 0, "ansible-lint": 0, "ansible-runner": 0, app: 0, "collection-doc-cache-path": 0, color: 0, editor: 0, "enable-prompts": 0, exec: 0, "execution-environment": { "container-engine": ["auto", "podman", "docker"], "container-options": 0, enabled: true, "environment-variables": 0, image: 0, pull: { arguments: 0, policy: ["always", "missing", "never", "tag"] }, "volume-mounts": 0 }, format: 0, images: 0, "inventory-columns": 0, logging: { append: true, file: 0, level: ["debug", "info", "warning", "error", "critical"] }, mode: ["stdout", "interactive"], "playbook-artifact": { enable: true, replay: 0, "save-as": 0, timeout: 0 }, settings: 0, "time-zone": 0 },
  };
  const quoted = (value) => (typeof value === "string" ? "'" + value + "'" : RHEL.repr(value));
  function wrong(data, rules, path = "") {
    if (!RHEL.isMap(data)) return "In '" + path + "': " + quoted(data) + " is not of type 'object'.";
    const extra = Object.keys(data).filter((key) => !(key in rules));
    if (extra.length) return "In '" + (path || "root") + "': Additional properties are not allowed (" + extra.map(quoted).join(", ") + (extra.length > 1 ? " were" : " was") + " unexpected).";
    for (const [key, value] of Object.entries(data)) {
      const rule = rules[key];
      const at = path ? path + "." + key : key;
      if (Array.isArray(rule) && !rule.includes(value)) return "In '" + at + "': " + quoted(value) + " is not one of [" + rule.map(quoted).join(", ") + "].";
      if (rule === true && typeof value !== "boolean") return "In '" + at + "': " + quoted(value) + " is not of type 'boolean'.";
      if (RHEL.isMap(rule)) {
        const inner = wrong(value, rule, at);
        if (inner) return inner;
      }
    }
    return "";
  }

  // ansible-navigator comes with Ansible Automation Platform, so a lab has to ask for it.
  function* navigator(sh, args, io) {
    const { files } = sh.m;
    if (args.includes("--version")) {
      io.out("ansible-navigator 26.11.1\n");
      return 0;
    }
    const mine = ["-m", "--mode", "--ee", "--execution-environment", "--eei", "--execution-environment-image", "--pp", "--pull-policy", "--ce", "--container-engine", "--pae", "--playbook-artifact-enable", "--pas", "--playbook-artifact-save-as", "--lf", "--log-file", "--ll", "--log-level", "--la", "--log-append", "-i", "--inventory", "--senv", "--set-environment-variable", "--penv", "--pass-environment-variable"];
    const set = {};
    const rest = [];
    let what = "";
    for (let i = 0; i < args.length; i += 1) {
      const [name, ...value] = args[i].split("=");
      if (args[i] === "--ep" || args[i] === "--enable-prompts") set["--ep"] = true;
      else if (mine.includes(name)) {
        const said = value.length ? value.join("=") : args[i += 1];
        if (name === "-i" || name === "--inventory") rest.push("-i", said);
        else set[name] = said;
      } else if (!what && args[i][0] !== "-") what = args[i];
      else rest.push(args[i]);
    }
    // Navigator wraps each part of a message on its own, and cuts long words.
    const fold = (text) => {
      const out = [""];
      for (let word of text.split(" ")) {
        for (;;) {
          const line = out[out.length - 1];
          const room = 71 - (line ? line.length + 1 : 0);
          if (word.length <= room) {
            out[out.length - 1] = line ? line + " " + word : word;
            break;
          }
          if (word.length <= 71) {
            out.push(word);
            break;
          }
          out[out.length - 1] = (line ? line + " " : "") + word.slice(0, room);
          word = word.slice(room);
          out.push("");
        }
      }
      return out;
    };
    const bullet = (kind, ...parts) => (kind + ": ").padStart(9) + parts.flatMap(fold).join("\n         ") + "\n";
    const trouble = (errors) => {
      io.err("Warning: Issues were found while applying the settings.\n" + bullet("Hint", "Command provided: '" + args.join(" ") + "'") + "\n" + errors + "\n" + bullet("Note", "Configuration failed, using default log file location. (" + sh.cwd + "/ansible-navigator.log) Log level set to debug") + bullet("Hint", "Review the hints and log file to see what went wrong."));
      return 1;
    };
    const env = sh.vars.get("ANSIBLE_NAVIGATOR_CONFIG");
    const home = sh.vars.get("HOME");
    const names = [...(env ? [sh.files.absolute(sh, env)] : []), ...["yml", "yaml", "json"].map((end) => sh.files.absolute(sh, "ansible-navigator." + end)), ...["yml", "yaml", "json"].map((end) => home + "/.ansible-navigator." + end)];
    const path = names.find((one) => files.has(one, "f"));
    let conf = {};
    if (path) {
      let data;
      try {
        data = parse(sh, sh.files.read(sh, path), path);
      } catch (error) {
        if (!(error instanceof Stop)) throw error;
        const where = /The error appears to be in '.*?': line (\d+), column (\d+)/.exec(error.message);
        const why = error.message.split("\n")[0].replace(/^.*?ansible parser error: /, "").replace(/^.*?Error was: /, "");
        return trouble(bullet("Error", "Settings file found " + path + ", but failed to load it.", "  error was: '" + (where ? /mapping values|did not find|found|could not/.exec(error.message) ? (/(mapping values are not allowed[^\n]*|did not find[^\n]*|found [^\n]*|could not find expected ':')/.exec(error.message) || [why])[0].replace(/ {2,}.*$/, "").replace(/(allowed) in this context/, "$1 in this context") : why : why) + "   in \"" + path + "\", line " + (where ? where[1] : 1) + ", column " + (where ? where[2] : 1) + "'") + bullet("Hint", "Try checking the settings file '" + path + "'and ensure it is properly formatted"));
      }
      const bad = data === null ? "In 'root': None is not of type 'object'." : wrong(data, NAV);
      if (bad) return trouble(bullet("Error", "The following errors were found in the settings file (" + path + "):", bad) + bullet("Hint", "Check the settings file and compare it to the current version.", "The current version can be found here: (https://ansible-navigator.readthedocs.io/en/latest/settings/#ansible-navigator-settings)", "The schema used for validation can be seen with 'ansible-navigator settings --schema'", "A sample settings file can be created with 'ansible-navigator settings --sample'"));
      conf = data["ansible-navigator"] || {};
    }
    const get = (flags, ...keys) => { const flag = flags.find((one) => set[one] !== undefined); return flag ? set[flag] : keys.reduce((value, key) => (value === undefined || value === null ? undefined : value[key]), conf); };
    // Prompts only work with ordinary text and no artifact, so turning them on sets both.
    const prompts = Boolean(set["--ep"]) || RHEL.yes(conf["enable-prompts"] ?? false);
    const mode = prompts ? "stdout" : get(["-m", "--mode"], "mode") || "interactive";
    if (!["stdout", "interactive"].includes(mode)) return trouble(bullet("Error", "Mode must be one of 'stdout' or 'interactive', but set as '" + mode + "' in command line parameters"));
    const ee = String(get(["--ee", "--execution-environment"], "execution-environment", "enabled") ?? true);
    if (/^(?:true|yes|1)$/i.test(ee) && !sh.exists("podman") && !sh.exists("docker")) {
      sh.world.note("Navigator normally runs playbooks in a container. These servers don't have podman, so turn execution environments off with --ee false, or in the settings file.");
      return trouble(bullet("Error", "No container engine could be found: 'auto', set by 'Defaults'") + bullet("Hint", "Try installing 'podman', 'docker' or 'container'"));
    }
    const log = get(["--lf", "--log-file"], "logging", "file") || "./ansible-navigator.log";
    try {
      const at = sh.files.absolute(sh, log.replace(/^~/, home));
      if (!files.has(at)) files.write(sh, at, "");
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
    }
    if (mode === "interactive" && !(what === "settings")) {
      sh.world.note("On a real server this opens a full-screen page you move around with number keys and Esc. The simulator only has the other mode: add -m stdout.");
      return 0;
    }
    // Settings can name the inventory and an ansible.cfg.
    const own = conf.ansible || {};
    if (own.inventory && Array.isArray(own.inventory.entries) && !rest.includes("-i")) rest.push(...own.inventory.entries.flatMap((one) => ["-i", one]));
    if (own.config && own.config.path) sh.vars.set("ANSIBLE_CONFIG", own.config.path);
    const give = (names_, words) => { const takes = [...SHARED, "-t", "--tags", "--skip-tags", "--start-at-task", "--host", "--output"]; const opts = RHEL.options(words, takes.join(" ")); opts.loud = words.filter((one) => /^-v+$/.test(one)).reduce((n, one) => n + one.length - 1, 0); return opts; };
    try {
      if (what === "run") {
        const opts = give("ansible-playbook", rest);
        if (opts.has("-K", "--ask-become-pass", "-k", "--ask-pass", "-J", "--ask-vault-pass") && !prompts) {
          sh.world.note("Navigator can't ask for passwords unless prompts are turned on. Use a password file, or add --enable-prompts, which is --ep for short.");
        }
        let kept = "";
        const { out } = io;
        const book = opts.rest[0];
        if (!book) {
          io.err("Error: A playbook is required.\n");
          return 1;
        }
        if (!files.has(sh.files.absolute(sh, book))) {
          io.out("Please review the log for errors.\n");
          throw new Stop("the playbook: " + book + " could not be found");
        }
        const status = yield* playbook(sh, opts, { ...io, out: (more) => { kept += more; out(kept.length === more.length ? more : more); } });
        const save = get(["--pae", "--playbook-artifact-enable"], "playbook-artifact", "enable");
        if (!prompts && !/^(?:false|no|0)$/i.test(String(save)) && !opts.has("--syntax-check")) {
          const name = sh.files.absolute(sh, book).replace(/\.ya?ml$/, "") + "-artifact-" + new Date(sh.world.now).toISOString().slice(0, 23).replace("Z", "") + "+00:00.json";
          files.write(sh, name, RHEL.json({ playbook: sh.files.absolute(sh, book), status: status ? "failed" : "successful", stdout: kept.split("\n"), version: "2.0.0" }, 4) + "\n");
        }
        return status;
      }
      if (what === "inventory") return yield* stockCommand(sh, give("ansible-inventory", rest), io);
      if (what === "doc") return yield* doc(sh, RHEL.options(rest, "-t --type"), io);
      if (what === "config") return yield* RHEL.commands.get("ansible-config").run(sh, rest, io);
      if (what === "settings") {
        const show = { "ansible-navigator": { "execution-environment": { enabled: false }, mode: "stdout", "playbook-artifact": { enable: false } } };
        if (rest.includes("--sample")) {
          io.out("---\n" + RHEL.toYaml(show, 2));
          sh.world.note("The real sample lists every setting. This is a short one that works on these servers.");
        } else io.out(RHEL.toYaml({ "ansible-navigator": { "execution-environment": { enabled: /^(?:true|yes)$/i.test(ee) }, mode, settings: path || "" } }, 2));
        return 0;
      }
      if (what === "collections") {
        const all = settings(sh, io);
        const found = Object.keys(COLLECTIONS).filter((name) => installed(sh, all, name));
        io.out(RHEL.toYaml({ collections: [...found.map((name) => ({ known_as: name, path: installed(sh, all, name) + "/ansible_collections/" + name.replace(".", "/"), version: COLLECTIONS[name] })), ...(installed(sh, all, "redhat.rhel_system_roles") ? [{ known_as: "redhat.rhel_system_roles", path: "/usr/share/ansible/collections/ansible_collections/redhat/rhel_system_roles", version: "2.7.1" }] : [])] }, 2));
        return 0;
      }
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      io.err("ERROR! " + error.message.replace(/\n$/, "") + "\n");
      return error.status;
    }
    io.err("usage: ansible-navigator [-h] [--version] [--rad ANSIBLE_RUNNER_ARTIFACT_DIR] …\n                         {subcommand} --help ...\nansible-navigator: error: argument {subcommand} --help: invalid choice: '" + what + "' (choose from 'builder', 'collections', 'config', 'doc', 'exec', 'images', 'inventory', 'lint', 'replay', 'run', 'settings', 'welcome')\n");
    return 2;
  }
  RHEL.add("ansible-navigator", navigator, { pkg: "ansible-navigator" });

  // ---------------------------------------------------------------- RHEL system roles

  // Short playbooks that use the real roles' variables and end in the same place.
  const SYSTEM = {
    timesync: {
      defaults: "---\ntimesync_ntp_servers: []\n",
      tasks: "---\n- name: Install chrony\n  ansible.builtin.package:\n    name: chrony\n    state: present\n\n- name: Generate chrony.conf file\n  ansible.builtin.template:\n    src: chrony.conf.j2\n    dest: /etc/chrony.conf\n    mode: '0644'\n  notify: Restart chronyd\n\n- name: Enable chronyd\n  ansible.builtin.service:\n    name: chronyd\n    state: started\n    enabled: true\n",
      handlers: "---\n- name: Restart chronyd\n  ansible.builtin.service:\n    name: chronyd\n    state: restarted\n",
      template: ["chrony.conf.j2", "#\n# Ansible managed\n#\n# system_role:timesync\n\n{% for value in timesync_ntp_servers %}\n{{ 'pool' if value.pool | default(false) else 'server' }} {{ value.hostname }}{{ ' minpoll ' ~ value.minpoll if value.minpoll is defined else '' }}{{ ' maxpoll ' ~ value.maxpoll if value.maxpoll is defined else '' }}{{ ' iburst' if value.iburst | default(false) else '' }}{{ ' prefer' if value.prefer | default(false) else '' }}\n{% endfor %}\n\n# Allow the system clock to be stepped in the first three updates.\nmakestep 1.0 3\n\n# Enable kernel synchronization of the real-time clock (RTC).\nrtcsync\n\n# Record the rate at which the system clock gains/losses time.\ndriftfile /var/lib/chrony/drift\n"],
    },
    selinux: {
      defaults: "---\nselinux_state: null\nselinux_policy: null\nselinux_booleans: []\nselinux_fcontexts: []\nselinux_ports: []\nselinux_restore_dirs: []\n",
      tasks: "---\n- name: Set permanent SELinux state\n  ansible.posix.selinux:\n    policy: \"{{ selinux_policy or 'targeted' }}\"\n    state: \"{{ selinux_state }}\"\n  when: selinux_state is not none\n  register: selinux_mod_output\n\n- name: Set selinux_reboot_required\n  ansible.builtin.set_fact:\n    selinux_reboot_required: \"{{ selinux_mod_output.reboot_required | default(false) }}\"\n\n- name: Fail if reboot is required\n  ansible.builtin.fail:\n    msg: Reboot is required to apply changes. Re-execute the role after boot.\n  when: selinux_reboot_required\n\n- name: Set SELinux booleans\n  ansible.posix.seboolean:\n    name: \"{{ __selinux_item.name }}\"\n    state: \"{{ __selinux_item.state }}\"\n    persistent: \"{{ __selinux_item.persistent | default(false) }}\"\n  loop: \"{{ selinux_booleans }}\"\n  loop_control:\n    loop_var: __selinux_item\n\n- name: Set SELinux file contexts\n  community.general.sefcontext:\n    target: \"{{ __selinux_item.target }}\"\n    setype: \"{{ __selinux_item.setype }}\"\n    ftype: \"{{ __selinux_item.ftype | default('a') }}\"\n    state: \"{{ __selinux_item.state | default('present') }}\"\n  loop: \"{{ selinux_fcontexts }}\"\n  loop_control:\n    loop_var: __selinux_item\n\n- name: Set an SELinux label on a port\n  community.general.seport:\n    ports: \"{{ __selinux_item.ports }}\"\n    proto: \"{{ __selinux_item.proto | default('tcp') }}\"\n    setype: \"{{ __selinux_item.setype }}\"\n    state: \"{{ __selinux_item.state | default('present') }}\"\n  loop: \"{{ selinux_ports }}\"\n  loop_control:\n    loop_var: __selinux_item\n\n- name: Restore SELinux labels on filesystem tree\n  ansible.builtin.command: restorecon -R -F -v {{ __selinux_item }}\n  loop: \"{{ selinux_restore_dirs }}\"\n  loop_control:\n    loop_var: __selinux_item\n  register: restorecon_cmd\n  changed_when: restorecon_cmd.stdout | length > 0\n",
    },
    firewall: {
      defaults: "---\nfirewall: []\n",
      tasks: "---\n- name: Install firewalld\n  ansible.builtin.package:\n    name: firewalld\n    state: present\n\n- name: Enable and start firewalld service\n  ansible.builtin.service:\n    name: firewalld\n    state: started\n    enabled: true\n\n- name: Configure firewall services\n  ansible.posix.firewalld:\n    service: \"{{ item.1 }}\"\n    zone: \"{{ item.0.zone | default(omit) }}\"\n    permanent: \"{{ item.0.permanent | default(true) }}\"\n    immediate: \"{{ item.0.runtime | default(true) }}\"\n    state: \"{{ item.0.state }}\"\n  loop: \"{{ [firewall] | flatten | selectattr('service', 'defined') | list | subelements_of('service') }}\"\n\n- name: Configure firewall ports\n  ansible.posix.firewalld:\n    port: \"{{ item.1 }}\"\n    zone: \"{{ item.0.zone | default(omit) }}\"\n    permanent: \"{{ item.0.permanent | default(true) }}\"\n    immediate: \"{{ item.0.runtime | default(true) }}\"\n    state: \"{{ item.0.state }}\"\n  loop: \"{{ [firewall] | flatten | selectattr('port', 'defined') | list | subelements_of('port') }}\"\n",
    },
    storage: {
      defaults: "---\nstorage_pools: []\nstorage_volumes: []\n",
      tasks: "---\n- name: Make the volume groups\n  community.general.lvg:\n    vg: \"{{ pool.name }}\"\n    pvs: \"{{ pool.disks | map('regex_replace', '^(?!/)', '/dev/') | join(',') }}\"\n  loop: \"{{ storage_pools }}\"\n  loop_control:\n    loop_var: pool\n    label: \"{{ pool.name }}\"\n\n- name: Manage each pool's volumes\n  ansible.builtin.include_tasks: volume.yml\n  loop: \"{{ storage_pools | subelements_of('volumes') }}\"\n  loop_control:\n    label: \"{{ item.1.name }}\"\n\n- name: Manage volumes on whole disks\n  ansible.builtin.include_tasks: disk.yml\n  loop: \"{{ storage_volumes }}\"\n",
      more: { "tasks/volume.yml": "---\n- name: Make the logical volume\n  community.general.lvol:\n    vg: \"{{ item.0.name }}\"\n    lv: \"{{ item.1.name }}\"\n    size: \"{{ item.1.size | regex_replace('\\\\s*([KMGT])i?B$', '\\\\1') | lower }}\"\n    resizefs: true\n\n- name: Make the file system\n  community.general.filesystem:\n    dev: /dev/{{ item.0.name }}/{{ item.1.name }}\n    fstype: \"{{ item.1.fs_type | default('xfs') }}\"\n\n- name: Mount the file system\n  ansible.posix.mount:\n    path: \"{{ item.1.mount_point }}\"\n    src: /dev/mapper/{{ item.0.name }}-{{ item.1.name }}\n    fstype: \"{{ item.1.fs_type | default('xfs') }}\"\n    opts: \"{{ item.1.mount_options | default('defaults') }}\"\n    state: mounted\n  when: item.1.mount_point is defined\n", "tasks/disk.yml": "---\n- name: Make the file system\n  community.general.filesystem:\n    dev: \"{{ item.disks[0] | regex_replace('^(?!/)', '/dev/') }}\"\n    fstype: \"{{ item.fs_type | default('xfs') }}\"\n    opts: \"{{ '-L ' ~ item.fs_label if item.fs_label is defined else omit }}\"\n\n- name: Mount the file system\n  ansible.posix.mount:\n    path: \"{{ item.mount_point }}\"\n    src: \"{{ item.disks[0] | regex_replace('^(?!/)', '/dev/') }}\"\n    fstype: \"{{ item.fs_type | default('xfs') }}\"\n    state: mounted\n  when: item.mount_point is defined\n" },
    },
  };

  part({
    install(m, name) {
      if (name === "ansible-core") {
        m.files.put("/etc/ansible/ansible.cfg", "# There are no settings here to start with. To make a file that lists them all, turned off:\n#   ansible-config init --disabled > ansible.cfg\n", { mode: 0o644 });
        m.files.put("/etc/ansible/hosts", "# This is the default Ansible 'hosts' file.\n#\n# It should live in /etc/ansible/hosts\n#\n#   - Comments begin with the '#' character\n#   - Blank lines are ignored\n#   - Groups of hosts are delimited by [header] elements\n#   - You can enter hostnames or ip addresses\n#   - A hostname/ip can be a member of multiple groups\n", { mode: 0o644 });
        m.files.put("/etc/ansible/roles", "", { type: "d" });
      }
      if (name === "rhel-system-roles") {
        for (const [role, { defaults, tasks, handlers, template, more = {} }] of Object.entries(SYSTEM)) for (const [at, file] of [["/usr/share/ansible/roles/rhel-system-roles." + role, 1], ["/usr/share/ansible/collections/ansible_collections/redhat/rhel_system_roles/roles/" + role, 1]]) {
          void file;
          m.files.put(at + "/defaults/main.yml", defaults);
          m.files.put(at + "/tasks/main.yml", tasks);
          if (handlers) m.files.put(at + "/handlers/main.yml", handlers);
          if (template) m.files.put(at + "/templates/" + template[0], template[1]);
          for (const [path, data] of Object.entries(more)) m.files.put(at + "/" + path, data);
          m.files.put("/usr/share/doc/rhel-system-roles/" + role + "/README.md", "# " + role + "\n\nThis is a short version for the simulator. The real file describes every variable.\n");
        }
        m.files.put("/usr/share/ansible/collections/ansible_collections/redhat/rhel_system_roles/MANIFEST.json", RHEL.json({ collection_info: { name: "rhel_system_roles", namespace: "redhat", version: "2.7.1" } }, 1) + "\n");
      }
    },
  });

  void [Fail, lines, tidy];
})(typeof globalThis === "undefined" ? window : globalThis);
