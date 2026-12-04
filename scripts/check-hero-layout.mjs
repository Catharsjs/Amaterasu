import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import vm from "node:vm";

const chrome = process.argv[2] || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
if (!existsSync(chrome))
  throw new Error("Pass a Chrome executable path to run this browser check.");
const root = process.cwd();
const source = readFileSync("app/page.tsx", "utf8");
const start = source.indexOf("const copy = ");
const end = source.indexOf("\n};", start) + 3;
const copy = vm.runInNewContext(`${source.slice(start, end)}; copy`);
const profile = mkdtempSync(path.join(os.tmpdir(), "amaterasu-hero-check-"));
const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (url.pathname === "/") {
    const t = copy[url.searchParams.get("lang") || "uk"];
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/responsive.css"></head><body><main class="home-page"><section class="hero"><div class="hero-noise"></div><div class="hero-content"><p class="eyebrow"><span></span>${t.eyebrow}</p><h1 class="hero-title"><span>${t.titleA}</span><strong>${t.titleB}</strong></h1><p class="hero-lead">${t.lead}</p></div><div class="hero-horizontal-guide"></div><div class="hero-emblem" style="transform:translateY(-50%) rotate(0deg)"><div class="sun-orbit orbit-one"></div><div class="sun-orbit orbit-two"></div><div class="sun-orbit orbit-three"></div><div class="hero-axis-ring"></div><span class="atom-mark"><img src="/assets/amaterasu-logo-vector.svg" alt=""></span></div><div class="hero-bottom"><div class="hero-actions"><a class="primary-btn">${t.eventsBtn} ↗</a><a class="primary-btn primary-btn-light">${t.joinBtn} ↗</a></div></div></section></main><pre id="result"></pre><script>
      const samples = [];
      function record() {
        const title = document.querySelector('.hero-title').getBoundingClientRect();
        const lead = document.querySelector('.hero-lead').getBoundingClientRect();
        const emblem = document.querySelector('.hero-emblem').getBoundingClientRect();
        const line = document.querySelector('.hero-horizontal-guide');
        samples.push({ expected: (title.bottom + lead.top) / 2, emblem: emblem.top + emblem.height / 2, line: line.getBoundingClientRect().top, visibility: getComputedStyle(line).visibility });
        document.querySelector('#result').textContent = JSON.stringify(samples);
      }
      record(); setTimeout(record, 300); setTimeout(record, 1000);
    </script></body></html>`);
    return;
  }
  const filename =
    url.pathname === "/globals.css"
      ? path.join(root, "app/globals.css")
      : url.pathname === "/responsive.css"
        ? path.join(root, "app/responsive.css")
        : path.resolve(root, "public", `.${url.pathname}`);
  if (!filename.startsWith(`${root}${path.sep}`) || !existsSync(filename)) {
    response.writeHead(404).end();
    return;
  }
  response.setHeader("Content-Type", filename.endsWith(".css") ? "text/css" : "image/svg+xml");
  response.end(readFileSync(filename));
});
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  for (const [width, height] of [
    [1440, 1000],
    [1024, 768],
    [390, 844],
    [320, 720],
  ]) {
    for (const lang of ["uk", "en"]) {
      const { stdout } = await promisify(execFile)(
        chrome,
        [
          "--headless=new",
          "--disable-gpu",
          "--no-first-run",
          "--no-default-browser-check",
          "--disable-background-networking",
          `--user-data-dir=${profile}`,
          `--window-size=${width},${height}`,
          "--dump-dom",
          "--virtual-time-budget=1500",
          `http://127.0.0.1:${port}/?lang=${lang}`,
        ],
        { timeout: 20000, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      );
      const samples = JSON.parse(stdout.match(/<pre id="result">([^<]+)<\/pre>/)[1]);
      assert.equal(samples.length, 3);
      for (const sample of samples) {
        assert.equal(sample.visibility, "visible");
        assert.ok(
          Math.abs(sample.line - sample.expected) < 1,
          `${width}/${lang}: line ${sample.line}, axis ${sample.expected}`,
        );
        assert.ok(
          Math.abs(sample.emblem - sample.expected) < 1,
          `${width}/${lang}: emblem ${sample.emblem}, axis ${sample.expected}`,
        );
        assert.ok(
          Math.abs(sample.emblem - samples[0].emblem) < 1,
          "Initial decoration position must stay stable",
        );
      }
      console.log(
        `PASS: ${width}×${height} ${lang}, first layout and delayed assets align without hydration.`,
      );
    }
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
  // Only remove the dedicated profile created above, within the OS temp directory.
  if (
    !path.resolve(profile).startsWith(path.join(path.resolve(os.tmpdir()), "amaterasu-hero-check-"))
  )
    throw new Error("Unexpected browser profile path");
  rmSync(profile, { recursive: true, force: true });
}
