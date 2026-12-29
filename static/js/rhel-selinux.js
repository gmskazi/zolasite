// SELinux on the simulated RHEL servers: what label a path should have, what each service may touch, and the
// commands that change either. The labels, port types, Booleans and messages were read from a real CentOS Stream
// 10 system with the targeted policy.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, add, options, each } = RHEL;

  const tools = { pkg: "policycoreutils", where: "/usr/sbin" };
  const utils = { pkg: "libselinux-utils", where: "/usr/sbin" };
  const python = { pkg: "policycoreutils-python-utils", where: "/usr/sbin" };

  // ---------------------------------------------------------------- The policy

  // The first pattern that matches a path gives its type. "none" is left alone by restorecon.
  const PLACES = [
    ["/etc/shadow-?|/etc/gshadow-?", "shadow_t"], ["/etc/passwd-?|/etc/group-?", "passwd_file_t"], ["/etc/hosts|/etc/resolv\\.conf", "net_conf_t"], ["/etc/hostname", "hostname_etc_t"], ["/etc/localtime", "locale_t"],
    ["/etc/ssh/ssh_host.*_key(?:\\.pub)?", "sshd_key_t"], ["/etc/httpd(?:/conf.*)?", "httpd_config_t"], ["/etc/systemd/system(?:/.*)?|/usr/lib/systemd/system(?:/.*)?", "systemd_unit_file_t"],
    ["/etc/cron\\.d(?:/.*)?|/etc/crontab|/etc/anacrontab", "system_cron_spool_t"], ["/etc/cron\\.(?:hourly|daily|weekly|monthly)/.*|/etc/profile\\.d/.*|/etc/auto\\..*", "bin_t"], ["/etc/exports(?:\\.d(?:/.*)?)?", "exports_t"], ["/etc/selinux(?:/.*)?", "selinux_config_t"],
    ["/etc/yum\\.repos\\.d(?:/.*)?", "system_conf_t"], ["/etc/NetworkManager/system-connections(?:/.*)?", "NetworkManager_etc_rw_t"], ["/etc/tuned(?:/.*)?", "tuned_etc_t"], ["/etc(?:/.*)?", "etc_t"],
    ["/var/spool/cron(?:/.*)?|/var/spool/at(?:/.*)?", "user_cron_spool_t"], ["/var/spool/mail(?:/.*)?", "mail_spool_t"], ["/var/log/audit(?:/.*)?", "auditd_log_t"], ["/var/log/httpd(?:/.*)?", "httpd_log_t"], ["/var/log(?:/.*)?", "var_log_t"],
    ["/var/www/cgi-bin(?:/.*)?", "httpd_sys_script_exec_t"], ["/var/www(?:/.*)?|/srv/[^/]*/?www(?:/.*)?|/usr/share/httpd(?:/.*)?", "httpd_sys_content_t"], ["/var/lib/nfs(?:/.*)?", "var_lib_nfs_t"], ["/var/lib/mysql(?:/.*)?", "mysqld_db_t"], ["/var/lib(?:/.*)?", "var_lib_t"], ["/var/ftp(?:/.*)?", "public_content_t"],
    ["/var/tmp|/tmp", "tmp_t"], ["/var/tmp/.*|/tmp/.*", "none"], ["/var(?:/.*)?|/srv(?:/.*)?", "var_t"],
    ["/home", "home_root_t"], ["/home/[^/]+", "user_home_dir_t"], ["/home/[^/]+/\\.ssh(?:/.*)?|/root/\\.ssh(?:/.*)?", "ssh_home_t"], ["/home/[^/]+/(?:public_html|www|web)(?:/.*)?", "httpd_user_content_t"], ["/home/[^/]+/(?:\\.local/)?bin(?:/.*)?", "home_bin_t"], ["/home/[^/]+/.+", "user_home_t"], ["/root(?:/.*)?", "admin_home_t"],
    ["/mnt(?:/.*)?|/media(?:/.*)?", "mnt_t"], ["/usr/bin/passwd", "passwd_exec_t"], ["/usr/sbin/httpd", "httpd_exec_t"], ["/usr/sbin/nginx", "httpd_exec_t"], ["/usr/sbin/sshd", "sshd_exec_t"], ["/usr(?:/local)?/s?bin(?:/.*)?|/opt/(?:.*/)?s?bin(?:/.*)?", "bin_t"], ["/usr/lib(?:64)?(?:/.*)?", "lib_t"], ["/usr(?:/.*)?|/opt(?:/.*)?", "usr_t"],
    ["/boot(?:/.*)?", "boot_t"], ["/dev/null", "null_device_t"], ["/dev/(?:vd|sd|dm-|nvme).*", "fixed_disk_device_t"], ["/dev(?:/.*)?", "device_t"], ["/run(?:/.*)?", "var_run_t"], ["/proc(?:/.*)?", "proc_t"], ["/sys(?:/.*)?", "sysfs_t"], ["/", "root_t"],
  ].map(([text, type]) => [new RegExp("^(?:" + text + ")$"), type]);

  // Other types a command can be given.
  const TYPES = new Set([...PLACES.map(([, type]) => type), "default_t", "etc_runtime_t", "unlabeled_t", "nfs_t", "cifs_t", "user_tmp_t", "samba_share_t", "public_content_t", "public_content_rw_t", "httpd_sys_rw_content_t", "httpd_sys_ra_content_t", "httpd_log_t", "httpd_cache_t", "httpd_var_run_t", "httpd_user_rw_content_t", "httpd_user_script_exec_t", "container_file_t", "var_yp_t", "ftpd_etc_t", "named_zone_t", "postgresql_db_t", "swapfile_t", "tftpdir_t", "cert_t", "shell_exec_t"]);
  TYPES.delete("none");

  const PORTS = [
    ["dns_port_t", "tcp", "53, 853"], ["dns_port_t", "udp", "53, 853"], ["dnssec_port_t", "tcp", "8955"],
    ["ftp_data_port_t", "tcp", "20"], ["ftp_port_t", "tcp", "21, 989, 990"], ["ftp_port_t", "udp", "989, 990"],
    ["hi_reserved_port_t", "tcp", "512-1023"], ["hi_reserved_port_t", "udp", "512-1023"], ["http_cache_port_t", "tcp", "8080, 8118, 8123, 10001-10010"],
    ["http_cache_port_t", "udp", "3130"], ["http_port_t", "tcp", "80, 81, 443, 488, 8008, 8009, 8443, 9000"], ["http_port_t", "udp", "80, 443"],
    ["jboss_management_port_t", "tcp", "4447, 4712, 7600, 9123, 9990, 9999, 18001"], ["jboss_management_port_t", "udp", "4712, 9123"], ["jboss_messaging_port_t", "tcp", "5445, 5455"],
    ["ldap_port_t", "tcp", "389, 636, 3268, 3269, 7389"], ["ldap_port_t", "udp", "389, 636"], ["mysqld_port_t", "tcp", "1186, 3306, 63132-63164"],
    ["nfs_port_t", "tcp", "2049, 20048-20049"], ["nfs_port_t", "udp", "2049, 20048-20049"], ["ntp_port_t", "udp", "123"],
    ["postgresql_port_t", "tcp", "5432, 9898"], ["puppet_port_t", "tcp", "8140"], ["reserved_port_t", "tcp", "1-511"],
    ["reserved_port_t", "udp", "1-511"], ["smbd_port_t", "tcp", "445, 137-139"], ["smtp_port_t", "tcp", "25, 465, 587"],
    ["squid_port_t", "tcp", "3128, 3401, 4827"], ["squid_port_t", "udp", "3401, 4827"], ["ssh_port_t", "tcp", "22"],
    ["syslogd_port_t", "tcp", "601, 20514"], ["syslogd_port_t", "udp", "514, 601, 20514"], ["telnetd_port_t", "tcp", "23"],
    ["unreserved_port_t", "tcp", "61000-65535, 1024-32767"], ["unreserved_port_t", "udp", "61000-65535, 1024-32767"], ["zookeeper_client_port_t", "tcp", "2181"],
    ["zookeeper_election_port_t", "tcp", "3888"], ["zookeeper_leader_port_t", "tcp", "2888"],
  ];

  // The Booleans that are on to begin with, then the ones that are off.
  const BOOLEANS = [
    ["cron_userdomain_transition httpd_builtin_scripting httpd_enable_cgi nfs_export_all_ro nfs_export_all_rw selinuxuser_direct_dri_enabled selinuxuser_execmod selinuxuser_execstack selinuxuser_ping selinuxuser_rw_noexattrfile virt_sandbox_use_all_caps virt_sandbox_use_audit virt_use_nfs virt_use_usb", true],
    ["abrt_anon_write cron_can_relabel cron_system_cronjob_use_shares ftpd_anon_write ftpd_connect_all_unreserved ftpd_connect_db ftpd_full_access ftpd_use_cifs ftpd_use_fusefs ftpd_use_nfs ftpd_use_passive_mode httpd_anon_write httpd_can_check_spam httpd_can_connect_ftp httpd_can_connect_ldap httpd_can_connect_mythtv httpd_can_connect_zabbix httpd_can_manage_courier_spool httpd_can_network_connect httpd_can_network_connect_cobbler httpd_can_network_connect_db httpd_can_network_memcache httpd_can_network_redis httpd_can_network_relay httpd_can_sendmail httpd_dbus_avahi httpd_dbus_sssd httpd_dontaudit_search_dirs httpd_enable_ftp_server httpd_enable_homedirs httpd_execmem httpd_graceful_shutdown httpd_manage_ipa httpd_mod_auth_ntlm_winbind httpd_mod_auth_pam httpd_read_user_content httpd_run_ipa httpd_run_preupgrade httpd_run_stickshift httpd_serve_cobbler_files httpd_setrlimit httpd_ssi_exec httpd_sys_script_anon_write httpd_tmp_exec httpd_tty_comm httpd_unified httpd_use_cifs httpd_use_fusefs httpd_use_gpg httpd_use_nfs httpd_use_opencryptoki httpd_use_openstack httpd_use_sasl httpd_verify_dns samba_create_home_dirs samba_domain_controller samba_enable_home_dirs samba_export_all_ro samba_export_all_rw samba_load_libgfapi samba_portmapper samba_run_unconfined samba_share_fusefs samba_share_nfs selinuxuser_execheap selinuxuser_mysql_connect_enabled selinuxuser_postgresql_connect_enabled selinuxuser_share_music selinuxuser_tcp_server selinuxuser_udp_server selinuxuser_use_ssh_chroot ssh_chroot_rw_homedirs ssh_keysign ssh_sysadm_login ssh_use_tcpd use_nfs_home_dirs virt_sandbox_share_apache_content virt_sandbox_use_fusefs virt_sandbox_use_mknod virt_sandbox_use_netlink virt_sandbox_use_sys_admin virt_use_comm virt_use_execmem virt_use_fusefs virt_use_glusterd virt_use_pcscd virt_use_pulseaudio virt_use_rawip virt_use_samba virt_use_sanlock virt_use_xserver", false],
  ].flatMap(([names, on]) => names.split(" ").map((name) => [name, on, "Allow " + name.replace("_", " to ").replace(/_/g, " ")]));

  // What a web server may read, beyond its own types.
  const WEB = { "httpd_enable_homedirs": /^(?:httpd_user_content_t|user_home_dir_t|home_root_t)$/, "httpd_read_user_content": /^user_home_t$/, "httpd_use_nfs": /^nfs_t$/, "httpd_use_cifs": /^cifs_t$/ };

  // ---------------------------------------------------------------- Labels

  const labels = {
    // The type the policy gives a path, with what somebody has added looked at first.
    lookup(m, path, type = "f") {
      for (const { spec, to, equal } of [...(m.policy ? m.policy.contexts : [])].reverse()) {
        if (equal && (path === spec || path.startsWith(spec + "/"))) return labels.lookup({ ...m, policy: null }, equal + path.slice(spec.length), type);
        if (to && matches(spec, path)) return to;
      }
      const found = PLACES.find(([test]) => test.test(path));
      if (found) return found[1];
      return type !== "d" && /^\/[^/]+$/.test(path) ? "etc_runtime_t" : "default_t";
    },

    // What something new gets. It takes its directory's type, apart from a few places with a rule of their own.
    fresh(m, path, type, parent, setup) {
      if (m.unlabelled) return "unlabeled_t";
      const place = labels.lookup(m, path, type);
      if (setup) return place === "none" ? "user_tmp_t" : place;
      if (parent.se === "tmp_t" || parent.se === "user_tmp_t") return "user_tmp_t";
      if (parent.se === "root_t") return type === "d" ? "default_t" : "etc_runtime_t";
      if (parent.se === "user_home_dir_t") return /\/\.ssh$/.test(path) ? "ssh_home_t" : /\/public_html$/.test(path) ? "httpd_user_content_t" : "user_home_t";
      if (parent.se === "admin_home_t" && /\/\.ssh$/.test(path)) return "ssh_home_t";
      if (parent.se === "home_root_t") return "user_home_dir_t";
      if (parent.se === "etc_t" && /^\/etc\/(?:shadow|gshadow|passwd|group|hosts|resolv\.conf|hostname)$/.test(path)) return place;
      return parent.se;
    },

    // Puts the policy's label back. Gives [before, after] if it had to change.
    restore(m, path, { force = false, dry = false } = {}) {
      const { node, path: real } = m.files.find(ROOT, path, false);
      if (!node) throw new Fail("No such file or directory");
      const want = labels.lookup(m, real, node.type);
      if (want === "none" || m.files.mountOf(real).volume.nolabel) return null;
      if (node.se === want && !(force && node.owner !== "system_u")) return null;
      const before = m.context(node);
      const after = (force ? "system_u" : node.owner) + ":object_r:" + want + ":s0";
      if (!dry) Object.assign(node, { se: want, owner: force ? "system_u" : node.owner });
      return [before, after];
    },

    types: TYPES,
  };

  function matches(spec, path) {
    try {
      return new RegExp("^(?:" + spec + ")$").test(path);
    } catch (error) {
      return false;
    }
  }

  // ---------------------------------------------------------------- What's allowed

  const span = (text) => text.split(",").map((one) => one.trim()).filter(Boolean).map((one) => one.split("-").map(Number));
  const covers = (text, port) => span(text).some(([from, to = from]) => port >= from && port <= to);

  function portTypes(m, port, proto = "tcp") {
    const local = m.policy.ports.filter((one) => one.proto === proto && covers(one.port, port)).map((one) => one.type);
    return local.length ? local : PORTS.filter(([, how, list]) => how === proto && covers(list, port)).map(([type]) => type);
  }

  const boolean = (m, name) => Boolean(m.policy.booleans.get(name) && m.policy.booleans.get(name).now);

  // May a service read a file? A "no" goes in the audit log, and only counts when SELinux is enforcing.
  function mayRead(m, domain, node, path) {
    if (m.selinux === "disabled") return true;
    const type = /^nfs/.test(m.files.mountOf(path).volume.kind) ? "nfs_t" : node.se;
    const fine = domain === "httpd_t"
      ? /^httpd_(?!exec_t|config_t)|^(?:public_content(?:_rw)?_t|root_t|usr_t|var_t|etc_t|cert_t)$/.test(type) && !(type === "var_t" && node.type === "f") && !(type === "httpd_user_content_t" && !boolean(m, "httpd_enable_homedirs"))
        || Object.entries(WEB).some(([name, test]) => test.test(type) && boolean(m, name))
      : domain === "sshd_t" ? /^(?:ssh_home_t|user_home_dir_t|home_root_t|admin_home_t|root_t)$/.test(type) || (type === "nfs_t" && boolean(m, "use_nfs_home_dirs")) : true;
    if (fine) return true;
    deny(m, { domain, perm: node.type === "d" ? "search" : "getattr", path, what: node.type === "d" ? "dir" : "file", target: m.context(node), node });
    return m.selinux !== "enforcing";
  }

  // May a service listen on a port?
  function mayBind(m, domain, port, proto = "tcp") {
    if (m.selinux === "disabled") return true;
    const types = portTypes(m, port, proto);
    const wanted = { httpd_t: /^http_(?:cache_)?port_t$/, sshd_t: /^ssh_port_t$/, ftpd_t: /^ftp_(?:data_)?port_t$/, mysqld_t: /^mysqld_port_t$/ }[domain];
    if (!wanted || types.some((type) => wanted.test(type))) return true;
    deny(m, { domain, perm: "name_bind", port, what: proto + "_socket", target: "system_u:object_r:" + (types[0] || "reserved_port_t") + ":s0" });
    return m.selinux !== "enforcing";
  }

  const NAMES = { httpd_t: ["httpd", "/usr/sbin/httpd"], sshd_t: ["sshd", "/usr/sbin/sshd"], ftpd_t: ["vsftpd", "/usr/sbin/vsftpd"], mysqld_t: ["mariadbd", "/usr/libexec/mariadbd"] };

  function deny(m, { domain, perm, path, port, what, target, node }) {
    m.audits = (m.audits || 400) + 1;
    const [comm, exe] = NAMES[domain] || [domain.replace(/_t$/, ""), "/usr/sbin/" + domain.replace(/_t$/, "")];
    const where = port ? "src=" + port : 'path="' + path + '" dev="dm-0" ino=' + node.ino;
    const line = "type=AVC msg=audit(" + (m.world.now / 1000).toFixed(3) + ":" + m.audits + "): avc:  denied  { " + perm + " } for  pid=" + (m.nextPid - 3) + ' comm="' + comm + '" ' + where + " scontext=system_u:system_r:" + domain + ":s0 tcontext=" + target + " tclass=" + what + " permissive=" + Number(m.selinux !== "enforcing");
    m.files.put("/var/log/audit/audit.log", m.files.text("/var/log/audit/audit.log") + line + "\n", { mode: 0o600 });
    const alert = { line, comm, exe, perm, path, port, what, target, id: m.world.uuid(), time: m.world.now };
    if (!m.alerts.some((one) => one.perm === perm && one.path === path && one.port === port && one.target === target)) m.alerts.push(alert);
    if (m.has("setroubleshoot-server")) m.log("setroubleshoot", title(alert) + " For complete SELinux messages run: sealert -l " + alert.id);
  }

  const title = (one) => "SELinux is preventing " + one.exe + " from " + one.perm + " access on the " + (one.port ? one.what + " port " + one.port : (one.what === "dir" ? "directory " : "file ") + one.path) + ".";

  // ---------------------------------------------------------------- Commands

  const capital = (word) => word[0].toUpperCase() + word.slice(1);

  add("getenforce", (sh, args, io) => io.out(capital(sh.m.selinux) + "\n"), utils);
  add("setenforce", function (sh, args) {
    const to = { 1: "enforcing", 0: "permissive", enforcing: "enforcing", permissive: "permissive" }[(args[0] || "").toLowerCase()];
    if (!to) throw new Fail("usage:  setenforce [ Enforcing | Permissive | 1 | 0 ]");
    if (sh.m.selinux === "disabled") throw new Fail("SELinux is disabled");
    if (sh.uid) throw new Fail("security_setenforce() failed:  Permission denied");
    sh.m.selinux = to;
  }, utils);
  add("selinuxenabled", (sh) => Number(sh.m.selinux === "disabled"), utils);
  add("sestatus", function (sh, args, io) {
    if (sh.m.selinux === "disabled") {
      io.out("SELinux status:                 disabled\n");
      return;
    }
    const file = (/^SELINUX=(\w+)/m.exec(sh.files.text("/etc/selinux/config")) || [])[1] || "error (Success)";
    io.out("SELinux status:                 enabled\nSELinuxfs mount:                /sys/fs/selinux\nSELinux root directory:         /etc/selinux\nLoaded policy name:             targeted\nCurrent mode:                   " + sh.m.selinux + "\nMode from config file:          " + file + "\nPolicy MLS status:              enabled\nPolicy deny_unknown status:     allowed\nMemory protection checking:     actual (secure)\nMax kernel policy version:      33\n");
  }, tools);

  add("restorecon", function (sh, args, io) {
    const opts = options(args, "-e");
    if (!opts.rest.length) throw new Fail("usage:  restorecon [-iIDFUmnprRv0xT] [-e excludedir] pathname...", 255);
    return each("restorecon", opts.rest, io, (path) => {
      const start = sh.files.absolute(sh, path);
      const one = (at) => {
        const changed = labels.restore(sh.m, at, { force: opts.has("-F"), dry: opts.has("-n") });
        if (changed && opts.has("-v", "-p")) io.out((opts.has("-n") ? "Would relabel " : "Relabeled ") + at + " from " + changed[0] + " to " + changed[1] + "\n");
      };
      if (!sh.exists(path)) throw new Fail("No such file or directory");
      if (sh.uid) throw new Fail("Operation not permitted");
      if (opts.has("-R", "-r")) sh.files.walk(ROOT, start, one);
      else one(start);
    }, (path) => (sh.exists(path) ? "Could not set context for " + path : "open(" + path + ") failed"));
  }, tools);

  add("chcon", function (sh, args, io) {
    const opts = options(args, "-t --type -u --user -r --role -l --range --reference");
    const like = opts.get("--reference");
    const type = like ? sh.files.get(sh, like).se : opts.get("-t", "--type") || (/^\w+:\w+:(\w+)/.exec(opts.rest[0] || "") ? opts.rest.shift().split(":")[2] : undefined);
    if (type === undefined && !opts.has("-u", "--user")) throw new Fail("missing operand");
    return each("chcon", opts.rest, io, (path) => {
      if (type && !TYPES.has(type)) throw new Fail("failed to change context of '" + path + "' to ‘" + sh.m.context(sh.files.get(sh, path)).replace(/:\w+:s0$/, ":" + type + ":s0") + "’: Invalid argument");
      const change = (at, node) => {
        if (sh.uid && sh.uid !== node.uid) throw new Fail("failed to change context of '" + at + "': Operation not permitted");
        if (opts.has("-v")) io.out("changing security context of '" + at + "'\n");
        if (type) node.se = type;
        if (opts.has("-u", "--user")) node.owner = opts.get("-u", "--user");
      };
      if (opts.has("-R", "--recursive")) sh.files.walk(sh, path, change);
      else change(path, sh.files.get(sh, path));
    }, (path) => (sh.exists(path) ? "" : "cannot access '" + path + "'"));
  });

  add("matchpathcon", function (sh, args, io) {
    const opts = options(args, "-m -f -p -P");
    let status = 0;
    for (const path of opts.rest) {
      const node = sh.exists(path) ? sh.files.get(sh, path) : null;
      const type = labels.lookup(sh.m, sh.files.absolute(sh, path), node ? node.type : "f");
      const should = type === "none" ? "<<none>>" : (path.startsWith("/home/") ? "unconfined_u" : "system_u") + ":object_r:" + type + ":s0";
      if (opts.has("-V")) {
        if (!node) {
          io.out(path + " error: No such file or directory\n");
          status = 1;
        } else if (type === "none" || node.se === type) io.out(path + " verified.\n");
        else {
          io.out(path + " has context " + sh.m.context(node) + ", should be " + should + "\n");
          status = 1;
        }
      } else io.out((opts.has("-n") ? "" : path + "\t") + should + "\n");
    }
    return status;
  }, utils);

  add("getsebool", function (sh, args, io) {
    const all = sh.m.policy.booleans;
    if (args[0] === "-a") {
      for (const name of [...all.keys()].sort()) io.out(name + " --> " + (all.get(name).now ? "on" : "off") + "\n");
      return 0;
    }
    if (!args.length) throw new Fail("usage:  getsebool -a or getsebool boolean...");
    for (const name of args) {
      if (!all.has(name)) {
        io.err("Error getting active value for " + name + "\n");
        return 1;
      }
      io.out(name + " --> " + (all.get(name).now ? "on" : "off") + "\n");
    }
    return 0;
  }, utils);

  function setBoolean(m, name, value, keep) {
    const one = m.policy.booleans.get(name);
    const on = { on: true, 1: true, true: true, off: false, 0: false, false: false }[value];
    if (on === undefined) return "Invalid value";
    if (!one) return "Invalid boolean";
    one.now = on;
    if (keep) {
      one.saved = on;
      one.changed = true;
    }
    return "";
  }
  add("setsebool", function (sh, args, io) {
    const opts = options(args);
    const pairs = opts.rest[0] && opts.rest[0].includes("=") ? opts.rest.map((one) => one.split("=")) : [opts.rest];
    if (!pairs[0][1]) throw new Fail("\nUsage:  setsebool [ -NPV ] boolean value | bool1=val1 bool2=val2...\n");
    if (sh.uid) {
      io.err("Could not change active booleans: Permission denied\n");
      return 1;
    }
    for (const [name, value] of pairs) {
      const wrong = setBoolean(sh.m, name, value, opts.has("-P"));
      if (wrong) {
        io.err(opts.has("-P") ? "Boolean " + name + " is not defined\n" : "Could not change active booleans: " + wrong + "\n");
        return 1;
      }
    }
    return 0;
  }, tools);

  add("semanage", function (sh, args, io) {
    const { m } = sh;
    const [what, ...rest] = args;
    const opts = options(rest, "-t --type -p --proto -e --equal -f --ftype -s --seuser -r --range --on");
    if (sh.uid) throw new Fail("SELinux policy is not managed or store cannot be accessed.\n", 1);
    const wrong = (text) => {
      io.err("ValueError: " + text + "\n");
      return 1;
    };
    const type = opts.get("-t", "--type");
    const adding = opts.has("-a", "--add");
    const changing = adding || opts.has("-m", "--modify");
    if (what === "fcontext") {
      const list = m.policy.contexts;
      if (opts.has("-l", "--list")) {
        const local = opts.has("-C", "--locallist");
        const row = (spec, to, kind = "all files") => spec.padEnd(50) + " " + kind.padEnd(18) + " " + (to === "none" ? "<<None>>" : "system_u:object_r:" + to + ":s0") + " \n";
        const own = list.filter((one) => one.to).map((one) => row(one.spec, one.to)).join("");
        const equal = list.filter((one) => one.equal).map((one) => one.spec + " = " + one.equal + "\n").join("");
        if (local && !list.length) return 0;
        io.out("SELinux fcontext                                   type               Context\n\n" + (local ? "" : PLACES.map(([test, to]) => row(test.source.slice(4, -2).replace(/\\\//g, "/").replace(/\?:/g, ""), to)).join("")) + own + (equal ? "\nSELinux Local fcontext Equivalence \n\n" + equal : ""));
        return 0;
      }
      if (opts.has("-D", "--deleteall")) {
        list.length = 0;
        return 0;
      }
      const [spec] = opts.rest;
      if (!spec) throw new Fail("fcontext: error: the following arguments are required: file_spec", 2);
      const at = list.findIndex((one) => one.spec === spec);
      if (opts.has("-d", "--delete")) {
        if (at < 0) return wrong("File context for " + spec + " is not defined");
        list.splice(at, 1);
        return 0;
      }
      if (!changing) throw new Fail("fcontext: error: one of the arguments -a/--add -d/--delete -m/--modify -l/--list -E/--extract -D/--deleteall is required", 2);
      const equal = opts.get("-e", "--equal");
      if (!equal && !TYPES.has(type)) return wrong("Type " + type + " is invalid, must be a file or device type");
      if (spec.endsWith("/")) return wrong("Target " + spec + " is not valid. Target is not allowed to end with '/'");
      if (at >= 0 && adding) io.out("File context for " + spec + " already defined, modifying instead\n");
      if (at >= 0) list.splice(at, 1);
      list.push(equal ? { spec, equal } : { spec, to: type });
      return 0;
    }
    if (what === "port") {
      const list = m.policy.ports;
      if (opts.has("-l", "--list")) {
        const local = opts.has("-C", "--locallist");
        const rows = new Map();
        for (const one of [...list.map((mine) => [mine.type, mine.proto, mine.port]), ...(local ? [] : PORTS)]) {
          const key = one[0].padEnd(30) + " " + one[1].padEnd(8) + " ";
          rows.set(key, (rows.has(key) ? rows.get(key) + ", " : "") + one[2]);
        }
        if (local && !rows.size) return 0;
        if (!opts.has("-n", "--noheading")) io.out("SELinux Port Type              Proto    Port Number\n\n");
        for (const key of [...rows.keys()].sort()) io.out(key + rows.get(key) + "\n");
        return 0;
      }
      const [port] = opts.rest;
      const proto = opts.get("-p", "--proto");
      if (!port || !/^\d+(?:-\d+)?$/.test(port)) return wrong("Invalid Port");
      if (!proto) return wrong("Protocol has to be one of udp, tcp, dccp or sctp");
      const at = list.findIndex((one) => one.port === port && one.proto === proto);
      if (opts.has("-d", "--delete")) {
        if (at < 0) return wrong("Port " + proto + "/" + port + " is " + (PORTS.some(([, how, spans]) => how === proto && covers(spans, Number(port.split("-")[0]))) ? "defined in policy, cannot be deleted" : "not defined"));
        list.splice(at, 1);
        return 0;
      }
      if (!changing) throw new Fail("port: error: one of the arguments -a/--add -d/--delete -m/--modify -l/--list -E/--extract -D/--deleteall is required", 2);
      if (!PORTS.some(([one]) => one === type)) return wrong("Type " + type + " is invalid, must be a port type");
      const known = at >= 0 || PORTS.some(([one, how, spans]) => !/^(?:hi_|un)?reserved/.test(one) && how === proto && covers(spans, Number(port.split("-")[0])));
      if (known && adding) io.out("Port " + proto + "/" + port + " already defined, modifying instead\n");
      if (at >= 0) list.splice(at, 1);
      list.unshift({ type, proto, port });
      return 0;
    }
    if (what === "boolean") {
      const all = m.policy.booleans;
      if (opts.has("-l", "--list")) {
        const names = [...all.keys()].sort().filter((name) => !opts.has("-C", "--locallist") || all.get(name).changed);
        const word = (on) => (on ? "on" : "off").padEnd(4);
        io.out("SELinux boolean                State  Default Description\n\n" + names.map((name) => name.padEnd(30) + " (" + word(all.get(name).now).padEnd(5) + ",  " + word(all.get(name).saved).padStart(4).trimEnd().padStart(3) + ")  " + all.get(name).about + "\n").join(""));
        return 0;
      }
      const [name] = opts.rest;
      const problem = setBoolean(m, name, opts.has("-1", "--on") ? "on" : "off", true);
      return problem ? wrong("Boolean " + name + " is not defined") : 0;
    }
    if (what === "login" || what === "user") {
      io.out("\nLogin Name           SELinux User         MLS/MCS Range        Service\n\n__default__          unconfined_u         s0-s0:c0.c1023       *\nroot                 unconfined_u         s0-s0:c0.c1023       *\n");
      return 0;
    }
    throw new Fail("error: argument subcommand: invalid choice: '" + (what || "") + "' (choose from 'import', 'export', 'login', 'user', 'port', 'ibpkey', 'ibendport', 'interface', 'module', 'node', 'fcontext', 'boolean', 'permissive', 'dontaudit')", 2);
  }, python);

  add("ausearch", function (sh, args, io) {
    const opts = options(args.map((arg) => (arg === "-ts" ? "--start" : arg)), "-m --message --start -c --comm");
    const found = sh.m.alerts.filter((one) => !opts.has("-c", "--comm") || one.comm === opts.get("-c", "--comm"));
    if (sh.uid) throw new Fail("Error opening config file (Permission denied)");
    if (!found.length || !/avc/i.test(opts.get("-m", "--message") || "avc")) {
      io.err("<no matches>\n");
      return 1;
    }
    io.out(found.map((one) => "----\ntime->" + RHEL.date(one.time, "%a %b %e %T %Y", sh.m) + "\n" + one.line + "\n").join(""));
    return 0;
  }, { pkg: "audit", where: "/usr/sbin" });

  // What setroubleshoot says about a problem, with the plugin that knows best first.
  function advice(m, one) {
    const head = title(one) + "\n\n";
    const line = (plugin, sure) => "*****  Plugin " + plugin + " (" + sure + " confidence) suggests   " + "*".repeat(Math.max(8, 28 - plugin.length)) + "\n\n";
    if (one.port) {
      const type = { httpd: "http_cache_port_t, http_port_t, jboss_management_port_t, jboss_messaging_port_t, ntop_port_t, puppet_port_t", sshd: "ssh_port_t, vnc_port_t, xserver_port_t" }[one.comm] || "http_port_t";
      return head + line("bind_ports", "99.5") + "If you want to allow " + one.exe + " to bind to network port " + one.port + "\nThen you need to modify the port type.\nDo\n# semanage port -a -t PORT_TYPE -p tcp " + one.port + "\n    where PORT_TYPE is one of the following: " + type + ".\n\n";
    }
    const want = labels.lookup(m, one.path);
    const now = one.target.split(":")[2];
    if (want !== now && want !== "none" && want !== "default_t") {
      return head + line("restorecon", "99.5") + "If you want to fix the label. \n" + one.path + " default label should be " + want + ".\nThen you can run restorecon. The access attempt may have been stopped due to insufficient permissions to access a parent directory in which case try to change the following command accordingly.\nDo\n# /sbin/restorecon -v " + one.path + "\n\n";
    }
    if (now === "httpd_user_content_t" || now === "nfs_t" || now === "user_home_t" || now === "user_home_dir_t") {
      const name = now === "nfs_t" ? "httpd_use_nfs" : now === "user_home_t" ? "httpd_read_user_content" : "httpd_enable_homedirs";
      return head + line("catchall_boolean", "89.3") + "If you want to allow " + m.policy.booleans.get(name).about.replace("Allow ", "") + "\nThen you must tell SELinux about this by enabling the '" + name + "' boolean.\n\nDo\nsetsebool -P " + name + " 1\n\n";
    }
    return head + line("catchall_labels", "83.8") + "If you want to allow " + one.comm + " to have " + one.perm + " access on the " + one.path.split("/").pop() + " " + one.what + "\nThen you need to change the label on " + one.path + "\nDo\n# semanage fcontext -a -t FILE_TYPE '" + one.path + "'\nwhere FILE_TYPE is one of the following: httpd_sys_content_t, httpd_sys_rw_content_t, httpd_user_content_t, public_content_t, and others.\nThen execute:\nrestorecon -v '" + one.path + "'\n\n";
  }

  add("sealert", function (sh, args, io) {
    if (args[0] === "-a") io.out("100% done\nfound " + sh.m.alerts.length + " alerts in " + (args[1] || "/var/log/audit/audit.log") + "\n" + "-".repeat(80) + "\n\n");
    const which = args[0] === "-l" && args[1] !== "*" ? sh.m.alerts.filter((one) => one.id === args[1]) : sh.m.alerts;
    if (args[0] === "-l" && !which.length) throw new Fail("Error\nquery_alerts error (1003): id (" + args[1] + ") not found");
    for (const one of which) io.out(advice(sh.m, one) + "\nAdditional Information:\nSource                        " + one.comm + "\nSource Path                   " + one.exe + "\nPort                          " + (one.port || "<Unknown>") + "\nHost                          " + sh.m.short + "\nTarget Context                " + one.target + "\nTarget Objects                " + (one.port ? "port " + one.port : one.path) + " [ " + one.what + " ]\nEnforcing Mode                " + capital(sh.m.selinux) + "\nLocal ID                      " + one.id + "\n\nRaw Audit Messages\n" + one.line + "\n\n");
  }, { pkg: "setroubleshoot-server" });

  add("fixfiles", (sh, args, io) => {
    if (args[args.length - 1] === "onboot") {
      sh.files.put("/.autorelabel", "");
      io.out("System will relabel on next boot\n");
    } else sh.files.walk(ROOT, "/", (path) => labels.restore(sh.m, path));
  }, tools);

  // ---------------------------------------------------------------- On a server

  const CONFIG = "\n# This file controls the state of SELinux on the system.\n# SELINUX= can take one of these three values:\n#     enforcing - SELinux security policy is enforced.\n#     permissive - SELinux prints warnings instead of enforcing.\n#     disabled - No SELinux policy is loaded.\n# See also:\n# https://access.redhat.com/documentation/en-us/red_hat_enterprise_linux/9/html/using_selinux/changing-selinux-states-and-modes_using-selinux#changing-selinux-modes-at-boot-time_changing-selinux-states-and-modes\nSELINUX=enforcing\n# SELINUXTYPE= can take one of these three values:\n#     targeted - Targeted processes are protected,\n#     minimum - Modification of targeted policy. Only selected processes are protected.\n#     mls - Multi Level Security protection.\nSELINUXTYPE=targeted\n\n";

  RHEL.part({
    setup(m) {
      m.alerts = [];
      m.policy = { contexts: [], ports: [], booleans: new Map(BOOLEANS.map(([name, on, about]) => [name, { now: on, saved: on, about }])) };
      m.files.put("/etc/selinux/config", CONFIG);
      m.files.put("/etc/sysconfig/selinux", "", { type: "l", mode: 0o777, target: "../selinux/config" });
      m.files.put("/var/log/audit", "", { type: "d", mode: 0o700 });
    },
    boot(m) {
      const file = (/^SELINUX=(\w+)/m.exec(m.files.text("/etc/selinux/config")) || [])[1];
      const args = m.cmdline();
      m.selinux = /\bselinux=0\b/.test(args) ? "disabled" : /\benforcing=0\b/.test(args) ? "permissive" : ["enforcing", "permissive", "disabled"].includes(file) ? file : "enforcing";
      for (const one of m.policy.booleans.values()) one.now = one.saved;
      if (m.selinux === "disabled" || !m.files.has("/.autorelabel")) return [];
      m.files.walk(ROOT, "/", (path) => { labels.restore(m, path); });
      m.files.remove(ROOT, "/.autorelabel");
      return ["*** Warning -- SELinux targeted policy relabel is required.", "*** Relabeling could take a very long time, depending on file", "*** system size and speed of hard drives.", "Relabeling / /boot"];
    },
  });

  Object.assign(RHEL, { labels, mayRead, mayBind, portTypes, sebool: boolean });
})(typeof globalThis === "undefined" ? window : globalThis);
