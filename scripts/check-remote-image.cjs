/* eslint-disable @typescript-eslint/no-require-imports -- Exercise SSRF boundaries without network access. */
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  assert = require("node:assert/strict"),
  ts = require("typescript");
const { Readable } = require("node:stream");
const { EventEmitter } = require("node:events");
let mode = "image",
  calls = 0;
const png = fs.readFileSync("public/assets/amaterasu-logo.png");
function load(file) {
  const m = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, {
    module: m,
    exports: m.exports,
    Buffer,
    URL,
    AbortSignal,
    setTimeout,
    clearTimeout,
    require: (name) => {
      if (name === "node:dns/promises")
        return {
          lookup: async (hostname) => ({
            address: hostname === "private.example" ? "127.0.0.1" : "8.8.8.8",
            family: 4,
          }),
        };
      if (name === "node:https")
        return {
          request: (url, options, callback) => {
            calls++;
            assert.equal(options.agent, false);
            assert.equal(options.family, 4);
            assert.equal(options.headers.Cookie, undefined);
            options.lookup(url.hostname, {}, (err, ip, family) => {
              assert.equal(err, null);
              assert.equal(ip, "8.8.8.8");
              assert.equal(family, 4);
            });
            const req = new EventEmitter();
            req.end = () => {
              const r = Readable.from([
                mode === "oversize"
                  ? Buffer.alloc(10 * 1024 * 1024 + 1)
                  : mode === "html"
                    ? Buffer.from("<html>test</html>")
                    : png,
              ]);
              r.headers = {
                "content-type": mode === "html" ? "text/html; charset=utf-8" : "image/png",
              };
              r.statusCode = 200;
              if (mode === "redirect") {
                r.statusCode = 302;
                r.headers.location = "https://127.0.0.1/secret";
              }
              if (mode === "loop") {
                r.statusCode = 302;
                r.headers.location = "https://public.example/again";
              }
              queueMicrotask(() => callback(r));
            };
            return req;
          },
        };
      if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name + ".ts"));
      return require(name);
    },
  });
  return m.exports;
}
(async () => {
  const remote = load("app/lib/cms/remote-image.ts");
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "172.16.1.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(remote.publicImageAddress(ip), false, ip);
  for (const url of [
    "http://public.example/a.png",
    "https://user:pass@public.example/a.png",
    "https://public.example:444/a.png",
    "https://2130706433/a.png",
    "https://127.0.0.1/a.png",
  ])
    assert.throws(() => remote.remoteImageUrl(url));
  const signal = new AbortController().signal;
  await assert.rejects(remote.fetchRemoteImage("https://private.example/a.png", signal));
  assert.equal(calls, 0);
  const image = await remote.fetchRemoteImage("https://public.example/a.png", signal);
  assert.equal(image.type, "image/png");
  assert.deepEqual(image.bytes, png);
  mode = "redirect";
  const before = calls;
  await assert.rejects(remote.fetchRemoteImage("https://public.example/a.png", signal));
  assert.equal(calls, before + 1, "Redirect to private IP is rejected before connecting");
  mode = "loop";
  const loops = calls;
  await assert.rejects(remote.fetchRemoteImage("https://public.example/a.png", signal));
  assert.equal(calls, loops + 4);
  for (const testMode of ["oversize", "html"]) {
    mode = testMode;
    await assert.rejects(remote.fetchRemoteImage("https://public.example/a.png", signal));
  }
  mode = "html";
  const page = await remote.fetchRemoteResource("https://public.example/news", signal, {
    maxBytes: 1024,
    accept: "text/html",
    contentTypes: ["text/html"],
  });
  assert.equal(page.bytes.toString(), "<html>test</html>");
  mode = "image";
  await assert.rejects(
    remote.fetchRemoteResource("https://public.example/news", signal, {
      maxBytes: 1024,
      accept: "text/html",
      contentTypes: ["text/html"],
    }),
  );
  const abort = new AbortController();
  abort.abort();
  const cancelled = calls;
  await assert.rejects(remote.fetchRemoteImage("https://public.example/a.png", abort.signal));
  assert.equal(calls, cancelled);
  console.log(
    "PASS: remote image bytes, DNS pinning, private/metadata IP rejection, safe redirects, size/content checks and cancellation.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
