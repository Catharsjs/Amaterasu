// Documentation capture only: existing local development preview and synthetic data.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = new URL(process.argv[2] || "http://127.0.0.1:3101");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname), "Capture only a local preview");
const preview = await fetch(new URL("/admin/news/new", base), {
  redirect: "manual",
  signal: AbortSignal.timeout(60000),
});
assert.equal(
  preview.status,
  200,
  "Run an anonymous local next dev preview with ADMIN_PREVIEW=true",
);
const chrome =
  process.env.CHROME_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);
if (!chrome) throw new Error("Set CHROME_PATH to an existing Chrome/Chromium executable");
const profile = await mkdtemp(path.join(os.tmpdir(), "amaterasu-docs-"));
const output = path.resolve("docs/screenshots");
const selected = new Set((process.argv[3] || "").split(",").filter(Boolean));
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
    "--proxy-server=127.0.0.1:9",
    "--proxy-bypass-list=127.0.0.1;localhost",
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
const record = (id, kind, data) => ({
  id,
  kind,
  data,
  visible: true,
  sortOrder: 0,
  updatedAt: "2026-12-10T12:00:00Z",
});
const records = [
  record(-11, "events", {
    name: "Amaterasu Winter Cup",
    nameEn: "Amaterasu Winter Cup",
    eventType: "tournament",
    discipline: "dota2",
    status: "registration",
    statusManual: true,
    dateMode: "scheduled",
    currentStage: "registration",
    startDate: "2027-01-16",
    startTime: "12:00",
    endDate: "2027-01-17",
    endTime: "21:00",
    stageRegistrationDate: "2026-12-01",
    stageRegistrationTime: "12:00",
    stageRegistrationCloseDate: "2027-01-15",
    stageRegistrationCloseTime: "21:00",
    tournamentFormat: "Online",
    bracketFormat: "single",
    registrationMode: "team",
    participantCount: "16",
    prize: "10000",
    currency: "UAH",
    descriptionUk:
      "Демонстраційний турнір для команд української спільноти. Зберіть склад, підтвердьте участь і пройдіть шлях до фіналу.",
    bannerUrl: "/assets/polymajor-cover-restored.webp",
  }),
  record(-12, "events", {
    name: "Amaterasu CS2 Open",
    eventType: "tournament",
    discipline: "cs2",
    status: "upcoming",
    dateMode: "soon",
    tournamentFormat: "Online",
    participantCount: "16",
    prize: "5000",
    currency: "UAH",
    descriptionUk: "Демонстраційна подія Counter-Strike 2.",
    bannerUrl: "/assets/japanese-landscape-heroes.png",
  }),
  record(-21, "news", {
    slug: "amaterasu-1-1",
    category: "amaterasu",
    titleUk: "Amaterasu 1.1: новий розділ нашої історії",
    titleEn: "Amaterasu 1.1: the next chapter",
    excerptUk:
      "Події, команди та новини спільноти — в одному просторі. Знайомтеся з оновленою платформою Amaterasu Esports.",
    bodyUk:
      "## Створено для спільноти\n\nРеєструйте команду, стежте за новинами та долучайтеся до майбутніх подій.\n\nЦе демонстраційний матеріал для документації інтерфейсу, а не опублікований анонс турніру.",
    imageUrl: "/assets/amaterasu-update-2026-1-1.png",
    publishedAt: "2026-12-10T12:00:00Z",
  }),
];
const posts = records
  .filter((row) => row.kind === "news")
  .map((row) => ({ id: row.id, ...row.data, reactions: 0, comments: 0 }));
