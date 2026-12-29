// Draws the picture that shows when someone shares a link: one for each page that search engines can list, in
// static/images/share/, at the page's own address. The home page keeps static/images/share.png.
//
//     mise run share            draw the pictures that are missing, or whose page has new words
//     mise run share -- --all   draw every picture again, such as after changing the design below
//
// It reads the built site in public/, and draws with Chrome. Set CHROME if yours isn't in the usual place. The words on
// a picture are kept inside its file too, which is how this and tests/share.test.js know when they're out of date.
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const FOLDER = path.join(ROOT, "static/images/share");
const WIDTH = 1200;
const HEIGHT = 630;
const LIMIT = 10000; // how many milliseconds Chrome gets to answer
const CHROMES = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"];

const plain = (html) => html.replace(/<[^>]*>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x2F;/g, "/").replace(/&amp;/g, "&").trim();

// ---------------------------------------------------------------- What each picture says

// Every page that gets a picture, as { url, file, words }. `cap` is the page's keycap in the lists of guides.
function pictures() {
  const pages = fs.readdirSync(PUBLIC, { recursive: true })
    .filter((file) => path.basename(file) === "index.html" && file !== "index.html")
    .map((file) => ({ url: "/" + file.replace(/\\/g, "/").replace(/index\.html$/, ""), html: fs.readFileSync(path.join(PUBLIC, file), "utf8") }))
    .filter(({ html }) => !/<meta name="robots" content="noindex/.test(html));
  const caps = new Map();
  for (const { html } of pages) {
    for (const [, cap, url] of html.matchAll(/<span class="post-cap"[^>]*>\s*<span class="key"[^>]*>([\s\S]*?)<\/span>[\s\S]*?<a href="([^"]+)"/g)) caps.set(url, plain(cap));
  }
  return pages.map(({ url, html }) => {
    const [, kind] = url.split("/");
    const cap = caps.get(url) || { categories: "topic", tags: "tag", labs: "labs" }[kind] || "guides";
    const tone = (/<div class="(?:shell-main|page-head)" data-tone="(\d)"/.exec(html) || [0, "0"])[1];
    return { url, file: path.join(FOLDER, url.slice(1, -1) + ".png"), words: { title: plain(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)[1]), cap, tone } };
  });
}

// ---------------------------------------------------------------- The design

function design() {
  const logo = fs.readFileSync(path.join(ROOT, "static/images/logo.png")).toString("base64");
  return `<!doctype html><html lang="en" data-keycaps="carbon"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wdth,wght@75..100,400..700&display=block" rel="stylesheet">
<style>${fs.readFileSync(path.join(PUBLIC, "main.css"), "utf8")}</style>
<style>
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; margin: 0; padding: 0; overflow: hidden; }
  #card { box-sizing: border-box; width: ${WIDTH}px; height: ${HEIGHT}px; display: grid; grid-template-rows: 1fr 116px; background: var(--band); color: var(--ink); font-family: "Instrument Sans", sans-serif; }
  #top { display: grid; grid-template-rows: auto 1fr; gap: 36px; padding: 64px 72px 40px; min-height: 0; }
  #cap { justify-self: start; min-width: 72px; padding: 16px 26px 18px; border-radius: 14px; background: var(--tone); color: var(--on-tone); box-shadow: 0 9px 0 var(--tone-skirt); font-size: 34px; font-weight: 700; line-height: 1.1; text-align: center; }
  #title { align-self: center; margin: 0; font-weight: 700; line-height: 1.08; letter-spacing: -0.025em; text-wrap: balance; }
  #foot { display: flex; align-items: center; justify-content: space-between; padding: 0 72px; background: var(--case); font-size: 32px; font-weight: 600; }
  #foot img { height: 46px; width: auto; filter: var(--logo-filter); }
</style></head><body>
<div id="card" data-tone="0"><div id="top"><div id="cap"></div><h1 id="title"></h1></div><div id="foot"><img alt="" src="data:image/png;base64,${logo}"><span>nakatechlabs.com</span></div></div>
<script>
  // The biggest title that fits, in at most three lines.
  async function draw({ title, cap, tone }) {
    const [card, key, words] = ["card", "cap", "title"].map((id) => document.getElementById(id));
    card.dataset.tone = tone; key.textContent = cap;
    words.textContent = title.replace(/ - /g, "\u00a0- "); // so no line starts with the dash
    await document.fonts.load('700 40px "Instrument Sans"');
    await document.images[0].decode();
    if (!document.fonts.check('700 40px "Instrument Sans"')) throw new Error("Instrument Sans didn't load");
    for (let size = 104; size >= 48; size -= 2) {
      words.style.fontSize = size + "px";
      if (words.offsetHeight <= size * 1.08 * 3 + 2 && words.offsetHeight <= 300 && words.scrollWidth <= words.clientWidth) return size;
    }
    throw new Error("The title doesn't fit: " + title);
  }
</script></body></html>`;
}

