// A router that answers RESTCONF, for the CCNA Automation labs. It's simulated: a small tree of data in the shape
// of two public YANG models, ietf-interfaces and Cisco-IOS-XE-native. RFC 8040 says how the requests work.
(function (root) {
  "use strict";

  const { RHEL } = root;
  const YANG = "application/yang-data+json";
  const SPACES = { "ietf-interfaces": "urn:ietf:params:xml:ns:yang:ietf-interfaces", "ietf-ip": "urn:ietf:params:xml:ns:yang:ietf-ip", "Cisco-IOS-XE-native": "http://cisco.com/ns/yang/Cisco-IOS-XE-native", "ietf-restconf": "urn:ietf:params:xml:ns:yang:ietf-restconf", "iana-if-type": "urn:ietf:params:xml:ns:yang:iana-if-type" };
  // What names an entry in each list.
  const KEYS = { interface: "name", address: "ip" };
  // The leaves each part of the tree can have, with what goes in them.
  const FIELDS = {
    interface: { name: "string", description: "string", type: "string", enabled: "boolean", "ietf-ip:ipv4": "object", "ietf-ip:ipv6": "object" },
    address: { ip: "string", netmask: "string" },
    "ietf-ip:ipv4": { address: "list" },
    "ietf-ip:ipv6": { address: "list" },
    native: { version: "string", hostname: "string" },
    interfaces: { interface: "list" },
  };

  const bare = (name) => name.replace(/^[^:]*:/, "");
  const error = (status, tag, message, type = "application") => RHEL.apiReply(status, { "ietf-restconf:errors": { error: [{ "error-type": type, "error-tag": tag, ...(message ? { "error-message": message } : {}) }] } }, { "Content-Type": YANG });

  class Wrong extends Error {
    constructor(status, tag, message) {
      super(message);
      Object.assign(this, { status, tag });
    }
  }

  const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // The same data as XML, which is what the router sends unless it's asked for JSON.
  function xml(name, value, space, indent = "") {
    const [, module_, tag] = /^(?:([^:]+):)?(.*)$/.exec(name);
    const here = module_ || space;
    const open = tag + (here !== space ? ' xmlns="' + (SPACES[here] || here) + '"' : "");
    if (Array.isArray(value)) return value.map((one) => xml(name, one, space, indent)).join("");
    if (value && typeof value === "object") {
      const inside = Object.entries(value).map(([key, one]) => xml(key, one, here, indent + "  ")).join("");
      return inside ? indent + "<" + open + ">\n" + inside + indent + "</" + tag + ">\n" : indent + "<" + open + "/>\n";
    }
    const kind = /^([\w-]+):(.+)$/.exec(typeof value === "string" && SPACES[value.split(":")[0]] ? value : "");
    return indent + "<" + open + (kind ? ' xmlns:ianaift="' + SPACES[kind[1]] + '"' : "") + ">" + (kind ? "ianaift:" + kind[2] : escape(value)) + "</" + tag + ">\n";
  }

  // Refuses data that the model doesn't have, as the router does.
  function check(name, value) {
    const fields = FIELDS[name] || FIELDS[bare(name)];
    if (!fields) return;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Wrong(400, "malformed-message", "invalid value for: " + bare(name));
    for (const [key, one] of Object.entries(value)) {
      const kind = fields[key];
      if (!kind) throw new Wrong(400, "malformed-message", "unknown element: " + bare(key) + " in /" + bare(name));
      if (kind === "list") {
        if (!Array.isArray(one)) throw new Wrong(400, "malformed-message", "invalid value for: " + bare(key));
        one.forEach((each) => check(key, each));
      } else if (kind === "object") check(key, one);
      else if (typeof one !== kind) throw new Wrong(400, "invalid-value", "invalid value for: " + bare(key) + ' in /' + bare(name));
      else if ((key === "ip" || key === "netmask") && !/^(?:\d{1,3}\.){3}\d{1,3}$|:/.test(one)) throw new Wrong(400, "invalid-value", '"' + one + '" is not a valid value.');
    }
  }

  // Puts new data over old. Entries in a list are matched by their key.
  function merge(old, more) {
    for (const [key, value] of Object.entries(more)) {
      if (Array.isArray(value) && Array.isArray(old[key])) {
        for (const one of value) {
          const same = old[key].find((each) => each[KEYS[bare(key)]] === one[KEYS[bare(key)]]);
          if (same) merge(same, one);
          else old[key].push(one);
        }
      } else if (value && typeof value === "object" && !Array.isArray(value) && old[key]) merge(old[key], value);
      else old[key] = value;
    }
  }

  function router(world) {
    const port = (name, description, enabled, ip) => ({ name, ...(description ? { description } : {}), type: name.startsWith("Loopback") ? "iana-if-type:softwareLoopback" : "iana-if-type:ethernetCsmacd", enabled, "ietf-ip:ipv4": ip ? { address: [{ ip, netmask: "255.255.255.0" }] } : {}, "ietf-ip:ipv6": {} });
    const data = {
      "ietf-interfaces:interfaces": { interface: [port("GigabitEthernet1", "MANAGEMENT - DON'T CHANGE", true, "192.168.50.30"), port("GigabitEthernet2", "To the switches", true, "10.1.10.1"), port("GigabitEthernet3", "", false)] },
      "Cisco-IOS-XE-native:native": { version: "17.15", hostname: "R1" },
    };

    // Follows a path to { parent, key, value, name, module, list }. `value` is undefined if only the end is missing.
    function find(path) {
      let at = { value: data, module: "", name: "" };
      for (const [index, part] of path.entries()) {
        const [, said, id] = /^([^=]+)(?:=(.*))?$/.exec(part) || [];
        const last = index === path.length - 1;
        if (!said || at.value === undefined || Array.isArray(at.value) || typeof at.value !== "object") throw new Wrong(404, "invalid-value", "uri keypath not found");
        const key = Object.keys(at.value).find((one) => one === said || (index && bare(one) === said)) || said;
        const module_ = said.includes(":") ? said.split(":")[0] : at.module;
        const fields = FIELDS[bare(at.name)] || FIELDS[at.name];
        if (index ? fields && !fields[key] : !data[key]) throw new Wrong(404, "invalid-value", "uri keypath not found");
        let value = at.value[key];
        let parent = at.value;
        let slot = key;
        if (id !== undefined) {
          if (!KEYS[bare(key)]) throw new Wrong(404, "invalid-value", "uri keypath not found");
          parent = at.value[key] = value || [];
          slot = parent.findIndex((one) => one[KEYS[bare(key)]] === decodeURIComponent(id));
          value = slot < 0 ? undefined : parent[slot];
        }
        if (value === undefined && !last) throw new Wrong(404, "invalid-value", "uri keypath not found");
        at = { parent, key: slot, value, name: key, module: module_, id: id === undefined ? undefined : decodeURIComponent(id) };
      }
      return at;
    }

    function handle(request) {
      if (request.path === "/.well-known/host-meta") return { status: 200, headers: { "Content-Type": "application/xrd+xml" }, body: "<XRD xmlns='http://docs.oasis-open.org/ns/xri/xrd-1.0'>\n    <Link rel='restconf' href='/restconf'/>\n</XRD>\n" };
      const [name, password] = RHEL.apiBasic(request) || [];
      if (name !== "dev" || password !== "practice") return error(401, "access-denied", "", "protocol");
      if (request.parts[0] !== "restconf") return { status: 404, headers: { "Content-Type": "text/html" }, body: "<html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center></body></html>\n" };
      const wantsJson = /json/.test(request.header("Accept") || "");
      const give = (label, value) => {
        const space = label.split(":")[0];
        return { status: 200, headers: { "Content-Type": wantsJson ? YANG : "application/yang-data+xml", "Cache-Control": "private, no-cache, must-revalidate, proxy-revalidate" }, body: wantsJson ? JSON.stringify({ [label]: value }, null, 2) + "\n" : xml(label, value, "") .replace(' xmlns="' + space + '"', ' xmlns="' + (SPACES[space] || space) + '"') };
      };
      // The path as it was sent, so "%2F" in an interface's name isn't taken for a slash.
      const path = request.path.split("/").filter(Boolean).slice(1);
      if (!path.length) return give("ietf-restconf:restconf", { data: {}, operations: {}, "yang-library-version": "2016-06-21" });
      if (path[0] !== "data") return error(404, "invalid-value", "uri keypath not found");
      if (path.length === 1) return error(405, "operation-not-supported", "Read one part of the data, such as /restconf/data/ietf-interfaces:interfaces");
      try {
        const at = find(path.slice(1));
        const { method } = request;
        const label = (at.name.includes(":") ? "" : at.module + ":") + at.name;
        if (method === "OPTIONS") return { status: 200, headers: { Allow: "DELETE, GET, HEAD, PATCH, POST, PUT, OPTIONS" }, body: "" };
        if (method === "GET" || method === "HEAD") {
          if (at.value === undefined) throw new Wrong(404, "invalid-value", "uri keypath not found");
          let { value } = at;
          const fields = request.query.get("fields");
          if (fields && value && typeof value === "object" && !Array.isArray(value)) value = Object.fromEntries(Object.entries(value).filter(([key]) => fields.split(";").some((one) => one === key || one === bare(key))));
          return give(label, value);
        }
        if (method === "DELETE") {
          if (at.value === undefined) throw new Wrong(404, "invalid-value", "uri keypath not found");
          if (/^GigabitEthernet/.test(at.id || "")) throw new Wrong(400, "invalid-value", "inconsistent value: Device refused one or more commands");
          if (Array.isArray(at.parent)) at.parent.splice(at.key, 1);
          else delete at.parent[at.key];
          return { status: 204, headers: {}, body: "" };
        }
        if (!["PUT", "PATCH", "POST"].includes(method)) return error(405, "operation-not-supported", "");
        if (!/^application\/yang-data\+json/.test(request.header("Content-Type") || "")) return error(415, "malformed-message", "Unsupported media type");
        if (request.broken || !request.json || typeof request.json !== "object") throw new Wrong(400, "malformed-message", "the JSON in the body isn't valid");
        const [[sent, given] = []] = Object.entries(request.json);
        if (method === "POST") {
          const list = bare(sent || "");
          if (!at.value || (FIELDS[bare(at.name)] || {})[list] !== "list") throw new Wrong(400, "malformed-message", "unknown element: " + list);
          const one = Array.isArray(given) ? given[0] : given;
          check(list, one);
          const key = one && one[KEYS[list]];
          if (!key) throw new Wrong(400, "missing-element", "missing element: " + KEYS[list] + " in /" + list);
          at.value[list] = at.value[list] || [];
          if (at.value[list].some((each) => each[KEYS[list]] === key)) return error(409, "data-exists", "object already exists: /" + list + "[" + KEYS[list] + "='" + key + "']");
          at.value[list].push({ ...one });
          return { status: 201, headers: { Location: "https://" + (request.header("Host") || "router1.lab.example.com") + request.path + "/" + list + "=" + encodeURIComponent(key) }, body: "" };
        }
        if (bare(sent || "") !== bare(at.name)) throw new Wrong(400, "malformed-message", "unknown element: " + bare(sent || "") + ". The body has to start with " + label);
        const value = Array.isArray(given) && at.id !== undefined ? given[0] : given;
        if (value && typeof value === "object") check(at.name, value);
        if (at.id !== undefined && value[KEYS[bare(at.name)]] !== undefined && value[KEYS[bare(at.name)]] !== at.id) throw new Wrong(400, "invalid-value", "the name in the body isn't the one in the URL");
        if (method === "PATCH") {
          if (at.value === undefined) throw new Wrong(404, "invalid-value", "uri keypath not found");
          if (typeof at.value === "object") merge(at.value, value);
          else at.parent[at.key] = value;
          return { status: 204, headers: {}, body: "" };
        }
        const made = at.value === undefined;
        if (Array.isArray(at.parent)) {
          if (made) at.parent.push({ ...value });
          else at.parent[at.key] = { ...value };
        } else at.parent[at.key] = value;
        return { status: made ? 201 : 204, headers: made ? { Location: "https://" + request.header("Host") + request.path } : {}, body: "" };
      } catch (problem) {
        if (!(problem instanceof Wrong)) throw problem;
        return error(problem.status, problem.tag, problem.message);
      }
    }
    return { host: "router1.lab.example.com", address: "192.168.50.30", ports: { 443: "https" }, certificate: "self-signed certificate", server: "openresty", data, handle };
  }

  RHEL.apis.router = router;
})(typeof globalThis === "undefined" ? window : globalThis);
