// The command line for the CCNA simulator: modes, abbreviations, "?" help and show output.
// The network itself is in ios.js.
(function (root) {
  "use strict";

  const { Net, util } = root.IOS;
  const { parse4, fmt4, parse6, fmt6, fmt, fmtMac, maskOf, maskLen, netOf, inNet, short, cdpName, splitIf, parentIf, pad, cols, hex, vlanList, fmtVlans, IF_TYPES, BITS, DEFAULT_ON } = util;

  // ---------------------------------------------------------------- Values inside a command
  // Each reads tokens from position i and returns { used, value }, or null if they don't fit.

  function parseIf(tokens, i) {
    const match = /^([a-z-]+)(\d[\d/.]*)?$/i.exec(tokens[i].text);
    if (!match) return null;
    const type = IF_TYPES.find((name) => name.toLowerCase().startsWith(match[1].toLowerCase()));
    const next = tokens[i + 1];
    const num = match[2] || (next && /^\d[\d/.]*$/.test(next.text) ? next.text : null);
    if (!type || !num) return null;
    return { used: match[2] ? 1 : 2, value: type + num, name: type + num };
  }

  const PORTS = { bootps: 67, bootpc: 68, domain: 53, www: 80, telnet: 23, smtp: 25, tftp: 69, snmp: 161, ftp: 21, ntp: 123 };
  const portName = (num) => Object.keys(PORTS).find((name) => PORTS[name] === num) || String(num);
  const one = (value, text) => (value === null || value === undefined ? null : { used: 1, value, text });
  const number = (text) => (/^\d+$/.test(text) ? +text : null);

  const LEVELS = ["emergencies", "alerts", "critical", "errors", "warnings", "notifications", "informational", "debugging"];

  const VALUES = {
    ip: { help: [["A.B.C.D", "IP address"]], read: (t, i) => { const v = parse4(t[i].text); return v === null ? null : one(fmt4(v)); } },
    mask: { help: [["A.B.C.D", "Subnet mask"]], read: (t, i) => { const v = parse4(t[i].text); return v === null || maskLen(v) === null ? null : one(fmt4(v)); } },
    wild: { help: [["A.B.C.D", "Wildcard bits"]], read: (t, i) => { const v = parse4(t[i].text); return v === null ? null : one(fmt4(v)); } },
    ip6: { help: [["X:X:X:X::X", "IPv6 address"]], read: (t, i) => { const v = parse6(t[i].text); return v === null ? null : one(fmt6(v)); } },
    pfx6: {
      help: [["X:X:X:X::X/<0-128>", "IPv6 prefix"]],
      read: (t, i) => {
        const [addr, len] = t[i].text.split("/");
        const v = parse6(addr);
        return v === null || number(len || "") === null || +len > 128 ? null : one(fmt6(v) + "/" + +len);
      },
    },
    mac: { help: [["H.H.H", "MAC address"]], read: (t, i) => (/^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/i.test(t[i].text) ? one(t[i].text.toLowerCase()) : null) },
    num: {
      help: (arg) => [["<" + arg + ">", "Number"]],
      read: (t, i, dev, arg) => { const v = number(t[i].text); const [from, to] = arg.split("-").map(Number); return v === null || v < from || v > to ? null : one(String(v)); },
    },
    vlans: { help: [["WORD", "VLAN IDs, such as 10 or 10,20,99"]], read: (t, i) => { const v = vlanList(t[i].text); return v === null ? null : one(fmtVlans(v)); } },
    level: {
      help: LEVELS.map((name, i) => [name, "Severity " + i]).concat([["<0-7>", "Severity"]]),
      read: (t, i) => {
        const typed = t[i].text.toLowerCase();
        const at = /^[0-7]$/.test(typed) ? +typed : LEVELS.findIndex((name) => name.startsWith(typed));
        return at < 0 ? null : one(LEVELS[at]);
      },
    },
    url: { help: [["WORD", "Where to copy it, such as tftp://192.168.30.10/r1.txt"]], read: (t, i) => (/^(tftp|ftp|scp):\/\/\S+$/i.test(t[i].text) ? one(t[i].text) : null) },
    word: { loose: true, help: [["WORD", "Name"]], read: (t, i) => one(t[i].text) },
    line: { loose: true, help: [["LINE", "Text"]], read: (t, i, dev, arg, raw) => ({ used: t.length - i, value: raw.slice(t[i].at).trim() }) },
    if: {
      help: (arg, dev) => (dev.kind === "router"
        ? [["GigabitEthernet", "GigabitEthernet port"], ["Loopback", "Loopback interface"]]
        : [["FastEthernet", "FastEthernet port"], ["GigabitEthernet", "GigabitEthernet port"], ["Port-channel", "EtherChannel"], ["Vlan", "VLAN interface"]]),
      read: (t, i, dev) => {
        const found = parseIf(t, i);
        if (!found) return null;
        const [type] = splitIf(found.value);
        const real = dev.ports.includes(parentIf(found.value));
        if (type === "Vlan" || type === "Port-channel") return dev.kind === "switch" && /^[A-Za-z-]+\d+$/.test(found.value) ? found : null;
        if (type === "Loopback") return dev.kind === "router" ? found : null;
        return real && (dev.kind === "router" || !found.value.includes(".")) ? found : null;
      },
    },
    range: {
      help: [["WORD", "Ports, such as f0/1 - 12"]],
      read: (t, i, dev, arg, raw) => {
        const ports = [];
        for (const part of raw.slice(t[i].at).split(",")) {
          const m = /^\s*([a-z]+)\s*(\d+\/)(\d+)\s*(?:-\s*(?:\d+\/)?(\d+))?\s*$/i.exec(part);
          const type = m && IF_TYPES.find((name) => name.toLowerCase().startsWith(m[1].toLowerCase()));
          if (!type) return null;
          for (let n = +m[3]; n <= +(m[4] || m[3]); n++) ports.push(type + m[2] + n);
        }
        return ports.length && ports.every((port) => dev.ports.includes(port)) ? { used: t.length - i, value: ports } : null;
      },
    },
    addr: {
      help: [["any", "Any address"], ["host", "One address"], ["A.B.C.D", "Address and wildcard bits"]],
      read: (t, i) => {
        const text = t[i].text.toLowerCase();
        if (text === "any") return one({ addr: 0n, wild: 0xffffffffn }, "any");
        const next = t[i + 1] && parse4(t[i + 1].text);
        if (text === "host") return next === null || next === undefined ? null : { used: 2, value: { addr: next, wild: 0n }, text: "host " + fmt4(next) };
        const addr = parse4(text);
        if (addr === null || next === null || next === undefined) return null;
        if (next === 0n) return { used: 2, value: { addr, wild: 0n }, text: "host " + fmt4(addr) };
        const net = addr & ~next & 0xffffffffn;
        return { used: 2, value: { addr: net, wild: next }, text: fmt4(net) + " " + fmt4(next) };
      },
    },
    port: {
      help: [["eq", "Match one port"], ["gt", "Match higher ports"], ["lt", "Match lower ports"], ["range", "Match a range of ports"]],
      read: (t, i) => {
        const op = t[i].text.toLowerCase();
        const read = (token) => (token ? PORTS[token.text.toLowerCase()] || number(token.text) : null);
        const a = read(t[i + 1]);
        if (!/^(eq|gt|lt|neq|range)$/.test(op) || a === null) return null;
        if (op === "range") {
          const b = read(t[i + 2]);
          return b === null ? null : { used: 3, value: { test: (p) => p >= a && p <= b }, text: "range " + portName(a) + " " + portName(b) };
        }
        const test = { eq: (p) => p === a, gt: (p) => p > a, lt: (p) => p < a, neq: (p) => p !== a }[op];
        return { used: 2, value: { test }, text: op + " " + portName(a) };
      },
    },
  };

  const HELP = {
    access: "Access mode or VLAN", "access-class": "Limit logins with an access list", "access-group": "Apply an access list", "access-list": "Access list",
    "access-lists": "Access lists", active: "Start LACP", address: "Set the address", allowed: "VLANs that can cross the trunk", arp: "ARP table", area: "Set the OSPF area",
    bpduguard: "Turn the port off if it hears a switch", brief: "Short summary", cdp: "Cisco Discovery Protocol", "channel-group": "Add to an EtherChannel", clear: "Reset something",
    configure: "Enter configuration mode", copy: "Copy a file", crypto: "Encryption", default: "Default", "default-gateway": "Gateway for this switch's own traffic",
    "default-information": "Announce the default route", "default-router": "Gateway for clients", description: "Describe this interface", dhcp: "DHCP", "dns-server": "DNS server for clients",
    do: "Run a show command from here", dot1q: "802.1Q", enable: "Turn on, or go to privileged mode", encapsulation: "Set the VLAN tag", end: "Back to privileged mode",
    etherchannel: "EtherChannel", exit: "Back one level", hostname: "Name this device", in: "Traffic arriving", interface: "One interface", interfaces: "Interfaces",
    ip: "IPv4", ipv6: "IPv6", line: "Console or remote login", lldp: "Link Layer Discovery Protocol", login: "Check logins", "mac": "MAC addresses", mode: "Set the mode",
    name: "Name", nat: "Address translation", native: "The untagged VLAN", neighbor: "Neighbours", neighbors: "Neighbours", network: "Network", no: "Remove or turn off",
    nonegotiate: "Turn off DTP", ospf: "OSPF", out: "Traffic leaving", overload: "Share one address between many devices", passive: "Wait for the other side to start LACP",
    "passive-interface": "Send no hellos here", ping: "Test whether an address replies", pool: "A group of addresses", portfast: "Skip the waiting", "port-security": "Limit which devices can connect",
    priority: "Set the priority", range: "Several interfaces", root: "Root bridge", route: "Routes", router: "Routing protocol", "router-id": "Set the router ID", "running-config": "What's running now",
    secret: "Stored as a hash", show: "Look at something", shutdown: "Turn the interface off", "spanning-tree": "Spanning tree", ssh: "Secure Shell", standard: "Checks the source only",
    extended: "Checks source, destination and ports", "startup-config": "What loads after a restart", static: "Fixed", status: "Status", switchport: "Layer 2 settings", terminal: "From this terminal",
    traceroute: "List the routers on the way", transport: "Which protocols can log in", trunk: "Trunk ports", username: "Add a user", vlan: "VLANs", voice: "VLAN for a phone",
    aaa: "Logins checked by a central server", "auto-cost": "Set how costs are worked out", banner: "Message shown at login", "bandwidth": "Bandwidth", binding: "Addresses handed out",
    broadcast: "Broadcast", conflict: "Addresses already in use", connected: "Connected networks", cost: "Set the cost", counters: "Counters", "dead-interval": "Time before a neighbour is lost",
    detail: "Everything about each neighbour", device: "Device", disable: "Leave privileged mode", domain: "Domain name settings", "domain-lookup": "Look up names", "domain-name": "Domain name",
    duplex: "Duplex", dynamic: "Learned addresses", "excluded-address": "Addresses never to hand out", "exec-timeout": "Log out when idle", guard: "Root or loop guard", "hello-interval": "Time between hellos",
    inside: "The private side", outside: "The internet side", inspection: "Check ARP messages", key: "Shared key", lease: "Days a client keeps its address", list: "Access list to match", logging: "Log messages",
    logout: "Close this session", "name-server": "DNS server", nd: "Neighbour discovery", netmask: "Subnet mask", ntp: "Time server", "ospfv3": "OSPFv3", password: "Set a password", "Port-channel": "EtherChannel",
    power: "Power over Ethernet", preempt: "Take over when back", privilege: "Privilege level", protocols: "Routing protocols", radius: "RADIUS server", tacacs: "TACACS+ server", scp: "Secure copy server", server: "Server",
    service: "Turn on a service", snooping: "Watch DHCP messages", source: "Source address", speed: "Speed", standby: "HSRP", statistics: "Counts", "storm-control": "Limit floods", summary: "Short summary",
    synchronous: "Keep messages off your typing", trust: "Trust this port", verify: "Verify", version: "Version", violation: "What to do about an unknown device", write: "Save the running configuration", unicast: "Unicast",
    associations: "NTP servers and their state", "block-for": "Refuse logins after too many failures", buffered: "Keep messages in memory", clock: "Time and date", community: "SNMP community string",
    console: "The console", contact: "Who looks after this device", ftp: "FTP settings", group: "SNMP group", host: "One device", http: "Web server", location: "Where this device is",
    master: "Use this device's own clock", "min-length": "Shortest password allowed", monitor: "Remote sessions", passwords: "Password rules", prefer: "Use this server first", security: "Security rules",
    set: "Set the time", "snmp-server": "SNMP settings", timestamps: "Put the time on messages", timezone: "Set the time zone", trap: "Which messages go to the server", traps: "SNMP traps", user: "SNMP user",
    "helper-address": "Pass DHCP requests to a server", permit: "Allow", deny: "Block", remark: "Add a comment", translations: "Current translations", "unicast-routing": "Turn on IPv6 routing",
  };

  // ---------------------------------------------------------------- Patterns
  // "ip nat (inside|outside)" and "ping <ip> [source <ip>]" become one entry for each way to type them.

  function expand(text) {
    const option = /\[([^[\]]*)\]/.exec(text);
    if (option) return [...expand(text.replace(option[0], "")), ...expand(text.replace(option[0], option[1]))];
    const choice = /\(([^()]*)\)/.exec(text);
    if (choice) return choice[1].split("|").flatMap((item) => expand(text.replace(choice[0], item)));
    return [text.trim().split(/\s+/)];
  }

  const COMMANDS = {};
  // modes: which prompts it works at. kind: "r" router, "s" switch, "" both.
  // action: a function, or the words that identify the line it replaces ("+" keeps every one).
  function add(modes, kind, text, action) {
    for (const words of expand(text)) {
      const parts = words.map((word) => {
        const value = /^<([a-z0-9]+)(?::([\d-]+))?>$/.exec(word);
        return value ? { value: value[1], arg: value[2] } : { word };
      });
      const first = parts.findIndex((part) => part.value);
      const key = parts.slice(0, first < 0 ? undefined : first).map((part) => part.word).join(" ");
      const entry = { parts, kind, key: typeof action === "string" && action !== "+" ? action : key, many: action === "+", run: typeof action === "function" ? action : null };
      for (const mode of modes.split(" ")) (COMMANDS[mode] = COMMANDS[mode] || []).push(entry);
    }
  }

  // Follow the tokens through every pattern at once. Returns the ones still possible, or an error.
  function follow(list, tokens, dev, raw) {
    let live = list.filter((entry) => !entry.kind || entry.kind === dev.kind[0]).map((entry) => ({ entry, at: 0, wait: 0, text: [], values: [] }));
    for (let i = 0; i < tokens.length; i++) {
      const typed = tokens[i].text.toLowerCase();
      const waiting = live.filter((item) => item.wait).map((item) => ({ ...item, wait: item.wait - 1 }));
      const ready = live.filter((item) => !item.wait && item.at < item.entry.parts.length);
      const words = new Map();
      const values = [];
      for (const item of ready) {
        const part = item.entry.parts[item.at];
        if (part.word) {
          if (!part.word.startsWith(typed)) continue;
          if (!words.has(part.word)) words.set(part.word, []);
          words.get(part.word).push({ ...item, at: item.at + 1, text: [...item.text, part.word] });
        } else {
          const got = VALUES[part.value].read(tokens, i, dev, part.arg, raw);
          if (got) {
            values.push({
              ...item, at: item.at + 1, wait: got.used - 1, loose: VALUES[part.value].loose,
              text: [...item.text, got.text || (Array.isArray(got.value) ? got.value.join(",") : got.value)], values: [...item.values, got.value],
            });
          }
        }
      }
      const chosen = words.get(typed) || (words.size === 1 ? [...words.values()][0] : null);
      const strict = values.filter((item) => !item.loose);
      if (!chosen && words.size > 1 && !values.length && !waiting.length) return { error: "ambiguous", i };
      const next = [...waiting, ...(chosen || []), ...(chosen ? strict : values)];
      if (!next.length) return { error: "invalid", i };
      live = next;
    }
    return { live: live.filter((item) => !item.wait) };
  }

  const tokenize = (text) => [...text.matchAll(/\S+/g)].map((m) => ({ text: m[0], at: m.index }));

  // ---------------------------------------------------------------- Shell

  const PROMPTS = {
    exec: ">", priv: "#", config: "(config)#", if: "(config-if)#", range: "(config-if-range)#", subif: "(config-subif)#", vlan: "(config-vlan)#", line: "(config-line)#",
    router: "(config-router)#", router6: "(config-rtr)#", af: "(config-router-af)#", dhcp: "(dhcp-config)#", std: "(config-std-nacl)#", ext: "(config-ext-nacl)#",
    tacacs: "(config-server-tacacs)#", radius: "(config-radius-server)#", raguard: "(config-nd-raguard)#", arpacl: "(config-arp-nacl)#",
  };
  const FILTERS = [["begin", "Start at the first line with this text"], ["exclude", "Leave out lines with this text"], ["include", "Only lines with this text"], ["section", "Only sections with this text"]];
  const NOTE = "(Check the part above the ^, or use ? to see what fits.\n This simulator only knows the commands in these guides.)";

  class Shell {
    constructor(net, name) {
      this.net = net;
      this.dev = net.devices[name];
      this.home = this.dev;
      this.mode = this.dev.kind !== "host" ? "exec" : this.dev.linux ? "linux" : "host";
      this.sections = [""];
      this.stack = [];
      this.ask = null;
    }

    prompt() {
      if (this.ask) return this.ask.text;
      if (this.mode === "host") return "C:\\>";
      if (this.mode === "linux") return "admin@" + this.dev.name.toLowerCase() + ":~$";
      return this.dev.host + PROMPTS[this.mode];
    }

    get section() { return this.sections[0]; }

    enter(mode, sections) {
      this.mode = mode;
      this.sections = [].concat(sections === undefined ? "" : sections);
      for (const section of this.sections) if (section && !this.dev.sections.has(section)) this.dev.sections.set(section, []);
    }

    // Lists to try, in order. Global commands also work from inside an interface, as on a real device.
    lists() {
      if (["host", "linux", "exec", "priv"].includes(this.mode)) return [COMMANDS[this.mode]];
      const own = { range: "if", subif: "if" }[this.mode] || this.mode;
      return own === "config" ? [COMMANDS.config] : [COMMANDS[own] || [], COMMANDS.config];
    }

    get configuring() { return !["exec", "priv", "host", "linux"].includes(this.mode); }

    // Run one line. Returns the text it prints.
    run(raw) {
      if (this.ask) {
        const { then } = this.ask;
        this.ask = null;
        return then(raw) || "";
      }
      const text = raw.replace(/\s+$/, "");
      if (!text.trim() || text.trim().startsWith("!")) return "";
      const device = this.dev;
      // Every device logs what changed, but only this one prints it.
      const watched = this.net.ready ? Object.values(this.net.devices).filter((dev) => dev.kind !== "host").map((dev) => [dev, this.watch(dev)]) : [];
      const result = this.parse(text);
      if (/^%SYS-5/.test(result.out)) this.note(device, result.out);
      let said = "";
      for (const [dev, before] of watched) {
        const news = this.news(before, dev);
        if (news) news.split("\n").forEach((line) => this.note(dev, line));
        if (dev === device) said = news.split("\n").filter((line) => line && serious(dev, "logging console", line)).join("\n");
      }
      const out = [result.out, said].filter(Boolean).join("\n");
      // "ping ip" is the same command as "ping", so tasks only look for one of them.
      if (result.command) this.net.events.push({ on: device.name, command: result.command.replace(/^(ping|traceroute) ip(v6)? /, "$1 "), out });
      return out;
    }

    note(dev, text) {
      if (serious(dev, "logging buffered", text)) dev.log.push({ text: stamp(this.net, dev) + ": " + text });
    }

    parse(text) {
      const pipe = /^(.*?)\s*\|\s*(include|exclude|section|begin|inc|sec|beg|exc|i|s|b|e)\s+(.+)$/.exec(text);
      if (pipe && /^\s*(do\s+)?sh/i.test(text)) {
        const result = this.parse(pipe[1]);
        return { ...result, out: filterLines(result.out, pipe[2][0], pipe[3]) };
      }
      const { configuring } = this;
      const tokens = tokenize(text);
      const first = tokens[0].text.toLowerCase();

      if (configuring && first === "do") {
        const rest = text.slice(tokens[0].at + 2);
        return rest.trim() ? this.match([COMMANDS.priv], tokenize(rest), rest, false, text.length - rest.length) : { out: "% Incomplete command." };
      }
      if (configuring && first === "no" && tokens.length > 1) return this.match(this.lists(), tokens.slice(1), text, true, 0);
      return this.match(this.lists(), tokens, text, false, 0);
    }

    match(lists, tokens, raw, negate, shift) {
      let failed = null;
      for (const [index, list] of lists.entries()) {
        const result = follow(list, tokens, this.dev, raw);
        if (result.error) {
          if (!failed || result.i > failed.i) failed = result;
          continue;
        }
        const whole = result.live.filter((item) => item.at === item.entry.parts.length);
        const pick = whole[0] || (negate ? result.live[0] : null);
        if (!pick) {
          // "no" can name part of a line, so only a complete command needs every word.
          failed = failed || { error: "incomplete", i: tokens.length };
          if (index < lists.length - 1 && lists.length > 1) continue;
          return { out: this.unfinished() };
        }
        if (index > 0) this.enter("config");
        return this.execute(pick, negate, whole.length > 0);
      }
      if (failed.error === "incomplete") return { out: this.unfinished() };
      if (failed.error === "ambiguous") return { out: "% Ambiguous command:  \"" + raw.trim() + "\"" };
      if (this.mode === "host") return { out: "'" + tokens[0].text + "' is not recognized as a command here.\nTry ipconfig, ping, tracert, nslookup, arp or ssh." };
      if (this.mode === "linux") return { out: tokens[0].text + ": command not found, or not one this simulator knows.\nTry ls, cat, ansible, ansible-playbook, ip, ping or ssh." };
      // The page shows a space after the prompt.
      const caret = this.prompt().length + 1 + tokens[failed.i].at + (shift || 0);
      return { out: " ".repeat(caret) + "^\n% Invalid input detected at '^' marker." + (this.plain ? "" : "\n" + (this.hint(tokens, raw) || NOTE)) };
    }

    unfinished() { return this.dev.kind === "host" ? "That command needs more, such as an address or a file name." : "% Incomplete command."; }

    // A real device doesn't say this, but the right command in the wrong mode is the usual mistake.
    hint(tokens, raw) {
      const fits = (mode) => (COMMANDS[mode] || []).length && !follow(COMMANDS[mode], tokens, this.dev, raw).error;
      const { configuring } = this;
      if (configuring && fits("priv")) return "(Hint: type end first, or put do in front.)";
      if (this.mode === "exec" && fits("priv")) return "(Hint: type enable first.)";
      if (!configuring && fits("config")) return "(Hint: type " + (this.mode === "exec" ? "enable, then " : "") + "configure terminal first.)";
      if (configuring && fits("if")) return "(Hint: that goes on an interface. Type interface and its name first.)";
      if (configuring && fits("line")) return "(Hint: that goes on a line. Type line vty 0 15 first.)";
      return "";
    }

    execute(pick, negate, whole) {
      const { entry, values } = pick;
      const text = pick.text.join(" ");
      if (entry.run) {
        const out = entry.run(this, values, text, negate, whole);
        return { out: Array.isArray(out) ? out.join("\n") : out || "", command: negate ? "no " + text : text };
      }
      for (const section of this.sections) {
        const targets = [section, ...this.portsBehind(section, text)];
        for (const target of targets) {
          if (negate) this.dev.drop(target, text);
          else this.dev.put(target, text, entry.key, entry.many);
        }
      }
      return { out: "", command: negate ? "no " + text : text };
    }

    // Settings on a port-channel are copied to the ports in it.
    portsBehind(section, text) {
      const channel = /^interface Port-channel(\d+)$/.exec(section);
      if (!channel || !/^(switchport|no switchport)/.test(text)) return [];
      return this.net.members(this.dev, +channel[1]).map((port) => "interface " + port);
    }

    // "?" after a line: what could come next.
    help(raw) {
      if (this.ask) return "";
      const device = this.dev;
      let text = raw;
      let lists = this.lists();
      const { configuring } = this;
      const lead = configuring && /^\s*(do|no)\s+/i.exec(text);
      if (lead) {
        if (lead[1].toLowerCase() === "do") lists = [COMMANDS.priv];
        text = text.slice(lead[0].length);
      }
      const tokens = tokenize(text);
      const partial = tokens.length && !/\s$/.test(text) ? tokens.pop().text.toLowerCase() : null;
      const rows = new Map();
      for (const list of lists) {
        const result = follow(list, tokens, device, text);
        if (result.error) continue;
        for (const item of result.live) {
          const part = item.entry.parts[item.at];
          if (!part) { if (partial === null) rows.set("<cr>", ""); continue; }
          if (part.word) { if (partial === null || part.word.startsWith(partial)) rows.set(part.word, HELP[part.word] || ""); continue; }
          const { help } = VALUES[part.value];
          for (const [name, about] of typeof help === "function" ? help(part.arg, device) : help) {
            if (partial === null || name.toLowerCase().startsWith(partial)) rows.set(name, about);
          }
        }
        if (tokens.length && rows.size) break;
      }
      if (partial === null && tokens.length && (!rows.size || /\b(permit|deny)\b/i.test(text))) {
        for (const [name, about] of this.restOf(lists, text)) if (!rows.has(name)) rows.set(name, about);
      }
      // Output can be filtered: "show running-config | include ip route".
      if (partial === null && /^show /i.test(text) && !text.includes("|") && rows.has("<cr>")) rows.set("|", "Filter the output");
      const filter = /^show [^|]*\|\s*(\S+\s+)?$/i.exec(text);
      if (/^show [^|]*\|\s*\S+\s+\S/i.test(text)) rows.set("<cr>", "");
      else if (filter && filter[1]) rows.set("LINE", "Text to look for");
      else if (filter) for (const [name, about] of FILTERS) rows.set(name, about);
      if (configuring && !tokens.length && !lead) {
        for (const word of ["do", "no"]) if (partial === null || word.startsWith(partial)) rows.set(word, HELP[word]);
      }
      if (!rows.size) return "% Unrecognized command";
      const sorted = [...rows].sort(([a], [b]) => (a === "<cr>") - (b === "<cr>") || a.localeCompare(b));
      if (partial !== null) return sorted.map(([name]) => name).join("  ");
      const width = Math.max(...sorted.map(([name]) => name.length)) + 2;
      return sorted.map(([name, about]) => ("  " + pad(name, width) + about).trimEnd()).join("\n");
    }

    // Some values are more than one word, such as "host 10.0.0.1" or "GigabitEthernet 0/1". Part way through
    // one, what comes next is whatever makes the command valid again.
    restOf(lists, text) {
      const fits = (sample) => lists.some((list) => !follow(list, tokenize(text.trimEnd() + " " + sample), this.dev, text.trimEnd() + " " + sample).error);
      const [, word] = /(\S+)\s*$/.exec(text);
      if (parse4(word) !== null) return fits("0.0.0.255") ? [["A.B.C.D", "Wildcard bits"]] : [];
      if (/^host$/i.test(word)) return fits("10.0.0.1") ? [["A.B.C.D", "IP address"]] : [];
      if (/^(eq|gt|lt|neq|range)$/i.test(word)) return fits("80") ? [...Object.keys(PORTS).map((name) => [name, "Port " + PORTS[name]]), ["<0-65535>", "Port number"]] : [];
      return ["0/1", "1"].some(fits) ? [["<0-4094>", "Interface number"]] : [];
    }

    // Tab: finish the last word if only one fits.
    complete(raw) {
      const words = this.help(raw).split("  ").filter((word) => /^[a-z][\w-]*$/.test(word));
      const typed = /(\S+)$/.exec(raw);
      if (!typed || words.length !== 1 || !words[0].startsWith(typed[1].toLowerCase())) return raw;
      return raw.slice(0, typed.index) + words[0] + " ";
    }

    // ---- Log messages: what changed because of the last command?

    watch(dev) {
      return {
        links: new Map(this.net.interfaces(dev).concat(dev.kind === "switch" ? dev.ports.map((port) => ({ name: port, up: this.net.portUp(dev, port), admin: this.net.adminUp(dev, port) })) : [])
          .map((item) => [item.name, item])),
        near: new Map([4, 6].flatMap((fam) => this.net.ospfNeighbors(dev, fam).map((one) => [fam + one.mine.item.name, one]))),
      };
    }

    news(before, dev) {
      const now = this.watch(dev);
      const out = [];
      for (const [name, item] of now.links) {
        const old = before.links.get(name) || { up: false, admin: true };
        if (item.up === old.up && item.admin === old.admin) continue;
        if (name.includes(".")) continue;
        const state = item.up ? "up" : "down";
        if (item.admin !== old.admin || item.up !== old.up) {
          out.push(item.admin ? "%LINK-3-UPDOWN: Interface " + name + ", changed state to " + state : "%LINK-5-CHANGED: Interface " + name + ", changed state to administratively down");
        }
        if (item.up !== old.up) out.push("%LINEPROTO-5-UPDOWN: Line protocol on Interface " + name + ", changed state to " + state);
      }
      for (const [key, near] of now.near) {
        if (before.near.has(key) || near.state !== "FULL") continue;
        out.push("%OSPF" + (key[0] === "6" ? "v3" : "") + "-5-ADJCHG: Process " + this.net.ospfProcess(dev, +key[0]).process + ", Nbr " + fmt4(near.theirs.id) + " on " + near.mine.item.name + " from LOADING to FULL, Loading Done");
      }
      for (const [key, near] of before.near) {
        if (now.near.has(key)) continue;
        out.push("%OSPF" + (key[0] === "6" ? "v3" : "") + "-5-ADJCHG: Nbr " + fmt4(near.theirs.id) + " on " + near.mine.item.name + " from FULL to DOWN");
      }
      return out.join("\n");
    }
  }

  // ---------------------------------------------------------------- Clock
  // Until something sets the time, a device counts from its default date and marks the time with a "*".

  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function clockOf(net, dev) {
    const source = net.ntp(dev);
    const now = Date.now();
    const zone = (dev.get("", "clock timezone") || "UTC 0").split(" ");
    const base = source ? now : dev.clock ? dev.clock + now : Date.UTC(2002, 2, 1) + now - net.began;
    const at = new Date(base + (+zone[1] * 60 + +(zone[2] || 0) * Math.sign(+zone[1] || 1)) * 60000);
    const two = (value) => String(value).padStart(2, "0");
    return {
      at, zone: zone[0], source, mark: source || dev.clock ? "" : "*",
      time: two(at.getUTCHours()) + ":" + two(at.getUTCMinutes()) + ":" + two(at.getUTCSeconds()) + "." + String(at.getUTCMilliseconds()).padStart(3, "0"),
    };
  }
  function stamp(net, dev) {
    const { at, time, mark } = clockOf(net, dev);
    return mark + MONTHS[at.getUTCMonth()] + " " + String(at.getUTCDate()).padStart(2) + " " + time;
  }

  // Is a message serious enough for the level set here?
  function serious(dev, where, text) {
    const limit = LEVELS.indexOf((dev.get("", where) || "").split(" ").pop());
    return limit < 0 || +/-(\d)-/.exec(text)[1] <= limit;
  }

  function filterLines(text, how, pattern) {
    let test;
    try { test = new RegExp(pattern); } catch { return text; }
    const lines = text.split("\n");
    if (how === "i") return lines.filter((line) => test.test(line)).join("\n");
    if (how === "e") return lines.filter((line) => !test.test(line)).join("\n");
    if (how === "b") return lines.slice(Math.max(0, lines.findIndex((line) => test.test(line)))).join("\n");
    let keep = false;
    return lines.filter((line) => { if (!line.startsWith(" ")) keep = test.test(line); return keep; }).join("\n");
  }

  const hash = (text) => {
    let n = 7n;
    for (const char of text) n = (n * 1099511628211n + BigInt(char.codePointAt(0))) & 0xffffffffffffffffffffffffn;
    return "9 $9$" + n.toString(36).slice(0, 14) + "$" + (n * 31n).toString(36).slice(0, 18);
  };

  // ---------------------------------------------------------------- Moving between modes

  add("exec", "", "enable", (sh) => {
    if (!sh.dev.secrets.enable) { sh.mode = "priv"; return ""; }
    // IOS asks three times before it gives up.
    const attempt = (left) => {
      sh.ask = {
        text: "Password: ",
        secret: true,
        then: (typed) => {
          if (typed === sh.dev.secrets.enable) { sh.mode = "priv"; return ""; }
          return left > 1 ? attempt(left - 1) : sh.dev.lines("").some((line) => line.startsWith("enable secret")) ? "% Bad secrets" : "% Bad passwords";
        },
      };
      return "";
    };
    return attempt(3);
  });
  add("priv", "", "enable", () => "");
  add("priv", "", "disable", (sh) => { sh.mode = "exec"; });
  add("priv", "", "configure terminal", (sh) => { sh.enter("config"); return "Enter configuration commands, one per line.  End with CNTL/Z."; });
  add("exec priv", "", "(exit|logout)", (sh) => {
    if (sh.stack.length) { Object.assign(sh, sh.stack.pop()); return "Connection closed."; }
    sh.mode = "exec";
    return "";
  });
  add("config", "", "end", (sh) => { sh.enter("priv"); return "%SYS-5-CONFIG_I: Configured from console by console"; });
  add("config", "", "exit", (sh) => { sh.enter("priv"); return "%SYS-5-CONFIG_I: Configured from console by console"; });
  for (const mode of ["if", "vlan", "line", "router", "router6", "dhcp", "std", "ext", "tacacs", "radius", "raguard", "arpacl"]) add(mode, "", "exit", (sh) => sh.enter("config"));
  add("af", "", "(exit|exit-address-family)", (sh) => sh.enter("router6", sh.parent));

  // ---------------------------------------------------------------- Global configuration

  const setHost = (sh, [name], text, negate) => { sh.dev.host = negate ? (sh.dev.kind === "router" ? "Router" : "Switch") : name; };
  add("config", "", "hostname <word>", setHost);
  add("config", "", "ip domain lookup", "ip domain lookup");
  add("config", "", "ip domain-lookup", (sh, v, t, negate) => { if (negate) sh.dev.drop("", "ip domain lookup"); else sh.dev.put("", "ip domain lookup", "ip domain lookup"); });
  add("config", "", "ip (domain name|domain-name) <word>", (sh, [name], t, negate) => { if (negate) sh.dev.drop("", "ip domain name"); else sh.dev.put("", "ip domain name " + name, "ip domain name"); });
  add("config", "", "ip name-server <ip>", "+");
  const tooShort = (sh, word) => {
    const least = +(sh.dev.get("", "security passwords min-length") || 0);
    return least && (word.length < least || word.length > 25) ? "% Invalid Password length - must contain " + least + " to 25 characters. Password configuration failed" : "";
  };
  add("config", "", "enable secret <line>", (sh, [word], t, negate) => {
    if (!negate && tooShort(sh, word)) return tooShort(sh, word);
    delete sh.dev.secrets.enable;
    sh.dev.drop("", "enable secret");
    if (negate) return "";
    sh.dev.secrets.enable = word;
    sh.dev.put("", "enable secret " + hash(word), "enable secret");
    return "";
  });
  add("config", "", "enable password <line>", (sh, [word], t, negate) => {
    if (negate) sh.dev.drop("", "enable password");
    else { sh.dev.secrets.enable = sh.dev.secrets.enable || word; sh.dev.put("", "enable password " + word, "enable password"); }
  });
  add("config", "", "username <word> [privilege <num:0-15>] (secret|password) <line>", (sh, v, text, negate) => {
    const [name] = v;
    const level = v.length > 2 ? v[1] : "1";
    const word = v[v.length - 1];
    if (!negate && tooShort(sh, word)) return tooShort(sh, word);
    sh.dev.drop("", "username " + name);
    if (negate) return "";
    sh.dev.secrets["user " + name] = { word, level: +level };
    const kind = / secret /.test(text) ? "secret " + hash(word) : "password 0 " + word;
    sh.dev.put("", "username " + name + (v.length > 2 ? " privilege " + level : "") + " " + kind, "username " + name);
    return "";
  });
  add("config", "", "service password-encryption");
  add("config", "", "banner motd <line>");
  // From IOS XE 17.11.1a this belongs in exec mode. Configuration mode still takes it, with a warning.
  const makeKeys = (sh, bits) => {
    const { dev } = sh;
    if (dev.host === "Router" || dev.host === "Switch") return "% Please define a hostname other than " + dev.host + ".";
    if (!dev.get("", "ip domain name")) return "% Please define a domain-name first.";
    const make = (size) => {
      dev.keyBits = +size;
      return "The name for the keys will be: " + dev.host + "." + dev.get("", "ip domain name") + "\n\n% The key modulus size is " + size + " bits\n% Generating " + size + " bit RSA keys, keys will be non-exportable...\n[OK] (elapsed time was 1 seconds)\n\n%SSH-5-ENABLED: SSH " + (dev.keyBits >= 768 ? "2.0" : "1.5") + " has been enabled";
    };
    if (bits) return make(bits);
    sh.ask = { text: "How many bits in the modulus [512]: ", then: (typed) => make(/^\d+$/.test(typed.trim()) ? typed.trim() : 512) };
    return "";
  };
  for (const mode of ["config", "priv"]) add(mode, "", "crypto key generate rsa [general-keys] [modulus <num:360-4096>]", (sh, [bits]) => makeKeys(sh, bits));
  add("config", "", "ip ssh version <num:1-2>");
  add("config", "", "aaa new-model");
  add("config", "", "aaa authentication login default <line>");
  add("config", "", "aaa authorization exec default <line>");
  add("config", "", "ip scp server enable");
  add("config", "", "(cdp|lldp) run");
  add("config", "", "ntp server <ip> [prefer]", (sh, [ip], text, negate) => {
    sh.dev.drop("", "ntp server " + ip);
    if (!negate) sh.dev.put("", text, text, true);
  });
  add("config", "", "ntp master [<num:1-15>]", "ntp master");
  add("config", "", "clock timezone <word> <num:0-14> [<num:0-59>]", "clock timezone");
  add("priv", "", "clock set <word> <num:1-31> <word> <num:1993-2035>", (sh, [time, day, month, year]) => {
    const at = /^(\d{1,2}):(\d\d):(\d\d)$/.exec(time);
    const index = MONTHS.findIndex((name) => name.toLowerCase() === month.slice(0, 3).toLowerCase());
    if (!at || +at[1] > 23 || index < 0) return "% Invalid time or date. Use hh:mm:ss day month year.";
    const zone = +(sh.dev.get("", "clock timezone") || "UTC 0").split(" ")[1];
    sh.dev.clock = Date.UTC(+year, index, +day, +at[1] - zone, +at[2], +at[3]) - Date.now();
    return "";
  });

  // ---- Logging and SNMP

  add("config", "", "service timestamps log datetime [msec] [localtime] [show-timezone]", "service timestamps log");
  add("config", "", "logging host <ip>", "+");
  add("config", "", "logging <ip>", (sh, [ip], text, negate) => { if (negate) sh.dev.drop("", "logging host " + ip); else sh.dev.put("", "logging host " + ip, "logging host " + ip, true); });
  // Informational is the default, so it doesn't show in the configuration.
  add("config", "", "logging trap <level>", (sh, [level], text, negate) => { if (negate || level === "informational") sh.dev.drop("", "logging trap"); else sh.dev.put("", text, "logging trap"); });
  add("config", "", "logging (console|monitor) <level>");
  add("config", "", "logging buffered [<num:4096-2147483647>] [<level>]", "logging buffered");
  add("config", "", "logging source-interface <if>");
  add("priv", "", "terminal monitor", () => "");
  add("priv", "", "clear logging", (sh) => { sh.ask = { text: "Clear logging buffer [confirm]", then: () => { sh.dev.log = []; return ""; } }; return ""; });

  add("config", "", "snmp-server community <word> (ro|rw) [<word>]", (sh, [name], text, negate) => {
    sh.dev.drop("", "snmp-server community " + name);
    if (!negate) sh.dev.put("", text.replace(/ (ro|rw)\b/, (word) => word.toUpperCase()), text, true);
  });
  add("config", "", "snmp-server (location|contact) <line>");
  add("config", "", "snmp-server host <ip> [traps] version 2c <word>", "+");
  add("config", "", "snmp-server host <ip> [traps] version 3 (noauth|auth|priv) <word>", "+");
  add("config", "", "snmp-server enable traps", "+");
  add("config", "", "snmp-server enable traps <line>", "+");
  add("config", "", "snmp-server group <word> v3 (noauth|auth|priv) [access <word>]", (sh, [name], text, negate) => {
    sh.dev.drop("", "snmp-server group " + name);
    if (!negate) sh.dev.put("", text, text, true);
  });
  // A real device keeps these users out of the running configuration too. "show snmp user" lists them.
  add("config", "", "snmp-server user <word> <word> v3 auth (md5|sha) <word> [priv aes (128|192|256) <word>]", (sh, [name, group], text, negate) => {
    if (negate) { sh.dev.snmpUsers.delete(name); return ""; }
    const [, auth, size] = / auth (md5|sha) \S+(?: priv aes (\d+) )?/.exec(text);
    sh.dev.snmpUsers.set(name, { group, auth: auth.toUpperCase(), priv: size ? "AES" + size : "None" });
    return "";
  });

  // ---- Settings from the security and file copy guides

  // Cisco says Catalyst switches don't have this one.
  add("config", "r", "security passwords min-length <num:0-16>");
  add("config", "", "login block-for <num:1-65535> attempts <num:1-65535> within <num:1-65535>", "login block-for");
  add("config", "", "ip http server");
  add("config", "", "ip http secure-server");
  add("config", "", "ip ftp username <word>");
  add("config", "", "ip ftp password <line>", "ip ftp password");

  const section = (mode, make) => (sh, values, text, negate) => {
    const key = make ? make(values, text) : text;
    if (negate) { sh.dev.sections.delete(key); return; }
    sh.enter(mode, key);
  };
  add("config", "", "tacacs server <word>", section("tacacs"));
  add("config", "", "radius server <word>", section("radius"));
  add("config", "", "line console <num:0-0>", section("line"));
  add("config", "", "line vty <num:0-15> [<num:0-15>]", section("line", ([from, to]) => "line vty " + from + " " + (to || from)));
  add("tacacs", "", "address ipv4 <ip>");
  add("radius", "", "address ipv4 <ip> [auth-port <num:1-65535> acct-port <num:1-65535>]");
  add("tacacs radius", "", "key <line>");

  add("line", "", "login [local]", "login");
  add("line", "", "login authentication default", "login");
  add("line", "", "password <line>");
  add("line", "", "transport input (ssh|telnet|all|none|telnet ssh)", "transport input");
  add("line", "", "exec-timeout <num:0-35791> [<num:0-59>]");
  add("line", "", "logging synchronous");
  add("line", "", "access-class <word> (in|out)");

  add("config", "s", "vlan <vlans>", (sh, [ids], text, negate) => {
    const keys = vlanList(ids).map((id) => "vlan " + id);
    if (negate) { for (const key of keys) sh.dev.sections.delete(key); return; }
    sh.enter("vlan", keys);
  });
  add("vlan", "s", "name <word>");
  add("config", "s", "ip default-gateway <ip>");

  add("config", "", "interface <if>", (sh, [name], text, negate) => {
    const key = "interface " + name;
    if (negate) {
      if (sh.dev.ports.includes(name)) return "% Removal of physical interfaces is not permitted";
      sh.dev.sections.delete(key);
      return;
    }
    if (/^Vlan1$/.test(name) && !sh.dev.sections.has(key)) sh.dev.sections.set(key, ["shutdown"]);
    sh.enter(name.includes(".") ? "subif" : "if", key);
  });
  add("config", "", "interface range <range>", (sh, [ports]) => sh.enter("range", ports.map((port) => "interface " + port)));

  const ACL_KINDS = { standard: "std", extended: "ext" };
  function openAcl(sh, kind, name, negate) {
    if (negate) { sh.dev.acls.delete(name); return ""; }
    const known = sh.dev.acls.get(name);
    if (known && known.kind !== kind) return "% A named " + known.kind + " IP access list with this name already exists";
    if (!known) sh.dev.acls.set(name, { kind, entries: [] });
    sh.enter(ACL_KINDS[kind]);
    sh.acl = name;
    return "";
  }
  add("config", "", "ip access-list (standard|extended) <word>", (sh, [name], text, negate) => openAcl(sh, text.split(" ")[2], name, negate));

  function aclEntry(acl, text, values, seq) {
    const words = text.split(" ");
    const entry = { seq, action: words[0], text, hits: 0 };
    if (entry.action === "remark") return { seq, remark: text.slice(7) };
    entry.log = words[words.length - 1] === "log";
    if (acl.kind === "standard") { [entry.src] = values; return entry; }
    entry.proto = words[1];
    const rest = [...values];
    entry.src = rest.shift();
    if (rest[0].test) entry.sport = rest.shift();
    entry.dst = rest.shift();
    if (rest[0]) entry.dport = rest.shift();
    return entry;
  }
  function putAce(sh, name, text, values, negate) {
    const acl = sh.dev.acls.get(name);
    const given = /^\d+ /.exec(text);
    const body = given ? text.slice(given[0].length) : text;
    if (negate) {
      const size = acl.entries.length;
      acl.entries = acl.entries.filter((entry) => (given ? entry.seq !== +given[0] : entry.text !== body && "remark " + entry.remark !== body));
      return acl.entries.length === size ? "% Entry not found" : "";
    }
    if (!/^remark/.test(body) && acl.entries.some((entry) => entry.text === body)) return "% Duplicate entry";
    const seqs = acl.entries.filter((entry) => entry.action).map((entry) => entry.seq);
    // A comment sits just before the next rule and has no number of its own.
    const seq = given ? +given[0] : /^remark/.test(body) ? Math.max(0, ...seqs) + 0.5 : Math.floor(Math.max(0, ...seqs) / 10) * 10 + 10;
    if (seqs.includes(seq)) return "% Duplicate sequence number";
    acl.entries.push(aclEntry(acl, body, given ? values.slice(1) : values, seq));
    acl.entries.sort((a, b) => a.seq - b.seq);
    return "";
  }
  const ace = (sh, values, text, negate) => putAce(sh, sh.acl, text, values, negate);
  const STD = "(permit|deny) <addr> [log]";
  const EXT = "(permit|deny) (ip|icmp|ospf) <addr> <addr> [log]";
  const EXT_PORT = "(permit|deny) (tcp|udp) <addr> [<port>] <addr> [<port>] [log]";
  const hostAce = (sh, values, text, negate) => {
    const [, seq = "", action, addr] = /^(?:(\d+) )?(permit|deny) (\S+)/.exec(text);
    return putAce(sh, sh.acl, (seq && seq + " ") + action + " host " + addr, [...(seq ? [seq] : []), { addr: parse4(addr), wild: 0n }], negate);
  };
  add("std", "", "[<num:1-9999>] " + STD, ace);
  add("std", "", "[<num:1-9999>] (permit|deny) <ip>", hostAce);
  add("ext", "", "[<num:1-9999>] " + EXT, ace);
  add("ext", "", "[<num:1-9999>] " + EXT_PORT, ace);
  add("std ext", "", "remark <line>", ace);
  add("std ext", "", "<num:1-9999>", (sh, [seq], text, negate) => (negate ? putAce(sh, sh.acl, seq + " x", [], true) : "% Incomplete command."));
  const numbered = (sh, values, text, negate) => {
    const [, name, rest] = /^access-list (\d+) (.*)$/.exec(text);
    const kind = +name < 100 ? "standard" : "extended";
    if (negate) { sh.dev.acls.delete(name); return ""; }
    if (!sh.dev.acls.has(name)) sh.dev.acls.set(name, { kind, entries: [], numbered: true });
    return putAce(sh, name, rest, values.slice(1), false);
  };
  add("config", "", "access-list <num:1-99> " + STD, numbered);
  add("config", "", "access-list <num:100-199> " + EXT, numbered);
  add("config", "", "access-list <num:100-199> " + EXT_PORT, numbered);

  const route4 = (sh, values, text, negate) => {
    if (negate) { sh.dev.drop("", text); return ""; }
    const [net, mask] = values;
    if (parse4(net) & ~parse4(mask) & 0xffffffffn) return "%Inconsistent address and mask";
    sh.dev.put("", text, text, true);
    return "";
  };
  add("config", "r", "ip route <ip> <mask> <ip> [<num:1-255>]", route4);
  add("config", "r", "ip route <ip> <mask> <if> [<ip>] [<num:1-255>]", route4);
  add("config", "r", "ipv6 unicast-routing");
  const route6 = (sh, values, text, negate) => {
    const [net, len] = values[0].split("/");
    const clean = text.replace(values[0], fmt6(netOf(parse6(net), +len, 6)) + "/" + len);
    if (negate) { sh.dev.drop("", clean); return ""; }
    if (/^FE80/.test(values[1])) return "% Interface has to be specified for a link-local nexthop";
    sh.dev.put("", clean, clean, true);
    return "";
  };
  add("config", "r", "ipv6 route <pfx6> <ip6> [<num:1-254>]", route6);
  add("config", "r", "ipv6 route <pfx6> <if> [<ip6>] [<num:1-254>]", route6);

  add("config", "r", "router ospf <num:1-65535>", section("router"));
  add("config", "r", "ipv6 router ospf <num:1-65535>", (sh, v, text, negate) => (sh.dev.has("", "ipv6 unicast-routing") || negate ? section("router6")(sh, v, text, negate) : "%IPv6 routing not enabled"));
  add("config", "r", "router ospfv3 <num:1-65535>", section("router6"));
  add("router router6", "r", "router-id <ip>");
  add("router", "r", "network <ip> <wild> area <num:0-4294967295>", (sh, [net, wild, area], text, negate) => {
    const clean = "network " + fmt4(parse4(net) & ~parse4(wild) & 0xffffffffn) + " " + wild + " area " + area;
    if (negate) sh.dev.drop(sh.section, clean);
    else sh.dev.put(sh.section, clean, clean, true);
  });
  const passive = (sh, values, text, negate) => {
    const lines = sh.dev.lines(sh.section);
    const quiet = lines.includes("passive-interface default");
    sh.dev.drop(sh.section, text);
    sh.dev.drop(sh.section, "no " + text);
    if (values.length && negate && quiet) sh.dev.put(sh.section, "no " + text, "no " + text, true);
    else if (!negate && !(values.length && quiet)) sh.dev.put(sh.section, text, text, true);
  };
  add("router router6", "r", "passive-interface default", passive);
  add("router router6", "r", "passive-interface <if>", passive);
  add("router router6", "r", "default-information originate [always]", "default-information originate");
  add("router router6", "r", "auto-cost reference-bandwidth <num:1-4294967>");
  add("router6", "r", "address-family ipv6 unicast", (sh) => { const parent = sh.section; sh.enter("af", parent); sh.parent = parent; });
  add("af", "r", "passive-interface <if>", passive);

  add("config", "r", "ip dhcp excluded-address <ip> [<ip>]", "+");
  add("config", "r", "ip dhcp pool <word>", section("dhcp"));
  add("dhcp", "r", "network <ip> <mask>", (sh, [net, mask], text, negate) => {
    if (negate) sh.dev.drop(sh.section, "network");
    else sh.dev.put(sh.section, "network " + fmt4(parse4(net) & parse4(mask)) + " " + mask, "network");
  });
  add("dhcp", "r", "default-router <ip>");
  add("dhcp", "r", "dns-server <ip>");
  add("dhcp", "r", "domain-name <word>");
  add("dhcp", "r", "lease <num:0-365>");

  add("config", "r", "ip nat inside source list <word> interface <if> [overload]", "+");
  add("config", "r", "ip nat inside source list <word> pool <word> [overload]", "+");
  add("config", "r", "ip nat inside source static <ip> <ip>", "+");
  add("config", "r", "ip nat inside source static (tcp|udp) <ip> <num:1-65535> <ip> <num:1-65535>", "+");
  add("config", "r", "ip nat pool <word> <ip> <ip> netmask <mask>", "+");

  add("config", "s", "spanning-tree mode (rapid-pvst|pvst)", "spanning-tree mode");
  const setPriority = (sh, ids, pick) => {
    for (const id of vlanList(ids)) {
      const value = pick(id);
      const key = "spanning-tree vlan " + id + " priority";
      if (value === null) sh.dev.drop("", key);
      else sh.dev.put("", key + " " + value, key);
    }
  };
  add("config", "s", "spanning-tree vlan <vlans> priority <num:0-61440>", (sh, [ids, value], text, negate) => {
    if (!negate && +value % 4096) return "% Bridge Priority must be in increments of 4096.\n% Allowed values are:\n  0     4096  8192  12288 16384 20480 24576 28672\n  32768 36864 40960 45056 49152 53248 57344 61440";
    setPriority(sh, ids, () => (negate ? null : +value));
    return "";
  });
  add("config", "s", "spanning-tree vlan <vlans> root (primary|secondary)", (sh, [ids], text, negate) => {
    setPriority(sh, ids, (id) => {
      if (negate) return null;
      if (text.endsWith("secondary")) return 28672;
      const others = Object.values(sh.net.devices).filter((dev) => dev.kind === "switch" && dev !== sh.dev && dev.vlans().includes(id));
      const lowest = Math.min(32768, ...others.map((dev) => sh.net.bridge(dev, id).priority - id));
      return lowest > 24576 ? 24576 : Math.max(0, lowest - 4096);
    });
  });
  add("config", "s", "spanning-tree portfast [edge] [bpduguard] default", (sh, v, text, negate) => { if (negate) sh.dev.drop("", text); else sh.dev.put("", text, text); });
  add("config", "s", "ip dhcp snooping");
  add("config", "s", "ip dhcp snooping vlan <vlans>");
  add("config", "s", "ip dhcp snooping information option");
  add("config", "s", "ip arp inspection vlan <vlans>");
  add("config", "s", "ip arp inspection filter <word> vlan <vlans>");
  add("config", "s", "arp access-list <word>", section("arpacl"));
  add("arpacl", "s", "permit ip host <ip> mac host <mac>", "+");
  add("config", "s", "ipv6 nd raguard policy <word>", section("raguard"));
  add("raguard", "s", "device-role (host|router|switch)", "device-role");

  // ---------------------------------------------------------------- Interface configuration

  add("if", "", "description <line>");
  add("if", "", "shutdown", (sh, v, text, negate) => { for (const key of sh.sections) { if (negate) sh.dev.drop(key, "shutdown"); else sh.dev.put(key, "shutdown", "shutdown"); } });
  add("if", "", "duplex (auto|full|half)", "duplex");
  add("if", "", "speed (auto|10|100|1000)", "speed");
  add("if", "", "cdp enable");
  add("if", "", "ip address dhcp", (sh, v, t, negate) => { if (negate) sh.dev.drop(sh.section, "ip address"); else sh.dev.put(sh.section, "ip address dhcp", "ip address"); });
  add("if", "", "ip address <ip> <mask>", (sh, [ip, mask], text, negate, whole) => {
    const { dev } = sh;
    if (negate) { dev.drop(sh.section, "ip address"); return ""; }
    const name = sh.section.slice(10);
    if (dev.kind === "switch" && !name.startsWith("Vlan")) return "% Invalid input detected.\nThis is a Layer 2 port, so it can't have an IP address. Use interface vlan.";
    if (name.includes(".") && dev.get(sh.section, "encapsulation dot1q") === null) {
      return "% Configuring IP routing on a LAN subinterface is only allowed if that\nsubinterface is already configured as part of an IEEE 802.10, IEEE 802.1Q,\nor ISL vLAN.";
    }
    const len = maskLen(parse4(mask));
    const addr = parse4(ip);
    const host = addr & ~maskOf(len, 4) & 0xffffffffn;
    if (len < 31 && (host === 0n || host === (~maskOf(len, 4) & 0xffffffffn))) return "Bad mask /" + len + " for address " + ip;
    const clash = sh.net.interfaces(dev).find((item) => item.name !== name && item.v4.some((a) => inNet(addr, a.addr, Math.min(len, a.len), 4)));
    if (clash) return "% " + fmt4(netOf(addr, len, 4)) + " overlaps with " + clash.name;
    dev.put(sh.section, "ip address " + ip + " " + mask, "ip address");
    return "";
  });
  add("if", "", "ipv6 address <pfx6> [eui-64]", "+");
  add("if", "", "ipv6 address <ip6> link-local", (sh, [addr], text, negate) => {
    for (const key of sh.sections) {
      const old = sh.dev.lines(key).find((line) => /^ipv6 address .* link-local$/.test(line));
      if (old) sh.dev.drop(key, old);
      if (!negate) sh.dev.put(key, text, text, true);
    }
  });
  add("if", "r", "encapsulation dot1q <num:1-4094> [native]", (sh, v, text, negate) => {
    if (!sh.section.includes(".")) return "% Invalid input detected.\nUse this on a subinterface, such as g0/0.10.";
    if (negate) sh.dev.drop(sh.section, "encapsulation dot1q");
    else sh.dev.put(sh.section, text, "encapsulation dot1q");
    return "";
  });
  add("if", "r", "ip nat (inside|outside)", (sh, v, text, negate) => { for (const key of sh.sections) { if (negate) sh.dev.drop(key, text); else sh.dev.put(key, text, "ip nat"); } });
  add("if", "r", "ip helper-address <ip>", "+");
  add("if", "r", "ip access-group <word> (in|out)", (sh, [name], text, negate) => {
    const way = text.split(" ").pop();
    for (const key of sh.sections) {
      const old = sh.dev.lines(key).find((line) => /^ip access-group /.test(line) && line.endsWith(" " + way));
      if (old) sh.dev.drop(key, old);
      if (!negate) sh.dev.put(key, text, text, true);
    }
  });
  add("if", "r", "ip ospf <num:1-65535> area <num:0-4294967295>", (sh, [id, area], text, negate) => {
    const key = "ip ospf " + id + " area";
    for (const own of sh.sections) {
      if (negate) sh.dev.drop(own, key);
      else sh.dev.put(own, key + " " + area, key);
    }
    if (negate) return;
    if (!sh.dev.sections.has("router ospf " + id)) sh.dev.sections.set("router ospf " + id, []);
  });
  add("if", "r", "(ip|ipv6) ospf cost <num:1-65535>");
  add("if", "r", "(ip|ipv6) ospf priority <num:0-255>");
  add("if", "r", "(ip|ipv6) ospf hello-interval <num:1-65535>");
  add("if", "r", "(ip|ipv6) ospf dead-interval <num:1-65535>");
  add("if", "r", "ip ospf network (point-to-point|broadcast)", "ip ospf network");
  add("if", "r", "ipv6 ospf network (point-to-point|broadcast)", "ipv6 ospf network");
  add("if", "r", "ipv6 ospf <num:1-65535> area <num:0-4294967295>", (sh, [id, area], text, negate) => {
    if (!negate && !sh.dev.has("", "ipv6 unicast-routing")) return "%IPv6 routing not enabled";
    for (const key of sh.sections) {
      if (negate) sh.dev.drop(key, "ipv6 ospf " + id + " area");
      else sh.dev.put(key, text, "ipv6 ospf " + id + " area");
    }
    if (negate) return "";
    if (!sh.dev.sections.has("ipv6 router ospf " + id)) sh.dev.sections.set("ipv6 router ospf " + id, []);
    return "";
  });
  add("if", "r", "ospfv3 <num:1-65535> ipv6 area <num:0-4294967295>");
  add("if", "r", "standby <num:0-255> ip <ip>", "+");
  add("if", "r", "standby <num:0-255> priority <num:0-255>", "+");
  add("if", "r", "standby <num:0-255> preempt", "+");

  add("if", "s", "switchport mode (access|trunk|dynamic auto|dynamic desirable)", "switchport mode");
  const accessVlan = (sh, [id], text, negate) => {
    const out = [];
    for (const key of sh.sections) {
      if (negate) { sh.dev.drop(key, "switchport access vlan"); continue; }
      if (!sh.dev.vlans().includes(+id)) { sh.dev.sections.set("vlan " + id, []); out.push("% Access VLAN does not exist. Creating vlan " + id); }
      sh.dev.put(key, text, "switchport access vlan");
    }
    return out;
  };
  add("if", "s", "switchport access vlan <num:1-4094>", accessVlan);
  add("if", "s", "switchport voice vlan <num:1-4094>");
  add("if", "s", "switchport trunk native vlan <num:1-4094>");
  const trunkList = (change) => (sh, [ids], text, negate) => {
    const key = "switchport trunk allowed vlan";
    for (const own of sh.sections) {
      for (const target of [own, ...sh.portsBehind(own, text)]) {
        if (negate) { sh.dev.drop(target, key); continue; }
        const old = sh.dev.get(target, key);
        const now = change(old === null ? null : old === "none" ? [] : vlanList(old), ids ? vlanList(ids) : null);
        if (now === null) sh.dev.drop(target, key);
        else sh.dev.put(target, key + " " + (now.length ? fmtVlans(now) : "none"), key);
      }
    }
  };
  add("if", "s", "switchport trunk allowed vlan <vlans>", trunkList((old, ids) => ids));
  add("if", "s", "switchport trunk allowed vlan all", trunkList(() => null));
  add("if", "s", "switchport trunk allowed vlan none", trunkList(() => []));
  add("if", "s", "switchport trunk allowed vlan add <vlans>", trunkList((old, ids) => old && [...new Set([...old, ...ids])].sort((a, b) => a - b)));
  add("if", "s", "switchport trunk allowed vlan remove <vlans>", trunkList((old, ids) => (old || vlanList("1-4094")).filter((id) => !ids.includes(id))));
  add("if", "s", "switchport trunk encapsulation dot1q", () => "% This switch only supports 802.1Q, so it doesn't need this command.");
  add("if", "s", "switchport nonegotiate", (sh, v, text, negate) => {
    for (const own of sh.sections) {
      if (!negate && !/^(trunk|access)$/.test(sh.dev.get(own, "switchport mode") || "")) return "Command rejected: Conflict between 'nonegotiate' and 'dynamic' status on this interface: " + short(own.slice(10));
      for (const target of [own, ...sh.portsBehind(own, text)]) { if (negate) sh.dev.drop(target, text); else sh.dev.put(target, text, text); }
    }
    return "";
  });
  add("if", "s", "switchport port-security", (sh, v, text, negate) => {
    for (const own of sh.sections) {
      if (!negate && !/^(trunk|access)$/.test(sh.dev.get(own, "switchport mode") || "")) return "Command rejected: " + own.slice(10) + " is a dynamic port.";
      if (negate) sh.dev.sections.set(own, sh.dev.lines(own).filter((line) => line !== text));
      else if (!sh.dev.has(own, text)) sh.dev.sections.get(own).push(text);
    }
    return "";
  });
  add("if", "s", "switchport port-security maximum <num:1-8192>");
  add("if", "s", "switchport port-security violation (protect|restrict|shutdown)", "switchport port-security violation");
  add("if", "s", "switchport port-security mac-address sticky");
  add("if", "s", "switchport port-security mac-address <mac>", "+");
  add("if", "s", "spanning-tree portfast [edge]", (sh, v, text, negate) => {
    for (const own of sh.sections) { if (negate) sh.dev.drop(own, "spanning-tree portfast"); else sh.dev.put(own, text, "spanning-tree portfast"); }
    return negate ? "" : "%Warning: portfast should only be enabled on ports connected to a single\n host. Connecting hubs, concentrators, switches, bridges, etc... to this\n interface when portfast is enabled, can cause temporary bridging loops.\n Use with CAUTION\n\n" + (sh.sections.length > 1 ? "%Portfast will be configured in " + sh.sections.length + " interfaces due to the range command\n but will only have effect when the interfaces are in a non-trunking mode." : "%Portfast has been configured on " + sh.sections[0].slice(10) + " but will only\n have effect when the interface is in a non-trunking mode.");
  });
  add("if", "s", "spanning-tree bpduguard (enable|disable)", "spanning-tree bpduguard");
  add("if", "s", "spanning-tree guard (root|loop|none)", "spanning-tree guard");
  add("if", "s", "channel-group <num:1-6> mode (active|passive|on)", (sh, [group], text, negate) => {
    for (const own of sh.sections) {
      if (negate) { sh.dev.drop(own, "channel-group"); continue; }
      sh.dev.put(own, text, "channel-group");
      const channel = "interface Port-channel" + group;
      if (!sh.dev.sections.has(channel)) {
        sh.dev.sections.set(channel, sh.dev.lines(own).filter((line) => line.startsWith("switchport")));
        return "Creating a port-channel interface Port-channel " + group;
      }
    }
    return "";
  });
  // Keep going through the range after the port-channel is made.
  const channelEntries = COMMANDS.if.filter((entry) => entry.key === "channel-group");
  for (const entry of channelEntries) {
    const once = entry.run;
    entry.run = (sh, values, text, negate) => { const said = once(sh, values, text, negate); if (said) once(sh, values, text, negate); return said; };
  }
  add("if", "s", "ip dhcp snooping trust");
  add("if", "s", "ip dhcp snooping limit rate <num:1-2048>");
  add("if", "s", "ip arp inspection trust");
  add("if", "s", "storm-control (broadcast|multicast|unicast) level <word>", "+");
  add("if", "s", "storm-control action (shutdown|trap)", "+");
  add("if", "s", "ipv6 nd raguard attach-policy <word>");
  add("if", "s", "power inline (auto|never)", "power inline");

  // ---------------------------------------------------------------- Running configuration

  function running(dev) {
    const out = ["!", "hostname " + dev.host, "!"];
    const globals = dev.lines("");
    const late = /^(ip route|ipv6 route|ip nat|ip default-gateway|banner)/;
    out.push(...globals.filter((line) => !late.test(line)), "!");
    const keys = [...dev.sections.keys()].filter(Boolean);
    const rank = (key) => ["vlan ", "ip dhcp pool", "tacacs", "radius", "ipv6 nd", "arp ", "interface ", "router ", "ipv6 router", "line "].findIndex((start) => key.startsWith(start));
    const nameRank = (key) => (key.startsWith("interface ") ? ["Loop", "Port", "Fast", "Giga", "Vlan"].findIndex((start) => key.slice(10).startsWith(start)) : 0);
    keys.sort((a, b) => rank(a) - rank(b) || nameRank(a) - nameRank(b) || a.localeCompare(b, "en", { numeric: true }));
    const block = (key) => {
      if (key === "line vty 0 15") { out.push("line vty 0 4", ...dev.lines(key).map((line) => " " + line), "line vty 5 15", ...dev.lines(key).map((line) => " " + line)); return; }
      const lines = [...dev.lines(key)];
      if (key.startsWith("interface ") && dev.kind === "router" && !lines.some((line) => line.startsWith("ip address"))) lines.unshift("no ip address");
      out.push(key, ...lines.map((line) => " " + line), "!");
    };
    keys.filter((key) => !key.startsWith("line ")).forEach(block);
    out.push(...globals.filter((line) => late.test(line)));
    for (const [name, acl] of dev.acls) {
      out.push("!", "ip access-list " + acl.kind + " " + name);
      for (const entry of acl.entries) out.push(" " + (entry.action ? entry.text : "remark " + entry.remark));
    }
    out.push("!");
    keys.filter((key) => key.startsWith("line ")).forEach(block);
    out.push("end");
    return out.join("\n");
  }

  // ---------------------------------------------------------------- Show commands

  const show = (kind, text, run) => add("exec priv", kind, "show " + text, run);
  const both = (item) => [item.admin === false ? "administratively down" : item.up ? "up" : "down", item.up ? "up" : "down"];
  const portState = (sh, port) => (!sh.net.adminUp(sh.dev, port) ? "disabled" : sh.net.portUp(sh.dev, port) ? "connected" : "notconnect");

  add("priv", "", "show running-config", (sh) => "Building configuration...\n\nCurrent configuration:\n" + running(sh.dev));
  add("priv", "", "show running-config interface <if>", (sh, [name]) => "interface " + name + "\n" + sh.dev.lines("interface " + name).map((line) => " " + line).join("\n") + "\nend");
  add("priv", "", "show startup-config", (sh) => sh.dev.startup || "startup-config is not present");
  add("priv", "", "copy running-config startup-config", (sh) => {
    const { dev } = sh;
    sh.ask = {
      text: "Destination filename [startup-config]? ",
      then: () => { dev.startup = running(dev); sh.net.events.push({ on: dev.name, command: "copy running-config startup-config", out: "[OK]" }); return "Building configuration...\n[OK]"; },
    };
    return "";
  });
  // Copying to a server asks for its address and a file name, even when both are in the command.
  const copyOut = (sh, how, given) => {
    const [, login, host = "", file] = /^(?:\/\/)?(?:([^@/]+)@)?([^/]*)(?:\/(.+))?$/.exec(given || "") || [];
    const { dev } = sh;
    const usual = file || dev.host.toLowerCase() + "-confg";
    const fail = (ip, name, why) => "%Error opening " + how + "://" + ip + "/" + name + " (" + why + ")";
    const send = (ip, name) => {
      const met = sh.net.reach(dev, parse4(ip), how === "tftp" ? "udp" : "tcp", { tftp: 69, ftp: 21, scp: 22 }[how]);
      if (!met.ok || met.dev.kind !== "host") return fail(ip, name, "Timed out");
      if (how === "ftp" && !(dev.get("", "ip ftp username") && dev.get("", "ip ftp password"))) return "Writing " + name + "\n" + fail(ip, name, "Incorrect Login/Password");
      const text = running(dev);
      sh.net.copied.set(ip + "/" + name, text);
      const out = (how === "ftp" ? "Writing " + name + " !" : "!!") + "\n" + text.length + " bytes copied in 0.412 secs (" + Math.round(text.length / 0.412) + " bytes/sec)";
      sh.net.events.push({ on: dev.name, command: "copy running-config " + how + ": " + ip + " " + name, out });
      return out;
    };
    sh.ask = {
      text: "Address or name of remote host [" + host + "]? ",
      then: (typed) => {
        const ip = typed.trim() || host;
        if (parse4(ip) === null) return "%Error: that isn't an address this device can use.";
        sh.ask = {
          text: "Destination filename [" + usual + "]? ",
          then: (name) => {
            const to = name.trim() || usual;
            if (how !== "scp") return send(ip, to);
            sh.ask = { text: "Password: ", secret: true, then: (word) => (login && word ? send(ip, to) : fail(ip, to, "Authentication failed")) };
            return "";
          },
        };
        return "";
      },
    };
    return "";
  };
  for (const how of ["tftp", "ftp", "scp"]) {
    add("priv", "", "copy running-config " + how + ":", (sh) => copyOut(sh, how));
  }
  add("priv", "", "copy running-config <url>", (sh, [url]) => { const [how, rest] = url.split(/:(.*)/); return copyOut(sh, how.toLowerCase(), rest); });
  add("priv", "", "write [memory]", (sh) => { sh.dev.startup = running(sh.dev); return "Building configuration...\n[OK]"; });
  show("", "version", (sh) => "Cisco IOS Software, simulated for the NakaTechLabs CCNA guides\n" + sh.dev.host + " uptime is 1 minute");

  // ---- Time, logs and SNMP

  show("", "clock [detail]", (sh, v, text) => {
    const { at, zone, time, mark, source } = clockOf(sh.net, sh.dev);
    const line = mark + time + " " + zone + " " + DAYS[at.getUTCDay()] + " " + MONTHS[at.getUTCMonth()] + " " + at.getUTCDate() + " " + at.getUTCFullYear();
    return text.endsWith("detail") ? line + "\n" + (source ? "Time source is NTP" : sh.dev.clock ? "Time source is user configuration" : "No time source") : line;
  });
  show("", "ntp status", (sh) => {
    const source = sh.net.ntp(sh.dev);
    return source ? "Clock is synchronized, stratum " + source.stratum + ", reference is " + source.from : "Clock is unsynchronized, stratum 16, no reference clock";
  });
  show("", "ntp associations", (sh) => {
    const { dev, net } = sh;
    const chosen = net.ntp(dev);
    const widths = [18, 16, 5, 6, 6, 7, 8, 9];
    const row = (addr, mark, ref, stratum, reach) => cols([mark + "~" + addr, ref, stratum, reach ? 12 : "-", 64, reach, reach ? "1.000" : "0.000", reach ? "0.500" : "0.000", reach ? "1.204" : "15937."], widths);
    const rows = dev.all("", "ntp server").map((text) => {
      const [addr] = text.split(" ");
      const met = net.reach(dev, parse4(addr), "udp", 123);
      const theirs = met.ok && net.ntp(met.dev, [dev]);
      return theirs ? row(addr, chosen && chosen.from === addr ? "*" : "+", theirs.from, theirs.stratum, 377) : row(addr, " ", ".INIT.", 16, 0);
    });
    if (dev.lines("").some((line) => /^ntp master/.test(line))) rows.unshift(row("127.127.1.1", chosen && chosen.from === "127.127.1.1" ? "*" : " ", ".LOCL.", +(dev.get("", "ntp master") || 8) - 1, 377));
    return [cols(["  address", "ref clock", "st", "when", "poll", "reach", "delay", "offset", "disp"], widths), ...rows, " * sys.peer, # selected, + candidate, - outlyer, x falseticker, ~ configured"].join("\n");
  });
  show("", "logging", (sh) => {
    const { dev } = sh;
    const level = (where, usual) => { const word = (dev.get("", where) || "").split(" ").pop(); return LEVELS.includes(word) ? word : usual; };
    const hosts = dev.all("", "logging host");
    return ["Syslog logging: enabled", "    Console logging: level " + level("logging console", "debugging"), "    Monitor logging: level " + level("logging monitor", "debugging"),
      "    Buffer logging:  level " + level("logging buffered", "debugging") + ", " + dev.log.length + " messages logged", "    Trap logging: level " + level("logging trap", "informational"),
      ...hosts.map((ip) => "        Logging to " + ip + "  (udp port 514, link " + (sh.net.reach(dev, parse4(ip), "udp", 514).ok ? "up" : "down") + ")"), "",
      "Log Buffer (" + (/\d+/.exec(dev.get("", "logging buffered") || "") || [8192])[0] + " bytes):", "", ...dev.log.map((one) => one.text)].join("\n");
  });
  show("", "snmp user", (sh) => [...sh.dev.snmpUsers].map(([name, user]) => ["User name: " + name, "storage-type: nonvolatile        active", "Authentication Protocol: " + user.auth, "Privacy Protocol: " + user.priv, "Group-name: " + user.group].join("\n")).join("\n\n"));
  show("", "snmp community", (sh) => sh.dev.all("", "snmp-server community").map((text) => { const [name, way, acl] = text.split(" "); return "Community name: " + name + "\nAccess: " + (way === "RO" ? "read-only" : "read-write") + (acl ? "\tAccess list: " + acl : ""); }).join("\n\n"));
  show("", "snmp host", (sh) => sh.dev.all("", "snmp-server host").map((text) => { const words = text.split(" "); return "Notification host: " + words[0] + "\tudp-port: 162\ttype: trap\nuser: " + words[words.length - 1] + "\tsecurity model: v" + (text.includes("version 3") ? "3 " + words[words.length - 2] : "2c"); }).join("\n"));

  show("", "ip interface brief", (sh) => {
    const rows = [["Interface", "IP-Address", "OK?", "Method", "Status", "Protocol"]];
    const row = (item, addr, method) => rows.push([item.name, addr, "YES", method, ...both(item)]);
    if (sh.dev.kind === "switch") for (const port of sh.dev.ports) row({ name: port, up: sh.net.portUp(sh.dev, port), admin: sh.net.adminUp(sh.dev, port) }, "unassigned", "unset");
    const items = sh.net.interfaces(sh.dev).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    if (sh.dev.kind === "switch") items.reverse();
    for (const item of items) row(item, item.v4.length ? fmt4(item.v4[0].addr) : "unassigned", item.v4.length ? "manual" : "unset");
    return rows.map((cells) => cols(cells, [23, 16, 4, 7, 22])).join("\n");
  });
  show("r", "ipv6 interface brief", (sh) => sh.net.interfaces(sh.dev).map((item) => {
    const [status, protocol] = both(item);
    const list = item.v6.length ? [item.ll, ...item.v6.map((a) => a.addr)].map((addr) => "    " + fmt6(addr)) : ["    unassigned"];
    return pad(item.name, 23) + "[" + status + "/" + protocol + "]\n" + list.join("\n");
  }).join("\n"));
  show("r", "ipv6 interface <if>", (sh, [name]) => {
    const item = sh.net.ifaceOf(sh.dev, name);
    if (!item || !item.v6.length) return name + " is " + (item ? both(item)[0] : "down") + "\n  IPv6 is not enabled on this interface";
    const groups = ["FF02::1", ...(sh.dev.has("", "ipv6 unicast-routing") ? ["FF02::2"] : []), ...(sh.net.ospfInterfaces(sh.dev, 6).some((one) => one.item.name === name) ? ["FF02::5", "FF02::6"] : []),
      ...new Set([item.ll, ...item.v6.map((a) => a.addr)].map((addr) => fmt6((0xff0200000000000000000001ffn << 24n) | (addr & 0xffffffn))))];
    return [name + " is " + both(item)[0] + ", line protocol is " + both(item)[1], "  IPv6 is enabled, link-local address is " + fmt6(item.ll), "  Global unicast address(es):",
      ...item.v6.map((a) => "    " + fmt6(a.addr) + ", subnet is " + fmt6(netOf(a.addr, a.len, 6)) + "/" + a.len), "  Joined group address(es):", ...groups.map((group) => "    " + group)].join("\n");
  });
  show("", "ip interface <if>", (sh, [name]) => {
    const item = sh.net.ifaceOf(sh.dev, name);
    if (!item) return "% Interface not found";
    const [status, protocol] = both(item);
    const get = (way) => (sh.dev.all("interface " + name, "ip access-group").find((text) => text.endsWith(" " + way)) || "not set").split(" " + way)[0];
    const helpers = sh.dev.all("interface " + name, "ip helper-address");
    return [name + " is " + status + ", line protocol is " + protocol, item.v4.length ? "  Internet address is " + fmt4(item.v4[0].addr) + "/" + item.v4[0].len : "  Internet protocol processing disabled",
      "  Helper address is " + (helpers.join(" ") || "not set"), "  Outgoing access list is " + get("out"), "  Inbound  access list is " + get("in")].join("\n");
  });

  show("", "interfaces <if>", (sh, [name]) => {
    const physical = sh.dev.ports.includes(name);
    const item = physical && sh.dev.kind === "switch" ? { up: sh.net.portUp(sh.dev, name), admin: sh.net.adminUp(sh.dev, name), v4: [] } : sh.net.ifaceOf(sh.dev, name);
    if (!item) return "% Interface not found";
    const [status, protocol] = both(item);
    const speed = name.startsWith("Fast") ? "100Mb/s" : "1000Mb/s";
    return [name + " is " + status + ", line protocol is " + protocol + (physical && sh.dev.kind === "switch" ? " (" + portState(sh, name) + ")" : ""), "  Hardware address is " + fmtMac(sh.dev.macOf(name)),
      ...(sh.dev.get("interface " + name, "description") ? ["  Description: " + sh.dev.get("interface " + name, "description")] : []),
      ...(item.v4.length ? ["  Internet address is " + fmt4(item.v4[0].addr) + "/" + item.v4[0].len] : []), "  Full-duplex, " + speed, "     0 input errors, 0 CRC, 0 frame, 0 overrun, 0 ignored", "     0 output errors, 0 collisions, 0 late collision"].join("\n");
  });
  show("s", "interfaces status [err-disabled]", (sh, v, text) => {
    const rows = [["Port", "Name", "Status", "Vlan", "Duplex", "Speed"]];
    if (!text.endsWith("disabled")) {
      for (const port of sh.dev.ports) {
        const up = sh.net.portUp(sh.dev, port);
        const speed = port.startsWith("Fast") ? "100" : "1000";
        rows.push([short(port), (sh.dev.get("interface " + port, "description") || "").slice(0, 16), portState(sh, port), sh.net.trunking(sh.dev, port) && up ? "trunk" : String(sh.net.accessVlan(sh.dev, port)), up ? "a-full" : "auto", up ? "a-" + speed : "auto"]);
      }
    }
    return rows.map((cells) => cols(cells, [10, 18, 13, 8, 8])).join("\n");
  });
  show("s", "interfaces trunk", (sh) => {
    const ports = sh.dev.ports.filter((port) => sh.net.carrying(sh.dev, port) && sh.net.trunking(sh.dev, port));
    const names = [...new Set(ports.map((port) => sh.net.logical(sh.dev, port)))];
    if (!names.length) return "";
    const first = (name) => ports.find((port) => sh.net.logical(sh.dev, port) === name);
    const exists = sh.dev.vlans();
    const list = (title, pick) => ["", pad("Port", 12) + title, ...names.map((name) => pad(short(name), 12) + pick(first(name), name))];
    const allowed = (port) => sh.net.allowed(sh.dev, port);
    const active = (port) => exists.filter((id) => !allowed(port) || allowed(port).includes(id));
    return [cols(["Port", "Mode", "Encapsulation", "Status", "Native vlan"], [12, 17, 15, 14]),
      ...names.map((name) => cols([short(name), sh.dev.get("interface " + first(name), "switchport mode") === "trunk" ? "on" : "auto", "802.1q", "trunking", String(sh.net.nativeVlan(sh.dev, first(name)))], [12, 17, 15, 14])),
      ...list("Vlans allowed on trunk", (port) => (allowed(port) ? fmtVlans(allowed(port)) : "1-4094")),
      ...list("Vlans allowed and active in management domain", (port) => fmtVlans(active(port))),
      ...list("Vlans in spanning tree forwarding state and not pruned", (port, name) => fmtVlans(active(port).filter((id) => {
        const peer = sh.net.peer(sh.dev, port);
        if (peer.dev.kind !== "switch") return true;
        const state = sh.net.stp(id).roles[sh.dev.name][name];
        return !state || state.state === "FWD";
      })))].join("\n");
  });
  show("s", "interfaces <if> switchport", (sh, [name]) => {
    const get = (key) => sh.dev.get("interface " + name, key);
    const up = sh.net.portUp(sh.dev, name) || name.startsWith("Port");
    const mode = get("switchport mode") || "dynamic auto";
    const access = sh.net.accessVlan(sh.dev, name);
    const label = (id) => id + " (" + (sh.dev.vlans().includes(id) ? vlanName(sh.dev, id) : "Inactive") + ")";
    return ["Name: " + short(name), "Switchport: Enabled", "Administrative Mode: " + (mode === "access" ? "static access" : mode),
      "Operational Mode: " + (!up ? "down" : sh.net.trunking(sh.dev, name) ? "trunk" : "static access"), "Negotiation of Trunking: " + (sh.dev.has("interface " + name, "switchport nonegotiate") || mode === "access" ? "Off" : "On"),
      "Access Mode VLAN: " + label(access), "Trunking Native Mode VLAN: " + label(sh.net.nativeVlan(sh.dev, name)), "Voice VLAN: " + (get("switchport voice vlan") || "none"),
      "Trunking VLANs Enabled: " + (sh.net.allowed(sh.dev, name) ? fmtVlans(sh.net.allowed(sh.dev, name)) : "ALL")].join("\n");
  });

  const vlanName = (dev, id) => (id === 1 ? "default" : dev.get("vlan " + id, "name") || "VLAN" + String(id).padStart(4, "0"));
  show("s", "vlan [brief]", (sh) => {
    const out = [cols(["VLAN", "Name", "Status", "Ports"], [5, 33, 10]), "---- -------------------------------- --------- -------------------------------"];
    const ports = sh.dev.ports.filter((port) => !(sh.net.trunking(sh.dev, port) && sh.net.portUp(sh.dev, port)));
    for (const id of sh.dev.vlans()) {
      const mine = ports.filter((port) => sh.net.accessVlan(sh.dev, port) === id).map(short);
      for (let i = 0; i === 0 || i < mine.length; i += 4) {
        const list = mine.slice(i, i + 4).join(", ");
        out.push(i ? " ".repeat(48) + list : cols([id, vlanName(sh.dev, id), "active", list], [5, 33, 10]));
      }
    }
    return out.concat(["1002 fddi-default                     act/unsup", "1003 token-ring-default               act/unsup", "1004 fddinet-default                  act/unsup", "1005 trnet-default                    act/unsup"]).join("\n");
  });
  show("s", "mac address-table [dynamic]", (sh) => {
    const rows = [...sh.dev.macTable].map(([key, port]) => [...key.split(" "), port]).filter(([vlan, , port]) => sh.dev.vlans().includes(+vlan) && port);
    rows.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
    return ["          Mac Address Table", "-------------------------------------------", "", "Vlan    Mac Address       Type        Ports", "----    -----------       --------    -----",
      ...rows.map(([vlan, mac, port]) => vlan.padStart(4) + "    " + mac + "    DYNAMIC     " + short(port)), "Total Mac Addresses for this criterion: " + rows.length].join("\n");
  });
  add("priv", "s", "clear mac address-table dynamic", (sh) => { sh.dev.macTable.clear(); });
  show("", "(ip arp|arp)", (sh) => {
    const rows = [["Protocol", "Address", "Age (min)", "Hardware Addr", "Type", "Interface"]];
    for (const item of sh.net.interfaces(sh.dev)) if (item.up) for (const a of item.v4) rows.push(["Internet", fmt4(a.addr), "        -", fmtMac(sh.dev.macOf(item.name)), "ARPA", item.name]);
    for (const [key, one] of sh.dev.arp) if (key.startsWith("4 ")) rows.push(["Internet", key.slice(2), "        0", one.mac, "ARPA", one.name]);
    return rows.map((cells) => cols(cells, [10, 17, 11, 16, 7])).join("\n");
  });
  show("r", "ipv6 neighbors", (sh) => ["IPv6 Address                              Age Link-layer Addr State Interface",
    ...[...sh.dev.arp].filter(([key]) => key.startsWith("6 ")).map(([key, one]) => pad(key.slice(2), 42) + "  0 " + one.mac + "  REACH " + short(one.name))].join("\n"));

  // ---- Neighbours by CDP and LLDP

  function discovered(sh, protocol) {
    const on = (dev, port) => (protocol === "cdp" ? !dev.has("", "no cdp run") && !dev.has("interface " + port, "no cdp enable") : dev.has("", "lldp run"));
    return sh.dev.ports.filter((port) => sh.net.portUp(sh.dev, port)).map((port) => ({ port, peer: sh.net.peer(sh.dev, port) }))
      .filter(({ port, peer }) => peer.dev.kind !== "host" && on(sh.dev, port) && on(peer.dev, peer.port));
  }
  const model = (dev) => (dev.kind === "router" ? "CISCO2911" : "WS-C2960");
  show("", "cdp neighbors", (sh) => {
    if (sh.dev.has("", "no cdp run")) return "% CDP is not enabled";
    return ["Capability Codes: R - Router, B - Source Route Bridge, S - Switch, I - IGMP", "", cols(["Device ID", "Local Intrfce", "Holdtme", "Capability", "Platform", "Port ID"], [17, 18, 11, 12, 11]),
      ...discovered(sh, "cdp").map(({ port, peer }) => cols([peer.dev.host, cdpName(port), "155", peer.dev.kind === "router" ? "R B" : "S I", model(peer.dev), cdpName(peer.port)], [17, 18, 11, 12, 11]))].join("\n");
  });
  show("", "cdp neighbors detail", (sh) => discovered(sh, "cdp").map(({ port, peer }) => {
    const item = sh.net.interfaces(peer.dev).find((one) => one.v4.length && (peer.dev.kind === "switch" || one.phys === peer.port));
    return ["-------------------------", "Device ID: " + peer.dev.host, "Entry address(es):", ...(item ? ["  IP address: " + fmt4(item.v4[0].addr)] : []), "Platform: cisco " + model(peer.dev) + ",  Capabilities: " + (peer.dev.kind === "router" ? "Router" : "Switch IGMP"),
      "Interface: " + port + ",  Port ID (outgoing port): " + peer.port, "Holdtime : 155 sec"].join("\n");
  }).join("\n"));
  show("", "lldp neighbors", (sh) => {
    if (!sh.dev.has("", "lldp run")) return "% LLDP is not enabled";
    return [cols(["Device ID", "Local Intf", "Hold-time", "Capability", "Port ID"], [20, 15, 11, 16]),
      ...discovered(sh, "lldp").map(({ port, peer }) => cols([peer.dev.host, short(port), "120", peer.dev.kind === "router" ? "R" : "B", short(peer.port)], [20, 15, 11, 16]))].join("\n");
  });
  show("", "ip ssh", (sh) => (sh.dev.keyBits ? "SSH Enabled - version " + (sh.dev.has("", "ip ssh version 2") ? "2.0" : "1.99") : "SSH Disabled - version 1.99\n%Please create RSA keys to enable SSH (and of atleast 768 bits for SSH v2).") + "\nAuthentication timeout: 120 secs; Authentication retries: 3");
  show("", "ssh", (sh) => (sh.stack.length ? "Connection Version Mode Encryption  Hmac         State                 Username\n0          2.0     IN   aes256-ctr  hmac-sha2-256 Session started       " + sh.user : "%No SSHv2 server connections running."));

  // ---- Routes

  const CODES = "Codes: L - local, C - connected, S - static, O - OSPF\n       E2 - OSPF external type 2, * - candidate default";
  function routeLine(route, fam) {
    const via = fam === 4 && route.code === "S" && route.nh !== undefined ? "" : ", " + route.out;
    if (route.nh === undefined) return (route.code === "S" ? "" : "") + " is directly connected, " + route.out;
    return " [" + route.ad + "/" + route.metric + "] via " + fmt(route.nh, fam) + (route.code.startsWith("O") && fam === 4 ? ", 00:00:12" : "") + via;
  }
  function routes4(sh, filter) {
    const table = sh.net.routes(sh.dev, 4);
    const star = table.find((route) => route.len === 0);
    const kept = table.filter(filter || (() => true));
    const out = filter ? [] : [CODES, "", "Gateway of last resort is " + (star ? (star.nh === undefined ? "0.0.0.0" : fmt4(star.nh)) + " to network 0.0.0.0" : "not set"), ""];
    const code = (route) => (route.len === 0 && route.code === "S" ? "S*" : route.code);
    for (const route of kept.filter((one) => one.len === 0)) out.push(pad(code(route), 6) + "0.0.0.0/0" + routeLine(route, 4));
    const groups = new Map();
    for (const route of kept.filter((one) => one.len > 0)) {
      const top = Number(route.net >> 24n);
      const len = top < 128 ? 8 : top < 192 ? 16 : 24;
      const key = fmt4(netOf(route.net, Math.min(len, route.len), 4)) + "/" + len;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(route);
    }
    const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    for (const [key, list] of [...groups].sort(([a], [b]) => order(parse4(a.split("/")[0]), parse4(b.split("/")[0])))) {
      list.sort((a, b) => order(a.net, b.net) || a.len - b.len);
      const whole = list.length === 1 && fmt4(list[0].net) + "/" + list[0].len === key;
      if (whole) { out.push(pad(code(list[0]), 6) + key + routeLine(list[0], 4)); continue; }
      const masks = new Set(list.map((route) => route.len));
      out.push("      " + (masks.size > 1 ? key + " is variably subnetted, " + list.length + " subnets, " + masks.size + " masks" : key.split("/")[0] + "/" + list[0].len + " is subnetted, " + list.length + " subnets"));
      for (const route of list) out.push(pad(code(route), 9) + fmt4(route.net) + "/" + route.len + routeLine(route, 4));
    }
    return out.join("\n");
  }
  show("r", "ip route", (sh) => routes4(sh));
  show("r", "ip route (static|connected|ospf)", (sh, v, text) => routes4(sh, (route) => (text.endsWith("static") ? route.code === "S" : text.endsWith("ospf") ? route.code.startsWith("O") : /[CL]/.test(route.code))));
  show("r", "ip route <ip>", (sh, [ip]) => {
    const route = sh.net.lookup(sh.dev, parse4(ip), 4);
    if (!route) return "% Network not in table";
    const known = route.code.startsWith("O") ? "ospf" : route.code === "S" ? "static" : "connected";
    return ["Routing entry for " + fmt4(route.net) + "/" + route.len, "  Known via \"" + known + "\", distance " + route.ad + ", metric " + route.metric, "  Routing Descriptor Blocks:",
      route.nh === undefined ? "  * directly connected, via " + route.out : "  * " + fmt4(route.nh) + (route.code === "S" ? "" : ", via " + route.out)].join("\n");
  });
  const routes6 = (sh, keep) => {
    const table = sh.net.routes(sh.dev, 6).filter(keep || (() => true)).sort((a, b) => (a.net < b.net ? -1 : a.net > b.net ? 1 : a.len - b.len));
    return ["IPv6 Routing Table - default - " + (table.length + (keep ? 0 : 1)) + " entries", CODES, ...table.flatMap((route) => [pad(route.code.replace("O*E2", "OE2"), 4) + fmt6(route.net) + "/" + route.len + " [" + route.ad + "/" + route.metric + "]",
      "     via " + (route.nh === undefined ? route.out + ", " + (route.own ? "receive" : "directly connected") : fmt6(route.nh) + (route.code === "S" && !(route.nh >> 118n === 0x3fan) ? "" : ", " + route.out))]),
      ...(keep ? [] : ["L   FF00::/8 [0/0]", "     via Null0, receive"])].join("\n");
  };
  show("r", "ipv6 route", (sh) => routes6(sh));
  show("r", "ipv6 route (static|ospf|connected)", (sh, v, text) => routes6(sh, (route) => (text.endsWith("static") ? route.code === "S" : text.endsWith("ospf") ? route.code.startsWith("O") : route.code === "C")));

  // ---- OSPF

  show("r", "ip ospf neighbor", (sh) => {
    const list = sh.net.ospfNeighbors(sh.dev, 4);
    if (!list.length) return "";
    return [cols(["Neighbor ID", "Pri", "State", "Dead Time", "Address", "Interface"], [16, 6, 16, 12, 16]),
      ...list.map((one) => cols([fmt4(one.theirs.id), String(one.mine.network === "point-to-point" ? 0 : one.theirs.priority).padStart(3), one.state + "/" + one.role, "00:00:36", fmt4(one.theirs.item.v4[0].addr), one.mine.item.name], [16, 6, 16, 12, 16]))].join("\n");
  });
  show("r", "ipv6 ospf neighbor", (sh) => {
    const list = sh.net.ospfNeighbors(sh.dev, 6);
    if (!list.length) return "";
    return ["            OSPFv3 Router with ID (" + fmt4(sh.net.ospfProcess(sh.dev, 6).id) + ") (Process ID " + sh.net.ospfProcess(sh.dev, 6).process + ")", "", cols(["Neighbor ID", "Pri", "State", "Dead Time", "Interface ID", "Interface"], [16, 6, 16, 12, 16]),
      ...list.map((one) => cols([fmt4(one.theirs.id), String(one.theirs.priority).padStart(3), one.state + "/" + one.role, "00:00:36", String(sh.dev.ports.indexOf(one.theirs.item.phys) + 2), one.mine.item.name], [16, 6, 16, 12, 16]))].join("\n");
  });
  show("r", "ip ospf interface brief", (sh) => {
    const near = sh.net.ospfNeighbors(sh.dev, 4);
    const process = sh.net.ospfProcess(sh.dev, 4);
    if (!process) return "";
    return [cols(["Interface", "PID", "Area", "IP Address/Mask", "Cost", "State", "Nbrs F/C"], [13, 6, 16, 19, 6, 6]),
      ...sh.net.ospfInterfaces(sh.dev, 4).map((one) => {
        const mine = near.filter((item) => item.mine.item.name === one.item.name);
        const state = mine.length ? mine[0].mine.role.trim() : "DR";
        return cols([short(one.item.name), process.process, one.area, fmt4(one.item.v4[0].addr) + "/" + one.item.v4[0].len, one.cost, state === "-" ? "P2P" : state, mine.filter((item) => item.state === "FULL").length + "/" + mine.length], [13, 6, 16, 19, 6, 6]);
      })].join("\n");
  });
  show("r", "ip ospf interface <if>", (sh, [name]) => {
    const one = sh.net.ospfInterfaces(sh.dev, 4).find((item) => item.item.name === name);
    if (!one) return "%OSPF: OSPF not enabled on " + name;
    return [name + " is up, line protocol is up", "  Internet Address " + fmt4(one.item.v4[0].addr) + "/" + one.item.v4[0].len + ", Area " + one.area,
      "  Process ID " + sh.net.ospfProcess(sh.dev, 4).process + ", Router ID " + fmt4(one.id) + ", Network Type " + (one.network === "broadcast" ? "BROADCAST" : "POINT_TO_POINT") + ", Cost: " + one.cost,
      "  Transmit Delay is 1 sec, Priority " + one.priority, "  Timer intervals configured, Hello " + one.hello + ", Dead " + one.dead + ", Wait " + one.dead + ", Retransmit 5", ...(one.passive ? ["    No Hellos (Passive interface)"] : []),
      "  Neighbor Count is " + sh.net.ospfNeighbors(sh.dev, 4).filter((item) => item.mine.item.name === name).length].join("\n");
  });
  show("r", "ip protocols", (sh) => {
    const process = sh.net.ospfProcess(sh.dev, 4);
    if (!process) return "*** IP Routing is NSF aware ***";
    const quiet = sh.net.ospfInterfaces(sh.dev, 4).filter((one) => one.passive);
    return ["Routing Protocol is \"ospf " + process.process + "\"", "  Router ID " + fmt4(process.id), "  Routing for Networks:", ...sh.dev.all(process.key, "network").map((text) => "    " + text),
      ...(quiet.length ? ["  Passive Interface(s):", ...quiet.map((one) => "    " + one.item.name)] : []), "  Distance: (default is 110)"].join("\n");
  });
  add("priv", "r", "clear ip ospf process", (sh) => { sh.ask = { text: "Reset ALL OSPF processes? [no]: ", then: () => "" }; return ""; });

  // ---- Spanning tree and EtherChannel

  function stpBlock(sh, id) {
    const { net, dev } = sh;
    const tree = net.stp(id);
    const top = tree.roots[dev.name];
    const mine = net.bridge(dev, id);
    const isRoot = top === dev;
    const toRoot = tree.rootPort[dev.name];
    const names = new Map();
    for (const port of dev.ports) {
      if (net.carrying(dev, port) && net.carries(dev, port, id)) names.set(net.logical(dev, port), port);
    }
    const rows = [...names].map(([name, port]) => {
      const known = tree.roles[dev.name][name];
      const peer = net.peer(dev, port);
      const fast = dev.lines("interface " + port).some((line) => line.startsWith("spanning-tree portfast"));
      const cost = known ? known.cost : port.startsWith("Fast") ? 19 : 4;
      return cols([short(name), known ? known.role : "Desg", known ? known.state : "FWD", cost, "128." + dev.portNumber(name), "P2p" + (fast && peer.dev.kind !== "switch" ? " Edge" : "") + (known && known.state === "BKN*" ? " *ROOT_Inc" : "")], [20, 5, 4, 10, 9]);
    });
    const bridge = (title, value, mac) => ["  " + title + "Priority    " + value, "             Address     " + fmtMac(mac)];
    return ["VLAN" + String(id).padStart(4, "0"), "  Spanning tree enabled protocol " + (dev.get("", "spanning-tree mode") === "rapid-pvst" ? "rstp" : "ieee"), ...bridge("Root ID    ", net.bridge(top, id).priority, top.mac),
      ...(isRoot ? ["             This bridge is the root"] : ["             Cost        " + tree.dist[dev.name], "             Port        " + dev.portNumber(toRoot.port) + " (" + toRoot.port + ")"]), "",
      "  Bridge ID  Priority    " + mine.priority + "  (priority " + (mine.priority - id) + " sys-id-ext " + id + ")", "             Address     " + fmtMac(dev.mac), "",
      cols(["Interface", "Role", "Sts", "Cost", "Prio.Nbr", "Type"], [20, 5, 4, 10, 9]), "------------------- ---- --- --------- -------- --------------------------------", ...rows].join("\n");
  }
  const active = (sh) => sh.dev.vlans().filter((id) => sh.dev.ports.some((port) => sh.net.carrying(sh.dev, port) && sh.net.carries(sh.dev, port, id)));
  show("s", "spanning-tree", (sh) => active(sh).map((id) => stpBlock(sh, id)).join("\n\n") || "No spanning tree instance exists.");
  show("s", "spanning-tree vlan <num:1-4094>", (sh, [id]) => (active(sh).includes(+id) ? stpBlock(sh, +id) : "Spanning tree instance(s) for vlan " + id + " does not exist."));
  show("s", "spanning-tree summary", (sh) => ["Switch is in " + (sh.dev.get("", "spanning-tree mode") || "pvst") + " mode", "Root bridge for: " + (active(sh).filter((id) => sh.net.stp(id).roots[sh.dev.name] === sh.dev).map((id) => vlanName(sh.dev, id)).join(", ") || "none"), "Configured Pathcost method used is short"].join("\n"));
  show("s", "spanning-tree root", (sh) => active(sh).map((id) => { const tree = sh.net.stp(id); const top = tree.roots[sh.dev.name]; return cols(["VLAN" + String(id).padStart(4, "0"), sh.net.bridge(top, id).priority + " " + fmtMac(top.mac), tree.dist[sh.dev.name], tree.rootPort[sh.dev.name] ? short(tree.rootPort[sh.dev.name].port) : ""], [18, 24, 8]); }).join("\n"));
  show("s", "etherchannel summary", (sh) => {
    const groups = [...new Set(sh.dev.ports.map((port) => sh.net.member(sh.dev, port)).filter(Boolean).map((one) => one.group))];
    return ["Flags:  D - down        P - bundled in port-channel", "        I - stand-alone s - suspended", "        R - Layer3      S - Layer2", "        U - in use      w - waiting to be aggregated", "",
      "Number of channel-groups in use: " + groups.length, "Number of aggregators:           " + groups.length, "", cols(["Group", "Port-channel", "Protocol", "Ports"], [7, 14, 12]), "------+-------------+-----------+-----------------------------------------------",
      ...groups.map((group) => {
        const ports = sh.net.members(sh.dev, group);
        const flags = ports.map((port) => sh.net.flag(sh.dev, port));
        return cols([group, "Po" + group + "(S" + (flags.includes("P") ? "U" : "D") + ")", sh.net.member(sh.dev, ports[0]).mode === "on" ? "-" : "LACP", ports.map((port, i) => short(port) + "(" + flags[i] + ")").join("  ")], [7, 14, 12]);
      })].join("\n");
  });

  // ---- Services and security

  show("r", "ip dhcp binding", (sh) => ["Bindings from all pools not associated with VRF:", cols(["IP address", "Client-ID/Hardware address", "Lease expiration", "Type"], [17, 28, 25]),
    ...sh.dev.leases.map((one) => cols([fmt4(one.addr), "01" + hex(one.mac, 12).replace(/(..)(....)(....)(..)/, "$1.$2.$3.$4"), "Tomorrow at this time", "Automatic"], [17, 28, 25]))].join("\n"));
  show("r", "ip dhcp pool", (sh) => [...sh.dev.sections.keys()].filter((key) => key.startsWith("ip dhcp pool ")).map((key) => {
    const network = sh.dev.get(key, "network");
    if (!network) return "Pool " + key.slice(13) + " :\n No network set";
    const [net, mask] = network.split(" ").map(parse4);
    return "Pool " + key.slice(13) + " :\n Network                        : " + network + "\n Total addresses                : " + ((1 << (32 - maskLen(mask))) - 2) + "\n Leased addresses               : " + sh.dev.leases.filter((one) => inNet(one.addr, net, maskLen(mask), 4)).length;
  }).join("\n"));
  show("r", "ip dhcp conflict", () => "IP address        Detection method   Detection time");
  show("r", "ip nat translations", (sh) => {
    const rows = [["Pro", "Inside global", "Inside local", "Outside local", "Outside global"]];
    for (const one of sh.dev.nat) rows.push([one.proto, one.text[0], one.text[1], one.text[2], one.text[2]]);
    for (const text of sh.dev.all("", "ip nat inside source static")) {
      const words = text.split(" ");
      rows.push(words.length > 2 ? [words[0], words[3] + ":" + words[4], words[1] + ":" + words[2], "---", "---"] : ["---", words[1], words[0], "---", "---"]);
    }
    return rows.length > 1 ? rows.map((cells) => cols(cells, [5, 22, 22, 22])).join("\n") : "";
  });
  show("r", "ip nat statistics", (sh) => {
    const side = (way) => sh.net.interfaces(sh.dev).filter((item) => sh.net.natSide(item) === way).map((item) => item.name).join(", ") || "none";
    const fixed = sh.dev.all("", "ip nat inside source static").length;
    return ["Total active translations: " + (sh.dev.nat.length + fixed) + " (" + fixed + " static, " + sh.dev.nat.length + " dynamic)", "Outside interfaces:", "  " + side("outside"), "Inside interfaces:", "  " + side("inside")].join("\n");
  });
  add("priv", "r", "clear ip nat translation *", (sh) => { sh.dev.nat = []; });
  function aclText(name, acl) {
    return [(acl.kind === "standard" ? "Standard" : "Extended") + " IP access list " + name, ...acl.entries.filter((entry) => entry.action).map((entry) => {
      let { text } = entry;
      if (acl.kind === "standard") text = text.replace(/ host /, " ").replace(/ (\d+\.\S+) (\d+\.\S+)/, " $1, wildcard bits $2");
      return "    " + entry.seq + " " + text + (entry.hits ? " (" + entry.hits + " match" + (entry.hits > 1 ? "es" : "") + ")" : "");
    })].join("\n");
  }
  show("", "[ip] access-lists", (sh) => [...sh.dev.acls].map(([name, acl]) => aclText(name, acl)).join("\n"));
  show("", "[ip] access-lists <word>", (sh, [name]) => (sh.dev.acls.has(name) ? aclText(name, sh.dev.acls.get(name)) : ""));
  add("priv", "", "clear [ip] access-list counters", (sh) => { for (const acl of sh.dev.acls.values()) for (const entry of acl.entries) entry.hits = 0; });

  const secured = (sh) => sh.dev.ports.filter((port) => sh.dev.has("interface " + port, "switchport port-security"));
  function learnedOn(sh, port) { return [...sh.dev.macTable].filter(([, where]) => where === port).map(([key]) => key.split(" ")).filter(([vlan]) => +vlan === sh.net.accessVlan(sh.dev, port)); }
  show("s", "port-security", (sh) => {
    const line = "-".repeat(75);
    const rows = secured(sh).map((port) => ({ port, max: sh.dev.get("interface " + port, "switchport port-security maximum") || 1, now: learnedOn(sh, port).length, action: cap(sh.dev.get("interface " + port, "switchport port-security violation") || "shutdown") }));
    return ["Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action", "                (Count)       (Count)          (Count)", line,
      ...rows.map((row) => short(row.port).padStart(11) + String(row.max).padStart(15) + String(row.now).padStart(13) + "0".padStart(19) + row.action.padStart(17)), line,
      "Total Addresses in System (excluding one mac per port)     : " + rows.reduce((sum, row) => sum + Math.max(0, row.now - 1), 0), "Max Addresses limit in System (excluding one mac per port) : 4096"].join("\n");
  });
  const cap = (text) => text[0].toUpperCase() + text.slice(1);
  show("s", "port-security interface <if>", (sh, [name]) => {
    const key = "interface " + name;
    const on = secured(sh).includes(name);
    const learned = learnedOn(sh, name);
    const sticky = sh.dev.has(key, "switchport port-security mac-address sticky");
    const row = (label, value) => pad(label, 27) + ": " + value;
    return [row("Port Security", on ? "Enabled" : "Disabled"), row("Port Status", on && sh.net.portUp(sh.dev, name) ? "Secure-up" : "Secure-down"), row("Violation Mode", cap(sh.dev.get(key, "switchport port-security violation") || "shutdown")),
      row("Aging Time", "0 mins"), row("Aging Type", "Absolute"), row("SecureStatic Address Aging", "Disabled"),
      row("Maximum MAC Addresses", sh.dev.get(key, "switchport port-security maximum") || 1), row("Total MAC Addresses", on ? learned.length : 0), row("Configured MAC Addresses", sh.dev.all(key, "switchport port-security mac-address").filter((text) => text !== "sticky").length), row("Sticky MAC Addresses", on && sticky ? learned.length : 0),
      row("Last Source Address:Vlan", learned.length ? learned[0][1] + ":" + learned[0][0] : "0000.0000.0000:0"), row("Security Violation Count", 0)].join("\n");
  });
  show("s", "ip dhcp snooping", (sh) => {
    const ports = sh.dev.ports.filter((port) => sh.dev.lines("interface " + port).some((line) => line.startsWith("ip dhcp snooping")));
    const channels = [...sh.dev.sections.keys()].filter((key) => key.startsWith("interface Port-channel") && sh.dev.has(key, "ip dhcp snooping trust")).map((key) => key.slice(10));
    return ["Switch DHCP snooping is " + (sh.dev.has("", "ip dhcp snooping") ? "enabled" : "disabled"), "DHCP snooping is configured on following VLANs:", sh.dev.get("", "ip dhcp snooping vlan") || "none",
      "Insertion of option 82 is " + (sh.dev.has("", "no ip dhcp snooping information option") ? "disabled" : "enabled"), "", cols(["Interface", "Trusted", "Rate limit (pps)"], [25, 11]), "-----------------------  -------    ----------------",
      ...[...ports, ...channels].map((port) => cols([port, sh.dev.has("interface " + port, "ip dhcp snooping trust") ? "yes" : "no", sh.dev.get("interface " + port, "ip dhcp snooping limit rate") || "unlimited"], [25, 11]))].join("\n");
  });
  show("s", "storm-control", (sh) => [cols(["Interface", "Filter State", "Upper", "Lower", "Current"], [11, 15, 13, 13]), ...sh.dev.ports.flatMap((port) => sh.dev.all("interface " + port, "storm-control broadcast level").map((level) =>
    cols([short(port), sh.net.portUp(sh.dev, port) ? "Forwarding" : "Link Down", level + "%", level + "%", "0.00%"], [11, 15, 13, 13])))].join("\n"));
  show("r", "standby [brief]", (sh) => {
    const rows = sh.net.interfaces(sh.dev).flatMap((item) => sh.dev.all("interface " + item.name, "standby").filter((text) => / ip /.test(text)).map((text) => {
      const [group, , ip] = text.split(" ");
      const get = (word) => sh.dev.lines("interface " + item.name).find((line) => line.startsWith("standby " + group + " " + word));
      return cols([short(item.name), group, (get("priority") || "100").split(" ").pop(), get("preempt") ? "P" : "", item.up ? "Active" : "Init", item.up ? "local" : "unknown", "unknown", ip], [12, 5, 4, 2, 8, 16, 16]);
    }));
    return ["                     P indicates configured to preempt.", cols(["Interface", "Grp", "Pri", "P", "State", "Active", "Standby", "Virtual IP"], [12, 5, 4, 2, 8, 16, 16]), ...rows].join("\n");
  });

  // ---------------------------------------------------------------- Ping, traceroute and login

  function pingIos(sh, addr, fam, source, { count = 5, size = 100, df = false } = {}) {
    let src;
    if (source !== undefined) {
      const item = /^\d+\.|:/.test(source) ? null : sh.net.ifaceOf(sh.dev, source);
      src = item ? (sh.net.addrs(item, fam)[0] || {}).addr : fam === 4 ? parse4(source) : parse6(source);
      if (src === undefined || !sh.net.owns(sh.dev, src, fam)) return "% Invalid source address- IP address not on any of our up interfaces";
    }
    const { marks } = sh.net.ping(sh.dev, addr, fam, count, src);
    const good = marks.filter((mark) => mark === "!").length;
    return ["Type escape sequence to abort.", "Sending " + count + ", " + size + "-byte ICMP Echos to " + fmt(addr, fam) + ", timeout is 2 seconds:", ...(src === undefined ? [] : ["Packet sent with a source address of " + fmt(src, fam)]), ...(df ? ["Packet sent with the DF bit set"] : []), marks.join(""),
      "Success rate is " + Math.floor((good * 100) / count) + " percent (" + good + "/" + count + ")" + (good ? ", round-trip min/avg/max = 1/1/2 ms" : "")].join("\n");
  }
  add("exec priv", "", "ping [ip] <ip>", (sh, [ip]) => pingIos(sh, parse4(ip), 4));
  add("exec priv", "", "ping [ip] <ip> source <ip>", (sh, [ip, from]) => pingIos(sh, parse4(ip), 4, from));
  add("exec priv", "", "ping [ip] <ip> source <if>", (sh, [ip, from]) => pingIos(sh, parse4(ip), 4, from));
  // "ping" on its own asks for each setting in turn.
  add("priv", "", "ping", (sh) => {
    const given = {};
    const steps = [["how", "Protocol [ip]: ", "ip"], ["to", "Target IP address: ", ""], ["count", "Repeat count [5]: ", "5"], ["size", "Datagram size [100]: ", "100"], ["wait", "Timeout in seconds [2]: ", "2"], ["more", "Extended commands [n]: ", "n"]];
    const extra = [["from", "Source address or interface: ", ""], ["tos", "Type of service [0]: ", "0"], ["df", "Set DF bit in IP header? [no]: ", "no"], ["check", "Validate reply data? [no]: ", "no"], ["data", "Data pattern [0x0000ABCD]: ", ""],
      ["options", "Loose, Strict, Record, Timestamp, Verbose[none]: ", "none"], ["sweep", "Sweep range of sizes [n]: ", "n"]];
    const next = (list) => {
      if (!list.length) return finish();
      const [[name, text, usual], ...rest] = list;
      sh.ask = {
        text,
        then: (typed) => {
          given[name] = typed.trim() || usual;
          if (name === "how" && given.how.toLowerCase() !== "ip") return "% This simulator only does ip here.";
          if (name === "to" && parse4(given.to) === null) return "% Bad IP address";
          return next(name === "more" && /^y/i.test(given.more) ? extra : rest);
        },
      };
      return "";
    };
    const finish = () => {
      const count = Math.min(100, Math.max(1, number(given.count) || 5));
      const port = given.from && parse4(given.from) === null ? parseIf(tokenize(given.from), 0) : null;
      if (given.from && parse4(given.from) === null && !port) return "% Invalid source";
      const from = port ? port.value : given.from || undefined;
      const out = pingIos(sh, parse4(given.to), 4, from, { count, size: number(given.size) || 100, df: /^y/i.test(given.df || "") });
      sh.net.events.push({ on: sh.dev.name, command: "ping " + given.to + (from ? " source " + from : ""), out });
      return out;
    };
    return next(steps);
  });
  add("exec priv", "r", "ping [ipv6] <ip6>", (sh, [ip]) => {
    if (!/^FE80/.test(ip)) return pingIos(sh, parse6(ip), 6);
    sh.ask = {
      text: "Output Interface: ",
      then: (typed) => {
        const found = parseIf([{ text: typed.trim().replace(/\s+/g, "") || "?" }], 0);
        const item = found && sh.net.ifaceOf(sh.dev, found.value);
        if (!item) return "% Invalid interface. Use full interface name without spaces (e.g. Serial0/1)";
        const there = sh.net.arp(item, parse6(ip), 6);
        return ["Type escape sequence to abort.", "Sending 5, 100-byte ICMP Echos to " + ip + ", timeout is 2 seconds:", "Packet sent with a source address of " + fmt6(item.ll || 0n) + "%" + item.name, there ? "!!!!!" : ".....", "Success rate is " + (there ? "100 percent (5/5)" : "0 percent (0/5)")].join("\n");
      },
    };
    return "";
  });
  const trace = (sh, addr, fam) => {
    const { last, from } = sh.net.ping(sh.dev, addr, fam, 1);
    // A router only shows up if its reply can get back to us.
    const seen = last.hops.map((hop) => (from !== null && (last.ok || sh.net.walk(hop.item.dev, { src: hop.addr, dst: from, proto: "icmp" }, fam).ok) ? fmt(hop.addr, fam) : null));
    return { seen, ok: last.ok };
  };
  const traceIos = (sh, addr, fam) => {
    const { seen, ok } = trace(sh, addr, fam);
    const lines = seen.map((name, i) => "  " + (i + 1) + " " + (name ? name + " 1 msec 1 msec 1 msec" : " *  *  *"));
    if (!ok) lines.push("  " + (seen.length + 1) + "  *  *  *", "(Stopped here. A real router keeps trying until you press Ctrl+Shift+6.)");
    return ["Type escape sequence to abort.", "Tracing the route to " + fmt(addr, fam), ...lines].join("\n");
  };
  add("exec priv", "", "traceroute [ip] <ip>", (sh, [ip]) => traceIos(sh, parse4(ip), 4));
  add("exec priv", "r", "traceroute [ipv6] <ip6>", (sh, [ip]) => traceIos(sh, parse6(ip), 6));

  function ssh(sh, user, ip) {
    const addr = parse4(ip);
    const met = sh.net.reach(sh.dev, addr, "tcp", 22);
    if (!met.ok) return "ssh: connect to host " + ip + " port 22: Connection timed out";
    const { dev } = met;
    const refused = "ssh: connect to host " + ip + " port 22: Connection refused";
    if (dev.kind === "host") return refused;
    const line = [...dev.sections.keys()].find((key) => key.startsWith("line vty"));
    const input = line && dev.get(line, "transport input");
    if (!dev.keyBits || !/ssh|all/.test(input || "")) return refused;
    const limit = dev.get(line, "access-class");
    if (limit && !sh.net.aclAllows(dev, limit.split(" ")[0], { src: met.from, proto: "ip" }, 1)) return refused;
    const ready = dev.has("", "aaa new-model") || dev.get(line, "login") === "local";
    sh.ask = {
      text: user + "@" + ip + "'s password: ", secret: true,
      then: (typed) => {
        const known = dev.secrets["user " + user];
        if (!ready || !known || known.word !== typed) return "Permission denied, please try again.";
        sh.stack.push({ dev: sh.dev, mode: sh.mode, sections: sh.sections, user: sh.user });
        sh.net.events.push({ on: sh.dev.name, command: "ssh " + ip, out: "connected" });
        Object.assign(sh, { dev, mode: known.level === 15 ? "priv" : "exec", sections: [""], user });
        const banner = dev.get("", "banner motd");
        return banner ? banner.slice(1, banner.lastIndexOf(banner[0]) || undefined) : "";
      },
    };
    return "";
  }

  // ---------------------------------------------------------------- PCs

  // Windows puts its dots in fixed columns, so a long label covers some of them.
  const dotted = (label) => "   " + label + ". ".repeat(17).slice(label.length, 33) + " : ";
  const UNPLUGGED = ["Ethernet adapter Ethernet0:", "", dotted("Media State") + "Media disconnected"].join("\n");
  const plugged = (sh) => sh.net.interfaces(sh.dev)[0].up;
  add("host", "h", "ipconfig [/all]", (sh, v, text) => {
    if (!plugged(sh)) return UNPLUGGED;
    const { eth } = sh.dev;
    const item = sh.net.slaac(sh.dev, sh.net.interfaces(sh.dev)[0]);
    return ["Ethernet adapter Ethernet0:", "", ...(text.includes("all") ? [dotted("Physical Address") + hex(sh.dev.mac, 12).toUpperCase().replace(/(..)(?=.)/g, "$1-"), dotted("DHCP Enabled") + (eth.dhcp ? "Yes" : "No")] : []),
      ...item.v6.map((a) => dotted("IPv6 Address") + fmt6(a.addr).toLowerCase()), dotted("IPv4 Address") + (eth.ip ? fmt4(eth.ip) : ""), dotted("Subnet Mask") + (eth.ip ? fmt4(maskOf(eth.len, 4)) : ""),
      dotted("Default Gateway") + [item.gw && fmt6(item.gw).toLowerCase(), eth.gw && fmt4(eth.gw)].filter(Boolean).join(", "), ...(text.includes("all") ? [dotted("DNS Servers") + (eth.dns ? fmt4(eth.dns) : "")] : [])].join("\n");
  });
  const renew = (sh) => {
    if (!sh.dev.eth.dhcp) return "This PC has a fixed address, so it doesn't use DHCP.";
    if (!plugged(sh)) return "No operation can be performed on Ethernet0 while it has its media disconnected.\n\n" + UNPLUGGED;
    const ok = sh.net.dhcp(sh.dev);
    const { eth } = sh.dev;
    return (ok ? "" : "An error occurred while renewing interface Ethernet0 :\nunable to contact your DHCP server. Request has timed out.\n\n") +
      ["Ethernet adapter Ethernet0:", "", dotted("IPv4 Address") + fmt4(eth.ip), dotted("Subnet Mask") + fmt4(maskOf(eth.len, 4)), dotted("Default Gateway") + (eth.gw ? fmt4(eth.gw) : "")].join("\n");
  };
  add("host", "h", "ipconfig /renew", renew);
  add("host", "h", "ipconfig /release", (sh) => { if (!sh.dev.eth.dhcp) return "This PC has a fixed address, so it doesn't use DHCP."; Object.assign(sh.dev.eth, { ip: null, gw: null, dns: null }); return "Address released."; });
  add("host", "h", "arp -a", (sh) => ["  Internet Address      Physical Address      Type", ...[...sh.dev.arp].filter(([key]) => key.startsWith("4 ")).map(([key, one]) => "  " + pad(key.slice(2), 22) + pad(one.mac.replace(/\./g, "").replace(/(..)(?=.)/g, "$1-"), 22) + "dynamic")].join("\n"));

  function resolve(sh, name, server) {
    if (parse4(name) !== null) return { addr: parse4(name), fam: 4 };
    if (parse6(name) !== null) return { addr: parse6(name), fam: 6 };
    const at = server || sh.dev.eth.dns;
    if (!at) return { error: "no server" };
    const met = sh.net.reach(sh.dev, at, "udp", 53);
    if (!met.ok || met.dev.kind !== "host") return { error: "timeout" };
    const full = name.includes(".") ? name : name + ".lab.local";
    const found = sh.net.records[full.toLowerCase()];
    return found ? { addr: parse4(found), fam: 4, name: full } : { error: "missing", name: full };
  }
  add("host", "h", "ping <word>", (sh, [name]) => {
    const found = resolve(sh, name);
    if (found.error) return "Ping request could not find host " + name + ". Please check the name and try again.";
    const shown = fmt(found.addr, found.fam).toLowerCase();
    const { marks, last, from } = sh.net.ping(sh.dev, found.addr, found.fam, 4);
    // Windows waits longer than IOS, so the first packet survives ARP.
    if (last.ok) marks[0] = "!";
    const far = !last.ok && last.dev !== sh.dev && last.hops.length && !last.back;
    const lines = marks.map((mark) => {
      // A PC or server starts its replies at 128, a router or switch at 255. Windows leaves the TTL out for IPv6.
      if (mark === "!") return "Reply from " + shown + ": " + (found.fam === 6 ? "time<1ms" : "bytes=32 time<1ms TTL=" + ((last.target.kind === "host" ? 128 : 255) - Math.max(0, last.hops.length - 1)));
      if (from === null) return "PING: transmit failed. General failure.";
      if (far && /noroute|acl/.test(last.why)) return "Reply from " + fmt(last.hops[last.hops.length - 1].addr, found.fam) + ": Destination " + (last.why === "acl" ? "net" : "host") + " unreachable.";
      return "Request timed out.";
    });
    const good = marks.filter((mark) => mark === "!").length;
    return ["Pinging " + (found.name ? found.name + " [" + shown + "]" : shown) + " with 32 bytes of data:", ...lines, "", "Ping statistics for " + shown + ":", "    Packets: Sent = 4, Received = " + good + ", Lost = " + (4 - good) + " (" + (4 - good) * 25 + "% loss),",
      ...(good ? ["Approximate round trip times in milli-seconds:", "    Minimum = 0ms, Maximum = 0ms, Average = 0ms"] : [])].join("\n");
  });
  add("host", "h", "(tracert|traceroute) <word>", (sh, [name]) => {
    const found = resolve(sh, name);
    if (found.error) return "Unable to resolve target system name " + name + ".";
    const { seen, ok } = trace(sh, found.addr, found.fam);
    const lines = seen.map((hop, i) => String(i + 1).padStart(3) + (hop ? "    <1 ms    <1 ms    <1 ms  " + hop.toLowerCase() : "     *        *        *     Request timed out."));
    if (!ok) lines.push(String(seen.length + 1).padStart(3) + "     *        *        *     Request timed out.");
    return ["Tracing route to " + fmt(found.addr, found.fam).toLowerCase() + " over a maximum of 30 hops:", "", ...lines, "", ok ? "Trace complete." : "Stopped here. Nothing further replied."].join("\n");
  });
  add("host", "h", "nslookup <word> [<ip>]", (sh, [name, server]) => {
    const at = server ? parse4(server) : sh.dev.eth.dns;
    if (!at) return "No DNS server is set on this PC.";
    const found = resolve(sh, name, at);
    if (found.error === "timeout") return "DNS request timed out.\n    timeout was 2 seconds.\n*** Request to " + fmt4(at) + " timed-out";
    // The server has no reverse record, so Windows can't show its name.
    const heading = "Server:  UnKnown\nAddress:  " + fmt4(at) + "\n\n";
    return heading + (found.error ? "*** UnKnown can't find " + found.name + ": Non-existent domain" : "Name:    " + (found.name || name) + "\nAddress:  " + fmt4(found.addr));
  });
  add("host", "h", "ssh <word>", (sh, [target]) => {
    const [user, ip] = target.split("@");
    return ip && parse4(ip) !== null ? ssh(sh, user, ip) : "Usage: ssh username@address";
  });
  add("host", "h", "ssh -l <word> <ip>", (sh, [user, ip]) => ssh(sh, user, ip));
  add("host", "h", "(help|exit)", () => "Try ipconfig, ping, tracert, nslookup, arp -a or ssh.");

  // ---------------------------------------------------------------- Tasks
  // A task is done when its `config` lines exist, its `state` output matches, and its `ran` command has been
  // used. Lines are "device | section | line"; a line starting with "!" must be missing, "~" is a pattern.

  function peek(net, name, command) {
    const shell = new Shell(net, name);
    if (shell.dev.kind !== "host") shell.mode = "priv";
    return shell.parse(command).out;
  }
  // The middle part can be empty, and a pattern can hold a "|" of its own.
  function parts(text) {
    const [, name, middle = "", rest = ""] = /^(\S+) \| ?(?:(.*?) )?\| (.*)$/.exec(text) || [null, ...text.split(" | ")];
    return [name, middle, rest];
  }
  function taskDone(net, task, event) {
    for (const text of task.config || []) {
      const [name, where, line] = parts(text);
      const dev = net.devices[name];
      if (line.startsWith("!")) { if (dev.has(where, line.slice(1))) return false; continue; }
      if (line.startsWith("hostname ")) { if (dev.host !== line.slice(9)) return false; continue; }
      const test = line.startsWith("~") ? new RegExp(line.slice(1)) : null;
      if (!dev.lines(where).some((item) => (test ? test.test(item) : item === line))) return false;
    }
    for (const text of task.state || []) {
      const [name, command, pattern] = parts(text);
      if (!new RegExp(pattern).test(peek(net, name, command))) return false;
    }
    if (!task.ran) return true;
    const [name, command, pattern] = parts(task.ran);
    return Boolean(event) && event.on === name && new RegExp("^" + command).test(event.command) && (!pattern || new RegExp(pattern).test(event.out));
  }

  // Linux machines have their own commands. ios-ansible.js adds to these.
  add("linux", "h", "ip addr", (sh) => {
    const { eth } = sh.dev;
    return ["1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536", "    inet 127.0.0.1/8 scope host lo", "2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500", "    link/ether " + hex(sh.dev.mac, 12).replace(/(..)(?=.)/g, "$1:"), "    inet " + fmt4(eth.ip) + "/" + eth.len + " scope global eth0"].join("\n");
  });
  add("linux", "h", "ip route", (sh) => {
    const { eth } = sh.dev;
    return [...(eth.gw ? ["default via " + fmt4(eth.gw) + " dev eth0"] : []), fmt4(netOf(eth.ip, eth.len, 4)) + "/" + eth.len + " dev eth0 scope link src " + fmt4(eth.ip)].join("\n");
  });
  add("linux", "h", "ping <word>", (sh, [name]) => {
    const found = resolve(sh, name);
    if (found.error) return "ping: " + name + ": Name or service not known";
    const { last } = sh.net.ping(sh.dev, found.addr, found.fam, 4);
    const shown = fmt(found.addr, found.fam).toLowerCase();
    const replies = last.ok ? [1, 2, 3, 4].map((n) => "64 bytes from " + shown + ": icmp_seq=" + n + " ttl=255 time=0.5 ms") : [];
    return ["PING " + name + " (" + shown + ") 56(84) bytes of data.", ...replies, "", "--- " + name + " ping statistics ---", "4 packets transmitted, " + replies.length + " received, " + (last.ok ? 0 : 100) + "% packet loss"].join("\n");
  });
  add("linux", "h", "ssh <word>", (sh, [target]) => {
    const [user, ip] = target.split("@");
    return ip && parse4(ip) !== null ? ssh(sh, user, ip) : "Usage: ssh username@address";
  });
  add("linux", "h", "ls", (sh) => Object.keys(sh.dev.files || {}).join("  "));
  add("linux", "h", "cat <word>", (sh, [name]) => { const text = (sh.dev.files || {})[name]; return text === undefined ? "cat: " + name + ": No such file or directory" : text.replace(/\n$/, ""); });

  root.IOS.connect({ Shell, add, running, parseIf, peek, taskDone, Net, BITS, DEFAULT_ON });
})(typeof globalThis === "undefined" ? window : globalThis);
