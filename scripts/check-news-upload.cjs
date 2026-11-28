/* eslint-disable @typescript-eslint/no-require-imports -- Exercise media and HTTP events without external services. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
let mediaMode = "ready",
  requestMode = "success",
  status = 200,
  response = { url: "/api/media/video.mp4" };
let lastVideo, lastRequest;
let useXhr = false,
  lastXhr;
const requestTimeouts = [];
class FakeVideo {
  constructor() {
    this.videoWidth = 1280;
    this.videoHeight = 720;
    this.duration = 340;
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Inspect the most recent fake media instance.
    lastVideo = this;
  }
  set src(value) {
    this.source = value;
    queueMicrotask(() => {
      if (mediaMode === "ready") this.onloadedmetadata?.();
      else if (mediaMode === "error") this.onerror?.();
    });
  }
  removeAttribute() {
    this.source = "";
  }
  load() {
    this.cleaned = true;
  }
}
class FakeImage {
  constructor() {
    this.naturalWidth = 1200;
    this.naturalHeight = 800;
  }
  set src(value) {
    if (value) queueMicrotask(() => this.onload?.());
  }
}
function fakeFetch(url, options) {
  assert.equal(url, "/api/admin/media");
  assert.equal(options.method, "POST");
  if (options.body instanceof File) {
    assert.equal(options.headers["X-Upload-Purpose"], "news-block");
    assert.equal(options.headers["Content-Type"], options.body.type);
  } else {
    assert.equal(options.body.get("purpose"), "news-block");
    assert.equal(options.headers, undefined, "The browser supplies the multipart boundary");
  }
  lastRequest = options;
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException("Aborted", "AbortError"));
    options.signal.addEventListener("abort", abort, { once: true });
    queueMicrotask(() => {
      if (requestMode === "pending") return;
      options.signal.removeEventListener("abort", abort);
      if (requestMode === "network") reject(new TypeError("Network failed"));
      else
        resolve(
          new Response(
            requestMode === "html" ? "<html>Proxy error</html>" : JSON.stringify(response),
            { status },
          ),
        );
    });
  });
}
class FakeXhr {
  constructor() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Inspect request cleanup.
    lastXhr = this;
    this.upload = {};
    this.headers = {};
    this.controller = new AbortController();
  }
  open(method, url) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name, value) {
    this.headers[name] = value;
  }
  send(body) {
    const total = body instanceof File ? body.size : body.get("file").size;
    this.upload.onprogress?.({ lengthComputable: true, loaded: total * 0.4, total });
    this.upload.onprogress?.({ lengthComputable: true, loaded: total, total });
    fakeFetch(this.url, {
      method: this.method,
      body,
      signal: this.controller.signal,
      headers: Object.keys(this.headers).length ? this.headers : undefined,
    }).then(
      async (response) => {
        this.status = response.status;
        this.responseText = await response.text();
        this.onload?.();
      },
      () => this.onerror?.(),
    );
  }
  abort() {
    this.controller.abort();
    this.onabort?.();
  }
}
function load(file) {
  const testModule = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(code, {
    module: testModule,
    exports: testModule.exports,
    require: (name) =>
      name.startsWith(".") ? load(path.resolve(path.dirname(file), name + ".ts")) : require(name),
    setTimeout: (callback, delay) => {
      requestTimeouts.push(delay);
      return setTimeout(callback, delay);
    },
    clearTimeout,
    FormData,
    File,
    Response,
    fetch: fakeFetch,
    XMLHttpRequest: useXhr ? FakeXhr : undefined,
    AbortController,
    HTMLVideoElement: FakeVideo,
    Image: FakeImage,
    document: { createElement: () => new FakeVideo() },
    process: { env: { NODE_ENV: "test" } },
  });
  return testModule.exports;
}
async function main() {
  const upload = load("app/admin/news-upload.ts");
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        await upload.readUploadDimensions("blob:test", true, new AbortController().signal),
      ),
    ),
    { width: 1280, height: 720 },
  );
  assert.equal(lastVideo.cleaned, true);
  mediaMode = "pending";
  await assert.rejects(
    upload.readUploadDimensions("blob:test", true, new AbortController().signal, 10),
    (error) => error.code === "metadata-timeout",
  );
  assert.equal(lastVideo.source, "");
  const metadataAbort = new AbortController();
  const pendingMetadata = upload.readUploadDimensions("blob:test", true, metadataAbort.signal);
  metadataAbort.abort();
  await assert.rejects(pendingMetadata, (error) => error.code === "cancelled");
  mediaMode = "error";
  await assert.rejects(
    upload.readUploadDimensions("blob:test", true, new AbortController().signal),
    (error) => error.code === "metadata",
  );
  const file = new File([new Uint8Array(49 * 1024 * 1024)], "large-video.mp4", {
    type: "video/mp4",
  });
  assert.equal(
    await upload.uploadNewsMedia(file, new AbortController().signal),
    "/api/media/video.mp4",
  );
  assert.equal(lastRequest.body.size, file.size);
  const policy = load("app/lib/upload-policy.ts");
  const caddyTimeout = /read_body\s+(\d+)m/.exec(fs.readFileSync("Caddyfile", "utf8"));
  assert.ok(caddyTimeout);
  assert.equal(Number(caddyTimeout[1]) * 60000, policy.mediaUploadBodyTimeoutMs);
  assert.ok(
    policy.mediaUploadBodyTimeoutMs > 65000,
    "Uploads must be able to pass the former 65-second cutoff",
  );
  assert.ok(
    policy.mediaUploadRequestTimeoutMs > policy.mediaUploadBodyTimeoutMs,
    "The client must wait for the server response after sending the body",
  );
  assert.ok(requestTimeouts.includes(policy.mediaUploadRequestTimeoutMs));
  for (const [httpStatus, code] of [
    [413, "too-large"],
    [428, "session"],
    [429, "rate"],
    [504, "timeout"],
    [524, "timeout"],
    [500, "response"],
  ]) {
    status = httpStatus;
    response = null;
    await assert.rejects(
      upload.uploadNewsMedia(file, new AbortController().signal),
      (error) => error.code === code && error.status === httpStatus,
    );
  }
  status = 200;
  response = { unexpected: true };
  await assert.rejects(
    upload.uploadNewsMedia(file, new AbortController().signal),
    (error) => error.code === "response" && error.status === 200,
  );
  for (const mode of ["network", "html"]) {
    requestMode = mode;
    await assert.rejects(
      upload.uploadNewsMedia(file, new AbortController().signal),
      (error) => error.code === (mode === "html" ? "response" : mode),
    );
  }
  requestMode = "html";
  status = 502;
  await assert.rejects(
    upload.uploadNewsMedia(file, new AbortController().signal),
    (error) => error.code === "response" && error.status === 502,
    "Retain the gateway status when the proxy returns HTML instead of JSON",
  );
  status = 200;
  requestMode = "pending";
  const controller = new AbortController();
  const pendingUpload = upload.uploadNewsMedia(file, controller.signal);
  controller.abort();
  await assert.rejects(pendingUpload, (error) => error.code === "cancelled");
  assert.equal(lastRequest.signal.aborted, true);
  await assert.rejects(
    upload.uploadNewsMedia(file, new AbortController().signal, 10),
    (error) => error.code === "timeout",
  );
  assert.equal(lastRequest.signal.aborted, true);
  requestMode = "success";
  response = { url: "/api/media/retry.mp4" };
  assert.equal(
    await upload.uploadNewsMedia(file, new AbortController().signal),
    "/api/media/retry.mp4",
  );
  mediaMode = "ready";
  const size = { width: 1280, height: 720 };
  assert.equal(
    await upload.uploadAndVerifyNewsMedia(file, size, new AbortController().signal),
    response.url,
  );
  await assert.rejects(
    upload.uploadAndVerifyNewsMedia(
      file,
      { width: 1920, height: 1080 },
      new AbortController().signal,
    ),
    (error) => error.code === "playback",
    "A stored copy with unexpected dimensions must not be committed",
  );
  mediaMode = "error";
  await assert.rejects(
    upload.uploadAndVerifyNewsMedia(file, size, new AbortController().signal),
    (error) => error.code === "playback",
    "A successful POST does not prove that the stored video can load",
  );
  const playbackAbort = new AbortController();
  mediaMode = "pending";
  const verification = upload.uploadAndVerifyNewsMedia(file, size, playbackAbort.signal);
  await new Promise((resolve) => setImmediate(resolve));
  playbackAbort.abort();
  await assert.rejects(verification, (error) => error.code === "cancelled");
  const media = load("app/lib/cms/news-media.ts");
  const local = "/api/media/102de0c3-8b33-4a93-a337-fc72693c4765.mp4";
  assert.equal(media.newsVideoPlaybackUrl(local), local + "?delivery=2");
  for (const value of ["https://cdn.example.org/video.mp4?token=123", "blob:http://localhost/test"])
    assert.equal(media.newsVideoPlaybackUrl(value), value);
  const image = new File([new Uint8Array(1024)], "image.png", { type: "image/png" });
  assert.equal(await upload.uploadNewsMedia(image, new AbortController().signal), response.url);
  useXhr = true;
  const tracked = load("app/admin/news-upload.ts");
  mediaMode = "ready";
  const updates = [];
  await tracked.uploadAndVerifyNewsMedia(file, size, new AbortController().signal, (progress) =>
    updates.push(progress),
  );
  assert.deepEqual(
    updates.map((p) => p.percent),
    [0, 40, 99, null],
    "Bytes sent must not claim server verification is complete",
  );
  assert.equal(updates.at(-1).phase, "verifying");
  assert.equal(lastXhr.upload.onprogress, null, "Detach progress handlers when the request ends");
  for (const mode of ["network", "html"]) {
    requestMode = mode;
    await assert.rejects(
      tracked.uploadNewsMedia(file, new AbortController().signal, undefined, () => {}),
      (error) => error.code === (mode === "html" ? "response" : "network"),
    );
  }
  requestMode = "success";
  status = 429;
  await assert.rejects(
    tracked.uploadNewsMedia(file, new AbortController().signal, undefined, () => {}),
    (error) => error.code === "rate" && error.status === 429,
  );
  status = 200;
  requestMode = "pending";
  const xhrAbort = new AbortController();
  const cancelled = tracked.uploadNewsMedia(file, xhrAbort.signal, undefined, () => {});
  xhrAbort.abort();
  await assert.rejects(cancelled, (error) => error.code === "cancelled");
  await assert.rejects(
    tracked.uploadNewsMedia(file, new AbortController().signal, 10, () => {}),
    (error) => error.code === "timeout",
  );
  assert.equal(lastXhr.upload.onprogress, null);
  console.log(
    "PASS: binary 49 MiB uploads, images, metadata, timeouts, cancellation, HTTP failures, retry and stored-file verification.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
