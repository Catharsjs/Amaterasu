/* eslint-disable @typescript-eslint/no-require-imports -- Execute browser storage code in a controlled VM. */
const fs = require("node:fs"),
  vm = require("node:vm"),
  ts = require("typescript"),
  assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
const records = new Map(),
  storage = new Map();
const sessionStorage = {
  getItem: (key) => storage.get(key) || null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};
const db = {
  transaction() {
    const tx = {
      objectStore: () => ({
        get(key) {
          const req = {};
          setTimeout(() => {
            req.result = records.get(key);
            req.onsuccess?.();
          }, 0);
          return req;
        },
        put(value, key) {
          records.set(key, value);
          setTimeout(() => tx.oncomplete?.(), 0);
        },
        clear() {
          records.clear();
          setTimeout(() => tx.oncomplete?.(), 0);
        },
      }),
    };
    return tx;
  },
};
let key = "ab".repeat(32),
  authorized = true,
  gate = null;
const moduleState = { exports: {} };
const source = ts.transpileModule(fs.readFileSync("app/admin/draft-session.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(source, {
  module: moduleState,
  exports: moduleState.exports,
  require: (name) =>
    name === "react"
      ? require("react")
      : name.endsWith("cms/pages")
        ? { collections: { news: {} } }
        : { sliderLayoutKind: "slider", publicSliderRecord: (row) => row },
  process: { env: { NODE_ENV: "test" } },
  indexedDB: {
    open() {
      const req = {};
      setTimeout(() => {
        req.result = db;
        req.onsuccess();
      }, 0);
      return req;
    },
  },
  sessionStorage,
  crypto: webcrypto,
  Uint8Array,
  TextEncoder,
  TextDecoder,
  structuredClone,
  fetch: async () => {
    if (gate) await gate;
    return { ok: authorized, json: async () => ({ key }) };
  },
  setTimeout,
  clearTimeout,
});
(async () => {
  const api = moduleState.exports;
  const workspace = {
    ...api.initialWorkspace,
    savedRecords: [
      { id: 1, kind: "news", visible: true, data: { titleUk: "SYNTHETIC PRIVATE DRAFT" } },
    ],
  };
  sessionStorage.setItem("amaterasu-admin-session-v1", "tab");
  await api.persistDraftWorkspace(workspace);
  assert.ok(!JSON.stringify([...records.values()]).includes("SYNTHETIC PRIVATE DRAFT"));
  assert.equal((await api.readPreviewPublishedRecords()).length, 1);
  key = "cd".repeat(32);
  assert.equal(
    (await api.readPreviewPublishedRecords()).length,
    0,
    "Another account/session cannot decrypt previous drafts",
  );
  authorized = false;
  await assert.rejects(api.persistDraftWorkspace(workspace));
  assert.equal(records.size, 0, "Expiry clears ciphertext and storage keys");
  assert.equal(storage.has("amaterasu-admin-session-v1"), false);
  authorized = true;
  sessionStorage.setItem("amaterasu-admin-session-v1", "second-tab");
  let release;
  gate = new Promise((resolve) => {
    release = resolve;
  });
  const saving = api.persistDraftWorkspace(workspace);
  await new Promise((resolve) => setTimeout(resolve, 10));
  await api.clearDraftWorkspace();
  release();
  await saving;
  assert.equal(records.size, 0, "An async writer cannot recreate drafts after logout");
  assert.equal(storage.size, 0);
  console.log(
    "PASS: encrypted draft persistence, account/session isolation, expiry cleanup and logout/write race.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
