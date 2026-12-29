// tcpdump, tshark and openssl for the CCNA Cybersecurity labs. They only read the practice captures and certificates
// in soc-captures.js. What they print for each packet came from the real tools, and tools/captures.py keeps it.
// Choosing packets is worked out here: tcpdump's filters from each packet's bytes, and tshark's from its fields.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, add, options } = RHEL;
  const DATA = RHEL.captures;

  const bytesOf = (base64) => atob(base64);
  const number = (bytes, at, size = 2) => {
    let sum = 0;
    for (let i = 0; i < size; i += 1) sum = sum * 256 + (bytes.charCodeAt(at + i) || 0);
    return sum;
  };
  const hex = (bytes) => Array.from(bytes, (one) => one.charCodeAt(0).toString(16).padStart(2, "0")).join("");

  // Each capture as it is on disk, with its packets cut out.
  const captures = Object.entries(DATA.files).map(([name, one]) => {
    const bytes = bytesOf(one.bytes);
    const packets = [];
    const little = (at) => bytes.charCodeAt(at) + bytes.charCodeAt(at + 1) * 256 + bytes.charCodeAt(at + 2) * 65536 + bytes.charCodeAt(at + 3) * 16777216;
    for (let at = 24; at < bytes.length; at += 16 + little(at + 8)) {
      packets.push({ ...one.packets[packets.length], seconds: little(at), micros: little(at + 4), bytes: bytes.slice(at + 16, at + 16 + little(at + 8)) });
    }
    return { ...one, name, bytes, packets };
  });

  // Puts the captures, certificates and files sent over HTTP that a lab names in /srv/lab on each of its servers.
  RHEL.addCaptures = (machine, names) => {
    const { files } = machine;
    files.put("/srv/lab", "", { type: "d", mode: 0o755 });
    for (const name of names) {
      const one = captures.find((capture) => capture.name === name);
      const sent = Object.values(DATA.files).map((file) => file.objects[name]).find(Boolean);
      const bytes = one ? one.bytes : sent && bytesOf(sent);
      if (bytes) files.put("/srv/lab/" + name, bytes, { mode: 0o644 }).bulk = bytes.length;
      else files.put("/srv/lab/" + name, DATA.openssl.certificates[name.replace(/\.crt$/, "")].pem, { mode: 0o644 });
    }
  };

  function capture(sh, path, missing) {
    let text;
    try {
      text = sh.files.read(sh, path);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      throw missing(error.message);
    }
    return captures.find((one) => one.bytes === text) || null;
  }

  // ---------------------------------------------------------------- tcpdump's filters

  const PORTS = { ssh: 22, telnet: 23, smtp: 25, domain: 53, http: 80, ntp: 123, https: 443 };
  const FLAGS = { "tcp-fin": 1, "tcp-syn": 2, "tcp-rst": 4, "tcp-push": 8, "tcp-ack": 16, "tcp-urg": 32, tcpflags: 13, icmptype: 0, icmpcode: 1, "icmp-echoreply": 0, "icmp-unreach": 3, "icmp-echo": 8, "icmp-timxceed": 11 };

  // What tcpdump can ask about a packet.
  function look(bytes) {
    const kind = number(bytes, 12);
    const seen = { kind, bytes, dst: hex(bytes.slice(0, 6)), src: hex(bytes.slice(6, 12)), at: { ether: 0 } };
    if (kind === 0x0800) {
      Object.assign(seen, { proto: bytes.charCodeAt(23), from: number(bytes, 26, 4), to: number(bytes, 30, 4) });
      seen.at.ip = 14;
      seen.next = 14 + (bytes.charCodeAt(14) & 15) * 4;
    } else if (kind === 0x86dd) {
      Object.assign(seen, { proto: bytes.charCodeAt(20), from6: hex(bytes.slice(22, 38)), to6: hex(bytes.slice(38, 54)) });
      seen.at.ip6 = 14;
      seen.next = 54;
    } else if (kind === 0x0806) {
      Object.assign(seen, { from: number(bytes, 28, 4), to: number(bytes, 38, 4) });
      seen.at.arp = 14;
    }
    if (seen.proto === 6 || seen.proto === 17) Object.assign(seen, { sport: number(bytes, seen.next), dport: number(bytes, seen.next + 2) });
    // tcp[...], udp[...] and icmp[...] only work on IPv4, as they do in the real one.
    const name = { 1: "icmp", 6: "tcp", 17: "udp" }[seen.proto];
    if (name && kind === 0x0800) seen.at[name] = seen.next;
    return seen;
  }

  const ip4 = (text) => {
    const parts = text.split(".").map(Number);
    return parts.length === 4 && parts.every((one) => Number.isInteger(one) && one >= 0 && one < 256) ? parts.reduce((sum, one) => sum * 256 + one, 0) : null;
  };
  const ip6 = (text) => {
    if (!/^[0-9a-f:]+$/i.test(text) || !text.includes(":")) return null;
    const [left, right] = text.split("::").map((half) => (half ? half.split(":") : []));
    const parts = right ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
    return parts.length === 8 ? parts.map((one) => one.padStart(4, "0")).join("").toLowerCase() : null;
  };
  const inNet = (address, base, bits) => bits === 0 || Math.floor(address / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits));

  function bpf(source) {
    const tokens = source.match(/\d+\.\d+\.\d+\.\d+(?:\/\d+)?|[0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5}|(?:[0-9a-f]*:){2,}[0-9a-f]*|[a-z][\w-]*|\d+-\d+|0x[0-9a-f]+|\d+|&&|\|\||[<>!=]=|<<|>>|[()[\]!=<>&|+*/:-]|\S/gi) || [];
    let i = 0;
    const wrong = () => new Fail("can't parse filter expression: syntax error");
    const next = (...wanted) => (wanted.includes((tokens[i] || "").toLowerCase()) ? tokens[i++].toLowerCase() : null);
    const need = (one) => {
      if (!next(one)) throw wrong();
    };
    let last = null;

    // A number worked out from a packet: tcp[13] & 2
    function sum() {
      let value = part();
      for (let sign; (sign = next("+", "-", "*", "/", "&", "|", "<<", ">>")); ) {
        const [a, b] = [value, part()];
        value = (seen) => {
          const [x, y] = [a(seen), b(seen)];
          return x === null || y === null ? null : { "+": x + y, "-": x - y, "*": x * y, "/": Math.floor(x / y), "&": x & y, "|": x | y, "<<": x << y, ">>": x >> y }[sign];
        };
      }
      return value;
    }
    function part() {
      if (next("(")) {
        const inner = sum();
        need(")");
        return inner;
      }
      const token = (tokens[i] || "").toLowerCase();
      if (/^(?:0x[0-9a-f]+|\d+)$/.test(token)) {
        i += 1;
        return () => Number(token);
      }
      if (token in FLAGS) {
        i += 1;
        return () => FLAGS[token];
      }
      if (/^(?:ether|ip|ip6|arp|tcp|udp|icmp)$/.test(token) && tokens[i + 1] === "[") {
        i += 2;
        const at = sum();
        const size = next(":") ? Number(tokens[i++]) : 1;
        need("]");
        return (seen) => (seen.at[token] === undefined ? null : number(seen.bytes, seen.at[token] + at(seen), size));
      }
      throw wrong();
    }

    const either = (way, from, to) => (way === "src" ? from : way === "dst" ? to : from || to);
    // One thing to look for, after words such as "tcp dst port".
    function thing({ over, way, what }, value) {
      const only = (seen) => !over || protocol(over)(seen);
      if (over === "ether") {
        const mac = value.split(":").map((one) => one.padStart(2, "0")).join("").toLowerCase();
        if (mac.length !== 12) throw wrong();
        return (seen) => either(way, seen.src === mac, seen.dst === mac);
      }
      if (what === "port" || what === "portrange") {
        const [low, high = low] = value.split("-").map((one) => (/^\d+$/.test(one) ? Number(one) : PORTS[one.toLowerCase()]));
        if (low === undefined) throw new Fail("unknown port '" + value + "'");
        const fits = (port) => port !== undefined && port >= low && port <= high;
        return (seen) => only(seen) && either(way, fits(seen.sport), fits(seen.dport));
      }
      const [address, bits] = value.split("/");
      const [four, six] = [ip4(address), ip6(address)];
      if (four === null && six === null) throw new Fail("unknown host '" + value + "'");
      if (what === "net" && four !== null) {
        const size = bits === undefined ? 32 : Number(bits);
        if (!inNet(four, four, size) || four % 2 ** (32 - size)) throw new Fail("non-network bits set in \"" + value + '"');
        return (seen) => only(seen) && seen.from !== undefined && either(way, inNet(seen.from, four, size), inNet(seen.to, four, size));
      }
      if (bits !== undefined) throw wrong();
      return four !== null ? (seen) => only(seen) && seen.from !== undefined && either(way, seen.from === four, seen.to === four) : (seen) => only(seen) && seen.from6 !== undefined && either(way, seen.from6 === six, seen.to6 === six);
    }
    const protocol = (name) => ({ ip: (s) => s.kind === 0x0800, ip6: (s) => s.kind === 0x86dd, arp: (s) => s.kind === 0x0806, tcp: (s) => s.proto === 6, udp: (s) => s.proto === 17, icmp: (s) => s.kind === 0x0800 && s.proto === 1, icmp6: (s) => s.kind === 0x86dd && s.proto === 58, ether: () => true })[name];

    function primary() {
      if (next("not", "!")) {
        const inner = primary();
        return (seen) => !inner(seen);
      }
      // A bracket can start a group of tests, or a sum that's compared with something.
      const start = i;
      try {
        const left = sum();
        const sign = next("=", "==", "!=", "<", ">", "<=", ">=");
        if (!sign) throw wrong();
        const right = sum();
        return (seen) => {
          const [a, b] = [left(seen), right(seen)];
          return a !== null && b !== null && { "=": a === b, "==": a === b, "!=": a !== b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b }[sign];
        };
      } catch (error) {
        if (!(error instanceof Fail)) throw error;
        i = start;
      }
      if (next("(")) {
        const inner = any();
        need(")");
        return inner;
      }
      const how = {};
      how.over = next("ether", "ip", "ip6", "arp", "tcp", "udp", "icmp", "icmp6");
      how.way = next("src", "dst");
      if (how.way && next("or", "and")) {
        next("src", "dst");
        how.way = null;
      }
      how.what = next("host", "net", "port", "portrange");
      if (next("less")) return ((n) => (seen) => seen.bytes.length <= n)(Number(tokens[i++]));
      if (next("greater")) return ((n) => (seen) => seen.bytes.length >= n)(Number(tokens[i++]));
      const value = tokens[i];
      const done = value === undefined || /^(?:and|or|not|&&|\|\||\)|!)$/i.test(value);
      if (done && how.over && !how.way && !how.what) return protocol(how.over);
      if (done) throw wrong();
      if (how.over || how.way || how.what) last = how;
      else if (!last && ip4(value.split("/")[0]) === null && ip6(value) === null) throw wrong();
      i += 1;
      return thing(how.over || how.way || how.what ? how : last || {}, value);
    }
    // "and" and "or" count the same here, and are read from left to right.
    function any() {
      let test = primary();
      for (let word; (word = next("and", "&&", "or", "||")); ) {
        const [a, b] = [test, primary()];
        test = word === "and" || word === "&&" ? (seen) => a(seen) && b(seen) : (seen) => a(seen) || b(seen);
      }
      return test;
    }
    if (!tokens.length) return () => true;
    const test = any();
    if (i < tokens.length) throw wrong();
    return test;
  }

  // ---------------------------------------------------------------- tcpdump

  const two = (n) => String(n).padStart(2, "0");
  const shown = (one) => (one >= " " && one <= "~" ? one : ".");

  function stamp({ seconds, micros }, count, before, first) {
    const date = new Date(seconds * 1000);
    const clock = two(date.getUTCHours()) + ":" + two(date.getUTCMinutes()) + ":" + two(date.getUTCSeconds()) + "." + String(micros).padStart(6, "0");
    const gap = (from) => {
      const total = from ? (seconds - from.seconds) * 1e6 + micros - from.micros : 0;
      const whole = Math.floor(total / 1e6);
      return " " + two(Math.floor(whole / 3600)) + ":" + two(Math.floor(whole / 60) % 60) + ":" + two(whole % 60) + "." + String(total % 1e6).padStart(6, "0");
    };
    return [clock, "", seconds + "." + String(micros).padStart(6, "0"), gap(before), date.toISOString().slice(0, 10) + " " + clock, gap(first)][count];
  }

  function dump(packet, opts) {
    const link = opts.has("-e");
    if (link && opts.has("-v")) throw new Fail("this simulated tcpdump can't use -e and -v together");
    return packet.dump[link ? 3 : opts.has("-v") ? 2 : opts.has("-n") ? 1 : 0];
  }

  // The first packet of a connection that's shown has its real numbers. After that they count from there.
  function relative({ bytes }, line, known) {
    const at = look(bytes);
    if (at.proto !== 6) return line;
    const flags = bytes.charCodeAt(at.next + 13);
    let [seq, ack] = [number(bytes, at.next + 4, 4), number(bytes, at.next + 8, 4)];
    const length = Number(/length (\d+)/.exec(line.slice(line.indexOf("Flags")))[1]);
    if (flags & 16) {
      const [here, there] = [at.from + ":" + at.sport, at.to + ":" + at.dport];
      const start = known.get(here + ">" + there);
      if (!start || flags & 2) {
        known.set(here + ">" + there, [seq, ack - 1]);
        known.set(there + ">" + here, [ack - 1, seq]);
      } else [seq, ack] = [(seq - start[0] + 2 ** 32) % 2 ** 32, (ack - start[1] + 2 ** 32) % 2 ** 32];
    }
    return line.replace(/seq \d+(?::\d+)?/, "seq " + seq + (length ? ":" + ((seq + length) % 2 ** 32) : "")).replace(/, ack \d+/, ", ack " + ack);
  }

  // Everything after the Ethernet header, 16 bytes to a line.
  function hexLines(bytes) {
    let out = "";
    for (let at = 0; at < bytes.length; at += 16) {
      const row = bytes.slice(at, at + 16);
      const pairs = hex(row).match(/.{1,4}/g).join(" ");
      out += "\n\t0x" + at.toString(16).padStart(4, "0") + ":  " + pairs.padEnd(39) + "  " + Array.from(row, (one) => (one === " " ? "." : shown(one))).join("");
    }
    return out;
  }
  function plainText(bytes) {
    let out = "\n";
    for (let i = 0; i < bytes.length; i += 1) {
      const one = bytes[i];
      if (one === "\r" && bytes[i + 1] === "\n") continue;
      out += one === "\n" || one === "\t" ? one : shown(one);
    }
    return out;
  }

  add("tcpdump", function (sh, args, io) {
    if (args.includes("--version")) {
      io.out(DATA.tcpdump.join("\n") + "\n");
      return;
    }
    // Options that take a value first, because -c5 and -nnr file are both fine.
    const opts = options(args.filter((arg) => arg !== "--"), "-r -c -w -i -s -G -C -W");
    for (const flag of opts.flags) if (!/^(?:-[rcwisnNvetAXqGCWl#])$|^--number$/.test(flag)) throw new Fail("invalid option -- '" + flag.replace(/^-+/, "") + "'\nThis simulated tcpdump knows -r, -n, -c, -v, -e, -t, -A, -X and -#");
    if (opts.has("-w", "-q")) throw new Fail("this simulated tcpdump doesn't have " + (opts.has("-w") ? "-w" : "-q"));
    if (!opts.has("-r")) throw new Fail("there's no live network here. Read a capture with -r FILE");
    const file = opts.get("-r");
    const found = capture(sh, file, (message) => new Fail(file + ": " + message));
    if (!found) throw new Fail("unknown file format");
    io.err(found.head.replace(found.name, file) + "\n");
    const test = bpf(opts.rest.join(" "));
    const style = Math.min(5, args.join(" ").match(/(?:^|\s)-[a-zA-Z#]*?(t+)/) ? args.filter((arg) => /^-[a-zA-Z#]*$/.test(arg)).join("").replace(/[^t]/g, "").length : 0);
    let left = opts.has("-c") ? Number(opts.get("-c")) : Infinity;
    const seen = new Map();
    let before = null;
    let first = null;
    let count = 0;
    for (const packet of found.packets) {
      if (!left) break;
      if (!test(look(packet.bytes))) continue;
      left -= 1;
      count += 1;
      const time = stamp(packet, style, before, first);
      before = packet;
      first = first || packet;
      const body = packet.bytes.slice(14);
      io.out((opts.has("-#", "--number") ? String(count).padStart(5) + "  " : "") + (time ? time + " " : "") + relative(packet, dump(packet, opts), seen) + (opts.has("-X") ? hexLines(body) : opts.has("-A") ? plainText(body) : "") + "\n");
    }
  }, { pkg: "tcpdump", where: "/usr/bin" });

  // ---------------------------------------------------------------- tshark's filters

  const FIELDS = new Set(captures.flatMap((one) => one.packets.flatMap((packet) => Object.keys(packet.fields))));
  const PROTOCOLS = new Set(captures.flatMap((one) => one.packets.flatMap((packet) => packet.protocols)));
  // Protocols that this can name but that aren't in the captures, so a filter for one finds nothing.
  for (const one of ["ssh", "telnet", "ftp", "ntp", "dhcp", "smb", "smb2", "http2", "pop", "imap", "snmp", "syslog", "igmp"]) PROTOCOLS.add(one);

  // A field of a protocol that's here. It may well be real, so the message can't say that it isn't.
  const familiar = (name) => /^[\w-]+\.[\w.-]+$/.test(name) && (PROTOCOLS.has(name.split(".")[0]) || name.startsWith("frame."));

  const values = (packet, name) => {
    if (name === "tcp.payload") return packet.fields[name] ? [hex(payload(packet))] : [];
    return packet.fields[name] || [];
  };
  function payload({ bytes }) {
    const seen = look(bytes);
    const head = (bytes.charCodeAt(seen.next + 12) >> 4) * 4;
    return bytes.slice(seen.next + head, 14 + number(bytes, 16));
  }
  // The bytes that "http contains ..." and "frame contains ..." look in.
  // An HTTP message can be in several packets. The last one has all of it.
  const whole = (packet, from) => from.packets.filter((one) => one.fields["tcp.stream"] && one.fields["tcp.stream"][0] === packet.fields["tcp.stream"][0] && one.fields["ip.src"][0] === packet.fields["ip.src"][0] && Number(one.fields["frame.number"][0]) <= Number(packet.fields["frame.number"][0]) && one.fields["tcp.payload"]).map(payload).join("");
  const inside = (packet, name) => (name === "frame" ? packet.bytes : /^(?:tcp|udp|ip|icmp)$/.test(name) ? packet.bytes.slice(14) : packet.fields["tcp.payload"] ? whole(packet, captures.find((one) => one.packets.includes(packet))) : packet.bytes.slice(42));

  function displayFilter(source) {
    const tokens = [];
    const finder = /\s*(?:("(?:[^"\\]|\\.)*")|(&&|\|\||[=!<>~]=|===|!==|[()<>!{},&]|[^\s"()<>!{},=&|~]+)|(\S))/gy;
    for (let match; finder.lastIndex < source.length && (match = finder.exec(source)); ) tokens.push({ text: match[1] || match[2] || match[3], at: finder.lastIndex - (match[1] || match[2] || match[3]).length });
    let i = 0;
    const show = (token, message) => new Fail(message + "\n    " + source + "\n    " + " ".repeat(token.at) + "^" + "~".repeat(Math.max(0, token.text.length - 1)), 4);
    const odd = (token) => (token ? show(token, '"' + token.text + '" was unexpected in this context.') : new Fail("Unexpected end of filter expression.", 4));
    const next = (...wanted) => (tokens[i] && wanted.includes(tokens[i].text) ? tokens[i++].text : null);

    const SAME = { eq: "==", ne: "!=", gt: ">", lt: "<", ge: ">=", le: "<=" };
    const truth = { true: 1, false: 0 };
    const plain = (text) => (/^"/.test(text) ? text.slice(1, -1).replace(/\\(.)/g, "$1") : text);
    const numeric = (text) => (text.toLowerCase() in truth ? truth[text.toLowerCase()] : /^(?:0x[0-9a-f]+|-?\d+(?:\.\d+)?)$/i.test(text) ? Number(text) : null);
    // Whether one of a packet's values fits, for ==, and less or more for the others.
    function compare(value, sign, wanted) {
      if (sign === "==") {
        const [net, bits] = wanted.split("/");
        if (bits !== undefined && ip4(net) !== null) return ip4(value) !== null && inNet(ip4(value), ip4(net), Number(bits));
      }
      const [a, b] = [numeric(value), numeric(wanted)];
      if (a !== null && b !== null) return { "==": a === b, ">": a > b, "<": a < b, ">=": a >= b, "<=": a <= b }[sign];
      return { "==": value.toLowerCase() === wanted.toLowerCase() && (value === wanted || /^[0-9a-f:]+$/i.test(value)), ">": value > wanted, "<": value < wanted, ">=": value >= wanted, "<=": value <= wanted }[sign];
    }

    function primary() {
      if (next("!", "not")) {
        const inner = primary();
        return (packet) => !inner(packet);
      }
      if (next("(")) {
        const inner = any();
        if (!next(")")) throw odd(tokens[i]);
        return inner;
      }
      const token = tokens[i];
      if (!token || /^(?:&&|\|\||and|or|[=<>)])/.test(token.text)) throw odd(token);
      i += 1;
      const name = token.text;
      const whole = PROTOCOLS.has(name) || name === "frame";
      if (!whole && !FIELDS.has(name)) {
        if (familiar(name)) throw new Fail("this simulated tshark doesn't have the field " + name, 4);
        throw show(token, '"' + name + '" is not a valid protocol or protocol field.');
      }
      const has = (packet) => (whole ? packet.protocols.includes(name) : values(packet, name).length > 0);
      let sign = tokens[i] && (SAME[tokens[i].text] || tokens[i].text);
      if (!/^(?:==|!=|>|<|>=|<=|contains|matches|~=?|in)$/.test(sign || "")) return has;
      i += 1;
      if (sign === "in") {
        if (!next("{")) throw odd(tokens[i]);
        const set = [];
        while (tokens[i] && !next("}")) if (!next(",")) set.push(plain(tokens[i++].text));
        const ranges = set.map((one) => one.split(".."));
        return (packet) => values(packet, name).some((value) => ranges.some(([low, high]) => (high === undefined ? compare(value, "==", low) : compare(value, ">=", low) && compare(value, "<=", high))));
      }
      const wanted = tokens[i];
      if (!wanted || /^(?:[=<>()!{}]+|&&|\|\|)$/.test(wanted.text)) throw odd(wanted);
      i += 1;
      const value = plain(wanted.text);
      if (sign === "contains") return whole ? (packet) => has(packet) && inside(packet, name).includes(value) : (packet) => values(packet, name).some((one) => (name === "tcp.payload" ? payload(packet) : one).includes(value));
      if (sign === "matches" || sign === "~") {
        let pattern;
        try {
          pattern = new RegExp(value.replace(/^\(\?i\)/, ""), "i");
        } catch {
          throw show(wanted, "Regex compilation error");
        }
        return whole ? (packet) => has(packet) && pattern.test(inside(packet, name)) : (packet) => values(packet, name).some((one) => pattern.test(name === "tcp.payload" ? payload(packet) : one));
      }
      if (whole) throw odd(wanted);
      // "ip.addr != x" is true when none of the addresses is x.
      if (sign === "!=") return (packet) => has(packet) && !values(packet, name).some((one) => compare(one, "==", value));
      return (packet) => values(packet, name).some((one) => compare(one, sign, value));
    }
    const chain = (inner, words, join) => () => {
      let test = inner();
      while (next(...words)) {
        const [a, b] = [test, inner()];
        test = join(a, b);
      }
      return test;
    };
    const all = chain(primary, ["and", "&&"], (a, b) => (packet) => a(packet) && b(packet));
    const any = chain(() => all(), ["or", "||"], (a, b) => (packet) => a(packet) || b(packet));
    if (!tokens.length) return () => true;
    const test = any();
    if (i < tokens.length) throw odd(tokens[i]);
    return test;
  }

  // ---------------------------------------------------------------- tshark

  // The parts of a packet that -O names in full, and only the first line of the others.
  function details({ detail }, only) {
    if (!only) return detail + "\n\n";
    const names = { eth: /^Ethernet/, arp: /^Address Resolution/, ip: /^Internet Protocol Version 4/, ipv6: /^Internet Protocol Version 6/, tcp: /^Transmission Control/, udp: /^User Datagram/, icmp: /^Internet Control Message Protocol(?! v6)/, icmpv6: /^Internet Control Message Protocol v6/, dns: /^Domain Name/, http: /^Hypertext/, tls: /^Transport Layer Security/, smtp: /^Simple Mail/, imf: /^Internet Message Format/, frame: /^Frame/ };
    for (const one of only) if (!names[one]) throw new Fail("this simulated tshark can't show " + one + " with -O");
    let open = false;
    return detail.split("\n").filter((line) => {
      if (/^\S/.test(line)) {
        open = only.some((one) => names[one].test(line));
        return true;
      }
      return open;
    }).join("\n") + "\n\n";
  }

  const SEPARATORS = { "/t": "\t", "/s": " ", "\\t": "\t" };

  add("tshark", function (sh, args, io) {
    const takes = { "-r": 1, "-Y": 1, "-T": 1, "-e": 1, "-E": 1, "-z": 1, "-c": 1, "-O": 1, "--export-objects": 1, "-w": 1, "-i": 1, "-f": 1, "-2": 0, "-n": 0, "-V": 0, "-q": 0, "-Q": 0, "-v": 0, "--version": 0 };
    const opts = {};
    for (let i = 0; i < args.length; i += 1) {
      let flag = args[i];
      let value;
      if (/^--\w/.test(flag)) [flag, value] = [flag.split("=")[0], flag.includes("=") ? flag.slice(flag.indexOf("=") + 1) : undefined];
      else if (/^-[A-Za-z0-9]./.test(flag)) {
        // Joined options, such as -nr file and -c5.
        const [head, rest] = [flag.slice(0, 2), flag.slice(2)];
        if (takes[head]) [flag, value] = [head, rest];
        else {
          args = [...args.slice(0, i), head, "-" + rest, ...args.slice(i + 1)];
          flag = head;
        }
      }
      if (!flag.startsWith("-")) throw new Fail("this simulated tshark takes a display filter with -Y, such as -Y 'dns'");
      if (takes[flag] === undefined || /^-[wif]$/.test(flag)) throw new Fail("this simulated tshark doesn't have " + flag + ". It knows -r, -Y, -T fields, -e, -E, -z, -c, -n, -q, -V, -O and --export-objects");
      if (takes[flag] && value === undefined) {
        i += 1;
        value = args[i];
        if (value === undefined) throw new Fail("option requires an argument -- '" + flag.replace(/^-+/, "") + "'");
      }
      (opts[flag] = opts[flag] || []).push(value);
    }
    const one = (flag) => (opts[flag] ? opts[flag][opts[flag].length - 1] : undefined);
    if (opts["-v"] || opts["--version"]) {
      io.out(DATA.tshark + "\n");
      return;
    }
    const path = one("-r");
    if (path === undefined) throw new Fail("there's no live network here. Read a capture with -r FILE");
    const found = capture(sh, path, (message) => new Fail(/No such/.test(message) ? 'The file "' + path + "\" doesn't exist." : 'You don\'t have permission to read the file "' + path + '".', 3));
    if (!found) throw new Fail('The file "' + path + "\" isn't a capture file in a format TShark understands.", 3);
    const test = displayFilter(one("-Y") || "");
    if (opts["-T"] && !/^(?:fields|text)$/.test(one("-T"))) throw new Fail("this simulated tshark only has -T fields");
    const fields = one("-T") === "fields" ? opts["-e"] || [] : null;
    if (opts["-T"] && fields && !fields.length) throw new Fail('"-Tfields" was specified, but no fields were specified with "-e".');
    if (fields) {
      const bad = fields.filter((name) => !FIELDS.has(name) && !familiar(name));
      if (bad.length) throw new Fail("Some fields aren't valid:\n" + bad.map((name) => "\t" + name + "\n").join("").replace(/\n$/, ""));
      const other = fields.find((name) => !FIELDS.has(name));
      if (other) throw new Fail("this simulated tshark doesn't have the field " + other);
    }
    const settings = Object.fromEntries((opts["-E"] || []).map((text) => [text.split("=")[0], text.slice(text.indexOf("=") + 1)]));
    const between = SEPARATORS[settings.separator] || settings.separator || "\t";
    const joiner = SEPARATORS[settings.aggregator] || settings.aggregator || ",";
    const quote = { d: '"', s: "'" }[settings.quote] || "";
    const pick = { f: (list) => list.slice(0, 1), l: (list) => list.slice(-1) }[settings.occurrence] || ((list) => list);
    const most = one("-c") === undefined ? Infinity : Number(one("-c"));

    if (!opts["-q"]) {
      if (fields && settings.header === "y") io.out(fields.join(between) + "\n");
      if ((opts["-V"] || opts["-O"]) && !found.packets[0].detail) throw new Fail("this simulated tshark only shows details for morning.pcap");
      for (const packet of found.packets.slice(0, most)) {
        if (!test(packet)) continue;
        if (fields) io.out(fields.map((name) => (values(packet, name).length ? quote + pick(values(packet, name)).join(joiner) + quote : "")).join(between) + "\n");
        else if (opts["-V"] || opts["-O"]) io.out(details(packet, one("-O") && one("-O").split(",")));
        else io.out((opts["-n"] ? packet.line : packet.named || packet.line) + "\n");
      }
    }
    for (const wanted of opts["-z"] || []) {
      const follow = /^follow,tcp,ascii,(\d+)$/.exec(wanted);
      if (follow) {
        const text = found.follow[Number(follow[1])];
        if (text === undefined) throw new Fail("follow - Error filtering packets: there's no TCP stream " + follow[1]);
        io.out(text);
      } else if (found.stats[wanted]) io.out(found.stats[wanted]);
      else throw new Fail('this simulated tshark doesn\'t have -z "' + wanted + '". It has ' + Object.keys(found.stats).join("  ") + "  follow,tcp,ascii,NUMBER");
    }
    if (opts["--export-objects"]) {
      const [kind, folder] = one("--export-objects").split(",");
      if (kind !== "http" || !folder) throw new Fail('this simulated tshark can export with --export-objects "http,DIRECTORY"');
      if (!sh.exists(folder)) sh.files.make(sh, folder, "d");
      for (const [name, text] of Object.entries(found.objects)) {
        const bytes = bytesOf(text);
        sh.files.write(sh, folder + "/" + name, bytes);
        sh.files.get(sh, folder + "/" + name).bulk = bytes.length;
      }
    }
  }, { pkg: "wireshark-cli", where: "/usr/bin" });

  // ---------------------------------------------------------------- openssl

  const same = (a, b) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
  const certificate = (sh, path, what) => {
    let text;
    try {
      text = sh.files.read(sh, path);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      throw new Fail("Could not open file or uri for loading " + what + " from " + path + ": " + error.message);
    }
    const found = Object.entries(DATA.openssl.certificates).find(([, { pem }]) => same(pem, text));
    if (!found) throw new Fail("Could not read " + what + " from " + path);
    return found;
  };
  const signedBy = (sh, path) => (path === undefined ? "" : certificate(sh, path, "file of trusted certificates")[0] === "ca" ? "ca" : "");

  const OPENSSL = {
    version(sh, args, io) {
      io.out(DATA.openssl.version);
    },
    x509(sh, args, io) {
      const shows = [];
      let path;
      let quiet = false;
      for (let i = 0; i < args.length; i += 1) {
        if (args[i] === "-in") path = args[(i += 1)];
        else if (args[i] === "-noout") quiet = true;
        else if (args[i] === "-ext") shows.push("-ext " + args[(i += 1)]);
        else if (args[i] === "-sha256") continue;
        else shows.push(args[i] === "-fingerprint" && args.includes("-sha256") ? "-fingerprint -sha256" : args[i]);
      }
      if (path === undefined) throw new Fail("this simulated openssl needs -in FILE");
      const [, { pem, shows: known }] = certificate(sh, path, "certificate");
      for (const one of shows) {
        if (known[one] === undefined) throw new Fail("this simulated openssl x509 doesn't have " + one + ". It has " + Object.keys(known).join("  "));
        io.out(known[one]);
      }
      if (!quiet) io.out(pem);
    },
    verify(sh, args, io) {
      const at = args.indexOf("-CAfile");
      const by = signedBy(sh, at < 0 ? undefined : args[at + 1]);
      let status = 0;
      for (const path of args.filter((arg, i) => !arg.startsWith("-") && !/^-(?:CAfile|attime)$/.test(args[i - 1] || ""))) {
        const [name, { verify }] = certificate(sh, path, "certificate file");
        const [code, out, err] = verify[by].map((one) => (typeof one === "string" ? one.replaceAll(name + ".crt", path) : one));
        io.out(out);
        io.err(err);
        status = status || code;
      }
      return status;
    },
    s_client(sh, args, io) {
      const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
      const [host, port = "4433"] = (value("-connect") || args.find((arg) => /^[\w.]+:\d+$/.test(arg)) || "localhost").split(":");
      const site = DATA.openssl.sites[host];
      const m = sh.m;
      const address = (m.files.text("/etc/hosts").split("\n").find((line) => line.split(/\s+/).slice(1).includes(host)) || "").split(/\s+/)[0];
      if (!site || !address) throw new Fail("getaddrinfo: Name or service not known\nconnect:errno=22");
      if (port !== "443") {
        io.err("Connecting to " + address + "\n");
        throw new Fail("connect: Connection refused\nconnect:errno=111");
      }
      const said = site[signedBy(sh, value("-CAfile"))];
      const mine = (text) => text.replace("Connecting to 127.0.0.1", "Connecting to " + address);
      if (args.includes("-brief")) io.err(mine(said.brief));
      else {
        io.err(mine(said.err));
        io.out(said.out);
      }
    },
    dgst(sh, args, io) {
      const kind = (args.find((arg) => /^-(?:md5|sha1|sha256)$/.test(arg)) || "-sha256").slice(1);
      for (const path of args.filter((arg) => !arg.startsWith("-"))) io.out({ md5: "MD5", sha1: "SHA1", sha256: "SHA2-256" }[kind] + "(" + path + ")= " + RHEL.fileDigest(kind, sh.files.get(sh, path)) + "\n");
    },
  };

  for (const kind of ["md5", "sha1", "sha256"]) OPENSSL[kind] = (sh, args, io) => OPENSSL.dgst(sh, ["-" + kind, ...args], io);

  add("openssl", function (sh, args, io) {
    const [what, ...rest] = args;
    // Its messages don't start with "openssl:", so they're printed here.
    try {
      if (!OPENSSL[what]) throw new Fail(what === undefined ? "this simulated openssl knows " + Object.keys(OPENSSL).join(", ") : "Invalid command '" + what + "'; type \"help\" for a list.\nThis simulated openssl knows " + Object.keys(OPENSSL).join(", "));
      return OPENSSL[what](sh, rest, io);
    } catch (error) {
      if (!(error instanceof Fail)) throw error;
      io.err(error.message + "\n");
      return error.status;
    }
  }, { pkg: "openssl", where: "/usr/bin" });

  // ---------------------------------------------------------------- Looking inside a file

  const raw = (node) => (node.bulk === node.data.length ? node.data : Array.from(new TextEncoder().encode(node.data), (one) => String.fromCharCode(one)).join(""));

  add("xxd", function (sh, args, io) {
    const opts = options(args, "-l -s -c");
    const bytes = opts.rest[0] ? raw(sh.files.get(sh, opts.rest[0])) : io.in || "";
    const start = Number(opts.get("-s") || 0);
    const end = opts.has("-l") ? start + Number(opts.get("-l")) : bytes.length;
    for (let at = start; at < Math.min(end, bytes.length); at += 16) {
      const row = bytes.slice(at, Math.min(at + 16, end));
      io.out(at.toString(16).padStart(8, "0") + ": " + hex(row).match(/.{1,4}/g).join(" ").padEnd(39) + "  " + Array.from(row, shown).join("") + "\n");
    }
  }, { pkg: "vim-enhanced", where: "/usr/bin" });

  add("strings", function (sh, args, io) {
    const opts = options(args, "-n");
    const least = Number(opts.get("-n") || 4);
    for (const path of opts.rest) for (const found of raw(sh.files.get(sh, path)).match(new RegExp("[\\t -~]{" + least + ",}", "g")) || []) io.out(found + "\n");
  }, { pkg: "binutils", where: "/usr/bin" });

  for (const [name, evr, summary, size] of [
    ["tcpdump", "14:4.99.4-9.el10", "A network traffic monitoring tool", 1400],
    ["wireshark-cli", "1:4.4.2-4.el10", "Network traffic analyzer", 128000],
    ["binutils", "2.41-58.el10", "A GNU collection of binary utilities", 27000],
  ]) if (!RHEL.packages.has(name)) RHEL.package({ name, evr, arch: "x86_64", repo: "appstream", download: Math.round(size / 3), size, summary, needs: [], wants: [] });
})(globalThis);
