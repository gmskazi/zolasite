// A small Cisco IOS simulator for the CCNA guides. It has no page code: lab.js draws it.
//
// A Net holds devices and cables. A Shell is one console. Commands are written as patterns
// ("ip address <ip> <mask>"), and most of them only store a line of configuration. Everything
// else (which links are up, routes, neighbours, pings) is worked out from those lines when asked.
(function (root) {
  "use strict";

  // ---------------------------------------------------------------- Addresses
  // Both families are BigInts, so routing code doesn't care which one it has.

  const BITS = { 4: 32, 6: 128 };
  const maskOf = (len, fam) => ((1n << BigInt(len)) - 1n) << BigInt(BITS[fam] - len);
  const netOf = (addr, len, fam) => addr & maskOf(len, fam);
  const inNet = (addr, net, len, fam) => netOf(addr, len, fam) === netOf(net, len, fam);

  function parse4(text) {
    const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
    if (!parts || parts.slice(1).some((part) => +part > 255)) return null;
    return parts.slice(1).reduce((sum, part) => (sum << 8n) | BigInt(part), 0n);
  }

  const fmt4 = (n) => [24n, 16n, 8n, 0n].map((shift) => String((n >> shift) & 255n)).join(".");

  function parse6(text) {
    if (!/^[0-9a-f:]+$/i.test(text) || !text.includes(":") || text.split("::").length > 2) return null;
    const [head, tail] = text.split("::");
    const groups = (part) => (part ? part.split(":") : []);
    const left = groups(head);
    const right = tail === undefined ? [] : groups(tail);
    const gap = 8 - left.length - right.length;
    if (tail === undefined ? gap !== 0 : gap < 1) return null;
    const all = [...left, ...Array(gap).fill("0"), ...right];
    if (all.some((group) => !/^[0-9a-f]{1,4}$/i.test(group))) return null;
    return all.reduce((sum, group) => (sum << 16n) | BigInt("0x" + group), 0n);
  }

  function fmt6(n) {
    const groups = Array.from({ length: 8 }, (_, i) => ((n >> BigInt(112 - i * 16)) & 0xffffn).toString(16).toUpperCase());
    let best = { at: -1, size: 1 };
    for (let i = 0; i < 8; i++) {
      let size = 0;
      while (groups[i + size] === "0") size++;
      if (size > best.size) best = { at: i, size };
    }
    if (best.at < 0) return groups.join(":");
    return groups.slice(0, best.at).join(":") + "::" + groups.slice(best.at + best.size).join(":");
  }

  const fmt = (n, fam) => (fam === 4 ? fmt4(n) : fmt6(n));
  const hex = (n, digits) => n.toString(16).padStart(digits, "0");
  const fmtMac = (n) => hex(n, 12).replace(/(.{4})(.{4})(.{4})/, "$1.$2.$3");
  const eui64 = (mac) => {
    const flipped = mac ^ (2n << 40n);
    return ((flipped >> 24n) << 40n) | (0xfffen << 24n) | (flipped & 0xffffffn);
  };

  function maskLen(mask) {
    for (let len = 0; len <= 32; len++) if (maskOf(len, 4) === mask) return len;
    return null;
  }

  // ---------------------------------------------------------------- Names

  const IF_TYPES = ["GigabitEthernet", "FastEthernet", "Port-channel", "Vlan", "Loopback"];
  const SHORT = { GigabitEthernet: "Gi", FastEthernet: "Fa", "Port-channel": "Po", Vlan: "Vl", Loopback: "Lo" };
  const splitIf = (name) => /^([A-Za-z-]+)(.*)$/.exec(name).slice(1);
  const short = (name) => { const [type, num] = splitIf(name); return SHORT[type] + num; };
  const cdpName = (name) => { const [type, num] = splitIf(name); return type.slice(0, 3) + " " + num; };
  const parentIf = (name) => name.split(".")[0];
  const pad = (text, size) => String(text).padEnd(size);
  const cols = (cells, sizes) => cells.map((cell, i) => (sizes[i] ? pad(cell, sizes[i]) : cell)).join("").trimEnd();

  function vlanList(text) {
    const out = new Set();
    for (const part of text.split(",")) {
      const range = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (!range) return null;
      const from = +range[1];
      const to = +(range[2] || range[1]);
      if (from < 1 || to > 4094 || to < from) return null;
      for (let id = from; id <= to; id++) out.add(id);
    }
    return [...out].sort((a, b) => a - b);
  }

  function fmtVlans(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i++) {
      let end = i;
      while (ids[end + 1] === ids[end] + 1) end++;
      out.push(end - i > 1 ? ids[i] + "-" + ids[end] : ids.slice(i, end + 1).join(","));
      i = end;
    }
    return out.join(",") || "none";
  }

  // ---------------------------------------------------------------- Devices

  const MACS = {
    R1: 0x0c1a2b3c0100n, R2: 0x0c1a2b3c0200n, R3: 0x0c1a2b3c0300n, ISP: 0x0c1a2b3c0900n,
    SW1: 0x001122330001n, SW2: 0x001122330002n, SW3: 0x000a11220003n,
    WLC: 0x0c1a2b3c0500n, HV1: 0x0c1a2b3c0600n, AP1: 0x0c1a2b3c0700n, VM1: 0x005056a10001n, VM2: 0x005056a10002n, CTRL: 0x005079666820n,
    PC1: 0x005079666801n, PC2: 0x005079666802n, Laptop: 0x005079666803n, SRV1: 0x005079666810n,
  };

  // Features that are on until you turn them off, so "no ..." is what gets stored.
  const DEFAULT_ON = ["ip domain lookup", "cdp run", "cdp enable", "ip dhcp snooping information option", "ip http server", "switchport"];

  class Device {
    constructor(name, kind) {
      this.name = name;
      this.kind = kind;
      this.host = kind === "router" ? "Router" : kind === "switch" ? "Switch" : name;
      this.mac = MACS[name] || 0x0c1a2b3cff00n;
      this.sections = new Map([["", []]]);
      this.acls = new Map();
      this.secrets = {};
      this.macTable = new Map();
      this.arp = new Map();
      this.nat = [];
      this.leases = [];
      this.startup = null;
      this.keyBits = 0;
      this.log = [];
      this.clock = null;
      this.snmpUsers = new Map();
      this.ports = [];
      if (kind === "router") for (let i = 0; i < 4; i++) this.ports.push("GigabitEthernet0/" + i);
      if (kind === "switch") {
        for (let i = 1; i <= 24; i++) this.ports.push("FastEthernet0/" + i);
        this.ports.push("GigabitEthernet0/1", "GigabitEthernet0/2");
      }
      for (const port of this.ports) this.sections.set("interface " + port, kind === "router" ? ["shutdown"] : []);
      if (kind === "host") this.eth = { dhcp: false, ip: null, len: 24, gw: null, dns: null, v6: null };
    }

    lines(section) { return this.sections.get(section) || []; }
    has(section, line) { return this.lines(section).includes(line); }
    iface(name) { return "interface " + name; }

    get(section, prefix) {
      const line = this.lines(section).find((item) => item === prefix || item.startsWith(prefix + " "));
      return line === undefined ? null : line.slice(prefix.length + 1);
    }

    all(section, prefix) {
      return this.lines(section).filter((item) => item.startsWith(prefix + " ")).map((item) => item.slice(prefix.length + 1));
    }

    put(section, line, key, many) {
      if (!this.sections.has(section)) this.sections.set(section, []);
      const lines = this.sections.get(section);
      const off = lines.indexOf("no " + line);
      if (off >= 0) lines.splice(off, 1);
      if (DEFAULT_ON.includes(line)) return;
      const at = many ? lines.indexOf(line) : lines.findIndex((item) => item === key || item.startsWith(key + " "));
      if (at < 0) lines.push(line);
      else lines[at] = line;
    }

    drop(section, prefix) {
      if (!this.sections.has(section)) return;
      const kept = this.lines(section).filter((item) => item !== prefix && !item.startsWith(prefix + " "));
      this.sections.set(section, kept);
      if (DEFAULT_ON.includes(prefix)) kept.push("no " + prefix);
    }

    portNumber(port) {
      const [type, num] = splitIf(port);
      const last = +num.split("/").pop();
      return type === "Port-channel" ? 55 + last : type === "GigabitEthernet" ? 24 + last : last;
    }

    macOf(name) {
      const index = this.ports.indexOf(parentIf(name));
      return this.kind === "router" ? this.mac + BigInt(Math.max(index, 0)) : this.mac;
    }

    vlans() {
      const ids = [...this.sections.keys()].filter((key) => key.startsWith("vlan ")).map((key) => +key.slice(5));
      return [...new Set([1, ...ids])].sort((a, b) => a - b);
    }
  }

  // ---------------------------------------------------------------- Network

  class Net {
    constructor(lab) {
      this.devices = {};
      this.events = [];
      this.cables = [];
      this.natPort = 1024;
      this.pingId = 1;
      for (const [name, kind] of Object.entries(lab.devices)) this.devices[name] = new Device(name, kind);
      for (const cable of lab.cables) {
        const [a, b] = cable.split(" - ").map((end) => {
          const [name, port] = end.trim().split(" ");
          return { dev: this.devices[name], port: port ? parseIf([{ text: port }], 0).name : "eth0" };
        });
        this.cables.push([a, b]);
      }
      for (const [name, eth] of Object.entries(lab.hosts || {})) {
        const host = this.devices[name].eth;
        host.dhcp = Boolean(eth.dhcp);
        if (eth.ip) host.ip = parse4(eth.ip);
        if (eth.gateway) host.gw = parse4(eth.gateway);
        if (eth.dns) host.dns = parse4(eth.dns);
        if (eth.ipv6) host.v6 = parse6(eth.ipv6);
        // A Linux machine gets its own commands, and `ntp` is the stratum of the clock it shares.
        Object.assign(this.devices[name], { linux: Boolean(eth.linux), stratum: eth.ntp || 0 });
      }
      for (const [name, files] of Object.entries(lab.files || {})) this.devices[name].files = files;
      // Files copied off a device, by "address/name".
      this.copied = new Map();
      this.records = lab.records || {};
      for (const [name, text] of Object.entries(lab.setup || {})) {
        const shell = new Shell(this, name);
        shell.mode = "config";
        for (const line of text.split("\n")) if (line.trim()) shell.run(line);
      }
      for (const device of Object.values(this.devices)) {
        if (device.kind !== "host") device.startup = lab.setup && lab.setup[device.name] ? running(device) : null;
        if (device.eth && device.eth.dhcp) this.dhcp(device);
      }
      this.events = [];
      this.began = Date.now();
      for (const [name, lines] of Object.entries(lab.logs || {})) this.devices[name].log = lines.map((text) => ({ text }));
      // From here on, every change is logged.
      this.ready = true;
    }

    // ---- Links

    peer(dev, port) {
      for (const [a, b] of this.cables) {
        if (a.dev === dev && a.port === port) return b;
        if (b.dev === dev && b.port === port) return a;
      }
      return null;
    }

    adminUp(dev, port) { return dev.kind === "host" || !dev.has("interface " + port, "shutdown"); }

    portUp(dev, port) {
      const peer = this.peer(dev, port);
      return Boolean(peer) && this.adminUp(dev, port) && this.adminUp(peer.dev, peer.port);
    }

    // ---- Switching

    trunking(sw, port) {
      const mode = sw.get("interface " + port, "switchport mode");
      if (mode === "trunk") return true;
      if (mode === "access") return false;
      const peer = this.peer(sw, port);
      if (!peer || peer.dev.kind !== "switch") return false;
      const other = "interface " + peer.port;
      if (peer.dev.has(other, "switchport nonegotiate")) return false;
      const theirs = peer.dev.get(other, "switchport mode") || "dynamic auto";
      return theirs === "trunk" || theirs === "dynamic desirable" || (mode === "dynamic desirable" && theirs !== "access");
    }

    accessVlan(sw, port) { return +(sw.get("interface " + port, "switchport access vlan") || 1); }
    nativeVlan(sw, port) { return +(sw.get("interface " + port, "switchport trunk native vlan") || 1); }

    allowed(sw, port) {
      const list = sw.get("interface " + port, "switchport trunk allowed vlan");
      return list === null ? null : list === "none" ? [] : vlanList(list);
    }

    // The tag a frame in this VLAN leaves with: a number, null for untagged, or undefined if it can't leave.
    egress(sw, port, vlan) {
      if (!this.trunking(sw, port)) return vlan === this.accessVlan(sw, port) ? null : undefined;
      const allowed = this.allowed(sw, port);
      if (allowed && !allowed.includes(vlan)) return undefined;
      return vlan === this.nativeVlan(sw, port) ? null : vlan;
    }

    ingress(sw, port, tag) {
      let vlan;
      if (this.trunking(sw, port)) {
        vlan = tag === null ? this.nativeVlan(sw, port) : tag;
        const allowed = this.allowed(sw, port);
        if (allowed && !allowed.includes(vlan)) return undefined;
      } else {
        if (tag !== null) return undefined;
        vlan = this.accessVlan(sw, port);
      }
      return sw.vlans().includes(vlan) ? vlan : undefined;
    }

    carries(sw, port, vlan) {
      return sw.vlans().includes(vlan) && this.egress(sw, port, vlan) !== undefined;
    }

    // ---- EtherChannel. Flags are the ones `show etherchannel summary` prints.

    member(sw, port) {
      const text = sw.get("interface " + port, "channel-group");
      return text ? { group: +text.split(" ")[0], mode: text.split(" ")[2] } : null;
    }

    members(sw, group) {
      return sw.ports.filter((port) => { const m = this.member(sw, port); return m && m.group === group; });
    }

    matchesGroup(sw, port) {
      const wanted = (item) => sw.lines("interface " + item).filter((line) => /^(switchport|speed|duplex)/.test(line)).sort().join("|");
      return wanted(port) === wanted(this.members(sw, this.member(sw, port).group)[0]);
    }

    flag(sw, port) {
      const mine = this.member(sw, port);
      if (!this.portUp(sw, port)) return "D";
      if (!this.matchesGroup(sw, port)) return "s";
      const peer = this.peer(sw, port);
      const theirs = peer.dev.kind === "switch" ? this.member(peer.dev, peer.port) : null;
      if (mine.mode === "on") return theirs && theirs.mode !== "on" ? "s" : "P";
      if (!theirs || theirs.mode === "on" || (mine.mode === "passive" && theirs.mode === "passive")) return "I";
      return this.matchesGroup(peer.dev, peer.port) ? "P" : "w";
    }

    bundled(sw, port) { return Boolean(this.member(sw, port)) && this.flag(sw, port) === "P"; }
    logical(sw, port) { return this.bundled(sw, port) ? "Port-channel" + this.member(sw, port).group : port; }
    carrying(sw, port) { return this.portUp(sw, port) && !(this.member(sw, port) && /[sw]/.test(this.flag(sw, port))); }

    // ---- Spanning tree

    bridge(sw, vlan) {
      const priority = +(sw.get("", "spanning-tree vlan " + vlan + " priority") || 32768) + vlan;
      return { priority, id: (BigInt(priority) << 48n) | sw.mac };
    }

    stp(vlan) {
      const switches = Object.values(this.devices).filter((dev) => dev.kind === "switch" && dev.vlans().includes(vlan));
      const links = new Map();
      for (const [a, b] of this.cables) {
        if (a.dev.kind !== "switch" || b.dev.kind !== "switch") continue;
        if (!this.carrying(a.dev, a.port) || !this.carrying(b.dev, b.port)) continue;
        if (!this.carries(a.dev, a.port, vlan) || !this.carries(b.dev, b.port, vlan)) continue;
        const ends = [a, b].map((end) => ({ sw: end.dev, port: this.logical(end.dev, end.port) }));
        const key = ends.map((end) => end.sw.name + end.port).join("|");
        const slow = [a, b].some((end) => end.port.startsWith("Fast"));
        if (!links.has(key)) links.set(key, { ends, slow, size: 0 });
        links.get(key).size++;
      }
      for (const link of links.values()) {
        link.cost = link.slow ? [19, 12, 9, 8][link.size - 1] : [4, 3, 3, 3][link.size - 1];
      }

      const broken = new Set();
      for (;;) {
        const live = [...links.values()].filter((link) => !link.ends.some((end) => broken.has(end.sw.name + end.port)));
        const result = this.stpRoles(vlan, switches, live);
        const bad = live.flatMap((link) => link.ends).find((end) =>
          end.sw.get("interface " + end.port, "spanning-tree guard") === "root" && result.roles[end.sw.name][end.port].role !== "Desg");
        if (!bad) {
          for (const key of broken) {
            const link = [...links.values()].find((item) => item.ends.some((end) => end.sw.name + end.port === key));
            for (const end of link.ends) {
              result.roles[end.sw.name][end.port] = { role: "Desg", state: end.sw.name + end.port === key ? "BKN*" : "FWD", cost: link.cost, link };
            }
          }
          return result;
        }
        broken.add(bad.sw.name + bad.port);
      }
    }

    stpRoles(vlan, switches, links) {
      const ids = Object.fromEntries(switches.map((sw) => [sw.name, this.bridge(sw, vlan).id]));
      const roles = Object.fromEntries(switches.map((sw) => [sw.name, {}]));
      const roots = {};
      const dist = {};
      const done = new Set();
      // A cut-off switch is the root of its own part of the network.
      for (const start of [...switches].sort((a, b) => (ids[a.name] < ids[b.name] ? -1 : 1))) {
        if (done.has(start.name)) continue;
        const group = [start];
        done.add(start.name);
        for (const sw of group) {
          for (const link of links) {
            const side = link.ends.findIndex((end) => end.sw === sw);
            if (side < 0) continue;
            const next = link.ends[1 - side].sw;
            if (!done.has(next.name)) { done.add(next.name); group.push(next); }
          }
        }
        for (const sw of group) { roots[sw.name] = start; dist[sw.name] = sw === start ? 0 : Infinity; }
        for (let pass = 0; pass < group.length; pass++) {
          for (const link of links) {
            const [a, b] = link.ends.map((end) => end.sw.name);
            if (dist[a] === undefined || dist[b] === undefined) continue;
            dist[b] = Math.min(dist[b], dist[a] + link.cost);
            dist[a] = Math.min(dist[a], dist[b] + link.cost);
          }
        }
      }
      const better = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
      const rootPort = {};
      for (const sw of switches) {
        if (roots[sw.name] === sw) continue;
        for (const link of links) {
          const side = link.ends.findIndex((end) => end.sw === sw);
          if (side < 0) continue;
          const far = link.ends[1 - side];
          const rank = [dist[far.sw.name] + link.cost, ids[far.sw.name], far.sw.portNumber(far.port)];
          if (!rootPort[sw.name] || better(rank, rootPort[sw.name].rank)) rootPort[sw.name] = { rank, port: link.ends[side].port };
        }
      }
      for (const link of links) {
        const rank = link.ends.map((end) => [dist[end.sw.name], ids[end.sw.name], end.sw.portNumber(end.port)]);
        const winner = better(rank[0], rank[1]) ? 0 : 1;
        link.ends.forEach((end, side) => {
          const isRoot = rootPort[end.sw.name] && rootPort[end.sw.name].port === end.port;
          const role = isRoot ? "Root" : side === winner ? "Desg" : "Altn";
          roles[end.sw.name][end.port] = { role, state: role === "Altn" ? "BLK" : "FWD", cost: link.cost, link };
        });
      }
      return { roots, dist, roles, rootPort };
    }

    // ---- Layer 2: who hears a frame sent from here?

    // from: { dev, name, tag } for a router or host, or { dev, vlan } for a switch's own interface.
    domain(from) {
      const found = [];
      const seen = new Set();
      const queue = [];
      const trees = {};
      const forwards = (sw, port, vlan) => {
        const peer = this.peer(sw, port);
        if (!peer || peer.dev.kind !== "switch") return true;
        trees[vlan] = trees[vlan] || this.stp(vlan);
        const state = (trees[vlan].roles[sw.name] || {})[this.logical(sw, port)];
        return Boolean(state) && state.state === "FWD";
      };
      const arrive = (end, tag) => {
        if (end.dev.kind !== "switch") {
          for (const item of this.interfaces(end.dev)) {
            if (item.up && item.phys === end.port && item.tag === tag) found.push(item);
          }
          return;
        }
        if (!this.carrying(end.dev, end.port)) return;
        const vlan = this.ingress(end.dev, end.port, tag);
        if (vlan === undefined || !forwards(end.dev, end.port, vlan)) return;
        visit(end.dev, vlan, end.port);
      };
      const visit = (sw, vlan, port) => {
        const key = sw.name + "/" + vlan;
        if (seen.has(key)) return;
        seen.add(key);
        queue.push({ sw, vlan, port });
      };

      if (from.vlan) visit(from.dev, from.vlan, null);
      else if (this.portUp(from.dev, from.phys)) arrive(this.peer(from.dev, from.phys), from.tag);

      const path = [];
      while (queue.length) {
        const here = queue.shift();
        path.push(here);
        for (const item of this.interfaces(here.sw)) {
          if (item.up && item.vlan === here.vlan && !(from.vlan && item.dev === from.dev)) found.push(item);
        }
        for (const port of here.sw.ports) {
          if (port === here.port || !this.carrying(here.sw, port) || !this.carries(here.sw, port, here.vlan)) continue;
          if (!forwards(here.sw, port, here.vlan)) continue;
          arrive(this.peer(here.sw, port), this.egress(here.sw, port, here.vlan));
        }
      }
      return { found, path };
    }

    learn(from) {
      const mac = from.dev.macOf(from.name);
      for (const hop of this.domain(from).path) {
        if (hop.port) hop.sw.macTable.set(hop.vlan + " " + fmtMac(mac), this.logical(hop.sw, hop.port));
      }
    }

    // ---- Layer 3 interfaces

    interfaces(dev) {
      if (dev.kind === "host") {
        const eth = dev.eth;
        const item = { dev, name: "eth0", phys: "eth0", tag: null, up: this.portUp(dev, "eth0"), v4: [], v6: [], ll: 0xfe80n << 112n | eui64(dev.mac) };
        if (eth.ip) item.v4.push({ addr: eth.ip, len: eth.len });
        if (eth.v6) item.v6.push({ addr: eth.v6, len: 64 });
        return [item];
      }
      const out = [];
      for (const key of dev.sections.keys()) {
        if (!key.startsWith("interface ")) continue;
        const name = key.slice(10);
        const [type, num] = splitIf(name);
        if (dev.kind === "switch" && type !== "Vlan") continue;
        const item = { dev, name, phys: parentIf(name), tag: null, v4: [], v6: [], ll: null };
        item.admin = !dev.has(key, "shutdown");
        if (type === "Loopback") item.up = item.admin;
        else if (type === "Vlan") {
          item.vlan = +num;
          item.up = item.admin && dev.vlans().includes(item.vlan) &&
            dev.ports.some((port) => this.carrying(dev, port) && this.carries(dev, port, item.vlan));
        } else {
          item.admin = item.admin && !dev.has("interface " + item.phys, "shutdown");
          item.up = item.admin && this.portUp(dev, item.phys);
          if (name.includes(".")) {
            const tag = dev.get(key, "encapsulation dot1q");
            item.tag = tag === null ? undefined : tag.endsWith("native") ? null : +tag;
          }
        }
        const v4 = dev.get(key, "ip address");
        if (v4 && v4 !== "dhcp") {
          const [addr, mask] = v4.split(" ");
          item.v4.push({ addr: parse4(addr), len: maskLen(parse4(mask)) });
        }
        const mac = dev.macOf(name);
        for (const text of dev.all(key, "ipv6 address")) {
          if (text.endsWith("link-local")) { item.ll = parse6(text.split(" ")[0]); continue; }
          const [prefix, len] = text.split(" ")[0].split("/");
          const base = parse6(prefix);
          item.v6.push({ addr: text.endsWith("eui-64") ? netOf(base, 64, 6) | eui64(mac) : base, len: +len });
        }
        if (!item.ll && item.v6.length) item.ll = (0xfe80n << 112n) | eui64(mac);
        out.push(item);
      }
      return out;
    }

    ifaceOf(dev, name) { return this.interfaces(dev).find((item) => item.name === name); }
    addrs(item, fam) { return fam === 4 ? item.v4 : item.v6; }
    owns(dev, addr, fam) {
      return this.interfaces(dev).find((item) => item.up && (this.addrs(item, fam).some((a) => a.addr === addr) || (fam === 6 && item.ll === addr)));
    }

    // Who on this link has the address?
    arp(from, addr, fam) {
      if (from.name.startsWith("Loopback") || !from.up) return null;
      const target = this.domain(from).found.find((item) =>
        this.addrs(item, fam).some((a) => a.addr === addr) || (fam === 6 && item.ll === addr));
      if (!target) return null;
      const known = from.dev.arp.has(fam + " " + fmt(addr, fam));
      this.learn(from);
      this.learn(target);
      from.dev.arp.set(fam + " " + fmt(addr, fam), { mac: fmtMac(target.dev.macOf(target.name)), name: from.name });
      const back = this.addrs(from, fam)[0];
      if (back) target.dev.arp.set(fam + " " + fmt(back.addr, fam), { mac: fmtMac(from.dev.macOf(from.name)), name: target.name });
      return { item: target, fresh: !known };
    }

    // ---- Routing

    routes(dev, fam, withoutOspf) {
      const table = [];
      const add = (route) => {
        const same = table.findIndex((item) => item.net === route.net && item.len === route.len);
        if (same < 0) table.push(route);
        else if (route.ad < table[same].ad || (route.ad === table[same].ad && route.metric < table[same].metric)) table[same] = route;
      };
      const items = this.interfaces(dev).filter((item) => item.up);
      for (const item of items) {
        for (const { addr, len } of this.addrs(item, fam)) {
          if (len < BITS[fam]) add({ code: "C", net: netOf(addr, len, fam), len, ad: 0, metric: 0, out: item.name });
          add({ code: len < BITS[fam] ? "L" : "C", net: addr, len: BITS[fam], ad: 0, metric: 0, out: item.name, own: true });
        }
      }
      if (dev.kind === "switch") {
        const gateway = dev.get("", "ip default-gateway");
        if (gateway && fam === 4) add({ code: "S", net: 0n, len: 0, ad: 1, metric: 0, nh: parse4(gateway), out: this.outFor(items, parse4(gateway), 4) });
        return table.filter((route) => route.out);
      }
      for (const text of dev.all("", fam === 4 ? "ip route" : "ipv6 route")) {
        const words = text.split(" ");
        const route = { code: "S", metric: 0, ad: 1 };
        if (fam === 4) {
          route.net = parse4(words[0]);
          route.len = maskLen(parse4(words[1]));
          words.splice(0, 2);
        } else {
          const [net, len] = words.shift().split("/");
          route.net = parse6(net);
          route.len = +len;
        }
        const parse = fam === 4 ? parse4 : parse6;
        if (parse(words[0]) === null) route.out = words.shift();
        if (words.length && parse(words[0]) !== null) route.nh = parse(words.shift());
        if (words.length) route.ad = +words[0];
        if (route.out) { if (!items.some((item) => item.name === route.out)) continue; }
        else route.out = this.outFor(items, route.nh, fam);
        if (route.out) add(route);
      }
      if (!withoutOspf) for (const route of this.ospfRoutes(dev, fam)) add(route);
      return table;
    }

    outFor(items, addr, fam) {
      const item = items.find((one) => this.addrs(one, fam).some((a) => inNet(addr, a.addr, a.len, fam)));
      return item ? item.name : null;
    }

    lookup(dev, addr, fam) {
      return this.routes(dev, fam)
        .filter((route) => inNet(addr, route.net, route.len, fam))
        .sort((a, b) => b.len - a.len)[0] || null;
    }

    // ---- OSPF

    ospfProcess(dev, fam) {
      const wanted = fam === 4 ? /^router ospf (\d+)$/ : /^(?:ipv6 router ospf|router ospfv3) (\d+)$/;
      const key = [...dev.sections.keys()].find((item) => wanted.test(item));
      if (!key || dev.kind !== "router") return null;
      if (fam === 6 && !dev.has("", "ipv6 unicast-routing")) return null;
      const set = dev.get(key, "router-id");
      const items = this.interfaces(dev).filter((item) => item.up && item.v4.length);
      const highest = (list) => list.map((item) => item.v4[0].addr).sort((a, b) => (a < b ? 1 : -1))[0];
      const id = set ? parse4(set) : highest(items.filter((item) => item.name.startsWith("Loop"))) || highest(items);
      return id ? { key, id, process: +wanted.exec(key)[1] } : null;
    }

    ospfInterfaces(dev, fam) {
      const ospf = this.ospfProcess(dev, fam);
      if (!ospf) return [];
      const reference = +(dev.get(ospf.key, "auto-cost reference-bandwidth") || 100);
      const quiet = dev.has(ospf.key, "passive-interface default");
      const out = [];
      for (const item of this.interfaces(dev)) {
        if (!item.up || !this.addrs(item, fam).length) continue;
        const section = "interface " + item.name;
        let area = null;
        if (fam === 4) {
          const direct = dev.get(section, "ip ospf " + ospf.process + " area");
          if (direct !== null) area = direct;
          for (const text of dev.all(ospf.key, "network")) {
            const [net, wild, , id] = text.split(" ");
            const care = ~parse4(wild) & 0xffffffffn;
            if (area === null && (item.v4[0].addr & care) === (parse4(net) & care)) area = id;
          }
        } else {
          area = dev.get(section, "ipv6 ospf " + ospf.process + " area");
          if (area === null) area = dev.get(section, "ospfv3 " + ospf.process + " ipv6 area");
        }
        if (area === null) continue;
        const passive = quiet ? !dev.has(ospf.key, "no passive-interface " + item.name) : dev.has(ospf.key, "passive-interface " + item.name);
        const word = fam === 4 ? "ip ospf " : "ipv6 ospf ";
        const loop = item.name.startsWith("Loop");
        out.push({
          item, area, passive: passive || loop, id: ospf.id,
          cost: +(dev.get(section, word + "cost") || (loop ? 1 : Math.max(1, Math.floor(reference / 1000)))),
          priority: +(dev.get(section, word + "priority") || 1),
          network: dev.get(section, word + "network") || "broadcast",
          hello: dev.get(section, word + "hello-interval") || "10",
          dead: dev.get(section, word + "dead-interval") || String(4 * +(dev.get(section, word + "hello-interval") || 10)),
        });
      }
      return out;
    }

    ospfNeighbors(dev, fam) {
      const out = [];
      for (const mine of this.ospfInterfaces(dev, fam)) {
        if (mine.passive) continue;
        const group = [mine];
        for (const item of this.domain(mine.item).found) {
          if (item.dev.kind !== "router") continue;
          const theirs = this.ospfInterfaces(item.dev, fam).find((one) => one.item.name === item.name);
          if (!theirs || theirs.passive || theirs.area !== mine.area || theirs.id === mine.id) continue;
          if (theirs.hello !== mine.hello || theirs.dead !== mine.dead) continue;
          if (fam === 4) {
            const [a, b] = [mine.item.v4[0], theirs.item.v4[0]];
            if (!inNet(b.addr, a.addr, a.len, 4) || (a.len !== b.len && mine.network !== "point-to-point")) continue;
          }
          group.push(theirs);
        }
        const ranked = group.filter((one) => one.priority > 0).sort((a, b) => b.priority - a.priority || (a.id < b.id ? 1 : -1));
        const role = (one) => (mine.network === "point-to-point" ? "  -" : one === ranked[0] ? "DR" : one === ranked[1] ? "BDR" : "DROTHER");
        mine.role = role(mine);
        for (const one of group.slice(1)) {
          const full = mine.network === "point-to-point" || [mine, one].some((x) => /^B?DR$/.test(role(x)));
          // Different network types look connected, but no routes are learned.
          out.push({ mine, theirs: one, role: role(one), state: full ? "FULL" : "2WAY", usable: full && one.network === mine.network });
        }
        if (group.length === 1) mine.role = mine.network === "point-to-point" ? "P2P" : "DR";
      }
      return out;
    }

    ospfRoutes(dev, fam) {
      if (!this.ospfProcess(dev, fam)) return [];
      const best = new Map([[dev.name, { cost: 0 }]]);
      const queue = [dev];
      while (queue.length) {
        queue.sort((a, b) => best.get(a.name).cost - best.get(b.name).cost);
        const here = queue.shift();
        for (const near of this.ospfNeighbors(here, fam)) {
          if (!near.usable) continue;
          const next = near.theirs.item.dev;
          const cost = best.get(here.name).cost + near.mine.cost;
          if (best.has(next.name) && best.get(next.name).cost <= cost) continue;
          const first = best.get(here.name).nh ? best.get(here.name)
            : { nh: fam === 4 ? near.theirs.item.v4[0].addr : near.theirs.item.ll, out: near.mine.item.name };
          best.set(next.name, { cost, nh: first.nh, out: first.out });
          queue.push(next);
        }
      }
      const routes = [];
      for (const [name, path] of best) {
        if (name === dev.name) continue;
        const other = this.devices[name];
        for (const one of this.ospfInterfaces(other, fam)) {
          for (const { addr, len } of this.addrs(one.item, fam)) {
            routes.push({ code: "O", net: netOf(addr, len, fam), len, ad: 110, metric: path.cost + one.cost, nh: path.nh, out: path.out });
          }
        }
        const process = this.ospfProcess(other, fam);
        const announce = other.get(process.key, "default-information originate");
        if (announce !== null && (announce === "always" || this.routes(other, fam, true).some((route) => route.len === 0))) {
          routes.push({ code: "O*E2", net: 0n, len: 0, ad: 110, metric: 1, nh: path.nh, out: path.out });
        }
      }
      return routes;
    }

    // ---- Access lists

    aclAllows(dev, name, packet, count) {
      const acl = dev.acls.get(name);
      if (!acl || !acl.entries.some((entry) => entry.action)) return true;
      for (const entry of acl.entries) {
        if (!entry.action || !this.aclMatch(entry, packet)) continue;
        if (count) entry.hits += count;
        return entry.action === "permit";
      }
      return false;
    }

    aclMatch(entry, packet) {
      const addr = (rule, value) => ((rule.addr ^ value) & (~rule.wild & 0xffffffffn)) === 0n;
      const port = (rule, value) => !rule || (value !== undefined && rule.test(value));
      if (entry.proto && entry.proto !== "ip" && entry.proto !== packet.proto) return false;
      return addr(entry.src, packet.src) && (!entry.dst || addr(entry.dst, packet.dst)) &&
        port(entry.sport, packet.sport) && port(entry.dport, packet.dport);
    }

    filter(item, way, packet, fam) {
      if (fam !== 4 || item.dev.kind !== "router") return true;
      const applied = item.dev.all("interface " + item.name, "ip access-group").find((text) => text.endsWith(" " + way));
      return !applied || this.aclAllows(item.dev, applied.split(" ")[0], packet, 1);
    }

    // ---- NAT

    natSide(item) { return item.dev.get("interface " + item.name, "ip nat"); }

    natOut(dev, packet) {
      const show = (addr, port) => fmt4(addr) + (port === undefined ? "" : ":" + port);
      for (const text of dev.all("", "ip nat inside source static")) {
        const words = text.split(" ");
        if (/^(tcp|udp)$/.test(words[0])) {
          if (words[0] === packet.proto && parse4(words[1]) === packet.src && +words[2] === packet.sport) {
            packet.src = parse4(words[3]);
            packet.sport = +words[4];
            return true;
          }
        } else if (parse4(words[0]) === packet.src) {
          packet.src = parse4(words[1]);
          return true;
        }
      }
      for (const text of dev.all("", "ip nat inside source list")) {
        const [name, kind, target, overload] = text.split(" ");
        if (!dev.acls.has(name) || !this.aclAllows(dev, name, { ...packet, proto: "ip" }, 1)) continue;
        const known = dev.nat.find((one) => one.proto === packet.proto && one.il === packet.src && one.ilp === packet.sport && one.og === packet.dst);
        if (known) { packet.src = known.ig; packet.sport = known.igp; return true; }
        let ig = null;
        if (kind === "interface") {
          const item = this.ifaceOf(dev, target);
          ig = item && item.v4.length ? item.v4[0].addr : null;
        } else {
          const pool = dev.get("", "ip nat pool " + target);
          if (!pool) return false;
          const [from, to] = pool.split(" ").map(parse4);
          const mine = dev.nat.find((one) => one.il === packet.src && one.pool === target);
          if (mine) ig = mine.ig;
          for (let addr = from; ig === null && addr <= to; addr++) if (!dev.nat.some((one) => one.ig === addr)) ig = addr;
          if (ig === null && overload) ig = from;
        }
        if (ig === null) return false;
        const taken = dev.nat.some((one) => one.proto === packet.proto && one.ig === ig && one.igp === packet.sport);
        const igp = overload && taken ? this.natPort++ : packet.sport;
        const entry = { proto: packet.proto, ig, igp, il: packet.src, ilp: packet.sport, og: packet.dst, ogp: packet.dport, pool: kind === "pool" ? target : null };
        entry.text = [show(ig, igp), show(entry.il, entry.ilp), show(entry.og, entry.ogp)];
        dev.nat.push(entry);
        packet.src = ig;
        packet.sport = igp;
        return true;
      }
      return true;
    }

    natIn(dev, packet) {
      const known = dev.nat.find((one) => one.proto === packet.proto && one.ig === packet.dst && one.igp === packet.dport && one.og === packet.src);
      if (known) { packet.dst = known.il; packet.dport = known.ilp; return; }
      for (const text of dev.all("", "ip nat inside source static")) {
        const words = text.split(" ");
        if (/^(tcp|udp)$/.test(words[0])) {
          if (words[0] === packet.proto && parse4(words[3]) === packet.dst && +words[4] === packet.dport) {
            packet.dst = parse4(words[1]);
            packet.dport = +words[2];
            return;
          }
        } else if (parse4(words[1]) === packet.dst) { packet.dst = parse4(words[0]); return; }
      }
    }

    // ---- Moving a packet

    source(dev, dst, fam) {
      const step = this.nextHop(dev, dst, fam);
      if (!step) return null;
      if (fam === 6 && dst >> 118n === 0x3fan) return step.item.ll;
      const addr = this.addrs(step.item, fam)[0];
      return addr ? addr.addr : null;
    }

    nextHop(dev, dst, fam) {
      if (dev.kind === "host") {
        const [item] = this.interfaces(dev);
        if (!item.up) return null;
        const mine = fam === 6 ? this.slaac(dev, item) : item;
        const near = this.addrs(mine, fam).some((a) => inNet(dst, a.addr, a.len, fam));
        const gateway = fam === 4 ? dev.eth.gw : mine.gw;
        // A gateway outside the PC's own network can't be used.
        if (!near && (!gateway || (fam === 4 && !item.v4.some((a) => inNet(gateway, a.addr, a.len, 4))))) return null;
        return { item: mine, nh: near ? dst : gateway };
      }
      const route = this.lookup(dev, dst, fam);
      if (!route) return null;
      return { item: this.ifaceOf(dev, route.out), nh: route.nh === undefined ? dst : route.nh };
    }

    // Hosts make their own IPv6 address from a router's advertisement.
    slaac(dev, item) {
      const mine = { ...item, v6: [...item.v6], gw: null };
      for (const other of this.domain(item).found) {
        if (other.dev.kind !== "router" || !other.dev.has("", "ipv6 unicast-routing")) continue;
        const prefix = other.v6.find((a) => a.len === 64);
        if (!prefix) continue;
        mine.gw = other.ll;
        if (!mine.v6.length) mine.v6.push({ addr: netOf(prefix.addr, 64, 6) | ((dev.mac * 0x9e3779b97f4an) & 0xffffffffffffffffn), len: 64 });
        break;
      }
      return mine;
    }

    ownsPacket(dev, dst, fam) {
      if (dev.kind === "host" && fam === 6) return this.slaac(dev, this.interfaces(dev)[0]).v6.some((a) => a.addr === dst);
      return Boolean(this.owns(dev, dst, fam));
    }

    walk(start, packet, fam) {
      const hops = [];
      let dev = start;
      let fresh = false;
      for (let ttl = 0; ttl < 30; ttl++) {
        if (this.ownsPacket(dev, packet.dst, fam)) return { ok: true, dev, hops, fresh };
        if (dev !== start && dev.kind !== "router") return { ok: false, why: "drop", dev, hops, fresh };
        if (fam === 6 && dev !== start && !dev.has("", "ipv6 unicast-routing")) return { ok: false, why: "drop", dev, hops, fresh };
        const step = this.nextHop(dev, packet.dst, fam);
        if (!step) return { ok: false, why: "noroute", dev, hops, fresh };
        const inside = hops.length ? hops[hops.length - 1].item : null;
        if (fam === 4 && dev.kind === "router" && this.natSide(step.item) === "outside" && inside && this.natSide(inside) === "inside") {
          if (!this.natOut(dev, packet)) return { ok: false, why: "drop", dev, hops, fresh };
        }
        if (dev !== start && !this.filter(step.item, "out", packet, fam)) return { ok: false, why: "acl", dev, hops, fresh };
        const next = this.arp(step.item, step.nh, fam) || this.arpV6Host(step, fam);
        if (!next) return { ok: false, why: "noarp", dev, hops, fresh };
        fresh = fresh || next.fresh;
        dev = next.item.dev;
        const seen = fam === 4 ? this.addrs(next.item, 4)[0].addr : (this.addrs(next.item, 6)[0] || { addr: step.nh }).addr;
        hops.push({ addr: seen, item: next.item });
        if (!this.filter(next.item, "in", packet, fam)) return { ok: false, why: "acl", dev, hops, fresh };
        if (fam === 4 && dev.kind === "router" && this.natSide(next.item) === "outside") this.natIn(dev, packet);
      }
      return { ok: false, why: "loop", dev, hops, fresh };
    }

    // A PC's own-made IPv6 address isn't in its settings, so look for it separately.
    arpV6Host(step, fam) {
      if (fam !== 6) return null;
      const item = this.domain(step.item).found.find((one) => one.dev.kind === "host" && this.slaac(one.dev, one).v6.some((a) => a.addr === step.nh));
      return item ? { item, fresh: false } : null;
    }

    // There and back. `count` packets, so access list counters move as they would for real.
    ping(dev, dst, fam, count, src) {
      const from = src === undefined ? this.source(dev, dst, fam) : src;
      const marks = [];
      let last = { ok: false, why: "noroute", dev, hops: [] };
      if (from === null) return { marks: Array(count).fill("."), last, from };
      const id = this.pingId++;
      for (let i = 0; i < count; i++) {
        const packet = { src: from, dst, proto: "icmp", sport: id, dport: id };
        const there = this.walk(dev, packet, fam);
        if (!there.ok) {
          const told = there.dev !== dev && /noroute|acl/.test(there.why);
          marks.push(told && i % 2 === 0 ? "U" : ".");
          last = there;
          continue;
        }
        const back = this.walk(there.dev, { src: packet.dst, dst: packet.src, proto: "icmp", sport: packet.dport, dport: packet.sport }, fam);
        last = { ...back, hops: there.hops, back: true, target: there.dev };
        // The first IPv4 packet is lost while ARP finds the address. IPv6 holds the packet until it has an answer.
        marks.push(back.ok && !(fam === 4 && there.fresh && i === 0) ? "!" : ".");
      }
      return { marks, last, from };
    }

    reach(dev, dst, proto, dport) {
      const from = this.source(dev, dst, 4);
      if (from === null) return { ok: false, why: "noroute", dev };
      const sport = 49152 + this.pingId++;
      const packet = { src: from, dst, proto, sport, dport };
      const there = this.walk(dev, packet, 4);
      if (!there.ok) return there;
      const back = this.walk(there.dev, { src: packet.dst, dst: packet.src, proto, sport: packet.dport, dport: packet.sport }, 4);
      return { ...back, dev: there.dev, from: packet.src };
    }

    // ---- DHCP

    // Where a device gets its time: { stratum, from }, or null if it has no source. A device that has the
    // time passes it on, one stratum further from the source.
    ntp(dev, asked = []) {
      if (dev.stratum) return { stratum: dev.stratum, from: ".GPS." };
      if (dev.kind === "host" || asked.includes(dev)) return null;
      const servers = dev.all("", "ntp server").sort((a, b) => b.endsWith("prefer") - a.endsWith("prefer"));
      for (const text of servers) {
        const [addr] = text.split(" ");
        const met = this.reach(dev, parse4(addr), "udp", 123);
        const theirs = met.ok && this.ntp(met.dev, [...asked, dev]);
        if (theirs && theirs.stratum < 15) return { stratum: theirs.stratum + 1, from: addr, theirs };
      }
      const own = dev.lines("").find((line) => /^ntp master/.test(line));
      return own ? { stratum: +(own.split(" ")[2] || 8), from: "127.127.1.1" } : null;
    }

    dhcp(host) {
      const eth = host.eth;
      const fail = () => { Object.assign(eth, { ip: parse4("169.254.18.77"), len: 16, gw: null, dns: null }); return false; };
      eth.ip = null;
      const [item] = this.interfaces(host);
      if (!item.up) return fail();
      const packet = { src: 0n, dst: 0xffffffffn, proto: "udp", sport: 68, dport: 67 };
      for (const near of this.domain(item).found) {
        if (near.dev.kind !== "router" || !near.v4.length || !this.filter(near, "in", packet, 4)) continue;
        const gateway = near.v4[0].addr;
        const pool = this.pool(near.dev, gateway);
        if (pool) return this.lease(near.dev, pool, host);
        for (const text of near.dev.all("interface " + near.name, "ip helper-address")) {
          const relayed = this.walk(near.dev, { src: gateway, dst: parse4(text), proto: "udp", sport: 67, dport: 67 }, 4);
          if (!relayed.ok) continue;
          const far = this.pool(relayed.dev, gateway);
          if (far) return this.lease(relayed.dev, far, host);
        }
      }
      return fail();
    }

    pool(dev, gateway) {
      for (const key of dev.sections.keys()) {
        if (!key.startsWith("ip dhcp pool ")) continue;
        const network = dev.get(key, "network");
        if (!network) continue;
        const [net, mask] = network.split(" ").map(parse4);
        if (inNet(gateway, net, maskLen(mask), 4)) return { key, net, len: maskLen(mask) };
      }
      return null;
    }

    lease(dev, pool, host) {
      const banned = dev.all("", "ip dhcp excluded-address").map((text) => text.split(" ").map(parse4));
      const used = (addr) => dev.leases.some((one) => one.addr === addr && one.host !== host.name) ||
        Object.values(this.devices).some((one) => one !== host && this.owns(one, addr, 4));
      const size = 1n << BigInt(32 - pool.len);
      for (let addr = pool.net + 1n; addr < pool.net + size - 1n; addr++) {
        if (banned.some(([from, to]) => addr >= from && addr <= (to || from)) || used(addr)) continue;
        dev.leases = dev.leases.filter((one) => one.host !== host.name);
        dev.leases.push({ addr, host: host.name, mac: host.mac });
        const router = dev.get(pool.key, "default-router");
        const dns = dev.get(pool.key, "dns-server");
        Object.assign(host.eth, { ip: addr, len: pool.len, gw: router && parse4(router), dns: dns && parse4(dns), domain: dev.get(pool.key, "domain-name") });
        return true;
      }
      Object.assign(host.eth, { ip: parse4("169.254.18.77"), len: 16, gw: null, dns: null });
      return false;
    }
  }

  root.IOS = { Net, Device, util: { parse4, fmt4, parse6, fmt6, fmt, fmtMac, maskOf, maskLen, netOf, inNet, short, cdpName, splitIf, parentIf, pad, cols, hex, vlanList, fmtVlans, IF_TYPES, BITS, DEFAULT_ON } };

  // ios-shell.js fills these in: the command line needs Net, and Net's setup needs the command line.
  let Shell;
  let running;
  let parseIf;
  root.IOS.connect = function (parts) {
    ({ Shell, running, parseIf } = parts);
    Object.assign(root.IOS, parts);
  };
})(typeof globalThis === "undefined" ? window : globalThis);
