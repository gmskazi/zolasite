// Storage on the simulated RHEL servers: disks, partitions, file systems, swap, LVM, and what's mounted where,
// from this server or another one over NFS. The layouts and messages were read from a real CentOS Stream 10 system.
//
// A block device is { name, path, size, kind, fs }. Its `fs` is what is written on it: { type, uuid, label, volume }
// for a file system, or just a type and uuid for swap space or an LVM physical volume.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, Volume, add, options, table, human } = RHEL;

  const KB = 1024;
  const MB = KB * 1024;
  const GB = MB * 1024;
  const util = { pkg: "util-linux" };
  const admin = { pkg: "util-linux", where: "/usr/sbin" };
  const xfs = { pkg: "xfsprogs", where: "/usr/sbin" };
  const ext = { pkg: "e2fsprogs", where: "/usr/sbin" };
  const lvm = { pkg: "lvm2", where: "/usr/sbin" };

  const rooted = (sh, text) => {
    if (sh.uid) throw new Fail(text || "Permission denied");
  };

  // ---------------------------------------------------------------- Finding a device

  const parts = (disk) => (disk.parts || []).slice().sort((a, b) => a.start - b.start);
  const volumes = (m) => [...m.vgs.values()].flatMap((vg) => vg.lvs.map((lv) => lv));
  const blocks = (m) => [...m.disks.values()].flatMap((disk) => [disk, ...parts(disk)]).concat(volumes(m));

  // The device a path, UUID= or LABEL= names. Nothing if there isn't one.
  function device(m, text, who = ROOT) {
    const [, tag, value] = /^(UUID|LABEL|PARTUUID|PARTLABEL)="?([^"]+)"?$/.exec(text) || [];
    const all = blocks(m);
    if (tag === "UUID") return all.find((one) => one.fs && one.fs.uuid === value);
    if (tag === "LABEL") return all.find((one) => one.fs && one.fs.label === value);
    if (tag) return all.find((one) => (tag === "PARTUUID" ? one.partuuid : one.title) === value);
    const path = m.files.absolute(who, text);
    const uuid = /^\/dev\/disk\/by-uuid\/(.+)$/.exec(path);
    if (uuid) return device(m, "UUID=" + uuid[1]);
    return all.find((one) => one.path === path || one.dm === path || (one.vg && "/dev/" + one.vg.name + "/" + one.lv === path));
  }

  const mountsOf = (m, block) => m.files.mounts.filter((mount) => mount.block === block);
  const busy = (m, block) => mountsOf(m, block).length > 0 || m.swaps.some((one) => one.block === block);
  const pvOf = (m, block) => [...m.vgs.values()].find((vg) => vg.pvs.includes(block));

  // The device files, which follow what the disks hold.
  function refresh(m) {
    const dev = m.files.mountAt("/dev");
    if (!dev) return;
    const { kids } = dev.volume.root;
    for (const [name, node] of [...kids]) if (node.block) kids.delete(name);
    const put = (path, extra) => Object.assign(m.files.put(path, "", { type: "b", mode: 0o660, gid: 6, ...extra }), { block: true });
    [...m.disks.values()].forEach((disk, i) => {
      put(disk.path, { rdev: "252, " + i * 16 });
      for (const part of parts(disk)) put(part.path, { rdev: "252, " + (i * 16 + part.n) });
    });
    put("/dev/mapper", { type: "d", mode: 0o755 }).kids.clear();
    volumes(m).forEach((lv, i) => {
      lv.minor = i;
      lv.dm = "/dev/dm-" + i;
      put(lv.dm, { rdev: "253, " + i });
      const link = (path, target) => m.files.put(path, "", { type: "l", mode: 0o777, target });
      link(lv.path, "../dm-" + i);
      put("/dev/" + lv.vg.name, { type: "d", mode: 0o755 });
      link("/dev/" + lv.vg.name + "/" + lv.lv, "../dm-" + i);
    });
    put("/dev/disk", { type: "d", mode: 0o755 }).kids.clear();
    for (const block of blocks(m)) if (block.fs && block.fs.uuid && block.fs.type !== "LVM2_member") m.files.put("/dev/disk/by-uuid/" + block.fs.uuid, "", { type: "l", mode: 0o777, target: "../../" + (block.dm || block.path).slice(5) });
  }

  // ---------------------------------------------------------------- How full a file system is

  function contents(volume) {
    let bytes = 0;
    const add_ = (node) => {
      if (node.kids) for (const kid of node.kids.values()) add_(kid);
      else if (node.type === "f") bytes += Math.ceil(node.size / 4096) * 4096;
    };
    add_(volume.root);
    return bytes;
  }

  // { size, used, free } in bytes, less what the file system keeps for itself.
  function space(volume) {
    const total = volume.size;
    const held = volume.used === undefined ? contents(volume) : volume.used + contents(volume);
    if (volume.kind === "xfs") {
      const size = total - 64 * MB;
      const used = Math.min(size, held + 23 * MB + total * 0.0215);
      return { size, used, free: size - used };
    }
    if (/^ext/.test(volume.kind)) {
      const size = total * (total <= 512 * MB ? 0.917 : 0.951);
      const used = held + (total <= 512 * MB ? 14 : 24) * KB;
      return { size, used, free: Math.max(0, size * 0.931 - held) };
    }
    if (volume.kind === "vfat") return { size: total - MB, used: held + 4 * KB, free: total - MB - held - 4 * KB };
    return { size: total, used: held, free: total - held };
  }

  // Throws if a file wouldn't fit.
  function room(m, path, bytes) {
    const mount = m.files.mountOf(path);
    if (mount && mount.volume.size && bytes > space(mount.volume).free) throw new Fail("No space left on device");
  }

  // ---------------------------------------------------------------- Partitions

  const TYPES = { linux: "Linux filesystem", swap: "Linux swap", lvm: "Linux LVM", uefi: "EFI System", raid: "Linux RAID", home: "Linux home" };

  function relabel(m, disk, table_) {
    disk.table = table_;
    disk.parts = [];
    disk.fs = null;
    disk.id = table_ === "gpt" ? m.world.uuid() : m.world.hex(8);
  }

  // The stretches of a disk that no partition is on, in bytes.
  function gaps(disk) {
    const end = disk.table === "gpt" ? disk.size - 33 * 512 : disk.size;
    const found = [];
    let at = disk.table === "gpt" ? 34 * 512 : 512;
    for (const part of parts(disk)) {
      if (part.start - at >= MB) found.push([at, part.start]);
      at = part.start + part.size;
    }
    if (end - at >= MB / 2) found.push([at, end]);
    return found;
  }

  function carve(m, disk, { n, start, size, title = "", type = "linux" }) {
    let number = n;
    if (!number) for (number = 1; (disk.parts || []).some((part) => part.n === number);) number += 1;
    const part = { kind: "part", disk, n: number, start, size, title: disk.table === "gpt" ? title : "", type, name: disk.name + number, path: disk.path + number, partuuid: disk.table === "gpt" ? m.world.uuid() : disk.id + "-0" + number, fs: null };
    // Data left where a partition used to start is still there when one starts there again.
    const old = (disk.old || []).find((one) => one.start === start && one.size <= size);
    if (old) part.fs = old.fs;
    disk.parts.push(part);
    refresh(m);
    return part;
  }

  function uncut(m, disk, part) {
    disk.parts = disk.parts.filter((one) => one !== part);
    if (part.fs && part.fs.type !== "LVM2_member") disk.old = [...(disk.old || []).filter((one) => one.start !== part.start), { start: part.start, size: part.size, fs: part.fs }];
    refresh(m);
  }

  // ---- parted

  // "10.7GB" the way parted shortens a size, or in the unit asked for.
  function parted(bytes, unit) {
    const short = (value) => (value < 10 && value % 1 ? value.toFixed(2) : value < 100 && value % 1 ? value.toFixed(1) : String(Math.round(value)));
    const units = { kib: KB, mib: MB, gib: GB, kb: 1e3, mb: 1e6, gb: 1e9, b: 1, s: 512 };
    if (unit && units[unit.toLowerCase()]) return (/ib$/i.test(unit) ? short(bytes / units[unit.toLowerCase()]).replace(/^(\d)$/, "$1.00") : /^[bs]$/i.test(unit) ? String(Math.floor(bytes / units[unit.toLowerCase()])) : short(bytes / units[unit.toLowerCase()])) + unit;
    for (const [name, one] of [["TB", 1e12], ["GB", 1e9], ["MB", 1e6], ["kB", 1e3]]) if (bytes >= 10 * one) return short(bytes / one) + name;
    return Math.round(bytes) + "B";
  }

  // A place on a disk, such as "1MiB", "2GB", "50%" or "-1GiB".
  function place(disk, text, isEnd) {
    const [, minus, number, unit = ""] = /^(-?)([\d.]+)\s*(%|s|[kmgt]?i?b?)$/i.exec(text) || [];
    if (!number) return null;
    const by = { "": 1e6, "%": disk.size / 100, s: 512, b: 1, k: 1e3, kb: 1e3, m: 1e6, mb: 1e6, g: 1e9, gb: 1e9, t: 1e12, tb: 1e12, kib: KB, mib: MB, gib: GB, tib: GB * 1024 }[unit.toLowerCase()];
    if (!by) return null;
    let bytes = Number(number) * by;
    if (minus) bytes = disk.size - bytes;
    const exact = /ib$|^s$|^b$/i.test(unit);
    if (!exact) bytes = Math.round(bytes / MB) * MB;
    if (unit.toLowerCase() === "s" && isEnd) bytes += 512;
    return Math.min(bytes, disk.size);
  }

  const FS = ["ext2", "ext3", "ext4", "xfs", "linux-swap", "fat16", "fat32", "btrfs", "ntfs", "hfs", "hfs+", "udf"];
  const shown = (part) => (part.fs ? { swap: "linux-swap(v1)", vfat: part.size < 512 * MB ? "fat16" : "fat32" }[part.fs.type] || (part.fs.type === "LVM2_member" ? "" : part.fs.type) : part.hint || "");
  const flags = (part) => ({ lvm: "lvm", swap: "swap", uefi: "boot, esp", raid: "raid" }[part.type] || "");

  function show(io, disk, { unit = "", free = false, brief = false } = {}) {
    if (brief) {
      io.out("BYT;\n" + disk.path + ":" + parted(disk.size, unit) + ":virtblk:512:512:" + (disk.table || "unknown") + ":Virtio Block Device:;\n");
      for (const part of parts(disk).slice().sort((a, b) => a.start - b.start)) io.out([part.n, parted(part.start, unit), parted(part.start + part.size - 1, unit), parted(part.size, unit), part.fs && !/^LVM/.test(part.fs.type) ? shown(part) : "", disk.table === "gpt" ? part.title : "", { lvm: "lvm", swap: "swap", uefi: "boot, esp" }[part.type] || ""].join(":") + ";\n");
      return;
    }
    io.out("Model: Virtio Block Device (virtblk)\nDisk " + disk.path + ": " + parted(disk.size, unit) + "\nSector size (logical/physical): 512B/512B\nPartition Table: " + (disk.table || "unknown") + "\nDisk Flags: \n");
    if (!disk.table) return;
    const gpt = disk.table === "gpt";
    const rows = parts(disk).map((part) => [part.start, [String(part.n).padStart(2), parted(part.start, unit), parted(part.start + part.size - 1, unit), parted(part.size, unit), ...(gpt ? [shown(part), part.title] : ["primary", shown(part)]), flags(part)]]);
    if (free) for (const [from, to] of gaps(disk)) rows.push([from, ["", parted(from, unit), parted(to - 1, unit), parted(to - from, unit), gpt ? "Free Space" : "", gpt ? "" : "Free Space", ""]]);
    rows.sort((a, b) => a[0] - b[0]);
    io.out("\n" + table([["Number", "Start", "End", "Size", ...(gpt ? ["File system", "Name"] : ["Type", "File system"]), "Flags"], ...rows.map(([, row]) => row)], { gap: 2 }) + "\n");
  }

  function* partedOne(sh, io, state, words) {
    const { m } = sh;
    const { disk } = state;
    const verb = words.shift();
    const next = function* (question, fallback = "") {
      if (words.length) return words.shift();
      if (state.script) throw new Fail("Expecting " + (/File/.test(question) ? "a file system type." : /Number/.test(question) ? "a partition number." : /type|name/.test(question) ? "a partition type." : "a location."));
      return (yield { ask: question }).trim() || fallback;
    };
    const wrong = (text) => Object.assign(new Fail(text), { parted: true });
    const which = function* () {
      const n = Number(yield* next("Partition number? "));
      const part = (disk.parts || []).find((one) => one.n === n);
      if (!part) throw wrong("Partition doesn't exist.");
      return part;
    };
    const unlabelled = () => {
      if (!disk.table) throw wrong(disk.path + ": unrecognised disk label");
    };
    switch (verb) {
      case "print": case "p": {
        const free = words[0] === "free";
        if (/^(?:free|list|all|devices|\d+)$/.test(words[0] || "")) words.shift();
        if (!disk.table) io.err("Error: " + disk.path + ": unrecognised disk label\n");
        show(io, disk, { unit: state.unit, free, brief: state.brief });
        return disk.table ? 0 : 1;
      }
      case "unit":
        state.unit = yield* next("Unit?  [compact]? ", "");
        if (/^compact$/i.test(state.unit)) state.unit = "";
        return 0;
      case "mklabel": case "mktable": {
        const kind = yield* next("New disk label type? ");
        if (!/^(?:gpt|msdos)$/.test(kind)) throw new Fail("Expecting a disk label type.");
        if (disk.table && !state.script) {
          const said = yield { ask: "Warning: The existing disk label on " + disk.path + " will be destroyed and all data on this disk will be lost. Do you want to continue?\nYes/No? " };
          if (!/^y/i.test(said)) return 1;
        }
        if ([disk, ...parts(disk)].some((one) => busy(m, one) || pvOf(m, one))) throw wrong("Partition(s) on " + disk.path + " are being used.");
        relabel(m, disk, kind);
        refresh(m);
        return 0;
      }
      case "mkpart": {
        unlabelled();
        let title = yield* next(disk.table === "gpt" ? "Partition name?  []? " : "Partition type?  primary/extended? ");
        if (disk.table === "gpt" && FS.includes(title) && words.length === 2) words.unshift(title);
        if (title === '""') title = "";
        let hint = "";
        if (FS.includes(words[0])) hint = words.shift();
        else if (!words.length) hint = yield* next("File system type?  [ext2]? ", "ext2");
        const from = yield* next("Start? ");
        const to = yield* next("End? ");
        let start = place(disk, from);
        let end = place(disk, to, true);
        if (start === null || end === null) throw wrong("Invalid number.");
        if (start < MB) start = MB;
        if (end >= disk.size - MB) end = disk.size - MB;
        if (end <= start) throw wrong(end === start ? "Can't have the end before the start! (start sector=" + start / 512 + " length=0)" : "Can't have the end before the start! (start sector=" + start / 512 + " length=" + (end - start) / 512 + ")");
        const hole = gaps(disk).find(([a, b]) => start >= a && start < b) || gaps(disk).find(([a]) => a > start);
        if (!hole || start < hole[0] || end > hole[1]) {
          const said = (a, b) => parted(a) + " to " + parted(b) + " (sectors " + Math.floor(a / 512) + ".." + Math.floor(b / 512 - 1) + ")";
          if (!hole) throw wrong("Unable to satisfy all constraints on the partition.");
          throw wrong("You requested a partition from " + said(start, end) + ".\nThe closest location we can manage is " + said(Math.max(start, hole[0]), Math.min(Math.max(end, hole[0] + 512), hole[1])) + ".");
        }
        if (disk.table === "msdos" && disk.parts.length >= 4) throw wrong("Too many primary partitions.");
        const part = carve(m, disk, { start, size: end - start, title, type: hint === "linux-swap" ? "swap" : "linux" });
        part.hint = hint;
        return 0;
      }
      case "rm": {
        unlabelled();
        const part = yield* which();
        if (busy(m, part) || pvOf(m, part)) {
          if (state.script) throw Object.assign(new Fail("Partition " + part.path + " is being used. Are you sure you want to continue?"), { parted: true, word: "Warning" });
          const said = yield { ask: "Warning: Partition " + part.path + " is being used. Are you sure you want to continue?\nYes/No? " };
          if (!/^y/i.test(said)) return 1;
        }
        uncut(m, disk, part);
        return 0;
      }
      case "name": {
        const part = yield* which();
        part.title = yield* next("Partition name?  [" + part.title + "]? ");
        return 0;
      }
      case "set": case "toggle": {
        const part = yield* which();
        const flag = yield* next("Flag to Invert? ");
        const on = verb === "toggle" ? "on" : yield* next("New state?  [on]/off? ", "on");
        if (!["lvm", "swap", "boot", "esp", "raid"].includes(flag)) throw new Fail("Expecting a flag type.");
        part.type = on === "on" ? { boot: "uefi", esp: "uefi" }[flag] || flag : "linux";
        return 0;
      }
      case "resizepart": {
        const part = yield* which();
        const end = place(disk, yield* next("End?  [" + parted(part.start + part.size) + "]? "), true);
        if (end === null) throw wrong("Invalid number.");
        const hole = gaps(disk).find(([a]) => a === part.start + part.size);
        const limit = hole ? Math.min(hole[1], disk.size - MB) : part.start + part.size;
        if (end > limit) throw wrong(end >= disk.size - MB && hole ? "" : "Can't have overlapping partitions.");
        part.size = end - part.start;
        return 0;
      }
      case "align-check": {
        words.shift();
        const n = words.shift();
        io.out(n + " aligned\n");
        return 0;
      }
      case "help": case "?":
        io.out("  help [COMMAND]                           print general help, or help on COMMAND\n  mklabel,mktable LABEL-TYPE               create a new disklabel (partition table)\n  mkpart PART-TYPE [FS-TYPE] START END     make a partition\n  name NUMBER NAME                         name partition NUMBER as NAME\n  print [devices|free|list,all]            display the partition table, or free space\n  quit                                     exit program\n  resizepart NUMBER END                    resize partition NUMBER\n  rm NUMBER                                delete partition NUMBER\n  set NUMBER FLAG STATE                    change the FLAG on partition NUMBER\n  unit UNIT                                set the default unit to UNIT\n");
        return 0;
      default:
        throw new Fail("");
    }
  }

  add("parted", function* (sh, args, io) {
    const { m } = sh;
    const script = args.some((arg) => /^-[sm]*s[sm]*$/.test(arg) || arg === "--script");
    const brief = args.some((arg) => /^-[sm]*m[sm]*$/.test(arg) || arg === "--machine");
    const words = args.filter((arg) => !/^-(?:[sm]+|-script|-machine|a|-align)$/.test(arg) && !/^(?:optimal|opt|minimal|none|cylinder)$/.test(arg));
    if (words[0] === "-l" || words[0] === "--list") {
      for (const disk of m.disks.values()) {
        if (!disk.table) io.err("Error: " + disk.path + ": unrecognised disk label\n");
        show(io, disk);
        io.out("\n");
      }
      return 0;
    }
    rooted(sh, "You must be superuser to use this command");
    const path = words.shift() || "/dev/vda";
    const disk = device(m, path, sh);
    if (!disk) {
      io.err("Error: Could not stat device " + path + " - No such file or directory.\n");
      return 1;
    }
    if (disk.kind !== "disk") {
      m.world.note(path + " is a partition. Give parted the whole disk, such as " + (disk.disk ? disk.disk.path : "/dev/vdb") + ".");
      return 1;
    }
    const state = { disk, script, brief, unit: "" };
    const before = JSON.stringify(parts(disk).map((part) => [part.n, part.start, part.size]));
    let status = 0;
    const attempt = function* (list) {
      try {
        while (list.length) {
          status = yield* partedOne(sh, io, state, list);
          if (status) return;
        }
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        if (error.message) io.err((error.parted ? (error.word || "Error") + ": " : "parted: ") + error.message + "\n");
        else yield* partedOne(sh, io, state, ["help"]);
        status = 1;
      }
    };
    if (words.length) yield* attempt(words);
    else {
      io.out("GNU Parted 3.6\nUsing " + disk.path + "\nWelcome to GNU Parted! Type 'help' to view a list of commands.\n");
      for (;;) {
        const line = (yield { ask: "(parted) " }).trim();
        if (/^q(?:uit)?$/.test(line)) break;
        if (line) yield* attempt(line.split(/\s+/));
      }
      status = 0;
    }
    for (const part of parts(disk)) delete part.hint;
    if (!script && !status && (JSON.stringify(parts(disk).map((part) => [part.n, part.start, part.size])) !== before || words.length === 0)) io.err("Information: You may need to update /etc/fstab.\n\n");
    return status;
  }, { pkg: "parted", where: "/usr/sbin" });

  // ---- fdisk

  const units = (bytes) => {
    const text = human(bytes, "BKMGT", 1).replace(/\.0(?=[A-Z])/, "");
    return text;
  };
  const wordy = (bytes) => {
    const [name, one] = bytes >= GB ? ["GiB", GB] : bytes >= MB ? ["MiB", MB] : ["KiB", KB];
    return String(Math.round((bytes / one) * 100) / 100) + " " + name;
  };

  function report(io, disk, view = disk) {
    io.out("Disk " + disk.path + ": " + wordy(disk.size) + ", " + disk.size + " bytes, " + disk.size / 512 + " sectors\nUnits: sectors of 1 * 512 = 512 bytes\nSector size (logical/physical): 512 bytes / 512 bytes\nI/O size (minimum/optimal): 512 bytes / 512 bytes\n");
    if (!view.table) return;
    io.out("Disklabel type: " + (view.table === "gpt" ? "gpt" : "dos") + "\nDisk identifier: " + (view.table === "gpt" ? view.id.toUpperCase() : "0x" + view.id) + "\n");
    const list = parts(view);
    if (!list.length) return;
    const gpt = view.table === "gpt";
    io.out("\n" + table([["Device", ...(gpt ? [] : ["Boot"]), "Start", "End", "Sectors", "Size", ...(gpt ? [] : ["Id"]), "Type"], ...list.map((part) => [part.path, ...(gpt ? [] : [""]), part.start / 512, (part.start + part.size) / 512 - 1, part.size / 512, units(part.size), ...(gpt ? [] : [{ swap: "82", lvm: "8e" }[part.type] || "83"]), gpt ? TYPES[part.type] : { swap: "Linux swap / Solaris", lvm: "Linux LVM" }[part.type] || "Linux"])], { right: gpt ? [1, 2, 3, 4] : [2, 3, 4, 5, 6] }));
  }

  const HELP = "\nHelp:\n\n  GPT\n   M   enter protective/hybrid MBR\n\n  Generic\n   d   delete a partition\n   F   list free unpartitioned space\n   l   list known partition types\n   n   add a new partition\n   p   print the partition table\n   t   change a partition type\n   v   verify the partition table\n   i   print information about a partition\n\n  Misc\n   m   print this menu\n\n  Save & Exit\n   w   write table to disk and exit\n   q   quit without saving changes\n\n  Create a new label\n   g   create a new empty GPT partition table\n   o   create a new empty MBR (DOS) partition table\n\n";

  add("fdisk", function* (sh, args, io) {
    const { m } = sh;
    const opts = options(args);
    rooted(sh, "cannot open " + (opts.rest[0] || "/dev/vda") + ": Permission denied");
    if (opts.has("-l", "--list")) {
      const list = opts.rest.length ? opts.rest.map((path) => {
        const found = device(m, path, sh);
        if (!found) throw new Fail("cannot open " + path + ": No such file or directory");
        return found;
      }) : [...m.disks.values(), ...volumes(m)];
      list.forEach((disk, i) => {
        if (i) io.out("\n\n");
        report(io, disk);
      });
      return 0;
    }
    const [path] = opts.rest;
    if (!path) throw new Fail("bad usage\nTry 'fdisk --help' for more information.");
    const disk = device(m, path, sh);
    if (!disk) throw new Fail("cannot open " + path + ": No such file or directory");
    if (disk.kind !== "disk") {
      m.world.note(path + " is a partition. Give fdisk the whole disk, such as " + (disk.disk ? disk.disk.path : "/dev/vdb") + ".");
      return 1;
    }
    io.out("\nWelcome to fdisk (util-linux 2.40.2).\nChanges will remain in memory only, until you decide to write them.\nBe careful before using the write command.\n\n");
    if (parts(disk).some((part) => busy(m, part) || pvOf(m, part))) io.out("This disk is currently in use - repartitioning is probably a bad idea.\nIt's recommended to umount all file systems, and swapoff all swap\npartitions on this disk.\n\n");
    // Changes are made to a copy, and only written by "w".
    const copy = { ...disk, parts: (disk.parts || []).map((part) => ({ ...part, was: part })) };
    const number = (part) => part.n;
    const label = (kind) => {
      Object.assign(copy, { table: kind, parts: [], id: kind === "gpt" ? m.world.uuid() : m.world.hex(8), fresh: true });
      io.out(kind === "gpt" ? "Created a new GPT disklabel (GUID: " + copy.id.toUpperCase() + ").\n" : "Created a new DOS (MBR) disklabel with disk identifier 0x" + copy.id + ".\n");
    };
    if (!copy.table) {
      io.out("Device does not contain a recognized partition table.\n");
      label("msdos");
    }
    const pick = function* () {
      const list = parts(copy).map(number).sort((a, b) => a - b);
      if (!list.length) {
        io.out("No partition is defined yet!\n");
        return null;
      }
      if (list.length === 1) {
        io.out("Selected partition " + list[0] + "\n");
        return copy.parts[0];
      }
      for (;;) {
        const last = list[list.length - 1];
        const said = (yield { ask: "Partition number (" + (list.length > 2 && last - list[0] === list.length - 1 ? list[0] + "-" + last : list.join(",")) + ", default " + last + "): " }).trim() || String(last);
        const part = copy.parts.find((one) => String(one.n) === said);
        if (part) return part;
        io.out("Value out of range.\n");
      }
    };
    for (;;) {
      const said = (yield { ask: "\nCommand (m for help): " }).trim();
      const gpt = copy.table === "gpt";
      if (said === "q") {
        io.out("\n");
        return 0;
      }
      if (said === "m") io.out(HELP);
      else if (said === "p") report(io, disk, copy);
      else if (said === "g") label("gpt");
      else if (said === "o") label("msdos");
      else if (said === "l") io.out(Object.entries(TYPES).map(([alias, name]) => name.padEnd(20) + alias + "\n").join(""));
      else if (said === "F") io.out(table([["Start", "End", "Sectors", "Size"], ...gaps(copy).map(([a, b]) => [Math.ceil(a / MB) * 2048, b / 512 - 1, b / 512 - Math.ceil(a / MB) * 2048, units(b - Math.ceil(a / MB) * MB)])], { right: [0, 1, 2, 3] }));
      else if (said === "d") {
        const part = yield* pick();
        if (part) {
          copy.parts = copy.parts.filter((one) => one !== part);
          io.out("\nPartition " + part.n + " has been deleted.\n");
        }
      } else if (said === "n") {
        if (!gpt) {
          if (copy.parts.length >= 4) {
            io.out("To create more than four partitions, you must replace a primary partition with an extended partition first.\n");
            continue;
          }
          io.out("Partition type\n   p   primary (" + copy.parts.length + " primary, 0 extended, " + (4 - copy.parts.length) + " free)\n   e   extended (container for logical partitions)\n");
          const kind = (yield { ask: "Select (default p): " }).trim() || "p";
          if (kind !== "p") {
            io.out("Value out of range.\n");
            continue;
          }
        }
        let free = 1;
        while (copy.parts.some((part) => part.n === free)) free += 1;
        const highest = gpt ? 128 : 4;
        let n;
        do {
          n = Number((yield { ask: "Partition number (" + (free === highest ? free : free + "-" + highest) + ", default " + free + "): " }).trim() || free);
          if (copy.parts.some((part) => part.n === n) || !(n >= 1 && n <= highest)) {
            io.out("Value out of range.\n");
            n = 0;
          }
        } while (!n);
        const room_ = gaps(copy).map(([a, b]) => [Math.max(2048, Math.ceil(a / MB) * 2048), Math.floor(b / 512) - 1]).filter(([a, b]) => b > a);
        if (!room_.length) {
          io.out("No free sectors available.\n");
          continue;
        }
        const last = room_[room_.length - 1][1];
        let start = 0;
        while (!start) {
          const text = (yield { ask: "First sector (" + room_[0][0] + "-" + last + ", default " + room_[0][0] + "): " }).trim() || String(room_[0][0]);
          if (/^\d+$/.test(text) && room_.some(([a, b]) => Number(text) >= a && Number(text) <= b)) start = Number(text);
          else io.out("Value out of range.\n");
        }
        const stop = room_.find(([a, b]) => start >= a && start <= b)[1];
        const usual = Math.floor((stop + 1) / 2048) * 2048 - 1;
        let end = 0;
        while (!end) {
          const text = (yield { ask: "Last sector, +/-sectors or +/-size{K,M,G,T,P} (" + start + "-" + stop + ", default " + usual + "): " }).trim() || String(usual);
          const [, sign, amount, unit] = /^([-+]?)([\d.]+)([KMGTP]?)(?:i?B)?$/i.exec(text) || [];
          const sectors = amount === undefined ? NaN : Math.round((Number(amount) * ({ "": 512, K: KB, M: MB, G: GB, T: GB * KB, P: GB * MB }[unit.toUpperCase()])) / 512);
          const value = sign === "+" ? start + sectors - (unit ? 1 : 0) : sign === "-" ? stop - sectors : sectors;
          if (value > start && value <= stop) end = value;
          else io.out("Value out of range.\n");
        }
        copy.parts.push({ n, start: start * 512, size: (end - start + 1) * 512, type: "linux", title: "", path: disk.path + n });
        io.out("\nCreated a new partition " + n + " of type '" + (gpt ? "Linux filesystem" : "Linux") + "' and of size " + wordy(Math.round(((end - start + 1) * 512) / MB) >= 1024 ? Math.round(((end - start + 1) * 512) / GB * 10) / 10 * GB : (end - start + 1) * 512) + ".\n");
      } else if (said === "t") {
        const part = yield* pick();
        if (!part) continue;
        const kinds = { 1: "uefi", 19: "swap", 20: "linux", 82: "swap", 83: "linux", "8e": "lvm", ef: "uefi", fd: "raid" };
        for (;;) {
          const typed = (yield { ask: gpt ? "Partition type or alias (type L to list all): " : "Hex code or alias (type L to list all): " }).trim();
          if (/^l$/i.test(typed)) {
            io.out(Object.entries(TYPES).map(([alias, name]) => name.padEnd(20) + alias + "\n").join(""));
            continue;
          }
          const kind = TYPES[typed.toLowerCase()] ? typed.toLowerCase() : kinds[typed.toLowerCase()];
          if (!kind) {
            io.out("Failed to parse '" + typed + "' partition type.\n");
            break;
          }
          io.out("\nChanged type of partition '" + TYPES[part.type] + "' to '" + TYPES[kind] + "'.\n");
          part.type = kind;
          break;
        }
      } else if (said === "w") {
        for (const part of parts(disk)) if (!copy.parts.some((one) => one.was === part && one.start === part.start)) {
          if (busy(m, part) || pvOf(m, part)) {
            io.out("The partition table has been altered.\nFailed to remove partition " + part.n + " from system: Device or resource busy\n\nThe kernel still uses the old partitions. The new table will be used at the next reboot. \nSyncing disks.\n\n");
            return 0;
          }
          uncut(m, disk, part);
        }
        if (copy.fresh) relabel(m, disk, copy.table);
        disk.id = copy.id;
        for (const part of copy.parts) {
          if (part.was && disk.parts.includes(part.was)) part.was.type = part.type;
          else carve(m, disk, part);
        }
        refresh(m);
        io.out("The partition table has been altered.\nCalling ioctl() to re-read partition table.\nSyncing disks.\n\n");
        return 0;
      } else if (said) io.out(said + ": unknown command\n");
    }
  }, admin);

  add("partprobe", (sh) => refresh(sh.m), { pkg: "parted", where: "/usr/sbin" });
  add("udevadm", () => 0, { pkg: "systemd" });

  add("wipefs", function (sh, args, io) {
    const opts = options(args, "-t --types -o --offset");
    rooted(sh, "error: " + opts.rest[0] + ": probing initialization failed: Permission denied");
    for (const path of opts.rest) {
      const block = device(sh.m, path, sh);
      if (!block) throw new Fail("error: " + path + ": probing initialization failed: No such file or directory");
      if (!opts.has("-a", "--all")) {
        const rows = block.fs ? [[block.name, block.fs.type === "swap" ? "0xff6" : /^ext/.test(block.fs.type) ? "0x438" : block.fs.type === "LVM2_member" ? "0x218" : "0x0", block.fs.type, block.fs.uuid, block.fs.label || ""]] : block.table ? [[block.name, "0x200", block.table === "gpt" ? "gpt" : "dos", "", ""]] : [];
        if (rows.length) io.out(table([["DEVICE", "OFFSET", "TYPE", "UUID", "LABEL"], ...rows]));
        continue;
      }
      if (busy(sh.m, block) || pvOf(sh.m, block) || parts(block).some((part) => busy(sh.m, part) || pvOf(sh.m, part))) throw new Fail("error: " + path + ": probing initialization failed: Device or resource busy");
      if (block.fs) io.out(block.path + ": 4 bytes were erased at offset 0x00000000 (" + block.fs.type + "): 58 46 53 42\n");
      if (block.table) io.out(block.path + ": 8 bytes were erased at offset 0x00000200 (gpt): 45 46 49 20 50 41 52 54\n" + block.path + ": calling ioctl to re-read partition table: Success\n");
      Object.assign(block, { fs: null }, block.kind === "disk" ? { table: null, parts: [], old: [] } : {});
      if (block.disk) block.disk.old = (block.disk.old || []).filter((one) => one.start !== block.start);
      refresh(sh.m);
    }
  }, admin);

  // ---------------------------------------------------------------- Making file systems

  // Finds a device to write on, or says why it can't be used.
  function target(sh, name, path) {
    if (!path) throw new Fail("no device specified");
    const block = device(sh.m, path, sh);
    if (!block) {
      if (sh.exists(path) && sh.files.get(sh, path).type === "f") return sh.files.get(sh, path);
      throw new Fail(name === "mkfs.xfs" ? "Error accessing specified device " + path + ": No such file or directory" : name === "mkfs.vfat" ? "unable to open " + path + ": No such file or directory" : "The file " + path + " does not exist and no size was specified.");
    }
    rooted(sh, "cannot open " + path + ": Permission denied");
    if (pvOf(sh.m, block)) throw new Fail(name === "mkfs.xfs" ? "cannot open " + path + ": Device or resource busy" : path + " is apparently in use by the system; will not make a filesystem here!");
    return block;
  }

  function newFs(m, type, size, label = "") {
    const uuid = type === "vfat" ? (m.world.hex(4) + "-" + m.world.hex(4)).toUpperCase() : m.world.uuid();
    const volume = new Volume(type, { size, time: m.world.now, se: type === "vfat" ? "dosfs_t" : "unlabeled_t", nolabel: type === "vfat" });
    if (/^ext/.test(type)) {
      const lost = new RHEL.Node("d", { mode: 0o700, time: m.world.now });
      volume.root.kids.set("lost+found", lost);
    }
    return { type, uuid, label, volume };
  }

  // What mkfs.xfs and xfs_growfs say about a file system.
  function xfsAbout(path, size, start = size) {
    const all = Math.floor(size / 4096);
    const each_ = Math.ceil(Math.floor(start / 4096) / 4);
    return "meta-data=" + path.padEnd(22) + " isize=512    agcount=" + Math.ceil(all / each_) + ", agsize=" + each_ + " blks\n         =                       sectsz=512   attr=2, projid32bit=1\n         =                       crc=1        finobt=1, sparse=1, rmapbt=1\n         =                       reflink=1    bigtime=1 inobtcount=1 nrext64=1\n         =                       exchange=0   metadir=0\ndata     =                       bsize=4096   blocks=" + all + ", imaxpct=25\n         =                       sunit=0      swidth=0 blks\nnaming   =version 2              bsize=4096   ascii-ci=0, ftype=1, parent=0\nlog      =internal log           bsize=4096   blocks=16384, version=2\n         =                       sectsz=512   sunit=0 blks, lazy-count=1\nrealtime =none                   extsz=4096   blocks=0, rtextents=0\n         =                       rgcount=0    rgsize=0 extents\n         =                       zoned=0      start=0 reserved=0\n";
  }

  function mkxfs(sh, args, io) {
    const opts = options(args, "-L -b -d -i -l -m -n -s");
    const [path] = opts.rest;
    const block = target(sh, "mkfs.xfs", path);
    if (opts.has("-L") && opts.get("-L").length > 12) throw new Fail("Invalid value " + opts.get("-L") + " for -L option. value is too long");
    if (busy(sh.m, block)) throw new Fail(path + " contains a mounted filesystem\nUsage: mkfs.xfs");
    if (!opts.has("-f") && (block.fs || (block.table && block.kind === "disk"))) throw new Fail(path + " appears to contain " + (block.fs ? "an existing filesystem (" + block.fs.type + ")" : "a partition table (" + (block.table === "gpt" ? "gpt" : "dos") + ")") + ".\nmkfs.xfs: Use the -f option to force overwrite.");
    if (block.size < 300 * MB) throw new Fail("Filesystem must be larger than 300MB.");
    if (block.kind === "disk") relabel(sh.m, block, null);
    block.fs = newFs(sh.m, "xfs", block.size, opts.get("-L"));
    block.fs.made = block.size;
    refresh(sh.m);
    if (!opts.has("-q")) io.out(xfsAbout(path, block.size) + "Discarding blocks...Done.\n");
    return 0;
  }

  function* mkext(sh, args, io, type) {
    const opts = options(args, "-L -b -m -N -t -T -O -E -i -I -U");
    const [path] = opts.rest;
    const quiet = opts.has("-q");
    if (!path) throw new Fail("Usage: mkfs." + type + " [-c|-l filename] [-b block-size] [-L volume-label] device");
    if (!quiet) io.err("mke2fs 1.47.1 (20-May-2024)\n");
    const block = target(sh, "mkfs." + type, path);
    if (busy(sh.m, block)) {
      io.err(path + " is mounted; will not make a filesystem here!\n");
      return 1;
    }
    if (!opts.has("-F") && (block.fs || (block.table && block.kind === "disk"))) {
      io.out(path + (block.fs ? " contains a " + block.fs.type + " file system" + (block.fs.label ? " labelled '" + block.fs.label + "'" : "") : " contains a " + block.table + " partition table") + "\n");
      if (!/^y/i.test(yield { ask: "Proceed anyway? (y,N) " })) return 1;
    }
    if (block.kind === "disk") relabel(sh.m, block, null);
    block.fs = newFs(sh.m, type, block.size, opts.get("-L"));
    refresh(sh.m);
    if (quiet) return 0;
    const count = Math.floor(block.size / 4096);
    const backups = [32768, 98304, 163840, 229376, 294912, 819200, 884736, 1605632].filter((one) => one < count);
    io.out("Discarding device blocks: done                            \nCreating filesystem with " + count + " 4k blocks and " + Math.round(count / 4 / 8192) * 8192 + " inodes\nFilesystem UUID: " + block.fs.uuid + "\nSuperblock backups stored on blocks: \n\t" + backups.join(", ") + "\n\nAllocating group tables: done                            \nWriting inode tables: done                            \nCreating journal (" + (count < 262144 ? 4096 : 16384) + " blocks): done\nWriting superblocks and filesystem accounting information: done\n\n");
    return 0;
  }

  function mkfat(sh, args, io) {
    const opts = options(args, "-n -F -i -s");
    const block = target(sh, "mkfs.vfat", opts.rest[0]);
    io.out("mkfs.fat 4.2 (2021-01-31)\n");
    if (busy(sh.m, block)) throw new Fail(opts.rest[0] + " contains a mounted filesystem.");
    if (block.table) throw new Fail("Partitions or virtual mappings on device '" + opts.rest[0] + "', not making filesystem (use -I to override)");
    block.fs = newFs(sh.m, "vfat", block.size, (opts.get("-n") || "").toUpperCase());
    refresh(sh.m);
    return 0;
  }

  add("mkfs.xfs", mkxfs, xfs);
  for (const type of ["ext2", "ext3", "ext4"]) add("mkfs." + type, (sh, args, io) => mkext(sh, args, io, type), ext);
  add("mke2fs", (sh, args, io) => mkext(sh, args, io, options(args, "-t -L").get("-t") || "ext2"), ext);
  for (const name of ["mkfs.vfat", "mkfs.fat"]) add(name, mkfat, { pkg: "dosfstools", where: "/usr/sbin" });
  add("mkfs", function* (sh, args, io) {
    const at = args.findIndex((arg) => arg === "-t" || arg === "--type");
    const joined = args.find((arg) => /^-t\w/.test(arg));
    const type = at >= 0 ? args[at + 1] : joined ? joined.slice(2) : "ext2";
    const rest = args.filter((arg, i) => at < 0 ? arg !== joined : i !== at && i !== at + 1);
    if (!RHEL.commands.has("mkfs." + type)) throw new Fail("failed to execute mkfs." + type + ": No such file or directory");
    return yield* RHEL.finish(sh.call(["mkfs." + type, ...rest], io));
  }, admin);

  // ---- Labels, and making one bigger

  add("xfs_admin", function (sh, args, io) {
    const opts = options(args, "-L -U");
    const block = device(sh.m, opts.rest[0] || "", sh);
    if (!block || !block.fs || block.fs.type !== "xfs") throw new Fail(opts.rest[0] + " is not a valid XFS filesystem (unexpected SB magic number 0x00000000)");
    if (opts.has("-L")) {
      if (busy(sh.m, block)) throw new Fail(opts.rest[0] + " contains a mounted filesystem\n\nfatal error -- couldn't initialize XFS library");
      if (opts.get("-L").length > 12) throw new Fail("label is too long");
      block.fs.label = opts.get("-L") === "--" ? "" : opts.get("-L");
      io.out("writing all SBs\nnew label = \"" + block.fs.label + "\"\n");
    }
    if (opts.has("-l")) io.out("label = \"" + (block.fs.label || "") + "\"\n");
    if (opts.has("-u")) io.out("UUID = " + block.fs.uuid + "\n");
  }, xfs);
  const extOf = (sh, name, path) => {
    const block = device(sh.m, path || "", sh);
    if (!block) throw new Fail("No such file or directory while trying to open " + path);
    if (!block.fs || !/^ext/.test(block.fs.type)) throw new Fail("Bad magic number in super-block while trying to open " + path + (block.fs ? "\n" + path + " contains a " + block.fs.type + " file system" : ""));
    return block;
  };
  add("e2label", function (sh, args, io) {
    const block = extOf(sh, "e2label", args[0]);
    if (args[1] === undefined) io.out((block.fs.label || "") + "\n");
    else block.fs.label = args[1].slice(0, 16);
  }, ext);
  add("tune2fs", function (sh, args, io) {
    const opts = options(args, "-L -c -i -m -O -U -j");
    io.out("tune2fs 1.47.1 (20-May-2024)\n");
    const block = extOf(sh, "tune2fs", opts.rest[0]);
    if (opts.has("-L")) block.fs.label = opts.get("-L").slice(0, 16);
    if (opts.has("-l")) io.out("Filesystem volume name:   " + (block.fs.label || "<none>") + "\nLast mounted on:          " + ((mountsOf(sh.m, block)[0] || {}).path || "<not available>") + "\nFilesystem UUID:          " + block.fs.uuid + "\nFilesystem state:         clean\n");
  }, ext);

  add("xfs_growfs", function (sh, args, io) {
    const opts = options(args, "-D -m");
    const [path] = opts.rest;
    if (!path) throw new Fail("Usage: xfs_growfs [options] mountpoint", 2);
    const full = sh.files.absolute(sh, path);
    const block = device(sh.m, path, sh);
    const mount = sh.files.mounts.filter((one) => one.path === full || (block && one.block === block)).pop();
    if (!mount || mount.volume.kind !== "xfs" || !mount.block) throw new Fail(path + " is not a mounted XFS filesystem");
    grow(sh.m, mount.block, io);
  }, xfs);

  // Makes a file system fill its device.
  function grow(m, block, io) {
    const { fs } = block;
    const before = fs.volume.size;
    const text = xfsAbout(block.path, before, fs.made || before);
    fs.volume.size = block.size;
    io.out(text + (before === block.size ? "" : "data blocks changed from " + Math.floor(before / 4096) + " to " + Math.floor(block.size / 4096) + "\n"));
  }

  const kay = (bytes) => (bytes < 512 * MB ? [bytes / 1024, "1k"] : [bytes / 4096, "4k"]);

  add("resize2fs", function (sh, args, io) {
    const [path, wanted] = options(args).rest;
    io.err("resize2fs 1.47.1 (20-May-2024)\n");
    const block = extOf(sh, "resize2fs", path);
    const size = wanted ? RHEL.bytes(wanted) : block.size;
    const { volume } = block.fs;
    const [count, unit] = kay(size);
    const mount = mountsOf(sh.m, block)[0];
    if (size > block.size) throw new Fail("The containing partition (or device) is only " + kay(block.size)[0] + " (" + unit + ") blocks.\nYou requested a new size of " + count + " blocks.\n");
    if (size === volume.size) {
      io.out("The filesystem is already " + count + " (" + unit + ") blocks long.  Nothing to do!\n\n");
      return 0;
    }
    if (mount) {
      io.out("Filesystem at " + path + " is mounted on " + mount.path + "; on-line resizing required\n");
      if (size < volume.size) throw new Fail("On-line shrinking from " + kay(volume.size)[0] + " to " + count + " not supported.");
      io.out("old_desc_blocks = " + Math.max(1, Math.ceil(volume.size / GB / 8)) + ", new_desc_blocks = " + Math.max(1, Math.ceil(size / GB / 8)) + "\n");
    } else io.out("Resizing the filesystem on " + path + " to " + count + " (" + unit + ") blocks.\n");
    volume.size = size;
    io.out("The filesystem on " + path + " is now " + count + " (" + unit + ") blocks long.\n\n");
    return 0;
  }, ext);

  add(["fsck", "e2fsck", "fsck.ext4"], function (sh, args, io) {
    const [path] = options(args).rest;
    io.out("fsck from util-linux 2.40.2\n");
    const block = device(sh.m, path || "", sh);
    if (!block) throw new Fail(path + ": No such file or directory", 8);
    if (busy(sh.m, block)) throw new Fail("e2fsck: Cannot continue, aborting.\n\n" + path + " is mounted.", 8);
    if (block.fs && block.fs.type === "xfs") io.out("If you wish to check the consistency of an XFS filesystem or\nrepair a damaged filesystem, see xfs_repair(8).\n");
    else if (block.fs) io.out("e2fsck 1.47.1 (20-May-2024)\n" + path + ": clean, 11/65536 files, 12955/262144 blocks\n");
  }, admin);
  add("xfs_repair", function (sh, args, io) {
    const [path] = options(args).rest;
    const block = device(sh.m, path || "", sh);
    if (!block) throw new Fail("cannot open " + path + ": No such file or directory");
    if (busy(sh.m, block)) throw new Fail(path + " contains a mounted filesystem\nxfs_repair: " + path + " contains a mounted and writable filesystem\n\nfatal error -- couldn't initialize XFS library");
    if (!block.fs || block.fs.type !== "xfs") throw new Fail("Phase 1 - find and verify superblock...\nbad primary superblock - bad magic number !!!\n\nattempting to find secondary superblock...\nExiting now.");
    io.out("Phase 1 - find and verify superblock...\nPhase 2 - using internal log\n        - zero log...\nPhase 3 - for each AG...\nPhase 4 - check for duplicate blocks...\nPhase 5 - rebuild AG headers and trees...\nPhase 6 - check inode connectivity...\nPhase 7 - verify and correct link counts...\ndone\n");
  }, xfs);

  // ---------------------------------------------------------------- Looking at devices

  add("blkid", function (sh, args, io) {
    const opts = options(args, "-s --match-tag -o --output -L -U -t --match-token");
    const one = opts.has("-U") ? "UUID=" + opts.get("-U") : opts.has("-L") ? "LABEL=" + opts.get("-L") : opts.get("-t", "--match-token");
    const list = one ? [device(sh.m, one)] : opts.rest.length ? opts.rest.map((path) => device(sh.m, path, sh)) : blocks(sh.m);
    if (one && list[0] && !opts.has("-t", "--match-token")) {
      io.out(list[0].path + "\n");
      return 0;
    }
    const only = opts.all["-s"] || opts.all["--match-tag"];
    let hit = false;
    for (const block of list) {
      if (!block) continue;
      const { fs } = block;
      const tags = [
        ...(fs ? [...(fs.label ? [["LABEL", fs.label]] : []), ["UUID", fs.uuid], ...(fs.volume ? [["BLOCK_SIZE", fs.type === "xfs" || fs.type === "vfat" ? "512" : "4096"]] : []), ["TYPE", fs.type]] : []),
        ...(block.kind === "part" ? [...(block.title ? [["PARTLABEL", block.title]] : []), ["PARTUUID", block.partuuid]] : []),
        ...(block.table && !fs ? [["PTUUID", block.id], ["PTTYPE", block.table === "gpt" ? "gpt" : "dos"]] : []),
      ].filter(([tag]) => !only || only.includes(tag));
      if (!tags.length) continue;
      hit = true;
      const style = opts.get("-o", "--output");
      if (style === "value") io.out(tags.map(([, value]) => value + "\n").join(""));
      else if (style === "device") io.out(block.path + "\n");
      else io.out(block.path + ": " + tags.map(([tag, value]) => tag + '="' + value + '"').join(" ") + "\n");
    }
    return hit ? 0 : 2;
  }, admin);

  add("lsblk", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-o --output -e --exclude -I --include");
    const fs = opts.has("-f", "--fs");
    const wanted = (opts.get("-o", "--output") || (fs ? "NAME,FSTYPE,FSVER,LABEL,UUID,FSAVAIL,FSUSE%,MOUNTPOINTS" : "NAME,MAJ:MIN,RM,SIZE,RO,TYPE,MOUNTPOINTS")).toUpperCase().split(",");
    const rows = [];
    const cell = (block, name) => {
      const mount = mountsOf(m, block)[0];
      const used = mount && space(mount.volume);
      const swap = m.swaps.some((one) => one.block === block);
      switch (name) {
        case "MAJ:MIN": return block.kind === "lvm" ? "253:" + block.minor : "252:" + ([...m.disks.values()].indexOf(block.disk || block) * 16 + (block.n || 0));
        case "RM": case "RO": return "0";
        case "SIZE": return opts.has("-b", "--bytes") ? String(block.size) : units(block.size);
        case "TYPE": return block.kind;
        case "FSTYPE": return block.fs ? block.fs.type : "";
        case "FSVER": return block.fs ? { ext4: "1.0", ext3: "1.0", ext2: "1.0", swap: "1", vfat: block.size < 512 * MB ? "FAT16" : "FAT32", LVM2_member: "LVM2 001" }[block.fs.type] || "" : "";
        case "LABEL": return (block.fs && block.fs.label) || "";
        case "UUID": return block.fs ? block.fs.uuid : "";
        case "FSAVAIL": return used ? human(used.free) : "";
        case "FSSIZE": return used ? human(used.size) : "";
        case "FSUSE%": return used ? Math.round((used.used / used.size) * 100) + "%" : "";
        case "MOUNTPOINT": case "MOUNTPOINTS": return mount ? mountsOf(m, block).map((one) => one.path).join(" ") : swap ? "[SWAP]" : "";
        case "PARTLABEL": return block.title || "";
        case "PARTUUID": return block.partuuid || "";
        case "PARTTYPENAME": return block.kind === "part" ? TYPES[block.type] : "";
        case "PTTYPE": return (block.disk || block).table || "";
        case "PATH": return block.path;
        case "KNAME": return (block.dm || block.path).slice(5);
        case "MODEL": return "";
        default: throw new Fail("unknown column: " + name);
      }
    };
    const flat = opts.has("-l", "--list", "-n") && opts.has("-l", "--list");
    const line = (block, stem) => rows.push(wanted.map((name) => (name === "NAME" ? (flat ? "" : stem) + (opts.has("-p", "--paths") ? block.path : block.kind === "lvm" ? block.path.slice(12) : block.name) : cell(block, name))));
    const tree = (block, stem = "", under = "") => {
      line(block, stem);
      if (opts.has("-d", "--nodeps")) return;
      const kids = block.kind === "disk" && parts(block).length ? parts(block) : pvOf(m, block) ? pvOf(m, block).lvs.filter((lv) => lv.segs.some((seg) => seg.pv === block)) : [];
      kids.forEach((kid, i) => tree(kid, under + (i === kids.length - 1 ? "└─" : "├─"), under + (i === kids.length - 1 ? "  " : "│ ")));
    };
    const list = opts.rest.length ? opts.rest.map((path) => {
      const block = device(m, path, sh);
      if (!block) throw new Fail(path + ": not a block device", 32);
      return block;
    }) : [...m.disks.values()];
    for (const block of list) tree(block);
    const right = wanted.map((name, i) => (/^(?:SIZE|RM|RO|FSAVAIL|FSUSE%|FSSIZE)$/.test(name) ? i : -1)).filter((i) => i >= 0);
    io.out(table(opts.has("-n", "--noheadings") ? rows : [wanted, ...rows], { right }));
    return 0;
  }, util);

  add("df", function (sh, args, io) {
    const opts = options(args, "-t --type -x --exclude-type -B");
    const kinds = opts.all["-t"] || opts.all["--type"];
    const human_ = opts.has("-h", "--human-readable");
    let list = sh.files.mounts.filter((mount) => mount.volume.size && !/^(?:proc|sysfs)$/.test(mount.volume.kind) && mount.volume.kind !== "autofs" && !mount.bind);
    if (kinds) list = list.filter((mount) => kinds.includes(mount.volume.kind));
    if (opts.rest.length) {
      list = opts.rest.map((path) => {
        const block = device(sh.m, path, sh);
        if (block && mountsOf(sh.m, block)[0]) return mountsOf(sh.m, block)[0];
        return sh.files.mountOf(sh.files.find(sh, sh.files.get(sh, path) && path).path);
      });
    }
    const mega = opts.has("-m") || opts.get("-B") === "M" || opts.get("-B") === "1M";
    const n = (bytes) => (human_ ? human(bytes) : String(Math.ceil(bytes / (mega ? MB : KB))));
    const all = list.map((mount) => {
      const { size, used, free } = space(mount.volume);
      const inodes = Math.round(size / 2048);
      const files = Math.round(used / 48000) + 3;
      return {
        source: mount.source, fstype: mount.volume.kind, size: n(size), used: n(used), avail: n(free), pcent: size ? Math.ceil((used / (used + free)) * 100) + "%" : "-", target: mount.path,
        itotal: String(inodes), iused: String(files), iavail: String(inodes - files), ipcent: Math.ceil((files / inodes) * 100) + "%", file: "-",
      };
    });
    const heads = { source: "Filesystem", fstype: "Type", itotal: "Inodes", iused: "IUsed", iavail: "IFree", ipcent: "IUse%", size: human_ ? "Size" : mega ? "1M-blocks" : "1K-blocks", used: "Used", avail: human_ ? "Avail" : "Available", pcent: "Use%", file: "File", target: "Mounted on" };
    const asked = opts.get("--output");
    const names = args.some((arg) => /^--output/.test(arg)) ? (asked ? asked.split(",") : Object.keys(heads))
      : opts.has("-i", "--inodes") ? ["source", "itotal", "iused", "iavail", "ipcent", "target"] : ["source", ...(opts.has("-T", "--print-type") ? ["fstype"] : []), "size", "used", "avail", "pcent", "target"];
    for (const name of names) if (!heads[name]) throw new Fail("option --output: field ‘" + name + "’ unknown");
    if (args.some((arg) => /^--output/.test(arg)) && !human_) heads.avail = "Avail";
    io.out(table([names.map((name) => heads[name]), ...all.map((row) => names.map((name) => row[name]))], { right: names.map((name, at) => (/^(?:source|fstype|file|target)$/.test(name) ? -1 : at)).filter((at) => at >= 0) }));
  });

  add("free", function (sh, args, io) {
    const opts = options(args);
    const total = 3892280 * KB;
    const used = 402 * MB + sh.m.procs.length * MB;
    const swap = sh.m.swaps.reduce((sum, one) => sum + one.size, 0);
    const n = (bytes) => (opts.has("-h", "--human") ? (bytes ? human(bytes, "BKMGT", 1).replace(/^(\d+)$/, "$1B").replace(/([KMGT])$/, "$1i") : "0B") : String(Math.floor(bytes / (opts.has("-m", "--mebi") ? MB : opts.has("-g", "--gibi") ? GB : KB))));
    const cache = 812 * MB;
    const row = (name, list) => name.padEnd(8) + list.map((one) => n(one).padStart(12)).join("") + "\n";
    io.out("               total        used        free      shared  buff/cache   available\n" + row("Mem:", [total, used, total - used - cache, 9 * MB, cache, total - used - 40 * MB]) + row("Swap:", [swap, 0, swap]));
  }, { pkg: "procps-ng" });

  // ---------------------------------------------------------------- Swap space

  add("mkswap", function (sh, args, io) {
    const opts = options(args, "-L --label -U --uuid");
    const [path] = opts.rest;
    if (!path) throw new Fail("error: Nowhere to set up swap on?");
    const block = device(sh.m, path, sh);
    rooted(sh, "cannot open " + path + ": Permission denied");
    const node = block ? null : sh.files.get(sh, path);
    const { size } = block || node;
    if (block && (busy(sh.m, block) || pvOf(sh.m, block))) throw new Fail("error: " + path + " is mounted; will not make swapspace");
    if (size < 40 * KB) throw new Fail("error: swap area needs to be at least 40 KiB");
    if (node && node.mode & 0o077) io.err("mkswap: " + path + ": insecure permissions " + ("000" + (node.mode & 0o7777).toString(8)).slice(-4) + ", fix with: chmod 0600 " + path + "\n");
    if (block && block.fs) io.err("mkswap: " + path + ": warning: wiping old " + block.fs.type + " signature.\n");
    const label = opts.get("-L", "--label") || "";
    const fs = { type: "swap", uuid: sh.m.world.uuid(), label };
    (block || node).fs = fs;
    refresh(sh.m);
    const mib = (size - 4096) / MB;
    io.out("Setting up swapspace version 1, size = " + (mib >= 1023.9 && Math.abs((size / GB) % 1) < 0.001 && size > GB ? (size / GB).toFixed(0) + " GiB" : mib < 1023.9 ? (Math.round(mib * 10) / 10).toFixed(mib % 1 > 0.05 && mib % 1 < 0.95 ? 1 : 0) + " MiB" : Math.round(size / GB * 10) / 10 + " GiB") + " (" + (size - 4096) + " bytes)\n" + (label ? "LABEL=" + label : "no label") + ", UUID=" + fs.uuid + "\n");
  }, admin);

  function swapOn(m, name, { priority } = {}, who = ROOT) {
    const block = device(m, name, who);
    const path = block ? block.path : m.files.absolute(who, name);
    if (!block && /^(?:UUID|LABEL)=/.test(name)) throw new Fail("cannot find the device for " + name);
    const node = block || (m.files.has(path) ? m.files.get(ROOT, path) : null);
    if (!node) throw new Fail("cannot open " + name + ": No such file or directory");
    if (!node.fs || node.fs.type !== "swap") throw new Fail(path + ": read swap header failed");
    if (m.swaps.some((one) => one.path === path)) throw new Fail(path + ": swapon failed: Device or resource busy");
    m.swaps.push({ path, block, size: node.size - 4096, kind: block ? "partition" : "file", priority: priority === undefined ? -2 - m.swaps.length : Number(priority) });
    return block || node;
  }

  add("swapon", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-p --priority -o --options -L -U");
    if (opts.has("-s", "--summary", "--show") || !args.length) {
      const names = (opts.get("--show") || "NAME,TYPE,SIZE,USED,PRIO").toUpperCase().split(",");
      const cell = (one) => ({ NAME: one.block && one.block.dm ? one.block.dm : one.path, TYPE: one.kind, SIZE: opts.has("--bytes") ? String(one.size) : units(one.size + 4096), USED: "0B", PRIO: String(one.priority) });
      if (m.swaps.length) io.out(table([...(opts.has("--noheadings") ? [] : [names]), ...m.swaps.map((one) => names.map((name) => cell(one)[name]))], { right: names.map((name, i) => (/SIZE|USED|PRIO/.test(name) ? i : -1)) }));
      return 0;
    }
    rooted(sh, (opts.rest[0] || "-a") + ": swapon failed: Operation not permitted");
    const list = opts.has("-a", "--all") ? fstab(m).filter((one) => one.type === "swap" && !m.swaps.some((swap) => swap.path === (device(m, one.source) || { path: one.source }).path)) : opts.rest.map((source) => ({ source }));
    return RHEL.each("swapon", list, io, ({ source, options: set = "" }) => {
      const node = swapOn(m, source, { priority: opts.get("-p", "--priority") || (/pri=(-?\d+)/.exec(set) || [])[1] }, sh);
      if (!node.kind && node.mode & 0o077) io.err("swapon: " + source + ": insecure permissions " + ("000" + (node.mode & 0o7777).toString(8)).slice(-4) + ", 0600 suggested.\n");
    }, () => "");
  }, admin);
  add("swapoff", function (sh, args, io) {
    const opts = options(args);
    rooted(sh, "Not superuser.");
    if (opts.has("-a", "--all")) {
      sh.m.swaps = [];
      return 0;
    }
    return RHEL.each("swapoff", opts.rest, io, (name) => {
      const path = (device(sh.m, name, sh) || { path: sh.files.absolute(sh, name) }).path;
      const at = sh.m.swaps.findIndex((one) => one.path === path);
      if (at < 0) throw new Fail(name + ": swapoff failed: Invalid argument");
      sh.m.swaps.splice(at, 1);
    }, () => "");
  }, admin);

  // ---------------------------------------------------------------- Mounting

  // The lines of /etc/fstab, as { source, path, type, options, line }. Bad ones have `wrong`.
  function fstab(m) {
    return m.files.text("/etc/fstab").split("\n").map((text, i) => ({ text: text.trim(), line: i + 1 })).filter(({ text }) => text && text[0] !== "#").map(({ text, line }) => {
      const [source, path, type, set = "defaults", dump, pass] = text.split(/\s+/);
      return { source: source.replace(/^(\w+)="(.*)"$/, "$1=$2"), path: path && path.replace(/(.)\/+$/, "$1"), type, options: set, dump, pass, line, wrong: !path || !type };
    });
  }

  const USUAL = { xfs: "rw,relatime,seclabel,attr2,inode64,logbufs=8,logbsize=32k,noquota", ext4: "rw,relatime,seclabel", ext3: "rw,relatime,seclabel", ext2: "rw,relatime,seclabel", vfat: "rw,relatime,fmask=0022,dmask=0022,codepage=437,iocharset=ascii,shortname=mixed,errors=remount-ro" };
  const HIDDEN = /^(?:defaults|auto|noauto|nofail|_netdev|user|users|loop|x-.*|pri=.*|bg|fg|sync|soft|rw|ro)$/;

  // What the options asked for become once it's mounted.
  function settings(kind, given = "", readonly = false) {
    const asked = given.split(",").filter(Boolean);
    const extra = asked.filter((one) => !HIDDEN.test(one));
    const base = (USUAL[kind] || "rw,relatime").split(",");
    base[0] = asked.includes("ro") || readonly ? "ro" : "rw";
    if (asked.includes("noatime")) base.splice(1, 1);
    return [base[0], ...extra.filter((one) => /^(?:no(?:exec|suid|dev)|noatime)$/.test(one)), ...base.slice(1), ...extra.filter((one) => !/^no(?:exec|suid|dev|atime)$/.test(one))].join(",");
  }

  const LATER = "\n       dmesg(1) may have more information after failed mount system call.";

  // Mounts one thing. Every problem is worded the way mount words it.
  function mount(m, source, where, { type = "", set = "", bind = false } = {}, who = ROOT) {
    const { files } = m;
    const path = files.absolute(who, where);
    const there = () => {
      if (!files.has(path)) throw new Fail(where + ": mount point does not exist.", 32);
      if (!files.has(path, "d")) throw new Fail(where + ": mount point is not a directory.", 32);
    };
    const real = () => files.find(ROOT, path).path;
    if (bind || /(?:^|,)bind(?:,|$)/.test(set)) {
      there();
      if (!files.has(source)) throw new Fail(where + ": special device " + source + " does not exist.", 32);
      const from = files.mountOf(files.find(ROOT, source).path);
      const volume = new Volume(from.volume.kind, { ...from.volume, root: files.get(ROOT, source) });
      files.mounts.push({ path: real(), volume, source: from.source + "[" + source + "]", options: from.options, block: from.block, bind: true });
      return;
    }
    const remote = /^(\[[^\]]+\]|[^:/\s]+):(\/.*)$/.exec(source);
    if (remote || /^nfs/.test(type)) {
      if (!m.has("nfs-utils")) throw new Fail(where + ": bad option; for several filesystems (e.g. nfs, cifs) you might need a /sbin/mount.<type> helper program." + LATER, 32);
      if (!files.has(path)) throw Object.assign(new Fail("mount point " + where + " does not exist", 32), { nfs: true });
      const no = (text) => Object.assign(new Fail(text, 32), { nfs: true });
      if (!remote) throw no("remote share not in 'host:dir' format");
      const [, host, dir] = remote;
      const share = RHEL.nfs(m, host, dir.replace(/(.)\/+$/, "$1"), no, source);
      const ro = share.readonly || set.split(",").includes("ro");
      const volume = new Volume("nfs4", { root: share.root, size: share.size, used: share.used, readonly: ro, squash: share.squash, nolabel: true });
      files.mounts.push({ path: real(), volume, source: host + ":" + dir, options: settings("nfs4", set, ro).replace("relatime", "relatime,vers=4.2,rsize=1048576,wsize=1048576,namlen=255,hard,proto=tcp,timeo=600,retrans=2,sec=sys,clientaddr=" + share.client + ",local_lock=none,addr=" + share.address) });
      return;
    }
    if (type === "tmpfs" || source === "tmpfs") {
      there();
      const size = /size=(\S+?)(?:,|$)/.exec(set);
      files.mounts.push({ path: real(), volume: new Volume("tmpfs", { size: size ? RHEL.bytes(size[1]) : 1.9 * GB, mode: 0o1777, se: "tmpfs_t", time: m.world.now }), source, options: "rw,relatime,seclabel" + (size ? ",size=" + RHEL.bytes(size[1]) / 1024 + "k" : "") + ",inode64" });
      return;
    }
    const block = device(m, source, who);
    if (/^(?:UUID|LABEL|PARTUUID|PARTLABEL)=/.test(source) && !block) throw new Fail(where + ": can't find " + source + ".", 32);
    there();
    if (!block) {
      const file = files.has(files.absolute(who, source)) && files.get(ROOT, files.absolute(who, source));
      if (file && file.type === "d") throw new Fail(where + ": " + source + " is not a block device.", 32);
      throw new Fail(where + ": " + (file ? "wrong fs type, bad option, bad superblock on " + source + ", missing codepage or helper program, or other error." : "fsconfig system call failed: " + source + ": Can't lookup blockdev.") + LATER, 32);
    }
    if (pvOf(m, block) || (block.fs && block.fs.type === "LVM2_member")) throw new Fail(where + ": unknown filesystem type 'LVM2_member'." + LATER, 32);
    if (block.fs && block.fs.type === "swap") throw new Fail(where + ": unknown filesystem type 'swap'." + LATER, 32);
    if (!block.fs || (type && type !== "auto" && type !== block.fs.type && !(type === "ext4" && /^ext/.test(block.fs.type)))) {
      if (type && !/^(?:auto|xfs|ext[234]|vfat)$/.test(type)) throw new Fail(where + ": unknown filesystem type '" + type + "'." + LATER, 32);
      throw new Fail(where + ": wrong fs type, bad option, bad superblock on " + block.path + ", missing codepage or helper program, or other error." + LATER, 32);
    }
    const odd = set.split(",").find((one) => one && !HIDDEN.test(one) && !/^(?:no(?:exec|suid|dev|atime|quota)|exec|suid|dev|relatime|remount|acl|discard|[ugp]?quota|[ugp]?rjquota|uid=\d+|gid=\d+|umask=\d+|shortname=\w+|seclabel|context=.*)$/.test(one));
    if (odd) throw new Fail(where + ": fsconfig system call failed: " + block.fs.type + ": Unknown parameter '" + odd.split("=")[0] + "'." + LATER, 32);
    files.mounts.push({ path: real(), volume: block.fs.volume, source: block.path, options: settings(block.fs.type, set), block });
  }

  const say = (error, io, name = "mount") => io.err((error.nfs ? "mount.nfs" : name) + ": " + error.message + "\n");
  const isMounted = (m, one) => m.files.mounts.some((mounted) => mounted.path === (m.files.has(one.path) ? m.files.find(ROOT, one.path).path : one.path));

  add("mount", function (sh, args, io) {
    const { m } = sh;
    const { files } = m;
    const opts = options(args, "-t --types -o --options -L --label -U --uuid");
    const set = [...(opts.all["-o"] || []), ...(opts.all["--options"] || [])].join(",");
    const type = opts.get("-t", "--types") || "";
    if (!opts.rest.length && !opts.has("-a", "--all", "-L", "-U")) {
      io.out(files.mounts.filter((one) => !type || type.split(",").includes(one.volume.kind) || (type === "nfs" && one.volume.kind === "nfs4")).map((one) => one.source.replace(/\[.*/, "") + " on " + one.path + " type " + one.volume.kind + " (" + one.options + ")\n").join(""));
      return 0;
    }
    if (sh.uid) throw new Fail((opts.rest[opts.rest.length - 1] || "") + ": must be superuser to use mount." + LATER, 32);
    const table_ = m.files.has("/etc/fstab") ? m.files.get(ROOT, "/etc/fstab").time : 0;
    if (table_ > (m.reloaded || 0) && table_ > m.booted && !io.quiet) io.err("mount: (hint) your fstab has been modified, but systemd still uses\n       the old version; use 'systemctl daemon-reload' to reload.\n");
    let status = 0;
    const attempt = (action) => {
      try {
        action();
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        say(error, io);
        status = error.status;
      }
    };
    if (opts.has("-a", "--all")) {
      for (const one of fstab(m)) {
        if (one.wrong) {
          io.err("mount: /etc/fstab: parse error at line " + one.line + " -- ignored\n");
          continue;
        }
        if (one.type === "swap" || one.path === "none" || one.options.split(",").includes("noauto") || isMounted(m, one)) continue;
        if (type && type !== one.type) continue;
        attempt(() => mount(m, one.source, one.path, { type: one.type, set: one.options }));
      }
      return status;
    }
    if (/(?:^|,)remount(?:,|$)/.test(set)) {
      const path = files.absolute(sh, opts.rest[opts.rest.length - 1]);
      const found = files.mountAt(path);
      if (!found) throw new Fail(opts.rest[0] + ": mount point not mounted or bad option." + LATER, 32);
      const line = fstab(m).find((one) => one.path === path);
      found.options = settings(found.volume.kind, set.replace(/(?:^|,)remount/, "") || (line ? line.options : ""));
      return 0;
    }
    let source = opts.has("-L", "--label") ? "LABEL=" + opts.get("-L", "--label") : opts.has("-U", "--uuid") ? "UUID=" + opts.get("-U", "--uuid") : opts.rest[0];
    let where = opts.rest[opts.has("-L", "--label", "-U", "--uuid") ? 0 : 1];
    let from = { type, set, bind: opts.has("--bind", "-B") };
    if (!where) {
      const line = fstab(m).find((one) => one.path === files.absolute(sh, source) || one.source === source || (device(m, source, sh) && device(m, one.source) === device(m, source, sh)));
      if (!line) throw new Fail(source + ": can't find in /etc/fstab.", 1);
      ({ source, path: where } = line);
      from = { type: line.type, set: [line.options, set].filter(Boolean).join(",") };
      if (isMounted(m, line)) {
        const now = files.mountAt(files.find(ROOT, where).path);
        throw new Fail(where + ": " + now.source + " already mounted on " + where + "." + LATER, 32);
      }
    }
    attempt(() => mount(m, source, where, from, sh));
    return status;
  }, util);

  // Who is using a mount: anybody whose shell is inside it, or a service that has files there.
  const inside = (path, base) => path === base || path.startsWith(base === "/" ? "/" : base + "/");
  const users = (m, path) => m.procs.filter((job) => job.shell && job.shell.cwd && inside(job.shell.cwd, path));

  function unmount(m, found, { lazy = false, shell = null } = {}) {
    const { files } = m;
    const above = files.mounts.some((one) => one !== found && one.path !== found.path && inside(one.path, found.path));
    if (!lazy && (above || users(m, found.path).length || (shell && inside(shell.cwd, found.path)) || (m.busyPaths && m.busyPaths().some((path) => inside(path, found.path))))) throw new Fail("target is busy.", 32);
    files.mounts.splice(files.mounts.indexOf(found), 1);
  }

  add("umount", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-t --types");
    if (sh.uid) throw new Fail((opts.rest[0] || "") + ": must be superuser to unmount.", 32);
    if (opts.has("-a", "--all")) {
      for (const one of [...m.files.mounts].reverse()) if (one.block && one.path !== "/" && !users(m, one.path).length) m.files.mounts.splice(m.files.mounts.indexOf(one), 1);
      return 0;
    }
    if (!opts.rest.length) throw new Fail("bad usage\nTry 'umount --help' for more information.");
    let status = 0;
    for (const name of opts.rest) {
      const block = device(m, name, sh);
      const path = m.files.absolute(sh, name);
      const found = [...m.files.mounts].reverse().find((one) => one.path === path || (block && one.block === block) || one.source === name);
      try {
        if (!found) throw new Fail(m.files.has(path) || block ? "not mounted." : "no mount point specified.", 32);
        unmount(m, found, { lazy: opts.has("-l", "--lazy"), shell: sh });
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err("umount: " + name + ": " + error.message + "\n");
        status = 32;
      }
    }
    return status;
  }, util);

  add("mountpoint", function (sh, args, io) {
    const opts = options(args);
    const [path] = opts.rest;
    const yes = Boolean(sh.files.mountAt(sh.files.absolute(sh, path)));
    if (!opts.has("-q")) io.out(path + " is " + (yes ? "" : "not ") + "a mountpoint\n");
    return yes ? 0 : 32;
  }, util);

  // Problems in /etc/fstab, the way `findmnt --verify` lists them.
  function verify(m) {
    const problems = [];
    let bad = 0;
    for (const one of fstab(m)) {
      if (one.wrong) {
        bad += 1;
        continue;
      }
      const mine = [];
      if (one.type !== "swap" && one.path !== "none") {
        if (!m.files.has(one.path)) mine.push(["E", "unreachable on boot required target: No such file or directory"]);
        else if (!m.files.has(one.path, "d")) mine.push(["E", "target is not a directory"]);
      }
      const block = device(m, one.source);
      if (/^(?:UUID|LABEL|PARTUUID|PARTLABEL)=|^\/dev\//.test(one.source)) {
        if (!block) mine.push(["E", "unreachable on boot required source: " + one.source]);
        else if (block.fs && block.fs.type !== one.type && one.type !== "auto") mine.push(["W", one.type + " does not match with on-disk " + block.fs.type]);
        else if (!block.fs) mine.push(["W", "cannot detect on-disk filesystem type"]);
      }
      if (mine.length) problems.push([one.path, mine]);
    }
    return { problems, bad };
  }

  add("findmnt", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-o --output -t --types -S --source -T --target -M --mountpoint");
    if (opts.has("-x", "--verify")) {
      const { problems, bad } = verify(m);
      const stale = m.files.has("/etc/fstab") && m.files.get(ROOT, "/etc/fstab").time > Math.max(m.reloaded || 0, m.booted);
      const count = (kind) => problems.reduce((sum, [, list]) => sum + list.filter(([one]) => one === kind).length, 0);
      if (!problems.length && !bad && !stale) {
        io.out("Success, no errors or warnings detected\n");
        return 0;
      }
      for (const [path, list] of problems) io.out(path + "\n" + list.map(([kind, text]) => "   [" + kind + "] " + text + "\n").join(""));
      if (stale) io.out((problems.length ? "\n" : "") + "none\n   [W] your fstab has been modified, but systemd still uses the old version;\n       use 'systemctl daemon-reload' to reload\n");
      io.out("\n" + bad + " parse error" + (bad === 1 ? "" : "s") + ", " + count("E") + " error" + (count("E") === 1 ? "" : "s") + ", " + (count("W") + Number(stale)) + " warning" + (count("W") + Number(stale) === 1 ? "" : "s") + "\n");
      return bad || count("E") ? 1 : 0;
    }
    if (opts.has("-s", "--fstab")) {
      io.out(table([["TARGET", "SOURCE", "FSTYPE", "OPTIONS"], ...fstab(m).filter((one) => !one.wrong).map((one) => [one.path, one.source, one.type, one.options])]));
      return 0;
    }
    const names = (opts.get("-o", "--output") || "TARGET,SOURCE,FSTYPE,OPTIONS").toUpperCase().split(",");
    const types = opts.get("-t", "--types");
    let list = m.files.mounts;
    if (types) list = list.filter((one) => types.split(",").includes(one.volume.kind));
    const which = opts.rest[0] || opts.get("-M", "--mountpoint");
    if (which) {
      const block = device(m, which, sh);
      list = list.filter((one) => one.path === m.files.absolute(sh, which) || one.source === which || (block && one.block === block)).slice(-1);
      if (opts.rest[1]) list = list.filter((one) => one.path === opts.rest[1]);
    }
    if (opts.has("-T", "--target")) list = [m.files.mountOf(m.files.find(sh, opts.get("-T", "--target")).path)];
    if (opts.has("-S", "--source")) list = list.filter((one) => one.source === opts.get("-S", "--source") || one.block === device(m, opts.get("-S", "--source"), sh));
    if (!list.length) return 1;
    const cell = (one, name) => {
      const used = space(one.volume);
      return { TARGET: one.path, SOURCE: one.source, FSTYPE: one.volume.kind, OPTIONS: one.options, UUID: one.block ? one.block.fs.uuid : "", LABEL: (one.block && one.block.fs.label) || "", SIZE: human(used.size), AVAIL: human(used.free), USED: human(used.used), "USE%": Math.round((used.used / (used.size || 1)) * 100) + "%" }[name] || "";
    };
    const flat = which || types || opts.has("-l", "--list", "-T", "--target", "-S", "--source", "-r", "--raw");
    const rows = [];
    const walk = (one, stem, under) => {
      rows.push(names.map((name) => (name === "TARGET" ? stem : "") + cell(one, name)));
      const kids = list.filter((kid) => kid !== one && kid.path !== one.path && inside(kid.path, one.path) && !list.some((mid) => mid !== kid && mid !== one && mid.path !== one.path && mid.path !== kid.path && inside(mid.path, one.path) && inside(kid.path, mid.path)));
      kids.forEach((kid, i) => walk(kid, under + (i === kids.length - 1 ? "└─" : "├─"), under + (i === kids.length - 1 ? "  " : "│ ")));
    };
    if (flat) for (const one of list) rows.push(names.map((name) => cell(one, name)));
    else walk(list.find((one) => one.path === "/") || list[0], "", "");
    io.out(table(opts.has("-n", "--noheadings") ? rows : [names, ...rows]));
    return 0;
  }, util);

  // ---------------------------------------------------------------- LVM

  // A size such as "500M", "2G" or "1.5g" in bytes. A bare number is in MiB for LVM.
  function bytes(text, bare = 1) {
    const [, number, unit = ""] = /^([\d.]+)\s*([bskmgtp]?)(?:i?b)?$/i.exec(text) || [];
    if (number === undefined || Number.isNaN(Number(number))) throw new Fail("Invalid argument for --size: " + text, 3);
    return Number(number) * ({ b: 1, s: 512, k: KB, m: MB, g: GB, t: GB * KB, p: GB * MB }[unit.toLowerCase()] || bare);
  }
  RHEL.bytes = bytes;

  const id = (m) => [6, 4, 4, 4, 4, 4, 6].map((n) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789"[Math.floor(m.world.random() * 59)]).join("")).join("-");

  // "1.99g" or "<1.11g", with "<" when it has been rounded up.
  function lsize(value, long = false) {
    if (!value) return long ? "0" : "0 ";
    const [name, one] = value >= GB * KB ? ["TiB", GB * KB] : value >= GB ? ["GiB", GB] : value >= MB ? ["MiB", MB] : ["KiB", KB];
    const shown_ = (value / one).toFixed(2);
    return (Number(shown_) > value / one + 1e-9 ? "<" : "") + shown_ + (long ? " " + name : name[0].toLowerCase());
  }

  const total = (pv, vg) => Math.floor((pv.size - MB) / vg.extent);
  const usedOn = (vg, pv) => vg.lvs.flatMap((lv) => lv.segs).filter((seg) => seg.pv === pv).reduce((sum, seg) => sum + seg.n, 0);
  const freeOf = (vg, list = vg.pvs) => list.reduce((sum, pv) => sum + total(pv, vg) - usedOn(vg, pv), 0);
  const allOf = (vg) => vg.pvs.reduce((sum, pv) => sum + total(pv, vg), 0);
  const extents = (lv) => lv.segs.reduce((sum, seg) => sum + seg.n, 0);

  function take(vg, count, list = vg.pvs) {
    const segs = [];
    let left = count;
    for (const pv of list) {
      const n = Math.min(left, total(pv, vg) - usedOn(vg, pv));
      if (n > 0) segs.push({ pv, n });
      left -= n;
    }
    return segs;
  }
  const settle = (lv, segs) => {
    for (const seg of segs) {
      const same = lv.segs.find((one) => one.pv === seg.pv);
      if (same) same.n += seg.n;
      else lv.segs.push(seg);
    }
    lv.size = extents(lv) * lv.vg.extent;
  };

  // LVM starts every line with two spaces, and stops with status 5.
  const out = (io, text) => io.out("  " + text.replace(/\n/g, "\n  ") + "\n");
  const stop = (io, text) => {
    io.err("  " + text.replace(/\n/g, "\n  ") + "\n");
    return 5;
  };
  function lv(names, run, wants = "") {
    add(names, function* (sh, args, io) {
      if (sh.uid) {
        io.err("  WARNING: Running as a non-root user. Functionality may be unavailable.\n  /run/lock/lvm/P_global:aux: open failed: Permission denied\n");
        return 5;
      }
      try {
        return (yield* RHEL.finish(run(sh, options(args, wants), io))) || 0;
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        return stop(io, error.message);
      }
    }, lvm);
  }

  const vgNamed = (m, name) => {
    const vg = m.vgs.get(name);
    if (!vg) throw new Fail('Volume group "' + name + '" not found\nCannot process volume group ' + name);
    return vg;
  };
  function lvNamed(m, text, who) {
    const block = device(m, text, who);
    if (block && block.kind === "lvm") return block;
    const [vgName, name] = text.replace(/^\/dev\/(?:mapper\/)?/, "").split("/");
    if (!name) throw new Fail(m.vgs.has(vgName) ? "Please specify a logical volume path." : 'Volume group "' + vgName + '" not found\nCannot process volume group ' + vgName);
    const vg = vgNamed(m, vgName);
    const found = vg.lvs.find((one) => one.lv === name);
    if (!found) throw new Fail("Failed to find logical volume \"" + vgName + "/" + name + '"');
    return found;
  }

  function* makePv(sh, path, opts, io, quiet = false) {
    const { m } = sh;
    const block = device(m, path, sh);
    if (!block) throw new Fail("No device found for " + path + ".");
    if (parts(block).length || (block.table && block.kind === "disk")) throw new Fail("Cannot use " + block.path + ": device is partitioned");
    if (busy(m, block)) throw new Fail("Can't open " + block.path + " exclusively.  Mounted filesystem?");
    const vg = pvOf(m, block);
    if (vg) throw new Fail("Can't initialize physical volume \"" + block.path + '" of volume group "' + vg.name + '" without -ff\n' + block.path + ": physical volume not initialized.");
    if (block.fs && block.fs.type !== "LVM2_member") {
      const yes = opts.has("-y", "--yes") || /^y/i.test(yield { ask: "WARNING: " + block.fs.type + " signature detected on " + block.path + " at offset 0. Wipe it? [y/n]: " });
      if (!yes) {
        io.err("  Aborted wiping of " + block.fs.type + ".\n  1 existing signature left on the device.\n");
        return null;
      }
      out(io, "Wiping " + block.fs.type + " signature on " + block.path + ".");
    }
    if (block.kind === "disk") relabel(m, block, null);
    block.fs = { type: "LVM2_member", uuid: id(m), label: "" };
    if (!quiet || true) out(io, 'Physical volume "' + block.path + '" successfully created.');
    if (!m.files.has("/etc/lvm/devices/system.devices")) {
      out(io, "Creating devices file /etc/lvm/devices/system.devices");
      m.files.put("/etc/lvm/devices/system.devices", "# LVM uses devices listed in this file.\n", { mode: 0o600 });
    }
    refresh(m);
    return block;
  }

  lv("pvcreate", function* (sh, opts, io) {
    if (!opts.rest.length) throw new Fail("Please enter a physical volume path.");
    let status = 0;
    for (const path of opts.rest) if (!(yield* makePv(sh, path, opts, io))) status = 5;
    return status;
  }, "-s --setphysicalvolumesize --size");

  lv("vgcreate", function* (sh, opts, io) {
    const { m } = sh;
    const [name, ...list] = opts.rest;
    if (!name || !list.length) throw new Fail("Please enter " + (name ? "physical volume name(s)" : "a volume group name"));
    if (m.vgs.has(name)) throw new Fail("A volume group called " + name + " already exists.");
    if (!/^[\w.+-]+$/.test(name)) throw new Fail("New volume group name \"" + name + '" is invalid.');
    const size = opts.get("-s", "--physicalextentsize");
    const extent = size ? bytes(size, MB) : 4 * MB;
    if (Math.log2(extent) % 1) throw new Fail("Physical extent size must be a power of 2.");
    const pvs = [];
    for (const path of list) {
      let block = device(m, path, sh);
      if (!block) throw new Fail("No device found for " + path + ".");
      const other = pvOf(m, block);
      if (other) throw new Fail("Physical volume '" + block.path + "' is already in volume group '" + other.name + "'\nUnable to add physical volume '" + block.path + "' to volume group '" + other.name + "'\n" + block.path + ": physical volume not initialized.");
      if (!block.fs || block.fs.type !== "LVM2_member") block = yield* makePv(sh, path, opts, io);
      if (!block) return 5;
      pvs.push(block);
    }
    m.vgs.set(name, { name, uuid: id(m), extent, pvs, lvs: [], seq: 1 });
    out(io, 'Volume group "' + name + '" successfully created');
    return 0;
  }, "-s --physicalextentsize -l -p");

  lv("vgextend", function* (sh, opts, io) {
    const [name, ...list] = opts.rest;
    const vg = vgNamed(sh.m, name);
    if (!list.length) throw new Fail("Please enter volume group name and physical volume(s)");
    const adding = [];
    for (const path of list) {
      let block = device(sh.m, path, sh);
      if (!block) throw new Fail("No device found for " + path + ".");
      const other = pvOf(sh.m, block);
      if (other) throw new Fail("Physical volume '" + block.path + "' is already in volume group '" + other.name + "'\nUnable to add physical volume '" + block.path + "' to volume group '" + name + "'\n" + block.path + ": physical volume not initialized.");
      if (!block.fs || block.fs.type !== "LVM2_member") block = yield* makePv(sh, path, opts, io);
      if (!block) return 5;
      adding.push(block);
    }
    vg.pvs.push(...adding);
    vg.seq += 1;
    out(io, 'Volume group "' + name + '" successfully extended');
    return 0;
  });

  lv("vgreduce", function (sh, opts, io) {
    const [name, ...list] = opts.rest;
    const vg = vgNamed(sh.m, name);
    for (const path of list) {
      const pv = device(sh.m, path, sh);
      if (!pv || !vg.pvs.includes(pv)) throw new Fail('Failed to find physical volume "' + path + '".');
      if (usedOn(vg, pv)) throw new Fail('Physical volume "' + pv.path + '" still in use');
      if (vg.pvs.length === 1) throw new Fail("Can't remove final physical volume \"" + pv.path + '" from volume group "' + name + '"');
      vg.pvs.splice(vg.pvs.indexOf(pv), 1);
      out(io, 'Removed "' + pv.path + '" from volume group "' + name + '"');
    }
  });

  lv("pvmove", function (sh, opts, io) {
    const pv = device(sh.m, opts.rest[0] || "", sh);
    const vg = pv && pvOf(sh.m, pv);
    if (!vg) throw new Fail("Failed to find physical volume \"" + opts.rest[0] + '".');
    const to = opts.rest[1] ? [device(sh.m, opts.rest[1], sh)] : vg.pvs.filter((one) => one !== pv);
    const moving = usedOn(vg, pv);
    if (!moving) {
      out(io, "No data to move for " + vg.name + ".");
      return;
    }
    if (freeOf(vg, to) < moving) throw new Fail("Insufficient free space: " + moving + " extents needed, but only " + freeOf(vg, to) + " available\nUnable to allocate mirror extents for " + vg.name + "/pvmove0.\nFailed to convert pvmove LV to mirrored.");
    for (const one of vg.lvs) {
      const seg = one.segs.find((part) => part.pv === pv);
      if (!seg) continue;
      one.segs.splice(one.segs.indexOf(seg), 1);
      settle(one, take(vg, seg.n, to));
    }
    out(io, pv.path + ": Moved: 100.00%");
  }, "-n");

  lv("pvremove", function (sh, opts, io) {
    for (const path of opts.rest) {
      const pv = device(sh.m, path, sh);
      if (!pv) throw new Fail("No PV found on device " + path + ".");
      const vg = pvOf(sh.m, pv);
      if (vg) throw new Fail("PV " + pv.path + " is used by VG " + vg.name + " so please use vgreduce first.\n(If you are certain you need pvremove, then confirm by using --force twice.)\n" + pv.path + ": physical volume label not removed.");
      if (!pv.fs || pv.fs.type !== "LVM2_member") throw new Fail("No PV found on device " + path + ".");
      pv.fs = null;
      out(io, 'Labels on physical volume "' + pv.path + '" successfully wiped.');
    }
  });

  // How many extents "-L" or "-l" asks for. Says so if a size had to be rounded.
  function wanted(vg, opts, io, { from = 0, list = vg.pvs, growing = false } = {}) {
    const size = opts.get("-L", "--size");
    const count = opts.get("-l", "--extents");
    if (size === undefined && count === undefined) throw new Fail("Please specify either size or extents" + (growing ? "." : ""));
    const text = size === undefined ? count : size;
    const sign = /^[-+]/.test(text) ? text[0] : "";
    const bare = text.replace(/^[-+]/, "");
    let n;
    if (size !== undefined) {
      const asked = bytes(bare, MB);
      n = Math.ceil(asked / vg.extent);
      if (n * vg.extent !== asked) out(io, growing ? "Rounding size to boundary between physical extents: " + lsize(n * vg.extent, true) + "." : "Rounding up size to full physical extent " + lsize(n * vg.extent, true));
    } else {
      const [, percent, of] = /^(\d+)%(\w+)$/.exec(bare) || [];
      if (percent) {
        const base = { FREE: freeOf(vg, list), VG: allOf(vg), PVS: list.reduce((sum, pv) => sum + total(pv, vg), 0) }[of.toUpperCase()];
        if (base === undefined) throw new Fail("Invalid argument for --extents: " + text);
        n = Math.floor((base * Number(percent)) / 100);
      } else if (/^\d+$/.test(bare)) n = Number(bare);
      else throw new Fail("Invalid argument for --extents: " + text);
    }
    return sign === "+" ? from + n : sign === "-" ? from - n : n;
  }

  lv("lvcreate", function (sh, opts, io) {
    const { m } = sh;
    const [name, ...only] = opts.rest;
    if (!name) throw new Fail("No command with matching syntax recognised.  Run 'lvcreate --help' for more information.");
    const vg = vgNamed(m, name.replace(/^\/dev\//, ""));
    const list = only.length ? only.map((path) => device(m, path, sh)) : vg.pvs;
    let title = opts.get("-n", "--name");
    if (title && title.includes("/")) title = title.split("/").pop();
    if (!title) for (let i = 0; !title || vg.lvs.some((one) => one.lv === title); i += 1) title = "lvol" + i;
    if (vg.lvs.some((one) => one.lv === title)) throw new Fail('Logical Volume "' + title + '" already exists in volume group "' + vg.name + '"');
    const count = wanted(vg, opts, io, { list });
    const free = freeOf(vg, list);
    if (count < 1) throw new Fail(free ? "Unable to create new logical volume with no extents." : "Insufficient free space: 1 extents needed, but only 0 available");
    if (count > free) throw new Fail('Volume group "' + vg.name + '" has insufficient free space (' + free + " extents): " + count + " required.");
    const escaped = (text) => text.replace(/-/g, "--");
    const made = { kind: "lvm", vg, lv: title, uuid: id(m), segs: [], fs: null, name: title, path: "/dev/mapper/" + escaped(vg.name) + "-" + escaped(title), time: m.world.now, size: 0 };
    settle(made, take(vg, count, list));
    vg.lvs.push(made);
    vg.seq += 1;
    refresh(m);
    out(io, 'Logical volume "' + title + '" created.');
  }, "-n --name -L --size -l --extents -t --type");

  // lvextend, lvreduce and lvresize.
  function* resize(sh, opts, io, kind) {
    const { m } = sh;
    if (!opts.rest.length) throw new Fail("Please specify a logical volume path.");
    const one = lvNamed(m, opts.rest[0], sh);
    const { vg } = one;
    const only = opts.rest.slice(1).map((path) => device(m, path, sh));
    const list = only.length ? only : vg.pvs;
    const before = extents(one);
    const old = one.size;
    let count = wanted(vg, opts, io, { from: before, list, growing: true });
    const full = vg.name + "/" + one.lv;
    const [flag] = [opts.get("-L", "--size") || opts.get("-l", "--extents")];
    if (kind === "reduce" && !/^[-+]/.test(flag) && count >= before) throw new Fail("New size given (" + count + " extents) not less than existing size (" + before + " extents)");
    if (kind === "extend" && count <= before) throw new Fail("New size given (" + count + " extents) not larger than existing size (" + before + " extents).");
    count = Math.max(count, 1);
    if (count > before && count - before > freeOf(vg, list)) throw new Fail("Insufficient free space: " + (count - before) + " extents needed, but only " + freeOf(vg, list) + " available");
    const mounted = mountsOf(m, one)[0];
    const fs = one.fs && one.fs.volume ? one.fs : null;
    const size = count * vg.extent;
    const both = opts.has("-r", "--resizefs");
    const from = "Size of logical volume " + full + " changed from " + lsize(old, true) + " (" + before + " extents) to " + lsize(size, true) + " (" + count + " extents).";
    if (fs && (both || count < before)) out(io, "File system " + fs.type + " found on " + full + (mounted ? " mounted at " + mounted.path : "") + ".");
    if (count < before) {
      if (fs && fs.volume.size > size) {
        out(io, "File system size (" + lsize(fs.volume.size, true) + ") is larger than the requested size (" + lsize(size, true) + ").");
        if (fs.type === "xfs") throw new Fail("File system reduce is required and not supported (xfs).");
        if (!both) throw new Fail("File system reduce is required (see resize2fs or --resizefs.)");
        out(io, "File system reduce is required using resize2fs.");
        if (mounted) {
          out(io, "File system unmount is needed for reduce.");
          if (!opts.has("-y", "--yes") && !/^y/i.test(yield { ask: "Continue with ext4 file system reduce steps: unmount, fsck, resize2fs? [y/n]:" })) throw new Fail("File system not reduced.");
        }
        out(io, "Reducing file system " + fs.type + " to " + lsize(size, true) + " (" + size + " bytes) on " + full + "...");
        fs.volume.size = size;
        io.out("resize2fs " + one.dm + " " + size / KB + "k\nresize2fs done\n");
        out(io, "Reduced file system " + fs.type + " on " + full + ".");
      } else if (!fs && !opts.has("-y", "--yes", "-f")) {
        io.err("  WARNING: Reducing active logical volume to " + lsize(size, true) + ".\n  THIS MAY DESTROY YOUR DATA (filesystem etc.)\n");
        if (!/^y/i.test(yield { ask: "Do you really want to reduce " + full + "? [y/n]: " })) throw new Fail("Logical volume " + full + " NOT reduced.");
      }
      let left = before - count;
      for (const seg of [...one.segs].reverse()) {
        const n = Math.min(left, seg.n);
        seg.n -= n;
        left -= n;
      }
      one.segs = one.segs.filter((seg) => seg.n);
      one.size = size;
    } else settle(one, take(vg, count - before, list));
    vg.seq += 1;
    out(io, from);
    if (both && count > before) {
      if (!fs) throw new Fail("File system not found on " + full + ".");
      if (fs.type !== "xfs" && !/^ext/.test(fs.type)) throw new Fail("File system extend is not supported (" + fs.type + ").");
      out(io, "Extending file system " + fs.type + " to " + lsize(size, true) + " (" + size + " bytes) on " + full + "...");
      if (fs.type === "xfs") {
        io.out("xfs_growfs " + one.dm + "\n");
        grow(m, one, io);
        io.out("xfs_growfs done\n");
      } else {
        const [n, unit] = kay(size);
        fs.volume.size = size;
        io.out("resize2fs " + one.dm + "\nresize2fs 1.47.1 (20-May-2024)\n" + (mounted ? "Filesystem at " + one.dm + " is mounted on " + mounted.path + "; on-line resizing required\nold_desc_blocks = 1, new_desc_blocks = 1\n" : "Resizing the filesystem on " + one.dm + " to " + n + " (" + unit + ") blocks.\n") + "The filesystem on " + one.dm + " is now " + n + " (" + unit + ") blocks long.\n\nresize2fs done\n");
      }
      out(io, "Extended file system " + fs.type + " on " + full + ".");
    }
    out(io, "Logical volume " + full + " successfully resized.");
    return 0;
  }
  const SIZES = "-L --size -l --extents -n --name";
  lv("lvextend", (sh, opts, io) => resize(sh, opts, io, "extend"), SIZES);
  lv("lvreduce", (sh, opts, io) => resize(sh, opts, io, "reduce"), SIZES);
  lv("lvresize", (sh, opts, io) => resize(sh, opts, io, "resize"), SIZES);

  const dropLv = (m, one) => {
    one.vg.lvs.splice(one.vg.lvs.indexOf(one), 1);
    one.vg.seq += 1;
    refresh(m);
  };
  lv("lvremove", function* (sh, opts, io) {
    const { m } = sh;
    const list = opts.rest.flatMap((name) => (m.vgs.has(name.replace(/^\/dev\//, "")) ? [...m.vgs.get(name.replace(/^\/dev\//, "")).lvs] : [lvNamed(m, name, sh)]));
    for (const one of list) {
      const full = one.vg.name + "/" + one.lv;
      if (mountsOf(m, one).length) throw new Fail("Logical volume " + full + " contains a filesystem in use.");
      if (busy(m, one)) throw new Fail("Logical volume " + full + " in use.");
      if (!opts.has("-y", "--yes", "-f", "--force") && !/^y/i.test(yield { ask: "Do you really want to remove active logical volume " + full + "? [y/n]: " })) {
        out(io, "Logical volume " + full + " not removed.");
        return 5;
      }
      dropLv(m, one);
      out(io, 'Logical volume "' + one.lv + '" successfully removed.');
    }
    return 0;
  });

  lv("vgremove", function* (sh, opts, io) {
    const { m } = sh;
    const yes = opts.has("-y", "--yes", "-f", "--force");
    for (const name of opts.rest) {
      const vg = vgNamed(m, name);
      if (vg.lvs.length) {
        if (!yes && !/^y/i.test(yield { ask: 'Do you really want to remove volume group "' + name + '" containing ' + RHEL.plural(vg.lvs.length, "logical volume") + "? [y/n]: " })) {
          out(io, 'Volume group "' + name + '" not removed');
          return 5;
        }
        for (const one of [...vg.lvs]) {
          if (busy(m, one)) throw new Fail("Logical volume " + name + "/" + one.lv + " contains a filesystem in use.");
          if (!yes && !/^y/i.test(yield { ask: "Do you really want to remove active logical volume " + name + "/" + one.lv + "? [y/n]: " })) return 5;
          dropLv(m, one);
          out(io, 'Logical volume "' + one.lv + '" successfully removed.');
        }
      }
      m.vgs.delete(name);
      refresh(m);
      out(io, 'Volume group "' + name + '" successfully removed');
    }
    return 0;
  });

  lv("lvrename", function (sh, opts, io) {
    const [a, b, c] = opts.rest;
    const one = c ? lvNamed(sh.m, a + "/" + b, sh) : lvNamed(sh.m, a, sh);
    const to = (c || b).split("/").pop();
    const was = one.lv;
    Object.assign(one, { lv: to, name: to, path: one.path.slice(0, one.path.length - was.replace(/-/g, "--").length) + to.replace(/-/g, "--") });
    refresh(sh.m);
    out(io, 'Renamed "' + was + '" to "' + to + '" in volume group "' + one.vg.name + '"');
  });
  lv(["vgchange", "lvchange", "vgscan", "pvscan"], () => 0, "-a --activate");

  // What pvs, vgs and lvs can show: a heading, and how to work it out. Numbers are lined up on the right.
  const FIELDS = {
    pv: {
      pv_name: ["PV", ({ pv }) => pv.path], vg_name: ["VG", ({ vg }) => (vg ? vg.name : "")], pv_fmt: ["Fmt", () => "lvm2"], pv_attr: ["Attr", ({ vg }) => (vg ? "a--" : "---")],
      pv_size: ["PSize", ({ pv, vg }) => (vg ? total(pv, vg) * vg.extent : pv.size), "size"], pv_free: ["PFree", ({ pv, vg }) => (vg ? (total(pv, vg) - usedOn(vg, pv)) * vg.extent : pv.size), "size"],
      pv_used: ["Used", ({ pv, vg }) => (vg ? usedOn(vg, pv) * vg.extent : 0), "size"], pv_pe_count: ["PE", ({ pv, vg }) => (vg ? total(pv, vg) : 0), "count"], pv_pe_alloc_count: ["Alloc", ({ pv, vg }) => (vg ? usedOn(vg, pv) : 0), "count"],
      pv_uuid: ["PV UUID", ({ pv }) => pv.fs.uuid],
    },
    vg: {
      vg_name: ["VG", (vg) => vg.name], pv_count: ["#PV", (vg) => vg.pvs.length, "count"], lv_count: ["#LV", (vg) => vg.lvs.length, "count"], snap_count: ["#SN", () => 0, "count"], vg_attr: ["Attr", () => "wz--n--"],
      vg_size: ["VSize", (vg) => allOf(vg) * vg.extent, "size"], vg_free: ["VFree", (vg) => freeOf(vg) * vg.extent, "size"], vg_extent_size: ["Ext", (vg) => vg.extent, "size"],
      vg_extent_count: ["#Ext", (vg) => allOf(vg), "count"], vg_free_count: ["Free", (vg) => freeOf(vg), "count"], vg_uuid: ["VG UUID", (vg) => vg.uuid],
    },
    lv: {
      lv_name: ["LV", (one) => one.lv], vg_name: ["VG", (one) => one.vg.name], lv_attr: ["Attr", (one, m) => "-wi-a" + (busy(m, one) ? "o" : "-") + "----"], lv_size: ["LSize", (one) => one.size, "size"],
      pool_lv: ["Pool", () => ""], origin: ["Origin", () => ""], data_percent: ["Data% ", () => ""], metadata_percent: ["Meta% ", () => ""], move_pv: ["Move", () => ""], mirror_log: ["Log", () => ""], copy_percent: ["Cpy%Sync", () => ""], convert_lv: ["Convert", () => ""],
      lv_path: ["Path", (one) => "/dev/" + one.vg.name + "/" + one.lv], lv_dm_path: ["DMPath", (one) => one.path], lv_uuid: ["LV UUID", (one) => one.uuid], seg_count: ["#Seg", () => 1, "count"],
      devices: ["Devices", (one) => one.segs.map((seg) => seg.pv.path + "(" + (seg.from ?? seg.start ?? 0) + ")").join(",")],
    },
  };
  // A size in the unit that was asked for. Small letters count in 1024s, and capitals in 1000s.
  function measured(value, unit, bare) {
    if (!unit || /^h$/i.test(unit)) return bare ? lsize(value).replace(/[a-z ]$/, "") : lsize(value);
    const step = "bkmgtp".indexOf(unit.toLowerCase());
    if (step < 0) throw new Fail("Invalid units specification");
    const size = value / (unit === unit.toLowerCase() ? 1024 : 1000) ** step;
    return (step ? size.toFixed(2) : String(value)) + (bare ? "" : step ? unit : unit === "b" ? "B" : unit);
  }
  function report(kind, usual, sh, opts, io, all) {
    const fields = FIELDS[kind];
    const asked = opts.get("-o", "--options");
    const names = !asked ? usual : asked[0] === "+" ? [...usual, ...asked.slice(1).split(",")] : asked.split(",");
    const columns = names.map((name) => {
      const found = fields[name] || fields[kind + "_" + name];
      if (!found) throw new Fail('Unrecognised field: ' + name);
      return found;
    });
    if (!all.length) return;
    const rows = all.map((one) => columns.map(([, value, type]) => (type === "size" ? measured(value(one, sh.m), opts.get("--units"), opts.has("--nosuffix")) : String(value(one, sh.m) ?? ""))));
    const right = columns.map(([, , type], i) => (type ? i : -1)).filter((i) => i >= 0);
    const every = opts.has("--noheadings") ? rows : [columns.map(([title]) => title), ...rows];
    // The first column of pvs and lvs is never narrower than this.
    const widths = columns.map((column, i) => Math.max(opts.has("--noheadings") ? 0 : i === 0 && kind === "pv" ? 10 : i === 0 && kind === "lv" ? 4 : 0, ...every.map((row) => row[i].length)));
    io.out(every.map((row, r) => "  " + row.map((text, i) => (right.includes(i) && (r || opts.has("--noheadings")) ? text.padStart(widths[i]) : text.padEnd(widths[i]))).join(" ") + "\n").join(""));
  }
  const REPORT = "-o --options --units -O --sort -S --select";
  lv("pvs", function (sh, opts, io) {
    const all = blocks(sh.m).filter((one) => one.fs && one.fs.type === "LVM2_member");
    for (const path of opts.rest) if (!all.includes(device(sh.m, path, sh))) throw new Fail('Failed to find physical volume "' + path + '".');
    report("pv", ["pv_name", "vg_name", "pv_fmt", "pv_attr", "pv_size", "pv_free"], sh, opts, io, all.filter((one) => !opts.rest.length || opts.rest.some((path) => device(sh.m, path, sh) === one)).map((pv) => ({ pv, vg: pvOf(sh.m, pv) })));
  }, REPORT);
  lv("vgs", function (sh, opts, io) {
    report("vg", ["vg_name", "pv_count", "lv_count", "snap_count", "vg_attr", "vg_size", "vg_free"], sh, opts, io, opts.rest.length ? opts.rest.map((name) => vgNamed(sh.m, name)) : [...sh.m.vgs.values()]);
  }, REPORT);
  lv("lvs", function (sh, opts, io) {
    const all = opts.rest.length ? opts.rest.flatMap((name) => (sh.m.vgs.has(name.replace(/^\/dev\//, "")) ? sh.m.vgs.get(name.replace(/^\/dev\//, "")).lvs : [lvNamed(sh.m, name, sh)])) : volumes(sh.m);
    report("lv", ["lv_name", "vg_name", "lv_attr", "lv_size", "pool_lv", "origin", "data_percent", "metadata_percent", "move_pv", "mirror_log", "copy_percent", "convert_lv"], sh, opts, io, all.slice().sort((x, y) => RHEL.byName(x.lv, y.lv)));
  }, REPORT);

  const about = (io, title, rows) => io.out("  --- " + title + " ---\n" + rows.map(([name, value]) => "  " + name.padEnd(22) + value + "\n").join("") + "   \n");
  lv("pvdisplay", function (sh, opts, io) {
    const all = opts.rest.length ? opts.rest.map((path) => device(sh.m, path, sh)) : blocks(sh.m).filter((one) => one.fs && one.fs.type === "LVM2_member");
    for (const pv of all) {
      if (!pv || !pv.fs || pv.fs.type !== "LVM2_member") throw new Fail("Failed to find physical volume \"" + opts.rest[0] + '".');
      const vg = pvOf(sh.m, pv);
      const used = vg ? usedOn(vg, pv) : 0;
      about(io, vg ? "Physical volume" : "NEW Physical volume", [["PV Name", pv.path], ["VG Name", vg ? vg.name : ""], ["PV Size", lsize(pv.size, true) + (vg ? " / not usable " + lsize(pv.size - total(pv, vg) * vg.extent, true) : "")], ["Allocatable", vg ? (used === total(pv, vg) ? "yes (but full)" : "yes ") : "NO"], ["PE Size", vg ? lsize(vg.extent, true) : "0   "], ["Total PE", vg ? total(pv, vg) : 0], ["Free PE", vg ? total(pv, vg) - used : 0], ["Allocated PE", used], ["PV UUID", pv.fs.uuid]]);
    }
  });
  lv("vgdisplay", function (sh, opts, io) {
    for (const vg of opts.rest.length ? opts.rest.map((name) => vgNamed(sh.m, name)) : sh.m.vgs.values()) {
      const used = allOf(vg) - freeOf(vg);
      about(io, "Volume group", [["VG Name", vg.name], ["System ID", ""], ["Format", "lvm2"], ["Metadata Areas", vg.pvs.length], ["Metadata Sequence No", vg.seq], ["VG Access", "read/write"], ["VG Status", "resizable"], ["MAX LV", 0], ["Cur LV", vg.lvs.length], ["Open LV", vg.lvs.filter((one) => busy(sh.m, one)).length], ["Max PV", 0], ["Cur PV", vg.pvs.length], ["Act PV", vg.pvs.length], ["VG Size", lsize(allOf(vg) * vg.extent, true)], ["PE Size", lsize(vg.extent, true)], ["Total PE", allOf(vg)], ["Alloc PE / Size", used + " / " + (lsize(used * vg.extent, true) + (used ? "" : "   "))], ["Free  PE / Size", freeOf(vg) + " / " + (lsize(freeOf(vg) * vg.extent, true) + (freeOf(vg) ? "" : "   "))], ["VG UUID", vg.uuid]]);
    }
  });
  lv("lvdisplay", function (sh, opts, io) {
    for (const one of opts.rest.length ? opts.rest.flatMap((name) => (sh.m.vgs.has(name) ? sh.m.vgs.get(name).lvs : [lvNamed(sh.m, name, sh)])) : volumes(sh.m)) about(io, "Logical volume", [["LV Path", " /dev/" + one.vg.name + "/" + one.lv], ["LV Name", " " + one.lv], ["VG Name", " " + one.vg.name], ["LV UUID", " " + one.uuid], ["LV Write Access", " read/write"], ["LV Creation host, time", " " + sh.m.short + ", " + RHEL.date(one.time, "%F %T %z", sh.m)], ["LV Status", " available"], ["# open", " " + (busy(sh.m, one) ? 1 : 0)], ["LV Size", " " + lsize(one.size, true)], ["Current LE", " " + extents(one)], ["Segments", " " + one.segs.length], ["Allocation", " inherit"], ["Read ahead sectors", " auto"], ["- currently set to", " 16384"], ["Block device", " 253:" + one.minor]]);
  });

  // ---------------------------------------------------------------- NFS

  // What /etc/exports shares: [{ path, clients: [{ who, set }] }].
  function exportsOf(m) {
    const extra = m.files.has("/etc/exports.d", "d") ? [...m.files.get(ROOT, "/etc/exports.d").kids.keys()].filter((name) => name.endsWith(".exports")).map((name) => m.files.text("/etc/exports.d/" + name)) : [];
    return [m.files.text("/etc/exports"), ...extra].join("\n").split("\n").map((line) => line.replace(/#.*/, "").trim()).filter(Boolean).map((line) => {
      const [path, ...clients] = line.split(/\s+/);
      return { path, clients: clients.map((one) => { const [, who, set = ""] = /^([^(]*)(?:\((.*)\))?$/.exec(one); return { who: who || "*", set: set.split(",") }; }) };
    });
  }

  function covers(who, address, name) {
    if (who === "*" || who === address || who === name) return true;
    const net = /^([\d.]+)\/(\d+)$/.exec(who);
    if (net) {
      const n = (text) => text.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
      const mask = 2 ** (32 - Number(net[2]));
      return Math.floor(n(net[1]) / mask) === Math.floor(n(address) / mask);
    }
    return who.includes("*") && RHEL.glob(who).test(name);
  }

  // Asks a server for a share. `no` words a refusal.
  RHEL.nfs = function (m, host, dir, no, source) {
    const found = RHEL.resolve ? RHEL.resolve(m, host.replace(/[[\]]/g, "")) : null;
    if (RHEL.resolve && !found) throw no("Failed to resolve server " + host + ": Name or service not known");
    const server = m.world.machine(host) || (found && m.world.machine(found.address));
    const mine = m.addresses();
    if (!server || !server.up || (RHEL.reach && !RHEL.reach(m, host, { service: "nfs", port: "2049/tcp" }))) throw no(server && server.up && server !== m ? "No route to host for " + source + " on " + m.files.absolute(ROOT, "/") : "Connection timed out for " + source);
    if (!server.active || !server.active("nfs-server")) throw no("Connection refused for " + source);
    const client = mine[0] || "192.168.50.10";
    const share = (server.shared || []).find((one) => dir === one.path || dir.startsWith(one.path + "/"));
    const rule = share && share.clients.find((one) => covers(one.who, client, m.fqdn));
    if (!rule || !server.files.has(dir, "d")) throw no((!share || !rule) ? "access denied by server while mounting " + source : "mounting " + source + " failed, reason given by server: No such file or directory");
    const held = server.files.mountOf(dir).volume;
    return { root: server.files.get(ROOT, dir), size: held.size, used: held.used, readonly: !rule.set.includes("rw"), squash: !rule.set.includes("no_root_squash"), client, address: found ? found.address : host };
  };

  add("exportfs", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-o");
    rooted(sh, "could not open /var/lib/nfs/.etab.lock for locking: errno 13 (Permission denied)");
    if (opts.has("-r", "-a")) {
      if (opts.has("-u")) m.shared = [];
      else {
        m.shared = exportsOf(m).filter((one) => {
          if (m.files.has(one.path)) return true;
          io.err("exportfs: Failed to stat " + one.path + ": No such file or directory\n");
          return false;
        });
        if (opts.has("-v")) io.out(m.shared.flatMap((one) => one.clients.map((client) => "exporting " + client.who + ":" + one.path + "\n")).join(""));
      }
      return 0;
    }
    io.out((m.shared || []).flatMap((one) => one.clients.map((client) => one.path.padEnd(15) + "\t" + (client.who === "*" ? "<world>" : client.who) + (opts.has("-v") ? "(sync,wdelay,hide,no_subtree_check,sec=sys," + (client.set.includes("rw") ? "rw" : "ro") + ",secure," + (client.set.includes("no_root_squash") ? "no_root_squash" : "root_squash") + ",no_all_squash)" : "") + "\n")).join(""));
    return 0;
  }, { pkg: "nfs-utils", where: "/usr/sbin" });

  add("showmount", function (sh, args, io) {
    const opts = options(args);
    const host = opts.rest[0] || "localhost";
    const server = sh.m.world.machine(host) || (host === "localhost" ? sh.m : null);
    if (RHEL.resolve && !RHEL.resolve(sh.m, host)) throw new Fail("clnt_create: RPC: Unknown host");
    if (!server || !server.up) {
      io.err("clnt_create: RPC: Timed out\n");
      return 1;
    }
    if (RHEL.reach && !RHEL.reach(sh.m, host, { service: "rpc-bind", port: "111/tcp" })) {
      io.err("clnt_create: RPC: Unable to receive\n");
      return 1;
    }
    if (RHEL.reach && !RHEL.reach(sh.m, host, { service: "mountd", port: "20048/tcp" })) {
      io.err("rpc mount export: RPC: Unable to receive; errno = No route to host\n");
      return 1;
    }
    if (!server.active("nfs-server")) {
      io.err("clnt_create: RPC: Program not registered\n");
      return 1;
    }
    io.out("Export list for " + host + ":\n" + table((server.shared || []).map((one) => [one.path, one.clients.map((client) => client.who).join(",")])));
    return 0;
  }, { pkg: "nfs-utils", where: "/usr/sbin" });

  // ---------------------------------------------------------------- autofs

  // The maps: [{ base, direct, keys: [{ key, set, source }] }].
  function maps(m) {
    const found = [];
    const read = (path) => {
      for (const line of m.files.text(path).split("\n")) {
        const clean = line.replace(/#.*/, "").trim();
        const dir = /^\+dir:(\S+)/.exec(clean);
        if (dir && m.files.has(dir[1], "d")) for (const name of [...m.files.get(ROOT, dir[1]).kids.keys()].sort()) if (name.endsWith(".autofs")) read(dir[1] + "/" + name);
        const [, base, map] = /^(\/\S*)\s+(?:file:|program:)?(\/\S+)/.exec(clean) || [];
        if (!base) continue;
        const keys = m.files.text(map).split("\n").map((one) => /^\s*([^#\s]\S*)\s+(?:-(\S+)\s+)?(\S+)\s*$/.exec(one)).filter(Boolean).map(([, key, set = "", source]) => ({ key, set, source }));
        found.push({ base: base.replace(/(.)\/+$/, "$1"), map, direct: base === "/-", keys });
      }
    };
    read("/etc/auto.master");
    return found;
  }

  // Called for every path somebody uses. Mounts it first if autofs looks after it.
  function automount(m, path) {
    if (!m.auto || m.mounting) return;
    for (const { base, direct, keys } of m.auto) {
      const name = direct ? null : path.startsWith(base + "/") ? path.slice(base.length + 1).split("/")[0] : null;
      const hit = direct ? keys.find((one) => path === one.key || path.startsWith(one.key + "/")) : name && (keys.find((one) => one.key === name) || keys.find((one) => one.key === "*"));
      if (!hit) continue;
      const at = direct ? hit.key : base + "/" + name;
      if (m.files.mounts.some((one) => one.path === at && one.volume.kind !== "autofs")) continue;
      m.mounting = true;
      const held = !direct && m.files.mountAt(base);
      try {
        const source = hit.source.replace(/&/g, name || "").replace(/^:/, "");
        if (held && !held.volume.root.kids.has(name)) held.volume.root.kids.set(name, new RHEL.Node("d", { mode: 0o755, se: "autofs_t", time: m.world.now }));
        const type = (/fstype=(\w+)/.exec(hit.set) || [])[1] || "";
        mount(m, source, at, { type: type === "nfs4" ? "nfs" : type, set: hit.set.replace(/,?fstype=\w+/, "") });
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        if (held) held.volume.root.kids.delete(name);
        m.log("automount", "mount(nfs): nfs: mount failure " + hit.source.replace(/&/g, name || "") + " on " + at);
      } finally {
        m.mounting = false;
      }
    }
  }

  function autofsStart(m) {
    m.auto = maps(m);
    for (const { base, direct, map, keys } of m.auto) {
      for (const at of direct ? keys.map((one) => one.key) : [base]) {
        if (!m.files.has(at)) m.files.put(at, "", { type: "d" });
        if (!direct && !m.files.mountAt(at)) m.files.mounts.push({ path: at, volume: new Volume("autofs", { size: 0, se: "autofs_t" }), source: map, options: "rw,relatime,fd=6,pgrp=1840,timeout=300,minproto=5,maxproto=5,indirect,pipe_ino=29169" });
      }
    }
  }
  function autofsStop(m) {
    for (const { base, direct, keys } of m.auto || []) m.files.mounts = m.files.mounts.filter((one) => (direct ? !keys.some((key) => key.key === one.path) : !inside(one.path, base)));
    m.auto = null;
  }

  // ---------------------------------------------------------------- On a server

  const FSTAB = (m) => "\n#\n# /etc/fstab\n# Created by anaconda on Mon Jan 25 02:14:31 2027\n#\n# Accessible filesystems, by reference, are maintained under '/dev/disk/'.\n# See man pages fstab(5), findfs(8), mount(8) and/or blkid(8) for more info.\n#\n# After editing this file, run 'systemctl daemon-reload' to update systemd\n# units generated from this file.\n#\nUUID=" + m.own.root.fs.uuid + " /                       xfs     defaults        0 0\nUUID=" + m.own.boot.fs.uuid + " /boot                   xfs     defaults        0 0\nUUID=" + m.own.efi.fs.uuid + "          /boot/efi               vfat    umask=0077,shortname=winnt 0 2\nUUID=" + m.own.swap.fs.uuid + " none                    swap    defaults        0 0\n";

  // Mounts everything in /etc/fstab, as the server starts. Gives what it says, and sets `trouble` if it can't go on.
  function mountAll(m) {
    const said = [];
    for (const one of fstab(m)) {
      if (one.wrong) {
        said.push("systemd-fstab-generator: Failed to parse /etc/fstab line " + one.line);
        continue;
      }
      const set = one.options.split(",");
      if (one.type === "swap") {
        try {
          swapOn(m, one.source, { priority: (/pri=(-?\d+)/.exec(one.options) || [])[1] });
        } catch (error) {
          if (!(error instanceof Fail)) throw error;
          said.push("[DEPEND] Dependency failed for swap " + one.source + ".");
        }
        continue;
      }
      if (set.includes("noauto") || isMounted(m, one)) continue;
      const network = /^nfs/.test(one.type) || set.includes("_netdev");
      if (network && !m.netUp) {
        m.waiting = [...(m.waiting || []), one];
        continue;
      }
      const lost = /^(?:UUID|LABEL|PARTUUID|PARTLABEL)=|^\/dev\//.test(one.source) && !device(m, one.source);
      try {
        // systemd makes a missing mount point for itself.
        if (!lost && !m.files.has(one.path)) m.files.put(one.path, "", { type: "d" });
        mount(m, one.source, one.path, { type: one.type, set: one.options });
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        const [, tag, value] = /^(UUID|LABEL)=(.*)$/.exec(one.source) || [];
        const path = tag ? "/dev/disk/by-" + tag.toLowerCase() + "/" + value : one.source;
        said.push(lost ? "[ TIME ] Timed out waiting for device " + path + "." : "[FAILED] Failed to mount " + one.path + ".");
        if (lost) said.push("[DEPEND] Dependency failed for " + one.path + ".");
        m.log("systemd", (lost ? "Dependency failed for " : "Failed to mount ") + one.path + ".");
        if (!network && !set.includes("nofail")) {
          said.push("[DEPEND] Dependency failed for Local File Systems.");
          m.trouble = "fstab";
        }
      }
    }
    return said;
  }

  RHEL.part({
    setup(m, given) {
      Object.assign(m, { disks: new Map(), vgs: new Map(), swaps: [], own: {} });
      const disk = (name, size) => {
        const one = { kind: "disk", name, path: "/dev/" + name, size, table: null, parts: [], fs: null };
        m.disks.set(name, one);
        return one;
      };
      const vda = disk("vda", 20 * GB);
      for (const [name, size] of Object.entries(given.disks || { vdb: 10, vdc: 5 })) disk(name, size * GB);
      relabel(m, vda, "gpt");
      const efi = carve(m, vda, { start: MB, size: 600 * MB, title: "EFI System Partition", type: "uefi" });
      const boot = carve(m, vda, { start: 601 * MB, size: GB, type: "linux" });
      const pv = carve(m, vda, { start: 1625 * MB, size: 20 * GB - 1626 * MB, type: "lvm" });
      efi.fs = newFs(m, "vfat", efi.size);
      boot.fs = newFs(m, "xfs", boot.size);
      efi.fs.volume.used = 8 * MB;
      boot.fs.volume.used = 236 * MB;
      pv.fs = { type: "LVM2_member", uuid: id(m), label: "" };
      const vg = { name: "rhel", uuid: id(m), extent: 4 * MB, pvs: [pv], lvs: [], seq: 3 };
      m.vgs.set("rhel", vg);
      const make = (name, count) => {
        const one = { kind: "lvm", vg, lv: name, name, uuid: id(m), segs: [], fs: null, path: "/dev/mapper/rhel-" + name, time: m.world.now - 14 * 86400000 };
        settle(one, take(vg, count));
        vg.lvs.push(one);
        return one;
      };
      const swap = make("swap", 512);
      const base = make("root", freeOf(vg));
      swap.fs = { type: "swap", uuid: m.world.uuid(), label: "" };
      m.root.size = base.size;
      m.root.used = 2.1 * GB;
      base.fs = { type: "xfs", uuid: m.world.uuid(), label: "", volume: m.root, made: base.size };
      m.own = { efi, boot, swap, root: base };
      m.files.mounts[0].block = base;
      for (const path of ["/boot", "/boot/efi"]) m.files.put(path, "", { type: "d" });
      m.files.put("/etc/fstab", FSTAB(m));
      m.files.put("/etc/lvm/devices/system.devices", "# LVM uses devices listed in this file.\nVERSION=1.1.2\nIDTYPE=devname IDNAME=/dev/vda3 DEVNAME=/dev/vda3 PVID=" + pv.fs.uuid.replace(/-/g, "") + "\n", { mode: 0o600 });
      m.files.watch = (path) => automount(m, path);
      const push = (path, block, options_) => {
        m.files.put(path, "", { type: "d" });
        m.files.mounts.push({ path, volume: block.fs.volume, source: block.path, options: options_, block });
      };
      push("/boot", boot, USUAL.xfs);
      push("/boot/efi", efi, USUAL.vfat.replace("fmask=0022,dmask=0022", "fmask=0077,dmask=0077").replace("mixed", "winnt"));
      m.files.put("/boot/efi/EFI/redhat/grub.cfg", "");
      swapOn(m, swap.path);
      refresh(m);
    },
    boot(m) {
      if (m.files.mountAt("/dev")) return m.own.up ? [] : ((m.own.up = true), []);
      m.special();
      m.swaps = [];
      m.auto = null;
      m.waiting = [];
      refresh(m);
      return mountAll(m);
    },
    down(m) {
      m.own.up = true;
      m.netUp = false;
      autofsStop(m);
    },
    install(m, name) {
      if (name === "autofs") {
        m.files.put("/etc/auto.master", "#\n# Sample auto.master file\n# This is a 'master' automounter map and it has the following format:\n# mount-point [map-type[,format]:]map [options]\n# For details of the format look at auto.master(5).\n#\n/misc\t/etc/auto.misc\n#\n# NOTE: mounts done from a hosts map will be mounted with the\n#\t\"nosuid\" and \"nodev\" options unless the \"suid\" and \"dev\"\n#\toptions are explicitly given.\n#\n/net\t-hosts\n#\n# Include /etc/auto.master.d/*.autofs\n# To add an extra map using this mechanism you will need to add\n# two configuration items - one /etc/auto.master.d/extra.autofs file\n# (using the same line format as the auto.master file)\n# and a separate mount map (e.g. /etc/auto.extra or an auto.extra NIS map)\n# that is referred to by the extra.autofs file.\n#\n+dir:/etc/auto.master.d\n+auto.master\n");
        m.files.put("/etc/auto.misc", "#\n# This is an automounter map and it has the following format\n# key [ -mount-options-separated-by-comma ] location\n# Details may be found in the autofs(5) manpage\n\ncd\t\t-fstype=iso9660,ro,nosuid,nodev\t:/dev/cdrom\n");
        m.files.put("/etc/auto.master.d", "", { type: "d" });
      }
      if (name === "nfs-utils") m.files.put("/etc/exports", "");
    },
  });

  Object.assign(RHEL, { device, blocks, space, room, refreshDisks: refresh, fstab, mountOne: mount, unmount, mountAll, exportsOf, autofsStart, autofsStop, relabelDisk: relabel, carve, newFs, makeLv: null });
})(typeof globalThis === "undefined" ? window : globalThis);
