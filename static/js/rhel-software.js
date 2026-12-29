// Software on the simulated RHEL servers: RPM packages, the repositories they come from, and Flatpaks. The names,
// versions, sizes and messages were read from a real CentOS Stream 10 system.
//
// A lab's own software is listed on the world: world.repo(url, { packages, key }) for a repository somebody can
// add, and world.flatpaks for Flatpak remotes.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, add, options, glob } = RHEL;

  // ---------------------------------------------------------------- The packages

  // name|version|n for noarch|a for AppStream|download size|installed size|summary
  const TABLE = `
NetworkManager|1:1.58.0-1.el10|||2421381|6422327|Network connection manager and user applications
acl|2.4.0-2.el10|||78937|232657|Access control list utilities
ansible-core|1:2.16.20-1.el10|n|a|3053531|11290190|A radically simple IT automation system
apr-util-openssl|1.6.3-25.el10||a|15156|23959|APR utility library OpenSSL crypto support
apr-util|1.6.3-25.el10||a|99893|225695|Apache Portable Runtime Utility library
apr|1.7.5-3.el10||a|130277|309412|Apache Portable Runtime library
attr|2.6.0-2.el10|||67364|191169|Utilities for managing filesystem extended attributes
at|3.2.5-14.el10|||67404|128932|Job spooling tools
audit|4.2.1-3.el10|||238063|574542|User space tools for kernel auditing
autofs|1:5.1.9-15.el10|||397263|1070476|A tool for automatically mounting and unmounting filesystems
bash-completion|1:2.11-16.el10|n||463826|1052248|Programmable completion for Bash
bash|5.2.26-7.el10|||1895547|8542366|The GNU Bourne Again shell
bc|1.07.1-23.el10|||125854|235094|GNU's bc (a numeric processing language) and dc (a calculator)
bind-utils|32:9.18.33-31.el10||a|234127|700993|Utilities for querying DNS name servers
bzip2|1.0.8-25.el10|||55722|95093|File compression utility
chrony|4.9-1.el10|||369477|717121|An NTP client/server
cockpit|372-1.el10|||34266|39793|Web Console for Linux servers
coreutils|9.5-14.el10|||1177478|5706322|A set of basic GNU tools commonly used in shell scripts
createrepo_c|1.1.2-4.el10||a|82162|199433|Creates a common metadata repository
cronie|1.7.0-15.el10|||126555|318380|Cron daemon for executing programs at set times
crontabs|1.11^20190603git9e74f2d-6.el10|n||19796|21331|Root crontab files used to schedule the execution of programs
curl|8.12.1-9.el10|||222498|457280|A utility for getting files from remote servers (FTP, HTTP, and others)
diffutils|3.10-8.el10|||418970|1658034|GNU collection of diff utilities
dnf|4.20.0-29.el10|n||484347|2639324|Package manager
dosfstools|4.2-12.el10|||161732|433439|Utilities for making and checking MS-DOS FAT filesystems on Linux
dovecot|1:2.3.21-22.el10||a|5174509|18924565|Secure imap and pop3 server
e2fsprogs|1.47.1-5.el10|||1109386|4714816|Utilities for managing ext2, ext3, and ext4 file systems
file|5.45-12.el10|||48976|105823|Utility for determining file types
findutils|1:4.10.0-5.el10|||563940|1942959|The GNU versions of find utilities (find and xargs)
firewalld|2.5.2-1.el10|n||583616|2216303|A firewall daemon with D-Bus interface providing a dynamic firewall
flatpak|1.18.6-1.el10||a|2085326|8578609|Application deployment framework for desktop apps
gawk|5.3.0-7.el10|||1130181|1793397|The GNU version of the AWK text processing utility
git-core|2.52.0-1.el10||a|5399241|25125305|Core package of git with minimal functionality
git|2.52.0-1.el10||a|40662|57743|Fast Version Control System
grep|3.11-11.el10|||305425|1037824|Pattern matching utilities
grub2-tools|1:2.12-61.el10|||2033232|8654519|Support tools for GRUB.
grubby|8.40-86.el10|||26263|50949|Command line tool for updating bootloader configs
gssproxy|0.9.2-10.el10|||116873|277780|GSSAPI Proxy
gzip|1.13-4.el10|||172771|398190|GNU data compression program
hostname|3.23-14.el10|||29783|50760|Utility to set/show the host name or domain name
httpd-core|2.4.63-19.el10||a|1584276|4898046|httpd minimal core
httpd-filesystem|2.4.63-19.el10|n|a|14123|464|The basic directory layout for the Apache HTTP Server
httpd-tools|2.4.63-19.el10||a|85446|203569|Tools for use with the Apache HTTP Server
httpd|2.4.63-19.el10||a|50645|57807|Apache HTTP Server
iproute|7.3.0-1.el10|||939260|2387145|Advanced IP routing and network device configuration tools
iputils|20240905-5.el10|||200812|766754|Network monitoring tools including ping
kernel|6.12.0-295.el10|||1178613|0|The Linux kernel
less|661-3.el10|||195697|410949|A text file browser similar to more, but better
libselinux-utils|3.11-3.el10|||130323|369624|SELinux libselinux utilities
logrotate|3.22.0-5.el10|||78361|156567|Rotates, compresses, removes and mails system log files
lsof|4.98.0-7.el10|||233731|592399|A utility which lists open files on a Linux/UNIX system
lvm2|10:2.03.44-1.el10|||1605213|3717210|Userland logical volume management tools
mailcap|2.1.54-8.el10|n||36103|88071|Helper application and MIME type associations for file types
man-db|2.12.0-10.el10|||1382095|2838962|Tools for searching and reading man pages
mariadb-common|3:10.11.19-2.el10|n|a|31923|183807|The shared files required by server and client
mariadb-server|3:10.11.19-2.el10||a|10584725|74623314|The MariaDB server and related files
mariadb|3:10.11.19-2.el10||a|1712400|27236815|A very fast and robust SQL database server
mod_http2|2.0.29-6.el10||a|168308|446208|module implementing HTTP/2 for Apache 2
mod_lua|2.4.63-19.el10||a|61233|141295|Lua scripting support for the Apache HTTP Server
mod_ssl|1:2.4.63-19.el10||a|112738|266606|SSL/TLS module for the Apache HTTP Server
nano|8.1-3.el10|||750667|2995356|A small text editor
ncurses|6.4-15.20240127.el10|||429898|638746|Ncurses support utilities
nfs-utils|1:2.8.3-10.el10|||488812|1302728|NFS utilities and supporting clients and daemons for the kernel NFS server
nginx-core|2:1.26.3-17.el10||a|679200|1866001|nginx minimal core
nginx-filesystem|2:1.26.3-17.el10|n|a|10855|141|The basic directory layout for the Nginx server
nginx|2:1.26.3-17.el10||a|32562|122241|A high performance web server and reverse proxy server
nmap-ncat|4:7.92-5.el10||a|231494|480635|Nmap's Netcat replacement
openssh-clients|9.9p1-34.el10|||788302|2764846|An open source SSH client applications
openssh-server|9.9p1-34.el10|||567601|1527801|An open source SSH server daemon
openssh|9.9p1-34.el10|||363030|1452211|An open source implementation of SSH protocol version 2
parted|3.6-8.el10|||607549|2608796|The GNU disk partition manipulation program
php|8.3.37-1.el10||a|4149|0|PHP scripting language for creating dynamic web sites
podman|7:6.2.0-2.el10||a|17361815|55231919|Manage Pods, Containers and Container Images
policycoreutils-python-utils|3.11-1.el10|n|a|47524|96792|SELinux policy core python utilities
policycoreutils|3.11-1.el10|||276574|935213|SELinux policy core utilities
postfix|2:3.8.5-11.el10||a|1601599|4673386|Postfix Mail Transport Agent
procps-ng|4.0.4-13.el10|||382847|1071565|System and process monitoring utilities
psmisc|23.6-8.el10|||326801|816349|Utilities for managing processes on your system
python3-jinja2|3.1.6-1.el10|n|a|335200|1617187|General purpose template engine
python3-libselinux|3.11-3.el10||a|207327|648462|SELinux python 3 bindings for libselinux
python3-pyyaml|6.0.1-19.el10|||241226|800922|YAML parser and emitter for Python
python3|3.12.16-3.el10|||28213|32122|Python 3.12 interpreter
rhel-system-roles|2.7.1-0.1.el10|n|a|6233873|33407932|Set of interfaces for unified system management
rpcbind|1.2.9-2.el10|||56166|110453|Universal Addresses to RPC Program Number Mapper
rpm|4.19.1.1-31.el10|||574321|3101312|The RPM package management system
rsync|3.5.0-4.el10|||480503|899589|A program for synchronizing files over a network
rsyslog|8.2604.0-10.el10||a|964762|3181826|Enhanced system logging and kernel message trapping daemon
samba|4.24.5-101.el10|||912585|2980870|Server and Client software to interoperate with Windows machines
sed|4.9-5.el10|||325329|877867|A GNU stream text editor
selinux-policy-targeted|42.1.30-1.el10|n||6569240|18814428|SELinux targeted policy
setroubleshoot-server|3.3.37-3.el10||a|416807|1510297|SELinux troubleshoot server
shadow-utils|2:4.19.4-1.el10|||1423941|4252239|Utilities for managing accounts and shadow password files
sscg|4.0.3-2.el10||a|52492|120009|Simple Signed Certificate Generator
strace|6.12-3.el10|||1496218|2674187|Tracks and displays system calls associated with a running process
sudo|1.9.17-13.p2.el10|||1419078|5497252|Allows restricted root access for specified users
sysstat|12.7.6-4.el10||a|537537|1772293|Collection of performance monitoring tools for Linux
systemd|257-41.el10|||6085928|17731128|System and Service Manager
tar|2:1.35-13.el10|||888218|3110806|GNU file archiving program
telnet|1:0.17-94.el10||a|64702|111498|The client program for the Telnet remote login protocol
tmux|3.3a-14.20230918gitb202a2f.el10|||528554|1225481|A terminal multiplexer
tree|2.1.0-8.el10|||58438|110278|File system tree viewer
tuned|2.28.0-1.el10|n||581668|1723401|A dynamic adaptive system tuning daemon
unzip|6.0-69.el10|||194413|407835|A utility for unpacking zip files
util-linux|2.40.2-23.el10|||1322470|3888890|Collection of basic system utilities
vim-enhanced|2:9.1.083-26.el10||a|1962201|4153387|A version of the VIM editor which includes recent enhancements
vsftpd|3.0.5-13.el10||a|173181|351813|Very Secure Ftp Daemon
wget|1.24.5-8.el10||a|827457|3508887|A utility for retrieving files using the HTTP or FTP protocols
which|2.21-44.el10|||42983|81642|Displays where a particular program in your path is located
words|3.0-47.el10|n||1301783|4959394|Dictionary of English words for the /usr/share/dict directory
xfsprogs|6.16.0-3.el10|||1349091|4356870|Utilities for managing the XFS filesystem
xz|1:5.6.2-5.el10|||491253|1244800|LZMA compression utilities
yum-utils|4.7.0-12.el10|n||36123|22061|Yum-utils CLI compatibility layer
zip|3.0-45.el10|||276519|730233|A file compression and packaging utility compatible with PKZIP
zsh|5.9-15.el10|||3519047|8307257|Powerful interactive shell
`;

  // What each package brings with it that a new server doesn't have. The ones after "+" are only recommended.
  const NEEDS = {
    httpd: "apr apr-util httpd-core httpd-filesystem httpd-tools mailcap + apr-util-openssl mod_http2 mod_lua",
    mod_ssl: "apr apr-util httpd-core httpd-filesystem httpd-tools mailcap sscg + apr-util-openssl", php: "httpd httpd-core httpd-filesystem httpd-tools apr apr-util mailcap",
    nginx: "nginx-core nginx-filesystem", "mariadb-server": "mariadb mariadb-common", "nfs-utils": "gssproxy rpcbind", "ansible-core": "git-core python3-jinja2 python3-pyyaml",
    "rhel-system-roles": "ansible-core git-core python3-jinja2 python3-pyyaml", git: "git-core",
  };

  const packages = new Map();
  for (const line of TABLE.trim().split("\n")) {
    const [name, evr, noarch, app, download, size, summary] = line.split("|");
    const [must, extra = ""] = (NEEDS[name] || "").split("+");
    packages.set(name, make({ name, evr, arch: noarch ? "noarch" : "x86_64", repo: app ? "appstream" : "baseos", download: Number(download), size: Number(size), summary, needs: must.split(" ").filter(Boolean), wants: extra.split(" ").filter(Boolean) }));
  }

  function make(info) {
    const plain = info.evr.replace(/^\d+:/, "");
    const cut = plain.lastIndexOf("-");
    return { arch: "x86_64", repo: "", download: 24000, size: 61000, summary: info.name, needs: [], wants: [], files: [], ...info, version: plain.slice(0, cut), release: plain.slice(cut + 1), nevra: info.name + "-" + (info.evr.includes(":") ? info.evr.split(":")[0] + ":" : "") + plain + "." + (info.arch || "x86_64"), nvra: info.name + "-" + plain + "." + (info.arch || "x86_64") };
  }

  const info = (m, name) => ({ ...(packages.get(name) || make({ name, evr: "1.0-1.el10" })), ...(m.installed.get(name) || {}) });

  // "3.3 M" the way dnf writes a size.
  function size(bytes) {
    let n = bytes;
    let i = 0;
    while (n > 999 && i < 4) {
      n /= 1024;
      i += 1;
    }
    return (n < 9.95 && i > 0 ? n.toFixed(1) : String(Math.round(n))) + " " + " kMGT"[i];
  }

  const KEYS = {
    redhat: { id: "0xFD431D51", who: "Red Hat, Inc. (release key 2) <security@redhat.com>", print: "567E 347A D004 4ADE 55BA 8A5F 199E 2F91 FD43 1D51" },
    lab: { id: "0x5C2D9E41", who: "Lab Example (package signing key) <packages@lab.example.com>", print: "3E1B 90D4 7C52 A8F6 11DE  4B77 0A6C E5F2 5C2D 9E41" },
  };
  const keyText = (name) => "-----BEGIN PGP PUBLIC KEY BLOCK-----\n\nkey:" + name + "\n-----END PGP PUBLIC KEY BLOCK-----\n";

  // ---------------------------------------------------------------- Repositories

  // A repository on the network. `packages` is a list of names, or "baseos" or "appstream" for all of one.
  RHEL.World.prototype.repo = function (url, { list = [], key = "redhat" } = {}) {
    this.repos = this.repos || new Map();
    this.repos.set(url.replace(/\/+$/, ""), { key, list: typeof list === "string" ? [...packages.values()].filter((one) => one.repo === list).map((one) => one.name) : list });
  };

  // Reads the .repo files. Gives { repos, broken }, as one bad file doesn't stop the rest.
  function readRepos(m) {
    const repos = [];
    const broken = [];
    const dir = "/etc/yum.repos.d";
    if (!m.files.has(dir, "d")) return { repos, broken };
    for (const file of [...m.files.get(ROOT, dir).kids.keys()].filter((name) => name.endsWith(".repo")).sort()) {
      let now = null;
      const mine = [];
      let bad = false;
      for (const line of m.files.text(dir + "/" + file).split("\n")) {
        const head = /^\[([^\]]+)\]\s*$/.exec(line);
        const pair = /^([\w-]+)\s*[=:]\s*(.*)$/.exec(line);
        if (head) mine.push(now = { id: head[1], file: dir + "/" + file, set: {} });
        else if (pair && now) now.set[pair[1]] = pair[2].trim();
        else if (line.trim() && !/^\s*[#;]/.test(line)) bad = true;
      }
      if (bad) broken.push(dir + "/" + file);
      else repos.push(...mine);
    }
    const fill = (text = "") => text.replace(/\$releasever/g, "10").replace(/\$basearch/g, "x86_64");
    return {
      broken,
      repos: repos.map((one) => ({ ...one, name: fill(one.set.name) || one.id, url: fill(one.set.baseurl || one.set.mirrorlist || one.set.metalink).split(/[\s,]+/)[0].replace(/\/+$/, ""), on: !/^(?:0|false|no|off)$/i.test(one.set.enabled || "1"), check: /^(?:1|true|yes|on)$/i.test(one.set.gpgcheck || (/^\s*gpgcheck\s*=\s*(\S+)/m.exec(m.files.text("/etc/dnf/dnf.conf")) || [])[1] || "0"), key: fill(one.set.gpgkey) })),
    };
  }

  // What a repository holds: { list, key }. Throws what dnf says if it can't be reached.
  function open(m, repo) {
    const from = repo.url + "/repodata/repomd.xml";
    const fail = (why) => {
      throw Object.assign(new Fail("Failed to download metadata for repo '" + repo.id + "': Cannot download repomd.xml: Cannot download repodata/repomd.xml: All mirrors were tried"), { why: "  - " + why });
    };
    if (!repo.url) throw new Fail("Cannot find a valid baseurl for repo: " + repo.id);
    const local = /^file:\/\/(\/.*)$/.exec(repo.url);
    if (local) {
      if (!m.files.has(local[1] + "/repodata/repomd.xml")) fail("Curl error (37): Could not read a file:// file for " + from + " [Could not open file " + local[1] + "/repodata/repomd.xml]");
      return { key: "redhat", list: [...m.files.get(ROOT, local[1]).kids.values()].filter((node) => node.rpm).map((node) => node.rpm) };
    }
    const [, scheme, host] = /^(https?|ftp):\/\/([^/:]+)/.exec(repo.url) || [];
    if (!scheme) fail("Curl error (3): URL using bad/illegal format or missing URL for " + from);
    if (RHEL.resolve && !RHEL.resolve(m, host)) fail("Curl error (6): Could not resolve hostname for " + from + " [Could not resolve host: " + host + "]");
    if (RHEL.reach && !RHEL.reach(m, host)) fail("Curl error (7): Could not connect to server for " + from + " [Failed to connect to " + host + " port " + (scheme === "https" ? 443 : 80) + " after 3064 ms: Could not connect to server]");
    const found = (m.world.repos || new Map()).get(repo.url);
    if (!found) fail("Status code: 404 for " + from + " (IP: " + ((RHEL.resolve && (RHEL.resolve(m, host) || {}).address) || "192.168.50.9") + ")");
    return found;
  }

  // The words in the box dnf draws, 80 columns wide.
  const RULE = "=".repeat(80) + "\n";
  const spread = (cells, widths) => cells.map((cell, i) => (i === cells.length - 1 ? cell.padStart(widths[i]) : cell.padEnd(widths[i]))).join(" ") + "\n";

  // ---------------------------------------------------------------- dnf

  const dnf = { pkg: "dnf" };

  // One run of dnf: which repositories are on, and what's in them once they've been read.
  class Run {
    constructor(sh, opts, io) {
      Object.assign(this, { sh, m: sh.m, io, quiet: opts.has("-q", "--quiet"), yes: opts.has("-y", "--assumeyes"), no: opts.has("--assumeno") });
      const { repos, broken } = readRepos(this.m);
      for (const file of broken) io.err("Warning: failed loading '" + file + "', skipping.\n");
      this.all = repos;
      const pick = (flag, on) => {
        for (const text of (opts.all[flag] || []).flatMap((one) => one.split(","))) {
          const hits = repos.filter((repo) => glob(text).test(repo.id));
          if (!hits.length && on) throw new Fail("Unknown repo: '" + text + "'");
          for (const repo of hits) repo.on = on;
        }
      };
      if (opts.has("--repo", "--repoid")) for (const repo of repos) repo.on = false;
      pick("--disablerepo", false);
      pick("--enablerepo", true);
      pick("--repo", true);
      pick("--repoid", true);
      this.nocheck = opts.has("--nogpgcheck");
    }

    say(text) {
      if (!this.quiet) this.io.out(text);
    }

    // Reads every repository that's on. A problem with one stops everything, unless it may be skipped.
    load() {
      if (this.found) return this.found;
      const { m, io } = this;
      m.meta = m.meta || new Map();
      const on = this.all.filter((repo) => repo.on);
      if (!on.length) throw new Fail("There are no enabled repositories in \"/etc/yum.repos.d\", \"/etc/yum/repos.d\", \"/etc/distro.repos.d\".");
      const found = new Map();
      let fresh = false;
      let newest = 0;
      for (const repo of on) {
        const key = repo.id + " " + repo.url;
        let holds;
        try {
          holds = open(m, repo);
        } catch (error) {
          if (!(error instanceof Fail)) throw error;
          io.out(repo.name.slice(0, 40).padEnd(47) + " 0.0  B/s |   0  B     00:00    \n");
          if (error.why) io.err("Errors during downloading metadata for repository '" + repo.id + "':\n" + error.why + "\n");
          if (/^(?:1|true)$/i.test(repo.set.skip_if_unavailable || "")) {
            io.err("Error: " + error.message + "\nIgnoring repositories: " + repo.id + "\n");
            continue;
          }
          throw error;
        }
        if (!m.meta.has(key)) {
          m.meta.set(key, m.world.now);
          fresh = true;
          const bytes = Math.max(1.8, holds.list.length * 41);
          this.say(repo.name.slice(0, 44).padEnd(47) + (bytes > 999 ? " 11 MB/s | " + (bytes / 1024).toFixed(1).padStart(3) + " MB" : "381 kB/s | " + (bytes < 10 ? bytes.toFixed(1) : Math.round(bytes)).toString().padStart(3) + " kB") + "     00:00    \n");
        }
        newest = Math.max(newest, m.meta.get(key));
        for (const name of holds.list) if (!found.has(name)) found.set(name, { ...info(m, name), ...(packages.get(name) || {}), from: repo, key: holds.key });
      }
      if (!fresh) {
        const ago = Math.floor((m.world.now - newest) / 1000);
        this.say("Last metadata expiration check: " + Math.floor(ago / 3600) + ":" + String(Math.floor(ago / 60) % 60).padStart(2, "0") + ":" + String(ago % 60).padStart(2, "0") + " ago on " + RHEL.date(newest, "%a %d %b %Y %I:%M:%S %p %Z", m) + ".\n");
      }
      this.found = found;
      return found;
    }

    // The packages a word on the command line means.
    match(word, list) {
      const names = [...list.keys()];
      const bare = word.replace(/\.(?:x86_64|noarch)$/, "").replace(/-\d+(?::|\.)\S*$/, "");
      const direct = names.filter((name) => glob(word).test(name) || name === bare);
      if (direct.length || !/\//.test(word)) return direct;
      return names.filter((name) => fileList(this.m, name).some((path) => glob(word).test(path)));
    }

    // Shows what will change, and asks unless told not to.
    * agree(groups, foot) {
      const { io } = this;
      // With both -q and -y there's nothing to show or ask.
      if (this.quiet && this.yes) return true;
      const everything = groups.flatMap(([, list]) => list);
      const widths = [16, 13, 25, 10, 8].map((min, i) => (i < 4 ? Math.max(min, ...everything.map((row) => row[i].length + (i ? 0 : 1))) : min));
      const wide = widths.reduce((sum, one) => sum + one, 4);
      if (wide > 80) widths[2] = Math.max(...everything.map((row) => row[2].length), widths[2] - (wide - 80));
      io.out("Dependencies resolved.\n" + RULE + spread([" Package", "Architecture", "Version", "Repository", "Size"].map((one, i) => (i === 1 && widths[1] < 12 ? "Arch" : one)), widths) + RULE);
      for (const [title, list] of groups) if (list.length) io.out(title + ":\n" + list.map(([name, ...rest]) => spread([" " + name, ...rest], widths)).join(""));
      io.out("\nTransaction Summary\n" + RULE + foot);
      if (this.no) {
        io.out("Operation aborted.\n");
        return false;
      }
      if (this.yes) return true;
      const said = yield { ask: "Is this ok [y/N]: " };
      if (/^y(?:es)?$/i.test(said.trim())) return true;
      io.out("Operation aborted.\n");
      return false;
    }

    // The steps of a transaction, once it's been agreed.
    run(verbs) {
      this.say("Running transaction check\nTransaction check succeeded.\nRunning transaction test\nTransaction test succeeded.\nRunning transaction\n");
      const total = verbs.length;
      const line = (label, name, n) => ("  " + label.padEnd(17) + ": " + name).padEnd(79 - (n + "/" + total).length) + n + "/" + total + " \n";
      this.say(line("Preparing", "", 1).replace("1/" + total, "1/1").replace(/ {2}1\/1/, "   1/1".slice(0, 5)));
      verbs.forEach(([label, name], i) => this.say(line(label, name, i + 1)));
      if (total) this.say(line("Running scriptlet", verbs[total - 1][1], total));
    }

    list(title, names) {
      this.io.out("\n" + title + ":\n" + names.map((name) => "  " + name + "\n").join(""));
    }
  }

  // Everything a package brings, that isn't here already.
  function brings(m, names) {
    const needs = [];
    const wants = [];
    const look = (name, into) => {
      if (m.installed.has(name) || names.includes(name) || needs.includes(name) || wants.includes(name)) return;
      into.push(name);
      for (const one of info(m, name).needs) look(one, into);
    };
    for (const name of names) for (const one of info(m, name).needs) look(one, needs);
    for (const name of names) for (const one of info(m, name).wants) look(one, wants);
    return { needs: needs.sort(), wants: wants.sort() };
  }

  function record(m, line, action, names) {
    m.history = m.history || [];
    m.history.push({ line, action, names, time: m.world.now });
  }

  // Asks about a repository's key the first time it's needed. False if the packages can't be trusted.
  function* trust(run, list) {
    const { m, io } = run;
    m.keys = m.keys || new Set(["redhat"]);
    for (const one of list) {
      if (!one.from.check || run.nocheck || m.keys.has(one.key)) continue;
      const fail = (text) => {
        io.err(text + "The downloaded packages were saved in cache until the next successful transaction.\nYou can remove cached packages by executing 'dnf clean packages'.\nError: GPG check FAILED\n");
        return false;
      };
      if (!one.from.key) return fail("Public key for " + one.nvra + ".rpm is not installed\n");
      const local = /^file:\/\/(.*)$/.exec(one.from.key);
      const text = local ? m.files.text(local[1]) : (RHEL.fetch ? RHEL.fetch(m, one.from.key) : keyText(one.key));
      const name = (/^key:(\w+)/m.exec(text || "") || [])[1];
      if (!name) return fail("Failed to retrieve GPG key for repo '" + one.from.id + "': " + (local ? "Curl error (37): Could not read a file:// file for " + one.from.key + " [Could not open file " + local[1] + "]" : "Status code: 404 for " + one.from.key) + "\n");
      const key = KEYS[name] || KEYS.lab;
      io.out("Importing GPG key " + key.id + ":\n Userid     : \"" + key.who + "\"\n Fingerprint: " + key.print + "\n From       : " + (local ? local[1] : one.from.key) + "\n");
      if (!run.yes && !/^y/i.test(yield { ask: "Is this ok [y/N]: " })) return fail("Didn't install any keys\n");
      m.keys.add(name);
      io.out("Key imported successfully\n");
      if (name !== one.key) return fail("Import of key(s) didn't help, wrong key(s)?\nPublic key for " + one.nvra + ".rpm is not installed. Failing package is: " + one.nvra + "\n GPG Keys are configured as: " + one.from.key + "\n");
    }
    return true;
  }

  function* install(run, words, line, { again = false } = {}) {
    const { m, io, sh } = run;
    const picked = [];
    const local = new Map();
    const missing = [];
    let said = false;
    for (const word of words) {
      if (/\.rpm$/.test(word)) {
        const node = /^\w+:\/\//.test(word) ? (RHEL.fetchNode && RHEL.fetchNode(m, word)) : sh.exists(word) && sh.files.get(sh, word);
        if (!node || !node.rpm) {
          if (/^\w+:\/\//.test(word)) throw new Fail("Status code: 404 for " + word);
          io.err("Can not load RPM file: " + word + ".\nCould not open: " + word + "\n");
          return 1;
        }
        local.set(node.rpm, { ...info(m, node.rpm), from: { id: "@commandline", check: false } });
        picked.push(node.rpm);
        continue;
      }
      const found = run.load();
      const hits = word[0] === "@" ? [] : run.match(word, found);
      if (hits.length) {
        picked.push(...hits.filter((name) => !picked.includes(name)));
        continue;
      }
      if (run.match(word, m.installed).length) picked.push(...run.match(word, m.installed));
      else missing.push(word);
    }
    if (missing.length) {
      for (const word of missing) io.out("No match for argument: " + word + "\n");
      io.err("Error: Unable to find a match: " + missing.join(" ") + "\n");
      return 1;
    }
    const have = picked.filter((name) => m.installed.has(name));
    if (again) {
      const gone = picked.filter((name) => !m.installed.has(name));
      if (gone.length) {
        for (const name of gone) io.out("Package " + name + " available, but not installed.\nNo match for argument: " + name + "\n");
        io.err("Error: No packages marked for reinstall.\n");
        return 1;
      }
    } else {
      for (const name of have) run.say("Package " + info(m, name).nevra.replace(/-(\d+:)?/, (all) => all) + " is already installed.\n");
      said = have.length > 0;
    }
    const wanted = again ? picked : picked.filter((name) => !m.installed.has(name));
    if (!wanted.length) {
      if (said) run.say("Dependencies resolved.\nNothing to do.\nComplete!\n");
      return 0;
    }
    const { needs, wants } = again ? { needs: [], wants: [] } : brings(m, wanted);
    const where = (name) => local.get(name) || run.load().get(name);
    const lost = needs.find((name) => !where(name));
    if (lost) {
      io.err("Error: \n Problem: conflicting requests\n  - nothing provides " + lost + " needed by " + info(m, wanted[0]).nevra + " from " + where(wanted[0]).from.id + "\n(try to add '--skip-broken' to skip uninstallable packages)\n");
      return 1;
    }
    const row = (name) => {
      const one = where(name);
      return [name, one.arch, one.evr, one.from.id, size(one.download)];
    };
    const weak = wants.filter(where);
    const all = [...wanted, ...needs, ...weak];
    const list = all.map(where);
    const total = list.reduce((sum, one) => sum + one.download, 0);
    const foot = (again ? "\n" : "Install  " + RHEL.plural(all.length, "Package") + "\n\n") + (local.size === list.length ? "Total size: " : "Total download size: ") + size(total) + "\nInstalled size: " + size(list.reduce((sum, one) => sum + one.size, 0)) + "\n";
    if (!(yield* run.agree([[again ? "Reinstalling" : "Installing", wanted.map(row)], ["Installing dependencies", needs.map(row)], ["Installing weak dependencies", weak.map(row)]], foot))) return 1;
    run.say("Downloading Packages:\n");
    const down = list.filter((one) => one.from.id !== "@commandline");
    down.forEach((one, i) => {
      const label = (down.length > 1 ? "(" + (i + 1) + "/" + down.length + "): " : "") + one.nvra + ".rpm";
      run.say(label.slice(0, 47).padEnd(48) + "11 MB/s | " + size(one.download).replace(/ (.)$/, " $1B").padStart(6) + "     00:00    \n");
    });
    if (down.length) run.say("-".repeat(80) + "\nTotal" + " ".repeat(43) + "8.1 MB/s | " + size(total).replace(/ (.)$/, " $1B").padStart(6) + "     00:00     \n");
    if (!(yield* trust(run, list))) return 1;
    run.run(all.slice().reverse().map((name) => [again ? "Reinstalling" : "Installing", info(m, name).nevra]));
    for (const name of all.slice().reverse()) {
      if (again) m.uninstall(name);
      m.install(name);
      Object.assign(m.installed.get(name), { from: where(name).from.id, asked: wanted.includes(name) });
    }
    record(m, line, again ? "Reinstall" : "Install", all);
    run.list(again ? "Reinstalled" : "Installed", all.sort().map((name) => info(m, name).nevra));
    run.say("\nComplete!\n");
    return 0;
  }

  const PROTECTED = ["dnf", "systemd", "sudo", "kernel", "bash", "rpm"];

  function* erase(run, words, line, { unused = false } = {}) {
    const { m, io } = run;
    const picked = [];
    for (const word of words) {
      const hits = run.match(word, m.installed);
      if (!hits.length) io.err("No match for argument: " + word + "\n");
      picked.push(...hits.filter((name) => !picked.includes(name)));
    }
    if (!picked.length) {
      run.say((words.length ? "No packages marked for removal.\n" : "") + "Dependencies resolved.\nNothing to do.\nComplete!\n");
      return 0;
    }
    const safe = picked.find((name) => PROTECTED.includes(name));
    if (safe) {
      io.err("Error: \n Problem: The operation would result in removing the following protected packages: " + safe + "\n(try to add '--skip-broken' to skip uninstallable packages or '--nobest' to use not only best candidate packages)\n");
      return 1;
    }
    // What needs these goes too, and so does anything that only came along for them.
    const dependents = [...m.installed.keys()].filter((name) => !picked.includes(name) && info(m, name).needs.some((need) => picked.includes(need)));
    const going = [...picked, ...dependents];
    const spare = [...m.installed.values()].filter((one) => one.asked === false && !going.includes(one.name) && ![...m.installed.keys()].some((name) => !going.includes(name) && name !== one.name && m.installed.get(name).asked !== false && [...info(m, name).needs, ...info(m, name).wants].includes(one.name))).map((one) => one.name);
    const row = (name) => {
      const one = info(m, name);
      return [name, one.arch, one.evr, "@" + (one.from || "anaconda").replace(/^@/, "@"), size(one.size)];
    };
    const all = [...going, ...spare];
    const foot = "Remove  " + RHEL.plural(all.length, "Package") + "\n\nFreed space: " + size(all.reduce((sum, name) => sum + info(m, name).size, 0)) + "\n";
    if (!(yield* run.agree([["Removing", picked.map(row)], ["Removing dependent packages", dependents.map(row)], ["Removing unused dependencies", spare.map(row)]], foot))) return 1;
    const names = all.map((name) => info(m, name).nevra);
    run.run(names.map((name) => ["Erasing", name]));
    for (const name of all) m.uninstall(name);
    record(m, line, "Removed", all);
    run.list("Removed", names.sort());
    run.say("\nComplete!\n");
    return unused ? 0 : 0;
  }

  // The files a package owns, as far as the simulator has them.
  function fileList(m, name) {
    const mine = [...RHEL.commands.values()].filter((one) => one.pkg === name && !one.builtin).map((one) => one.where + "/" + one.name);
    return [...mine, ...(info(m, name).files || [])].sort();
  }

  const described = (one, from) => [["Name", one.name], ["Version", one.version], ["Release", one.release], ["Architecture", one.arch], ["Size", size(from ? one.download : one.size)], ["Source", one.name + "-" + one.version + "-" + one.release + ".src.rpm"], ["Repository", from ? from.id : "@System"], ...(from ? [] : [["From repo", one.from || "anaconda"]]), ["Summary", one.summary]].map(([label, value]) => label.padEnd(13) + ": " + value + "\n").join("") + "\n";

  const HELP = "usage: dnf [options] COMMAND\n\nList of Main Commands:\n\ncheck-update              check for available package upgrades\ngroup                     display, or use, the groups information\nhistory                   display, or use, the transaction history\ninfo                      display details about a package or group of packages\ninstall                   install a package or packages on your system\nlist                      list a package or groups of packages\nprovides                  find what package provides the given value\nreinstall                 reinstall a package\nremove                    remove a package or packages from your system\nrepolist                  display the configured software repositories\nsearch                    search package details for the given string\nupgrade                   upgrade a package or packages on your system\n";

  add(["dnf", "yum"], function* (sh, args, io) {
    const { m } = sh;
    const takes = "--disablerepo --enablerepo --repo --repoid --add-repo --setopt --destdir --downloaddir --qf --queryformat --exclude -x --releasever --forcearch -c --installroot";
    const opts = options(args, takes);
    const [command, ...rest] = opts.rest;
    const line = args.join(" ");
    const root_ = () => {
      if (sh.uid) throw new Fail("This command has to be run with superuser privileges (under the root user on most systems).");
    };
    if (!command) {
      io.out(HELP);
      return 0;
    }
    const need = (name) => {
      if (!rest.length) throw new Fail("Need to pass a list of pkgs to " + name);
    };
    try {
      const run = new Run(sh, opts, io);
      if (command === "install" || command === "in" || command === "localinstall") {
        root_();
        need("install");
        return yield* install(run, rest, line);
      }
      if (command === "reinstall") {
        root_();
        return yield* install(run, rest, line, { again: true });
      }
      if (["remove", "erase", "rm"].includes(command)) {
        root_();
        need("remove");
        return yield* erase(run, rest, line);
      }
      if (command === "autoremove") {
        root_();
        return yield* erase(run, rest, line, { unused: true });
      }
      if (["upgrade", "update", "check-update", "upgrade-minimal"].includes(command)) {
        if (command !== "check-update") root_();
        const found = run.load();
        for (const word of rest) if (!run.match(word, m.installed).length) {
          io.err(run.match(word, found).length ? "Package " + word + " available, but not installed.\nNo match for argument: " + word + "\nError: No packages marked for upgrade.\n" : "No match for argument: " + word + "\nError: No packages marked for upgrade.\n");
          return 1;
        }
        const old = [...m.installed.values()].filter((one) => one.old && found.has(one.name) && (!rest.length || rest.some((word) => run.match(word, m.installed).includes(one.name))));
        if (command === "check-update") {
          if (old.length) io.out("\n" + old.map((one) => (one.name + "." + one.arch).padEnd(38) + found.get(one.name).evr.padEnd(33) + found.get(one.name).from.id + "\n").join(""));
          return old.length ? 100 : 0;
        }
        if (!old.length) {
          run.say("Dependencies resolved.\nNothing to do.\nComplete!\n");
          return 0;
        }
        const list = old.map((one) => found.get(one.name));
        if (!(yield* run.agree([["Upgrading", list.map((one) => [one.name, one.arch, one.evr, one.from.id, size(one.download)])]], "Upgrade  " + RHEL.plural(list.length, "Package") + "\n\nTotal download size: " + size(list.reduce((sum, one) => sum + one.download, 0)) + "\n"))) return 1;
        if (!(yield* trust(run, list))) return 1;
        run.run(list.flatMap((one) => [["Upgrading", one.nevra], ["Cleanup", one.name + "-" + m.installed.get(one.name).old + "." + one.arch]]));
        for (const one of list) Object.assign(m.installed.get(one.name), packages.get(one.name), { old: null, from: one.from.id, time: m.world.now });
        record(m, line, "Upgrade", list.map((one) => one.name));
        run.list("Upgraded", list.map((one) => one.nevra));
        run.say("\nComplete!\n");
        return 0;
      }
      if (command === "repolist") {
        const which = rest[0] || (opts.has("--all") ? "all" : opts.has("--disabled") ? "disabled" : "enabled");
        const list = run.all.filter((repo) => which === "all" || repo.on === (which !== "disabled"));
        if (opts.has("-v", "--verbose")) return about(run, list);
        const wide = Math.max(37, ...list.map((repo) => repo.id.length)) + 1;
        if (list.length) io.out("repo id".padEnd(wide) + "repo name" + (which === "all" ? " ".repeat(28) + "status" : "") + "\n" + list.map((repo) => repo.id.padEnd(wide) + (which === "all" ? repo.name.padEnd(37) + (repo.on ? "enabled" : "disabled") : repo.name) + "\n").join(""));
        else if (!run.all.length) io.err("No repositories available\n");
        return 0;
      }
      if (command === "repoinfo") return about(run, run.all.filter((repo) => (rest.length ? rest.includes(repo.id) : repo.on)));
      if (command === "list" || command === "ls") {
        const kinds = ["installed", "available", "updates", "all"];
        const kind = kinds.find((one) => rest[0] === one || opts.has("--" + one));
        const words = rest.filter((one) => !kinds.includes(one));
        const found = kind === "installed" ? new Map() : run.load();
        const show = (title, list) => {
          if (list.length) io.out(title + "\n" + list.sort((a, b) => RHEL.byName(a[0], b[0])).map(([a, b, c]) => a.padEnd(37) + " " + b.padEnd(24) + " " + c.padStart(17) + "\n").join(""));
          return list.length;
        };
        const pick = (map) => [...map.values()].filter((one) => !words.length || words.some((word) => run.match(word, map).includes(one.name)));
        const here = kind === "available" ? 0 : show("Installed Packages", pick(m.installed).map((one) => { const full = info(m, one.name); return [full.name + "." + full.arch, full.evr, "@" + (full.from || "anaconda")]; }));
        const there = kind === "installed" ? 0 : show("Available Packages", pick(found).filter((one) => !m.installed.has(one.name)).map((one) => [one.name + "." + one.arch, one.evr, one.from.id]));
        if (!here && !there) throw new Fail("No matching Packages to list");
        return 0;
      }
      if (command === "info") {
        const found = run.load();
        const here = [...m.installed.keys()].filter((name) => rest.some((word) => run.match(word, m.installed).includes(name)));
        const there = [...found.values()].filter((one) => !m.installed.has(one.name) && rest.some((word) => run.match(word, found).includes(one.name)));
        if (!here.length && !there.length) throw new Fail("No matching Packages to list");
        if (here.length) io.out("Installed Packages\n" + here.map((name) => described(info(m, name))).join(""));
        if (there.length) io.out("Available Packages\n" + there.map((one) => described(one, one.from)).join(""));
        return 0;
      }
      if (command === "search") {
        const list = [...run.load().values()];
        const word = (rest[0] || "").toLowerCase();
        const banner = (text) => {
          const left = Math.floor((80 - text.length - 2) / 2);
          return "=".repeat(left) + " " + text + " " + "=".repeat(80 - left - text.length - 2) + "\n";
        };
        const show = (title, hits) => (hits.length ? banner(title + " Matched: " + rest.join(" ")) + hits.map((one) => one.name + "." + one.arch + " : " + one.summary + "\n").join("") : "");
        const exact = list.filter((one) => one.name === word);
        const both = list.filter((one) => one.name !== word && one.name.toLowerCase().includes(word) && one.summary.toLowerCase().includes(word));
        const name = list.filter((one) => one.name !== word && one.name.toLowerCase().includes(word) && !both.includes(one));
        const summary = list.filter((one) => one.name !== word && !one.name.toLowerCase().includes(word) && one.summary.toLowerCase().includes(word));
        const text = show("Name Exactly", exact) + show("Name & Summary", both) + show("Name", name) + show("Summary", summary);
        if (text) io.out(text);
        else io.err("No matches found.\n");
        return 0;
      }
      if (command === "provides" || command === "whatprovides") {
        const found = run.load();
        const hits = [...found.values()].flatMap((one) => fileList(m, one.name).filter((path) => glob(rest[0]).test(path) || path.endsWith("/" + rest[0])).map((path) => [one, path]));
        if (!hits.length) {
          io.err("Error: No matches found. If searching for a file, try specifying the full path or using a wildcard prefix (\"*/\") at the beginning.\n");
          return 1;
        }
        for (const [one, path] of hits) io.out(one.nevra + " : " + one.summary + "\nRepo        : " + (m.installed.has(one.name) ? "@System" : one.from.id) + "\nMatched from:\nFilename    : " + path + "\n\n");
        return 0;
      }
      if (command === "config-manager") {
        root_();
        const urls = opts.all["--add-repo"] || [];
        for (const url of urls) {
          io.out("Adding repo from: " + url + "\n");
          if (url.endsWith(".repo")) {
            const text = /^file:\/\//.test(url) ? m.files.text(url.slice(7)) : RHEL.fetch ? RHEL.fetch(m, url) : "";
            if (!text) throw new Fail("Configuration of repo failed");
            sh.files.write(sh, "/etc/yum.repos.d/" + url.split("/").pop(), text);
          } else {
            const id = url.replace(/^\w+:\/\/+/, "").replace(/\/+$/, "").replace(/[^\w.-]+/g, "_");
            sh.files.write(sh, "/etc/yum.repos.d/" + id + ".repo", "[" + id + "]\nname=created by dnf config-manager from " + url + "\nbaseurl=" + url + "\nenabled=1\n");
          }
        }
        const on = opts.has("--set-enabled", "--enable");
        if (!on && !opts.has("--set-disabled", "--disable")) return 0;
        for (const id of rest) {
          const hits = run.all.filter((repo) => glob(id).test(repo.id));
          if (!hits.length) throw new Fail("No matching repo to modify: " + id + ".");
          for (const repo of hits) {
            const text = m.files.text(repo.file);
            const at = text.indexOf("[" + repo.id + "]");
            const end = text.indexOf("\n[", at + 1);
            const own = end < 0 ? text.slice(at) : text.slice(at, end + 1);
            const next = /^enabled\s*=.*$/m.test(own) ? own.replace(/^enabled\s*=.*$/m, "enabled=" + Number(on)) : own.replace(/\n*$/, "\nenabled=" + Number(on) + "\n");
            sh.files.write(sh, repo.file, text.replace(own, () => next));
          }
        }
        return 0;
      }
      if (command === "clean") {
        root_();
        const count = m.meta ? m.meta.size * 7 : 0;
        m.meta = new Map();
        io.out(count + " files removed\n");
        return 0;
      }
      if (command === "makecache") {
        run.load();
        run.say("Metadata cache created.\n");
        return 0;
      }
      if (command === "history") {
        const list = m.history || [];
        if (rest[0] === "undo" || rest[0] === "rollback") {
          root_();
          const one = rest[1] === "last" || !rest[1] ? list[list.length - 1] : list[Number(rest[1]) - 1];
          if (!one) throw new Fail("No transaction ID or package name given.");
          return one.action === "Removed" ? yield* install(run, one.names, line) : yield* erase(run, one.names, line);
        }
        if (rest[0] === "info") {
          const one = !rest[1] || rest[1] === "last" ? list[list.length - 1] : list[Number(rest[1]) - 1];
          if (!one) throw new Fail("No transaction ID or package name given.");
          io.out("Transaction ID : " + (list.indexOf(one) + 1) + "\nBegin time     : " + RHEL.date(one.time, "%a %d %b %Y %I:%M:%S %p %Z", m) + "\nUser           : Super User <root>\nReturn-Code    : Success\nReleasever     : 10\nCommand Line   : " + one.line + "\nPackages Altered:\n" + one.names.map((name) => "    " + one.action.padEnd(7) + " " + info(m, name).nevra + "\n").join(""));
          return 0;
        }
        const wide = Math.max(24, ...list.map((one) => Math.min(one.line.length, 28)));
        io.out("ID     | " + "Command line".padEnd(wide) + " | Date and time    | Action(s)      | Altered\n" + "-".repeat(wide + 55) + "\n" + list.map((one, i) => String(i + 1).padStart(6) + " | " + one.line.slice(0, wide).padEnd(wide) + " | " + RHEL.date(one.time, "%F %R", m) + " | " + one.action.padEnd(14) + " | " + String(one.names.length).padStart(4) + "   \n").reverse().join(""));
        return 0;
      }
      if (command === "download") {
        const found = run.load();
        for (const word of rest) {
          const [name] = run.match(word, found);
          if (!name) throw new Fail("No package " + word + " available.");
          const one = found.get(name);
          const dir = opts.get("--destdir", "--downloaddir") || ".";
          const path = dir.replace(/\/$/, "") + "/" + one.nvra + ".rpm";
          sh.files.write(sh, path, "\u007fRPM " + one.nvra + "\n");
          Object.assign(sh.files.get(sh, path), { rpm: name, bulk: one.download });
          io.out((one.nvra + ".rpm").padEnd(48) + "11 MB/s | " + size(one.download).replace(/ (.)$/, " $1B").padStart(6) + "     00:00    \n");
        }
        return 0;
      }
      if (command === "repoquery") {
        const found = run.load();
        if (opts.has("-l", "--list")) io.out(rest.flatMap((word) => run.match(word, found).flatMap((name) => fileList(m, name))).join("\n") + "\n");
        else io.out([...found.values()].filter((one) => !rest.length || rest.some((word) => run.match(word, found).includes(one.name))).map((one) => one.nevra.replace(/-(?=\d+:)/, "-") + "\n").join(""));
        return 0;
      }
      if (command === "group" || command === "groupinstall" || command === "grouplist" || command === "module") {
        m.world.note("Package groups aren't part of this practice server. Everything the labs need can be installed by name.");
        return 1;
      }
      if (command === "help") {
        io.out(HELP);
        return 0;
      }
      io.err("No such command: " + command + ". Please use /usr/bin/dnf --help\nIt could be a DNF plugin command, try: \"dnf install 'dnf-command(" + command + ")'\"\n");
      return 1;
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err("Error: " + error.message + "\n");
      return 1;
    }
  }, dnf);

  function about(run, list) {
    const { io, m } = run;
    for (const repo of list) {
      let count = 0;
      try {
        count = open(m, repo).list.length;
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
      }
      io.out([["Repo-id", repo.id], ["Repo-name", repo.name], ["Repo-status", repo.on ? "enabled" : "disabled"], ["Repo-pkgs", count], ["Repo-available-pkgs", count], ["Repo-baseurl", repo.url], ["Repo-expire", "172800 second(s) (last: " + RHEL.date(m.world.now, "%a %d %b %Y %I:%M:%S %p %Z", m) + ")"], ["Repo-filename", repo.file]].map(([label, value]) => label.padEnd(19) + ": " + value + "\n").join("") + "\n");
    }
    return 0;
  }

  add("createrepo_c", function (sh, args, io) {
    const [dir] = options(args).rest;
    if (!dir) throw new Fail("Must specify exactly one directory to index.");
    if (!sh.isDir(dir)) throw new Fail("Directory " + dir + " must exist");
    const list = [...sh.files.get(sh, dir).kids.values()].filter((node) => node.rpm);
    if (!sh.exists(dir + "/repodata")) sh.files.make(sh, dir + "/repodata", "d");
    sh.files.write(sh, dir + "/repodata/repomd.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<repomd/>\n');
    io.out("Directory walk started\nDirectory walk done - " + list.length + " packages\nTemporary output repo path: " + sh.files.absolute(sh, dir) + "/.repodata/\nPool started (with 5 workers)\nPool finished\n");
  }, { pkg: "createrepo_c" });

  // ---------------------------------------------------------------- rpm

  add("rpm", function (sh, args, io) {
    const { m } = sh;
    const [verb] = args;
    if (verb === "--import") {
      for (const path of args.slice(1)) {
        const text = /^https?:/.test(path) ? (RHEL.fetch ? RHEL.fetch(m, path) : "") : sh.files.has(sh.files.absolute(sh, path)) ? sh.files.read(sh, path) : "";
        const name = (/^key:(\w+)/m.exec(text || "") || [])[1];
        if (!name) throw new Fail(path + ": import read failed(2).", 1);
        if (sh.uid) throw new Fail("can't create transaction lock on /var/lib/rpm/.rpm.lock (Permission denied)");
        m.keys = (m.keys || new Set(["redhat"])).add(name);
      }
      return 0;
    }
    const opts = options(args, "--qf --queryformat");
    const { rest } = opts;
    const owner = (path) => [...m.installed.keys()].find((name) => fileList(m, name).includes(sh.files.absolute(sh, path)));
    if (opts.has("-q", "--query")) {
      let names = [];
      let status = 0;
      if (opts.has("-a")) names = [...m.installed.keys()].filter((name) => !rest.length || rest.some((word) => glob(word).test(name))).sort(RHEL.byName);
      else {
        for (const word of rest) {
          if (opts.has("-p")) {
            const node = sh.exists(word) && sh.files.get(sh, word);
            if (!node || !node.rpm) {
              io.err("error: open of " + word + " failed: No such file or directory\n");
              status = 1;
            } else names.push(node.rpm);
          } else if (opts.has("-f")) {
            const name = owner(word);
            if (name) names.push(name);
            else {
              io.out(sh.exists(word) ? "file " + sh.files.absolute(sh, word) + " is not owned by any package\n" : "error: file " + word + ": No such file or directory\n");
              status = 1;
            }
          } else {
            const name = [...m.installed.keys()].find((one) => one === word || info(m, one).nvra === word || info(m, one).nvra.replace(/\.\w+$/, "") === word);
            if (name) names.push(name);
            else {
              io.out("package " + word + " is not installed\n");
              status = 1;
            }
          }
        }
      }
      for (const name of names) {
        const one = info(m, name);
        const files = fileList(m, name);
        const qf = opts.get("--qf", "--queryformat");
        if (opts.has("-i")) io.out([["Name", one.name], ["Version", one.version], ["Release", one.release], ["Architecture", one.arch], ["Install Date", RHEL.date(one.time || m.world.now, "%a %d %b %Y %I:%M:%S %p %Z", m)], ["Size", one.size], ["Summary", one.summary]].map(([label, value]) => label.padEnd(12) + ": " + value + "\n").join(""));
        else if (opts.has("-l")) io.out(files.length ? files.join("\n") + "\n" : "(contains no files)\n");
        else if (opts.has("-c")) io.out(files.filter((path) => path.startsWith("/etc/")).map((path) => path + "\n").join(""));
        else if (opts.has("-d")) io.out(files.concat(files.some((path) => path.startsWith("/usr/share/doc/")) ? [] : ["/usr/share/man/man1/" + one.name + ".1.gz"]).filter((path) => path.startsWith("/usr/share/")).map((path) => path + "\n").join(""));
        else if (qf) io.out(qf.replace(/%(-?\d+)?\{(\w+)\}/g, (all, width, tag) => { const value = String(one[tag.toLowerCase()] || "(none)"); return width ? (width[0] === "-" ? value.padEnd(-width) : value.padStart(width)) : value; }).replace(/\\n/g, "\n").replace(/\\t/g, "\t"));
        else io.out(one.nvra + "\n");
      }
      return status;
    }
    if (opts.has("-e", "--erase")) {
      if (sh.uid) throw new Fail("can't create transaction lock on /var/lib/rpm/.rpm.lock (Permission denied)");
      for (const name of rest) {
        if (!m.has(name)) {
          io.err("error: package " + name + " is not installed\n");
          return 1;
        }
        const needed = [...m.installed.keys()].filter((one) => !rest.includes(one) && info(m, one).needs.includes(name));
        if (needed.length) {
          io.err("error: Failed dependencies:\n" + needed.map((one) => "\t" + name + " is needed by (installed) " + info(m, one).nevra + "\n").join(""));
          return 1;
        }
        m.uninstall(name);
      }
      return 0;
    }
    if (opts.has("-i", "-U", "-F", "--install", "--upgrade")) {
      if (sh.uid) throw new Fail("can't create transaction lock on /var/lib/rpm/.rpm.lock (Permission denied)");
      const list = [];
      for (const path of rest) {
        const node = sh.exists(path) && sh.files.get(sh, path);
        if (!node || !node.rpm) {
          io.err("error: open of " + path + " failed: No such file or directory\n");
          return 1;
        }
        list.push(node.rpm);
      }
      const bar = opts.has("-h") ? (label) => io.out(label.padEnd(39) + "#".repeat(40) + "\n") : () => {};
      const { needs } = brings(m, list);
      if (needs.length) {
        io.err("error: Failed dependencies:\n" + needs.map((one) => "\t" + one + " is needed by " + info(m, list[0]).nevra + "\n").join(""));
        return 1;
      }
      bar("Verifying...");
      bar("Preparing...");
      const have = list.find((name) => m.has(name));
      if (have) {
        io.err("\tpackage " + info(m, have).nvra + " is already installed\n");
        return 1;
      }
      if (opts.has("-v")) io.out("Updating / installing...\n");
      list.forEach((name, i) => {
        m.install(name);
        bar(("   " + (i + 1) + ":" + info(m, name).nvra.replace(/\.\w+$/, "")).slice(0, 38));
      });
      return 0;
    }
    if (opts.has("-V", "--verify")) {
      for (const name of rest) if (!m.has(name)) throw new Fail("package " + name + " is not installed");
      return 0;
    }
    if (opts.has("-K", "--checksig")) {
      for (const path of rest) io.out(path + ": digests signatures OK\n");
      return 0;
    }
    throw new Fail("rpm: no arguments given for query");
  }, { pkg: "rpm" });
  add("rpmkeys", (sh, args, io) => io.out([...(sh.m.keys || ["redhat"])].map((name) => KEYS[name].print.replace(/ /g, "").toLowerCase().slice(-40) + ": " + KEYS[name].who + " public key\n").join("")), { pkg: "rpm" });

  // ---------------------------------------------------------------- Flatpak

  const flatpak = { pkg: "flatpak" };

  // Columns the way flatpak draws them on a terminal, spread across the width of the screen.
  function columns(io, head, rows) {
    if (!rows.length) return;
    io.out(RHEL.table([head, ...rows], { gap: 3 }));
  }

  add("flatpak", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "--from --columns --title");
    const [command, ...rest] = opts.rest;
    const user = opts.has("--user");
    const all = m.flatpak;
    const where = user ? "user" : "system";
    const yes = opts.has("-y", "--assumeyes", "--noninteractive");
    const known = (name) => all.remotes.find((one) => one.name === name && (!user || one.where === "user"));
    const store = (one) => (m.world.flatpaks || new Map()).get(one.url) || { apps: [] };
    const root_ = () => {
      if (sh.uid && !user) throw new Fail("Flatpak system operation Deploy not allowed for user");
    };
    const refs = (one) => store(one).apps;
    function* agree(question) {
      return yes || !/^n/i.test((yield { ask: question + " [Y/n]: " }).trim());
    }
    const steps = (list) => {
      const rows = list.map(([one, op, remote], i) => [" " + (i + 1) + ".", one.id, one.branch, op, ...(remote ? [remote, "< " + one.size] : [])]);
      io.out("\n\n" + RHEL.table([["", "ID", "Branch", "Op", ...(list[0][2] ? ["Remote", "Download"] : [])], ...rows], { gap: 5 }) + "\n");
    };
    try {
      switch (command) {
        case "remotes": case "remote-list": {
          const mine = all.remotes.filter((one) => !user || one.where === "user");
          if (opts.has("-d", "--show-details")) columns(io, ["Name", "Title", "URL", "Collection ID", "Subset", "Filter", "Priority", "Options"], mine.map((one) => [one.name, one.title || "-", one.url, "-", "-", "-", "1", one.where + (one.verify ? "" : ",no-gpg-verify")]));
          else columns(io, ["Name", "Options"], mine.map((one) => [one.name, one.where + (one.verify ? "" : ",no-gpg-verify")]));
          return 0;
        }
        case "remote-add": {
          const [name, from] = rest;
          if (!from && !opts.has("--from")) throw new Fail("NAME and LOCATION must be specified");
          root_();
          if (known(name)) {
            if (opts.has("--if-not-exists")) return 0;
            throw new Fail("Remote " + name + " already exists");
          }
          let url = from;
          let title = "";
          let verify = !opts.has("--no-gpg-verify");
          if (/\.flatpakrepo$/.test(from)) {
            const host = (/^\w+:\/\/([^/:]+)/.exec(from) || [])[1];
            if (host && RHEL.resolve && !RHEL.resolve(m, host)) throw new Fail("Can't load uri " + from + ": While fetching " + from + ": [6] Could not resolve hostname");
            const text = host ? (RHEL.fetch ? RHEL.fetch(m, from) : "") : m.files.text(from.replace(/^file:\/\//, ""));
            if (!text) throw new Fail("Can't load uri " + from + ": Server returned status 404");
            url = (/^Url=(.*)$/m.exec(text) || [])[1];
            title = (/^Title=(.*)$/m.exec(text) || [])[1] || "";
            verify = verify && /^GPGKey=\S/m.test(text);
          }
          all.remotes.push({ name, url: url.replace(/\/+$/, "") + "/", title, where, verify });
          return 0;
        }
        case "remote-delete": {
          root_();
          const one = known(rest[0]);
          if (!one) throw new Fail("Remote \"" + rest[0] + "\" not found\nHint: Use flatpak remote-add to add a remote");
          const used = all.apps.filter((app) => app.origin === one.name);
          if (used.length && !opts.has("--force")) {
            io.out("The following refs are installed from remote '" + one.name + "':\n\n" + used.map((app) => "   " + (app.runtime ? "app/" : "runtime/") + app.id + "/x86_64/" + app.branch + "\n").join("") + "\n");
            if (!(yield* agree("Remove them?"))) throw new Fail("Can't remove remote '" + one.name + "' with installed refs");
            all.apps = all.apps.filter((app) => !used.includes(app));
          }
          all.remotes.splice(all.remotes.indexOf(one), 1);
          return 0;
        }
        case "remote-ls": {
          const from = rest[0] ? [known(rest[0])] : all.remotes;
          if (rest[0] && !from[0]) throw new Fail("Remote \"" + rest[0] + "\" not found\nHint: Use flatpak remote-add to add a remote");
          columns(io, ["Name", "Application ID", "Version", "Branch", ...(rest[0] ? [] : ["Origin"])], from.flatMap((one) => refs(one).filter((app) => (!opts.has("--app") || app.runtime) && (!opts.has("--runtime") || !app.runtime)).map((app) => [app.name, app.id, app.version || "", app.branch, ...(rest[0] ? [] : [one.name])])));
          return 0;
        }
        case "search": {
          const word = (rest[0] || "").toLowerCase();
          const hits = all.remotes.flatMap((one) => refs(one).filter((app) => app.runtime && (app.name + " " + app.id + " " + (app.about || "")).toLowerCase().includes(word)).map((app) => [app.name, app.about || "", app.id, app.version || "", app.branch, one.name]));
          if (hits.length) columns(io, ["Name", "Description", "Application ID", "Version", "Branch", "Remotes"], hits);
          else io.out("No matches found\n");
          return 0;
        }
        case "install": {
          root_();
          io.out("Looking for matches…\n");
          const named = known(rest[0]);
          const words = named ? rest.slice(1) : rest;
          const from = named ? [named] : all.remotes;
          if (!named && rest.length > 1 && !rest[0].includes(".")) throw new Fail("No remote refs found for ‘" + rest[0] + "’");
          const todo = [];
          for (const word of words) {
            const [remote, app] = from.flatMap((one) => refs(one).map((ref) => [one, ref])).find(([, ref]) => ref.id.toLowerCase() === word.toLowerCase() || ref.id.toLowerCase().split(".").pop() === word.toLowerCase()) || [];
            if (!app) throw new Fail(named ? "Nothing matches " + word + " in remote " + named.name : "No remote refs found for ‘" + word + "’");
            if (all.apps.some((one) => one.id === app.id && one.where === where)) {
              io.out("Skipping: " + app.id + "/x86_64/" + app.branch + " is already installed\n");
              continue;
            }
            if (word !== app.id && !(yield* agree("Found ref ‘app/" + app.id + "/x86_64/" + app.branch + "’ in remote ‘" + remote.name + "’ (" + remote.where + ").\nUse this ref?"))) throw new Fail("No ref chosen to resolve matches for ‘" + word + "’");
            const runtime = app.runtime && refs(remote).find((ref) => ref.id === app.runtime);
            if (runtime && !all.apps.some((one) => one.id === runtime.id) && !todo.some(([one]) => one === runtime)) {
              io.out("Required runtime for " + app.id + "/x86_64/" + app.branch + " (runtime/" + runtime.id + "/x86_64/" + runtime.branch + ") found in remote " + remote.name + "\n");
              if (!yes && !(yield* agree("Do you want to install it?"))) return 1;
              todo.push([runtime, "i", remote.name]);
            }
            todo.push([app, "i", remote.name]);
          }
          if (!todo.length) return 0;
          steps(todo);
          if (!(yield* agree("Proceed with these changes to the " + where + " installation?"))) return 1;
          todo.forEach(([app, , origin], i) => {
            io.out("Installing " + (i + 1) + "/" + todo.length + "…\n");
            all.apps.push({ ...app, origin, where });
          });
          io.out("Installation complete.\n");
          return 0;
        }
        case "list": {
          const list = all.apps.filter((app) => (!opts.has("--app") || app.runtime) && (!opts.has("--runtime") || !app.runtime) && (!user || app.where === "user"));
          columns(io, ["Name", "Application ID", "Version", "Branch", "Installation"], list.map((app) => [app.name, app.id, app.version || "", app.branch, app.where]));
          return 0;
        }
        case "info": {
          const app = all.apps.find((one) => one.id === rest[0]);
          if (!app) throw new Fail(rest[0] + "/*unspecified*/*unspecified* not installed");
          io.out("\n" + app.name + (app.about ? " - " + app.about : "") + "\n\n" + [["ID", app.id], ["Ref", (app.runtime ? "app/" : "runtime/") + app.id + "/x86_64/" + app.branch], ["Arch", "x86_64"], ["Branch", app.branch], ["Version", app.version || ""], ["Origin", app.origin], ["Installation", app.where], ...(app.runtime ? [["Runtime", app.runtime + "/x86_64/" + (all.apps.find((one) => one.id === app.runtime) || {}).branch]] : [])].map(([label, value]) => label.padStart(14) + ": " + value + "\n").join(""));
          return 0;
        }
        case "run": {
          const app = all.apps.find((one) => one.id === rest[0] && one.runtime);
          if (!app) throw new Fail("app/" + rest[0] + "/x86_64/master not installed");
          m.world.note(app.name + " would open in a window here. This practice server only has a terminal.");
          return 0;
        }
        case "update": case "upgrade":
          io.out("Looking for updates…\n\nNothing to update.\n");
          return 0;
        case "uninstall": case "remove": {
          root_();
          let going;
          if (opts.has("--unused")) {
            going = all.apps.filter((app) => !app.runtime && !all.apps.some((one) => one.runtime === app.id));
            if (!going.length) {
              io.out("Nothing unused to uninstall\n");
              return 0;
            }
          } else {
            if (!rest.length && !opts.has("--all")) throw new Fail("Must specify at least one REF, --unused, --all or --delete-data");
            going = opts.has("--all") ? [...all.apps] : rest.map((word) => {
              if (word.split(".").length < 3) throw new Fail("Invalid id " + word + ": Names must contain at least 2 periods");
              const app = all.apps.find((one) => one.id === word);
              if (!app) throw new Fail("No installed refs found for ‘" + word + "’");
              return app;
            });
          }
          steps(going.map((app) => [app, "r"]));
          if (!(yield* agree("Proceed with these changes to the " + where + " installation?"))) return 1;
          all.apps = all.apps.filter((app) => !going.includes(app));
          io.out("Uninstalling…\nUninstall complete.\n");
          return 0;
        }
        case undefined:
          if (opts.has("--version")) {
            io.out("Flatpak 1.18.6\n");
            return 0;
          }
          throw new Fail("No command specified\n\nSee 'flatpak --help'");
        default:
          throw new Fail("Unknown command '" + command + "'\n\nSee 'flatpak --help'");
      }
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err((command === undefined || error.message.startsWith("Unknown command") ? "error: " : "error: ") + error.message + "\n");
      return 1;
    }
  }, flatpak);

  // ---------------------------------------------------------------- On a server

  const CONTENT = "http://content.lab.example.com/rhel10";

  RHEL.part({
    setup(m, given) {
      m.flatpak = { remotes: [], apps: [] };
      m.files.put("/etc/yum.repos.d", "", { type: "d" });
      m.files.put("/etc/dnf/dnf.conf", "[main]\ngpgcheck=1\ninstallonly_limit=3\nclean_requirements_on_remove=True\nbest=True\nskip_if_unavailable=False\n");
      m.files.put("/etc/pki/rpm-gpg/RPM-GPG-KEY-redhat-release", keyText("redhat"));
      m.world.repo(CONTENT + "/BaseOS", { list: "baseos" });
      m.world.repo(CONTENT + "/AppStream", { list: "appstream" });
      if (given.repos !== false) m.files.put("/etc/yum.repos.d/rhel10.repo", [["baseos", "BaseOS"], ["appstream", "AppStream"]].map(([id, name]) => "[rhel-10-" + id + "]\nname=Red Hat Enterprise Linux 10 - " + name + "\nbaseurl=" + CONTENT + "/" + name + "\nenabled=1\ngpgcheck=1\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-redhat-release\n").join("\n"));
    },
  });

  // Puts an RPM file on a server, for a lab to install from.
  function rpmFile(m, path, name) {
    const one = info(m, name);
    Object.assign(m.files.put(path, "\u007fRPM " + one.nvra + "\n"), { rpm: name, bulk: one.download });
  }

  Object.assign(RHEL, { packages, package: (one) => packages.set(one.name, make(one)), pkgInfo: info, readRepos, keyText, rpmFile, fileList });
})(typeof globalThis === "undefined" ? window : globalThis);
