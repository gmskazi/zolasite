// The web APIs in the CCNA Automation labs, and the curl that talks to them. Every one is simulated: nothing here
// contacts Cisco, and the devices, keys and people are made up. The paths and field names are the ones in each
// product's public documentation.
//
// A lab lists the ones it needs, as `apis = ["inventory", "meraki"]`. Python (dev-python.js) and curl both reach
// them the same way:
//
//   RHEL.dial(machine, "api.meraki.com", 443)     // { why } if it can't connect
//   RHEL.certificate(machine, host, port)         // "" if it's trusted, or what's wrong with it
//   RHEL.send(machine, { host, port, tls, method, path, headers, body })   // { status, name, headers, body }
(function (root) {
  "use strict";

  const { RHEL } = root;
  const { Fail, add, options } = RHEL;

  const NAMES = { 200: "OK", 201: "Created", 202: "Accepted", 204: "No Content", 301: "Moved Permanently", 302: "Found", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 406: "Not Acceptable", 409: "Conflict", 415: "Unsupported Media Type", 422: "Unprocessable Content", 429: "Too Many Requests", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable" };

  // ---------------------------------------------------------------- Helpers for an API

  // What came in, taken apart: { method, path, parts, query, headers, body, json, header(name) }.
  function read({ method, path, headers, body }) {
    const [route, search = ""] = path.split("?");
    const header = (name) => (headers.find(([one]) => one.toLowerCase() === name.toLowerCase()) || [])[1];
    const request = { method, path: route, parts: route.split("/").filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(search), headers, header, body };
    try {
      request.json = body ? JSON.parse(body) : undefined;
    } catch (error) {
      request.broken = true;
    }
    return request;
  }

  const reply = (status, data, headers = {}) => ({ status, headers: { ...(data === undefined ? {} : { "Content-Type": "application/json" }), ...headers }, body: data === undefined ? "" : typeof data === "string" ? data : JSON.stringify(data) });

  // The name and password in an "Authorization: Basic" header.
  function basic(request) {
    const [, coded] = /^Basic\s+(\S+)$/i.exec(request.header("Authorization") || "") || [];
    try {
      const [name, ...rest] = atob(coded || "").split(":");
      return coded ? [name, rest.join(":")] : null;
    } catch (error) {
      return null;
    }
  }
  const bearer = (request) => (/^Bearer\s+(\S+)$/i.exec(request.header("Authorization") || "") || [])[1];

  // ---------------------------------------------------------------- The practice inventory

  const KEYS = { "lab-key-write": true, "lab-key-read": false };
  const SITES = ["perth", "sydney"];
  const ROLES = ["access", "core", "router", "firewall"];

  function inventory(world) {
    const devices = [
      { id: 1, name: "SW1", site: "perth", role: "access", ip: "10.1.0.11", vlans: [10, 20], managed: true },
      { id: 2, name: "SW2", site: "perth", role: "access", ip: "10.1.0.12", vlans: [10, 30], managed: true },
      { id: 3, name: "SW3", site: "sydney", role: "core", ip: "10.2.0.11", vlans: [10, 20, 30], managed: false },
      { id: 4, name: "R1", site: "perth", role: "router", ip: "10.1.0.1", vlans: [], managed: true },
      { id: 5, name: "R2", site: "sydney", role: "router", ip: "10.2.0.1", vlans: [], managed: true },
      { id: 6, name: "FW1", site: "sydney", role: "firewall", ip: "10.2.0.2", vlans: [], managed: false },
    ];
    let next = 7;
    const tokens = new Set();
    let times = [];
    const wrong = (status, error, headers) => reply(status, { error }, headers);

    // What's wrong with a device somebody sent, or "".
    function problem(one, whole) {
      if (!one || typeof one !== "object" || Array.isArray(one)) return "the body has to be a JSON object";
      const extra = Object.keys(one).find((name) => !["name", "site", "role", "ip", "vlans", "managed"].includes(name));
      if (extra) return "unknown field: " + extra;
      const missing = whole && ["name", "site", "role", "ip"].find((name) => one[name] === undefined);
      if (missing) return "missing field: " + missing;
      if (one.name !== undefined && (typeof one.name !== "string" || !one.name)) return "name has to be a string";
      if (one.site !== undefined && !SITES.includes(one.site)) return "site has to be one of: " + SITES.join(", ");
      if (one.role !== undefined && !ROLES.includes(one.role)) return "role has to be one of: " + ROLES.join(", ");
      if (one.ip !== undefined && !/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/.test(String(one.ip))) return "ip isn't an IPv4 address";
      if (one.vlans !== undefined && !(Array.isArray(one.vlans) && one.vlans.every((id) => Number.isInteger(id) && id > 0 && id < 4095))) return "vlans has to be a list of numbers from 1 to 4094";
      if (one.managed !== undefined && typeof one.managed !== "boolean") return "managed has to be true or false";
      return "";
    }

    return {
      host: "api.lab.example.com", address: "203.0.113.20", ports: { 443: "https", 80: "moved" }, server: "lab-inventory", devices,
      handle(request) {
        const [version, kind, id] = request.parts;
        if (version !== "v1") return wrong(404, "no such path: " + request.path);
        if (kind === "token") {
          if (request.method !== "POST") return wrong(405, "use POST", { Allow: "POST" });
          const [name, password] = basic(request) || [];
          if (name !== "dev" || password !== "practice") return wrong(401, "wrong user name or password", { "WWW-Authenticate": 'Basic realm="inventory"' });
          const token = "tok-" + world.hex(12);
          tokens.add(token);
          return reply(200, { token, expires_in: 3600 });
        }
        const key = request.header("X-API-Key");
        const may = tokens.has(bearer(request)) ? true : KEYS[key];
        if (may === undefined) return wrong(401, key || bearer(request) ? "that key isn't valid" : "send a key in X-API-Key, or a token in Authorization");
        // Ten requests in ten seconds is the most it takes.
        times = times.filter((time) => world.now - time < 10000);
        if (times.length >= 10) return wrong(429, "slow down: 10 requests in 10 seconds is the limit", { "Retry-After": String(Math.max(1, Math.ceil((10000 - (world.now - times[0])) / 1000))) });
        times.push(world.now);
        if (kind !== "devices" || request.parts.length > 3) return wrong(404, "no such path: " + request.path);
        const allowed = id === undefined ? ["GET", "HEAD", "POST"] : ["GET", "HEAD", "PUT", "PATCH", "DELETE"];
        if (!allowed.includes(request.method)) return wrong(405, request.method + " isn't allowed on " + request.path, { Allow: allowed.join(", ") });
        if (!["GET", "HEAD"].includes(request.method) && !may) return wrong(403, "this key can only read");
        const found = devices.find((one) => String(one.id) === id);
        if (id !== undefined && !found) return wrong(404, "no device with id " + id);
        if (["POST", "PUT", "PATCH"].includes(request.method)) {
          if (!/^application\/json\b/.test(request.header("Content-Type") || "")) return wrong(415, "send Content-Type: application/json");
          if (request.broken || request.json === undefined) return wrong(400, "the body isn't valid JSON");
          const bad = problem(request.json, request.method !== "PATCH");
          if (bad) return wrong(400, bad);
          if (devices.some((one) => one.name === request.json.name && one !== found)) return wrong(409, "there's already a device called " + request.json.name);
        }
        if (request.method === "POST") {
          const made = { id: next, vlans: [], managed: false, ...request.json };
          next += 1;
          devices.push(made);
          return reply(201, made, { Location: "/v1/devices/" + made.id });
        }
        if (request.method === "PUT") {
          for (const name of Object.keys(found)) if (name !== "id") delete found[name];
          Object.assign(found, { vlans: [], managed: false }, request.json);
          return reply(200, found);
        }
        if (request.method === "PATCH") return reply(200, Object.assign(found, request.json));
        if (request.method === "DELETE") {
          devices.splice(devices.indexOf(found), 1);
          return reply(204);
        }
        if (found) return reply(200, found);
        for (const name of request.query.keys()) if (!["site", "role", "name", "limit", "offset"].includes(name)) return wrong(400, "unknown filter: " + name);
        const all = devices.filter((one) => ["site", "role", "name"].every((name) => !request.query.has(name) || one[name] === request.query.get(name)));
        const limit = Number(request.query.get("limit") || 50);
        const offset = Number(request.query.get("offset") || 0);
        if (!(limit > 0 && limit <= 50) || !(offset >= 0)) return wrong(400, "limit has to be from 1 to 50");
        return reply(200, { total: all.length, devices: all.slice(offset, offset + limit) });
      },
    };
  }

  // ---------------------------------------------------------------- Meraki

  const MERAKI_KEY = "practice-key-not-real";
  const ORG = "549236";
  const NETWORKS = [
    { id: "L_646829496481105433", organizationId: ORG, name: "Perth office", productTypes: ["appliance", "switch", "wireless"], timeZone: "Australia/Perth", tags: ["perth"], enrollmentString: null, url: "https://n1.meraki.com/Perth-office/n/lab1/manage/usage/list", notes: "", isBoundToConfigTemplate: false },
    { id: "L_646829496481105434", organizationId: ORG, name: "Sydney office", productTypes: ["switch", "wireless"], timeZone: "Australia/Sydney", tags: ["sydney"], enrollmentString: null, url: "https://n1.meraki.com/Sydney-office/n/lab2/manage/usage/list", notes: "", isBoundToConfigTemplate: false },
  ];

  function meraki(world) {
    const device = (name, serial, mac, model, productType, network, lanIp, firmware) => ({ name, serial, mac, networkId: NETWORKS[network].id, productType, model, address: "", lat: -31.95, lng: 115.86, notes: "", tags: [], lanIp, configurationUpdatedAt: "2027-02-01T02:14:09Z", firmware, url: "https://n1.meraki.com/" + NETWORKS[network].name.replace(" ", "-") + "/n/lab" + (network + 1) + "/manage/nodes/new_list/" + parseInt(mac.replace(/:/g, ""), 16), details: [] });
    const devices = [
      device("perth-fw", "Q2XX-AAAA-0001", "00:11:22:33:44:01", "MX85", "appliance", 0, "10.1.0.1", "wired-19-1"),
      device("perth-sw1", "Q2XX-AAAA-0002", "00:11:22:33:44:02", "MS130-24P", "switch", 0, "10.1.0.11", "switch-17-1"),
      device("perth-ap1", "Q2XX-AAAA-0003", "00:11:22:33:44:03", "MR46", "wireless", 0, "10.1.0.21", "wireless-31-1"),
      device("sydney-sw1", "Q2XX-BBBB-0001", "00:11:22:33:55:01", "MS130-24P", "switch", 1, "10.2.0.11", "switch-17-1"),
      device("sydney-ap1", "Q2XX-BBBB-0002", "00:11:22:33:55:02", "MR46", "wireless", 1, "10.2.0.21", "wireless-31-1"),
    ];
    const client = (id, mac, ip, description, vlan, status, ssid, recent) => ({ id, mac, ip, ip6: null, description, firstSeen: "2027-01-11T01:02:03Z", lastSeen: "2027-02-08T09:21:00Z", manufacturer: null, os: null, user: null, vlan: String(vlan), namedVlan: null, ssid, switchport: ssid ? null : "5", wirelessCapabilities: ssid ? "802.11ax - 2.4 and 5 GHz" : "", smInstalled: false, recentDeviceMac: devices[recent].mac, recentDeviceName: devices[recent].name, recentDeviceSerial: devices[recent].serial, recentDeviceConnection: ssid ? "Wireless" : "Wired", status, usage: { sent: 138.4, recv: 61.7, total: 200.1 }, notes: null, groupPolicy8021x: null, adaptivePolicyGroup: null, deviceTypePrediction: null, pskGroup: null });
    const clients = { [NETWORKS[0].id]: [client("k74272e", "22:33:44:55:66:01", "10.1.10.31", "kim-laptop", 10, "Online", "Staff", 2), client("k74272f", "22:33:44:55:66:02", "10.1.20.8", "front-printer", 20, "Online", null, 1), client("k742730", "22:33:44:55:66:03", "10.1.10.44", "sam-phone", 10, "Offline", "Staff", 2)], [NETWORKS[1].id]: [client("k84272e", "22:33:44:55:77:01", "10.2.10.12", "lee-laptop", 10, "Online", "Staff", 4)] };
    const wrong = (status, ...errors) => reply(status, { errors });

    // A page of a list, with the Link header that says where the next one is.
    function page(request, list, key, usual, most) {
      const size = Number(request.query.get("perPage") || usual);
      if (!(size >= 3 && size <= most)) return wrong(400, "'perPage' must be between 3 and " + most);
      const after = request.query.get("startingAfter");
      const from = after ? list.findIndex((one) => one[key] === after) + 1 : 0;
      const some = list.slice(from, from + size);
      const at = "https://api.meraki.com" + request.path + "?perPage=" + size;
      const links = ["<" + at + "&startingAfter=0>; rel=first"];
      if (from + size < list.length) links.push("<" + at + "&startingAfter=" + some[some.length - 1][key] + ">; rel=next");
      return reply(200, some, { Link: links.join(", ") });
    }

    return {
      host: "api.meraki.com", address: "203.0.113.30", ports: { 443: "https" }, server: "nginx", devices, clients,
      handle(request) {
        const [api, version, kind, id, what] = request.parts;
        if (api !== "api" || version !== "v1") return reply(404);
        const key = bearer(request) || request.header("X-Cisco-Meraki-API-Key");
        if (key !== MERAKI_KEY) return wrong(401, "No valid authentication method found");
        if (kind === "organizations") {
          if (!id && request.method === "GET") return reply(200, [{ id: ORG, name: "Practice organization", url: "https://n1.meraki.com/o/lab/manage/organization/overview", api: { enabled: true }, licensing: { model: "co-term" }, cloud: { region: { name: "Asia" } }, management: { details: [] } }]);
          if (id && id !== ORG) return reply(404);
          if (request.method !== "GET") return reply(404);
          if (!what) return reply(200, { id: ORG, name: "Practice organization" });
          if (what === "networks") return page(request, NETWORKS, "id", 1000, 100000);
          if (what === "devices") {
            const types = request.query.getAll("productTypes[]");
            const networks = request.query.getAll("networkIds[]");
            return page(request, devices.filter((one) => (!types.length || types.includes(one.productType)) && (!networks.length || networks.includes(one.networkId))), "serial", 1000, 5000);
          }
        }
        if (kind === "networks") {
          const network = NETWORKS.find((one) => one.id === id);
          if (!network || request.method !== "GET") return reply(404);
          if (!what) return reply(200, network);
          if (what === "devices") return reply(200, devices.filter((one) => one.networkId === id));
          if (what === "clients") return page(request, clients[id], "id", 10, 5000);
        }
        if (kind === "devices" && id) {
          const found = devices.find((one) => one.serial === id);
          if (!found || what) return reply(404);
          if (request.method === "GET") return reply(200, found);
          if (request.method === "PUT") {
            if (request.broken) return wrong(400, "The JSON in the request body isn't valid");
            for (const name of ["name", "tags", "notes", "address"]) if (request.json && request.json[name] !== undefined) found[name] = request.json[name];
            return reply(200, found);
          }
        }
        return reply(404);
      },
    };
  }

  // ---------------------------------------------------------------- Catalyst Center

  function catalyst(world) {
    const tokens = new Set();
    const device = (n, hostname, type, family, role, ip, platformId, upTime, reachable) => ({ hostname, managementIpAddress: ip, macAddress: "00:aa:bb:cc:dd:0" + n, serialNumber: "FOC0000X00" + n, platformId, type, family, series: family === "Routers" ? "Cisco Catalyst 8000V Edge Platform" : "Cisco Catalyst 9300 Series Switches", role, roleSource: "AUTO", softwareType: "IOS-XE", softwareVersion: "17.15.3", upTime, uptimeSeconds: 0, reachabilityStatus: reachable ? "Reachable" : "Unreachable", reachabilityFailureReason: reachable ? "" : "SNMP Connectivity Failed", collectionStatus: reachable ? "Managed" : "Partial Collection Failure", managementState: "Managed", interfaceCount: "0", snmpContact: "", snmpLocation: "", tagCount: "0", id: "5f3c2d1e-0000-4a00-8a00-00000000000" + n, instanceUuid: "5f3c2d1e-0000-4a00-8a00-00000000000" + n });
    const devices = [
      device(1, "perth-dist1", "Cisco Catalyst 9300 Switch", "Switches and Hubs", "DISTRIBUTION", "10.1.0.2", "C9300-24P", "41 days, 3:12:40.00", true),
      device(2, "perth-access1", "Cisco Catalyst 9300 Switch", "Switches and Hubs", "ACCESS", "10.1.0.3", "C9300-48P", "12 days, 22:01:09.00", true),
      device(3, "perth-access2", "Cisco Catalyst 9300 Switch", "Switches and Hubs", "ACCESS", "10.1.0.4", "C9300-48P", "0 days, 0:00:00.00", false),
      device(4, "perth-edge1", "Cisco Catalyst 8000V Edge Software", "Routers", "BORDER ROUTER", "10.1.0.1", "C8000V", "88 days, 9:44:21.00", true),
    ];
    const wrong = (status, errorCode, message) => reply(status, { response: { errorCode, message }, version: "1.0" });
    return {
      host: "catalyst.lab.example.com", address: "192.168.50.40", ports: { 443: "https" }, certificate: "self-signed certificate", server: "webserver", devices,
      handle(request) {
        if (request.path === "/dna/system/api/v1/auth/token") {
          if (request.method !== "POST") return wrong(405, "METHOD_NOT_ALLOWED", "Use POST");
          const [name, password] = basic(request) || [];
          if (name !== "dev" || password !== "practice") return reply(401, { error: "Authentication has failed. Please provide valid credentials." });
          const token = "practice." + world.hex(24) + "." + world.hex(16);
          tokens.add(token);
          return reply(200, { Token: token });
        }
        if (!tokens.has(request.header("X-Auth-Token"))) return reply(401, { error: "Authentication has failed. Please provide valid credentials." });
        const rest = /^\/dna\/intent\/api\/v1\/network-device(?:\/([^/]+))?$/.exec(request.path);
        if (!rest || request.method !== "GET") return wrong(404, "NCRS_404", "Resource not found: " + request.path);
        if (rest[1] === "count") return reply(200, { response: devices.length, version: "1.0" });
        if (rest[1]) {
          const one = devices.find(({ id }) => id === rest[1]);
          return one ? reply(200, { response: one, version: "1.0" }) : wrong(404, "NCND00001", "No resource found with id: " + rest[1]);
        }
        const fits = (one) => [...request.query].every(([name, value]) => ["offset", "limit"].includes(name) || String(one[name]) === value || new RegExp("^" + value.replace(/[^\w.*-]/g, "\\$&") + "$").test(String(one[name])));
        const offset = Math.max(1, Number(request.query.get("offset") || 1));
        return reply(200, { response: devices.filter(fits).slice(offset - 1, offset - 1 + Number(request.query.get("limit") || 500)), version: "1.0" });
      },
    };
  }

  // ---------------------------------------------------------------- Webex

  const WEBEX_TOKEN = "practice-token-not-real";
  const ref = (kind, id) => btoa("ciscospark://us/" + kind + "/" + id).replace(/=+$/, "");

  function webex(world) {
    const me = { id: ref("PEOPLE", "lab-bot"), emails: ["netbot@webex.bot"], displayName: "Netbot", type: "bot", created: "2027-01-04T00:00:00.000Z" };
    const time = () => new Date(world.now).toISOString();
    const rooms = [{ id: ref("ROOM", "lab-1"), title: "Network alerts", type: "group", isLocked: false, lastActivity: "2027-02-08T08:00:00.000Z", creatorId: me.id, created: "2027-01-05T00:00:00.000Z", isPublic: false }];
    const messages = [];
    const memberships = [{ id: ref("MEMBERSHIP", "lab-1"), roomId: rooms[0].id, personId: me.id, personEmail: me.emails[0], personDisplayName: me.displayName, isModerator: false, created: rooms[0].created }];
    const wrong = (status, message) => reply(status, { message, errors: [{ description: message }], trackingId: "ROUTER_" + world.hex(8).toUpperCase() });
    let count = 1;
    return {
      host: "webexapis.com", address: "203.0.113.40", ports: { 443: "https" }, server: "envoy", rooms, messages, memberships,
      handle(request) {
        const [version, kind, id] = request.parts;
        if (bearer(request) !== WEBEX_TOKEN) return wrong(401, "The request requires a valid access token set in the Authorization request header.");
        const missing = wrong(404, "The requested resource could not be found.");
        const lists = { rooms, messages, memberships };
        if (version !== "v1") return missing;
        if (kind === "people" && id === "me" && request.method === "GET") return reply(200, me);
        const list = lists[kind];
        if (!list) return missing;
        // The SDK sends some messages as a form, and everything else is JSON.
        const form = /multipart\/form-data|x-www-form-urlencoded/.test(request.header("Content-Type") || "");
        const said = form ? Object.fromEntries(new URLSearchParams(request.body)) : request.json || {};
        if (request.method === "GET" && !id) {
          const room = request.query.get("roomId");
          if (kind === "messages" && !room) return wrong(400, "roomId is required.");
          return reply(200, { items: [...list].filter((one) => !room || one.roomId === room).slice(kind === "messages" ? -50 : 0)[kind === "messages" ? "reverse" : "slice"]() });
        }
        const found = list.find((one) => one.id === id);
        if (id && !found) return missing;
        if (request.method === "GET") return reply(200, found);
        if (request.method === "DELETE" && found) {
          list.splice(list.indexOf(found), 1);
          return reply(204);
        }
        if (request.method !== "POST" || id) return wrong(405, "Method not allowed.");
        if (request.broken && !form) return wrong(400, "The request could not be understood by the server due to malformed syntax.");
        count += 1;
        if (kind === "rooms") {
          if (!said.title) return wrong(400, "title is required.");
          const room = { id: ref("ROOM", "lab-" + count), title: said.title, type: "group", isLocked: false, lastActivity: time(), creatorId: me.id, created: time(), isPublic: false };
          rooms.push(room);
          memberships.push({ id: ref("MEMBERSHIP", "lab-" + count), roomId: room.id, personId: me.id, personEmail: me.emails[0], personDisplayName: me.displayName, isModerator: false, created: time() });
          return reply(200, room);
        }
        if (said.roomId && !rooms.some((one) => one.id === said.roomId)) return wrong(404, "Could not find a room with provided ID.");
        if (kind === "messages") {
          if (!said.roomId && !said.toPersonEmail && !said.toPersonId) return wrong(400, "One of the following must be non-null: roomId, toPersonId or toPersonEmail");
          if (!said.text && !said.markdown && !said.files) return wrong(400, "Message text, markdown or files must be specified.");
          const made = { id: ref("MESSAGE", "lab-" + count), roomId: said.roomId || ref("ROOM", "direct-" + count), roomType: said.roomId ? "group" : "direct", text: said.text || said.markdown.replace(/[*_`]/g, ""), ...(said.markdown ? { markdown: said.markdown } : {}), ...(said.toPersonEmail ? { toPersonEmail: said.toPersonEmail } : {}), personId: me.id, personEmail: me.emails[0], created: time() };
          messages.push(made);
          return reply(200, made);
        }
        if (!said.roomId) return wrong(400, "roomId is required.");
        if (!said.personEmail && !said.personId) return wrong(400, "personEmail or personId is required.");
        if (memberships.some((one) => one.roomId === said.roomId && one.personEmail === said.personEmail)) return wrong(409, "Person is already in the room.");
        const made = { id: ref("MEMBERSHIP", "lab-" + count), roomId: said.roomId, personId: ref("PEOPLE", "lab-" + count), personEmail: said.personEmail, personDisplayName: (said.personEmail || "").split("@")[0], isModerator: Boolean(said.isModerator), created: time() };
        memberships.push(made);
        return reply(200, made);
      },
    };
  }

  // ---------------------------------------------------------------- Getting there

  const APIS = { inventory, meraki, catalyst, webex };

  function addApis(world, names) {
    world.apis = new Map();
    world.names = [...(world.names || [])];
    for (const name of names) {
      if (!APIS[name]) throw new Error("No API called " + name + " in dev-web.js");
      const one = APIS[name](world);
      world.apis.set(one.host, one);
      world.apis.set(one.address, one);
      world.names.push([one.host, one.address]);
    }
  }
  // A container's web server, if this machine sends that port to one.
  const inBox = (m, host, port) => (RHEL.dockerSite && m.listening.get(Number(port)) === "docker-proxy" && (["localhost", "127.0.0.1"].includes(host) || lookup(m, host) === lookup(m, m.hostname)));
  const apiAt = (m, host) => (m.world.apis || new Map()).get(host) || (() => { const found = RHEL.resolve(m, host); return found && (m.world.apis || new Map()).get(found.address); })();

  const lookup = (m, host) => (RHEL.resolve(m, host) || {}).address;

  function dial(m, host, port) {
    const api = apiAt(m, host);
    if (!api && inBox(m, host, port)) return { address: "127.0.0.1" };
    if (!api) return RHEL.connect(m, host, { port });
    if (!lookup(m, host)) return { why: "noname" };
    if (!RHEL.routeTo(m, api.address)) return { why: "unreachable", address: api.address };
    return { address: api.address, api, ...(api.down ? { why: "timeout" } : api.ports[port] ? {} : { why: "refused" }) };
  }

  const certificate = (m, host, port) => { const api = apiAt(m, host); return api && api.ports[port] === "https" ? api.certificate || "" : "none"; };

  // Sends a request that has already connected. Gives { status, name, headers, body }, with headers as pairs.
  function send(m, { host, port, tls, method, path, headers, body }) {
    const api = apiAt(m, host);
    let answer;
    if (!api && inBox(m, host, port)) {
      answer = RHEL.dockerSite(m, Number(port), path);
      if (answer.reset) return answer;
    } else if (!api) {
      if (!["GET", "HEAD"].includes(method)) answer = { status: 405, headers: { "Content-Type": "text/html", Allow: "GET, HEAD" }, body: "" };
      else {
        const page = RHEL.webPage(m, "http://" + host + ":" + port + path);
        answer = { status: page.status, headers: { "Content-Type": page.type, Server: page.server }, body: page.body };
      }
    } else if (api.ports[port] === "https" && !tls) answer = { status: 400, headers: { "Content-Type": "text/html" }, body: "<html><body><h1>400 Bad Request</h1><p>The plain HTTP request was sent to HTTPS port</p></body></html>\n" };
    else if (api.ports[port] === "moved") answer = { status: 301, headers: { Location: "https://" + api.host + path }, body: "" };
    else answer = api.handle(read({ method, path, headers, body }), m);
    return { status: answer.status, name: NAMES[answer.status] || "", headers: [["Date", new Date(m.world.now).toUTCString()], ...(api ? [["Server", api.server]] : []), ...Object.entries(answer.headers)], body: answer.body };
  }

  // What an API holds, one thing on each line. Only a lab's own checks can use it.
  add("api-state", function (sh, args, io) {
    if (!sh.world.checking) throw new RHEL.Fail("bash: api-state: command not found", 127);
    const api = [...sh.world.apis.values()].find((one) => one.host.startsWith(args[0]));
    const held = [api.devices, api.rooms, api.messages, api.memberships, api.data && api.data["ietf-interfaces:interfaces"].interface].filter(Boolean).flat();
    io.out(held.map((one) => JSON.stringify(one) + "\n").join(""));
    return 0;
  }, { builtin: true, bare: true });

  // ---------------------------------------------------------------- curl

  const plain = RHEL.commands.get("curl");
  const TAKES = "-o --output -H --header -u --user -X --request -d --data --data-raw --data-urlencode --json -m --max-time --connect-timeout -A --user-agent -w --write-out --cacert";

  add("curl", function (sh, args, io) {
    const { m, world } = sh;
    const opts = options(args, TAKES);
    const url = /^(?:(https?):\/\/)?([^/:?#]+)(?::(\d+))?([^#]*)/.exec(opts.rest[0] || "");
    if (!url || opts.rest.length !== 1 || (!apiAt(m, url[2]) && !inBox(m, url[2], url[3] || 80))) return plain.run(sh, args, io);

    const all = (...names) => names.flatMap((name) => opts.all[name] || []);
    const said = (...names) => opts.has(...names);
    const quiet = said("-s", "--silent");
    const stop = (status, message, more = "") => {
      if (!quiet || said("-S", "--show-error")) io.err("curl: (" + status + ") " + message + "\n" + more);
      return status;
    };
    const file = (text) => (text.startsWith("@") ? (text === "@-" ? io.in : sh.files.read(sh, text.slice(1)).replace(/\r?\n/g, "")) : text);
    const json = all("--json").map((text) => (text.startsWith("@") ? sh.files.read(sh, text.slice(1)) : text)).join("");
    const data = [...all("-d", "--data").map(file), ...all("--data-raw"), ...all("--data-urlencode").map((text) => { const [name, ...rest] = text.split("="); return rest.length ? name + "=" + encodeURIComponent(rest.join("=")) : encodeURIComponent(text); })].join("&");
    const asQuery = said("-G", "--get");
    const body = asQuery ? "" : json || data;
    const hasBody = !asQuery && (opts.has("--json", "-d", "--data", "--data-raw", "--data-urlencode"));

    let [, scheme = "http", host, port, path] = url;
    path = path || "/";
    if (path.startsWith("?")) path = "/" + path;
    if (asQuery && data) path += (path.includes("?") ? "&" : "?") + data;
    let method = (opts.get("-X", "--request") || (said("-I", "--head") ? "HEAD" : hasBody ? "POST" : "GET"));
    const mine = all("-H", "--header").map((line) => { const at = line.indexOf(":"); return [line.slice(0, at).trim(), line.slice(at + 1).trim()]; });
    const has = (name) => mine.some(([one]) => one.toLowerCase() === name);

    let answer;
    let shown = "";
    for (let hops = 0; ; hops += 1) {
      const number = Number(port || (scheme === "https" ? 443 : 80));
      const way = dial(m, host, number);
      if (way.why === "noname") return stop(6, "Could not resolve host: " + host);
      if (way.why === "timeout") return stop(28, "Failed to connect to " + host + " port " + number + " after 134712 ms: Could not connect to server");
      if (way.why) return stop(7, "Failed to connect to " + host + " port " + number + " after " + (way.why === "refused" ? 3 : 0) + " ms: Could not connect to server");
      const problem = scheme === "https" ? certificate(m, host, number) : "";
      if (problem === "none") return stop(35, "TLS connect error: error:0A00010B:SSL routines::wrong version number");
      if (problem && !said("-k", "--insecure")) return stop(60, "SSL certificate problem: " + problem, "More details here: https://curl.se/docs/sslcerts.html\n\ncurl failed to verify the legitimacy of the server and therefore could not\nestablish a secure connection to it. To learn more about this situation and\nhow to fix it, please visit the webpage mentioned above.\n");

      const user = opts.get("-u", "--user");
      const headers = [["Host", host + (port ? ":" + port : "")], ...(user && !has("authorization") ? [["Authorization", "Basic " + btoa(user)]] : []), ...(has("user-agent") ? [] : [["User-Agent", opts.get("-A", "--user-agent") || "curl/8.12.1"]]), ...(has("accept") ? [] : [["Accept", json ? "application/json" : "*/*"]]), ...mine.filter(([, value]) => value), ...(hasBody ? [["Content-Length", String(new TextEncoder().encode(body).length)], ...(has("content-type") ? [] : [["Content-Type", json ? "application/json" : "application/x-www-form-urlencoded"]])] : [])];
      if (said("-v", "--verbose")) io.err("* Connected to " + host + " (" + way.address + ") port " + number + "\n> " + method + " " + path + " HTTP/1.1\n" + headers.map(([name, value]) => "> " + name + ": " + value + "\n").join("") + ">\n");
      answer = send(m, { host, port: number, tls: scheme === "https", method, path, headers, body });
      if (answer.reset) return stop(56, "Recv failure: Connection reset by peer");
      const length = new TextEncoder().encode(answer.body).length;
      const lines = ["HTTP/1.1 " + answer.status + " " + answer.name, ...answer.headers.map(([name, value]) => name + ": " + value), ...(answer.status === 204 ? [] : ["Content-Length: " + length])];
      if (said("-v", "--verbose")) io.err(lines.map((line) => "< " + line + "\n").join("") + "<\n");
      if (said("-i", "--include", "-I", "--head")) shown += lines.join("\n") + "\n\n";
      const to = answer.headers.find(([name]) => name.toLowerCase() === "location");
      if (!said("-L", "--location") || !to || answer.status < 300 || answer.status > 399 || hops > 9) break;
      [, scheme = scheme, host = host, port, path] = /^(?:(https?):\/\/([^/:]+)(?::(\d+))?)?(.*)$/.exec(to[1]);
      if (method === "POST" && answer.status !== 307 && answer.status !== 308) method = "GET";
    }
    if (said("-f", "--fail") && answer.status >= 400) return stop(22, "The requested URL returned error: " + answer.status);
    const out = opts.get("-o", "--output") || (said("-O", "--remote-name") ? path.split("?")[0].split("/").pop() : "");
    const text = shown + (method === "HEAD" ? "" : answer.body);
    if (out && out !== "/dev/null") sh.files.write(sh, out, text);
    else if (!out) {
      io.out(text);
      // JSON from an API has no line ending, so the prompt would follow it.
      if (text && !text.endsWith("\n") && io.out === world.print) io.out("\n");
    }
    const after = opts.get("-w", "--write-out");
    if (after) io.out(after.replace(/%\{(?:http_code|response_code)\}/g, String(answer.status)).replace(/%\{content_type\}/g, (answer.headers.find(([name]) => name === "Content-Type") || ["", ""])[1]).replace(/\\n/g, "\n"));
    return 0;
  }, { pkg: "curl" });

  Object.assign(RHEL, { apis: APIS, addApis, dial, lookup, certificate, send, apiReply: reply, apiBasic: basic });
})(typeof globalThis === "undefined" ? window : globalThis);