const routes = [
  ["home", "/"],
  ["events", "/events"],
  ["event", "/events/-11"],
  ["regulations", "/events/-11/regulations"],
  ["registration", "/events/-11/register"],
  ["news", "/news"],
  ["article", "/news/amaterasu-1-1"],
  ["about", "/about"],
  ["partners", "/partners"],
  ["pantheon", "/pantheon"],
  ["login", "/login"],
  ["register", "/register"],
  ["profile", "/profile?preview=1"],
  ["teams", "/profile?preview=1&tab=teams"],
  ["admin-news", "/admin/news/new"],
  ["admin-events", "/admin/events/new"],
  ["admin-advertising", "/admin/advertising/new"],
  ["admin-analytics", "/admin/analytics"],
  ["admin-members", "/admin/members"],
  ["admin-logs", "/admin/logs"],
  ["admin-history", "/admin/event-history"],
];
let cdp, browserCdp;
try {
  const ws = await until(() => {
    const match = log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    assert.ok(match);
    return match[1];
  });
  browserCdp = await connect(ws);
  const { targetInfos } = await browserCdp.call("Target.getTargets");
  const target = targetInfos.find((item) => item.type === "page");
  const port = new URL(ws).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  cdp = await connect(targets.find((item) => item.id === target.targetId).webSocketDebuggerUrl);
  await cdp.call("Page.enable");
  await cdp.call("Runtime.enable");
  await cdp.call("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.call("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await cdp.call("Fetch.enable", {
    patterns: [{ urlPattern: "*/api/content*" }, { urlPattern: "*/api/news*" }],
  });
  cdp.on("Fetch.requestPaused", ({ requestId, request }) => {
    const data =
      new URL(request.url).pathname === "/api/content"
        ? { records, preview: true }
        : { posts, preview: true };
    cdp
      .call("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(JSON.stringify(data)).toString("base64"),
      })
      .catch((error) => {
        console.error(error.message);
      });
  });
  const evaluate = async (expression) => {
    const result = await cdp.call("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await cdp.call("Page.navigate", { url: new URL("/about", base).href });
  await until(async () => {
    assert.equal(await evaluate("document.readyState"), "complete");
    assert.equal(await evaluate("location.pathname"), "/about");
  });
  await evaluate(
    `(async()=>{ sessionStorage.setItem('amaterasu-profile-preview',JSON.stringify({firstName:'Dmytro',lastName:'Tarnavskyi',nickname:'Catharsis',telegram:'',discord:''})); sessionStorage.setItem('amaterasu-local-preview','true'); sessionStorage.setItem('amaterasu-admin-session-v1','documentation-only'); const request=indexedDB.open('amaterasu-admin-drafts',2); const db=await new Promise((resolve,reject)=>{request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('sessions'))request.result.createObjectStore('sessions');};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);}); await new Promise((resolve,reject)=>{const tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').put({section:'news',language:'uk',drafts:{},active:{},savedRecords:${JSON.stringify(records)}},'documentation-only');tx.oncomplete=resolve;tx.onerror=reject;});db.close();return true;})()`,
  );
  for (const [name, route] of routes.filter(([name]) => !selected.size || selected.has(name))) {
    await cdp.call("Page.navigate", { url: new URL(route, base).href });
    await until(async () => {
      const info = await evaluate(
        "({path:location.pathname,state:document.readyState,main:!!document.querySelector('main')})",
      );
      assert.equal(info.path, route.split("?")[0]);
      assert.equal(info.state, "complete");
      assert.ok(info.main);
    });
    await evaluate("document.fonts.ready.then(()=>true)");
    await delay(1200);
    await evaluate(
      "(()=>{document.querySelectorAll('nextjs-portal').forEach(node=>node.style.display='none');window.scrollTo(0,0);return true;})()",
    );
    const failure = await evaluate(
      "document.body.innerText.includes('Runtime Error') || document.body.innerText.includes('Application error:')",
    );
    assert.equal(failure, false, `${route} must render without a runtime error`);
    if (name === "profile") {
      assert.equal(
        await evaluate(
          "document.body.innerText.includes('Dmytro') && document.body.innerText.includes('Catharsis') && document.body.innerText.includes('Tarnavskyi')",
        ),
        true,
        "The documented profile must show the approved name",
      );
    }
    const shot = await cdp.call("Page.captureScreenshot", {
      format: "webp",
      quality: 88,
      captureBeyondViewport: false,
    });
    await writeFile(path.join(output, `${name}.webp`), Buffer.from(shot.data, "base64"));
    console.info(`Captured ${route} → ${name}.webp`);
  }
  if (!selected.size || selected.has("home-mobile")) {
    await cdp.call("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp.call("Page.navigate", { url: base.href });
    await delay(1800);
    const mobile = await cdp.call("Page.captureScreenshot", {
      format: "webp",
      quality: 88,
      captureBeyondViewport: false,
    });
    await writeFile(path.join(output, "home-mobile.webp"), Buffer.from(mobile.data, "base64"));
  }
} finally {
  if (browserCdp) await browserCdp.call("Browser.close").catch(() => {});
  cdp?.close();
  browserCdp?.close();
  if (browser.exitCode === null) browser.kill();
  // Remove only this script's generated, isolated browser profile.
  if (path.dirname(profile) !== os.tmpdir()) throw new Error("Unexpected browser profile path");
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
