// The modules for the Ansible labs. Each one looks at the managed server, and changes it with the same commands an
// administrator would type, so a playbook does exactly what those commands do.
//
//   RHEL.modules.get("ansible.builtin.user")(run, args)   // { changed, … }, or throws a Broken
//
// `run` is the task on one server: run.m, run.who (a shell there), run.check, and run.change(function).
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, lines, glob, Shell, modeFrom } = RHEL;

  // A module that failed: what the task shows.
  class Broken extends Error {
    constructor(msg, extra = {}) {
      super(msg);
      this.extra = extra;
    }
  }

  // Every module's parameters, from ansible-doc: name:alias ! required, =choices, @type, ~default. "+file" stands for
  // the ones about a file's owner and mode.
  const FILE = "attributes:attr group mode owner selevel serole setype seuser unsafe_writes@b";
  const SPECS = {
    "add_host": "groups:group,groupname@l name:host,hostname!",
    "assert": "fail_msg:msg quiet@b success_msg that!@l",
    "blockinfile": "append_newline@b backup@b block:content~ create@b insertafter=EOF|*regex*~EOF insertbefore=BOF|*regex* marker~#_{mark}_ANSIBLE_MANAGED_BLOCK marker_begin~BEGIN marker_end~END path:dest,destfile,name! prepend_newline@b state=absent|present~present validate +file",
    "command": "argv@l chdir cmd creates expand_argument_vars@b free_form removes stdin stdin_add_newline@b strip_empty_ends@b",
    "copy": "backup@b checksum content decrypt@b dest! directory_mode follow@b force@b local_follow@b remote_src@b src validate +file",
    "cron": "backup@b cron_file day:dom~* disabled@b env@b hour~* insertafter insertbefore job:value minute~* month~* name! special_time=annually|daily|hourly|monthly|reboot|weekly|yearly state=absent|present~present user weekday:dow~*",
    "debug": "msg~Hello_world! var verbosity@i~0",
    "dnf": "allow_downgrade@b allowerasing@b autoremove@b bugfix@b cacheonly@b conf_file disable_excludes disable_gpg_check@b disable_plugin@l~[] disablerepo@l~[] download_dir download_only@b enable_plugin@l~[] enablerepo@l~[] exclude@l~[] install_repoquery@b install_weak_deps@b installroot~/ list lock_timeout@i~30 name:pkg@l~[] nobest@b releasever security@b skip_broken@b sslverify@b state=absent|present|installed|removed|latest update_cache:expire-cache@b update_only@b use_backend=auto|dnf4|dnf5~auto validate_certs@b",
    "fail": "msg~Failed_as_requested_from_task",
    "fetch": "dest! fail_on_missing@b flat@b src! validate_checksum@b",
    "file": "access_time access_time_format~%Y%m%d%H%M.%S follow@b force@b modification_time modification_time_format~%Y%m%d%H%M.%S path:dest,name! recurse@b src state=absent|directory|file|hard|link|touch +file",
    "find": "age age_stamp=atime|ctime|mtime~mtime contains depth@i exact_mode@b excludes:exclude@l file_type=any|directory|file|link~file follow@b get_checksum@b hidden@b mode paths:name,path!@l patterns:pattern@l~[] read_whole_file@b recurse@b size use_regex@b",
    "get_url": "backup@b checksum~ ciphers@l client_cert client_key decompress@b dest! force@b force_basic_auth@b headers http_agent~ansible-httpget timeout@i~10 tmp_dest unredirected_headers@l~[] url! url_password:password url_username:username use_gssapi@b use_netrc@b use_proxy@b validate_certs@b +file",
    "getent": "database! fail_key@b key service split",
    "group": "force@b gid@i local@b name! non_unique@b state=absent|present~present system@b",
    "group_by": "key! parents@l~all",
    "hostname": "name! use=alpine|debian|freebsd|generic|macos|macosx|darwin|openbsd|openrc|redhat|sles|solaris|systemd",
    "import_role": "allow_duplicates@b defaults_from~main handlers_from~main name! rolespec_validate@b tasks_from~main vars_from~main",
    "import_tasks": "file free-form",
    "include_role": "allow_duplicates@b apply defaults_from~main handlers_from~main name! public@b rolespec_validate@b tasks_from~main vars_from~main",
    "include_tasks": "apply file free-form",
    "include_vars": "depth@i~0 dir extensions@l~['json',_'yaml',_'yml'] file files_matching free-form hash_behaviour=replace|merge ignore_files@l ignore_unknown_extensions@b name",
    "lineinfile": "backrefs@b backup@b create@b firstmatch@b insertafter=EOF|*regex*~EOF insertbefore=BOF|*regex* line:value others path:dest,destfile,name! regexp:regex search_string state=absent|present~present validate +file",
    "meta": "free_form!=clear_facts|clear_host_errors|end_host|end_play|flush_handlers|noop|refresh_inventory|reset_connection|end_batch",
    "package": "name! state! use~auto",
    "package_facts": "manager=auto|rpm|apt|portage|pkg|pacman|apk|pkg_info@l~['auto'] strategy=first|all~first",
    "pause": "echo@b minutes prompt seconds",
    "ping": "data~pong",
    "raw": "executable free_form!",
    "reboot": "boot_time_command~cat_/proc/sys/kernel/random/boot_id connect_timeout@i msg~Reboot_initiated_by_Ansible post_reboot_delay@i~0 pre_reboot_delay@i~0 reboot_command~[determined_based_on_target_OS] reboot_timeout@i~600 search_paths@l~['/sbin',_'/bin',_'/usr/sbin',_'/usr/bin',_'/usr/local/sbin'] test_command~whoami",
    "replace": "after backup@b before encoding~utf-8 others path:dest,destfile,name! regexp! replace~ validate +file",
    "rpm_key": "fingerprint key! state=absent|present~present validate_certs@b",
    "script": "chdir cmd creates decrypt@b executable free_form removes",
    "service": "arguments:args~ enabled@b name! pattern runlevel~default sleep@i state=reloaded|restarted|started|stopped use~auto",
    "service_facts": "",
    "set_fact": "cacheable@b key_value!",
    "setup": "fact_path~/etc/ansible/facts.d filter@l~[] gather_subset@l~all gather_timeout@i~10",
    "shell": "chdir cmd creates executable free_form removes stdin stdin_add_newline@b",
    "slurp": "src:path!",
    "stat": "checksum_algorithm:checksum,checksum_algo=md5|sha1|sha224|sha256|sha384|sha512~sha1 follow@b get_attributes:attr,attributes@b get_checksum@b get_mime:mime,mime_type,mime-type@b path:dest,name!",
    "systemd": "daemon_reexec:daemon-reexec@b daemon_reload:daemon-reload@b enabled@b force@b masked@b name:service,unit no_block@b scope=system|user|global~system state=reloaded|restarted|started|stopped",
    "systemd_service": "daemon_reexec:daemon-reexec@b daemon_reload:daemon-reload@b enabled@b force@b masked@b name:service,unit no_block@b scope=system|user|global~system state=reloaded|restarted|started|stopped",
    "tempfile": "path prefix~ansible. state=directory|file~file suffix~",
    "template": "backup@b block_end_string~%} block_start_string~{% comment_end_string comment_start_string dest! follow@b force@b lstrip_blocks@b newline_sequence= output_encoding~utf-8 src! trim_blocks@b validate variable_end_string~}} variable_start_string~{{ +file",
    "unarchive": "copy@b creates decrypt@b dest! exclude@l~[] extra_opts@l~[] include@l~[] io_buffer_size@i~65536 keep_newer@b list_files@b remote_src@b src! validate_certs@b +file",
    "uri": "body body_format=form-urlencoded|json|raw|form-multipart~raw ca_path ciphers@l client_cert client_key creates decompress@b dest follow_redirects=all|none|safe|urllib2|yes|no~safe force@b force_basic_auth@b headers~{} http_agent~ansible-httpget method~GET remote_src@b removes return_content@b src status_code@l~[200] timeout@i~30 unix_socket unredirected_headers@l~[] url! url_password:password url_username:user use_gssapi@b use_netrc@b use_proxy@b validate_certs@b +file",
    "user": "append@b authorization comment create_home:createhome@b expires force@b generate_ssh_key@b group groups@l hidden@b home local@b login_class move_home@b name:user! non_unique@b password password_expire_max@i password_expire_min@i password_expire_warn@i password_lock@b profile remove@b role seuser shell skeleton ssh_key_bits@i ssh_key_comment~ansible-generated_on_$HOSTNAME ssh_key_file ssh_key_passphrase ssh_key_type~rsa state=absent|present~present system@b uid@i umask update_password=always|on_create~always",
    "wait_for": "active_connection_states@l~['ESTABLISHED',_'FIN_WAIT1',_'FIN_WAIT2',_'SYN_RECV',_'SYN_SENT',_'TIME_WAIT'] connect_timeout@i~5 delay@i~0 exclude_hosts@l host~127.0.0.1 msg path port@i search_regex sleep@i~1 state=absent|drained|present|started|stopped~started timeout@i~300",
    "wait_for_connection": "connect_timeout@i~5 delay@i~0 sleep@i~1 timeout@i~600",
    "yum": "allow_downgrade@b autoremove@b bugfix@b cacheonly@b conf_file disable_excludes disable_gpg_check@b disable_plugin@l~[] disablerepo@l~[] download_dir download_only@b enable_plugin@l~[] enablerepo@l~[] exclude@l~[] install_repoquery@b install_weak_deps@b installroot~/ list lock_timeout@i~30 name:pkg@l~[] releasever security@b skip_broken@b sslverify@b state=absent|installed|latest|present|removed update_cache:expire-cache@b update_only@b use_backend=auto|yum|yum4|dnf|dnf4|dnf5~auto validate_certs@b",
    "yum_repository": "async@b bandwidth baseurl@l cost deltarpm_metadata_percentage deltarpm_percentage description enabled@b enablegroups@b exclude@l failovermethod=roundrobin|priority file gpgcakey gpgcheck@b gpgkey@l http_caching=all|packages|none include includepkgs@l ip_resolve=4|6|IPv4|IPv6|whatever keepalive@b keepcache=0|1 metadata_expire metadata_expire_filter=never|read-only:past|read-only:present|read-only:future metalink mirrorlist mirrorlist_expire module_hotfixes@b name! password priority protect@b proxy proxy_password proxy_username repo_gpgcheck@b reposdir~/etc/yum.repos.d retries s3_enabled@b skip_if_unavailable@b ssl_check_cert_permissions@b sslcacert:ca_cert sslclientcert:client_cert sslclientkey:client_key sslverify:validate_certs@b state=absent|present~present throttle timeout ui_repoid_vars username +file",
    "ansible.posix.at": "command count@i script_file state=absent|present~present unique@b units=minutes|hours|days|weeks",
    "ansible.posix.authorized_key": "comment exclusive@b follow@b key! key_options manage_dir@b path state=absent|present~present user! validate_certs@b",
    "ansible.posix.firewalld": "forward icmp_block icmp_block_inversion immediate@b interface masquerade offline@b permanent@b port port_forward@l protocol rich_rule service source state!=absent|disabled|enabled|present target=default|ACCEPT|DROP|%%REJECT%% timeout@i~0 zone",
    "ansible.posix.mount": "backup@b boot@b dump~0 fstab fstype opts opts_no_log@b passno~0 path:name! src state!=absent|absent_from_fstab|mounted|present|unmounted|remounted|ephemeral",
    "ansible.posix.seboolean": "ignore_selinux_state@b name! persistent@b state!@b",
    "ansible.posix.selinux": "configfile:conf,file~/etc/selinux/config policy state!=disabled|enforcing|permissive update_kernel_param@b",
    "ansible.posix.synchronize": "_local_rsync_password _local_rsync_path~rsync _ssh_args _substitute_controller@b archive@b checksum@b compress@b copy_links@b delay_updates@b delete@b dest! dest_port@i dirs@b existing_only@b group@b link_dest@l links@b mode=pull|push~push owner@b partial@b perms@b private_key recursive@b rsync_opts@l~[] rsync_path rsync_timeout@i~0 set_remote_user@b src! ssh_connection_multiplexing@b times@b use_ssh_args@b verify_host@b",
    "ansible.posix.sysctl": "ignoreerrors@b name:key! reload@b state=present|absent~present sysctl_file~/etc/sysctl.conf sysctl_set@b value:val",
    "community.general.archive": "dest exclude_path@l~[] exclusion_patterns@l force_archive@b format=bz2|gz|tar|xz|zip~gz path!@l remove@b +file",
    "community.general.dnf_config_manager": "name@l~[] state=enabled|disabled~enabled",
    "community.general.filesystem": "dev:device! force@b fstype:type=bcachefs|btrfs|ext2|ext3|ext4|ext4dev|f2fs|lvm|ocfs2|reiserfs|xfs|vfat|swap|ufs opts resizefs@b state=present|absent~present uuid",
    "community.general.flatpak": "executable~flatpak method=system|user~system name!@l no_dependencies@b remote~flathub state=absent|present|latest~present",
    "community.general.flatpak_remote": "enabled@b executable~flatpak flatpakrepo_url method=system|user~system name! state=absent|present~present",
    "community.general.lvg": "force@b pesize~4 pv_options~ pvresize@b pvs@l reset_pv_uuid@b reset_vg_uuid@b state=absent|present|active|inactive~present vg! vg_options~",
    "community.general.lvol": "active@b force@b lv opts pvs@l resizefs@b shrink@b size snapshot state=absent|present~present thinpool vg!",
    "community.general.parted": "align=cylinder|minimal|none|optimal|undefined~optimal device! flags@l fs_type label=aix|amiga|bsd|dvh|gpt|loop|mac|msdos|pc98|sun~msdos name number@i part_end~100% part_start~0% part_type=extended|logical|primary~primary resize@b state=absent|present|info~info unit=s|B|KB|KiB|MB|MiB|GB|GiB|TB|TiB|%|cyl|chs|compact~KiB",
    "community.general.sefcontext": "ftype=a|b|c|d|f|l|p|s~a ignore_selinux_state@b reload@b selevel:serange setype seuser state=absent|present~present substitute:equal target:path!",
    "community.general.selinux_permissive": "domain:name! no_reload@b permissive!@b store~",
    "community.general.seport": "ignore_selinux_state@b local@b ports!@l proto!=tcp|udp reload@b setype! state=absent|present~present",
    "community.general.timezone": "hwclock:rtc=local|UTC name",
  };
  const specs = new Map(Object.entries(SPECS).map(([name, text]) => [name.includes(".") ? name : "ansible.builtin." + name, text.replace("+file", FILE).split(" ").filter(Boolean).map((one) => {
    const [, key, alias, need, choices, type, other] = /^([\w-]+)(?::([\w,-]+))?(!)?(?:=([^@~]*))?(?:@(\w))?(?:~(.*))?$/.exec(one);
    return { key, aliases: alias ? alias.split(",") : [], need: Boolean(need), choices: choices ? choices.split("|") : null, type: { b: "bool", l: "list", i: "int" }[type] || "str", other: other === undefined ? undefined : other.replace(/_/g, " ") };
  })]));

  const yes = (value) => value === true || /^(?:yes|true|on|1|y|t)$/i.test(String(value));
  const many = (value) => (value === undefined || value === null || value === "" ? [] : Array.isArray(value) ? value.map(String) : String(value).split(",").map((one) => one.trim()));

  // Checks the parameters as Ansible does, and gives them by their main names.
  function check(name, args) {
    const spec = specs.get(name);
    const out = {};
    const strange = [];
    for (const [key, value] of Object.entries(args)) {
      const one = spec.find((each) => each.key === key || each.aliases.includes(key));
      if (!one) strange.push(key);
      else if (value !== undefined) out[one.key] = value;
    }
    if (strange.length) {
      const aliases = spec.flatMap((one) => one.aliases).sort();
      throw new Broken("Unsupported parameters for (" + name + ") module: " + strange.sort().join(", ") + ". Supported parameters include: " + spec.map((one) => one.key).sort().join(", ") + (aliases.length ? " (" + aliases.join(", ") + ")" : "") + ".");
    }
    const missing = spec.filter((one) => one.need && (out[one.key] === undefined || out[one.key] === null)).map((one) => one.key);
    if (missing.length) throw new Broken("missing required arguments: " + missing.sort().join(", "));
    for (const one of spec) {
      const value = out[one.key];
      if (value === undefined || value === null) continue;
      if (one.choices && !one.choices.some((each) => each.startsWith("*")) && one.type !== "bool" && !one.choices.includes(String(value))) {
        const said = value === true ? "True" : value === false ? "False" : String(value);
        throw new Broken("value of " + one.key + " must be one of: " + one.choices.join(", ") + ", got: " + said);
      }
      if (one.type === "bool" && typeof value !== "boolean" && !/^(?:yes|no|true|false|on|off|1|0|y|n|t|f)$/i.test(String(value))) throw new Broken("argument '" + one.key + "' is of type <class 'str'> and we were unable to convert to bool: The value '" + value + "' is not a valid boolean.  Valid booleans include: 0, 1, 't', 'on', '0', 'no', 'true', 'y', '1', 'f', 'n', 'yes', 'false', 'off'");
      if (one.type === "int" && !/^-?\d+$/.test(String(value))) throw new Broken("argument '" + one.key + "' is of type " + "<class 'str'> and we were unable to convert to int: <class 'str'> cannot be converted to an int");
      if (one.type === "bool") out[one.key] = yes(value);
      if (one.type === "list") out[one.key] = Array.isArray(value) ? value : many(value);
      if (one.type === "int") out[one.key] = Number(value);
    }
    return out;
  }

  // ---------------------------------------------------------------- Helpers

  const HASH = (text) => RHEL.digest(text);
  const octal = (mode) => "0" + (mode & 0o7777).toString(8).padStart(3, "0");
  const modeOf = (mode, node) => {
    if (typeof mode === "number") return mode;
    const text = String(mode);
    if (/^0?[0-7]+$/.test(text)) return parseInt(text, 8);
    return modeFrom ? modeFrom(text, node ? node.mode : 0o644, node ? node.type === "d" : false) & 0o7777 : 0o644;
  };
  // A task's command, run to the end. Anything but success is the module's failure.
  const must = (run, command, say = (out) => (out.err || out.out).trim(), extra = null) => {
    const done = run.sh(command);
    if (done.status) throw new Broken(say(done), extra ? { ...extra, ...(extra.name ? { rc: done.status } : {}) } : {});
    return done;
  };
  const quote = (text) => "'" + String(text).replace(/'/g, "'\\''") + "'";

  // Owner, group, mode and SELinux type, for every module that makes files. True if something changed.
  function own(run, path, args) {
    const { m, who } = run;
    let changed = false;
    if (!m.files.has(path)) return false;
    const node = m.files.get(ROOT, path, true);
    const set = (test, command) => {
      if (!test) return;
      changed = true;
      run.change(() => must(run, command, (out) => (out.err || out.out).trim().replace(/^ch\w+: /, "")));
    };
    if (args.owner !== undefined) {
      const user = /^\d+$/.test(String(args.owner)) ? { uid: Number(args.owner) } : m.user(String(args.owner));
      if (!user) throw new Broken("chown failed: failed to look up user " + args.owner, { path });
      set(node.uid !== user.uid, "chown " + user.uid + " " + quote(path));
    }
    if (args.group !== undefined) {
      const group = /^\d+$/.test(String(args.group)) ? { gid: Number(args.group) } : m.group(String(args.group));
      if (!group) throw new Broken("chgrp failed: failed to look up group " + args.group, { path });
      set(node.gid !== group.gid, "chgrp " + group.gid + " " + quote(path));
    }
    if (args.mode !== undefined && args.mode !== null && args.mode !== "preserve") {
      if (typeof args.mode === "string" && !/^(?:0?[0-7]{3,4}|[ugoa]*[-+=][rwxXst]*(?:,[ugoa]*[-+=][rwxXst]*)*)$/.test(args.mode)) throw new Broken("mode must be in octal or symbolic form", { details: "bad symbolic permission for mode: " + args.mode, path });
      const mode = modeOf(args.mode, node);
      set((node.mode & 0o7777) !== mode, "chmod " + mode.toString(8).padStart(4, "0") + " " + quote(path));
    }
    if (args.setype !== undefined && args.setype !== "_default") set(!String(node.se).includes(":" + args.setype + ":") && node.se !== args.setype, "chcon -t " + args.setype + " " + quote(path));
    void who;
    return changed;
  }
  // What the file modules say about the file they leave.
  function about(run, path) {
    const { m } = run;
    if (!m.files.has(path)) return { state: "absent" };
    const node = m.files.get(ROOT, path, true);
    return { gid: node.gid, group: m.groupName(node.gid), mode: octal(node.mode), owner: m.userName(node.uid), ...(m.selinux === "disabled" ? {} : { secontext: String(node.se).includes(":") ? node.se : "system_u:object_r:" + node.se + ":s0" }), size: node.type === "d" ? 6 + [...node.kids].length * 14 : (node.bulk || node.data.length), state: { d: "directory", l: "link" }[node.type] || "file", uid: node.uid };
  }
  const denied = (error) => new Broken(error.message);
  const text = (run, path) => {
    try {
      return run.m.files.read(run.who, path);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      throw denied(error);
    }
  };
  const put = (run, path, data, node = {}) => run.change(() => {
    try {
      run.m.files.write(run.who, path, data);
      const made = run.m.files.get(run.who, path);
      for (const key of ["archive", "rpm", "bulk"]) if (node[key]) made[key] = node[key];
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      const dir = path.split("/").slice(0, -1).join("/") || "/";
      throw new Broken(/denied/.test(error.message) ? "Destination " + dir + " not writable" : error.message, { checksum: HASH(data) });
    }
  });
  const backup = (run, path) => {
    const name = path + ".4021." + new Date(run.m.world.now).toISOString().slice(0, 19).replace("T", "@") + "~";
    run.change(() => must(run, "cp -p " + quote(path) + " " + quote(name)));
    return name;
  };
  const showDiff = (run, path, before, after) => {
    if (run.diff && before !== after) run.diffs.push({ before, after, path });
  };
  // `validate: "visudo -cf %s"`
  // copy and template give the whole result, and the modules that edit a file only say so in a line.
  const validate = (run, args, data, whole) => {
    if (!args.validate || run.check) return;
    const sum = whole ? { checksum: HASH(data) } : {};
    if (!String(args.validate).includes("%s")) throw new Broken("validate must contain %s: " + args.validate, sum);
    const temp = "/root/.ansible_tmp_" + run.m.world.hex(6);
    run.m.files.put(temp, data, { mode: 0o600 });
    const done = run.sh(String(args.validate).replace(/%s/g, temp));
    run.m.files.remove(ROOT, temp);
    if (done.status === 127) throw new Broken("[Errno 2] No such file or directory: b'" + split(args.validate)[0] + "'", { ...sum, rc: 2, stderr: "", stdout: "" });
    if (done.status && !whole) throw new Broken("failed to validate: rc:" + done.status + " error:" + done.err.trimEnd());
    if (done.status) throw new Broken("failed to validate", { ...sum, exit_status: done.status, stderr: done.err, stdout: done.out });
  };

  // ---------------------------------------------------------------- Commands

  const split = (command) => [...String(command).matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|((?:[^\s"']|"[^"]*"|'[^']*')+)/g)].map((hit) => hit[1] ?? hit[2] ?? hit[3].replace(/["']/g, ""));
  const stamp = (run) => new Date(run.m.world.now).toISOString().replace("T", " ").replace("Z", "000");
  function command(run, args, shell) {
    const line = args.cmd ?? args.free_form ?? (args.argv ? args.argv.map(quote).join(" ") : undefined);
    if (line === undefined || line === null || line === "") throw new Broken("no command given", { rc: 256 });
    if (args.creates && run.exists(args.creates)) return { changed: false, cmd: line, rc: 0, stdout: "skipped, since " + args.creates + " exists", stderr: "", msg: "Did not run command since '" + args.creates + "' exists", stdout_lines: ["skipped, since " + args.creates + " exists"], stderr_lines: [] };
    if (args.removes && !run.exists(args.removes)) return { changed: false, cmd: line, rc: 0, stdout: "skipped, since " + args.removes + " does not exist", stderr: "", msg: "Did not run command since '" + args.removes + "' does not exist", stdout_lines: ["skipped, since " + args.removes + " does not exist"], stderr_lines: [] };
    if (run.check) return { changed: Boolean(args.creates || args.removes), skipped: !(args.creates || args.removes), msg: "Command would have run if not in check mode", cmd: line, rc: 0, stdout: "", stderr: "" };
    if (args.chdir && !run.exists(args.chdir)) throw new Broken("Unable to change directory before execution: [Errno 2] No such file or directory: b'" + args.chdir + "'", { rc: 257, cmd: line });
    const start = stamp(run);
    const words = split(line);
    // The command module has no shell, so >, | and $ are ordinary characters.
    const typed = shell ? String(line) : words.map((word) => (word[0] === "~" ? word.replace(/^~/, run.who.home) : quote(word))).join(" ");
    const done = run.sh((args.stdin ? "printf '%s\\n' " + quote(args.stdin) + " | " : "") + (args.executable && shell ? args.executable + " -c " + quote(typed) : typed), { cwd: args.chdir });
    const out = done.out.replace(/\n+$/, "");
    const err = done.err.replace(/\n+$/, "");
    if (!shell && done.status === 127) throw new Broken("[Errno 2] No such file or directory: b'" + words[0] + "'", { cmd: line, rc: 2, stderr: "", stderr_lines: [], stdout: "", stdout_lines: [] });
    const result = { changed: true, cmd: shell ? line : words, delta: "0:00:00.00" + (1800 + Math.floor(run.m.world.random() * 900)), end: stamp(run), msg: "", rc: done.status, start, stderr: shell && err ? err.replace(/^bash: line \d+/, "/bin/sh: line 1") : err, stderr_lines: err ? err.split("\n") : [], stdout: out, stdout_lines: out ? out.split("\n") : [] };
    if (done.status) throw new Broken("non-zero return code", { ...result, msg: undefined, changed: true });
    return result;
  }

  // ---------------------------------------------------------------- Files

  // Where a role's or a playbook's files are looked for.
  function source(run, name, kind = "files") {
    if (String(name)[0] === "/" || String(name)[0] === "~") return { path: String(name).replace(/^~/, run.control.who.home), looked: [] };
    const looked = run.places.flatMap((dir) => [dir + "/" + kind + "/" + name, dir + "/" + name]);
    return { path: looked.find((one) => run.control.m.files.has(one)), looked };
  }
  const noSource = (name, looked) => new Broken("Could not find or access '" + name + "'" + (looked.length ? "\nSearched in:\n" + looked.map((one) => "\t" + one + "\n").join("").trimEnd() + " on the Ansible Controller." : " on the Ansible Controller.") + "\nIf you are using a module and expect the file to exist on the remote, see the remote_src option", { exception: "If you are using a module and expect the file to exist on the remote, see the remote_src option" });

  // Puts one file in place. Gives its result.
  function place(run, dest, data, args, node = {}) {
    const { files } = run.m;
    const there = files.has(dest);
    if (there && files.has(dest, "d")) throw new Broken("Destination " + dest + " is a directory");
    const dir = dest.split("/").slice(0, -1).join("/") || "/";
    if (!there && !files.has(dir)) throw new Broken("Destination directory " + dir + " does not exist", { checksum: HASH(data) });
    const before = there ? text(run, dest) : "";
    let changed = !there || before !== data;
    const extra = {};
    if (changed && there && args.force === false) return { changed: false, dest, ...about(run, dest) };
    if (changed) {
      validate(run, args, data, true);
      if (args.backup && there) extra.backup_file = backup(run, dest);
      showDiff(run, dest, before, data);
      put(run, dest, data, node);
    }
    if (own(run, dest, args)) changed = true;
    return { changed, checksum: HASH(data), dest, ...extra, ...(changed ? { md5sum: HASH("5" + data).slice(0, 32), src: run.home + "/.ansible/tmp/ansible-tmp-" + (run.m.world.now / 1000).toFixed(4) + "-4021-" + Math.floor(run.m.world.random() * 1e14) + "/source" } : { path: dest }), ...about(run, dest) };
  }

  function copy(run, args) {
    const dest = String(args.dest);
    const { files } = run.m;
    if (args.content !== undefined && args.content !== null) {
      if (args.src) throw new Broken("src and content are mutually exclusive");
      if (dest.endsWith("/") || files.has(dest, "d")) throw new Broken("can not use content with a dir as dest");
      return place(run, dest, typeof args.content === "string" ? args.content : RHEL.json(args.content), args);
    }
    if (!args.src) throw new Broken("src (or content) is required");
    const from = args.remote_src ? run.m : run.control.m;
    const who = args.remote_src ? run.who : run.control.who;
    const found = args.remote_src ? { path: from.files.has(String(args.src)) ? String(args.src) : "", looked: [] } : source(run, args.src);
    if (!found.path || !from.files.has(found.path.replace(/\/$/, ""))) {
      if (args.remote_src) throw new Broken("Source " + args.src + " not found");
      throw noSource(args.src, found.looked);
    }
    const node = from.files.get(ROOT, found.path);
    const get = (path) => {
      try {
        const data = from.files.read(who, path);
        return args.remote_src || !/^\$ANSIBLE_VAULT;/.test(data) || args.decrypt === false ? data : run.decrypt(data, path);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        throw denied(error);
      }
    };
    if (node.type !== "d") return place(run, dest.endsWith("/") || files.has(dest, "d") ? dest.replace(/\/$/, "") + "/" + found.path.split("/").pop() : dest, get(found.path), args.mode === "preserve" ? { ...args, mode: node.mode & 0o7777 } : args, node);
    // A directory: "src/" is what's in it, and "src" is the directory as well.
    const base = String(args.src).endsWith("/") ? dest.replace(/\/$/, "") : dest.replace(/\/$/, "") + "/" + found.path.replace(/\/$/, "").split("/").pop();
    let changed = false;
    const go = (path, to) => {
      const one = from.files.get(ROOT, path);
      if (one.type === "d") {
        if (!files.has(to)) {
          changed = true;
          run.change(() => must(run, "mkdir -p " + quote(to)));
          if (args.directory_mode) own(run, to, { mode: args.directory_mode });
        }
        for (const name of one.kids.keys()) go(path.replace(/\/$/, "") + "/" + name, to + "/" + name);
      } else if (run.check && !files.has(to.split("/").slice(0, -1).join("/"))) changed = true;
      else if (place(run, to, get(path), args, one).changed) changed = true;
    };
    go(found.path.replace(/\/$/, "") || "/", base);
    return { changed, dest, src: found.path };
  }

  function template(run, args) {
    const found = source(run, args.src, "templates");
    if (!found.path || !run.control.m.files.has(found.path)) throw noSource(args.src, found.looked);
    let data = run.control.m.files.read(run.control.who, found.path);
    if (/^\$ANSIBLE_VAULT;/.test(data)) data = run.decrypt(data, found.path);
    let out;
    try {
      out = run.render(data, { ansible_managed: "Ansible managed", template_path: found.path });
    } catch (error) {
      if (!(error instanceof RHEL.JinjaError)) throw error;
      const said = error.undefined ? "AnsibleUndefinedVariable: " + error.message + ". " + error.message : "AnsibleError: " + error.message;
      throw new Broken(said, { exception: (error.undefined ? "ansible.errors.AnsibleUndefinedVariable: " : "ansible.errors.AnsibleError: ") + error.message + (error.undefined ? ". " + error.message : "") });
    }
    // The last new line of the file is kept.
    if (data.endsWith("\n") && !out.endsWith("\n") && /\}\}\n$/.test(data)) out += "\n";
    const dest = String(args.dest);
    return place(run, dest.endsWith("/") || run.m.files.has(dest, "d") ? dest.replace(/\/$/, "") + "/" + found.path.split("/").pop() : dest, out, args);
  }

  function file(run, args) {
    const { files } = run.m;
    const path = String(args.path).replace(/(.)\/$/, "$1");
    // A link is looked at as a link, even when it goes nowhere, unless the task is about what it leads to.
    let node = null;
    try { node = files.get(ROOT, path, !/^(?:link|hard|absent)$/.test(args.state || "")); } catch (error) { node = null; }
    const there = Boolean(node);
    const state = args.state || (there ? { d: "directory", l: "link" }[node.type] || "file" : args.recurse ? "directory" : "file");
    const done = (changed) => ({ changed, ...(state === "touch" ? { dest: path } : { path }), ...about(run, path) });
    if (state === "absent") {
      if (there) run.change(() => must(run, "rm -rf " + quote(path), (out) => "rmtree failed: [Errno 13] " + out.err.trim()));
      return { changed: there, path, state: "absent" };
    }
    if (state === "directory") {
      if (there && files.get(ROOT, path).type !== "d") throw new Broken(path + " already exists as a file", { path });
      if (!there) run.change(() => must(run, "mkdir -p " + quote(path), () => "There was an issue creating " + path + " as requested: [Errno 13] Permission denied: b'" + path + "'", { path }));
      let changed = !there;
      if (own(run, path, args)) changed = true;
      if (args.recurse && files.has(path)) files.walk(ROOT, path, (at) => { if (at !== path && own(run, at, args)) changed = true; });
      return done(changed);
    }
    if (state === "link" || state === "hard") {
      if (!args.src) throw new Broken("src is required for creating new " + (state === "hard" ? "hardlinks" : "symlinks"), { path });
      if (state === "link" && there && node.type === "l" && node.target === args.src) return { changed: false, dest: path, src: args.src, ...about(run, path) };
      if (state === "link" && !args.force && !run.exists(String(args.src)[0] === "/" ? args.src : path.split("/").slice(0, -1).join("/") + "/" + args.src)) throw new Broken("src file does not exist, use \"force=yes\" if you really want to create the link: " + (String(args.src)[0] === "/" ? args.src : path.split("/").slice(0, -1).join("/") + "/" + args.src), { path, src: args.src });
      if (state === "hard" && there && files.has(args.src) && files.get(ROOT, args.src) === node) return { changed: false, dest: path, src: args.src, ...about(run, path) };
      if (there && node.type !== "l" && !args.force) throw new Broken("refusing to convert from " + (node.type === "d" ? "directory" : "file") + " to symlink for " + path, { path });
      run.change(() => must(run, "ln " + (state === "link" ? "-sfn " : "-f ") + quote(args.src) + " " + quote(path)));
      return { changed: true, dest: path, src: args.src, ...about(run, path) };
    }
    if (state === "touch") {
      const dir = path.split("/").slice(0, -1).join("/") || "/";
      if (!files.has(dir)) throw new Broken("Error, could not touch target: [Errno 2] No such file or directory: b'" + path + "'", { path });
      const keep = there && args.modification_time === "preserve" && args.access_time === "preserve";
      if (!keep) run.change(() => must(run, "touch " + quote(path)));
      return done(own(run, path, args) || !keep);
    }
    if (!there) throw new Broken("file (" + path + ") is absent, cannot continue", { path, state: "absent" });
    return done(own(run, path, args));
  }

  function lineinfile(run, args) {
    const path = String(args.path);
    const { files } = run.m;
    const there = files.has(path);
    if (files.has(path, "d")) throw new Broken("Path " + path + " is a directory !", { rc: 256 });
    if (!there && args.state === "absent") return { changed: false, msg: "file not present" };
    if (!there && !args.create) throw new Broken("Destination " + path + " does not exist !", { rc: 257 });
    if (args.state !== "absent" && args.line === undefined) throw new Broken("line is required with state=present");
    if (args.backrefs && !args.regexp) throw new Broken("regexp is required with backrefs=true");
    const before = there ? text(run, path) : "";
    const list = lines(before);
    const find = args.regexp !== undefined ? RHEL.pyRegex(String(args.regexp)) : null;
    const line = args.line === undefined ? "" : String(args.line);
    const hit = (one) => (find ? find.test(one) : args.search_string ? one.includes(args.search_string) : one === line);
    let msg = "";
    if (args.state === "absent") {
      const kept = list.filter((one) => !hit(one));
      const gone = list.length - kept.length;
      if (gone) {
        showDiff(run, path, before, kept.map((one) => one + "\n").join(""));
        put(run, path, kept.map((one) => one + "\n").join(""));
      }
      return { backup: "", changed: gone > 0, found: gone, msg: gone ? gone + " line(s) removed" : "" };
    }
    let where = -1;
    list.forEach((one, i) => { if (hit(one) && !(args.firstmatch && where >= 0)) where = i; });
    let next = [...list];
    if (where >= 0) {
      const put_ = args.backrefs ? list[where].replace(find, RHEL.pySwap(line)) : line;
      if (list[where] !== put_) {
        next[where] = put_;
        msg = "line replaced";
      }
    } else if (!args.backrefs && !list.includes(line)) {
      const near = args.insertbefore ?? args.insertafter ?? "EOF";
      if (near === "BOF") next.unshift(line);
      else if (near === "EOF") next.push(line);
      else {
        const test = RHEL.pyRegex(String(near));
        let at = -1;
        list.forEach((one, i) => { if (test.test(one) && !(args.firstmatch && at >= 0)) at = i; });
        if (at < 0) next.push(line);
        else next.splice(args.insertbefore ? at : at + 1, 0, line);
      }
      msg = "line added";
    }
    const after = next.map((one) => one + "\n").join("");
    const result = { backup: "", changed: Boolean(msg), msg };
    if (msg) {
      validate(run, args, after);
      if (args.backup && there) result.backup = backup(run, path);
      showDiff(run, path, before, after);
      put(run, path, after);
    }
    if (own(run, path, args)) {
      result.changed = true;
      result.msg = msg ? msg + " and ownership, perms or SE linux context changed" : "ownership, perms or SE linux context changed";
    }
    return result;
  }

  function blockinfile(run, args) {
    const path = String(args.path);
    const { files } = run.m;
    const there = files.has(path);
    if (!there && !args.create) throw new Broken("Path " + path + " does not exist !", { rc: 257 });
    const marker = args.marker || "# {mark} ANSIBLE MANAGED BLOCK";
    const [begin, end] = [marker.replace("{mark}", args.marker_begin || "BEGIN"), marker.replace("{mark}", args.marker_end || "END")];
    const before = there ? text(run, path) : "";
    let list = lines(before);
    const [a, b] = [list.indexOf(begin), list.indexOf(end)];
    let at = -1;
    if (a >= 0 && b >= a) {
      list = [...list.slice(0, a), ...list.slice(b + 1)];
      at = a;
    }
    const block = String(args.block ?? "").replace(/\n$/, "");
    const gone = args.state === "absent" || !block;
    if (!gone) {
      if (at < 0) {
        const near = args.insertbefore ?? args.insertafter ?? "EOF";
        if (near === "BOF") at = 0;
        else if (near === "EOF") at = list.length;
        else {
          const test = RHEL.pyRegex(String(near));
          list.forEach((one, i) => { if (test.test(one)) at = i + (args.insertbefore ? 0 : 1); });
          if (at < 0) at = list.length;
        }
      }
      list.splice(at, 0, begin, ...block.split("\n"), end);
    }
    const after = list.map((one) => one + "\n").join("");
    let changed = after !== before;
    if (changed) {
      validate(run, args, after);
      if (args.backup && there) backup(run, path);
      showDiff(run, path, before, after);
      put(run, path, after);
    }
    if (own(run, path, args)) changed = true;
    return { changed, msg: !changed ? "" : gone ? "Block removed" : a >= 0 ? "Block updated" : "Block inserted" };
  }

  function replace(run, args) {
    const path = String(args.path);
    if (!run.exists(path)) throw new Broken("Path " + path + " does not exist !", { rc: 257 });
    const before = text(run, path);
    let count = 0;
    const find = RHEL.pyRegex(String(args.regexp), "gm");
    const after = before.replace(find, (...hit) => {
      count += 1;
      return hit[0].replace(RHEL.pyRegex(String(args.regexp), "m"), RHEL.pySwap(args.replace ?? ""));
    });
    if (after !== before) {
      validate(run, args, after);
      if (args.backup) backup(run, path);
      showDiff(run, path, before, after);
      put(run, path, after);
    }
    const changed = own(run, path, args) || after !== before;
    return { changed, msg: after !== before ? count + " replacements made" : "", rc: 0 };
  }

  function stat(run, args) {
    const path = String(args.path);
    const { m } = run;
    if (!run.exists(path) && !m.files.has(path)) return { changed: false, stat: { exists: false } };
    const node = m.files.get(ROOT, path, !args.follow);
    const can = (bits) => Boolean(m.files.may(run.who, node, bits));
    const bit = (n) => Boolean(node.mode & n);
    return { changed: false, stat: { atime: node.time / 1000, checksum: node.type === "f" ? HASH(node.data) : undefined, ctime: node.time / 1000, executable: can(1), exists: true, gid: node.gid, gr_name: m.groupName(node.gid), isblk: node.type === "b", isdir: node.type === "d", isgid: bit(0o2000), islnk: node.type === "l", isreg: node.type === "f", isuid: bit(0o4000), ...(node.type === "l" ? { lnk_source: node.target, lnk_target: node.target } : {}), mimetype: node.type === "d" ? "inode/directory" : "text/plain", mode: octal(node.mode), mtime: node.time / 1000, nlink: node.links || 1, path, pw_name: m.userName(node.uid), readable: can(4), rgrp: bit(0o040), roth: bit(0o004), rusr: bit(0o400), size: node.type === "d" ? 6 : node.bulk || (node.data || "").length, uid: node.uid, wgrp: bit(0o020), woth: bit(0o002), writeable: can(2), wusr: bit(0o200), xgrp: bit(0o010), xoth: bit(0o001), xusr: bit(0o100) } };
  }

  function find(run, args) {
    const kind = { any: "", directory: "d", file: "f", link: "l" }[args.file_type || "file"];
    const found = [];
    const skip = {};
    let seen = 0;
    for (const top of args.paths.map(String)) {
      if (!run.m.files.has(top, "d")) {
        skip[top] = "'" + top + "' is not a directory";
        continue;
      }
      run.m.files.walk(run.who, top, (at, node) => {
        if (at === top) return;
        const rest = at.slice(top.replace(/\/$/, "").length + 1);
        if (!args.recurse && rest.includes("/")) return;
        seen += 1;
        const name = at.split("/").pop();
        if (name[0] === "." && !args.hidden) return;
        const test = (one) => (args.use_regex ? RHEL.pyRegex("^(?:" + one + ")").test(name) : glob(one).test(name));
        if ((kind && node.type !== kind) || (args.patterns && args.patterns.length && !args.patterns.map(String).some(test)) || (args.excludes || []).some(test)) return;
        const bytes = node.bulk || (node.data || "").length;
        const wanted = /^(-?)(\d+)([bkmgt]?)$/i.exec(args.size || "");
        if (wanted && (wanted[1] ? bytes > Number(wanted[2]) * 1024 ** "bkmgt".indexOf(wanted[3].toLowerCase() || "b") : bytes < Number(wanted[2]) * 1024 ** "bkmgt".indexOf(wanted[3].toLowerCase() || "b"))) return;
        const age = /^(-?)(\d+)([smhdw]?)$/.exec(args.age || "");
        const old = (run.m.world.now - node.time) / 1000;
        if (age && (age[1] ? old > Number(age[2]) * { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[age[3] || "s"] : old < Number(age[2]) * { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[age[3] || "s"])) return;
        if (args.contains && !lines(node.data || "").some((line) => RHEL.pyRegex("^(?:" + args.contains + ")").test(line))) return;
        found.push({ path: at, ...stat(run, { path: at }).stat });
      });
    }
    return { changed: false, examined: seen, files: found.map((one) => { const { exists, executable, readable, writeable, ...rest } = one; void [exists, executable, readable, writeable]; return rest; }), matched: found.length, msg: "All paths examined", skipped_paths: skip };
  }

  function fetch(run, args) {
    const src = String(args.src);
    const local = run.control;
    if (!run.exists(src)) {
      if (args.fail_on_missing === false) return { changed: false, file: src, msg: "the remote file does not exist, not transferring, ignored" };
      throw new Broken("the remote file does not exist, not transferring, ignored".replace(", ignored", ""), { file: src });
    }
    if (run.m.files.has(src, "d")) throw new Broken("remote file is a directory, fetch cannot work on directories", { file: src });
    const data = text(run, src);
    let dest = String(args.dest);
    if (args.flat) dest = dest.endsWith("/") ? dest + src.split("/").pop() : dest;
    else dest = dest.replace(/\/$/, "") + "/" + run.host + src;
    if (dest[0] !== "/") dest = run.places[0] + "/" + dest;
    const there = local.m.files.has(dest);
    const changed = !there || local.m.files.text(dest) !== data;
    if (changed && !run.check) {
      RHEL.quiet(local.m, local.m.user(local.who.user), "mkdir -p " + quote(dest.split("/").slice(0, -1).join("/")));
      local.m.files.write(local.who, dest, data);
      const { archive, bulk } = run.m.files.get(ROOT, src);
      if (archive) Object.assign(local.m.files.get(ROOT, dest), { archive, bulk });
    }
    return { changed, checksum: HASH(data), dest, ...(changed ? { md5sum: HASH("5" + data).slice(0, 32), remote_checksum: HASH(data), remote_md5sum: null } : { file: src, md5sum: HASH("5" + data).slice(0, 32) }) };
  }

  function getUrl(run, args) {
    const url = String(args.url);
    let dest = String(args.dest);
    if (run.m.files.has(dest, "d") || dest.endsWith("/")) dest = dest.replace(/\/$/, "") + "/" + url.split("/").pop();
    if (run.exists(dest) && !args.force && !args.checksum) return { changed: own(run, dest, args), dest, elapsed: 0, msg: "File already exists", url, ...about(run, dest) };
    let page;
    try {
      page = RHEL.webPage(run.m, url);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      const why = { 6: "[Errno -2] Name or service not known", 7: "[Errno 111] Connection refused", 28: "timed out" }[error.status] || error.message;
      throw new Broken("Request failed: <urlopen error " + why + ">", { dest, elapsed: 0, url });
    }
    if (page.status !== 200) throw new Broken("Request failed", { dest, elapsed: 0, response: "HTTP Error " + page.status + ": " + page.name, status_code: page.status, url });
    const result = place(run, dest, page.body, args, page.node || {});
    return { ...result, elapsed: 0, msg: "OK (" + page.body.length + " bytes)", status_code: 200, url };
  }

  function uri(run, args) {
    let page;
    try {
      page = RHEL.webPage(run.m, String(args.url));
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      const why = { 6: "[Errno -2] Name or service not known", 7: "[Errno 111] Connection refused", 28: "timed out" }[error.status] || error.message;
      throw new Broken("Status code was -1 and not [200]: Request failed: <urlopen error " + why + ">", { elapsed: 0, redirected: false, status: -1, url: args.url });
    }
    const wanted = (args.status_code || [200]).map(Number);
    const result = { changed: false, connection: "close", content_length: String(page.body.length), content_type: page.type, cookies: {}, cookies_string: "", elapsed: 0, msg: page.status === 200 ? "OK (" + page.body.length + " bytes)" : "HTTP Error " + page.status + ": " + page.name, redirected: false, server: page.server, status: page.status, url: args.url };
    if (args.return_content) result.content = page.body;
    if (!wanted.includes(page.status)) throw new Broken("Status code was " + page.status + " and not " + RHEL.repr(wanted) + ": " + result.msg, { ...result, msg: undefined });
    if (args.dest) return { ...result, ...place(run, args.dest, page.body, args) };
    return result;
  }

  // ---------------------------------------------------------------- People

  function group(run, args) {
    const name = String(args.name);
    const there = run.m.group(name);
    const say = [(out) => out.err || out.out, { name }];
    if (args.state === "absent") {
      if (there) run.change(() => must(run, "groupdel " + quote(name), ...say));
      return { changed: Boolean(there), name, state: "absent" };
    }
    let changed = !there;
    if (!there) run.change(() => must(run, "groupadd " + (args.gid !== undefined ? "-g " + args.gid + " " : "") + (args.system ? "-r " : "") + quote(name), ...say));
    else if (args.gid !== undefined && there.gid !== args.gid) {
      changed = true;
      run.change(() => must(run, "groupmod -g " + args.gid + " " + quote(name), ...say));
    }
    return { changed, gid: (run.m.group(name) || { gid: args.gid }).gid, name, state: "present", system: Boolean(args.system) };
  }

  function user(run, args) {
    const name = String(args.name);
    const { m } = run;
    const there = m.user(name);
    const say = [(out) => out.err || out.out, { name }];
    if (args.state === "absent") {
      if (there) run.change(() => must(run, "userdel " + (args.remove ? "-r " : "") + (args.force ? "-f " : "") + quote(name), ...say));
      return { changed: Boolean(there), ...(there ? { force: Boolean(args.force), remove: Boolean(args.remove) } : {}), name, state: "absent" };
    }
    const primary = args.group === undefined || args.group === null ? null : m.group(String(args.group)) || (/^\d+$/.test(String(args.group)) ? [...m.groups].find((one) => one.gid === Number(args.group)) : null);
    if (args.group && !primary && !run.check) throw new Broken("Group " + args.group + " does not exist");
    const wanted = args.groups === undefined || args.groups === null ? null : many(args.groups).filter(Boolean);
    for (const one of wanted || []) if (!m.group(one) && !run.check) throw new Broken("Group " + one + " does not exist");
    const flags = [];
    if (args.uid !== undefined && (!there || there.uid !== args.uid)) flags.push("-u " + args.uid);
    if (primary && (!there || there.gid !== primary.gid)) flags.push("-g " + primary.name);
    if (args.comment !== undefined && (!there || there.comment !== args.comment)) flags.push("-c " + quote(args.comment));
    if (args.shell && (!there || there.shell !== args.shell)) flags.push("-s " + args.shell);
    if (args.home && (!there || there.home !== args.home)) flags.push("-d " + args.home + (there && args.move_home ? " -m" : ""));
    if (args.expires !== undefined) {
      const day = Number(args.expires) < 0 ? "" : new Date(Number(args.expires) * 1000).toISOString().slice(0, 10);
      const now = there ? RHEL.quiet(m, m.user("root"), "LC_ALL=C chage -l " + name + " | grep '^Account expires'").out.split(":")[1] : "";
      const same = there && (day ? Math.abs(Date.parse(now) - Date.parse(day)) < 864e5 : /never/.test(now));
      if (!same) flags.push("-e '" + day + "'");
    }
    if (wanted) {
      const now = there ? m.groupsOf(there).filter((gid) => gid !== there.gid).map((gid) => m.groupName(gid)) : [];
      if (!there ? wanted.length : args.append ? wanted.some((one) => !now.includes(one)) : [...now].sort().join() !== [...wanted].sort().join()) flags.push((there && args.append ? "-aG " : "-G ") + (wanted.join(",") || "''"));
    }
    const shadow = () => (m.files.text("/etc/shadow").split("\n").find((line) => line.startsWith(name + ":")) || "").split(":")[1] || "";
    if (args.password !== undefined && args.password !== null) {
      const hash = String(args.password);
      if (!/^\$|^[!*]/.test(hash)) run.warn("The input password appears not to have been hashed. The 'password' argument must be encrypted for this module to work properly.");
      if (there ? args.update_password !== "on_create" && shadow() !== hash : true) flags.push("-p " + quote(hash));
    }
    if (there && args.password_lock !== undefined && shadow().startsWith("!") !== args.password_lock) flags.push(args.password_lock ? "-L" : "-U");
    let changed = !there || flags.length > 0;
    if (!there) run.change(() => must(run, "useradd " + (args.create_home === false ? "-M " : "-m ") + (args.system ? "-r " : "") + flags.join(" ") + " " + quote(name), ...say));
    else if (flags.length) run.change(() => must(run, "usermod " + flags.join(" ") + " " + quote(name), ...say));
    for (const [key, flag] of [["password_expire_max", "-M"], ["password_expire_min", "-m"], ["password_expire_warn", "-W"]]) {
      if (args[key] === undefined || !m.user(name)) continue;
      const field = { "-m": 3, "-M": 4, "-W": 5 }[flag];
      const now = (m.files.text("/etc/shadow").split("\n").find((line) => line.startsWith(name + ":")) || "").split(":")[field];
      if (Number(now) !== args[key]) {
        changed = true;
        run.change(() => must(run, "chage " + flag + " " + args[key] + " " + quote(name)));
      }
    }
    const now = m.user(name) || { uid: args.uid || 1001, gid: args.uid || 1001, home: "/home/" + name, shell: "/bin/bash", comment: "" };
    const result = { ...(there ? { append: Boolean(args.append) } : {}), changed, comment: now.comment || "", ...(there ? {} : { create_home: args.create_home !== false }), group: now.gid, ...(wanted ? { groups: wanted.join(",") } : {}), home: now.home, ...(there ? { move_home: Boolean(args.move_home) } : {}), name, shell: now.shell, state: "present", ...(there ? {} : { system: Boolean(args.system) }), uid: now.uid };
    if (args.generate_ssh_key && m.user(name)) {
      const kind = args.ssh_key_type || "rsa";
      const path = args.ssh_key_file ? (String(args.ssh_key_file)[0] === "/" ? args.ssh_key_file : now.home + "/" + args.ssh_key_file) : now.home + "/.ssh/id_" + kind;
      if (!m.files.has(path)) {
        result.changed = true;
        run.change(() => { const done = RHEL.quiet(m, now, "ssh-keygen -q -t " + kind + " -N '' -C " + quote(args.ssh_key_comment || "ansible-generated on " + m.hostname) + " -f " + path); if (done.status) throw new Broken(done.err.trim()); });
      }
      if (m.files.has(path + ".pub")) Object.assign(result, { ssh_key_file: path, ssh_public_key: m.files.text(path + ".pub").trim(), ssh_fingerprint: RHEL.quiet(m, now, "ssh-keygen -lf " + path).out.trim() });
    }
    return result;
  }

  function authorizedKey(run, args) {
    const { m } = run;
    const who = m.user(String(args.user));
    if (!who) throw new Broken("Failed to lookup user " + args.user + ": \"getpwnam(): name not found: '" + args.user + "'\"");
    const keys = String(args.key).split("\n").map((line) => line.trim()).filter((line) => line && line[0] !== "#");
    for (const key of keys) if (!/(?:^|\s)(?:ssh-(?:rsa|ed25519)|ecdsa-\S+)\s+\S{20,}/.test(key)) throw new Broken("invalid key specified: " + key);
    const path = args.path || who.home + "/.ssh/authorized_keys";
    const now = lines(m.files.text(path));
    const body = (line) => (/(?:ssh-\S+|ecdsa-\S+)\s+(\S+)/.exec(line) || [])[1];
    const full = keys.map((key) => (args.key_options ? args.key_options + " " : "") + key + (args.comment ? "" : ""));
    let next;
    if (args.state === "absent") next = now.filter((line) => !keys.some((key) => body(key) === body(line)));
    else {
      next = args.exclusive ? [] : now.filter((line) => !full.some((key) => body(key) === body(line) && key !== line));
      for (const key of full) if (!next.includes(key)) next.push(key);
    }
    const changed = next.join("\n") !== now.join("\n");
    if (changed) run.change(() => {
      const dir = path.split("/").slice(0, -1).join("/");
      if (args.manage_dir !== false && !m.files.has(dir)) must(run, "install -d -m 700 -o " + who.uid + " -g " + who.gid + " " + quote(dir));
      m.files.write(run.who, path, next.map((line) => line + "\n").join(""));
      must(run, "chown " + who.uid + ":" + who.gid + " " + quote(path) + "; chmod 600 " + quote(path));
    });
    return { changed, comment: null, exclusive: Boolean(args.exclusive), follow: false, gid: who.gid, group: m.groupName(who.gid), key: args.key, key_options: args.key_options || null, keyfile: path, manage_dir: args.manage_dir !== false, mode: "0600", owner: who.name, path: args.path || null, size: next.join("\n").length + 1, state: "file", uid: who.uid, user: args.user, validate_certs: true };
  }

  // ---------------------------------------------------------------- Software

  function dnf(run, args) {
    const { m } = run;
    if (run.who.uid) throw new Broken("This command has to be run under the root user.", { results: [] });
    if (args.list) return { changed: false, msg: "", results: [...m.installed.keys()].filter((name) => args.list === "installed" || name === args.list).map((name) => ({ name, state: "installed" })) };
    const names = many(args.name).filter(Boolean);
    const state = { installed: "present", removed: "absent" }[args.state] || args.state || "present";
    if (!names.length) {
      if (args.update_cache) return { changed: false, msg: "Cache updated", rc: 0, results: [] };
      if (!args.autoremove) return { changed: false, msg: "Nothing to do", rc: 0, results: [] };
    }
    const flags = (args.enablerepo || []).map((one) => " --enablerepo=" + one).join("") + (args.disablerepo || []).map((one) => " --disablerepo=" + one).join("") + (args.disable_gpg_check ? " --nogpgcheck" : "");
    const list = () => new Map([...m.installed].map(([name, pkg]) => [name, RHEL.quiet(m, m.user("root"), "rpm -q " + name).out.trim() || String(pkg)]));
    const before = list();
    const verb = state === "absent" ? "remove" : state === "latest" ? (names.includes("*") ? "upgrade" : "install") : "install";
    const every = names.map((name) => name.replace(/^@/, "@"));
    if (state !== "absent" && !names.includes("*")) {
      const missing = every.filter((name) => name[0] !== "@" && !/^https?:|^\//.test(name) && !before.has(name) && RHEL.quiet(m, m.user("root"), "dnf -q list" + flags + " " + quote(name)).status);
      const groups = every.filter((name) => name[0] === "@");
      if (groups.length) m.world.note("The simulator doesn't have package groups, so it can't install " + groups.join(" or ") + ".");
      const repos = RHEL.quiet(m, m.user("root"), "dnf -q makecache" + flags);
      if (repos.status) throw new Broken(repos.err.trim().split("\n")[0].replace(/^Error: /, ""), { rc: 1, results: [] });
      if (missing.length) throw new Broken("Failed to install some of the specified packages", { failures: missing.map((name) => "No package " + name + " available."), rc: 1, results: [] });
    }
    const todo = state === "present" ? every.filter((name) => !before.has(name)) : state === "absent" ? every.filter((name) => before.has(name)) : every;
    if (!todo.length) return { changed: false, msg: "Nothing to do", rc: 0, results: [] };
    if (run.check) return { changed: state !== "latest" || todo.some((name) => !before.has(name)), msg: "Check mode: No changes made, but would have if not in check mode", rc: 0, results: todo.map((name) => (state === "absent" ? "Removed: " : "Installed: ") + name) };
    const done = RHEL.quiet(m, m.user("root"), "dnf -y" + flags + " " + verb + " " + (names.includes("*") ? "" : todo.map(quote).join(" ")));
    if (done.status) {
      const said = done.err.trim() || done.out.trim().split("\n").pop();
      throw new Broken(/GPG|key/i.test(said) ? "Failed to validate GPG signature for " + todo[0] + ": " + said.split("\n")[0] : said.replace(/^Error: /, ""), { rc: 1, results: [] });
    }
    const after = list();
    const results = [...[...after].filter(([name, one]) => before.get(name) !== one).map(([, one]) => "Installed: " + one), ...[...before].filter(([name, one]) => after.get(name) !== one).map(([, one]) => "Removed: " + one)];
    return { changed: results.length > 0, msg: results.length ? "" : "Nothing to do", rc: 0, results };
  }

  function yumRepository(run, args) {
    const path = (args.reposdir || "/etc/yum.repos.d") + "/" + (args.file || args.name) + ".repo";
    const name = String(args.name);
    const before = run.m.files.text(path);
    const sections = before.split(/^(?=\[)/m).filter((one) => one.trim());
    const at = sections.findIndex((one) => one.startsWith("[" + name + "]"));
    let next = [...sections];
    if (args.state === "absent") {
      if (at >= 0) next.splice(at, 1);
    } else {
      if (!args.baseurl && !args.metalink && !args.mirrorlist) throw new Broken("Parameter 'baseurl', 'metalink' or 'mirrorlist' is required.");
      if (!args.description) throw new Broken("Parameter 'description' is required.");
      const keys = ["async", "baseurl", "cost", "enabled", "exclude", "gpgcheck", "gpgkey", "includepkgs", "metadata_expire", "metalink", "mirrorlist", "module_hotfixes", "priority", "proxy", "repo_gpgcheck", "skip_if_unavailable", "sslverify"].filter((key) => args[key] !== undefined);
      const show = (value) => (typeof value === "boolean" ? (value ? "1" : "0") : Array.isArray(value) ? value.join("\n\t") : String(value));
      const body = "[" + name + "]\n" + [...keys.map((key) => [key, show(args[key])]), ["name", args.description]].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, value]) => key + " = " + value + "\n").join("") + "\n";
      if (at >= 0) next[at] = body;
      else next.push(body);
    }
    const after = next.join("");
    let changed = after !== before;
    if (changed) {
      showDiff(run, path, before, after);
      if (after) put(run, path, after);
      else run.change(() => must(run, "rm -f " + quote(path)));
    }
    if (after && own(run, path, args)) changed = true;
    return { changed, repo: name, state: args.state || "present" };
  }

  function rpmKey(run, args) {
    if (args.state === "absent") {
      const has = RHEL.quiet(run.m, run.m.user("root"), "rpm -q gpg-pubkey").out.trim();
      return { changed: Boolean(has) && Boolean(run.change(() => must(run, "rpm -e --allmatches gpg-pubkey"))) };
    }
    const count = () => RHEL.quiet(run.m, run.m.user("root"), "rpm -qa 'gpg-pubkey*'").out;
    const before = count();
    const key = String(args.key);
    if (/^https?:/.test(key) && !RHEL.fetch(run.m, key)) throw new Broken("failed to fetch key at " + key + " , error was: Request failed: HTTP Error 404: Not Found");
    if (key[0] === "/" && !run.exists(key)) throw new Broken("Not a valid key " + key);
    if (run.check) return { changed: !before.includes("pubkey") };
    must(run, "rpm --import " + quote(key));
    return { changed: count() !== before };
  }

  function flatpakRemote(run, args) {
    const has = run.sh("flatpak remotes --columns=name").out.split("\n").map((one) => one.trim()).includes(String(args.name));
    if (args.state === "absent") {
      if (has) run.change(() => must(run, "flatpak remote-delete --force " + quote(args.name)));
      return { changed: has, rc: 0 };
    }
    if (!has) {
      if (!args.flatpakrepo_url) throw new Broken("state is present but any of the following are missing: flatpakrepo_url");
      run.change(() => must(run, "flatpak remote-add --if-not-exists " + quote(args.name) + " " + quote(args.flatpakrepo_url)));
    }
    return { changed: !has, rc: 0 };
  }
  function flatpak(run, args) {
    const have = () => run.sh("flatpak list --app --columns=application").out.split("\n").map((one) => one.trim());
    let changed = false;
    for (const name of args.name.map(String)) {
      const has = have().includes(name);
      if (args.state === "absent" ? has : !has) {
        changed = true;
        run.change(() => must(run, args.state === "absent" ? "flatpak uninstall -y " + quote(name) : "flatpak install -y " + quote(args.remote || "flathub") + " " + quote(name)));
      }
    }
    return { changed, rc: 0 };
  }

  // ---------------------------------------------------------------- Services and schedules

  function service(run, args) {
    const { m } = run;
    let changed = false;
    const result = {};
    if (args.daemon_reload) run.change(() => must(run, "systemctl daemon-reload"));
    if (!args.name) return { changed: false, name: null, status: {} };
    const name = String(args.name);
    const unit = /\.\w+$/.test(name) ? name : name + ".service";
    const known = RHEL.loadUnit(m, unit);
    const known_ = known && known.path;
    if (!known_ && !(args.masked === false)) {
      if (run.check) return { changed: true, name, ...(args.state ? { state: args.state } : {}) };
      throw new Broken("Could not find the requested service " + name + ": host");
    }
    if (args.masked !== undefined) {
      const now = RHEL.quiet(m, m.user("root"), "systemctl is-enabled " + quote(name)).out.trim() === "masked";
      if (now !== args.masked) {
        changed = true;
        run.change(() => must(run, "systemctl " + (args.masked ? "mask " : "unmask ") + quote(name)));
      }
    }
    if (args.enabled !== undefined) {
      result.enabled = args.enabled;
      const now = RHEL.quiet(m, m.user("root"), "systemctl is-enabled " + quote(name)).status === 0;
      if (now !== args.enabled) {
        changed = true;
        run.change(() => must(run, "systemctl " + (args.enabled ? "enable " : "disable ") + quote(name), (out) => "Unable to " + (args.enabled ? "enable" : "disable") + " service " + name + ": " + out.err.trim()));
      }
    }
    result.name = name;
    if (args.state) {
      const on = m.active(unit);
      const verb = { started: on ? "" : "start", stopped: on ? "stop" : "", restarted: "restart", reloaded: on ? "reload" : "start" }[args.state];
      result.state = args.state === "stopped" ? "stopped" : "started";
      if (verb) {
        changed = true;
        run.change(() => must(run, "systemctl " + verb + " " + quote(name), (out) => "Unable to " + verb + " service " + name + ": " + (out.err || out.out).trim()));
      }
    }
    return { changed, ...result, status: { ActiveState: m.active(unit) ? "active" : "inactive", Id: unit, LoadState: "loaded" } };
  }

  function cron(run, args) {
    const { m } = run;
    const name = String(args.name);
    const who = String(args.user || run.who.user);
    if (args.cron_file && !args.user && args.state !== "absent") throw new Broken("To use cron_file=... parameter you must specify user=... as well");
    if (!m.user(who)) throw new Broken("crontab: user `" + who + "' unknown");
    const path = args.cron_file ? (String(args.cron_file)[0] === "/" ? args.cron_file : "/etc/cron.d/" + args.cron_file) : "/var/spool/cron/" + who;
    const before = m.files.text(path);
    const list = lines(before);
    const mark = "#Ansible: " + name;
    const at = args.env ? list.findIndex((line) => line.startsWith(name + "=")) : list.indexOf(mark);
    const size = args.env ? 1 : 2;
    if (args.state === "absent") {
      if (at >= 0) list.splice(at, size);
    } else {
      if (args.job === undefined) throw new Broken("You must specify 'job' to install a new cron job or variable".replace("You must", "state is present but all of the following are missing: job; you must"));
      if (args.special_time && ["minute", "hour", "day", "month", "weekday"].some((key) => args[key] !== undefined)) throw new Broken("You must specify time and date fields or special time.");
      const when = args.special_time ? "@" + args.special_time : ["minute", "hour", "day", "month", "weekday"].map((key) => args[key] ?? "*").join(" ");
      const text_ = args.env ? [name + "=\"" + args.job + "\""] : [mark, (args.disabled ? "#" : "") + when + " " + (args.cron_file ? who + " " : "") + args.job];
      if (at >= 0) list.splice(at, size, ...text_);
      else if (args.env) list.unshift(...text_);
      else list.push(...text_);
    }
    const after = list.map((line) => line + "\n").join("");
    if (after !== before) {
      showDiff(run, path, before, after);
      run.change(() => {
        if (!after && args.cron_file) m.files.remove(ROOT, path);
        else {
          m.files.put(path, after, { mode: args.cron_file ? 0o644 : 0o600, uid: args.cron_file ? 0 : m.user(who).uid, gid: args.cron_file ? 0 : m.user(who).gid });
        }
      });
    }
    return { changed: after !== before, ...(args.cron_file ? { cron_file: args.cron_file } : {}), envs: list.filter((line) => /^\w+=/.test(line)).map((line) => line.split("=")[0]), jobs: list.filter((line) => line.startsWith("#Ansible: ")).map((line) => line.slice(10)) };
  }

  function at(run, args) {
    if (args.state === "absent") {
      const jobs = run.sh("for j in $(atq | cut -f1); do at -c $j | tail -1 | grep -qxF " + quote(args.command) + " && echo $j; done").out.trim().split("\n").filter(Boolean);
      if (jobs.length) run.change(() => must(run, "atrm " + jobs.join(" ")));
      return { changed: jobs.length > 0, state: "absent" };
    }
    if (!args.count || !args.units) throw new Broken("missing parameter(s) required by 'count': units");
    if (args.unique && run.sh("for j in $(atq | cut -f1); do at -c $j | tail -1; done | grep -qxF " + quote(args.command)).status === 0) return { changed: false, state: "present" };
    run.change(() => must(run, "echo " + quote(args.command) + " | at now + " + args.count + " " + args.units));
    return { changed: true, count: args.count, state: "present", units: args.units };
  }

  function reboot(run) {
    if (run.local) throw new Broken("Running reboot with local connection would reboot the control node.", { elapsed: 0, rebooted: false });
    if (run.who.uid) throw new Broken("Reboot command failed. Error was: 'Failed to connect to bus: Permission denied'", { elapsed: 0, rebooted: false });
    if (run.check) return { changed: true, elapsed: 0, rebooted: true };
    run.m.world.now += 45000;
    run.m.halt();
    run.m.boot();
    if (!run.m.up || run.m.stuck) throw new Broken("Timed out waiting for last boot time check (timeout=600)", { elapsed: 601, rebooted: true });
    return { changed: true, elapsed: 41, rebooted: true };
  }

  // ---------------------------------------------------------------- Firewall and SELinux

  function firewalld(run, args) {
    const { m } = run;
    if (!m.has("firewalld")) throw new Broken("Python Module not found: firewalld and its python module are required for this module, version 0.2.11 or newer required (0.3.9 or newer for offline operations)");
    const on = m.active("firewalld");
    const permanent = args.permanent === true || (args.permanent === undefined && false);
    if (!on && !(args.offline && permanent)) throw new Broken("firewall is not currently running, unable to perform immediate actions without a running firewall daemon");
    if (run.who.uid) throw new Broken("ERROR: Exception caught: org.fedoraproject.slip.dbus.service.PolKit.NotAuthorizedException.org.fedoraproject.FirewallD1.config.info");
    const now = args.immediate === true || !permanent;
    const enable = args.state === "enabled" || args.state === "present";
    const whats = ["service", "port", "rich_rule", "source", "interface", "masquerade", "icmp_block", "forward", "target", "protocol", "port_forward"].filter((key) => args[key] !== undefined && args[key] !== null);
    if (whats.length > 1) throw new Broken("parameters are mutually exclusive: icmp_block|icmp_block_inversion|service|protocol|port|port_forward|rich_rule|interface|forward|masquerade|source|target");
    const [what] = whats;
    if ((args.state === "present" || args.state === "absent") && what && what !== "target") throw new Broken("absent and present state can only be used in zone level operations");
    const zone = args.zone ? " --zone=" + args.zone : "";
    const say = [];
    let changed = false;
    if (!what) {
      if (!permanent) throw new Broken("Zone operations must be permanent. Make sure you didn't set the 'permanent' flag to 'false' or the 'immediate' flag to 'true'.");
      const has = RHEL.savedZones(m).has(args.zone);
      if (has !== enable) {
        changed = true;
        run.change(() => must(run, "firewall-cmd --permanent --" + (enable ? "new" : "delete") + "-zone=" + args.zone));
      }
      return { changed, msg: changed ? (enable ? "Added zone " : "Removed zone ") + args.zone : "" };
    }
    const flag = { rich_rule: "rich-rule", icmp_block: "icmp-block", port_forward: "forward-port" }[what] || what;
    const value = what === "port_forward" ? (() => { const one = [args.port_forward].flat()[0]; return "port=" + one.port + ":proto=" + one.proto + ":toport=" + one.toport + (one.toaddr ? ":toaddr=" + one.toaddr : ""); })() : String(args[what]);
    if (what === "service" && !RHEL.savedServices(m).has(value)) throw new Broken("ERROR: Exception caught: org.fedoraproject.FirewallD1.Exception: INVALID_SERVICE: '" + value + "' not among existing services " + (permanent ? "Permanent" : "Non-permanent") + " operation, Services are defined by port/tcp relationship and named as they are in /etc/services (on most systems)");
    if (what === "port" && !value.includes("/")) throw new Broken("improper port format (missing protocol?)");
    for (const [mode, wanted] of [[" --permanent", permanent], ["", now && on]]) {
      if (!wanted) continue;
      const cmd = (on ? "firewall-cmd" : "firewall-offline-cmd") + mode + zone;
      if (what === "target") {
        if (run.sh(cmd + " --get-target").out.trim() !== value) {
          changed = true;
          run.change(() => must(run, cmd + " --set-target=" + quote(value)));
        }
        continue;
      }
      const plain = what === "masquerade" || what === "forward";
      const has = run.sh(cmd + " --query-" + flag + (plain ? "" : "=" + quote(value))).status === 0;
      const want = plain ? enable && yes(args[what]) : enable;
      if (has !== want) {
        changed = true;
        run.change(() => must(run, cmd + " --" + (want ? "add" : "remove") + "-" + flag + (plain ? "" : "=" + quote(value)), (out) => "ERROR: Exception caught: org.fedoraproject.FirewallD1.Exception: " + out.err.trim().replace(/^Error: /, "")));
      }
    }
    if (permanent && now) say.push("Permanent and Non-Permanent(immediate) operation");
    else say.push(permanent ? "Permanent operation" : "Non-permanent operation");
    if (changed) say.push("Changed " + what.replace("_", "-") + " " + value + " to " + args.state);
    return { changed, msg: say.join(", ") };
  }

  const noSelinux = (m) => { if (m.selinux === "disabled") throw new Broken("SELinux is disabled on this host."); };
  function selinux(run, args) {
    const { m } = run;
    const conf = m.files.text("/etc/selinux/config");
    const saved = (/^SELINUX=(\w+)/m.exec(conf) || [])[1];
    let changed = false;
    const msgs = [];
    let reboot_ = false;
    if (args.state !== "disabled" && !args.policy) throw new Broken("Policy is required if state is not 'disabled'");
    if (m.selinux !== args.state) {
      if (m.selinux === "disabled" || args.state === "disabled") {
        reboot_ = true;
        if (args.state === "disabled" && m.selinux === "enforcing") {
          changed = true;
          run.change(() => must(run, "setenforce 0"));
          msgs.push("SELinux state temporarily changed from 'enforcing' to 'permissive'. State change will take effect next reboot.");
        }
      } else {
        changed = true;
        run.change(() => must(run, "setenforce " + (args.state === "enforcing" ? 1 : 0)));
        msgs.push("SELinux state changed from '" + m.selinux + "' to '" + args.state + "'");
      }
    }
    if (saved !== args.state) {
      changed = true;
      put(run, "/etc/selinux/config", conf.replace(/^SELINUX=.*$/m, "SELINUX=" + args.state));
      msgs.push("Config SELinux state changed from '" + saved + "' to '" + args.state + "'");
    }
    return { changed, configfile: "/etc/selinux/config", msg: msgs.join(", "), policy: args.policy || "targeted", reboot_required: reboot_, state: args.state };
  }
  function seboolean(run, args) {
    noSelinux(run.m);
    const name = String(args.name);
    const now = run.sh("getsebool " + quote(name));
    if (now.status) throw new Broken("SELinux boolean " + name + " does not exist.");
    const live = /--> on/.test(now.out);
    const saved = /\(\s*\w+\s*,\s*on\)/.test(run.sh("semanage boolean -l | grep '^" + name + " '").out);
    const changed = live !== args.state || Boolean(args.persistent && saved !== args.state);
    if (changed) run.change(() => must(run, "setsebool " + (args.persistent ? "-P " : "") + name + " " + (args.state ? "on" : "off")));
    return { changed, name, persistent: Boolean(args.persistent), state: args.state };
  }
  const TYPES = { a: "all files", f: "regular file", d: "directory", c: "character device", b: "block device", s: "socket", l: "symbolic link", p: "named pipe" };
  function sefcontext(run, args) {
    noSelinux(run.m);
    const target = String(args.target);
    const own_ = run.sh("semanage fcontext -l -C").out.split("\n").find((line) => line.startsWith(target + " ") && line.includes(TYPES[args.ftype || "a"]));
    const now = own_ && (/:(\w+):s0/.exec(own_) || [])[1];
    const flag = args.ftype && args.ftype !== "a" ? "-f " + args.ftype + " " : "";
    if (args.state === "absent") {
      if (now) run.change(() => must(run, "semanage fcontext -d " + flag + quote(target)));
      return { changed: Boolean(now), ftype: args.ftype || "a", setype: args.setype || null, state: "absent", target };
    }
    if (!args.setype && !args.substitute) throw new Broken("state is present but any of the following are missing: setype, substitute");
    const changed = now !== args.setype;
    if (changed) run.change(() => must(run, "semanage fcontext " + (now ? "-m " : "-a ") + flag + "-t " + args.setype + " " + quote(target), (out) => out.err.trim().replace(/^ValueError: /, "ValueError: ")));
    return { changed, ftype: args.ftype || "a", setype: args.setype, state: "present", target };
  }
  function seport(run, args) {
    noSelinux(run.m);
    let changed = false;
    const ports = args.ports.map(String);
    for (const port of ports) {
      const rows = run.sh("semanage port -l").out.split("\n").filter((line) => new RegExp("\\s" + args.proto + "\\s").test(line) && line.split(new RegExp("\\s" + args.proto + "\\s+"))[1].split(/,\s*/).includes(port));
      const has = rows.some((line) => line.startsWith(args.setype + " "));
      if (args.state === "absent" ? has : !has) {
        changed = true;
        run.change(() => must(run, "semanage port " + (args.state === "absent" ? "-d" : rows.length ? "-m" : "-a") + " -t " + args.setype + " -p " + args.proto + " " + port));
      }
    }
    return { changed, ports, proto: args.proto, setype: args.setype, state: args.state || "present" };
  }

  // ---------------------------------------------------------------- Storage

  const bytesOf = (size) => { const hit = /^([\d.]+)\s*([bskmgtBSKMGT]?)/.exec(String(size)); const unit = (hit[2] || "m").toLowerCase(); return Number(hit[1]) * (unit === "b" ? 1 : unit === "s" ? 512 : 1024 ** " kmgt".indexOf(unit)); };
  function parted(run, args) {
    const device = String(args.device);
    if (run.sh("test -b " + quote(device)).status) throw new Broken("Error: Could not stat device " + device + " - No such file or directory.", { err: "Error: Could not stat device " + device + " - No such file or directory.\n", rc: 1 });
    const print = () => run.sh("parted -s -m " + quote(device) + " unit KiB print").out;
    const read = () => print().split("\n").filter((line) => /^\d+:/.test(line)).map((line) => { const [num, begin, end, size, fstype, name, flags] = line.replace(/;$/, "").split(":"); return { begin: parseFloat(begin), end: parseFloat(end), flags: flags ? flags.split(", ").filter(Boolean) : [], fstype: fstype || "", name: name || "", num: Number(num), size: parseFloat(size), unit: "kib" }; });
    const label = (/^\/dev\/[^:]+:[^:]*:[^:]*:[^:]*:[^:]*:([^:]*):/m.exec(print()) || [])[1] || "unknown";
    const show = (changed, script) => ({ changed, disk: { dev: device, logical_block: 512, model: "Virtio Block Device", physical_block: 512, table: label, unit: "kib" }, partitions: read(), script });
    const state = args.state || "info";
    if (state === "info") return show(false, "unit 'KiB' print");
    if (!args.number) throw new Broken("state is " + state + " but all of the following are missing: number");
    const there = read().find((one) => one.num === args.number);
    const want = args.label || "msdos";
    if (state === "absent") {
      if (there) run.change(() => must(run, "parted -s " + device + " rm " + args.number));
      return show(Boolean(there), there ? "rm " + args.number : "");
    }
    let changed = false;
    const steps = [];
    if (!there) {
      changed = true;
      if (label === "unknown" || (label !== want && !read().length)) steps.push("mklabel " + want);
      else if (label !== want) throw new Broken("The existing partition table is " + label + ", and it still has partitions. Parted won't replace it with " + want + ".");
      const kind = want === "gpt" ? quote(args.name || args.part_type || "primary") : args.part_type || "primary";
      steps.push("mkpart " + kind + " " + (args.fs_type ? args.fs_type + " " : "") + (args.part_start || "0%") + " " + (args.part_end || "100%"));
      run.change(() => must(run, "parted -s -a " + (args.align || "optimal") + " " + device + " " + steps.join(" "), (out) => out.err.trim() || out.out.trim()));
    }
    for (const flag of (args.flags || []).map(String)) {
      const now = (read().find((one) => one.num === args.number) || { flags: [] }).flags;
      if (!now.includes(flag)) {
        changed = true;
        steps.push("set " + args.number + " " + flag + " on");
        run.change(() => must(run, "parted -s " + device + " set " + args.number + " " + flag + " on"));
      }
    }
    run.change(() => run.sh("udevadm settle"));
    return show(changed, steps.join(" "));
  }

  function lvg(run, args) {
    const vg = String(args.vg);
    const has = run.sh("vgs " + quote(vg)).status === 0;
    if (args.state === "absent") {
      if (has) {
        if (!args.force && run.sh("lvs --noheadings " + quote(vg)).out.trim()) throw new Broken("Refuse to remove non-empty volume group " + vg + " without force=true");
        run.change(() => must(run, "vgremove -f " + quote(vg)));
      }
      return { changed: has };
    }
    const pvs = (args.pvs || []).map(String);
    if (!has && !pvs.length) throw new Broken("No physical volumes given.");
    for (const pv of pvs) if (run.sh("test -b " + quote(pv)).status) throw new Broken("Device " + pv + " not found.");
    if (!has) {
      const taken = pvs.find((pv) => { const now = run.sh("pvs --noheadings -o vg_name " + quote(pv)).out.trim(); return now && now !== vg; });
      if (taken) throw new Broken("Device " + taken + " is already in " + run.sh("pvs --noheadings -o vg_name " + quote(taken)).out.trim() + " volume group.");
      run.change(() => {
        for (const pv of pvs) if (run.sh("pvs " + quote(pv)).status) must(run, "pvcreate " + (args.force ? "-y -ff " : "") + quote(pv), (out) => "Creating physical volume '" + pv + "' failed", {});
        must(run, "vgcreate -s " + (args.pesize ? (/[a-z]$/i.test(args.pesize) ? args.pesize : args.pesize + "m") : "4m") + " " + quote(vg) + " " + pvs.map(quote).join(" "), (out) => "Creating volume group '" + vg + "' failed: " + out.err.trim(), {});
      });
      return { changed: true };
    }
    if (!pvs.length) return { changed: false };
    const now = run.sh("vgs --noheadings -o pv_name " + quote(vg)).out.trim().split(/\s+/);
    const more = pvs.filter((pv) => !now.includes(pv));
    const less = now.filter((pv) => pv && !pvs.includes(pv));
    if (more.length) run.change(() => {
      for (const pv of more) if (run.sh("pvs " + quote(pv)).status) must(run, "pvcreate " + quote(pv));
      must(run, "vgextend " + quote(vg) + " " + more.map(quote).join(" "));
    });
    if (less.length) run.change(() => must(run, "vgreduce " + quote(vg) + " " + less.map(quote).join(" "), (out) => "Unable to reduce " + vg + " by " + less.join(" ") + ".: " + out.err.trim()));
    return { changed: more.length + less.length > 0 };
  }

  function lvol(run, args) {
    const [vg, lv] = [String(args.vg), args.lv === undefined ? "" : String(args.lv)];
    if (run.sh("vgs " + quote(vg)).status) {
      if (args.state === "absent") return { changed: false, stdout: "Volume group " + vg + " does not exist." };
      throw new Broken("Volume group " + vg + " does not exist.", { rc: 5, err: "  Volume group \"" + vg + "\" not found\n  Cannot process volume group " + vg + "\n" });
    }
    const [free, extent, total] = run.sh("vgs --noheadings --units b --nosuffix -o vg_free,vg_extent_size,vg_size " + quote(vg)).out.trim().split(/\s+/).map(Number);
    const row = () => run.sh("lvs --noheadings --units b --nosuffix -o lv_name,lv_size " + quote(vg)).out.split("\n").map((line) => line.trim().split(/\s+/)).find((one) => one[0] === lv);
    const now = row();
    const show = () => ({ lv, size: ((row() || [0, 0])[1] || 0) / 1024 ** 2, vg });
    if (args.state === "absent") {
      if (now && !args.force) throw new Broken("Sorry, no removal of logical volume " + lv + " without force=true.");
      if (now) run.change(() => must(run, "lvremove -f " + quote(vg + "/" + lv), (out) => "Failed to remove logical volume " + lv + ": " + out.err.trim()));
      return { changed: Boolean(now) };
    }
    const size = args.size === undefined ? "" : String(args.size);
    const percent = /^\+?(\d+)%(VG|PVS|FREE|ORIGIN)$/i.exec(size);
    if (!now) {
      if (!size) throw new Broken("No size given.");
      if (percent) {
        run.change(() => must(run, "lvcreate -y -l " + size + " -n " + quote(lv) + " " + quote(vg), (out) => "Creating logical volume '" + lv + "' failed: " + out.err.trim()));
      } else run.change(() => must(run, "lvcreate -y -L " + (/[a-z]$/i.test(size) ? size : size + "m") + " -n " + quote(lv) + " " + quote(vg), (out) => "Creating logical volume '" + lv + "' failed"  + (out.err ? "" : "")));
      return { changed: true, ...show() };
    }
    if (!size) return { changed: false, ...show() };
    const have = Number(now[1]);
    let want = percent ? Math.floor(({ VG: total, FREE: free + (size[0] === "+" ? 0 : 0) }[percent[2].toUpperCase()] || total) * Number(percent[1]) / 100 / extent) * extent : Math.ceil(bytesOf(size.replace(/^\+/, "")) / extent) * extent;
    if (size[0] === "+") want += have;
    else if (percent && percent[2].toUpperCase() === "FREE") want = have;
    if (want === have) return { changed: false, ...show() };
    if (want < have) {
      if (args.shrink === false) return { changed: false, ...show() };
      if (!args.force) throw new Broken("Sorry, no shrinking of " + lv + " without force=true.");
    }
    if (want - have > free) throw new Broken("Logical Volume " + lv + " could not be extended. Not enough free space left (" + (want - have) / 1024 ** 2 + "m required / " + free / 1024 ** 2 + "m available)");
    run.change(() => must(run, (want > have ? "lvextend " : "lvreduce -f ") + (args.resizefs ? "-r " : "") + "-L " + want + "b " + quote("/dev/" + vg + "/" + lv), (out) => "Unable to resize " + lv + " to " + size + ": " + out.err.trim()));
    return { changed: true, ...show() };
  }

  function filesystem(run, args) {
    const dev = String(args.dev);
    if (run.sh("test -b " + quote(dev)).status) throw new Broken("Device " + dev + " not found.");
    const now = run.sh("blkid -o value -s TYPE " + quote(dev)).out.trim();
    if (args.state === "absent") {
      if (now) run.change(() => must(run, "wipefs -a " + quote(dev)));
      return { changed: Boolean(now) };
    }
    if (!args.fstype) throw new Broken("state is present but all of the following are missing: fstype");
    const same = now === args.fstype || (args.fstype === "lvm" && now === "LVM2_member");
    if (same && args.resizefs) {
      const before = run.sh("lsblk -bno FSSIZE " + quote(dev)).out;
      run.change(() => run.sh(args.fstype === "xfs" ? "xfs_growfs " + quote(dev) : "resize2fs " + quote(dev)));
      return { changed: run.sh("lsblk -bno FSSIZE " + quote(dev)).out !== before };
    }
    if (same && !args.force) return { changed: false };
    if (now && !args.force) throw new Broken("'" + dev + "' is already used as " + now + ", use force=true to overwrite");
    run.change(() => must(run, args.fstype === "swap" ? "mkswap " + quote(dev) : args.fstype === "lvm" ? "pvcreate " + quote(dev) : "mkfs." + args.fstype + " " + (args.fstype === "xfs" && args.force ? "-f " : "") + (args.opts ? args.opts + " " : "") + quote(dev)));
    return { changed: true };
  }

  function mount(run, args) {
    const { m } = run;
    const path = String(args.path);
    const fstab = args.fstab || "/etc/fstab";
    const { state } = args;
    if (/^(?:mounted|present|ephemeral)$/.test(state)) for (const key of ["src", "fstype"]) if (!args[key]) throw new Broken("state is " + state + " but all of the following are missing: " + (args.src ? "fstype" : args.fstype ? "src" : "fstype, src"));
    const opts = args.opts || "defaults";
    const line = [args.src, path, args.fstype, opts, args.dump ?? 0, args.passno ?? 0].map(String).join(" ");
    const before = m.files.text(fstab);
    const swap = args.fstype === "swap";
    const at_ = (one) => { const words = one.trim().split(/\s+/); return one.trim()[0] !== "#" && words[1] === path && (!swap || words[0] === args.src); };
    let list = lines(before);
    let changed = false;
    if (/^(?:absent|absent_from_fstab)$/.test(state)) list = list.filter((one) => !at_(one));
    else if (/^(?:mounted|present)$/.test(state)) {
      const i = list.findIndex(at_);
      if (i >= 0) {
        if (list[i].trim().split(/\s+/).join(" ") !== line) list[i] = line;
      } else list.push(line);
    }
    const after = list.map((one) => one + "\n").join("");
    if (after !== before) {
      changed = true;
      if (args.backup) backup(run, fstab);
      showDiff(run, fstab, before, after);
      put(run, fstab, after);
      run.change(() => run.sh("systemctl daemon-reload"));
    }
    const on = run.sh("mountpoint -q " + quote(path)).status === 0;
    if (state === "mounted" || state === "ephemeral") {
      if (!m.files.has(path)) {
        changed = true;
        run.change(() => must(run, "mkdir -p " + quote(path)));
      }
      if (!on || changed) {
        changed = true;
        run.change(() => must(run, on ? "mount -o remount " + quote(path) : state === "ephemeral" ? "mount -t " + args.fstype + " -o " + opts + " " + quote(args.src) + " " + quote(path) : "mount " + quote(path), (out) => "Error mounting " + path + ": " + out.err.trim() + "\n"));
      }
    } else if (state === "remounted") {
      changed = true;
      run.change(() => must(run, "mount -o remount " + quote(path)));
    } else if (/^(?:absent|unmounted)$/.test(state)) {
      if (on) {
        changed = true;
        run.change(() => must(run, "umount " + quote(path), (out) => "Error unmounting " + path + ": " + out.err.trim() + "\n"));
      }
      if (state === "absent" && m.files.has(path)) {
        changed = true;
        run.change(() => must(run, "rmdir " + quote(path), (out) => "Error rmdir " + path + ": " + out.err.trim()));
      }
    }
    return { backup_file: "", boot: "yes", changed, dump: String(args.dump ?? 0), fstab, fstype: args.fstype || null, name: path, opts, passno: String(args.passno ?? 0), src: args.src || null };
  }

  // ---------------------------------------------------------------- Archives

  function archive(run, args) {
    const paths = args.path.map(String).flatMap((one) => (/[*?[]/.test(one) ? run.who.glob ? run.sh("ls -d " + one).out.trim().split("\n").filter(Boolean) : [one] : [one]));
    const have = paths.filter((one) => run.exists(one));
    if (!have.length) return { archived: [], arcroot: "", changed: false, dest: args.dest || null, dest_state: "absent", expanded_paths: paths, missing: paths, state: "absent" };
    const format = args.format || "gz";
    const single = have.length === 1 && run.m.files.has(have[0], "f") && !args.force_archive;
    const dest = args.dest || (have.length === 1 ? have[0] + "." + (single ? format : { gz: "tar.gz", bz2: "tar.bz2", xz: "tar.xz", tar: "tar", zip: "zip" }[format]) : "");
    if (!dest) throw new Broken("Error, must specify \"dest\" when archiving multiple files or trees");
    if (format === "zip" || format === "xz") {
      run.m.world.note("The simulator's archive module makes tar, gz and bz2 archives.");
      throw new Broken("Unsupported in the simulator: format=" + format);
    }
    const dir = have[0].replace(/\/$/, "").split("/").slice(0, -1).join("/") || "/";
    const inside = have.length === 1 && run.m.files.has(have[0], "d") && have[0].endsWith("/");
    const list = () => run.sh("tar -tf " + quote(dest)).out;
    const mark = () => (run.exists(dest) ? run.m.files.get(ROOT, dest).archive : null);
    const before = mark();
    const wanted = have.map((one) => { const node = run.m.files.get(ROOT, one); return one + (node.type === "f" ? HASH(node.data) : run.sh("find " + quote(one) + " -type f -exec sha1sum {} +").out); }).join("\n");
    const changed = !before || before.made !== wanted;
    if (changed) run.change(() => {
      if (single) must(run, { gz: "gzip", bz2: "bzip2", tar: "tar -cf -" }[format] + " -c " + quote(have[0]) + " > " + quote(dest));
      else must(run, "tar " + { gz: "-czf", bz2: "-cjf", tar: "-cf" }[format] + " " + quote(dest) + " -C " + quote(inside ? have[0] : dir) + " " + (inside ? "." : have.map((one) => quote(one.replace(/\/$/, "").slice(dir === "/" ? 1 : dir.length + 1))).join(" ")));
      run.m.files.get(ROOT, dest).archive.made = wanted;
      if (args.remove) must(run, "rm -rf " + have.map(quote).join(" "));
    });
    void list;
    return { archived: have, arcroot: dir + "/", changed: own(run, dest, args) || changed, dest, dest_state: single ? "compress" : "archive", expanded_paths: paths, missing: paths.filter((one) => !have.includes(one)), ...about(run, dest) };
  }

  function unarchive(run, args) {
    const dest = String(args.dest);
    const src = String(args.src);
    if (args.creates && run.exists(args.creates)) return { changed: false, msg: "skipped, since " + args.creates + " exists", skipped: true };
    if (!run.m.files.has(dest, "d")) throw new Broken("dest '" + dest + "' must be an existing dir");
    let node;
    if (args.remote_src) {
      node = /^https?:/.test(src) ? RHEL.fetchNode(run.m, src) : run.exists(src) ? run.m.files.get(ROOT, src) : null;
      if (!node) throw new Broken(/^https?:/.test(src) ? "Failure downloading " + src + ", HTTP Error 404: Not Found" : "Source '" + src + "' does not exist");
    } else {
      const found = source(run, src);
      if (!found.path || !run.control.m.files.has(found.path)) throw noSource(src, found.looked);
      node = run.control.m.files.get(ROOT, found.path);
    }
    if (!node.archive || !node.archive.entries) throw new Broken("Failed to find handler for \"" + src + "\". Make sure the required command to extract the file is installed.\nCommand \"/usr/bin/unzip\" could not handle archive: End-of-central-directory signature not found.\nCommand \"/usr/bin/gtar\" could not handle archive: Unable to list files in the archive: ");
    const temp = "/tmp/ansible_" + run.m.world.hex(6);
    run.m.files.put(temp, node.data, { mode: 0o644 });
    run.m.files.get(ROOT, temp).archive = node.archive;
    const names = run.sh("tar -tf " + temp).out.trim().split("\n");
    const same = names.every((name) => { const path = dest.replace(/\/$/, "") + "/" + name.replace(/\/$/, ""); const [, one] = node.archive.entries.find(([each]) => each === name) || []; return run.exists(path) && (!one || one.type !== "f" || run.m.files.text(path) === one.data); });
    let changed = !same;
    if (!same) run.change(() => must(run, "tar -xf " + temp + " -C " + quote(dest)));
    run.m.files.remove(ROOT, temp);
    for (const name of names) if (own(run, dest.replace(/\/$/, "") + "/" + name.replace(/\/$/, ""), { owner: args.owner, group: args.group, mode: args.mode })) changed = true;
    return { changed, dest, extract_results: { rc: 0 }, handler: "TgzArchive", src, ...about(run, dest) };
  }

  function synchronize(run, args) {
    const local = run.control;
    const pull = args.mode === "pull";
    const far = run.local ? "" : (run.remote ? run.remote + "@" : "") + run.address + ":";
    const near = (path) => (String(path)[0] === "/" || String(path)[0] === "~" ? String(path) : (source(run, path).path || run.places[0] + "/" + path) + (String(path).endsWith("/") && !String(source(run, path).path || "/").endsWith("/") ? "/" : ""));
    const [from, to] = pull ? [far + args.src, near(args.dest)] : [near(args.src), far + args.dest];
    const flags = "-v" + (args.archive === false ? "r" : "a") + (args.delete ? " --delete" : "") + (args.rsync_opts || []).map((one) => " " + quote(one)).join("");
    const done = RHEL.quiet(local.m, local.m.user(local.who.user), "rsync " + flags + (run.check ? " -n" : "") + " " + quote(from) + " " + quote(to));
    if (done.status) throw new Broken(done.err.trim(), { cmd: "rsync " + flags + " " + from + " " + to, rc: done.status });
    const list = done.out.split("\n\nsent")[0].split("\n").slice(1).filter(Boolean);
    return { changed: list.length > 0, cmd: "/usr/bin/rsync " + flags + " " + from + " " + to, msg: list.join("\n") + (list.length ? "\n" : ""), rc: 0, stdout_lines: list };
  }

  // ---------------------------------------------------------------- Facts and settings

  function facts(m) {
    const quiet = (text) => RHEL.quiet(m, m.user("root"), text).out;
    const release = Object.fromEntries(lines(m.files.text("/etc/os-release")).map((line) => [line.split("=")[0], line.slice(line.indexOf("=") + 1).replace(/^"|"$/g, "")]));
    const now = new Date(m.world.now);
    const iso = now.toISOString();
    const free = quiet("free -m").split("\n");
    const mem = (free[1] || "").trim().split(/\s+/).map(Number);
    const swapped = (free[2] || "").trim().split(/\s+/).map(Number);
    const nics = m.nics || [];
    const main = nics.find((nic) => nic.gateway) || nics.find((nic) => nic.con);
    const v4 = (nic) => nic.addresses.find((one) => RHEL.isV4(one.address));
    const out = {
      all_ipv4_addresses: m.addresses().filter(RHEL.isV4), all_ipv6_addresses: m.addresses().filter((ip) => !RHEL.isV4(ip)), architecture: "x86_64", bios_date: "04/01/2014", bios_version: "1.16.3-4.el10",
      date_time: { date: iso.slice(0, 10), day: iso.slice(8, 10), epoch: String(Math.floor(m.world.now / 1000)), hour: iso.slice(11, 13), iso8601: iso.slice(0, 19) + "Z", minute: iso.slice(14, 16), month: iso.slice(5, 7), second: iso.slice(17, 19), time: iso.slice(11, 19), tz: "UTC", weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][now.getUTCDay()], year: iso.slice(0, 4) },
      default_ipv4: main && v4(main) ? { address: v4(main).address, gateway: main.gateway, interface: main.name, macaddress: main.mac, netmask: v4(main).prefix === 24 ? "255.255.255.0" : "", prefix: String(v4(main).prefix), type: "ether" } : {}, devices: {},
      distribution: release.ID === "centos" ? "CentOS" : "RedHat", distribution_file_path: "/etc/redhat-release", distribution_major_version: (release.VERSION_ID || "10.3").split(".")[0], distribution_release: "Coughlan", distribution_version: release.VERSION_ID || "10.3", dns: { nameservers: [...m.files.text("/etc/resolv.conf").matchAll(/^nameserver\s+(\S+)/gm)].map((hit) => hit[1]), search: ((/^search\s+(.*)$/m.exec(m.files.text("/etc/resolv.conf")) || [])[1] || "").split(/\s+/).filter(Boolean) },
      domain: m.hostname.split(".").slice(1).join("."), env: { HOME: "/root", LANG: "en_US.UTF-8" }, fqdn: m.hostname, hostname: m.short, interfaces: ["lo", ...nics.map((nic) => nic.name)], kernel: "6.12.0-295.el10.x86_64", lvm: { lvs: {}, pvs: {}, vgs: {} }, machine: "x86_64", memfree_mb: mem[3] || 0, memory_mb: { real: { free: mem[3], total: mem[1], used: mem[2] }, swap: { free: swapped[3] || 0, total: swapped[1] || 0, used: swapped[2] || 0 } }, memtotal_mb: mem[1] || 0, mounts: [], nodename: m.hostname, os_family: "RedHat", pkg_mgr: "dnf", processor_cores: 1, processor_count: 2, processor_nproc: 2, processor_vcpus: 2, product_name: "KVM", python_version: "3.12.16", selinux: m.selinux === "disabled" ? { status: "disabled" } : { config_mode: (/^SELINUX=(\w+)/m.exec(m.files.text("/etc/selinux/config")) || [])[1], mode: m.selinux, policyvers: 33, status: "enabled", type: "targeted" }, service_mgr: "systemd", swapfree_mb: swapped[3] || 0, swaptotal_mb: swapped[1] || 0, system: "Linux", system_vendor: "Red Hat", uptime_seconds: Math.floor((m.world.now - m.booted) / 1000), user_id: "root", virtualization_role: "guest", virtualization_type: "kvm",
    };
    for (const nic of nics) out[nic.name.replace(/-/g, "_")] = { active: Boolean(nic.up), device: nic.name, ipv4: nic.con && v4(nic) ? { address: v4(nic).address, netmask: "255.255.255.0", prefix: String(v4(nic).prefix) } : undefined, macaddress: nic.mac, mtu: 1500, type: "ether" };
    const size = (n) => (n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + " GB" : (n / 1024 ** 2).toFixed(2) + " MB");
    for (const line of quiet("lsblk -bnrpo NAME,TYPE,SIZE,PKNAME").split("\n").filter(Boolean)) {
      const [name, type, bytes, parent] = line.split(" ");
      const short = name.split("/").pop();
      if (type === "disk") out.devices[short] = { model: null, partitions: {}, sectors: String(Number(bytes) / 512), sectorsize: "512", size: size(Number(bytes)), vendor: "0x1af4" };
      if (type === "part" && parent && out.devices[parent.split("/").pop()]) out.devices[parent.split("/").pop()].partitions[short] = { sectors: String(Number(bytes) / 512), size: size(Number(bytes)), uuid: quiet("blkid -o value -s UUID " + name).trim() || null };
    }
    for (const line of quiet("vgs --noheadings --units g --nosuffix -o vg_name,vg_size,vg_free").split("\n").filter((one) => one.trim())) { const [name, all, left] = line.trim().split(/\s+/); out.lvm.vgs[name] = { free_g: left, num_lvs: "", num_pvs: "", size_g: all }; }
    for (const line of quiet("lvs --noheadings --units g --nosuffix -o lv_name,lv_size,vg_name").split("\n").filter((one) => one.trim())) { const [name, all, vg] = line.trim().split(/\s+/); out.lvm.lvs[name] = { size_g: all, vg }; }
    for (const line of quiet("df -B1 --output=source,target,fstype,size,avail -x tmpfs -x devtmpfs").split("\n").slice(1).filter(Boolean)) { const [device, mount_, fstype, total, avail] = line.trim().split(/\s+/); out.mounts.push({ device, fstype, mount: mount_, size_available: Number(avail), size_total: Number(total), uuid: "N/A" }); }
    const local = {};
    if (m.files.has("/etc/ansible/facts.d", "d")) for (const [name, node] of m.files.get(ROOT, "/etc/ansible/facts.d").kids) {
      if (!name.endsWith(".fact") || node.type !== "f") continue;
      const data = node.mode & 0o111 ? quiet("/etc/ansible/facts.d/" + name) : node.data;
      let value;
      try {
        value = JSON.parse(data);
      } catch (error) {
        value = {};
        let part = null;
        for (const line of lines(data)) {
          const head = /^\s*\[(.+)\]\s*$/.exec(line);
          const pair = /^\s*([^=:#;]+?)\s*[=:]\s*(.*?)\s*$/.exec(line);
          if (head) part = value[head[1]] = {};
          else if (pair && part) part[pair[1].toLowerCase()] = pair[2];
        }
        if (!part) value = "error loading facts as JSON or ini - please check content: /etc/ansible/facts.d/" + name;
      }
      local[name.slice(0, -5)] = value;
    }
    out.local = local;
    return out;
  }
  function setup(run, args) {
    const all = facts(run.m);
    const named = Object.fromEntries(Object.entries(all).map(([key, value]) => ["ansible_" + key, value]));
    const only = many(args.filter).filter(Boolean);
    const keep = (name) => !only.length || only.some((one) => glob(one).test(name) || glob(one).test(name.replace(/^ansible_/, "")));
    return { ansible_facts: Object.fromEntries(Object.entries(named).filter(([name]) => keep(name)).sort((a, b) => (a[0] < b[0] ? -1 : 1))), changed: false };
  }

  function hostname(run, args) {
    const name = String(args.name);
    const changed = run.m.hostname !== name || run.m.files.text("/etc/hostname").trim() !== name;
    if (changed) run.change(() => must(run, "hostnamectl set-hostname " + quote(name), (out) => "Command failed rc=1, out=, err=" + out.err.trim()));
    return { ansible_facts: { ansible_domain: name.split(".").slice(1).join("."), ansible_fqdn: name, ansible_hostname: name.split(".")[0], ansible_nodename: name }, changed, name };
  }

  function waitFor(run, args) {
    if (args.path) {
      const there = run.exists(args.path);
      const good = args.state === "absent" ? !there : there && (!args.search_regex || RHEL.pyRegex(args.search_regex).test(run.m.files.text(args.path)));
      if (!good) {
        run.m.world.now += (args.timeout || 300) * 1000;
        throw new Broken(args.msg || "Timeout when waiting for " + (args.search_regex ? "search string " + args.search_regex + " in " : "file ") + args.path, { elapsed: args.timeout || 300 });
      }
      return { changed: false, elapsed: 0, path: args.path, state: "file" };
    }
    if (!args.port) return { changed: false, elapsed: args.timeout || 300, path: null, port: null, search_regex: null, state: "started" };
    const found = RHEL.connect(run.m, String(args.host || "127.0.0.1"), { port: args.port });
    const open = !found.why;
    if (/^(?:stopped|absent|drained)$/.test(args.state) ? open : !open) {
      run.m.world.now += (args.timeout || 300) * 1000;
      throw new Broken(args.msg || "Timeout when waiting for " + (args.host || "127.0.0.1") + ":" + args.port, { elapsed: args.timeout || 300 });
    }
    return { changed: false, elapsed: 0, match_groupdict: {}, match_groups: [], path: null, port: args.port, search_regex: null, state: args.state || "started" };
  }

  function timezone(run, args) {
    const now = run.sh("timedatectl show -p Timezone --value").out.trim();
    if (now === args.name) return { changed: false };
    run.change(() => must(run, "timedatectl set-timezone " + quote(args.name), (out) => "given timezone \"" + args.name + "\" is not available"));
    return { changed: true };
  }

  const all = {
    ping: (run, args) => { if (args.data === "crash") throw new Broken("MODULE FAILURE\nSee stdout/stderr for the exact error", { rc: 1 }); return { changed: false, ping: args.data ?? "pong" }; },
    command: (run, args) => command(run, args, false), shell: (run, args) => command(run, args, true), raw: (run, args) => command(run, args, true),
    script: (run, args) => { const [name, ...rest] = split(args.cmd ?? args.free_form); const found = source(run, name); if (args.creates && run.exists(args.creates)) return { changed: false, msg: args.creates + " exists, matching creates option", skipped: true }; if (!found.path || !run.control.m.files.has(found.path)) throw noSource(name, found.looked); if (run.check) return { changed: true }; const temp = "/tmp/" + found.path.split("/").pop(); run.m.files.put(temp, run.control.m.files.text(found.path), { mode: 0o755, uid: run.who.uid, gid: run.who.gid }); const done = run.sh((args.executable ? args.executable + " " : "") + temp + " " + rest.map(quote).join(" ")); run.m.files.remove(ROOT, temp); const result = { changed: true, rc: done.status, stderr: done.err, stderr_lines: lines(done.err), stdout: done.out, stdout_lines: lines(done.out) }; if (done.status) throw new Broken("non-zero return code", result); return result; },
    copy, template, file, lineinfile, blockinfile, replace, stat, find, fetch, get_url: getUrl, uri, group, user, dnf, yum: dnf, package: (run, args) => dnf(run, { ...args, name: args.name }), yum_repository: yumRepository, rpm_key: rpmKey, service, systemd: service, systemd_service: service, cron, reboot, setup, hostname, wait_for: waitFor, unarchive,
    slurp: (run, args) => { if (!run.exists(args.src)) throw new Broken("file not found: " + args.src); return { changed: false, content: root.btoa(unescape(encodeURIComponent(text(run, args.src)))), encoding: "base64", source: args.src }; },
    tempfile: (run, args) => { const path = (args.path || "/tmp") + "/" + (args.prefix || "ansible.") + run.m.world.hex(8) + (args.suffix || ""); run.change(() => must(run, args.state === "directory" ? "mkdir -m 700 " + path : "install -m 600 /dev/null " + path)); return { changed: true, path, ...about(run, path) }; },
    wait_for_connection: () => ({ changed: false, elapsed: 0 }),
    package_facts: (run) => ({ ansible_facts: { packages: Object.fromEntries([...run.m.installed.keys()].map((name) => { const [version, release, arch] = RHEL.quiet(run.m, run.m.user("root"), "rpm -q --qf '%{VERSION} %{RELEASE} %{ARCH}' " + name).out.split(" "); return [name, [{ arch, epoch: null, name, release, source: "rpm", version }]]; })) }, changed: false }),
    service_facts: (run) => ({ ansible_facts: { services: Object.fromEntries(RHEL.quiet(run.m, run.m.user("root"), "systemctl list-unit-files --type=service --no-legend").out.split("\n").filter(Boolean).map((line) => { const [name, status] = line.trim().split(/\s+/); return [name, { name, source: "systemd", state: run.m.active(name) ? "running" : "stopped", status }]; })) }, changed: false }),
    getent: (run, args) => { const done = run.sh("getent " + args.database + " " + (args.key || "")); if (done.status && args.fail_key !== false) throw new Broken("One or more supplied key could not be found in the database."); return { ansible_facts: { ["getent_" + args.database]: Object.fromEntries(done.out.split("\n").filter(Boolean).map((line) => { const [name, ...rest] = line.split(":"); return [name, rest]; })) }, changed: false }; },
    "ansible.posix.firewalld": firewalld, "ansible.posix.selinux": selinux, "ansible.posix.seboolean": seboolean, "ansible.posix.mount": mount, "ansible.posix.at": at, "ansible.posix.authorized_key": authorizedKey, "ansible.posix.synchronize": synchronize,
    "community.general.parted": parted, "community.general.lvg": lvg, "community.general.lvol": lvol, "community.general.filesystem": filesystem, "community.general.sefcontext": sefcontext, "community.general.seport": seport, "community.general.archive": archive, "community.general.timezone": timezone, "community.general.flatpak": flatpak, "community.general.flatpak_remote": flatpakRemote,
  };
  const modules = new Map(Object.entries(all).map(([name, does]) => [name.includes(".") ? name : "ansible.builtin." + name, does]));
  const COLLECTIONS = { "ansible.posix": "1.6.2", "community.general": "8.6.8" };

  void Shell;
  Object.assign(RHEL, { modules, moduleSpecs: specs, checkArgs: check, Broken, splitWords: split, yes, facts, COLLECTIONS, quoteWord: quote });
})(typeof globalThis === "undefined" ? window : globalThis);
