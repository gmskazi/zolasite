// The network between the simulated RHEL servers: NetworkManager, addresses and routes, name lookup, ssh and what
// uses it, web pages, and firewalld. The messages were read from a real CentOS Stream 10 system.
//
// The servers share one network, 192.168.50.0/24. Its router, at .1, also gives out addresses and answers DNS.
// RHEL.connect(m, host, { port }) says whether something can be reached, and if not, what is in the way.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, ROOT, Shell, add, options, table, lines, date, part, daemon } = RHEL;
  const nmPkg = { pkg: "NetworkManager" };
  const iproute = { pkg: "iproute", where: "/usr/sbin" };

  // ---------------------------------------------------------------- Addresses

  const isV4 = (text) => /^\d{1,3}(\.\d{1,3}){3}$/.test(text) && text.split(".").every((n) => Number(n) < 256);
  const isV6 = (text) => /^[0-9a-f:]+$/i.test(text) && text.includes(":") && !/:::/.test(text) && (text.match(/::/g) || []).length < 2 && (text.includes("::") ? text.split(":").length <= 8 : text.split(":").length === 8);
  const number4 = (text) => text.split(".").reduce((sum, n) => sum * 256 + Number(n), 0);
  const text4 = (n) => [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join(".");
  const bits6 = (text) => {
    const [a, b = ""] = text.split("::");
    const left = a ? a.split(":") : [];
    const right = b ? b.split(":") : [];
    const middle = text.includes("::") ? Array(8 - left.length - right.length).fill("0") : [];
    return [...left, ...middle, ...right].map((one) => parseInt(one || "0", 16).toString(2).padStart(16, "0")).join("");
  };
  const inside = (ip, net, prefix) => {
    if (isV4(ip) !== isV4(net)) return false;
    if (isV4(ip)) return prefix === 0 || Math.floor(number4(ip) / 2 ** (32 - prefix)) === Math.floor(number4(net) / 2 ** (32 - prefix));
    return bits6(ip).slice(0, prefix) === bits6(net).slice(0, prefix);
  };
  const network4 = (ip, prefix) => text4(Math.floor(number4(ip) / 2 ** (32 - prefix)) * 2 ** (32 - prefix));
  const network6 = (ip, prefix) => {
    const words = bits6(ip).slice(0, prefix).padEnd(128, "0").match(/.{16}/g).map((one) => parseInt(one, 2).toString(16));
    return words.join(":").replace(/(?::0)+$/, "::").replace(/^0::$/, "::");
  };
  const broadcast = (ip, prefix) => text4(number4(network4(ip, prefix)) + 2 ** (32 - prefix) - 1);

  // The router's own address, and everything else on the network that isn't one of the servers.
  const ROUTER = "192.168.50.1";
  const ownAddress = (name) => {
    const known = { workstation: 9, servera: 10, serverb: 11, serverc: 12, serverd: 13, control: 9, node1: 21, node2: 22, node3: 23, node4: 24 };
    return "192.168.50." + (known[name] || 60 + ([...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 30));
  };
  // Names that DNS knows: the servers' first addresses, the content server, and what a lab adds with world.names.
  function names(world) {
    const found = new Map([["gateway.lab.example.com", ROUTER], ["content.lab.example.com", "192.168.50.5"], ["classroom.lab.example.com", "192.168.50.5"], ["registry.lab.example.com", "192.168.50.5"]]);
    for (const machine of world.machines.values()) found.set(machine.fqdn, ownAddress(machine.name));
    for (const [name, address] of world.names || []) found.set(name, address);
    return found;
  }

  // ---------------------------------------------------------------- Connection profiles

  const LISTS = new Set(["ipv4.addresses", "ipv4.dns", "ipv4.dns-search", "ipv4.routes", "ipv6.addresses", "ipv6.dns", "ipv6.dns-search", "ipv6.routes"]);
  const IP = { method: "auto", dns: [], "dns-search": [], "dns-options": "", "dns-priority": "0", addresses: [], gateway: "", routes: [], "route-metric": "-1", "route-table": "0", "ignore-auto-routes": "no", "ignore-auto-dns": "no", "dhcp-client-id": "", "dhcp-timeout": "0", "dhcp-hostname": "", "never-default": "no", "may-fail": "yes" };
  const CON = { id: "", "stable-id": "", uuid: "", type: "802-3-ethernet", "interface-name": "", autoconnect: "yes", "autoconnect-priority": "0", "autoconnect-retries": "-1", timestamp: "0", zone: "", master: "", metered: "0", "read-only": "no" };
  const ALL = {
    connection: CON,
    ipv4: IP,
    ipv6: { ...IP, "ip6-privacy": "-1", "addr-gen-mode": "default", token: "" },
    "802-3-ethernet": { "mac-address": "", "cloned-mac-address": "", mtu: "auto" },
  };
  const YESNO = new Set(["autoconnect", "ignore-auto-routes", "ignore-auto-dns", "never-default", "may-fail"]);

  function profile(extra = {}) {
    const con = {};
    for (const [part_, set] of Object.entries(ALL)) for (const [name, value] of Object.entries(set)) con[part_ + "." + name] = Array.isArray(value) ? [] : value;
    return Object.assign(con, extra);
  }

  const DIR = "/etc/NetworkManager/system-connections";
  function save(m, con) {
    const ip = (kind) => {
      const get = (name) => con[kind + "." + name];
      let text = "\n[" + kind + "]\n";
      if (kind === "ipv6") text += "addr-gen-mode=" + get("addr-gen-mode") + "\n";
      get("addresses").forEach((one, i) => { text += "address" + (i + 1) + "=" + one + "\n"; });
      if (get("dns").length) text += "dns=" + get("dns").join(";") + ";\n";
      if (get("dns-search").length) text += "dns-search=" + get("dns-search").join(";") + ";\n";
      if (get("gateway")) text += "gateway=" + get("gateway") + "\n";
      if (get("ignore-auto-dns") === "yes") text += "ignore-auto-dns=true\n";
      if (get("may-fail") === "no") text += "may-fail=false\n";
      text += "method=" + get("method") + "\n";
      if (get("never-default") === "yes") text += "never-default=true\n";
      get("routes").forEach((one, i) => { text += "route" + (i + 1) + "=" + one.split(" ").join(",") + "\n"; });
      return text;
    };
    const text = "[connection]\nid=" + con["connection.id"] + "\nuuid=" + con["connection.uuid"] + "\ntype=ethernet\n" + (con["connection.autoconnect"] === "no" ? "autoconnect=false\n" : "") + (con["connection.autoconnect-priority"] !== "0" ? "autoconnect-priority=" + con["connection.autoconnect-priority"] + "\n" : "") + (con["connection.interface-name"] ? "interface-name=" + con["connection.interface-name"] + "\n" : "") + (con["connection.zone"] ? "zone=" + con["connection.zone"] + "\n" : "") + "\n[ethernet]\n" + ip("ipv4") + ip("ipv6") + "\n[proxy]\n";
    if (!con.file) con.file = DIR + "/" + con["connection.id"] + (m.files.has(DIR + "/" + con["connection.id"] + ".nmconnection") ? "-" + con["connection.uuid"] : "") + ".nmconnection";
    m.files.put(con.file, text, { mode: 0o600 });
  }

  // Reads the profiles in the directory, as NetworkManager does when it starts or is told to reload.
  function readProfiles(m) {
    const found = [];
    if (!m.files.has(DIR, "d")) return found;
    for (const [name, node] of m.files.get(ROOT, DIR).kids) {
      // A profile that others can read is ignored.
      if (!name.endsWith(".nmconnection") || node.type !== "f" || node.mode & 0o077 || node.uid) continue;
      const con = profile({ file: DIR + "/" + name });
      let part_ = "";
      for (const line of lines(node.data)) {
        const head = /^\s*\[(.+)\]\s*$/.exec(line);
        const pair = /^\s*([\w-]+)\s*=\s*(.*?)\s*$/.exec(line);
        if (head) part_ = head[1];
        else if (pair && !/^\s*#/.test(line)) {
          const [, key, value] = pair;
          if (/^address\d*$/.test(key)) {
            const [address, gateway] = value.split(",");
            con[part_ + ".addresses"].push(address.includes("/") ? address : address + (part_ === "ipv4" ? "/32" : "/128"));
            if (gateway) con[part_ + ".gateway"] = gateway;
          } else if (/^route\d+$/.test(key)) con[part_ + ".routes"].push(value.split(",").join(" "));
          else if (LISTS.has(part_ + "." + key)) con[part_ + "." + key] = value.split(";").filter(Boolean);
          else if (part_ + "." + key in con && key !== "type") con[part_ + "." + key] = YESNO.has(key) ? (/^(?:true|yes|1)$/.test(value) ? "yes" : "no") : value;
        }
      }
      if (!con["connection.id"]) con["connection.id"] = name.replace(/\.nmconnection$/, "");
      if (!con["connection.uuid"]) con["connection.uuid"] = m.world.uuid();
      found.push(con);
    }
    return found.sort((a, b) => RHEL.byName(a["connection.id"], b["connection.id"]));
  }

  // ---------------------------------------------------------------- Bringing an interface up

  function mark(m) {
    m.activeCount = (m.activeCount || 1) + 1;
    return m.activeCount;
  }

  function activate(m, con, nic) {
    const v4 = (name) => con["ipv4." + name];
    const v6 = (name) => con["ipv6." + name];
    const one = (text, extra = {}) => ({ address: text.split("/")[0], prefix: Number(text.split("/")[1]), ...extra });
    Object.assign(nic, { con: con["connection.uuid"], up: true, addresses: [], gateway: "", gateway6: "", dns: [], search: [], routes: [], number: mark(m), dhcp: false });
    if (v4("method") === "auto") {
      const lease = m.world.noDhcp ? null : nic === m.nics[0] ? ownAddress(m.name) : "192.168.50." + (100 + ((number4(ownAddress(m.name)) + m.nics.indexOf(nic) * 40) % 100));
      if (lease) {
        nic.dhcp = true;
        nic.addresses.push({ address: lease, prefix: 24, dynamic: true });
        if (v4("never-default") !== "yes") nic.gateway = ROUTER;
        if (v4("ignore-auto-dns") !== "yes") {
          nic.dns.push(ROUTER);
          nic.search.push("lab.example.com");
        }
      }
    }
    if (/^(?:auto|manual)$/.test(v4("method"))) {
      nic.addresses.push(...v4("addresses").map((text) => one(text)));
      if (v4("gateway")) nic.gateway = v4("gateway");
      nic.dns.unshift(...v4("dns"));
      nic.search.unshift(...v4("dns-search"));
    }
    if (v4("method") === "link-local") nic.addresses.push({ address: "169.254.71.20", prefix: 16 });
    nic.routes = [...v4("routes"), ...v6("routes")].map((text) => ({ to: text.split(/\s+/)[0], via: text.split(/\s+/)[1] || "", metric: Number(text.split(/\s+/)[2] || 100) }));
    if (!/^(?:disabled|ignore)$/.test(v6("method"))) {
      const [a, b, c, d, e, f] = nic.mac.split(":").map((one) => parseInt(one, 16));
      if (/^(?:auto|manual)$/.test(v6("method"))) nic.addresses.push(...v6("addresses").map((text) => one(text)));
      nic.addresses.push({ address: "fe80::" + [(a ^ 2) * 256 + b, c * 256 + 0xff, 0xfe00 + d, e * 256 + f].map((one) => one.toString(16)).join(":"), prefix: 64, link: true });
      if (v6("gateway")) nic.gateway6 = v6("gateway");
      nic.dns.push(...v6("dns"));
    }
    con["connection.timestamp"] = String(Math.floor(m.world.now / 1000));
    resolvConf(m);
    if (m.zones) m.zones.set(nic.name, con["connection.zone"]);
    m.log("NetworkManager", "<info>  [" + (m.world.now / 1000).toFixed(4) + "] device (" + nic.name + "): Activation: successful, device activated.");
  }

  function deactivate(m, nic) {
    Object.assign(nic, { con: null, addresses: [], gateway: "", gateway6: "", dns: [], search: [], routes: [], dhcp: false });
    resolvConf(m);
  }

  function resolvConf(m) {
    const busy = m.nics.filter((nic) => nic.con);
    const search = [...new Set(busy.flatMap((nic) => nic.search))];
    const dns = [...new Set(busy.flatMap((nic) => nic.dns))];
    if (!search.length && m.hostname.includes(".")) search.push(m.hostname.split(".").slice(1).join("."));
    m.files.put("/etc/resolv.conf", "# Generated by NetworkManager\n" + (search.length ? "search " + search.join(" ") + "\n" : "") + dns.map((one) => "nameserver " + one + "\n").join(""));
  }

  const suits = (con, nic) => !con["connection.interface-name"] || con["connection.interface-name"] === nic.name;
  // Each idle interface takes the best profile that starts by itself.
  function autoconnect(m, skip = null) {
    for (const nic of m.nics) {
      if (nic.con || !nic.up || nic.held) continue;
      const free = m.cons.filter((con) => con !== skip && con["connection.autoconnect"] === "yes" && suits(con, nic) && !m.nics.some((one) => one.con === con["connection.uuid"]));
      free.sort((a, b) => Number(b["connection.autoconnect-priority"]) - Number(a["connection.autoconnect-priority"]) || Number(b["connection.timestamp"]) - Number(a["connection.timestamp"]));
      if (free.length) activate(m, free[0], nic);
    }
  }

  function netStart(m) {
    m.cons = readProfiles(m);
    for (const nic of m.nics) if (!nic.con || !m.cons.some((con) => con["connection.uuid"] === nic.con)) deactivate(m, nic);
    // An interface with no profile gets one that asks for an address.
    m.nics.forEach((nic, i) => {
      if (!m.cons.some((con) => suits(con, nic))) m.cons.push(profile({ "connection.id": "Wired connection " + (i || 1), "connection.uuid": m.world.uuid(), "connection.interface-name": nic.name, "connection.autoconnect-priority": "-999", made: true }));
    });
    autoconnect(m);
    m.netUp = true;
    const waiting = m.waiting || [];
    m.waiting = [];
    for (const one of waiting) {
      try {
        RHEL.mountOne(m, one.source, one.path, { type: one.type, set: one.options, fstab: true });
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        m.log("mount", error.message, { level: 3 });
      }
    }
  }
  daemon("NetworkManager", { start: (m) => { if (!m.netUp || !m.nics.some((nic) => nic.con)) netStart(m); else m.cons = [...readProfiles(m), ...m.cons.filter((con) => con.made)]; } });

  // ---------------------------------------------------------------- Getting from one server to another

  const own = (m) => m.nics.filter((nic) => nic.up).flatMap((nic) => nic.addresses.map((one) => ({ ...one, nic })));
  RHEL.Machine.prototype.addresses = function () {
    return this.nics ? own(this).map((one) => one.address) : [];
  };

  // The way out to an address: { nic, via, from }.
  function routeTo(m, ip) {
    const mine = own(m).filter((one) => isV4(one.address) === isV4(ip));
    const direct = mine.filter((one) => inside(ip, one.address, one.prefix)).sort((a, b) => b.prefix - a.prefix)[0];
    if (direct) return { nic: direct.nic, via: "", from: direct.address };
    const pick = (via) => mine.find((one) => inside(via, one.address, one.prefix)) || mine.find((one) => !one.link);
    for (const nic of m.nics) for (const route of [...nic.routes, ...(m.extraRoutes || []).filter((one) => one.nic === nic)]) if (nic.up && route.via && inside(ip, route.to.split("/")[0], Number(route.to.split("/")[1]))) return { nic, via: route.via, from: (pick(route.via) || {}).address };
    for (const nic of m.nics) {
      const via = isV4(ip) ? nic.gateway : nic.gateway6;
      if (nic.up && via && pick(via)) return { nic, via, from: pick(via).address };
    }
    return null;
  }

  // Finds who has an address, and whether a packet gets there and back. `why` is what's wrong.
  function path(m, ip) {
    if (/^127\.|^::1$|^0\.0\.0\.0$/.test(ip) || m.addresses().includes(ip)) return { machine: m, local: true, from: ip };
    const way = routeTo(m, ip);
    if (!way) return { why: "unreachable" };
    const { world } = m;
    const target = [...world.machines.values()].find((one) => one.up && one !== m && one.addresses().includes(ip));
    const other = [...names(world).values(), ROUTER].includes(ip) && ![...world.machines.values()].some((one) => ownAddress(one.name) === ip);
    if (way.via) {
      // The router only knows its own network, and passes nothing on to anywhere else.
      if (way.via !== ROUTER || !inside(ip, ROUTER, 24)) return { why: "timeout", ...way };
    }
    if (!target && !other) return { why: "nobody", ...way };
    if (target) {
      const back = routeTo(target, way.from);
      if (!back) return { why: "timeout", ...way };
      return { machine: target, nic: target.nics.find((nic) => nic.addresses.some((one) => one.address === ip)), ...way };
    }
    return { other: true, ...way };
  }

  // ---- Names

  function askDns(m, name, server) {
    const servers = server ? [server] : [...m.files.text("/etc/resolv.conf").matchAll(/^\s*nameserver\s+(\S+)/gm)].map((hit) => hit[1]);
    const works = servers.find((ip) => ip === ROUTER && !path(m, ip).why);
    if (!works) return { servers, dead: true };
    const all = names(m.world);
    if (isV4(name)) {
      const found = [...all].find(([, ip]) => ip === name);
      return { servers, server: works, name: found && found[0], address: found && name };
    }
    const search = name.endsWith(".") ? [] : ((/^\s*(?:search|domain)\s+(.*)$/m.exec(m.files.text("/etc/resolv.conf")) || [])[1] || "").split(/\s+/).filter(Boolean);
    for (const one of name.includes(".") ? [name, ...search.map((domain) => name + "." + domain)] : [...search.map((domain) => name + "." + domain), name]) if (all.has(one.replace(/\.$/, ""))) return { servers, server: works, name: one.replace(/\.$/, ""), address: all.get(one.replace(/\.$/, "")) };
    return { servers, server: works };
  }

  // A name's address, looked up in the order /etc/nsswitch.conf gives: { address, name }, or nothing.
  function resolve(m, name) {
    const clean = String(name).replace(/^\[|\]$/g, "");
    if (isV4(clean) || isV6(clean)) return { address: clean, name: clean };
    const order = (/^\s*hosts:\s*(.*)$/m.exec(m.files.text("/etc/nsswitch.conf")) || [])[1] || "files dns";
    for (const where of order.split(/\s+/)) {
      if (where === "files") {
        const found = lines(m.files.text("/etc/hosts")).map((line) => line.replace(/#.*/, "").trim().split(/\s+/)).filter((words) => words.slice(1).some((word) => word.toLowerCase() === clean.toLowerCase()));
        const best = found.find((words) => isV4(words[0])) || found.find((words) => isV6(words[0]));
        if (best) return { address: best[0], name: best[1], names: best.slice(1), file: true };
      } else if (where === "dns") {
        const found = askDns(m, clean);
        if (found.address) return { address: found.address, name: found.name };
      } else if (where === "myhostname" && (clean === m.hostname || clean === m.short || clean === "localhost")) return { address: m.addresses()[0] || "127.0.0.1", name: m.hostname };
    }
    return null;
  }

  // Whether something may be reached: { machine, address, why }, where `why` is "noname", "unreachable", "nobody",
  // "timeout", "rejected" or "refused".
  function connect(m, host, { port, proto = "tcp" } = {}) {
    const found = resolve(m, host);
    if (!found) return { why: "noname" };
    const { address } = found;
    const way = path(m, address);
    if (way.why) return { address, ...way };
    const number = port === undefined ? 0 : Number(String(port).split("/")[0]);
    if (way.other) return { address, ...way, why: number && ![80, 443, 53].includes(number) ? "refused" : undefined };
    if (!way.local && number) {
      const wall = blocked(way.machine, way.from, number, proto, way.nic);
      if (wall) return { address, ...way, why: wall === "DROP" ? "timeout" : "rejected" };
    }
    const only = way.machine.only && way.machine.only.get(number);
    if (number && (!way.machine.listening.has(number) || (only && only !== address))) return { address, ...way, why: "refused" };
    return { address, ...way };
  }
  const reach = (m, host, { port } = {}) => {
    const found = connect(m, host, { port });
    return !found.why || found.why === "refused" ? found : null;
  };
  const WHY = { unreachable: "Network is unreachable", nobody: "No route to host", timeout: "Connection timed out", rejected: "No route to host", refused: "Connection refused" };

  // ---------------------------------------------------------------- nmcli

  const pads = (rows) => table(rows, { gap: 2, last: true }).split("\n").map((line) => (line ? line + " " : line)).join("\n");
  const nmFail = (text, status = 1) => new Fail("Error: " + text, status);
  const nicOf = (m, con) => m.nics.find((nic) => nic.con === con["connection.uuid"]);
  const findCon = (m, word, rest) => {
    const words = { id: "connection.id", uuid: "connection.uuid" };
    if (words[word] && rest) return m.cons.find((con) => con[words[word]] === rest);
    return m.cons.find((con) => con["connection.id"] === word) || m.cons.find((con) => con["connection.uuid"] === word) || m.cons.find((con) => con.file === word);
  };
  const short = (word, list) => list.find((one) => one === word) || (word ? list.find((one) => one.startsWith(word)) : undefined);
  const ALIAS = { "con-name": "connection.id", ifname: "connection.interface-name", autoconnect: "connection.autoconnect", ip4: "ipv4.addresses", gw4: "ipv4.gateway", ip6: "ipv6.addresses", gw6: "ipv6.gateway", mac: "802-3-ethernet.mac-address", mtu: "802-3-ethernet.mtu" };

  // "ipv4.addr" as "ipv4.addresses", or what's wrong with it.
  function property(word) {
    if (ALIAS[word]) return ALIAS[word];
    const [set, name] = word.split(".");
    const sets = ["connection", "802-3-ethernet", "ipv4", "ipv6"];
    const whole = set === "ethernet" ? "802-3-ethernet" : short(set, sets);
    if (!name || !whole) throw nmFail("invalid <setting>.<property> '" + word + "'.");
    const all = Object.keys(ALL[whole]);
    const hits = all.includes(name) ? [name] : all.filter((one) => one.startsWith(name));
    if (!hits.length) throw nmFail("invalid property '" + name + "': '" + name + "' not among [" + all.join(", ") + "].");
    if (hits.length > 1) throw nmFail("invalid property '" + name + "': '" + name + "' is ambiguous: " + hits.join(", ") + ".");
    return whole + "." + hits[0];
  }

  function setProperty(con, word, value) {
    const sign = /^[+-]/.test(word) ? word[0] : "";
    const name = property(sign ? word.slice(1) : word);
    const six = name.startsWith("ipv6");
    const bad = (text) => nmFail("failed to modify " + name + ": " + text);
    if (LISTS.has(name)) {
      const kind = name.split(".")[1];
      const items = value.split(kind === "addresses" || kind === "routes" ? /\s*,\s*/ : /[\s,;]+/).map((one) => one.trim()).filter(Boolean).map((text) => {
        if (kind === "addresses") {
          const [address, prefix = six ? "128" : "32"] = text.split("/");
          if (!(six ? isV6 : isV4)(address)) throw bad("invalid IP address: Invalid IPv" + (six ? 6 : 4) + " address '" + address + "'.");
          if (!/^\d+$/.test(prefix) || Number(prefix) > (six ? 128 : 32)) throw bad("invalid prefix '" + prefix + "'; <0-" + (six ? 128 : 32) + "> allowed.");
          return address + "/" + Number(prefix);
        }
        if (kind === "routes") {
          const [to, via, metric] = text.split(/\s+/);
          const [address, prefix = "32"] = to.split("/");
          if (!(six ? isV6 : isV4)(address)) throw bad("invalid route: Invalid IPv" + (six ? 6 : 4) + " address '" + address + "'.");
          if (via && !(six ? isV6 : isV4)(via)) throw bad("invalid route: Invalid IPv" + (six ? 6 : 4) + " address '" + via + "'.");
          return [address + "/" + prefix, via, metric].filter(Boolean).join(" ");
        }
        return text;
      });
      if (sign === "+") con[name] = [...con[name], ...items.filter((one) => !con[name].includes(one))];
      else if (sign === "-") con[name] = /^\d+$/.test(value) ? con[name].filter((one, i) => i !== Number(value)) : con[name].filter((one) => !items.includes(one));
      else con[name] = items;
      return name;
    }
    if (/\.method$/.test(name) && value) {
      const all = six ? ["ignore", "auto", "dhcp", "link-local", "manual", "shared", "disabled"] : ["auto", "link-local", "manual", "shared", "disabled"];
      const hit = short(value, all);
      if (!hit) throw bad("'" + value + "' not among [" + all.join(", ") + "].");
      value = hit;
    }
    if (/\.gateway$/.test(name) && value && !(six ? isV6 : isV4)(value)) throw bad("invalid gateway address '" + value + "'.");
    if (YESNO.has(name.split(".")[1]) && value) {
      const hit = /^(?:y|yes|t|true|on|1)$/i.test(value) ? "yes" : /^(?:n|no|f|false|off|0)$/i.test(value) ? "no" : "";
      if (!hit) throw bad("'" + value + "' is not valid; use [true, yes, on], [false, no, off] or [unknown].");
      value = hit;
    }
    con[name] = value === "" && !/gateway|zone|interface-name/.test(name) ? ALL[name.split(".")[0]][name.split(".")[1]] : value;
    return name;
  }

  // What stops a profile being saved, as NetworkManager puts it.
  function wrongWith(con) {
    for (const kind of ["ipv4", "ipv6"]) {
      const six = kind === "ipv6";
      if (con[kind + ".method"] === "manual" && !con[kind + ".addresses"].length && !con[kind + ".routes"].length) return kind + ".method: method 'manual' requires at least an address" + (six ? " or a route" : ", a route, or CLAT set to 'force'");
      if (con[kind + ".gateway"] && !con[kind + ".addresses"].length) return kind + ".gateway: gateway cannot be set if there are no addresses configured";
      if (/^(?:disabled|link-local|shared)$/.test(con[kind + ".method"]) && con[kind + ".method"] === "disabled" && con[kind + ".addresses"].length) return kind + ".addresses: this property is not allowed for 'method=disabled'";
      const bad = con[kind + ".dns"].findIndex((ip) => !(six ? isV6 : isV4)(ip));
      if (bad >= 0) return kind + ".dns: " + (bad + 1) + '. DNS server address is invalid: "' + con[kind + ".dns"][bad] + '" is not a valid IP address or a supported URI';
    }
    return "";
  }
  function farGateways(con) {
    const far = [...con["ipv4.routes"].map((one) => one.split(" ")[1]), con["ipv4.gateway"]].filter((ip) => ip && con["ipv4.method"] === "manual" && !con["ipv4.addresses"].some((one) => inside(ip, one.split("/")[0], Number(one.split("/")[1]))));
    return far.length ? "Warning: the following gateways are not directly reachable from any configured address or route: " + far.join(", ") + ". NetworkManager currently adds on-link routes for them automatically, but this will change in the future. Consider adding an explicit route to the gateways or setting the \"onlink\" attribute.\n" : "";
  }
  const copyCon = (con) => Object.fromEntries(Object.entries(con).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]));

  // What `nmcli con show NAME` and `nmcli dev show` list.
  const shown = (con, name) => {
    const value = con[name];
    if (Array.isArray(value)) return name.endsWith(".routes") ? value.map((one) => "{ ip = " + one.split(" ")[0] + (one.split(" ")[1] ? ", nh = " + one.split(" ")[1] : "") + (one.split(" ")[2] ? ", mt = " + one.split(" ")[2] : "") + " }").join("; ") || "--" : value.join(name.endsWith(".addresses") ? ", " : ",") || "--";
    if (value === "") return "--";
    if (value === "0" && /route-table$/.test(name)) return "0 (unspec)";
    if (value === "0" && /dhcp-timeout$/.test(name)) return "0 (default)";
    if (value === "-1" && /retries|privacy/.test(name)) return "-1 (default)";
    return value;
  };
  function liveRows(m, nic, con) {
    const rows = [];
    const v4 = nic.addresses.filter((one) => isV4(one.address));
    const v6 = nic.addresses.filter((one) => !isV4(one.address));
    v4.forEach((one, i) => rows.push(["IP4.ADDRESS[" + (i + 1) + "]", one.address + "/" + one.prefix]));
    rows.push(["IP4.GATEWAY", nic.gateway || "--"]);
    const routes = [...v4.map((one) => ({ to: network4(one.address, one.prefix) + "/" + one.prefix, via: "0.0.0.0" })), ...(nic.gateway ? [{ to: "0.0.0.0/0", via: nic.gateway }] : []), ...nic.routes.filter((one) => isV4(one.to.split("/")[0]))];
    routes.forEach((one, i) => rows.push(["IP4.ROUTE[" + (i + 1) + "]", "dst = " + one.to + ", nh = " + one.via + ", mt = 100"]));
    nic.dns.filter(isV4).forEach((one, i) => rows.push(["IP4.DNS[" + (i + 1) + "]", one]));
    if (con) nic.search.forEach((one, i) => rows.push(["IP4.DOMAIN[" + (i + 1) + "]", one]));
    v6.forEach((one, i) => rows.push(["IP6.ADDRESS[" + (i + 1) + "]", one.address + "/" + one.prefix]));
    rows.push(["IP6.GATEWAY", nic.gateway6 || "--"]);
    v6.forEach((one, i) => rows.push(["IP6.ROUTE[" + (i + 1) + "]", "dst = " + network6(one.address, one.prefix) + "/" + one.prefix + ", nh = ::, mt = 1024"]));
    return rows;
  }
  const wide = (rows) => rows.map(([name, value]) => (name + ":").padEnd(40) + value + "\n").join("");

  add("nmcli", function (sh, args, io) {
    const { m } = sh;
    if (!m.active("NetworkManager")) {
      io.err("Error: NetworkManager is not running.\n");
      return 8;
    }
    // Options come before the object: -t, -f and -g.
    const rest = [...args];
    let terse = false;
    let fields = "";
    let only = false;
    while (/^-/.test(rest[0] || "")) {
      const flag = rest.shift();
      if (/^(?:-t|--terse)$/.test(flag)) terse = true;
      else if (/^(?:-f|--fields)$/.test(flag)) fields = rest.shift() || "";
      else if (/^(?:-g|--get-values)$/.test(flag)) {
        fields = rest.shift() || "";
        terse = only = true;
      } else if (/^(?:-c|--colors|-w|--wait|-e|--escape|-m|--mode)$/.test(flag)) rest.shift();
      else if (!/^(?:-p|--pretty|-a|--ask|-o|--overview|-s|--show-secrets)$/.test(flag)) throw nmFail("Option '" + flag + "' is unknown, try 'nmcli -help'.", 2);
    }
    const object = rest.length ? short(rest[0], ["general", "networking", "radio", "connection", "device", "agent", "monitor"]) : "";
    if (rest.length && !object) throw nmFail("argument '" + rest[0] + "' not understood. Try passing --help instead.", 2);
    const words = rest.slice(1);
    const say = (heads, rows) => {
      if (fields && fields !== "all") {
        const wanted = fields.split(",").map((one) => heads.findIndex((head) => head.toLowerCase() === one.trim().toLowerCase()));
        const bad = wanted.indexOf(-1);
        if (bad >= 0) throw nmFail("invalid field '" + fields.split(",")[bad] + "'; allowed fields: " + heads.join(",") + ".", 2);
        heads = wanted.map((i) => heads[i]);
        rows = rows.map((row) => wanted.map((i) => row[i]));
      } else {
        const show = heads.length > 5 && heads[0] === "NAME" ? [0, 1, 2, 3] : heads.map((one, i) => i);
        heads = show.map((i) => heads[i]);
        rows = rows.map((row) => show.map((i) => row[i]));
      }
      io.out(terse ? rows.map((row) => row.map((cell) => (cell === "--" ? "" : cell.replace(/:/g, "\\:"))).join(":") + "\n").join("") : pads([heads, ...rows]));
    };
    const privileged = (text) => {
      if (sh.uid) throw nmFail(text + "Insufficient privileges");
    };
    const lo = { name: "lo", uuid: "6111ec10-b24c-4e7c-b67c-5b850c8a7477" };

    if (!object) {
      for (const nic of m.nics) {
        const con = m.cons.find((one) => one["connection.uuid"] === nic.con);
        io.out(nic.name + ": " + (con ? "connected to " + con["connection.id"] : nic.up ? "disconnected" : "unavailable") + "\n\t\"Red Hat Virtio\"\n");
        if (!con) {
          io.out("\t1 connection available\n\tethernet (virtio_net), " + nic.mac.toUpperCase() + ", hw, mtu 1500\n\n");
          continue;
        }
        io.out("\tethernet (virtio_net), " + nic.mac.toUpperCase() + ", hw, mtu 1500\n" + (nic.gateway ? "\tip4 default\n" : "") + nic.addresses.map((one) => "\tinet" + (isV4(one.address) ? 4 : 6) + " " + one.address + "/" + one.prefix + "\n").join("") + nic.addresses.filter((one) => isV4(one.address)).map((one) => "\troute4 " + network4(one.address, one.prefix) + "/" + one.prefix + " metric 100\n").join("") + (nic.gateway ? "\troute4 default via " + nic.gateway + " metric 100\n" : "") + "\n");
      }
      io.out("lo: connected (externally) to lo\n\t\"lo\"\n\tloopback (unknown), 00:00:00:00:00:00, sw, mtu 65536\n\tinet4 127.0.0.1/8\n\tinet6 ::1/128\n\nDNS configuration:\n\tservers: " + m.nics.flatMap((nic) => nic.dns).join(" ") + "\n\nUse \"nmcli device show\" to get complete information about known devices and\n\"nmcli connection show\" to get an overview on active connection profiles.\n\nConsult nmcli(1) and nmcli-examples(7) manual pages for complete usage details.\n");
      return 0;
    }

    if (object === "general") {
      const what = short(words[0] || "status", ["status", "hostname", "permissions", "logging"]);
      if (what === "hostname") {
        if (words[1]) {
          privileged("failed to set hostname: ");
          setHostname(m, words[1]);
        } else io.out(m.hostname + "\n");
        return 0;
      }
      const on = m.nics.some((nic) => nic.con);
      say(["STATE", "CONNECTIVITY", "WIFI-HW", "WIFI", "WWAN-HW", "WWAN", "METERED"], [[on ? "connected" : "disconnected", on ? "full" : "none", "missing", "enabled", "missing", "enabled", on ? "no (guessed)" : "unknown"]]);
      return 0;
    }
    if (object === "networking") {
      if (words[0] === "off" || words[0] === "on") {
        privileged("failed to set networking: ");
        for (const nic of m.nics) {
          nic.held = words[0] === "off";
          if (nic.held) deactivate(m, nic);
        }
        if (words[0] === "on") autoconnect(m);
      } else io.out(m.nics.every((nic) => nic.held) ? "disabled\n" : "enabled\n");
      return 0;
    }

    if (object === "device") {
      const what = short(words[0] || "status", ["status", "show", "set", "connect", "reapply", "modify", "disconnect", "delete", "monitor", "wifi", "lldp"]);
      const nic = m.nics.find((one) => one.name === (words[1] === "ifname" ? words[2] : words[1]));
      const label = (one) => { const con = m.cons.find((each) => each["connection.uuid"] === one.con); return con ? con["connection.id"] : "--"; };
      if (!what) throw nmFail("argument '" + words[0] + "' not understood. Try passing --help instead.", 2);
      if (what === "status") {
        say(["DEVICE", "TYPE", "STATE", "CONNECTION"], [...m.nics.map((one) => [one.name, "ethernet", one.con ? "connected" : one.up ? "disconnected" : "unavailable", label(one)]), ["lo", "loopback", "connected (externally)", "lo"]]);
        return 0;
      }
      if (what === "show") {
        if (words[1] && words[1] !== "lo" && !nic) throw nmFail("Device '" + words[1] + "' not found.", 10);
        const one = (each) => [["GENERAL.DEVICE", each.name], ["GENERAL.TYPE", "ethernet"], ["GENERAL.HWADDR", each.mac.toUpperCase()], ["GENERAL.MTU", "1500"], ["GENERAL.STATE", each.con ? "100 (connected)" : each.up ? "30 (disconnected)" : "20 (unavailable)"], ["GENERAL.CONNECTION", label(each)], ["GENERAL.CON-PATH", each.con ? "/org/freedesktop/NetworkManager/ActiveConnection/" + each.number : "--"], ["WIRED-PROPERTIES.CARRIER", each.up ? "on" : "off"], ...liveRows(m, each)];
        let sets = (nic ? [nic] : m.nics).map(one);
        if (fields) sets = sets.map((rows) => rows.filter(([name]) => fields.split(",").some((want) => name.toLowerCase().replace(/\[\d+\]$/, "").startsWith(want.toLowerCase()))));
        io.out(sets.map((rows) => (only ? rows.map(([, value]) => value + "\n").join("") : terse ? rows.map(([name, value]) => name + ":" + value + "\n").join("") : wide(rows))).join("\n"));
        return 0;
      }
      if (!words[1]) throw nmFail("No interface specified.", 2);
      if (!nic) throw nmFail("Device '" + words[1] + "' not found.", 10);
      if (what === "disconnect") {
        privileged("Device '" + nic.name + "' (/org/freedesktop/NetworkManager/Devices/" + (m.nics.indexOf(nic) + 2) + ") disconnecting failed: ");
        if (!nic.con) throw nmFail("Device '" + nic.name + "' (/org/freedesktop/NetworkManager/Devices/" + (m.nics.indexOf(nic) + 2) + ") disconnecting failed: This device is not active\nError: not all devices disconnected.", 6);
        deactivate(m, nic);
        nic.held = true;
        io.out("Device '" + nic.name + "' successfully disconnected.\n");
        return 0;
      }
      if (what === "connect") {
        privileged("Failed to add/activate new connection: ");
        nic.held = false;
        const con = m.cons.find((one) => one["connection.uuid"] === nic.con) || m.cons.filter((one) => suits(one, nic) && !nicOf(m, one)).sort((a, b) => Number(b["connection.timestamp"]) - Number(a["connection.timestamp"]))[0];
        if (!con) throw nmFail("Failed to add/activate new connection: no suitable connection.", 4);
        activate(m, con, nic);
        io.out("Device '" + nic.name + "' successfully activated with '" + con["connection.uuid"] + "'.\n");
        return 0;
      }
      if (what === "reapply") {
        privileged("Reapplying connection to device '" + nic.name + "' failed: ");
        const con = m.cons.find((one) => one["connection.uuid"] === nic.con);
        if (!con) throw nmFail("Reapplying connection to device '" + nic.name + "' (/org/freedesktop/NetworkManager/Devices/" + (m.nics.indexOf(nic) + 2) + ") failed: Device is not activated", 4);
        activate(m, con, nic);
        io.out("Connection successfully reapplied to device '" + nic.name + "'.\n");
        return 0;
      }
      m.world.note("The simulator doesn't have `nmcli device " + what + "`. Change the connection profile with `nmcli connection modify` instead.");
      return 0;
    }

    if (object !== "connection") {
      m.world.note("The simulator only has nmcli's general, networking, connection and device commands.");
      return 0;
    }
    const what = short(words[0] || "show", ["show", "up", "down", "add", "edit", "delete", "reload", "load", "modify", "clone", "monitor", "import", "export", "migrate"]);
    if (!what) throw nmFail("argument '" + words[0] + "' not understood. Try passing --help instead.", 2);
    const more = words.slice(1);
    const named = (list) => (/^(?:id|uuid|path)$/.test(list[0]) && list.length > 1 ? [findCon(m, list[0], list[1]), list[1], list.slice(2)] : [findCon(m, list[0]), list[0], list.slice(1)]);
    switch (what) {
      case "show": {
        const active = more[0] === "--active";
        if (active) more.shift();
        if (!more.length) {
          const rows = m.cons.map((con) => { const nic = nicOf(m, con); return [con["connection.id"], con["connection.uuid"], "ethernet", nic ? nic.name : "--", con["connection.timestamp"], con["connection.autoconnect"], con["connection.autoconnect-priority"], nic ? "yes" : "no", nic ? "activated" : "--", con.file || "/run/NetworkManager/system-connections/" + con["connection.id"] + ".nmconnection"]; });
          const loop = [lo.name, lo.uuid, "loopback", "lo", String(Math.floor(m.booted / 1000)), "no", "0", "yes", "activated", "/run/NetworkManager/system-connections/lo.nmconnection"];
          say(["NAME", "UUID", "TYPE", "DEVICE", "TIMESTAMP", "AUTOCONNECT", "AUTOCONNECT-PRIORITY", "ACTIVE", "STATE", "FILENAME"], [...rows.filter((row) => row[3] !== "--"), loop, ...(active ? [] : rows.filter((row) => row[3] === "--"))]);
          return 0;
        }
        const [con, word] = named(more);
        if (!con) throw nmFail(word + " - no such connection profile.", 10);
        const nic = nicOf(m, con);
        let rows = ["connection", "802-3-ethernet", "ipv4", "ipv6"].flatMap((set) => Object.keys(ALL[set]).map((name) => [set + "." + name, shown(con, set + "." + name)]));
        if (nic) rows.push(["GENERAL.NAME", con["connection.id"]], ["GENERAL.UUID", con["connection.uuid"]], ["GENERAL.DEVICES", nic.name], ["GENERAL.IP-IFACE", nic.name], ["GENERAL.STATE", "activated"], ["GENERAL.DEFAULT", nic.gateway ? "yes" : "no"], ...liveRows(m, nic, con));
        if (fields && fields !== "all") {
          rows = fields.split(",").flatMap((want) => {
            const hits = rows.filter(([name]) => (want.includes(".") ? name.toLowerCase().replace(/\[\d+\]$/, "") === want.toLowerCase() : name.toLowerCase().startsWith(want.toLowerCase() + ".")));
            if (!hits.length && !/^(?:IP[46]|GENERAL)/i.test(want)) throw nmFail("invalid field '" + want + "'; allowed fields: connection,802-3-ethernet,ipv4,ipv6,GENERAL,IP4,IP6.", 2);
            return hits;
          });
        }
        io.out(only ? rows.map(([, value]) => (value === "--" ? "" : value) + "\n").join("") : terse ? rows.map(([name, value]) => name + ":" + (value === "--" ? "" : value) + "\n").join("") : wide(rows));
        return 0;
      }
      case "add": {
        const con = profile({ "connection.uuid": m.world.uuid() });
        let type = "";
        for (let i = 0; i < more.length; i += 2) {
          const word = more[i];
          const value = more[i + 1];
          if (word === "--") {
            i -= 1;
            continue;
          }
          if (value === undefined) throw nmFail("value for '" + word + "' is missing.", 2);
          if (word === "type") {
            type = value;
            if (short(value, ["ethernet", "802-3-ethernet"]) || value === "ethernet") continue;
            if (/^(?:bond|bridge|vlan|team|dummy|wifi|bond-slave|bridge-slave)$/.test(value)) {
              m.world.note("The simulator only makes ethernet connections.");
              return 1;
            }
            throw nmFail("invalid connection type; '" + value + "' not among [ethernet, wifi, wifi-p2p, wimax, pppoe, gsm, cdma, infiniband, bluetooth, vlan, vxlan, bond, team, bridge, bond-slave, team-slave, bridge-slave, vpn, olpc-mesh, adsl, tun, ip-tunnel, macvlan, dummy, ovs-bridge, ovs-port, ovs-interface, wireguard].", 2);
          }
          if (word === "save") continue;
          if (!type && ALIAS[word] && word !== "con-name" && word !== "ifname" && word !== "autoconnect") throw nmFail("'type' argument is required.", 2);
          const name = setProperty(con, word === "ip4" || word === "ip6" ? "+" + ALIAS[word] : word, value === "*" && word === "ifname" ? "" : value);
          if (word === "ip4") con["ipv4.method"] = "manual";
          if (word === "ip6") con["ipv6.method"] = "manual";
          if (name === "connection.uuid") con[name] = value;
        }
        if (!type) throw nmFail("'type' argument is required.", 2);
        if (!con["connection.id"]) con["connection.id"] = "ethernet" + (con["connection.interface-name"] ? "-" + con["connection.interface-name"] : "");
        const wrong = wrongWith(con);
        if (wrong) throw nmFail("Failed to add '" + con["connection.id"] + "' connection: " + wrong);
        privileged("Failed to add '" + con["connection.id"] + "' connection: ");
        const twin = m.cons.find((one) => one["connection.id"] === con["connection.id"]);
        if (twin) io.err("Warning: There is another connection with the name '" + con["connection.id"] + "'. Reference the connection by its uuid '" + con["connection.uuid"] + "'\n");
        io.err(farGateways(con));
        save(m, con);
        m.cons.push(con);
        m.cons.sort((a, b) => RHEL.byName(a["connection.id"], b["connection.id"]));
        io.out("Connection '" + con["connection.id"] + "' (" + con["connection.uuid"] + ") successfully added.\n");
        autoconnect(m);
        return 0;
      }
      case "modify": {
        if (more[0] === "--temporary") more.shift();
        const [con, word, list] = named(more);
        if (!word) throw nmFail("connection ID is missing.", 2);
        if (!con) throw nmFail("unknown connection '" + word + "'.", 10);
        if (!list.length) throw nmFail("<setting>.<property> argument is missing.", 2);
        const next = copyCon(con);
        for (let i = 0; i < list.length; i += 2) {
          if (list[i + 1] === undefined && !/^-/.test(list[i])) throw nmFail("value for '" + list[i] + "' is missing.", 2);
          if (list[i] === "type") throw nmFail("invalid <setting>.<property> 'type'.", 2);
          setProperty(next, list[i], list[i + 1] === undefined ? "" : list[i + 1]);
        }
        const wrong = wrongWith(next);
        if (wrong) throw nmFail("Failed to modify connection '" + con["connection.id"] + "': " + wrong);
        privileged("Failed to modify connection '" + con["connection.id"] + "': ");
        io.err(farGateways(next));
        Object.assign(con, next, { made: false });
        save(m, con);
        return 0;
      }
      case "up": case "down": {
        if (!more.length) throw nmFail(what === "up" ? "neither a valid connection nor device given." : "no active connection provided.", 2);
        if (more[0] === "ifname" && what === "up") {
          const nic = m.nics.find((one) => one.name === more[1]);
          const con = nic && m.cons.find((one) => suits(one, nic));
          if (!con) throw nmFail("device '" + more[1] + "' not found.", 10);
          activate(m, con, nic);
          io.out("Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/" + nic.number + ")\n");
          return 0;
        }
        const [con, word, list] = named(more);
        if (!con) throw nmFail(what === "up" ? "unknown connection '" + word + "'." : "'" + word + "' is not an active connection.\nError: no active connection provided.", 10);
        if (what === "down") {
          const nic = nicOf(m, con);
          if (!nic) throw nmFail("'" + word + "' is not an active connection.\nError: no active connection provided.", 10);
          privileged("Connection '" + word + "' deactivation failed: ");
          const { number } = nic;
          deactivate(m, nic);
          io.out("Connection '" + con["connection.id"] + "' successfully deactivated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/" + number + ")\n");
          autoconnect(m, con);
          return 0;
        }
        const on = list[0] === "ifname" ? list[1] : "";
        if (on && !m.nics.some((one) => one.name === on)) throw nmFail("device '" + on + "' not found for connection '" + word + "'.", 4);
        const nic = nicOf(m, con) || m.nics.filter((one) => suits(con, one) && (!on || one.name === on)).sort((a, b) => Boolean(a.con) - Boolean(b.con))[0];
        if (!nic) throw nmFail("Connection activation failed: No suitable device found for this connection (device " + m.nics[0].name + " not available because profile is not compatible with device (mismatching interface name)).", 4);
        privileged("Connection activation failed: ");
        nic.held = false;
        nic.up = true;
        activate(m, con, nic);
        io.out("Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/" + nic.number + ")\n");
        return 0;
      }
      case "delete": {
        if (!more.length) throw nmFail("No connection specified.", 2);
        const list = /^(?:id|uuid)$/.test(more[0]) ? more.slice(1) : more;
        const missing = list.filter((word) => !findCon(m, word));
        for (const word of missing) io.err("Error: unknown connection '" + word + "'.\n");
        for (const word of list) {
          const con = findCon(m, word);
          if (!con) continue;
          privileged("Connection deletion failed: ");
          m.cons.splice(m.cons.indexOf(con), 1);
          if (con.file && m.files.has(con.file)) m.files.remove(ROOT, con.file);
          const nic = nicOf(m, con);
          if (nic) {
            deactivate(m, nic);
            if (!m.cons.some((one) => suits(one, nic))) m.cons.push(profile({ "connection.id": "Wired connection " + (m.nics.indexOf(nic) || 1), "connection.uuid": m.world.uuid(), "connection.interface-name": nic.name, "connection.autoconnect-priority": "-999", made: true }));
            autoconnect(m);
          }
          io.out("Connection '" + con["connection.id"] + "' (" + con["connection.uuid"] + ") successfully deleted.\n");
        }
        if (missing.length) throw nmFail("cannot delete unknown connection(s): " + missing.map((word) => "'" + word + "'").join(", ") + ".", 10);
        return 0;
      }
      case "reload": case "load": {
        privileged("failed to reload connections: ");
        const made = m.cons.filter((con) => con.made);
        m.cons = [...readProfiles(m), ...made];
        autoconnect(m);
        return 0;
      }
      case "clone": {
        const [con, word, [name]] = named(more);
        if (!con) throw nmFail("unknown connection '" + word + "'.", 10);
        if (!name) throw nmFail("New connection name is missing.", 2);
        privileged("Failed to add '" + name + "' connection: ");
        const next = Object.assign(copyCon(con), { "connection.id": name, "connection.uuid": m.world.uuid(), "connection.timestamp": "0", file: "", made: false });
        save(m, next);
        m.cons.push(next);
        io.out(con["connection.id"] + " (" + con["connection.uuid"] + ") cloned as " + name + " (" + next["connection.uuid"] + ").\n");
        return 0;
      }
      default:
        m.world.note("The simulator doesn't have `nmcli connection " + what + "`. Use `nmcli connection modify` to change a profile.");
        return 0;
    }
  }, { ...nmPkg, bare: true });
  add("nmtui", (sh) => { sh.world.note("nmtui draws menus over the whole screen, which the simulator can't do. Use nmcli here. Both change the same profiles."); }, { pkg: "NetworkManager-tui" });

  // ---------------------------------------------------------------- ip, ss and ping

  const flagsOf = (nic) => "<BROADCAST,MULTICAST" + (nic.up ? ",UP,LOWER_UP" : "") + ">";
  // -o puts each address, or each card, on one line.
  function oneLine(text) {
    const cards = text.split(/\n(?=\d+: )/).map((card) => card.replace(/\n$/, "").split("\n"));
    return cards.map(function (card) {
      const at = card.findIndex((line) => /^ {4}inet/.test(line));
      if (at < 0) return card.join("\\") + "\n";
      const [, name] = /^(\d+: [^:]+):/.exec(card[0]);
      return card.slice(at).join("\\").split(/\\(?= {4}inet)/).map((line) => name + line + "\n").join("");
    }).join("");
  }

  add("ip", function ip(sh, args, io) {
    const { m } = sh;
    const rest = [];
    const opts = new Set();
    for (const arg of args) (/^-/.test(arg) ? opts.add(arg.replace(/^-+/, "")) : rest.push(arg));
    if (opts.has("o") || opts.has("oneline")) {
      let text = "";
      const status = ip(sh, args.filter((arg) => !/^-+o(?:neline)?$/.test(arg)), { ...io, out: (more) => { text += more; } });
      if (text) io.out(/^a|^l/.test(rest[0]) ? oneLine(text) : text);
      return status;
    }
    const brief = opts.has("br") || opts.has("brief");
    const only = opts.has("4") ? 4 : opts.has("6") ? 6 : 0;
    const object = short(rest[0] || "", ["address", "route", "link", "neighbour", "neighbor", "rule", "maddress", "netns"]);
    if (!object) {
      if (!rest.length) throw Object.assign(new Fail("Usage: ip [ OPTIONS ] OBJECT { COMMAND | help }\n       ip [ -force ] -batch filename\nwhere  OBJECT := { address | link | maddress | monitor | mroute | neighbor | netns |\n                   route | rule | ... }", 255), { bare: true });
      throw Object.assign(new Fail('Object "' + rest[0] + '" is unknown, try "ip help".'), { bare: true });
    }
    const verb = short(rest[1] || "show", ["show", "list", "add", "del", "delete", "set", "flush", "replace", "get"]) || rest[1];
    const words = rest.slice(2);
    const after = (word) => { const i = words.indexOf(word); return i >= 0 ? words[i + 1] : undefined; };
    const bare = (text, status = 2) => Object.assign(new Fail(text, status), { bare: true });
    const denied = () => { if (sh.uid) throw bare("RTNETLINK answers: Operation not permitted"); };
    const lo = { name: "lo", mac: "00:00:00:00:00:00", up: true, loop: true, addresses: [{ address: "127.0.0.1", prefix: 8 }, { address: "::1", prefix: 128 }] };
    const all = [lo, ...m.nics];
    const wanted = after("dev") || (/^(?:show|list)$/.test(verb) ? words.find((word) => !["dev", "up", "scope", "global", "default"].includes(word) && object !== "route") : undefined);
    const nic = all.find((one) => one.name === wanted);
    if (wanted && !nic) throw bare(object === "route" ? 'Cannot find device "' + wanted + '"' : 'Device "' + wanted + '" does not exist.', 1);
    const some = nic ? [nic] : all;
    if (object === "address" && /^(?:show|list)$/.test(verb)) {
      for (const one of some) {
        const mine = one.addresses.filter((each) => !only || isV4(each.address) === (only === 4));
        if (brief) {
          io.out(one.name.padEnd(16) + " " + (one.loop ? "UNKNOWN" : one.up ? "UP" : "DOWN").padEnd(14) + " " + mine.map((each) => each.address + "/" + each.prefix + " ").join("") + "\n");
          continue;
        }
        if (only && !mine.length) continue;
        io.out(all.indexOf(one) + 1 + ": " + one.name + ": " + (one.loop ? "<LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN" : flagsOf(one) + " mtu 1500 qdisc fq_codel state " + (one.up ? "UP" : "DOWN")) + " group default qlen 1000\n");
        if (!only) io.out(one.loop ? "    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00\n" : "    link/ether " + one.mac + " brd ff:ff:ff:ff:ff:ff\n    altname enx" + one.mac.replace(/:/g, "") + "\n");
        for (const each of mine) {
          const life = each.dynamic ? "       valid_lft " + (86400 - Math.floor((m.world.now - m.booted) / 1000) % 40000) + "sec preferred_lft " + (86400 - Math.floor((m.world.now - m.booted) / 1000) % 40000) + "sec\n" : "       valid_lft forever preferred_lft forever\n";
          io.out((isV4(each.address) ? "    inet " + each.address + "/" + each.prefix + (one.loop ? "" : " brd " + broadcast(each.address, each.prefix)) + " scope " + (one.loop ? "host" : "global") + (each.dynamic ? " dynamic" : "") + (one.loop || each.typed ? "" : " noprefixroute") + " " + one.name : "    inet6 " + each.address + "/" + each.prefix + " scope " + (one.loop ? "host" : each.link ? "link" : "global") + " noprefixroute ") + "\n" + life);
        }
      }
      return 0;
    }
    if (object === "address") {
      denied();
      const [address, prefix = isV4((words[0] || "").split("/")[0]) ? "32" : "128"] = (words[0] || "").split("/");
      if (verb === "flush") {
        nic.addresses = [];
        return 0;
      }
      if (!nic) throw bare("Not enough information: \"dev\" argument is required.", 255);
      if (!isV4(address) && !isV6(address)) throw bare('Error: any valid prefix is expected rather than "' + words[0] + '".', 1);
      const at = nic.addresses.findIndex((one) => one.address === address);
      if (/^del/.test(verb)) {
        if (at < 0) throw bare("Error: ipv4: Address not found.");
        nic.addresses.splice(at, 1);
      } else {
        if (at >= 0) throw bare("Error: ipv4: Address already assigned.");
        nic.addresses.push({ address, prefix: Number(prefix), typed: true });
      }
      return 0;
    }
    if (object === "link") {
      if (verb === "set") {
        denied();
        const target = nic || all.find((one) => one.name === words[0]);
        if (!target) throw bare('Cannot find device "' + words[0] + '"', 1);
        if (words.includes("down")) {
          target.up = false;
          if (!target.loop) deactivate(m, target);
        }
        if (words.includes("up")) {
          target.up = true;
          autoconnect(m);
        }
        return 0;
      }
      for (const one of some) {
        if (brief) io.out(one.name.padEnd(16) + " " + (one.loop ? "UNKNOWN" : one.up ? "UP" : "DOWN").padEnd(14) + " " + one.mac + " " + (one.loop ? "<LOOPBACK,UP,LOWER_UP>" : flagsOf(one)) + " \n");
        else io.out(all.indexOf(one) + 1 + ": " + one.name + ": " + (one.loop ? "<LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN mode DEFAULT group default qlen 1000\n    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00" : flagsOf(one) + " mtu 1500 qdisc fq_codel state " + (one.up ? "UP" : "DOWN") + " mode DEFAULT group default qlen 1000\n    link/ether " + one.mac + " brd ff:ff:ff:ff:ff:ff\n    altname enx" + one.mac.replace(/:/g, "")) + "\n");
      }
      return 0;
    }
    if (object === "route") {
      if (verb === "get") {
        const ip = (resolve(m, words[0]) || {}).address;
        const way = ip && routeTo(m, ip);
        if (!way) throw bare("RTNETLINK answers: Network is unreachable");
        io.out(ip + (way.via ? " via " + way.via : "") + " dev " + way.nic.name + " src " + way.from + " uid " + sh.uid + " \n    cache \n");
        return 0;
      }
      if (/^(?:add|del|replace)/.test(verb)) {
        denied();
        const to = words[0] === "default" ? "0.0.0.0/0" : words[0].includes("/") ? words[0] : words[0] + "/32";
        const via = after("via");
        const on = m.nics.find((one) => one.name === after("dev")) || m.nics.find((one) => via && one.addresses.some((each) => inside(via, each.address, each.prefix)));
        if (/^del/.test(verb)) {
          const target = m.nics.find((one) => (words[0] === "default" ? one.gateway : one.routes.some((each) => each.to === to)));
          if (!target) throw bare("RTNETLINK answers: No such process");
          if (words[0] === "default") target.gateway = "";
          else target.routes = target.routes.filter((each) => each.to !== to);
          return 0;
        }
        if (!on) throw bare("Error: Nexthop has invalid gateway.");
        if (words[0] === "default") {
          if (on.gateway && verb === "add") throw bare("RTNETLINK answers: File exists");
          on.gateway = via;
        } else on.routes.push({ to, via, metric: 0 });
        return 0;
      }
      const rows = [];
      for (const one of m.nics) {
        if (!one.up || (nic && one !== nic)) continue;
        const v4 = one.addresses.filter((each) => isV4(each.address));
        const kind = one.dhcp ? "dhcp" : "static";
        const metric = 100 + m.nics.indexOf(one);
        if (only !== 6) {
          if (one.gateway) rows.unshift("default via " + one.gateway + " dev " + one.name + " proto " + kind + (v4[0] ? (one.dhcp ? " src " + v4[0].address : "") : "") + " metric " + metric + " ");
          for (const each of v4) rows.push(network4(each.address, each.prefix) + "/" + each.prefix + " dev " + one.name + " proto kernel scope link src " + each.address + " metric " + metric + " ");
          for (const each of one.routes.filter((route) => isV4(route.to.split("/")[0]))) rows.push(each.to + " via " + each.via + " dev " + one.name + " proto static metric " + metric + " ");
        } else {
          for (const each of one.addresses.filter((route) => !isV4(route.address))) rows.push(network6(each.address, each.prefix) + "/" + each.prefix + " dev " + one.name + " proto kernel metric 1024 pref medium");
          if (one.gateway6) rows.push("default via " + one.gateway6 + " dev " + one.name + " proto static metric " + metric + " pref medium");
        }
      }
      io.out((words[0] === "default" ? rows.filter((row) => row.startsWith("default")) : rows).map((row) => row + "\n").join(""));
      return 0;
    }
    if (/^neigh/.test(object)) {
      const near = [...m.world.machines.values()].filter((one) => one !== m && one.up).flatMap((one) => own(one).filter((each) => isV4(each.address)).map((each) => [each.address, each.nic.mac]));
      io.out([[ROUTER, "52:54:00:00:50:01"], ...near].map(([ip, mac]) => ip + " dev " + m.nics[0].name + " lladdr " + mac + " STALE \n").join(""));
      return 0;
    }
    m.world.note("The simulator's `ip` has address, link, route and neighbour.");
    return 0;
  }, iproute);

  // What listens where, as `ss` shows it: [protocol, address, port, program].
  function sockets(m) {
    const found = [];
    const pid = (unit) => { const job = m.procs.find((one) => one.unit === unit + ".service"); return job ? job.pid : 0; };
    for (const [port, name] of m.listening) {
      if (name === "httpd") found.push(["tcp", m.only.get(port) || "*", port, "httpd", pid("httpd"), 4, 511]);
      else for (const address of ["0.0.0.0", "[::]"]) found.push(["tcp", address, port, { "nfs-server": "", mariadb: "mariadbd" }[name] ?? name, pid(name), address === "0.0.0.0" ? 7 : 8, name === "nginx" ? 511 : name === "nfs-server" ? 64 : name === "rpcbind" ? 4096 : 128]);
    }
    if (m.active("nfs-server")) found.push(["tcp", "0.0.0.0", 20048, "rpc.mountd", 1391, 5, 4096], ["tcp", "[::]", 20048, "rpc.mountd", 1391, 7, 4096]);
    if (m.active("chronyd")) found.push(["udp", "127.0.0.1", 323, "chronyd", pid("chronyd"), 5, 0], ["udp", "[::1]", 323, "chronyd", pid("chronyd"), 6, 0]);
    if (m.active("rpcbind")) found.push(["udp", "0.0.0.0", 111, "rpcbind", pid("rpcbind"), 5, 0], ["udp", "[::]", 111, "rpcbind", pid("rpcbind"), 7, 0]);
    return found;
  }
  const PORTS = { 22: "ssh", 25: "smtp", 53: "domain", 80: "http", 111: "sunrpc", 323: "323", 443: "https", 2049: "nfs", 3306: "mysql", 8080: "webcache", 20048: "mountd", 21: "ftp", 82: "xfer", 81: "hosts2-ns", 8008: "http-alt", 8443: "pcsync-https" };
  add("ss", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args);
    const tcp = opts.has("-t", "--tcp");
    const udp = opts.has("-u", "--udp");
    const every = !tcp && !udp;
    const list = opts.has("-l", "--listening", "-a", "--all") ? sockets(m).filter(([kind]) => every || (kind === "tcp" ? tcp : udp)) : [];
    const port = (n) => (opts.has("-n", "--numeric") ? String(n) : PORTS[n] || String(n));
    const both = every || (tcp && udp);
    const rows = list.map(([kind, address, n, program, pid, fd, queue]) => ({ kind, state: kind === "tcp" ? "LISTEN" : "UNCONN", queue: String(queue), address, port: port(n), peer: address === "*" ? "*" : address.includes(":") ? "[::]" : "0.0.0.0", program: opts.has("-p", "--processes") && program && !sh.uid ? 'users:(("' + program + '",pid=' + pid + ",fd=" + fd + "))" : "" }));
    const size = (name, head) => Math.max(head.length, ...rows.map((row) => row[name].length));
    const a = size("address", "Local Address");
    const b = size("port", "Port");
    const c = size("peer", "Peer Address");
    const line = (kind, state, recv, send, local, lp, peer, pp, tail) => (both ? kind.padEnd(6) : "") + state.padEnd(size("state", "State") + 1) + recv.padEnd(7) + send.padEnd(7) + local.padStart(a) + ":" + lp.padEnd(b) + " " + peer.padStart(c) + ":" + (pp === "*" ? pp.padEnd(5) : pp) + tail;
    io.out(line("Netid", "State", "Recv-Q", "Send-Q", "Local Address", "Port", "Peer Address", "Port", "Process") + "\n");
    for (const row of rows) io.out((line(row.kind, row.state, "0", row.queue, row.address, row.port, row.peer, "*", row.program)).replace(/\s+$/, "") + "\n");
  }, iproute);

  add("ping", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-c -W -i -I -s -w -t");
    const [host] = opts.rest;
    if (!host) throw Object.assign(new Fail("ping: usage error: Destination address required"), { bare: true });
    const found = resolve(m, host);
    if (!found) throw new Fail(host + ": Name or service not known", 2);
    const { address } = found;
    const count = Number(opts.get("-c") || 4);
    const way = path(m, address);
    if (way.why === "unreachable") throw new Fail("connect: Network is unreachable", 2);
    const quiet = way.machine && !way.local && blocked(way.machine, way.from, 0, "icmp", way.nic) === "DROP";
    io.out("PING " + host + (isV4(address) ? " (" + address + ") 56(84)" : "(" + host + " (" + address + ")) 56 data") + " bytes of data.\n");
    const good = !way.why && !quiet;
    const gone = way.why === "nobody";
    const shown_ = !isV4(host) && !isV6(host) ? (found.file ? found.name : found.name || host) + " (" + address + ")" : address;
    let low = 9;
    let high = 0;
    let sum = 0;
    for (let i = 1; i <= count; i += 1) {
      const time = (way.local ? 0.03 : 0.3) + (way.local ? 0.02 : 0.4) * m.world.random();
      [low, high, sum] = [Math.min(low, time), Math.max(high, time), sum + time];
      if (good) io.out("64 bytes from " + shown_ + ": icmp_seq=" + i + " ttl=64 time=" + time.toFixed(3) + " ms\n");
      else if (gone) io.out("From " + way.from + " icmp_seq=" + i + " Destination Host Unreachable\n");
      m.world.now += 1000;
    }
    io.out("\n--- " + host + " ping statistics ---\n" + count + " packets transmitted, " + (good ? count : 0) + " received, " + (gone ? "+" + count + " errors, " : "") + (good ? 0 : 100) + "% packet loss, time " + ((count - 1) * 1003) + "ms\n");
    if (good) io.out("rtt min/avg/max/mdev = " + [low, sum / count, high, (high - low) / 3].map((n) => n.toFixed(3)).join("/") + " ms\n");
    else io.out("\n");
    if (!opts.has("-c")) m.world.note("ping would keep going until you press Ctrl+C. This one stops after four.");
    return good ? 0 : 1;
  }, { pkg: "iputils" });

  // ---- Names

  function setHostname(m, name) {
    m.files.put("/etc/hostname", name + "\n");
    m.hostname = name;
  }
  add("hostname", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args);
    if (opts.has("-I", "--all-ip-addresses")) io.out(m.addresses().filter((ip) => !ip.startsWith("fe80")).join(" ") + " \n");
    else if (opts.has("-i")) io.out(((resolve(m, m.hostname) || {}).address || "") + "\n");
    else if (opts.has("-s", "--short")) io.out(m.short + "\n");
    else if (opts.has("-f", "--fqdn", "--long")) io.out(((resolve(m, m.hostname) || {}).name || m.hostname) + "\n");
    else if (opts.has("-d")) io.out(m.hostname.split(".").slice(1).join(".") + "\n");
    else if (opts.rest.length) {
      if (sh.uid) throw new Fail("you must be root to change the host name");
      [m.hostname] = opts.rest;
    } else io.out(m.hostname + "\n");
  }, { pkg: "hostname" });
  add("hostnamectl", function (sh, args, io) {
    const { m } = sh;
    const [command = "status", name] = options(args).rest;
    if (command === "status") {
      const about = Object.fromEntries(lines(m.files.text("/etc/os-release")).map((line) => [line.split("=")[0], line.slice(line.indexOf("=") + 1).replace(/^"|"$/g, "")]));
      const row = (label, value) => io.out(label.padStart(16) + ": " + value + "\n");
      row("Static hostname", m.files.text("/etc/hostname").trim() || "(unset)");
      if (m.hostname !== m.files.text("/etc/hostname").trim()) row("Transient hostname", m.hostname);
      row("Icon name", "computer-vm");
      row("Chassis", "vm 🖴");
      row("Machine ID", m.files.text("/etc/machine-id").trim());
      row("Boot ID", m.bootId);
      row("Virtualization", "kvm");
      row("Operating System", about.PRETTY_NAME || "Red Hat Enterprise Linux 10.3 (Coughlan)");
      if (about.CPE_NAME) row("CPE OS Name", about.CPE_NAME);
      row("Kernel", "Linux 6.12.0-295.el10.x86_64");
      row("Architecture", "x86-64");
      row("Hardware Vendor", "Red Hat");
      row("Hardware Model", "KVM");
      return 0;
    }
    if (command === "hostname" || command === "set-hostname") {
      if (!name) {
        io.out(m.hostname + "\n");
        return 0;
      }
      if (sh.uid) throw new Fail("Could not set static hostname: Access denied");
      if (!/^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(name)) throw new Fail("Could not set static hostname: Failed to set static hostname: Invalid hostname '" + name + "'");
      setHostname(m, name.toLowerCase() === name ? name : name);
      return 0;
    }
    throw new Fail("Unknown command verb '" + command + "'.");
  }, { pkg: "systemd", bare: true });

  const bind = { pkg: "bind-utils" };
  const noServer = (servers) => servers.map((ip) => ";; communications error to " + ip + "#53: timed out\n").join("") + ";; no servers could be reached\n";
  add("host", function (sh, args, io) {
    const [name, server] = options(args, "-t").rest;
    const found = askDns(sh.m, name, server);
    if (found.dead) {
      io.out(noServer(found.servers));
      return 1;
    }
    if (!found.address) {
      io.out("Host " + name + " not found: 3(NXDOMAIN)\n");
      return 1;
    }
    io.out(isV4(name) ? name.split(".").reverse().join(".") + ".in-addr.arpa domain name pointer " + found.name + ".\n" : found.name + " has address " + found.address + "\n");
    return 0;
  }, bind);
  add("nslookup", function (sh, args, io) {
    const [name, server] = args;
    const found = askDns(sh.m, name, server);
    if (found.dead) {
      io.out(noServer(found.servers));
      return 1;
    }
    io.out("Server:\t\t" + found.server + "\nAddress:\t" + found.server + "#53\n\n" + (found.address ? "Name:\t" + found.name + "\nAddress: " + found.address + "\n" : "** server can't find " + name + ": NXDOMAIN\n") + "\n");
    return found.address ? 0 : 1;
  }, bind);
  add("dig", function (sh, args, io) {
    const { m } = sh;
    const server = (args.find((arg) => arg[0] === "@") || "").slice(1);
    const words = args.filter((arg) => !/^[@+-]/.test(arg) && !/^(?:A|AAAA|MX|NS|ANY|IN)$/.test(arg));
    const reverse = args.includes("-x");
    // dig doesn't use the search domains.
    const all = names(m.world);
    const [name = "."] = words;
    const found = askDns(m, reverse ? name : name + ".", server || undefined);
    if (found.dead) {
      io.out(noServer(found.servers));
      return 9;
    }
    const answer = reverse ? found.name : all.get(name.replace(/\.$/, ""));
    if (args.includes("+short")) {
      if (answer) io.out(answer + (reverse ? "." : "") + "\n");
      return 0;
    }
    io.out("\n; <<>> DiG 9.18.33 <<>> " + args.join(" ") + "\n;; global options: +cmd\n;; Got answer:\n;; ->>HEADER<<- opcode: QUERY, status: " + (answer ? "NOERROR" : "NXDOMAIN") + ", id: " + (1000 + Math.floor(m.world.random() * 60000)) + "\n;; flags: qr aa rd ra; QUERY: 1, ANSWER: " + (answer ? 1 : 0) + ", AUTHORITY: 0, ADDITIONAL: 1\n\n;; QUESTION SECTION:\n;" + name + ".\t\tIN\tA\n\n" + (answer ? ";; ANSWER SECTION:\n" + name + ".\t3600\tIN\tA\t" + answer + "\n\n" : "") + ";; Query time: 1 msec\n;; SERVER: " + found.server + "#53(" + found.server + ") (UDP)\n;; WHEN: " + date(m.world.now, "%a %b %d %T %Z %Y", m) + "\n;; MSG SIZE  rcvd: " + (45 + name.length) + "\n\n");
    return 0;
  }, bind);

  // ---------------------------------------------------------------- ssh keys

  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const random64 = (world, length) => Array.from({ length }, () => B64[Math.floor(world.random() * 64)]).join("");
  const KINDS = { ed25519: ["ssh-ed25519", "AAAAC3NzaC1lZDI1NTE5AAAAI", 43, 256], rsa: ["ssh-rsa", "AAAAB3NzaC1yc2EAAAADAQABAAABgQ", 514, 3072], ecdsa: ["ecdsa-sha2-nistp256", "AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABB", 87, 256] };

  // Bytes that are always the same for the same key.
  function digest(text) {
    let seed = 2166136261;
    for (const c of text) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    return Array.from({ length: 32 }, () => {
      seed = Math.imul(seed ^ (seed >>> 13), 1540483477) + 0x9e3779b9;
      return (seed >>> 8) & 255;
    });
  }
  const print64 = (bytes) => {
    let bits = bytes.map((one) => one.toString(2).padStart(8, "0")).join("");
    let out = "";
    for (; bits.length; bits = bits.slice(6)) out += B64[parseInt(bits.slice(0, 6).padEnd(6, "0"), 2)];
    return out;
  };
  const finger = (pub) => "SHA256:" + print64(digest(pub.split(" ")[1]));
  // The picture ssh-keygen draws: a walk over a grid, two bits at a time.
  function art(pub, name) {
    const grid = Array.from({ length: 9 }, () => Array(17).fill(0));
    let [x, y] = [8, 4];
    for (const byte of digest(pub.split(" ")[1])) for (let i = 0; i < 4; i += 1) {
      const step = (byte >> (i * 2)) & 3;
      x = Math.max(0, Math.min(16, x + (step & 1 ? 1 : -1)));
      y = Math.max(0, Math.min(8, y + (step & 2 ? 1 : -1)));
      grid[y][x] += 1;
    }
    const marks = " .o+=*BOX@%&#/^";
    const rows = grid.map((row, i) => "|" + row.map((n, j) => (i === 4 && j === 8 ? "S" : i === y && j === x ? "E" : marks[Math.min(n, 14)])).join("") + "|\n");
    const head = "[" + name + "]";
    const left = Math.floor((17 - head.length) / 2);
    return "+" + "-".repeat(left) + head + "-".repeat(17 - head.length - left) + "+\n" + rows.join("") + "+----[SHA256]-----+\n";
  }

  function newKey(world, kind, comment, passphrase = "") {
    const [name, start, length] = KINDS[kind];
    const pub = name + " " + start + random64(world, length) + (kind === "ecdsa" ? "=" : "");
    // Random characters laid out like a private key. The label is separate so that secret scans don't take it for one.
    const label = "OPENSSH PRIVATE KEY-----\n";
    const secret = "-----BEGIN " + label + "b3BlbnNzaC1rZXktdjEAAAA" + random64(world, 47) + "\n" + [1, 2, 3].map(() => random64(world, 70)).join("\n") + "\n" + random64(world, 38) + "==\n-----END " + label;
    world.keys = world.keys || new Map();
    world.keys.set(secret, { pub, passphrase, comment, kind });
    return { secret, pub: pub + " " + comment + "\n" };
  }

  add("ssh-keygen", function* (sh, args, io) {
    const { m, files } = sh;
    const opts = options(args, "-t -b -C -N -f -P -R -m -a -F");
    const kind = opts.get("-t") || "ed25519";
    if (!KINDS[kind]) throw Object.assign(new Fail("unknown key type " + kind, 255), { bare: true });
    const usual = sh.vars.get("HOME") + "/.ssh/id_" + kind;
    const read = (path_) => {
      try {
        return files.read(sh, path_);
      } catch (error) {
        throw Object.assign(new Fail(path_ + ": " + error.message, 255), { bare: true });
      }
    };
    if (opts.has("-R")) {
      const path_ = opts.get("-f") || sh.vars.get("HOME") + "/.ssh/known_hosts";
      const text = files.has(path_) ? files.read(sh, path_) : "";
      const kept = lines(text).filter((line) => !line.split(" ")[0].split(",").includes(opts.get("-R")));
      if (kept.length === lines(text).length) {
        io.err("Host " + opts.get("-R") + " not found in " + path_ + "\n");
        return 0;
      }
      lines(text).forEach((line, i) => { if (!kept.includes(line)) io.out("# Host " + opts.get("-R") + " found: line " + (i + 1) + "\n"); });
      files.write(sh, path_, kept.map((line) => line + "\n").join(""));
      io.out(path_ + " updated.\nOriginal contents retained as " + path_ + ".old\n");
      return 0;
    }
    if (opts.has("-l") || opts.has("-y")) {
      const path_ = opts.get("-f") || usual;
      const text = read(path_);
      const known = (m.world.keys || new Map()).get(text);
      if (opts.has("-y")) {
        if (!known) throw Object.assign(new Fail('Load key "' + path_ + '": error in libcrypto', 255), { bare: true });
        io.out(known.pub + " " + known.comment + "\n");
        return 0;
      }
      const pub = known ? known.pub + " " + known.comment : text.trim();
      const type = Object.entries(KINDS).find(([, one]) => one[0] === pub.split(" ")[0]);
      if (!type) throw Object.assign(new Fail(path_ + " is not a key file.", 255), { bare: true });
      io.out(type[1][3] + " " + finger(pub) + " " + (pub.split(" ").slice(2).join(" ") || "no comment") + " (" + type[0].toUpperCase() + ")\n");
      return 0;
    }
    if (opts.has("-p")) {
      const path_ = opts.get("-f") || (yield { ask: "Enter file in which the key is (" + usual + "): " }) || usual;
      const known = (m.world.keys || new Map()).get(read(path_));
      if (known.passphrase && ((yield { ask: "Enter old passphrase: ", secret: true }) || "") !== known.passphrase) throw Object.assign(new Fail("Failed to load key " + path_ + ": incorrect passphrase supplied to decrypt private key", 255), { bare: true });
      io.out("Key has comment '" + known.comment + "'\n");
      const a = opts.has("-N") ? opts.get("-N") : (yield { ask: "Enter new passphrase (empty for no passphrase): ", secret: true }) || "";
      const b = opts.has("-N") ? a : (yield { ask: "Enter same passphrase again: ", secret: true }) || "";
      if (a !== b) throw Object.assign(new Fail("Pass phrases do not match.  Try again.", 255), { bare: true });
      known.passphrase = a;
      io.out("Your identification has been saved with the new passphrase.\n");
      return 0;
    }
    const loud = !opts.has("-q");
    if (loud) io.out("Generating public/private " + kind + " key pair.\n");
    const path_ = opts.get("-f") || (yield { ask: "Enter file in which to save the key (" + usual + "): " }) || usual;
    const dir = files.absolute(sh, path_).split("/").slice(0, -1).join("/") || "/";
    if (!files.has(dir)) {
      if (dir.endsWith("/.ssh")) {
        files.make(sh, dir, "d").mode = 0o700;
        if (loud) io.out("Created directory '" + dir + "'.\n");
      } else throw Object.assign(new Fail('Saving key "' + path_ + '" failed: No such file or directory', 1), { bare: true });
    }
    if (files.has(files.absolute(sh, path_))) {
      io.out(path_ + " already exists.\n");
      if (!/^y/i.test((yield { ask: "Overwrite (y/n)? " }) || "")) return 1;
    }
    let passphrase = opts.get("-N");
    if (passphrase === undefined) {
      for (;;) {
        passphrase = (yield { ask: 'Enter passphrase for "' + path_ + '" (empty for no passphrase): ', secret: true }) || "";
        if (passphrase === ((yield { ask: "Enter same passphrase again: ", secret: true }) || "")) break;
        io.out("Passphrases do not match.  Try again.\n");
      }
    }
    if (passphrase && passphrase.length < 5) throw Object.assign(new Fail('Saving key "' + path_ + '" failed: passphrase is too short (minimum five characters)', 1), { bare: true });
    const comment = opts.has("-C") ? opts.get("-C") : sh.user + "@" + m.hostname;
    const key = newKey(m.world, kind, comment, passphrase);
    files.write(sh, path_, key.secret);
    files.get(sh, path_).mode = 0o600;
    files.write(sh, path_ + ".pub", key.pub);
    files.get(sh, path_ + ".pub").mode = 0o644;
    if (loud) io.out("Your identification has been saved in " + path_ + "\nYour public key has been saved in " + path_ + ".pub\nThe key fingerprint is:\n" + finger(key.pub) + " " + comment + "\nThe key's randomart image is:\n" + art(key.pub, kind.toUpperCase() + " " + KINDS[kind][3]));
    return 0;
  }, { pkg: "openssh" });

  // The agent holds keys that have already been unlocked, for one login.
  add("ssh-agent", function (sh, args, io) {
    const { m } = sh;
    const pid = (m.nextPid += 2);
    m.agents = m.agents || new Map();
    const socket = "/tmp/ssh-" + random64(m.world, 12).replace(/[+/]/g, "x") + "/agent." + (pid - 1);
    m.agents.set(socket, []);
    m.start(sh, "ssh-agent" + (args[0] === "-s" ? " -s" : ""), { pid, daemon: true });
    io.out("SSH_AUTH_SOCK=" + socket + "; export SSH_AUTH_SOCK;\nSSH_AGENT_PID=" + pid + "; export SSH_AGENT_PID;\necho Agent pid " + pid + ";\n");
  }, { pkg: "openssh-clients" });
  const agentOf = (sh) => (sh.m.agents || new Map()).get(sh.vars.get("SSH_AUTH_SOCK"));
  add("ssh-add", function* (sh, args, io) {
    const opts = options(args, "-t -d");
    const agent = agentOf(sh);
    if (!agent) {
      io.err("Could not open a connection to your authentication agent.\n");
      return 2;
    }
    if (opts.has("-l")) {
      if (!agent.length) {
        io.out("The agent has no identities.\n");
        return 1;
      }
      io.out(agent.map((key) => KINDS[key.kind][3] + " " + finger(key.pub) + " " + key.comment + " (" + key.kind.toUpperCase() + ")\n").join(""));
      return 0;
    }
    if (opts.has("-D")) {
      agent.length = 0;
      io.out("All identities removed.\n");
      return 0;
    }
    const home = sh.vars.get("HOME") + "/.ssh/";
    for (const path_ of opts.rest.length ? opts.rest : ["id_rsa", "id_ecdsa", "id_ed25519"].map((name) => home + name).filter((one) => sh.files.has(one))) {
      let key;
      try {
        key = (sh.world.keys || new Map()).get(sh.files.read(sh, path_));
      } catch (error) {
        io.err(path_ + ": " + error.message + "\n");
        return 1;
      }
      if (!key) {
        io.err('Error loading key "' + path_ + '": error in libcrypto\n');
        return 1;
      }
      if (key.passphrase) {
        let said = yield { ask: "Enter passphrase for " + path_ + ": ", secret: true };
        while (said && said !== key.passphrase) said = yield { ask: "Bad passphrase, try again for " + path_ + ": ", secret: true };
        if (!said) return 1;
      }
      if (!agent.includes(key)) agent.push(key);
      io.out("Identity added: " + path_ + " (" + key.comment + ")\n");
    }
    return 0;
  }, { pkg: "openssh-clients" });

  // ---------------------------------------------------------------- sshd's settings

  const SSHD = ["acceptenv", "addressfamily", "allowagentforwarding", "allowgroups", "allowtcpforwarding", "allowusers", "authenticationmethods", "authorizedkeyscommand", "authorizedkeyscommanduser", "authorizedkeysfile", "banner", "challengeresponseauthentication", "chrootdirectory", "ciphers", "clientalivecountmax", "clientaliveinterval", "compression", "denygroups", "denyusers", "forcecommand", "gatewayports", "gssapiauthentication", "gssapicleanupcredentials", "gssapikeyexchange", "hostkey", "hostbasedauthentication", "ignorerhosts", "ignoreuserknownhosts", "kbdinteractiveauthentication", "kerberosauthentication", "kexalgorithms", "listenaddress", "logingracetime", "loglevel", "macs", "maxauthtries", "maxsessions", "maxstartups", "passwordauthentication", "permitemptypasswords", "permitrootlogin", "permittty", "permittunnel", "permituserenvironment", "pidfile", "port", "printlastlog", "printmotd", "pubkeyauthentication", "strictmodes", "subsystem", "syslogfacility", "tcpkeepalive", "usedns", "usepam", "versionaddendum", "x11displayoffset", "x11forwarding", "x11uselocalhost"];

  // Reads the settings as sshd does: for each one, the first value found is used. Gives { set, ports, bad }.
  function sshdConf(m) {
    const set = {};
    const ports = [];
    const lists = {};
    const bad = [];
    const visit = (file) => {
      let match = false;
      lines(m.files.text(file)).forEach((line, i) => {
        const [, word, value = ""] = /^\s*([A-Za-z]+)(?:\s+|\s*=\s*)(.*?)\s*$/.exec(line.replace(/(^|\s)#.*$/, "")) || [];
        if (!word) return;
        const key = word.toLowerCase();
        if (key === "match") {
          match = value.toLowerCase() !== "all";
          return;
        }
        if (match) return;
        if (key === "include") {
          for (const glob of value.split(/\s+/)) {
            const dir = glob.split("/").slice(0, -1).join("/");
            if (dir.startsWith("/etc/ssh") && m.files.has(dir, "d")) for (const name of [...m.files.get(ROOT, dir).kids.keys()].filter((one) => RHEL.glob(glob.split("/").pop()).test(one)).sort()) visit(dir + "/" + name);
          }
          return;
        }
        if (!SSHD.includes(key)) {
          bad.push(file + ": line " + (i + 1) + ": Bad configuration option: " + word);
          return;
        }
        const yes = { permitrootlogin: /^(?:yes|no|prohibit-password|without-password|forced-commands-only)$/, passwordauthentication: /^(?:yes|no)$/, pubkeyauthentication: /^(?:yes|no)$/, x11forwarding: /^(?:yes|no)$/, usepam: /^(?:yes|no)$/ }[key];
        if (yes && !yes.test(value)) {
          bad.push(file + " line " + (i + 1) + ': unsupported option "' + value + '".');
          return;
        }
        if (key === "port") {
          if (!/^\d+$/.test(value)) bad.push(file + " line " + (i + 1) + ": Badly formatted port number.");
          else ports.push(Number(value));
        } else if (/^(?:allow|deny)(?:users|groups)$/.test(key)) lists[key] = [...(lists[key] || []), ...value.split(/\s+/)];
        else if (!(key in set)) set[key] = value;
      });
    };
    visit("/etc/ssh/sshd_config");
    return { set: { permitrootlogin: "prohibit-password", passwordauthentication: "yes", pubkeyauthentication: "yes", ...set }, ports: ports.length ? ports : [22], lists, bad };
  }

  function sshdListen(m) {
    const { ports } = m.sshd;
    const said = [];
    for (const [port, who] of [...m.listening]) if (who === "sshd") m.listening.delete(port);
    for (const port of ports) {
      if (m.listening.has(port)) said.push("error: Bind to port " + port + " on 0.0.0.0 failed: Address already in use.", "error: Bind to port " + port + " on :: failed: Address already in use.");
      else if (!RHEL.mayBind(m, "sshd_t", port)) said.push("error: Bind to port " + port + " on 0.0.0.0 failed: Permission denied.", "error: Bind to port " + port + " on :: failed: Permission denied.");
      else m.listening.set(port, "sshd");
    }
    return { said, open: ports.filter((port) => m.listening.get(port) === "sshd") };
  }
  daemon("sshd", {
    start(m) {
      const conf = sshdConf(m);
      if (conf.bad.length) return [...conf.bad, ...(conf.bad.some((line) => line.includes("Bad configuration")) ? ["/etc/ssh/sshd_config: terminating, " + conf.bad.length + " bad configuration options"] : [])];
      hostKeys(m);
      m.sshd = conf;
      const { said, open } = sshdListen(m);
      if (!open.length) return [...said, "fatal: Cannot bind any address."];
      for (const line of said) m.log("sshd", line, { level: 3 });
      return "";
    },
    says: (m) => [...m.listening].filter(([, who]) => who === "sshd").flatMap(([port]) => ["Server listening on 0.0.0.0 port " + port + ".", "Server listening on :: port " + port + "."]),
    stop(m) { for (const [port, who] of [...m.listening]) if (who === "sshd") m.listening.delete(port); },
    reload(m) {
      const conf = sshdConf(m);
      if (conf.bad.length) return;
      m.sshd = conf;
      sshdListen(m);
    },
  });
  function hostKeys(m) {
    if (m.files.has("/etc/ssh/ssh_host_ed25519_key")) return;
    for (const kind of ["rsa", "ecdsa", "ed25519"]) {
      const key = newKey(m.world, kind, "");
      m.files.put("/etc/ssh/ssh_host_" + kind + "_key", key.secret, { mode: 0o600 });
      m.files.put("/etc/ssh/ssh_host_" + kind + "_key.pub", key.pub.replace(/ \n/, "\n"));
    }
  }
  add("sshd", function (sh, args, io) {
    if (sh.uid) throw new Fail("no hostkeys available -- exiting.");
    const conf = sshdConf(sh.m);
    if (conf.bad.length) {
      io.err(conf.bad.map((line) => line + "\n").join("") + (conf.bad.some((line) => line.includes("Bad configuration")) ? "/etc/ssh/sshd_config: terminating, " + conf.bad.length + " bad configuration options\n" : ""));
      return 255;
    }
    if (args[0] === "-T") io.out(conf.ports.map((port) => "port " + port + "\n").join("") + Object.entries(conf.set).map(([name, value]) => name + " " + value.replace("prohibit-password", "without-password") + "\n").join("") + Object.entries(conf.lists).flatMap(([name, all]) => all.map((one) => name + " " + one + "\n")).join(""));
    else if (args[0] !== "-t") io.err("sshd re-exec requires execution with an absolute path\n");
    return 0;
  }, { pkg: "openssh-server", where: "/usr/sbin" });

  // ---------------------------------------------------------------- Logging in over ssh

  // The settings in ~/.ssh/config that apply to a host.
  function clientConf(sh, host) {
    const set = {};
    for (const path_ of [sh.vars.get("HOME") + "/.ssh/config", "/etc/ssh/ssh_config"]) {
      let on = true;
      for (const line of lines(sh.m.files.text(path_))) {
        const [, word, value] = /^\s*([A-Za-z]+)(?:\s+|\s*=\s*)(.*?)\s*$/.exec(line) || [];
        if (!word || /^\s*#/.test(line)) continue;
        if (word.toLowerCase() === "host") on = value.split(/\s+/).some((one) => RHEL.glob(one).test(host));
        else if (on && word.toLowerCase() !== "include" && !(word.toLowerCase() in set)) set[word.toLowerCase()] = value.replace(/^"|"$/g, "");
      }
    }
    return set;
  }

  const sshFail = (text) => Object.assign(new Fail(text, 255), { bare: true });

  // Gets as far as being logged in. Gives { m, user, from, shell }, or throws what ssh would say.
  function* login(sh, spec, io, { port, keys = [], as = "", set = {}, quiet = false } = {}) {
    const { m } = sh;
    const [, name, host] = /^(?:ssh:\/\/)?(?:([^@]+)@)?(.+?)$/.exec(spec) || [];
    const conf = { ...clientConf(sh, host), ...set };
    const real = conf.hostname || host;
    const user = as || name || conf.user || sh.user;
    const number = Number(port || conf.port || 22);
    const found = connect(m, real, { port: number });
    if (found.why === "noname") throw sshFail("ssh: Could not resolve hostname " + real + ": Name or service not known");
    if (found.why || !found.machine) throw sshFail("ssh: connect to host " + real + " port " + number + ": " + WHY[found.why || "refused"]);
    const target = found.machine;
    if (target.listening.get(number) !== "sshd") throw sshFail("kex_exchange_identification: Connection closed by remote host\nConnection closed by " + found.address + " port " + number);

    // Is it the server it was last time?
    const home = sh.vars.get("HOME");
    const label = number === 22 ? real : "[" + real + "]:" + number;
    const knownPath = home + "/.ssh/known_hosts";
    const pub = target.files.text("/etc/ssh/ssh_host_ed25519_key.pub").trim();
    const known = lines(m.files.text(knownPath) + m.files.text("/etc/ssh/ssh_known_hosts")).filter((line) => line.split(" ")[0].split(",").includes(label));
    const strict = (conf.stricthostkeychecking || "ask").toLowerCase();
    if (known.length && !known.some((line) => pub === line.split(" ").slice(1, 3).join(" "))) {
      io.err("@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\n@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\nIT IS POSSIBLE THAT SOMEONE IS DOING SOMETHING NASTY!\nSomeone could be eavesdropping on you right now (man-in-the-middle attack)!\nIt is also possible that a host key has just been changed.\nThe fingerprint for the ED25519 key sent by the remote host is\n" + finger(pub) + ".\nPlease contact your system administrator.\nAdd correct host key in " + knownPath + " to get rid of this message.\nOffending ED25519 key in " + knownPath + ":" + (lines(m.files.text(knownPath)).findIndex((line) => line === known[0]) + 1) + "\nHost key for " + label + " has changed and you have requested strict checking.\n");
      throw sshFail("Host key verification failed.");
    }
    if (!known.length && strict !== "no" && strict !== "off") {
      if (strict === "yes") throw sshFail("No ED25519 host key is known for " + label + " and you have requested strict checking.\nHost key verification failed.");
      if (strict !== "accept-new") {
        if (sh.quiet || io.quiet) throw sshFail("Host key verification failed.");
        io.err("The authenticity of host '" + label + " (" + found.address + ")' can't be established.\nED25519 key fingerprint is " + finger(pub) + ".\nThis key is not known by any other names.\n");
        let said = ((yield { ask: "Are you sure you want to continue connecting (yes/no/[fingerprint])? " }) || "no").trim();
        while (!/^(?:yes|no)$/i.test(said) && said !== finger(pub)) said = ((yield { ask: "Please type 'yes', 'no' or the fingerprint: " }) || "no").trim();
        if (/^no$/i.test(said)) throw sshFail("Host key verification failed.");
      }
    }
    if (!known.length && conf.userknownhostsfile !== "/dev/null") {
      if (!m.files.has(home + "/.ssh")) sh.files.make(sh, home + "/.ssh", "d").mode = 0o700;
      const add_ = ["ed25519", "rsa", "ecdsa"].map((kind) => label + " " + target.files.text("/etc/ssh/ssh_host_" + kind + "_key.pub")).join("");
      sh.files.write(sh, knownPath, (m.files.text(knownPath)) + add_);
      sh.files.get(sh, knownPath).mode = 0o600;
      if (!quiet) io.err("Warning: Permanently added '" + label + "' (ED25519) to the list of known hosts.\n");
    }

    // Who is it?
    const account = target.user(user);
    const { set: rules, lists } = target.sshd;
    const groups = account ? target.groupsOf(account).map((gid) => target.groupName(gid)) : [];
    const barred = (lists.allowusers && !lists.allowusers.some((one) => RHEL.glob(one.split("@")[0]).test(user))) || (lists.denyusers && lists.denyusers.some((one) => RHEL.glob(one.split("@")[0]).test(user))) || (lists.allowgroups && !lists.allowgroups.some((one) => groups.includes(one))) || (lists.denygroups && lists.denygroups.some((one) => groups.includes(one))) || (user === "root" && rules.permitrootlogin === "no");
    const methods = [...(rules.pubkeyauthentication === "yes" ? ["publickey"] : []), "gssapi-keyex", "gssapi-with-mic", ...(rules.passwordauthentication === "yes" ? ["password"] : [])];
    const done = (how) => {
      // A good key or password is no use once the account has run out.
      const [, , , , , , , expires] = (lines(target.files.text("/etc/shadow")).find((line) => line.startsWith(user + ":")) || "").split(":");
      if (expires && Number(expires) <= Math.floor(m.world.now / 86400000)) {
        target.log("sshd-session", "pam_unix(sshd:account): account " + user + " has expired (account expired)", { unit: "sshd.service" });
        target.log("sshd-session", "fatal: Access denied for user " + user + " by PAM account configuration [preauth]", { unit: "sshd.service" });
        io.err("Your account has expired; please contact your system administrator.\n");
        throw sshFail("Connection closed by " + found.address + " port " + number);
      }
      target.log("sshd-session", "Accepted " + how + " for " + user + " from " + found.from + " port 50" + (100 + Math.floor(m.world.random() * 800)) + " ssh2", { unit: "sshd.service" });
      return { m: target, user: account, from: found.from, host: real };
    };
    const lost = () => sshFail(user + "@" + real + ": Permission denied (" + methods.join(",") + ").");
    const path_ = account && account.home + "/.ssh/authorized_keys";
    const listed = account && target.files.has(path_) ? target.files.get(ROOT, path_) : null;
    // sshd ignores the file if others could have changed it.
    const safe = listed && [account.home, account.home + "/.ssh", path_].every((one) => { const node = target.files.get(ROOT, one); return !(node.mode & 0o022) && (node.uid === account.uid || node.uid === 0); }) && RHEL.mayRead(target, "sshd_t", listed, path_);
    const accepted = (key) => safe && !barred && rules.pubkeyauthentication === "yes" && lines(listed.data).some((line) => line.includes(key.pub.split(" ")[1]));
    if (rules.pubkeyauthentication === "yes" && conf.pubkeyauthentication !== "no") {
      for (const key of agentOf(sh) || []) if (accepted(key)) return done("publickey");
      const mine = [...keys, ...(conf.identityfile ? [conf.identityfile.replace(/^~/, home)] : []), ...(keys.length && conf.identitiesonly === "yes" ? [] : ["id_rsa", "id_ecdsa", "id_ed25519"].map((one) => home + "/.ssh/" + one))];
      for (const file of mine) {
        if (!sh.files.has(sh.files.absolute(sh, file))) {
          if (keys.includes(file)) io.err("Warning: Identity file " + file + " not accessible: No such file or directory.\n");
          continue;
        }
        let key;
        try {
          key = (m.world.keys || new Map()).get(sh.files.read(sh, file));
        } catch (error) {
          io.err('Load key "' + file + '": ' + error.message + "\n");
          continue;
        }
        if (!key || !accepted(key)) continue;
        const { mode, uid } = sh.files.get(sh, file);
        if (mode & 0o077 && uid === sh.uid) {
          io.err("@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n@         WARNING: UNPROTECTED PRIVATE KEY FILE!          @\n@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\nPermissions " + (mode & 0o7777).toString(8).padStart(4, "0") + " for '" + file + "' are too open.\nIt is required that your private key files are NOT accessible by others.\nThis private key will be ignored.\nLoad key \"" + file + '": bad permissions\n');
          continue;
        }
        if (key.passphrase) {
          let good = false;
          for (let i = 0; i < 3 && !good; i += 1) {
            const said = sh.quiet || io.quiet ? null : yield { ask: "Enter passphrase for key '" + file + "': ", secret: true };
            if (!said) break;
            good = said === key.passphrase;
          }
          if (!good) continue;
        }
        return done("publickey");
      }
    }
    if (rules.passwordauthentication !== "yes" || conf.passwordauthentication === "no" || conf.batchmode === "yes" || sh.quiet || io.quiet) throw lost();
    for (let i = 0; i < 3; i += 1) {
      const said = yield { ask: user + "@" + real + "'s password: ", secret: true };
      if (said === null) throw lost();
      const right = account && !barred && (user !== "root" || rules.permitrootlogin === "yes") && target.checkPassword(user, said) === "ok";
      if (right) return done("password");
      target.log("sshd-session", "Failed password for " + (account ? "" : "invalid user ") + user + " from " + found.from + " port 50" + (100 + i) + " ssh2", { unit: "sshd.service" });
      if (i < 2) io.err("Permission denied, please try again.\n");
    }
    throw lost();
  }

  const sshOptions = (args, takes) => {
    const opts = options(args, takes, { stop: true });
    const set = {};
    for (const one of opts.all["-o"] || []) {
      const [, name, value] = /^\s*(\w+)(?:\s*=\s*|\s+)(.*)$/.exec(one) || [];
      if (name) set[name.toLowerCase()] = value;
    }
    return { opts, set, port: set.port, keys: (opts.all["-i"] || []) };
  };

  add("ssh", function* (sh, args, io) {
    const { opts, set, port, keys } = sshOptions(args, "-p -i -l -o -F -J -L -R -D -E -b -c -e -m -w -W");
    const [to, ...command] = opts.rest;
    if (!to) {
      io.err("usage: ssh [-46AaCfGgKkMNnqsTtVvXxYy] [-B bind_interface] [-b bind_address]\n           [-c cipher_spec] [-D [bind_address:]port] [-E log_file]\n           [-e escape_char] [-F configfile] [-I pkcs11] [-i identity_file]\n           [-J destination] [-L address] [-l login_name] [-m mac_spec]\n           [-O ctl_cmd] [-o option] [-P tag] [-p port] [-R address]\n           [-S ctl_path] [-W host:port] [-w local_tun[:remote_tun]]\n           destination [command [argument ...]]\n       ssh [-Q query_option]\n");
      return 255;
    }
    // Options may also come after the host.
    while (/^-/.test(command[0] || "")) {
      const flag = command.shift();
      if (flag === "-p" || flag === "-l" || flag === "-i") opts.values[flag] = command.shift();
    }
    const there = yield* login(sh, to, io, { port: opts.get("-p") || port, keys: opts.has("-i") ? [opts.get("-i")] : keys, as: opts.get("-l"), set, quiet: opts.has("-q") });
    const { m: target, user } = there;
    const last = target.lastLogin || (target.lastLogin = new Map());
    if (command.length) {
      const status = yield* RHEL.session(target, user, { login: true, io, command: command.join(" ") });
      return status;
    }
    if (target.files.has("/run/nologin") && user.uid) throw sshFail("System is going down. Unprivileged users are not permitted to log in anymore. For technical details, see pam_nologin(8).\n\nConnection closed by " + there.host + " port 22");
    const motd = target.files.text("/etc/motd");
    if (motd) io.out(motd);
    if (last.has(user.name)) io.out("Last login: " + date(last.get(user.name).time, "%a %b %e %T %Y", target) + " from " + last.get(user.name).from + "\n");
    last.set(user.name, { time: target.world.now, from: there.from });
    let status;
    try {
      status = yield* RHEL.session(target, user, { login: true, io });
    } catch (error) {
      // Restarting the server at the other end drops the connection, and comes back here.
      if (!(error instanceof RHEL.Halt) || error.machine !== target || target === sh.m) throw error;
      yield* RHEL.restart(error, io, { away: true });
      io.err("Connection to " + there.host + " closed by remote host.\n");
      status = 255;
    }
    io.err("Connection to " + there.host + " closed.\n");
    return status;
  }, { pkg: "openssh-clients" });

  add("ssh-copy-id", function* (sh, args, io) {
    const { opts, set, port } = sshOptions(args, "-i -p -o -F -t");
    const [to] = opts.rest;
    const say = (text) => io.err("/usr/bin/ssh-copy-id: " + text + "\n");
    if (!to) {
      io.err("Usage: /usr/bin/ssh-copy-id [-h|-?|-f|-n|-s|-x] [-i [identity_file]] [-t target_path] [-F ssh_config] [[-o ssh_option] ...] [-p port] [user@]hostname\n");
      return 1;
    }
    const home = sh.vars.get("HOME") + "/.ssh/";
    const given = opts.get("-i");
    const file = given ? (given.endsWith(".pub") ? given : given + ".pub") : ["id_ed25519", "id_rsa", "id_ecdsa"].map((name) => home + name + ".pub").find((one) => sh.files.has(one));
    if (!file) {
      say("ERROR: No identities found");
      return 1;
    }
    if (!sh.exists(file)) {
      say("ERROR: failed to open ID file '" + file + "': No such file or directory");
      return 1;
    }
    const pub = sh.files.read(sh, file).trim();
    say('INFO: Source of key(s) to be installed: "' + file + '"');
    say("INFO: attempting to log in with the new key(s), to filter out any that are already installed");
    const quiet = { out: () => {}, err: () => {}, in: "", quiet: true };
    const [, name, host] = /^(?:([^@]+)@)?(.+)$/.exec(to);
    const first = connect(sh.m, clientConf(sh, host).hostname || host, { port: Number(opts.get("-p") || port || 22) });
    if (first.why) {
      say("ERROR: ssh: " + (first.why === "noname" ? "Could not resolve hostname " + host + ": Name or service not known" : "connect to host " + host + " port " + (opts.get("-p") || 22) + ": " + WHY[first.why]));
      return 1;
    }
    let already = false;
    try {
      // The first attempt asks about the server, but never for a password.
      const step = login(sh, to, { ...io, quiet: false }, { port: opts.get("-p") || port, keys: [file.replace(/\.pub$/, "")], set: { ...set, passwordauthentication: "no", identitiesonly: "yes" } });
      let next = step.next();
      while (!next.done) next = step.next(yield next.value);
      already = lines(next.value.m.files.text(next.value.user.home + "/.ssh/authorized_keys")).some((line) => line.includes(pub.split(" ")[1]));
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      if (/verification failed/.test(error.message)) {
        say("ERROR: " + error.message);
        return 1;
      }
    }
    void quiet;
    void name;
    if (already && !opts.has("-f")) {
      io.err("\n");
      say("WARNING: All keys were skipped because they already exist on the remote system.\n\t\t(if you think this is a mistake, you may want to use -f option)\n");
      return 0;
    }
    say("INFO: 1 key(s) remain to be installed -- if you are prompted now it is to install the new keys");
    const there = yield* login(sh, to, io, { port: opts.get("-p") || port, set });
    const who = new Shell(there.m, there.user, { login: true });
    const dir = there.user.home + "/.ssh";
    if (!there.m.files.has(dir)) there.m.files.make(who, dir, "d").mode = 0o700;
    const fresh = !there.m.files.has(dir + "/authorized_keys");
    const before = there.m.files.text(dir + "/authorized_keys");
    there.m.files.write(who, dir + "/authorized_keys", before + (before && !before.endsWith("\n") ? "\n" : "") + pub + "\n");
    if (fresh) there.m.files.get(who, dir + "/authorized_keys").mode = 0o600;
    io.out("\nNumber of key(s) added: 1\n\nNow try logging into the machine, with: \"ssh " + (opts.get("-p") ? "-p " + opts.get("-p") + " " : "") + (given ? "-i " + given.replace(/\.pub$/, "") + " " : "") + "'" + to + "'\"\nand check to make sure that only the key(s) you wanted were added.\n\n");
    return 0;
  }, { pkg: "openssh-clients" });

  // ---------------------------------------------------------------- Copying between servers

  // "kim@serverb:/tmp/x" as its parts, or nothing for a path on this server.
  const remote = (text) => {
    const [, who, where] = /^((?:[^@/:]+@)?(?:\[[^\]]+\]|[^/:@[\]]+)):(.*)$/.exec(text) || [];
    return who ? { who: who.replace(/[[\]]/g, ""), path: where } : null;
  };
  // The shell to use files with, here or there.
  function* side(sh, spec, io, how, cache) {
    if (!spec) return sh;
    if (cache.has(spec.who)) return cache.get(spec.who);
    const there = yield* login(sh, spec.who, io, how);
    if (/nologin$|\/false$/.test(there.user.shell)) throw sshFail("This account is currently not available.");
    const shell = new Shell(there.m, there.user, { login: true });
    shell.there = there;
    cache.set(spec.who, shell);
    return shell;
  }
  const size = (node) => node.bulk || (node.data || "").length;

  // Copies a file or a directory from one shell's files to another's. `seen(path, node)` hears about each.
  function carry(from, source, to, target, { recursive, keep, seen = () => {}, links = false }) {
    const node = from.files.get(from, source, !links);
    if (node.type === "l") {
      if (to.files.has(to.files.absolute(to, target))) to.files.remove(to, target);
      to.files.make(to, target, "l", { target: node.target });
      seen(target, node);
      return;
    }
    if (node.type === "d") {
      if (!recursive) throw new Fail("not a regular file");
      if (!to.exists(target)) to.files.make(to, target, "d").mode = node.mode & 0o7777 & ~(keep ? 0 : to.umask);
      seen(target, node, true);
      if (!from.files.may(from, node, 5)) throw new Fail("Permission denied");
      for (const name of [...node.kids.keys()].sort(RHEL.byName)) carry(from, source.replace(/\/$/, "") + "/" + name, to, target.replace(/\/$/, "") + "/" + name, { recursive, keep, seen, links });
      if (keep) to.files.get(to, target).time = node.time;
      return;
    }
    const data = from.files.read(from, source);
    const fresh = !to.exists(target);
    to.files.write(to, target, data);
    const made = to.files.get(to, target);
    if (node.bulk) made.bulk = node.bulk;
    for (const extra of ["archive", "rpm", "fs"]) if (node[extra]) made[extra] = node[extra];
    if (fresh || keep) made.mode = node.mode & (keep ? 0o7777 : 0o777) & ~(keep ? 0 : to.umask);
    if (keep) made.time = node.time;
    if (keep && !to.uid && keep === "all") Object.assign(made, { uid: node.uid, gid: node.gid });
    seen(target, node);
  }

  const meter = (name, bytes) => name.slice(0, 35).padEnd(35) + " 100% " + (bytes < 10240 ? String(bytes).padStart(4) + " " : (Math.round(bytes / 1024) + "KB").padStart(5)) + "  " + ((bytes / 1024) * 2.1 + 40).toFixed(1).padStart(6) + "KB/s   00:00    \n";

  add("scp", function* (sh, args, io) {
    const { opts, set, port, keys } = sshOptions(args, "-P -i -o -F -l -c -S -J");
    const words = opts.rest.filter((word) => !/^-[rpqvC]+$/.test(word));
    const recursive = opts.has("-r") || opts.rest.some((word) => /^-\w*r/.test(word));
    if (words.length < 2) {
      io.err("usage: scp [-346ABCOpqRrsTv] [-c cipher] [-D sftp_server_path] [-F ssh_config]\n           [-i identity_file] [-J destination] [-l limit] [-o ssh_option]\n           [-P port] [-S program] [-X sftp_option] source ... target\n");
      return 1;
    }
    const how = { port: opts.get("-P") || port, keys, set };
    const cache = new Map();
    const end = words.pop();
    const far = remote(end);
    let status = 0;
    let to;
    const say = (text) => {
      io.err("scp: " + text + "\n");
      status = 1;
    };
    try {
      for (const word of words) {
        const source = remote(word);
        const from = yield* side(sh, source, io, how, cache);
        const path_ = source ? source.path || "." : word;
        if (!source && !from.exists(path_)) {
          say("stat local \"" + path_ + '": No such file or directory');
          continue;
        }
        if (!to) to = yield* side(sh, far, io, how, cache);
        const names_ = source && /[*?[]/.test(path_) ? from.glob ? from.glob(path_) : [path_] : [path_];
        for (const each of names_) {
          if (!from.exists(each)) {
            say(each + ": No such file or directory");
            continue;
          }
          if (from.isDir(each) && !recursive) {
            say(source ? "download \"" + each + '": not a regular file' : 'local "' + each + '" is not a regular file');
            if (!source) io.err("scp: failed to upload file " + each + " to " + (far && far.path ? far.path : ".") + "\n");
            continue;
          }
          const place = far ? far.path || "." : end;
          const target = to.isDir(place) ? place.replace(/\/$/, "") + "/" + each.replace(/\/$/, "").split("/").pop() : place;
          try {
            carry(from, each, to, target, { recursive, keep: opts.has("-p"), seen: (at, node, dir) => { if (!dir && !opts.has("-q") && !io.piped) io.out(meter(at.split("/").pop(), size(node))); } });
          } catch (error) {
            if (!(error instanceof Fail)) throw error;
            if (far) say("dest open \"" + target + '": ' + error.message.replace("No such file or directory", "No such file or directory") + "\nscp: failed to upload file " + each + " to " + place);
            else say((source && /denied/.test(error.message) && !from.files.may(from, from.files.get(ROOT, from.files.absolute(from, each)), 4) ? 'remote open "' + from.files.absolute(from, each) + '": ' : "open local \"" + target + '": ') + error.message);
          }
        }
      }
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err(error.message + "\nscp: Connection closed\n");
      return 255;
    }
    return status;
  }, { pkg: "openssh-clients" });

  add("rsync", function* (sh, args, io) {
    const opts = options(args, "-e --rsh --exclude --chown --chmod --bwlimit");
    const words = [...opts.rest];
    if (words.length < 2) {
      io.err("rsync error: syntax or usage error (code 1) at options.c(2130) [client=3.5.0]\n");
      return 1;
    }
    const shell = opts.get("-e", "--rsh") || "ssh";
    const how = { port: (/-p\s*(\d+)/.exec(shell) || [])[1], keys: [...shell.matchAll(/-i\s*(\S+)/g)].map((hit) => hit[1]) };
    const all = opts.has("-a", "--archive");
    const recursive = all || opts.has("-r");
    const loud = opts.has("-v", "--verbose") || opts.has("-P", "--progress");
    const dry = opts.has("-n", "--dry-run");
    const end = words.pop();
    const far = remote(end);
    const cache = new Map();
    let status = 0;
    let total = 0;
    let sent = 87;
    const said = [];
    let to;
    try {
      to = yield* side(sh, far, io, how, cache);
      const place = far ? far.path || "." : end;
      for (const word of words) {
        const source = remote(word);
        const from = yield* side(sh, source, io, how, cache);
        const path_ = source ? source.path || "." : word;
        if (!from.exists(path_)) {
          io.err('rsync: [sender] link_stat "' + from.files.absolute(from, path_) + '" failed: No such file or directory (2)\n');
          status = 23;
          continue;
        }
        const node = from.files.get(from, path_);
        if (node.type === "d" && !recursive) {
          io.out("skipping directory " + path_.replace(/\/$/, "") + "\n");
          continue;
        }
        // "dir/" means what's in the directory. "dir" means the directory itself.
        const inner = node.type === "d" && path_.endsWith("/");
        const base = path_.replace(/\/$/, "").split("/").pop();
        const top = inner ? place : to.isDir(place) || place.endsWith("/") || node.type === "d" ? place.replace(/\/$/, "") + "/" + base : place;
        const skip = [...(opts.all["--exclude"] || [])].map((one) => RHEL.glob(one.replace(/\/$/, "")));
        const seenHere = new Set();
        const go = (at, target, label) => {
          const one = from.files.get(from, at, !all);
          if (label && skip.some((test) => test.test(label.split("/").pop()))) return;
          seenHere.add(target);
          const exists = to.files.has(to.files.absolute(to, target));
          const old = exists ? to.files.get(to, target, !all) : null;
          if (one.type === "d") {
            if (!exists) {
              if (!dry) {
                const made = to.files.make(to, target, "d");
                if (all) Object.assign(made, { mode: one.mode & 0o7777, time: one.time }, to.uid ? {} : { uid: one.uid, gid: one.gid });
              }
              if (!label) said.push("created directory " + (far ? place : place));
            }
            if (!exists || (all && old.time !== one.time)) said.push((label || ".") + "/");
            for (const name of [...one.kids.keys()].sort((a, b) => Boolean(one.kids.get(a).kids) - Boolean(one.kids.get(b).kids) || (a < b ? -1 : 1))) go(at.replace(/\/$/, "") + "/" + name, target.replace(/\/$/, "") + "/" + name, (label ? label + "/" : "") + name);
            if (all && !dry && to.files.has(to.files.absolute(to, target))) to.files.get(to, target).time = one.time;
            return;
          }
          total += size(one);
          if (old && old.type === one.type && size(old) === size(one) && (old.time === one.time || opts.has("--size-only") || (opts.has("-c", "--checksum") && old.data === one.data))) return;
          said.push(label);
          sent += size(one) + 60;
          if (!dry) carry(from, at, to, target, { recursive: true, keep: all ? "all" : false, links: all });
        };
        go(path_, top, inner ? "" : base);
        if (opts.has("--delete") && node.type === "d" && to.exists(top)) {
          const drop = [];
          to.files.walk(to, to.files.absolute(to, top), (at) => { if (at !== to.files.absolute(to, top)) drop.push(at); });
          const kept = new Set([...seenHere].map((one) => to.files.absolute(to, one)));
          for (const at of drop.reverse()) if (!kept.has(at)) {
            said.unshift("deleting " + at.slice(to.files.absolute(to, top).length + 1));
            if (!dry) to.files.remove(to, at);
          }
        }
      }
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      if (error.bare) {
        io.err(error.message + "\nrsync: connection unexpectedly closed (0 bytes received so far) [" + (far ? "sender" : "Receiver") + "]\nrsync error: unexplained error (code 255) at io.c(285) [" + (far ? "sender" : "Receiver") + "=3.5.0]\n");
        return 255;
      }
      io.err("rsync: [Receiver] mkstemp failed: " + error.message + " (13)\n");
      status = 23;
    }
    if (loud) {
      const got = 25 + said.length * 19;
      io.out((far ? "sending" : cache.size ? "receiving" : "sending") + " incremental file list\n" + said.map((line) => line + "\n").join("") + "\nsent " + sent.toLocaleString("en-US") + " bytes  received " + got + " bytes  " + ((sent + got) * 2 / 1).toLocaleString("en-US", { minimumFractionDigits: 2 }) + " bytes/sec\ntotal size is " + total.toLocaleString("en-US") + "  speedup is " + (total / (sent + got)).toFixed(2) + (dry ? " (DRY RUN)" : "") + "\n");
    }
    if (status) io.err("rsync error: some files/attrs were not transferred (see previous errors) (code 23) at main.c(1394) [sender=3.5.0]\n");
    return status;
  }, { pkg: "rsync" });

  add("sftp", function* (sh, args, io) {
    const { opts, set, port, keys } = sshOptions(args, "-P -i -o -b");
    const spec = remote(opts.rest[0] || "") || { who: opts.rest[0], path: "" };
    if (!spec.who) {
      io.err("usage: sftp [-46AaCfNpqrv] [-B buffer_size] [-b batchfile] [-c cipher]\n          [-D sftp_server_command] [-F ssh_config] [-i identity_file]\n          [-J destination] [-l limit] [-o ssh_option] [-P port]\n          [-R num_requests] [-S program] [-s subsystem | sftp_server]\n          [-X sftp_option] destination\n");
      return 1;
    }
    let far;
    try {
      far = yield* side(sh, spec, io, { port: opts.get("-P") || port, keys, set }, new Map());
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err(error.message + "\nConnection closed\n");
      return 255;
    }
    io.out("Connected to " + spec.who.split("@").pop() + ".\n");
    if (spec.path) far.cwd = far.files.absolute(far, spec.path);
    for (;;) {
      const line = yield { ask: "sftp> " };
      if (line === null) return 0;
      const [verb = "", ...words] = line.trim().split(/\s+/);
      const flags = words.filter((word) => word[0] === "-").join("");
      const [a, b] = words.filter((word) => word[0] !== "-");
      try {
        if (/^(?:bye|exit|quit)$/.test(verb)) return 0;
        if (verb === "pwd") io.out("Remote working directory: " + far.cwd + "\n");
        else if (verb === "lpwd") io.out("Local working directory: " + sh.cwd + "\n");
        else if (verb === "cd" || verb === "lcd") {
          const who = verb === "cd" ? far : sh;
          const to = who.files.absolute(who, a || who.vars.get("HOME"));
          if (!who.isDir(to)) throw new Fail(verb === "cd" ? 'stat remote "' + to + '": No such file or directory' : "Couldn't change local directory to \"" + a + '": No such file or directory');
          who.cwd = to;
        } else if (verb === "ls" || verb === "lls") {
          const who = verb === "ls" ? far : sh;
          if (!who.exists(a || ".")) throw new Fail("Can't ls: \"" + who.files.absolute(who, a) + '" not found');
          yield* who.call(["ls", ...(flags ? [flags] : []), ...(a ? [a] : [])], io);
        } else if (verb === "mkdir") far.files.make(far, a, "d");
        else if (verb === "rm") far.files.remove(far, a);
        else if (verb === "put" || verb === "get") {
          const [from, to] = verb === "put" ? [sh, far] : [far, sh];
          if (!a) throw new Fail("You must specify at least one path after a " + verb + " command.");
          if (!from.exists(a)) throw new Fail(verb === "put" ? "stat " + a + ": No such file or directory" : 'File "' + from.files.absolute(from, a) + '" not found.');
          const target = b ? (to.isDir(b) ? b.replace(/\/$/, "") + "/" + a.split("/").pop() : b) : a.split("/").pop();
          io.out((verb === "put" ? "Uploading " : "Fetching ") + (verb === "put" ? a : from.files.absolute(from, a)) + " to " + (verb === "put" ? to.files.absolute(to, target) : target) + "\n");
          carry(from, a, to, target, { recursive: /r/i.test(flags), keep: /p/i.test(flags), seen: (at, node, dir) => { if (!dir) io.out(meter(at.split("/").pop(), size(node))); } });
        } else if (verb === "help" || verb === "?") io.out("Available commands:\nbye                                Quit sftp\ncd path                            Change remote directory to 'path'\nget [-afpR] remote [local]         Download file\nlcd path                           Change local directory to 'path'\nls [-1afhlnrSt] [path]             Display remote directory listing\nmkdir path                         Create remote directory\nput [-afpR] local [remote]         Upload file\npwd                                Display remote working directory\nrm path                            Delete remote file\n");
        else if (verb) io.err("Invalid command.\n");
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        io.err(error.message + "\n");
      }
    }
  }, { pkg: "openssh-clients" });

  // ---------------------------------------------------------------- Web pages

  // How a server answers for a page: { status, body, type }.
  function serve(target, port, path_, from) {
    const who = target.listening.get(port);
    const refuse = (status, name, text) => ({ status, name, type: "text/html; charset=iso-8859-1", body: '<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML 2.0//EN">\n<html><head>\n<title>' + status + " " + name + "</title>\n</head><body>\n<h1>" + name + "</h1>\n<p>" + text + "</p>\n</body></html>\n" });
    const forbidden = () => refuse(403, "Forbidden", "You don't have permission to access this resource.");
    const missing = () => refuse(404, "Not Found", "The requested URL was not found on this server.");
    const apache = who === "httpd";
    const conf = apache ? RHEL.httpdConf(target) : { dir: (/^\s*root\s+(\S+);/m.exec(target.files.text("/etc/nginx/nginx.conf")) || [])[1] || "/usr/share/nginx/html", granted: ["/"] };
    const user = target.user(apache ? "apache" : "nginx") || { uid: 48, gid: 48 };
    const me = { uid: user.uid, gid: user.gid, groups: target.groupsOf ? target.groupsOf(user) : [], cwd: "/" };
    const log = (text) => { if (apache) target.files.get(ROOT, "/var/log/httpd/error_log").data += "[" + date(target.world.now, "%a %b %d %T.000000 %Y", target) + "] [core:error] [pid 1207:tid 1207] " + text + "\n"; };
    const decide = () => {
      const [, name = "", rest = ""] = /^\/~([^/]+)(.*)$/.exec(path_) || [];
      const home = name && target.user(name);
      const page = decodeURIComponent((home ? rest || "/" : path_).split(/[?#]/)[0]);
      const base = home ? home.home + "/public_html" : (conf.sites && conf.sites.get(port)) || conf.dir;
      if (home && /UserDir\s+disabled/i.test(target.files.text("/etc/httpd/conf.d/userdir.conf", "UserDir disabled").replace(/^\s*#.*$/gm, ""))) return missing();
      let at = (base + page).replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
      if (!home && !conf.granted.some((dir) => at === dir || at.startsWith(dir === "/" ? "/" : dir + "/"))) {
        log("[client " + from + ":41022] AH01630: client denied by server configuration: " + at);
        return forbidden();
      }
      const steps = at.split("/").filter(Boolean);
      for (let i = 0; i <= steps.length; i += 1) {
        const here = "/" + steps.slice(0, i).join("/");
        let node;
        try {
          node = target.files.get(me, here);
        } catch (error) {
          if (/denied/.test(error.message)) {
            log("(13)Permission denied: [client " + from + ":41022] AH00035: access to " + page + " denied (filesystem path '" + here + "') because search permissions are missing on a component of the path");
            return forbidden();
          }
          return missing();
        }
        if (!RHEL.mayRead(target, "httpd_t", node, here)) {
          log("(13)Permission denied: [client " + from + ":41022] AH00035: access to " + page + " denied (filesystem path '" + here + "') because search permissions are missing on a component of the path");
          return forbidden();
        }
      }
      let node = target.files.get(me, at);
      if (node.type === "d") {
        if (target.files.has(at + "/index.html")) {
          at += "/index.html";
          node = target.files.get(ROOT, at);
          if (!RHEL.mayRead(target, "httpd_t", node, at)) return forbidden();
        } else if (apache && page === "/" && target.files.has("/etc/httpd/conf.d/welcome.conf")) return { status: 403, name: "Forbidden", type: "text/html; charset=UTF-8", body: "<!DOCTYPE html PUBLIC \"-//W3C//DTD XHTML 1.1//EN\" \"http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd\">\n<html>\n<head><title>Test Page for the HTTP Server on Red Hat Enterprise Linux</title></head>\n<body><h1>Red Hat Enterprise Linux <strong>Test Page</strong></h1></body>\n</html>\n" };
        else {
          log("[client " + from + ":41022] AH01276: Cannot serve directory " + at + "/: No matching DirectoryIndex (index.html) found, and server-generated directory index forbidden by Options directive");
          return forbidden();
        }
      }
      if (!target.files.may(me, node, 4)) {
        log("(13)Permission denied: [client " + from + ":41022] AH00132: file permissions deny server access: " + at);
        return forbidden();
      }
      return { status: 200, name: "OK", type: /\.html?$/.test(at) ? "text/html; charset=UTF-8" : /\.(?:txt|conf|repo|sh|j2)$|\/[^.]*$/.test(at) ? "text/plain; charset=UTF-8" : "application/octet-stream", body: node.live ? node.live() : node.data, node };
    };
    const answer = decide();
    if (apache && target.files.has("/var/log/httpd/access_log")) target.files.get(ROOT, "/var/log/httpd/access_log").data += from + " - - [" + date(target.world.now, "%d/%b/%Y:%T %z", target) + '] "GET ' + path_ + ' HTTP/1.1" ' + answer.status + " " + answer.body.length + ' "-" "curl/8.12.1"\n';
    return { ...answer, server: apache ? "Apache/2.4.63 (Red Hat Enterprise Linux)" : "nginx/1.26.3" };
  }

  // Gets a page. Gives { status, body, … } or throws what curl would say.
  function get(m, url) {
    const [, scheme, host, port, path_ = "/"] = /^(?:(\w+):\/\/)?(\[[^\]]+\]|[^/:]+)(?::(\d+))?(\/.*)?$/.exec(url) || [];
    if (scheme === "file") {
      const at = url.slice(7);
      if (!m.files.has(at)) throw new Fail("(37) Couldn't open file " + at, 37);
      return { status: 200, name: "OK", body: m.files.text(at), type: "", node: m.files.get(ROOT, at) };
    }
    if (!host) throw new Fail("(3) URL rejected: Malformed input to a URL function", 3);
    if (scheme && !/^https?$/.test(scheme)) throw new Fail("(1) Protocol \"" + scheme + '" not supported', 1);
    const number = Number(port || (scheme === "https" ? 443 : 80));
    const found = connect(m, host, { port: number });
    const clean = host.replace(/[[\]]/g, "");
    if (found.why === "noname") throw new Fail("(6) Could not resolve host: " + clean, 6);
    if (found.why === "timeout") throw new Fail("(28) Failed to connect to " + clean + " port " + number + " after 134712 ms: Could not connect to server", 28);
    if (found.why) throw Object.assign(new Fail("(7) Failed to connect to " + clean + " port " + number + " after " + (found.why === "unreachable" || found.why === "nobody" ? 3063 : 0) + " ms: Could not connect to server", 7), { more: "* connect to " + found.address + " port " + number + " from " + (/^127/.test(found.address) ? "127.0.0.1" : m.addresses()[0]) + " port " + (40000 + (m.nextPid * 7) % 20000) + " failed: " + (found.why === "refused" ? "Connection refused" : "No route to host") });
    if (found.other) {
      const known = [...m.world.sites].find(([key]) => key.replace(/^https?:/, "") === "//" + clean + (port ? ":" + port : "") + path_);
      if (!known) return { status: 404, name: "Not Found", type: "text/html", body: "<html><head><title>404 Not Found</title></head><body><h1>Not Found</h1></body></html>\n", server: "Apache" };
      const node = typeof known[1] === "string" ? { data: known[1] } : known[1];
      return { status: 200, name: "OK", type: "text/plain", body: node.data, node, server: "Apache" };
    }
    if (!/^(?:httpd|nginx)$/.test(found.machine.listening.get(number))) throw new Fail("(56) Recv failure: Connection reset by peer", 56);
    if (scheme === "https") throw new Fail("(35) TLS connect error: error:0A0000C6:SSL routines::packet length too long", 35);
    return serve(found.machine, number, path_, found.local ? "127.0.0.1" : found.from);
  }

  add("curl", function (sh, args, io) {
    const { m } = sh;
    const opts = options(args, "-o --output -H --header -u --user -X --request -d --data -m --max-time --connect-timeout -A -w --write-out --cacert");
    if (!opts.rest.length) {
      io.err("curl: (2) no URL specified\n");
      return 2;
    }
    const save_ = opts.get("-o", "--output");
    const bar = (save_ || opts.has("-O") || io.out !== m.world.print) && !opts.has("-s", "--silent");
    let status = 0;
    for (const url of opts.rest) {
      let page;
      const head = "  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current\n                                 Dload  Upload   Total   Spent    Left  Speed\n";
      try {
        page = get(m, url);
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        if (bar) io.err(head + "  0     0    0     0    0     0      0      0 --:--:-- --:--:-- --:--:--     0\n");
        if (opts.has("-v", "--verbose") && error.more) io.err(error.more + "\n* " + error.message.replace(/^\(\d+\) /, "") + "\n");
        if (!opts.has("-s", "--silent") || opts.has("-S", "--show-error")) io.err("curl: " + error.message + "\n");
        status = error.status;
        continue;
      }
      if (opts.has("-f", "--fail") && page.status >= 400) {
        if (!opts.has("-s", "--silent") || opts.has("-S")) io.err("curl: (22) The requested URL returned error: " + page.status + "\n");
        status = 22;
        continue;
      }
      const length = page.node && page.node.bulk ? page.node.bulk : page.body.length;
      const heads = "HTTP/1.1 " + page.status + " " + page.name + "\nDate: " + new Date(m.world.now).toUTCString() + "\nServer: " + page.server + "\n" + (page.status === 200 ? "Last-Modified: " + new Date((page.node && page.node.time) || m.world.now).toUTCString() + '\nETag: "' + length.toString(16) + '-63a1b2c3d4e5f"\nAccept-Ranges: bytes\n' : "") + "Content-Length: " + length + "\nContent-Type: " + page.type + "\n\n";
      if (opts.has("-I", "--head")) {
        io.out(heads);
        continue;
      }
      if (opts.has("-i", "--include")) io.out(heads);
      if (bar) io.err(head + "100 " + String(length).padStart(5) + "  100 " + String(length).padStart(5) + "    0     0  " + String(length * 40).slice(0, 5).padStart(5) + "      0 --:--:-- --:--:-- --:--:-- " + String(length * 40).slice(0, 5).padStart(5) + "\n");
      if (save_ || opts.has("-O", "--remote-name")) {
        const to = save_ || url.split(/[?#]/)[0].split("/").pop();
        if (!to) throw new Fail("(23) Failed to extract a filename from the URL to use for storage", 23);
        try {
          sh.files.write(sh, to, page.body);
        } catch (error) {
          io.err("curl: (23) client returned ERROR on write, 1 bytes received: " + error.message + "\n");
          status = 23;
          continue;
        }
        const node = sh.files.get(sh, to);
        for (const extra of ["bulk", "rpm", "archive"]) if (page.node && page.node[extra] && node.type === "f") node[extra] = page.node[extra];
      } else io.out(page.body);
      if (opts.has("-w", "--write-out")) io.out(opts.get("-w", "--write-out").replace(/%\{(?:http_code|response_code)\}/g, String(page.status)).replace(/\\n/g, "\n"));
    }
    return status;
  }, { pkg: "curl" });

  // For dnf, rpm and flatpak: a page's text, or the file itself.
  function fetchNode(m, url) {
    try {
      const page = get(m, url);
      return page.status === 200 ? page.node || { data: page.body } : null;
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      return null;
    }
  }
  const fetchText = (m, url) => (fetchNode(m, url) || { data: "" }).data;

  // ---------------------------------------------------------------- firewalld

  const SERVICES = { cockpit: "9090/tcp", "dhcpv6-client": "546/udp", dhcp: "67/udp", dns: "53/tcp 53/udp", ftp: "21/tcp", git: "9418/tcp", http: "80/tcp", http3: "443/udp", https: "443/tcp", imap: "143/tcp", imaps: "993/tcp", "iscsi-target": "3260/tcp", kerberos: "88/tcp 88/udp", ldap: "389/tcp", ldaps: "636/tcp", mdns: "5353/udp", mountd: "20048/tcp 20048/udp", mysql: "3306/tcp", nfs: "2049/tcp", nfs3: "2049/tcp 2049/udp", ntp: "123/udp", "pop3": "110/tcp", "pop3s": "995/tcp", postgresql: "5432/tcp", redis: "6379/tcp", "rpc-bind": "111/tcp 111/udp", rsyncd: "873/tcp 873/udp", samba: "139/tcp 445/tcp", "samba-client": "138/udp", smtp: "25/tcp", smtps: "465/tcp", "smtp-submission": "587/tcp", snmp: "161/udp 161/tcp", squid: "3128/tcp", ssh: "22/tcp", syslog: "514/udp", "syslog-tls": "6514/tcp 6514/udp", telnet: "23/tcp", tftp: "69/udp", "vnc-server": "5900-5903/tcp" };
  const ZONES = {
    block: { target: "%%REJECT%%", services: [] }, dmz: { services: ["ssh"] }, drop: { target: "DROP", services: [] }, external: { services: ["ssh"], masquerade: true },
    home: { services: ["cockpit", "dhcpv6-client", "mdns", "samba-client", "ssh"] }, internal: { services: ["cockpit", "dhcpv6-client", "mdns", "samba-client", "ssh"] },
    "nm-shared": { target: "ACCEPT", services: ["dhcp", "dns", "ssh"] }, public: { services: ["cockpit", "dhcpv6-client", "ssh"] }, trusted: { target: "ACCEPT", services: [] }, work: { services: ["cockpit", "dhcpv6-client", "ssh"] },
  };
  const FW = "/etc/firewalld/";
  const emptyZone = (name, extra = {}) => ({ name, target: "default", interfaces: [], sources: [], services: [], ports: [], protocols: [], forward: true, masquerade: false, forwards: [], sourcePorts: [], icmp: [], rich: [], ...extra });

  function readZone(name, text) {
    const zone = emptyZone(name, { forward: /<forward\/>/.test(text), masquerade: /<masquerade\/>/.test(text), target: (/<zone[^>]*target="([^"]+)"/.exec(text) || [])[1] || "default" });
    const outside = text.replace(/<rule[\s\S]*?<\/rule>/g, (rule) => {
      const attr = (tag, key) => (new RegExp("<" + tag + '[^>]*\\b' + key + '="([^"]*)"').exec(rule) || [])[1];
      const words = ["rule"];
      if (attr("rule", "priority")) words.push('priority="' + attr("rule", "priority") + '"');
      if (attr("rule", "family")) words.push('family="' + attr("rule", "family") + '"');
      if (attr("source", "address")) words.push('source address="' + attr("source", "address") + '"');
      if (attr("destination", "address")) words.push('destination address="' + attr("destination", "address") + '"');
      if (attr("service", "name")) words.push('service name="' + attr("service", "name") + '"');
      if (attr("port", "port")) words.push('port port="' + attr("port", "port") + '" protocol="' + attr("port", "protocol") + '"');
      if (/<log\b/.test(rule)) words.push("log" + (attr("log", "prefix") ? ' prefix="' + attr("log", "prefix") + '"' : "") + (attr("log", "level") ? ' level="' + attr("log", "level") + '"' : "") + (attr("limit", "value") ? ' limit value="' + attr("limit", "value") + '"' : ""));
      const action = (/<(accept|reject|drop)\b/.exec(rule) || [])[1];
      if (action) words.push(action);
      zone.rich.push(words.join(" "));
      return "";
    });
    for (const [, tag, rest] of outside.matchAll(/<(interface|source|service|port|protocol|forward-port|source-port)\s+((?:"[^"]*"|[^/>"])*)\/?>/g)) {
      const attr = Object.fromEntries([...rest.matchAll(/([\w-]+)="([^"]*)"/g)].map((hit) => [hit[1], hit[2]]));
      if (tag === "interface") zone.interfaces.push(attr.name);
      if (tag === "source") zone.sources.push(attr.address);
      if (tag === "service") zone.services.push(attr.name);
      if (tag === "port") zone.ports.push(attr.port + "/" + attr.protocol);
      if (tag === "protocol") zone.protocols.push(attr.value);
      if (tag === "source-port") zone.sourcePorts.push(attr.port + "/" + attr.protocol);
      if (tag === "forward-port") zone.forwards.push("port=" + attr.port + ":proto=" + attr.protocol + ":toport=" + (attr["to-port"] || "") + ":toaddr=" + (attr["to-addr"] || ""));
    }
    return zone;
  }
  function writeZone(m, zone) {
    const rich = (text) => {
      const rule = parseRich(text);
      return "  <rule" + (rule.priority ? ' priority="' + rule.priority + '"' : "") + (rule.family ? ' family="' + rule.family + '"' : "") + ">\n" + (rule.source ? '    <source address="' + rule.source + '"/>\n' : "") + (rule.destination ? '    <destination address="' + rule.destination + '"/>\n' : "") + (rule.service ? '    <service name="' + rule.service + '"/>\n' : "") + (rule.port ? '    <port port="' + rule.port.split("/")[0] + '" protocol="' + rule.port.split("/")[1] + '"/>\n' : "") + (rule.log ? "    <log" + (rule.log.prefix ? ' prefix="' + rule.log.prefix + '"' : "") + (rule.log.level ? ' level="' + rule.log.level + '"' : "") + (rule.log.limit ? '>\n      <limit value="' + rule.log.limit + '"/>\n    </log>\n' : "/>\n") : "") + (rule.action ? "    <" + rule.action + "/>\n" : "") + "  </rule>\n";
    };
    const list = (tag, all, attr) => all.map((one) => "  <" + tag + " " + attr(one) + "/>\n").join("");
    const two = (one) => 'port="' + one.split("/")[0] + '" protocol="' + one.split("/")[1] + '"';
    m.files.put(FW + "zones/" + zone.name + ".xml", '<?xml version="1.0" encoding="utf-8"?>\n<zone' + (zone.target === "default" ? "" : ' target="' + zone.target + '"') + ">\n  <short>" + zone.name[0].toUpperCase() + zone.name.slice(1) + "</short>\n" + list("interface", zone.interfaces, (one) => 'name="' + one + '"') + list("source", zone.sources, (one) => 'address="' + one + '"') + list("service", zone.services, (one) => 'name="' + one + '"') + list("port", zone.ports, two) + list("protocol", zone.protocols, (one) => 'value="' + one + '"') + (zone.masquerade ? "  <masquerade/>\n" : "") + zone.forwards.map((one) => { const bits = Object.fromEntries(one.split(":").map((bit) => bit.split("="))); return '  <forward-port port="' + bits.port + '" protocol="' + bits.proto + '"' + (bits.toport ? ' to-port="' + bits.toport + '"' : "") + (bits.toaddr ? ' to-addr="' + bits.toaddr + '"' : "") + "/>\n"; }).join("") + list("source-port", zone.sourcePorts, two) + zone.rich.map(rich).join("") + (zone.forward ? "  <forward/>\n" : "") + "</zone>\n");
  }

  // Every zone as it's saved, and every service.
  function savedZones(m) {
    const found = new Map(Object.entries(ZONES).map(([name, one]) => [name, emptyZone(name, { ...one, services: [...one.services] })]));
    if (m.files.has(FW + "zones", "d")) for (const [file, node] of m.files.get(ROOT, FW + "zones").kids) if (file.endsWith(".xml")) found.set(file.slice(0, -4), readZone(file.slice(0, -4), node.data));
    return new Map([...found].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  }
  function savedServices(m) {
    const found = new Map(Object.entries(SERVICES).map(([name, ports]) => [name, ports.split(" ")]));
    if (m.files.has(FW + "services", "d")) for (const [file, node] of m.files.get(ROOT, FW + "services").kids) if (file.endsWith(".xml")) found.set(file.slice(0, -4), [...node.data.matchAll(/<port\s+([^/>]*)\/?>/g)].map((hit) => (/port="([^"]*)"/.exec(hit[1]) || [])[1] + "/" + (/protocol="([^"]*)"/.exec(hit[1]) || [])[1]));
    return found;
  }
  const savedDefault = (m) => (/^DefaultZone=(\S+)/m.exec(m.files.text(FW + "firewalld.conf")) || [])[1] || "public";

  function loadWall(m) {
    m.wall = { zones: savedZones(m), services: savedServices(m), home: savedDefault(m), panic: false };
    if (m.zones) for (const [nic, name] of m.zones) if (name && m.wall.zones.has(name)) m.wall.zones.get(name).interfaces.push(nic);
    for (const zone of m.wall.zones.values()) zone.interfaces = [...new Set(zone.interfaces)];
  }
  daemon("firewalld", { user: "root", rss: 42000, start: (m) => { loadWall(m); }, stop: (m) => { m.wall = null; }, reload: (m) => loadWall(m) });

  function parseRich(text) {
    const words = [...text.matchAll(/([\w-]+)="([^"]*)"|([\w-]+)='([^']*)'|([\w-]+)=(\S+)|(\S+)/g)].map((hit) => (hit[7] ? { word: hit[7] } : { key: hit[1] || hit[3] || hit[5], value: hit[2] ?? hit[4] ?? hit[6] }));
    const bad = (message) => new Fail("Error: INVALID_RULE: " + message, 122);
    if (!words.length || words[0].word !== "rule") throw bad("missing 'rule'");
    const rule = {};
    let at = "rule";
    for (const { word, key, value } of words.slice(1)) {
      if (word) {
        if (["source", "destination", "service", "port", "protocol", "log", "audit", "limit", "accept", "reject", "drop", "masquerade", "icmp-block", "forward-port", "NOT", "invert"].includes(word)) {
          if (word === "limit") at = at === "log" ? "log.limit" : "limit";
          else at = word;
          if (["accept", "reject", "drop"].includes(word)) rule.action = word;
          if (word === "log") rule.log = {};
          if (word === "masquerade") rule.masquerade = true;
          continue;
        }
        throw bad("unknown element " + word);
      }
      if (at === "rule" && key === "family") {
        if (!/^ipv[46]$/.test(value)) throw new Fail("Error: INVALID_FAMILY: " + value, 122);
        rule.family = value;
      } else if (at === "rule" && key === "priority") rule.priority = value;
      else if ((at === "source" || at === "destination") && key === "address") rule[at] = value;
      else if (at === "service" && key === "name") rule.service = value;
      else if (at === "port") rule.port = key === "port" ? value + "/" + ((rule.port || "/").split("/")[1] || "") : ((rule.port || "/").split("/")[0] || "") + "/" + value;
      else if (at === "log") rule.log[key] = value;
      else if (at === "log.limit" && key === "value") rule.log.limit = value;
      else if (at === "protocol" && key === "value") rule.protocol = value;
      else if (!/^(?:limit|reject|audit|forward-port|icmp-block)$/.test(at)) throw bad("bad attribute '" + key + "'");
    }
    if ((rule.source || rule.destination) && !rule.family) throw new Fail("Error: MISSING_FAMILY", 122);
    if (rule.port && !/^\d+(?:-\d+)?\/(?:tcp|udp|sctp|dccp)$/.test(rule.port)) throw new Fail("Error: INVALID_PORT: " + rule.port, 102);
    if (!rule.action && !rule.log && !rule.masquerade) throw bad("no element, no source, no destination");
    rule.text = ["rule", rule.priority && 'priority="' + rule.priority + '"', rule.family && 'family="' + rule.family + '"', rule.source && 'source address="' + rule.source + '"', rule.destination && 'destination address="' + rule.destination + '"', rule.service && 'service name="' + rule.service + '"', rule.port && 'port port="' + rule.port.split("/")[0] + '" protocol="' + rule.port.split("/")[1] + '"', rule.protocol && 'protocol value="' + rule.protocol + '"', rule.masquerade && "masquerade", rule.log && "log" + (rule.log.prefix ? ' prefix="' + rule.log.prefix + '"' : "") + (rule.log.level ? ' level="' + rule.log.level + '"' : "") + (rule.log.limit ? ' limit value="' + rule.log.limit + '"' : ""), rule.action].filter(Boolean).join(" ");
    return rule;
  }

  const covers = (one, port, proto) => {
    const [range, kind] = one.split("/");
    const [a, b = a] = range.split("-").map(Number);
    return kind === proto && port >= a && port <= b;
  };
  // What the firewall does with a new connection: nothing, "REJECT" or "DROP".
  function blocked(m, from, port, proto, nic) {
    const { wall } = m;
    if (!wall || !m.active("firewalld")) return "";
    if (wall.panic) return "DROP";
    const hit = (address) => { const [net, prefix = isV4(net) ? "32" : "128"] = address.split("/"); return (isV4(net) || isV6(net)) && inside(from, net, Number(prefix)); };
    const zones = [...wall.zones.values()];
    const zone = zones.find((one) => one.sources.some(hit)) || zones.find((one) => nic && one.interfaces.includes(nic.name)) || wall.zones.get(wall.home);
    if (proto === "icmp") return zone.target === "DROP" ? "DROP" : "";
    const rules = zone.rich.map(parseRich).filter((rule) => rule.action && (!rule.source || hit(rule.source)) && (!rule.service || (wall.services.get(rule.service) || []).some((one) => covers(one, port, proto))) && (!rule.port || covers(rule.port, port, proto)));
    rules.sort((a, b) => Number(a.priority || 0) - Number(b.priority || 0) || Number(a.action === "accept") - Number(b.action === "accept"));
    if (rules.length) return { accept: "", reject: "REJECT", drop: "DROP" }[rules[0].action];
    if (zone.services.some((name) => (wall.services.get(name) || []).some((one) => covers(one, port, proto))) || zone.ports.some((one) => covers(one, port, proto))) return "";
    return zone.target === "ACCEPT" ? "" : zone.target === "DROP" ? "DROP" : "REJECT";
  }

  function wallCommand(sh, args, io, offline) {
    const { m } = sh;
    const takes = "--zone --add-service --remove-service --query-service --add-port --remove-port --query-port --add-source --remove-source --query-source --add-interface --remove-interface --change-interface --query-interface --change-source --add-rich-rule --remove-rich-rule --query-rich-rule --set-default-zone --get-zone-of-interface --get-zone-of-source --add-forward-port --remove-forward-port --query-forward-port --new-zone --delete-zone --new-service --delete-service --service --timeout --info-service --info-zone --set-target --add-protocol --remove-protocol --add-icmp-block --remove-icmp-block --add-source-port --remove-source-port";
    const opts = options(args, takes);
    const known = [...takes.split(" "), ..."--permanent --reload --complete-reload --state --list-all --list-all-zones --list-services --list-ports --list-sources --list-interfaces --list-rich-rules --list-forward-ports --list-protocols --get-zones --get-services --get-default-zone --get-active-zones --runtime-to-permanent --add-masquerade --remove-masquerade --query-masquerade --check-config --panic-on --panic-off --query-panic --version --get-target --get-ports --get-icmptypes --get-description --get-short --quiet -q --help -h --add-forward --remove-forward --query-forward --list-icmp-blocks --list-source-ports".split(" ")];
    const strange = [...opts.flags].find((flag) => !known.includes(flag)) || opts.rest[0];
    const tool = offline ? "firewall-offline-cmd" : "firewall-cmd";
    if (strange) {
      io.err("usage: '" + tool + " --help' for usage information or see " + tool + "(1) man page\n" + tool + ": error: unrecognized arguments: " + strange + "\n");
      return 2;
    }
    const running = m.active("firewalld");
    if (!offline) {
      if (sh.uid) {
        io.err("Authorization failed.\n    Make sure polkit agent is running or run the application as superuser.\n");
        return 253;
      }
      if (opts.has("--state")) {
        if (running) io.out("running\n");
        else io.err("not running\n");
        return running ? 0 : 252;
      }
      if (!running) {
        io.err("FirewallD is not running\n");
        return 252;
      }
    }
    if (!opts.flags.size) {
      io.err("No options specified\nusage: '" + tool + " --help' for usage information or see " + tool + "(1) man page\n");
      return 2;
    }
    const permanent = offline || opts.has("--permanent");
    const say = (text) => io.out(text + "\n");
    const warn = (text) => io.err("Warning: " + text + "\n");
    const stop = (text, status) => new Fail("Error: " + text, status);
    if (opts.has("--reload", "--complete-reload")) {
      loadWall(m);
      say("success");
      return 0;
    }
    if (opts.has("--runtime-to-permanent")) {
      for (const zone of m.wall.zones.values()) {
        const saved = savedZones(m).get(zone.name);
        const now = { ...zone, interfaces: saved ? saved.interfaces : [] };
        if (!saved || JSON.stringify(saved) !== JSON.stringify(now)) writeZone(m, now);
      }
      say("success");
      return 0;
    }
    if (opts.has("--check-config")) {
      say("success");
      return 0;
    }
    if (opts.has("--panic-on", "--panic-off")) {
      m.wall.panic = opts.has("--panic-on");
      say("success");
      return 0;
    }
    const zones = permanent ? savedZones(m) : m.wall.zones;
    const services = permanent ? savedServices(m) : m.wall.services;
    const home = permanent ? savedDefault(m) : m.wall.home;
    const need = (name) => {
      if (!zones.has(name)) throw stop("INVALID_ZONE: " + name, 112);
      return zones.get(name);
    };
    if (opts.has("--get-default-zone")) return say(savedDefault(m));
    if (opts.has("--set-default-zone")) {
      const name = opts.get("--set-default-zone");
      if (!m.wall.zones.has(name)) throw stop("INVALID_ZONE: " + name, 112);
      if (savedDefault(m) === name) warn("ZONE_ALREADY_SET: " + name);
      const node = m.files.get(ROOT, FW + "firewalld.conf");
      node.data = node.data.replace(/^DefaultZone=.*$/m, "DefaultZone=" + name);
      m.wall.home = name;
      say("success");
      return 0;
    }
    if (opts.has("--get-zones")) return say([...zones.keys()].join(" "));
    if (opts.has("--get-services")) return say([...services.keys()].sort().join(" "));
    const nicsIn = (zone) => (permanent ? zone.interfaces : [...new Set([...zone.interfaces, ...(zone.name === home ? m.nics.filter((nic) => nic.con && ![...zones.values()].some((one) => one.interfaces.includes(nic.name))).map((nic) => nic.name) : [])])]);
    const showZone = (zone) => {
      const live = nicsIn(zone).length || zone.sources.length;
      const notes = [zone.name === home ? "default" : "", !permanent && live ? "active" : ""].filter(Boolean).join(", ");
      const forwards = zone.forwards.map((one) => "\n\t" + one).join("");
      return zone.name + (notes ? " (" + notes + ")" : "") + "\n  target: " + zone.target + "\n  ingress-priority: 0\n  egress-priority: 0\n  icmp-block-inversion: no\n  interfaces: " + nicsIn(zone).join(" ") + "\n  sources: " + zone.sources.join(" ") + "\n  services: " + [...zone.services].sort().join(" ") + "\n  ports: " + zone.ports.join(" ") + "\n  protocols: " + zone.protocols.join(" ") + "\n  forward: " + (zone.forward ? "yes" : "no") + "\n  masquerade: " + (zone.masquerade ? "yes" : "no") + "\n  forward-ports: " + forwards + "\n  source-ports: " + zone.sourcePorts.join(" ") + "\n  icmp-blocks: " + zone.icmp.join(" ") + "\n  rich rules: " + zone.rich.map((one) => "\n\t" + one).join("");
    };
    if (opts.has("--get-active-zones")) {
      for (const zone of zones.values()) if (nicsIn(zone).length || zone.sources.length || zone.name === home) io.out(zone.name + (zone.name === home ? " (default)" : "") + "\n" + (nicsIn(zone).length ? "  interfaces: " + nicsIn(zone).join(" ") + "\n" : "") + (zone.sources.length ? "  sources: " + zone.sources.join(" ") + "\n" : ""));
      return 0;
    }
    if (opts.has("--list-all-zones")) {
      io.out([...zones.values()].map((zone) => showZone(zone) + "\n\n").join(""));
      return 0;
    }
    if (opts.has("--get-zone-of-interface", "--get-zone-of-source")) {
      const what = opts.get("--get-zone-of-interface", "--get-zone-of-source");
      const found = [...zones.values()].find((zone) => (opts.has("--get-zone-of-source") ? zone.sources : nicsIn(zone)).includes(what));
      if (!found) {
        io.err("no zone\n");
        return 2;
      }
      return say(found.name);
    }
    const onlyPermanent = (flag) => {
      if (!permanent) {
        io.err("usage: '" + tool + " --help' for usage information or see " + tool + "(1) man page\n" + "Option can be used only with --permanent.\n");
        return true;
      }
      return !flag;
    };
    if (opts.has("--new-zone")) {
      const name = opts.get("--new-zone");
      if (onlyPermanent(true)) return 2;
      if (zones.has(name)) throw stop("NAME_CONFLICT: new_zone(): '" + name + "'", 26);
      writeZone(m, emptyZone(name));
      return say("success");
    }
    if (opts.has("--delete-zone")) {
      const name = opts.get("--delete-zone");
      if (onlyPermanent(true)) return 2;
      need(name);
      if (ZONES[name]) throw stop("BUILTIN_ZONE: '" + name + "' is built-in zone", 23);
      m.files.remove(ROOT, FW + "zones/" + name + ".xml");
      return say("success");
    }
    const writeService = (name, ports) => m.files.put(FW + "services/" + name + ".xml", '<?xml version="1.0" encoding="utf-8"?>\n<service>\n' + ports.map((one) => '  <port port="' + one.split("/")[0] + '" protocol="' + one.split("/")[1] + '"/>\n').join("") + "</service>\n");
    if (opts.has("--new-service")) {
      if (onlyPermanent(true)) return 2;
      if (services.has(opts.get("--new-service"))) throw stop("NAME_CONFLICT: new_service(): '" + opts.get("--new-service") + "'", 26);
      writeService(opts.get("--new-service"), []);
      return say("success");
    }
    if (opts.has("--delete-service")) {
      if (onlyPermanent(true)) return 2;
      const path_ = FW + "services/" + opts.get("--delete-service") + ".xml";
      if (!m.files.has(path_)) throw stop("INVALID_SERVICE: " + opts.get("--delete-service"), 101);
      m.files.remove(ROOT, path_);
      return say("success");
    }
    if (opts.has("--info-service")) {
      const name = opts.get("--info-service");
      if (!services.has(name)) throw stop("INVALID_SERVICE: " + name, 101);
      return say(name + "\n  ports: " + services.get(name).join(" ") + "\n  protocols: \n  source-ports: \n  modules: \n  destination: \n  includes: \n  helpers: ");
    }
    const checkPort = (text) => {
      if (!text.includes("/")) throw stop("INVALID_PORT: bad port (most likely missing protocol), correct syntax is portid[-portid]/protocol", 102);
      const [range, proto] = text.split("/");
      if (!/^\d+(?:-\d+)?$/.test(range) || range.split("-").some((n) => Number(n) > 65535 || Number(n) < 1)) throw stop("INVALID_PORT: " + range, 102);
      if (!/^(?:tcp|udp|sctp|dccp)$/.test(proto)) throw stop("INVALID_PROTOCOL: '" + proto + "' not in {'tcp'|'udp'|'sctp'|'dccp'}", 103);
    };
    if (opts.has("--service")) {
      const name = opts.get("--service");
      if (onlyPermanent(true)) return 2;
      if (!services.has(name)) throw stop("INVALID_SERVICE: " + name, 101);
      const ports = services.get(name);
      for (const one of opts.all["--add-port"] || []) {
        checkPort(one);
        if (!ports.includes(one)) ports.push(one);
      }
      for (const one of opts.all["--remove-port"] || []) ports.splice(ports.indexOf(one), ports.includes(one) ? 1 : 0);
      if (opts.has("--get-ports")) return say(ports.join(" "));
      writeService(name, ports);
      return say("success");
    }

    const zone = need(opts.get("--zone") || opts.get("--info-zone") || home);
    if (opts.has("--list-all", "--info-zone")) return say(showZone(zone));
    for (const [flag, key] of [["--list-services", "services"], ["--list-ports", "ports"], ["--list-sources", "sources"], ["--list-protocols", "protocols"], ["--list-source-ports", "sourcePorts"], ["--list-icmp-blocks", "icmp"]]) if (opts.has(flag)) return say((key === "services" ? [...zone[key]].sort() : zone[key]).join(" "));
    if (opts.has("--list-interfaces")) return say(nicsIn(zone).join(" "));
    if (opts.has("--list-rich-rules")) return zone.rich.length ? say(zone.rich.join("\n")) : say("");
    if (opts.has("--list-forward-ports")) return say(zone.forwards.join("\n"));
    if (opts.has("--get-target")) return say(zone.target);
    let changed = false;
    let answer = null;
    const quote = (text) => (permanent ? text : "'" + text + "'");
    const change = (kind, key, { check = () => {}, label = (one) => one, clean = (one) => one } = {}) => {
      for (const raw of opts.all["--add-" + kind] || []) {
        check(raw, "add");
        const one = clean(raw);
        if (zone[key].includes(one)) warn("ALREADY_ENABLED: " + (permanent ? one : quote(label(one)) + " already in '" + zone.name + "'"));
        else zone[key].push(one);
        changed = true;
      }
      for (const raw of opts.all["--remove-" + kind] || []) {
        check(raw, "remove");
        const one = clean(raw);
        if (!zone[key].includes(one)) warn("NOT_ENABLED: " + (permanent ? one : quote(label(one)) + " not in '" + zone.name + "'"));
        else zone[key].splice(zone[key].indexOf(one), 1);
        changed = true;
      }
      if (opts.has("--query-" + kind)) {
        check(opts.get("--query-" + kind));
        answer = (key === "interfaces" ? nicsIn(zone) : zone[key]).includes(clean(opts.get("--query-" + kind)));
      }
    };
    const colon = (one) => one.split("/").join(":");
    change("service", "services", { check: (one) => { if (!services.has(one)) throw stop("INVALID_SERVICE: " + one, 101); } });
    change("port", "ports", { check: checkPort, label: colon });
    change("source-port", "sourcePorts", { check: checkPort, label: colon });
    change("protocol", "protocols");
    change("icmp-block", "icmp");
    change("rich-rule", "rich", { clean: (one) => parseRich(one).text, check: (one) => { const rule = parseRich(one); if (rule.service && !services.has(rule.service)) throw stop("INVALID_SERVICE: " + rule.service, 101); } });
    change("forward-port", "forwards", { clean: (one) => { const bits = Object.fromEntries(one.split(":").map((bit) => bit.split("="))); if (!bits.port || !bits.proto) throw stop("INVALID_FORWARD: missing " + (bits.port ? "protocol" : "port"), 106); return "port=" + bits.port + ":proto=" + bits.proto + ":toport=" + (bits.toport || "") + ":toaddr=" + (bits.toaddr || ""); } });
    change("source", "sources", { check: (one, what) => {
      const [net, prefix] = one.split("/");
      if (!isV4(net) && !isV6(net) && !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(one) && !one.startsWith("ipset:")) throw stop("INVALID_ADDR: " + one, 105);
      if (prefix !== undefined && Number(prefix) > (isV4(net) ? 32 : 128)) throw stop("INVALID_ADDR: " + one, 105);
      const other = what === "add" && [...zones.values()].find((each) => each !== zone && each.sources.includes(one));
      if (other) throw stop("ZONE_CONFLICT: '" + one + "' already bound to '" + other.name + "'", 36);
    } });
    if (opts.has("--change-interface", "--add-interface")) {
      const name = opts.get("--change-interface", "--add-interface");
      const other = [...zones.values()].find((each) => each !== zone && each.interfaces.includes(name));
      if (other && opts.has("--add-interface")) throw stop("ZONE_CONFLICT: '" + name + "' already bound to '" + other.name + "'", 36);
      if (other) {
        other.interfaces.splice(other.interfaces.indexOf(name), 1);
        if (permanent) writeZone(m, other);
      }
      if (!zone.interfaces.includes(name)) zone.interfaces.push(name);
      const nic = m.nics.find((one) => one.name === name && one.con);
      const con = nic && m.cons.find((one) => one["connection.uuid"] === nic.con);
      if (con && permanent) {
        // NetworkManager looks after its own interfaces, so the zone is kept in the profile.
        io.err("The interface is under control of NetworkManager, setting zone to '" + zone.name + "'.\n");
        con["connection.zone"] = zone.name;
        save(m, con);
        if (m.zones) m.zones.set(name, zone.name);
        zone.interfaces.splice(zone.interfaces.indexOf(name), 1);
        if (m.wall && m.wall.zones.has(zone.name)) {
          for (const each of m.wall.zones.values()) each.interfaces = each.interfaces.filter((one) => one !== name);
          m.wall.zones.get(zone.name).interfaces.push(name);
        }
      }
      changed = true;
    }
    if (opts.has("--remove-interface")) {
      const name = opts.get("--remove-interface");
      if (!zone.interfaces.includes(name)) throw stop("UNKNOWN_INTERFACE: '" + name + "' is not in any zone", 34);
      zone.interfaces.splice(zone.interfaces.indexOf(name), 1);
      changed = true;
    }
    for (const [name, key] of [["masquerade", "masquerade"], ["forward", "forward"]]) {
      if (opts.has("--add-" + name)) {
        if (zone[key]) warn("ALREADY_ENABLED: " + name + (permanent ? "" : " already enabled in '" + zone.name + "'"));
        zone[key] = changed = true;
      }
      if (opts.has("--remove-" + name)) {
        zone[key] = false;
        changed = true;
      }
      if (opts.has("--query-" + name)) answer = zone[key];
    }
    if (opts.has("--set-target")) {
      if (onlyPermanent(true)) return 2;
      if (!["default", "ACCEPT", "DROP", "REJECT", "%%REJECT%%"].includes(opts.get("--set-target"))) throw stop("INVALID_TARGET: " + opts.get("--set-target"), 110);
      zone.target = opts.get("--set-target").replace(/^REJECT$/, "%%REJECT%%");
      changed = true;
    }
    if (answer !== null) {
      say(answer ? "yes" : "no");
      return answer ? 0 : 1;
    }
    if (changed) {
      if (permanent) writeZone(m, zone);
      if (!opts.has("-q", "--quiet")) say("success");
    }
    return 0;
  }
  add("firewall-cmd", (sh, args, io) => wallCommand(sh, args, io, false) || 0, { pkg: "firewalld", bare: true });
  add("firewall-offline-cmd", (sh, args, io) => wallCommand(sh, args, io, true) || 0, { pkg: "firewalld", bare: true });

  // ---------------------------------------------------------------- Setting up a server's network

  const SSHD_CONFIG = `#	$OpenBSD: sshd_config,v 1.105 2024/12/03 14:12:47 dtucker Exp $

# This is the sshd server system-wide configuration file.  See
# sshd_config(5) for more information.

# To modify the system-wide sshd configuration, create a  *.conf  file under
#  /etc/ssh/sshd_config.d/  which will be automatically included below
Include /etc/ssh/sshd_config.d/*.conf

# If you want to change the port on a SELinux system, you have to tell
# SELinux about this change.
# semanage port -a -t ssh_port_t -p tcp #PORTNUMBER
#
#Port 22
#AddressFamily any
#ListenAddress 0.0.0.0
#ListenAddress ::

# Authentication:

#LoginGraceTime 2m
#PermitRootLogin prohibit-password
#StrictModes yes
#MaxAuthTries 6
#MaxSessions 10

#PubkeyAuthentication yes

# The default is to check both .ssh/authorized_keys and .ssh/authorized_keys2
# but this is overridden so installations will only check .ssh/authorized_keys
AuthorizedKeysFile	.ssh/authorized_keys

# To disable tunneled clear text passwords, change to no here!
#PasswordAuthentication yes
#PermitEmptyPasswords no

#X11Forwarding no
#PrintMotd yes
#ClientAliveInterval 0
#UseDNS no

# no default banner path
#Banner none

# override default of no subsystems
Subsystem	sftp	/usr/libexec/openssh/sftp-server
`;
  const REDHAT_CONF = `# This system is following system-wide crypto policy. The changes to
# crypto properties (Ciphers, MACs, ...) will not have any effect in
# this or following included files. To override some configuration option,
# write it before this block or include it before this file.
# Please, see manual pages for update-crypto-policies(8) and sshd_config(5).
Include /etc/crypto-policies/back-ends/opensshserver.config
`;
  const REDHAT_50 = `SyslogFacility AUTHPRIV

ChallengeResponseAuthentication no

GSSAPIAuthentication yes
GSSAPICleanupCredentials no

UsePAM yes

X11Forwarding yes

# It is recommended to use pam_motd in /etc/pam.d/sshd instead of PrintMotd,
# as it is more configurable and versatile than the built-in version.
PrintMotd no
`;

  part({
    setup(m, { nics = 1, profile: made = true } = {}) {
      const base = 0x500000 + number4(ownAddress(m.name)) % 256;
      m.nics = Array.from({ length: nics }, (one, i) => ({ name: "enp" + (i + 1) + "s0", mac: "52:54:00:" + (base + i * 0x100).toString(16).padStart(6, "0").match(/../g).join(":"), up: true, con: null, addresses: [], gateway: "", gateway6: "", dns: [], search: [], routes: [] }));
      Object.assign(m, { cons: [], zones: new Map(), wall: null, netUp: false });
      m.files.put(DIR, "", { type: "d", mode: 0o755 });
      if (made) save(m, profile({ "connection.id": "enp1s0", "connection.uuid": m.world.uuid(), "connection.interface-name": "enp1s0" }));
    },
    install(m, name) {
      if (name === "openssh-server") {
        m.files.put("/etc/ssh/sshd_config", SSHD_CONFIG, { mode: 0o600 });
        m.files.put("/etc/ssh/sshd_config.d", "", { type: "d", mode: 0o700 });
        m.files.put("/etc/ssh/sshd_config.d/40-redhat-crypto-policies.conf", REDHAT_CONF, { mode: 0o600 });
        m.files.put("/etc/ssh/sshd_config.d/50-redhat.conf", REDHAT_50, { mode: 0o600 });
      }
      if (name === "openssh-clients") m.files.put("/etc/ssh/ssh_config", "# This is the ssh client system-wide configuration file.  See\n# ssh_config(5) for more information.\nInclude /etc/ssh/ssh_config.d/*.conf\n");
      if (name === "firewalld") {
        m.files.put(FW + "firewalld.conf", "# firewalld config file\n\n# default zone\n# The default zone used if an empty zone string is used.\n# Default: public\nDefaultZone=public\n\n# Clean up on exit\n# If set to no or false the firewall configuration will not get cleaned up\n# on exit or stop of firewalld.\n# Default: yes\nCleanupOnExit=yes\n\n# LogDenied\n# Default: off\nLogDenied=off\n\n# FirewallBackend\n# Default: nftables\nFirewallBackend=nftables\n");
        for (const dir of ["zones", "services"]) m.files.put(FW + dir, "", { type: "d", mode: 0o750 });
      }
    },
    boot(m) {
      m.hostname = m.files.text("/etc/hostname").trim() || "localhost";
      m.netUp = false;
      for (const nic of m.nics) Object.assign(nic, { con: null, up: true, held: false, addresses: [], gateway: "", gateway6: "", dns: [], search: [], routes: [] });
      m.zones.clear();
      m.wall = null;
    },
    down(m) {
      for (const nic of m.nics) Object.assign(nic, { con: null, addresses: [] });
      m.agents = new Map();
    },
  });

  Object.assign(RHEL, { resolve, reach, connect, fetch: fetchText, fetchNode, webPage: get, netStart, routeTo, sshLogin: login, sshdConf, newKey, setHostname, ownAddress, savedZones, savedServices, blocked, carry, WHY, isV4 });
})(typeof globalThis === "undefined" ? window : globalThis);
