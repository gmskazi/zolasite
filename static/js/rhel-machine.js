// The simulated RHEL servers themselves: the world they share, their files as RHEL 10 installs them, and what
// is running on them. The other rhel-*.js files each add a part, with RHEL.part({ setup, boot, down }):
//   setup(machine, options)   puts the part's files and settings on a new server
//   boot(machine)             runs each time the server starts. Anything it gives is a line on the console
//   down(machine)             runs as the server goes down, when anything only in memory is lost
//   install(machine, name)    puts a package's settings on, and uninstall(machine, name) takes them away
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Files, Volume, commands, parts } = RHEL;

  // ---------------------------------------------------------------- The world

  // Everything the servers share: the time, the network, and what has been printed.
  class World {
    constructor({ now = Date.UTC(2027, 1, 8, 9, 30), seed = 7 } = {}) {
      Object.assign(this, { now, seed, text: "", notes: [], machines: new Map(), sites: new Map(), clear: false });
      this.print = (text) => { this.text += text; };
    }

    tick() {
      this.now += 7000;
      for (const machine of this.machines.values()) if (machine.up) for (const part of parts) if (part.tick) part.tick(machine);
    }

    // The same numbers every time for the same seed, so a saved practice exam can be played back.
    random() {
      this.seed = (this.seed + 0x6d2b79f5) | 0;
      let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    hex(length) {
      return Array.from({ length }, () => Math.floor(this.random() * 16).toString(16)).join("");
    }

    uuid() {
      const h = this.hex(30);
      return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(12, 15) + "-a" + h.slice(15, 18) + "-" + h.slice(18, 30);
    }

    // Something the simulator says for itself, not as the server.
    note(text) {
      this.notes.push(text);
    }

    // The server with a name or an address, if it's up.
    machine(name) {
      const all = [...this.machines.values()];
      return all.find((one) => one.name === name || one.hostname === name || one.fqdn === name || one.addresses().includes(name)) || null;
    }
  }

  // ---------------------------------------------------------------- A server

  // Packages every server starts with. Others are installed by a lab, or by whoever is doing it.
  const BASE = "bash coreutils util-linux grep sed gawk findutils tar gzip xz file less which procps-ng shadow-utils sudo passwd systemd openssh openssh-server openssh-clients NetworkManager iproute iputils hostname firewalld policycoreutils policycoreutils-python-utils libselinux-utils selinux-policy-targeted lvm2 parted e2fsprogs xfsprogs dosfstools cronie crontabs chrony tuned rsyslog logrotate grubby grub2-tools dnf rpm yum-utils man-db vim-enhanced python3 python3-libselinux curl diffutils ncurses rsync kernel psmisc bash-completion audit at".split(" ");

  const HASH = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  class Machine {
    constructor(world, options = {}) {
      const { name = "servera", domain = "lab.example.com" } = options;
      Object.assign(this, { world, name, domain, fqdn: name + "." + domain, hostname: name + "." + domain, up: true, booted: world.now, selinux: "enforcing", procs: [], installed: new Map(), kernelArgs: "", nextPid: 1184 });
      this.files = new Files(world);
      this.root = new Volume("xfs", { size: 17 * 2 ** 30, time: world.now });
      this.files.mounts.push({ path: "/", volume: this.root, source: "/dev/mapper/rhel-root", options: "rw,relatime,seclabel,attr2,inode64,logbufs=8,logbsize=32k,noquota" });
      if (RHEL.labels) this.files.labelFor = (path, type, parent, setup) => RHEL.labels.fresh(this, path, type, parent, setup);
      if (RHEL.labels) this.root.root.se = "root_t";
      tree(this);
      world.machines.set(name, this);
      for (const part of parts) if (part.setup) part.setup(this, options);
      for (const pkg of [...BASE, ...(options.packages || [])]) this.install(pkg);
      this.start({ user: "root", uid: 0 }, "/usr/lib/systemd/systemd --switched-root --system --deserialize=46 rhgb", { pid: 1, daemon: true });
      for (const part of parts) if (part.boot) part.boot(this);
    }

    get short() {
      return this.hostname.split(".")[0];
    }

    addresses() {
      return [];
    }

    // ---- Packages. rhel-software.js has the details of each.

    has(pkg) {
      return this.installed.has(pkg);
    }

    provides(command) {
      return this.files.has(command.where + "/" + command.name);
    }

    install(name) {
      if (this.installed.has(name)) return;
      const info = RHEL.packages ? RHEL.packages.get(name) || {} : {};
      this.installed.set(name, { ...info, name, time: this.world.now });
      for (const need of info.needs || []) this.install(need);
      for (const command of commands.values()) {
        if (command.pkg !== name || command.builtin) continue;
        const special = SPECIAL[command.name];
        this.files.put(command.where + "/" + command.name, "\u007fELF " + command.name + "\n", { mode: special || 0o755 }).bulk = 69000 + command.name.length * 811;
      }
      if (info.setup) info.setup(this);
      for (const part of parts) if (part.install) part.install(this, name);
    }

    uninstall(name) {
      const info = this.installed.get(name) || {};
      this.installed.delete(name);
      const who = RHEL.ROOT;
      for (const command of commands.values()) if (command.pkg === name && !command.builtin && this.provides(command)) this.files.remove(who, command.where + "/" + command.name);
      if (info.remove) info.remove(this);
      for (const part of parts) if (part.uninstall) part.uninstall(this, name);
    }

    // ---- People, read from the same files a real server uses

    lines(path) {
      return this.files.text(path).split("\n").filter(Boolean).map((line) => line.split(":"));
    }

    get users() {
      return this.lines("/etc/passwd").map(([name, , uid, gid, about, home, shell]) => ({ name, uid: Number(uid), gid: Number(gid), about, home, shell }));
    }

    get allGroups() {
      return this.lines("/etc/group").map(([name, , gid, members = ""]) => ({ name, gid: Number(gid), members: members.split(",").filter(Boolean) }));
    }

    user(who) {
      return this.users.find((user) => user.name === who || user.uid === who) || (/^\d+$/.test(who) ? this.users.find((user) => user.uid === Number(who)) : null) || null;
    }

    group(which) {
      return this.allGroups.find((group) => group.name === which || group.gid === which) || (/^\d+$/.test(which) ? this.allGroups.find((group) => group.gid === Number(which)) : null) || null;
    }

    userName(uid) {
      const user = this.user(uid);
      return user ? user.name : String(uid);
    }

    groupName(gid) {
      const group = this.group(gid);
      return group ? group.name : String(gid);
    }

    // The numbers of a user's groups, their own first.
    groupsOf(user) {
      return [user.gid, ...this.allGroups.filter((group) => group.gid !== user.gid && group.members.includes(user.name)).map((group) => group.gid)];
    }

    // Not real encryption: enough that a password can be checked and the file looks right.
    hash(password, start = "$y$j9T$" + Array.from({ length: 22 }, () => HASH[Math.floor(this.world.random() * 64)]).join("")) {
      let a = 0x811c9dc5;
      let out = "";
      for (let i = 0; i < (start.startsWith("$6$") ? 86 : 43); i += 1) {
        for (const c of start + "\u0000" + password + "\u0000" + i) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0;
        out += HASH[(a >>> 11) % 64];
      }
      return start + "$" + out;
    }

    // "ok", "wrong", "locked" or "none" for a password somebody typed.
    checkPassword(name, password) {
      const [, field = "*"] = this.lines("/etc/shadow").find(([one]) => one === name) || [];
      if (/^[!*]/.test(field)) return "locked";
      if (!field) return "none";
      return this.hash(password, field.slice(0, field.lastIndexOf("$"))) === field ? "ok" : "wrong";
    }

    // ---- Time

    // The time zone in use, from where /etc/localtime points.
    get zoneName() {
      try {
        return this.files.get(RHEL.ROOT, "/etc/localtime", false).target.split("zoneinfo/")[1] || "UTC";
      } catch (error) {
        return "UTC";
      }
    }

    get zone() {
      return zoneAt(this.zoneName, this.world.now);
    }

    // ---- What's running

    start(shell, command, extra = {}) {
      let { pid } = extra;
      if (!pid) {
        this.nextPid += 1 + Math.floor(this.world.random() * 3);
        pid = this.nextPid;
      }
      const busy = extra.busy || /^(?:yes|dd if=\/dev\/(?:zero|urandom)|(?:sha\d+|md5)sum \/dev\/)/.test(command) || /while (?:true|:)/.test(command);
      const job = { pid, ppid: shell.pid || 1, user: shell.user, uid: shell.uid, command, nice: shell.nice || 0, cpu: busy ? 99.3 : 0, mem: 0.1, rss: 5000 + (pid % 90) * 61, shell: shell.umask === undefined ? null : shell, start: this.world.now, policy: "TS", rt: 0, tty: extra.daemon || shell.umask === undefined ? "?" : "pts/0", ...extra, ...(pid ? { pid } : {}) };
      this.procs.push(job);
      return job;
    }

    stop(pid) {
      const at = this.procs.findIndex((job) => job.pid === pid);
      if (at >= 0) this.procs.splice(at, 1);
    }

    jobs(shell) {
      return this.procs.filter((job) => job.shell === shell);
    }

    // ---- SELinux

    context(node) {
      return node.owner + ":object_r:" + node.se + ":s0";
    }

    // A line for the journal. rhel-services.js keeps it.
    log() {}

    // Makes a file as big as `dd` was told to.
    fill() {}

    // ---- Going down and coming up

    halt() {
      this.up = false;
      for (const part of parts) if (part.down) part.down(this);
      this.procs = [];
      for (const mount of [...this.files.mounts]) if (mount.volume.kind === "tmpfs") mount.volume.root.kids.clear();
      this.files.mounts = this.files.mounts.filter((mount) => mount.path === "/");
    }

    // Starts the server, and gives what it says as it comes up.
    boot() {
      this.up = true;
      this.world.now += 38000;
      this.booted = this.world.now;
      this.nextPid = 1184;
      this.trouble = null;
      this.start({ user: "root", uid: 0 }, "/usr/lib/systemd/systemd --switched-root --system --deserialize=46 rhgb", { pid: 1, daemon: true });
      const said = [];
      for (const part of parts) {
        if (part.boot && !(this.trouble && part.late)) said.push(...(part.boot(this) || []));
      }
      return said;
    }
  }

  // Commands that run as their owner, with the modes RHEL gives them.
  const SPECIAL = { passwd: 0o4755, su: 0o4755, sudo: 0o4111, mount: 0o4755, umount: 0o4755, chage: 0o4755, gpasswd: 0o4755, newgrp: 0o4755, crontab: 0o4755, at: 0o4755 };

  const SHORT = { "Australia/Brisbane": "AEST", "Asia/Tokyo": "JST", "Asia/Kolkata": "IST", "Asia/Singapore": "+08", UTC: "UTC", "Etc/UTC": "UTC" };
  const SEASONS = { "Australia/Sydney": ["AEST", 600, "AEDT"], "Australia/Melbourne": ["AEST", 600, "AEDT"], "Europe/London": ["GMT", 0, "BST"], "Europe/Paris": ["CET", 60, "CEST"], "Europe/Berlin": ["CET", 60, "CEST"], "Pacific/Auckland": ["NZST", 720, "NZDT"], "America/New_York": ["EST", -300, "EDT"], "America/Chicago": ["CST", -360, "CDT"], "America/Denver": ["MST", -420, "MDT"], "America/Los_Angeles": ["PST", -480, "PDT"] };

  // A zone's short name and minutes from UTC at a time.
  function zoneAt(name, time) {
    let minutes = 0;
    try {
      const parts_ = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: name, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(time)).map((part) => [part.type, Number(part.value)]));
      minutes = Math.round((Date.UTC(parts_.year, parts_.month - 1, parts_.day, parts_.hour, parts_.minute) - Math.floor(time / 60000) * 60000) / 60000);
    } catch (error) {
      return { name: "UTC", minutes: 0 };
    }
    const season = SEASONS[name];
    const sign = minutes < 0 ? "-" : "+";
    const number = sign + String(Math.floor(Math.abs(minutes) / 60)).padStart(2, "0") + (minutes % 60 ? String(Math.abs(minutes) % 60) : "");
    return { name: season ? (minutes === season[1] ? season[0] : season[2]) : SHORT[name] || number, minutes };
  }

  // Is this a time zone a server would know?
  function isZone(name) {
    if (!/^(?:UTC|[A-Z][A-Za-z_]+\/[A-Z][A-Za-z_/+-]+)$/.test(name)) return false;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: name });
      return true;
    } catch (error) {
      return false;
    }
  }

  // ---------------------------------------------------------------- The files RHEL 10 installs

  const SKEL = {
    ".bash_logout": "# ~/.bash_logout\n\n",
    ".bash_profile": "# .bash_profile\n\n# Get the aliases and functions\nif [ -f ~/.bashrc ]; then\n    . ~/.bashrc\nfi\n\n# User specific environment and startup programs\n",
    ".bashrc": '# .bashrc\n\n# Source global definitions\nif [ -f /etc/bashrc ]; then\n    . /etc/bashrc\nfi\n\n# User specific environment\nif ! [[ "$PATH" =~ "$HOME/.local/bin:$HOME/bin:" ]]; then\n    PATH="$HOME/.local/bin:$HOME/bin:$PATH"\nfi\nexport PATH\n\n# User specific aliases and functions\n',
  };

  const PEOPLE = `root:x:0:0:Super User:/root:/bin/bash
bin:x:1:1:bin:/bin:/usr/sbin/nologin
daemon:x:2:2:daemon:/sbin:/usr/sbin/nologin
adm:x:3:4:adm:/var/adm:/usr/sbin/nologin
lp:x:4:7:lp:/var/spool/lpd:/usr/sbin/nologin
sync:x:5:0:sync:/sbin:/bin/sync
shutdown:x:6:0:shutdown:/sbin:/sbin/shutdown
halt:x:7:0:halt:/sbin:/sbin/halt
mail:x:8:12:mail:/var/spool/mail:/usr/sbin/nologin
operator:x:11:0:operator:/root:/usr/sbin/nologin
games:x:12:100:games:/usr/games:/usr/sbin/nologin
ftp:x:14:50:FTP User:/var/ftp:/usr/sbin/nologin
nobody:x:65534:65534:Kernel Overflow User:/:/usr/sbin/nologin
tss:x:59:59:Account used for TPM access:/:/usr/sbin/nologin
dbus:x:81:81:System Message Bus:/:/usr/sbin/nologin
polkitd:x:114:114:User for polkitd:/:/sbin/nologin
sshd:x:74:74:Privilege-separated SSH:/usr/share/empty.sshd:/usr/sbin/nologin
chrony:x:998:998:chrony system user:/var/lib/chrony:/sbin/nologin
`;
  const GROUPS = "root:0 bin:1 daemon:2 sys:3 adm:4 tty:5 disk:6 lp:7 mem:8 kmem:9 wheel:10 cdrom:11 mail:12 man:15 dialout:18 floppy:19 games:20 utmp:22 tape:33 utempter:35 kvm:36 video:39 ftp:50 lock:54 tss:59 audio:63 sshd:74 dbus:81 users:100 clock:103 input:104 render:105 polkitd:114 systemd-journal:190 chrony:998 nobody:65534";

  const SUDOERS = `## Sudoers allows particular users to run various commands as
## the root user, without needing the root password.
##
## This file must be edited with the 'visudo' command.

Defaults   !visiblepw
Defaults    always_set_home
Defaults    match_group_by_gid
Defaults    always_query_group_plugin
Defaults    env_reset
Defaults    env_keep =  "COLORS DISPLAY HOSTNAME HISTSIZE KDEDIR LS_COLORS"
Defaults    secure_path = /sbin:/bin:/usr/sbin:/usr/bin

## Allow root to run any commands anywhere
root	ALL=(ALL) 	ALL

## Allows people in group wheel to run all commands
%wheel	ALL=(ALL)	ALL

## Same thing without a password
# %wheel	ALL=(ALL)	NOPASSWD: ALL

## Read drop-in files from /etc/sudoers.d (the # here does not mean a comment)
@includedir /etc/sudoers.d
`;

  function tree(machine) {
    const { files, world } = machine;
    const dir = (path, mode = 0o755, extra = {}) => files.put(path, "", { type: "d", mode, ...extra });
    const file = (path, data, mode = 0o644, extra = {}) => files.put(path, data, { mode, ...extra });
    const link = (path, target) => files.put(path, "", { type: "l", mode: 0o777, target });
    const last = Math.floor(world.now / 86400000) - 12;

    for (const path of ["/etc", "/home", "/media", "/mnt", "/opt", "/srv", "/usr/local/bin", "/usr/local/lib", "/usr/local/sbin", "/usr/share/doc", "/usr/lib/systemd/system", "/usr/bin", "/usr/sbin", "/usr/lib64", "/var/log", "/var/spool/mail", "/var/lib", "/var/cache", "/var/adm", "/etc/skel", "/etc/profile.d", "/usr/games"]) dir(path);
    dir("/root", 0o550);
    dir("/tmp", 0o1777);
    dir("/var/tmp", 0o1777);
    dir("/etc/sudoers.d", 0o750);
    for (const [from, to] of Object.entries({ "/bin": "usr/bin", "/sbin": "usr/sbin", "/lib": "usr/lib", "/lib64": "usr/lib64", "/var/run": "../run", "/var/mail": "spool/mail", "/etc/localtime": "../usr/share/zoneinfo/UTC" })) link(from, to);
    // These are held in memory, so they're empty again after each boot.
    machine.special = () => {
      const temporary = (path, kind, options, size, mode = 0o755) => {
        dir(path, mode);
        const volume = new Volume(kind, { size, mode, time: world.now });
        files.mounts.push({ path, volume, source: kind, options });
      };
      temporary("/proc", "proc", "rw,nosuid,nodev,noexec,relatime", 0, 0o555);
      temporary("/sys", "sysfs", "rw,nosuid,nodev,noexec,relatime,seclabel", 0, 0o555);
      temporary("/dev", "devtmpfs", "rw,nosuid,seclabel,size=4096k,mode=755,inode64", 4 * 2 ** 20);
      temporary("/dev/shm", "tmpfs", "rw,nosuid,nodev,seclabel,inode64", 1.9 * 2 ** 30, 0o1777);
      temporary("/run", "tmpfs", "rw,nosuid,nodev,seclabel,size=778456k,mode=755,inode64", 0.76 * 2 ** 30);
      const device = (name, extra = {}) => Object.assign(files.put("/dev/" + name, "", { type: "c", mode: 0o666, rdev: "1, 3" }), extra);
      device("null", { sink: true, live: () => "" });
      device("zero", { sink: true, live: () => "" });
      device("tty", { sink: true, live: () => "" });
      device("urandom", { sink: true, live: () => world.hex(64) });
      device("random", { sink: true, live: () => world.hex(64) });
      file("/proc/cmdline", "").live = () => machine.cmdline() + "\n";
      file("/proc/meminfo", "MemTotal:        3892280 kB\nMemFree:         2871204 kB\nMemAvailable:    3301844 kB\nSwapTotal:       2097148 kB\nSwapFree:        2097148 kB\n");
      file("/proc/cpuinfo", [0, 1].map((n) => "processor\t: " + n + "\nvendor_id\t: GenuineIntel\nmodel name\t: Intel Xeon Processor\ncpu MHz\t\t: 2600.000\n\n").join(""));
      file("/proc/uptime", "").live = () => ((world.now - machine.booted) / 1000 + 38).toFixed(2) + " 102.20\n";
      file("/proc/sys/kernel/hostname", "").live = () => machine.hostname + "\n";
      file("/proc/mounts", "").live = () => files.mounts.map((mount) => [mount.source, mount.path, mount.volume.kind, mount.options, "0 0"].join(" ")).join("\n") + "\n";
      link("/etc/mtab", "../proc/self/mounts");
    };
    machine.special();
    machine.cmdline = () => "BOOT_IMAGE=(hd0,gpt2)/vmlinuz-6.12.0-295.el10.x86_64 root=/dev/mapper/rhel-root ro " + (machine.kernelArgs || "rd.lvm.lv=rhel/root rd.lvm.lv=rhel/swap rhgb quiet");

    file("/etc/passwd", PEOPLE);
    file("/etc/group", GROUPS.split(" ").map((one) => one.replace(":", ":x:") + ":\n").join(""));
    file("/etc/shadow", PEOPLE.split("\n").filter(Boolean).map((line) => line.split(":")[0] + ":" + (line.startsWith("root") ? machine.hash("redhat") : "*") + ":" + last + ":0:99999:7:::\n").join(""), 0o000);
    file("/etc/gshadow", GROUPS.split(" ").map((one) => one.split(":")[0] + ":::\n").join(""), 0o000);
    for (const [name, text] of Object.entries(SKEL)) {
      file("/etc/skel/" + name, text);
      // Root's rm, cp and mv ask first.
      file("/root/" + name, name === ".bashrc" ? text + " \nalias rm='rm -i'\nalias cp='cp -i'\nalias mv='mv -i'\n" : text);
    }
    dir("/root/.ssh", 0o700);
    file("/etc/shells", "/bin/sh\n/bin/bash\n/usr/bin/sh\n/usr/bin/bash\n");
    file("/etc/bashrc", "# /etc/bashrc\n\n# System wide functions and aliases\n# Environment stuff goes in /etc/profile\n\n[ `umask` -eq 0 ] && umask 022\n\nfor i in /etc/profile.d/*.sh; do\n    if [ -r \"$i\" ]; then\n        . \"$i\" >/dev/null\n    fi\ndone\nunset i\n");
    file("/etc/profile", "# /etc/profile\n\n# System wide environment and startup programs, for login setup\n# Functions and aliases go in /etc/bashrc\n\nHISTSIZE=1000\nexport HISTSIZE\n\nif [ -r /etc/bashrc ]; then\n    . /etc/bashrc\nfi\n");
    file("/etc/login.defs", "MAIL_DIR\t/var/spool/mail\n\n# UMASK is the default umask value for pam_umask and is used by\n# useradd and newusers to set the mode of the new home directories.\nUMASK\t\t022\n\n# HOME_MODE is used by useradd(8) and newusers(8) to set the mode for new\n# home directories.\nHOME_MODE\t0700\n\n# Password aging controls:\n#\n#\tPASS_MAX_DAYS\tMaximum number of days a password may be used.\n#\tPASS_MIN_DAYS\tMinimum number of days allowed between password changes.\n#\tPASS_WARN_AGE\tNumber of days warning given before a password expires.\n#\nPASS_MAX_DAYS\t99999\nPASS_MIN_DAYS\t0\nPASS_WARN_AGE\t7\n\nUID_MIN                  1000\nUID_MAX                 60000\nSYS_UID_MIN               201\nSYS_UID_MAX               999\nGID_MIN                  1000\nGID_MAX                 60000\n\nENCRYPT_METHOD YESCRYPT\nUSERGROUPS_ENAB yes\nCREATE_HOME\tyes\n");
    file("/etc/default/useradd", "# useradd defaults file\nGROUP=100\nHOME=/home\nINACTIVE=-1\nEXPIRE=\nSHELL=/bin/bash\nSKEL=/etc/skel\nCREATE_MAIL_SPOOL=yes\n");
    file("/etc/sudoers", SUDOERS, 0o440);
    file("/etc/hostname", machine.fqdn + "\n");
    file("/etc/hosts", "127.0.0.1   localhost localhost.localdomain localhost4 localhost4.localdomain4\n::1         localhost localhost.localdomain localhost6 localhost6.localdomain6\n");
    file("/etc/nsswitch.conf", "passwd:     files systemd\nshadow:     files systemd\ngroup:      files systemd\nhosts:      files  dns myhostname\nservices:   files\nautomount:  files\n");
    file("/etc/redhat-release", "Red Hat Enterprise Linux release 10.3 (Coughlan)\n");
    file("/etc/os-release", 'NAME="Red Hat Enterprise Linux"\nVERSION="10.3 (Coughlan)"\nID="rhel"\nID_LIKE="centos fedora"\nVERSION_ID="10.3"\nPLATFORM_ID="platform:el10"\nPRETTY_NAME="Red Hat Enterprise Linux 10.3 (Coughlan)"\nHOME_URL="https://www.redhat.com/"\nVENDOR_NAME="Red Hat"\nDOCUMENTATION_URL="https://access.redhat.com/documentation/en-us/red_hat_enterprise_linux/10"\n');
    file("/etc/machine-id", world.hex(32) + "\n", 0o444);
    file("/etc/motd", "");
    file("/etc/issue", "\\S\nKernel \\r on an \\m\n\n");
    file("/etc/services", "ftp             21/tcp\nssh             22/tcp                          # The Secure Shell (SSH) Protocol\ntelnet          23/tcp\nsmtp            25/tcp          mail\ndomain          53/tcp                          # name-domain server\nhttp            80/tcp          www www-http    # WorldWideWeb HTTP\nntp             123/udp                         # Network Time Protocol\nhttps           443/tcp                         # http protocol over TLS/SSL\nnfs             2049/tcp        nfsd shilp      # Network File System\nmysql           3306/tcp                        # MySQL\npostgres        5432/tcp        postgresql      # POSTGRES\n");
    for (const name of ["bash", "coreutils", "sudo", "openssh"]) file("/usr/share/doc/" + name + "/README", "Documentation for " + name + ". On a real server, look in here for examples the man pages leave out.\n");
    file("/usr/share/dict/words", ["able", "anchor", "ample", "bright", "candle", "copper", "dream", "ember", "fable", "gamble", "harbour", "island", "jumble", "kernel", "linux", "marble", "nimble", "orbit", "panel", "quiver", "ramble", "server", "sample", "temple", "umbrella", "violet", "window", "yellow", "zebra"].join("\n") + "\n");
    for (const user of ["mail"]) dir("/var/spool/" + user, 0o775, { gid: 12 });
  }

  Object.assign(RHEL, { World, Machine, zoneAt, isZone, BASE });
})(typeof globalThis === "undefined" ? window : globalThis);
