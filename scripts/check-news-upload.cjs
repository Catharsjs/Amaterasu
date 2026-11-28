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
  assert.equal(options.body.get("purpose"), "news-block");
  assert.equal(options.headers, undefined, "The browser supplies the multipart boundary");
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
    fetch: fakeFetch,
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
  const progress = [];
  assert.equal(
    await upload.uploadNewsMedia(file, new AbortController().signal, (value) =>
      progress.push(value),
    ),
    "/api/media/video.mp4",
  );
  assert.equal(lastRequest.body.get("file").size, file.size);
  assert.deepEqual(progress, [0, 100]);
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
      upload.uploadNewsMedia(file, new AbortController().signal, () => {}),
      (error) => error.code === code,
    );
  }
  status = 200;
  response = { unexpected: true };
  await assert.rejects(
    upload.uploadNewsMedia(file, new AbortController().signal, () => {}),
    (error) => error.code === "response",
  );
  for (const mode of ["network", "html"]) {
    requestMode = mode;
    await assert.rejects(
      upload.uploadNewsMedia(file, new AbortController().signal, () => {}),
      (error) => error.code === (mode === "html" ? "response" : mode),
    );
  }
  requestMode = "pending";
  const controller = new AbortController();
  const pendingProgress = [];
  const pendingUpload = upload.uploadNewsMedia(file, controller.signal, (value) =>
    pendingProgress.push(value),
  );
  assert.deepEqual(pendingProgress, [0], "Do not show 100% before the server confirms storage");
  controller.abort();
  await assert.rejects(pendingUpload, (error) => error.code === "cancelled");
  assert.equal(lastRequest.signal.aborted, true);
  await assert.rejects(
    upload.uploadNewsMedia(file, new AbortController().signal, () => {}, 10),
    (error) => error.code === "timeout",
  );
  assert.equal(lastRequest.signal.aborted, true);
  requestMode = "success";
  response = { url: "/api/media/retry.mp4" };
  assert.equal(
    await upload.uploadNewsMedia(file, new AbortController().signal, () => {}),
    "/api/media/retry.mp4",
  );
  const config = load("next.config.ts").default;
  assert.ok(
    config.experimental.proxyClientMaxBodySize >= file.size + 1024 * 1024,
    "Proxy must buffer the whole multipart video",
  );
  console.log(
    "PASS: 49 MiB uploads, 1280x720 metadata, timeouts, cancellation, progress, HTTP failures, retry and Proxy body budget.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