// ---------------------------------------------------------------- PNG files

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunks(png) {
  const found = [];
  for (let at = 8; at < png.length;) {
    const size = png.readUInt32BE(at);
    found.push({ type: png.toString("latin1", at + 4, at + 8), data: png.subarray(at + 8, at + 8 + size) });
    at += size + 12;
  }
  return found;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(data.length);
  sum.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([size, body, sum]);
}

// The words a picture was drawn with, or null if this didn't draw it.
function wordsIn(file) {
  if (!fs.existsSync(file)) return null;
  const note = chunks(fs.readFileSync(file)).find(({ type, data }) => type === "iTXt" && data.toString("latin1", 0, 6) === "share\0");
  return note ? JSON.parse(note.data.toString("utf8", note.data.indexOf("{"))) : null;
}

// Chrome's picture with no more than 256 colours, which makes it about a third of the size, and with its words inside.
function shrink(png, words) {
  const parts = chunks(png);
  const head = parts.find(({ type }) => type === "IHDR").data;
  const [width, height, depth, kind] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8], head[9]];
  if (width !== WIDTH || height !== HEIGHT || depth !== 8 || ![2, 6].includes(kind)) throw new Error("Chrome sent a picture this can't read");
  const step = kind === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(parts.filter(({ type }) => type === "IDAT").map(({ data }) => data)));
  const line = width * step;
  const pixels = Buffer.alloc(line * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (line + 1)];
    for (let x = 0; x < line; x += 1) {
      const left = x >= step ? pixels[y * line + x - step] : 0;
      const up = y ? pixels[(y - 1) * line + x] : 0;
      const corner = y && x >= step ? pixels[(y - 1) * line + x - step] : 0;
      const guess = left + up - corner;
      const [a, b, c] = [left, up, corner].map((value) => Math.abs(guess - value));
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      pixels[y * line + x] = raw[y * (line + 1) + 1 + x] + [0, left, up, (left + up) >> 1, paeth][filter];
    }
  }
  const count = new Map();
  const colourAt = (i) => (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
  for (let i = 0; i < pixels.length; i += step) count.set(colourAt(i), (count.get(colourAt(i)) || 0) + 1);
  const palette = [...count].sort((one, two) => two[1] - one[1]).slice(0, 256).map(([colour]) => colour);
  const far = (one, two) => [16, 8, 0].reduce((sum, bits) => sum + (((one >> bits) & 255) - ((two >> bits) & 255)) ** 2, 0);
  const place = new Map([...count.keys()].map((colour) => [colour, palette.reduce((best, one, i) => (far(one, colour) < far(palette[best], colour) ? i : best), 0)]));
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rows[y * (width + 1) + 1 + x] = place.get(colourAt(y * line + x * step));
  const header = Buffer.from(head);
  header[9] = 3;
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from(palette.flatMap((colour) => [colour >> 16, (colour >> 8) & 255, colour & 255]))),
    chunk("iTXt", Buffer.concat([Buffer.from("share\0\0\0\0\0", "latin1"), Buffer.from(JSON.stringify(words))])),
    chunk("IDAT", zlib.deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- Chrome

async function chrome() {
  const program = CHROMES.find((one) => one && fs.existsSync(one));
  if (!program) throw new Error("This needs Google Chrome. Set CHROME to where it is.");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "share-pictures-"));
  const child = spawn(program, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + folder, "--no-first-run", "--hide-scrollbars", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const stop = () => child.kill();
  process.once("exit", stop);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(1));
  const close = () => new Promise((resolve) => {
    child.once("exit", () => { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }); resolve(); });
    child.kill();
  });
  try {
    const address = await new Promise((resolve, reject) => {
      let said = "";
      const late = setTimeout(() => reject(new Error("Chrome didn't start")), 20000);
      child.stderr.on("data", (data) => {
        said += data;
        const found = /DevTools listening on (ws:\S+)/.exec(said);
        if (found) { clearTimeout(late); resolve(found[1]); }
      });
      child.once("error", reject);
    });
    const socket = new WebSocket(address);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("Couldn't talk to Chrome")); });
    const waiting = new Map();
    let last = 0;
    socket.onmessage = ({ data }) => {
      const { id, result, error } = JSON.parse(data);
      if (!waiting.has(id)) return;
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      if (error) reject(new Error(error.message)); else resolve(result);
    };
    const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
      last += 1;
      const late = setTimeout(() => reject(new Error("Chrome didn't answer " + method)), LIMIT);
      waiting.set(last, { resolve: (value) => { clearTimeout(late); resolve(value); }, reject: (error) => { clearTimeout(late); reject(error); } });
      socket.send(JSON.stringify({ id: last, method, params, sessionId }));
    });
    return { send, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function tab(send, html) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank", newWindow: true });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const ask = (method, params) => send(method, params, sessionId);
  await ask("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  const { frameTree } = await ask("Page.getFrameTree");
  await ask("Page.setDocumentContent", { frameId: frameTree.frame.id, html });
  // The page's own script only runs once the fonts' stylesheet is in.
  for (let tries = 0; (await ask("Runtime.evaluate", { expression: "typeof draw" })).result.value !== "function"; tries += 1) {
    if (tries > 100) throw new Error("The fonts didn't load. Check your connection.");
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  return async function (words) {
    const { exceptionDetails } = await ask("Runtime.evaluate", { expression: "draw(" + JSON.stringify(words) + ")", awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception.description);
    // Now and then Chrome never answers the first time.
    const { data } = await ask("Page.captureScreenshot", { format: "png" }).catch(() => ask("Page.captureScreenshot", { format: "png" }));
    return shrink(Buffer.from(data, "base64"), words);
  };
}

async function main() {
  const all = pictures();
  const same = (one, two) => JSON.stringify(one) === JSON.stringify(two);
  const wanted = all.filter(({ file, words }) => process.argv.includes("--all") || !same(wordsIn(file), words));
  if (wanted.length) {
    const { send, close } = await chrome();
    try {
      const html = design();
      const queue = [...wanted];
      await Promise.all([1, 2, 3].map(async function () {
        const draw = await tab(send, html);
        for (let one = queue.shift(); one; one = queue.shift()) {
          const png = await draw(one.words);
          fs.mkdirSync(path.dirname(one.file), { recursive: true });
          fs.writeFileSync(one.file, png);
        }
      }));
    } finally {
      await close();
    }
  }
  const kept = new Set(all.map(({ file }) => file));
  const files = fs.existsSync(FOLDER) ? fs.readdirSync(FOLDER, { recursive: true }).map((file) => path.join(FOLDER, file)) : [];
  const old = files.filter((file) => file.endsWith(".png") && !kept.has(file) && wordsIn(file));
  old.forEach((file) => fs.rmSync(file));
  console.log("Drew " + wanted.length + " of " + all.length + " share pictures" + (old.length ? ", and removed " + old.length + " for pages that are gone" : "") + ".");
}

module.exports = { pictures, wordsIn, WIDTH, HEIGHT };
if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
