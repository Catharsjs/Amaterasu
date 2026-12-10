// Capture the public live website for GitHub documentation. No demo data or authenticated sessions.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = new URL(process.argv[2] || "https://amaterasu-esports.pp.ua");
assert.equal(
  base.origin,
  "https://amaterasu-esports.pp.ua",
  "Capture only the approved public website",
);
const chrome =
  process.env.CHROME_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);
if (!chrome) throw new Error("Set CHROME_PATH to an existing Chrome/Chromium installation");
const profile = await mkdtemp(path.join(os.tmpdir(), "amaterasu-live-docs-"));
const output = path.resolve(process.argv[3] || "docs/screenshots");
await mkdir(output, { recursive: true });
const browser = spawn(
  chrome,
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--no-first-run",
    "--disable-extensions",
    "--disable-sync",
    "--disable-background-networking",
    "--disable-component-update",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
);
let log = "";
browser.stderr.on("data", (bytes) => {
  log += bytes;
});
async function until(read, timeout = 60000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      return await read();
    } catch (error) {
      last = error;
      await delay(150);
    }
  }
  throw last || new Error("Capture timed out");
}
async function connect(url) {
  const socket = new WebSocket(url),
    pending = new Map(),
    listeners = new Map();
  let id = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const item = pending.get(message.id);
      if (item) {
        pending.delete(message.id);
        clearTimeout(item.timer);
        if (message.error) item.reject(new Error(message.error.message));
        else item.resolve(message.result);
      }
    } else listeners.get(message.method)?.(message.params);
  });
  return {
    close: () => socket.close(),
    on: (event, fn) => listeners.set(event, fn),
    call(method, params = {}) {
      return new Promise((resolve, reject) => {
        const key = ++id,
          timer = setTimeout(() => {
            pending.delete(key);
            reject(new Error(`CDP timeout: ${method}`));
          }, 60000);
        pending.set(key, { resolve, reject, timer });
        socket.send(JSON.stringify({ id: key, method, params }));
      });
    },
  };
}
let cdp, browserCdp;
const captures = [];
try {
  const ws = await until(() => {
    const match = log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    assert.ok(match);
    return match[1];
  });
  browserCdp = await connect(ws);
  const port = new URL(ws).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  cdp = await connect(targets.find((item) => item.type === "page").webSocketDebuggerUrl);
  await cdp.call("Page.enable");
  await cdp.call("Runtime.enable");
  await cdp.call("Network.enable");
  await cdp.call("Network.setCookie", {
    name: "amaterasu-language",
    value: "en",
    url: base.href,
    path: "/",
    secure: true,
    sameSite: "Lax",
  });
  await cdp.call("Emulation.setDeviceMetricsOverride", {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.call("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  const evaluate = async (expression) => {
    const result = await cdp.call("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description || result.exceptionDetails.text,
      );
    return result.result.value;
  };
  async function navigate(route) {
    const destination = new URL(route, base);
    assert.equal(destination.origin, base.origin);
    const navigation = await cdp.call("Page.navigate", { url: destination.href });
    if (navigation.errorText) throw new Error(navigation.errorText);
    await until(async () => {
      const state = await evaluate(
        "({url:location.href,state:document.readyState,main:!!document.querySelector('main'),title:document.title})",
      );
      assert.equal(new URL(state.url).pathname, destination.pathname);
      assert.equal(state.state, "complete");
      assert.ok(state.main, `Expected a rendered page, got ${state.title}`);
    });
    await evaluate("document.fonts.ready.then(()=>true)");
    await delay(1800);
    assert.equal(
      await evaluate("document.documentElement.lang"),
      "en",
      "Expected the live English interface",
    );
    const error = await evaluate(
      "document.body.innerText.includes('Application error:') || document.title.includes('Just a moment') || document.title.includes('Bad gateway')",
    );
    assert.equal(error, false, "Do not capture an error/challenge as a page screenshot");
  }
  async function capture(name, route) {
    await navigate(route);
    await evaluate("window.scrollTo(0,0)");
    const shot = await cdp.call("Page.captureScreenshot", {
      format: "webp",
      quality: 88,
      captureBeyondViewport: false,
    });
    await writeFile(path.join(output, `${name}.webp`), Buffer.from(shot.data, "base64"));
    captures.push({
      file: `${name}.webp`,
      url: await evaluate("location.href"),
      capturedAt: new Date().toISOString(),
      language: "en",
    });
    console.info(`Captured live ${route} -> ${name}.webp`);
  }
  for (const [name, route] of [
    ["home", "/"],
    ["events", "/events"],
    ["news", "/news"],
    ["about", "/about"],
    ["partners", "/partners"],
    ["pantheon", "/pantheon"],
    ["login", "/login"],
    ["register", "/register"],
  ])
    await capture(name, route);
  // Discover real published detail pages from the live listings.
  await navigate("/events");
  const event = await evaluate(
    "Array.from(document.querySelectorAll('a[href]')).map(a=>new URL(a.href).pathname).find(p=>p.startsWith('/events/') && p.split('/').length===3 && Number(p.split('/')[2])>0) || null",
  );
  if (event) {
    await capture("event", event);
    await capture("regulations", `${event}/regulations`);
    await capture("registration", `${event}/register`);
  }
  await navigate("/news");
  const article = await evaluate(
    "Array.from(document.querySelectorAll('a[href]')).map(a=>new URL(a.href).pathname).find(p=>p.startsWith('/news/') && p.split('/').length===3) || null",
  );
  if (article) await capture("article", article);
  await writeFile(
    path.join(output, "captures.json"),
    JSON.stringify(
      { source: base.origin, viewport: { width: 1920, height: 1080 }, captures },
      null,
      2,
    ) + "\n",
  );
} finally {
  if (browserCdp) await browserCdp.call("Browser.close").catch(() => {});
  cdp?.close();
  browserCdp?.close();
  if (browser.exitCode === null) browser.kill();
  if (path.dirname(profile) !== os.tmpdir()) throw new Error("Unexpected browser profile path");
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
