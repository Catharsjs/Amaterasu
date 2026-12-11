// Run with: node scripts/check-content-editor.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness loads transpiled TS modules in isolation. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const { randomUUID } = require("node:crypto");
let state = [],
  cursor = 0;
const cache = {},
  writes = [];
const eventListeners = new Map(),
  dispatchedEvents = [];
let captureEffects = false,
  pendingEffects = [];
const auditWrites = [],
  browserStorage = new Map();
let failAudit = false,
  storedContent = null;
let previousUserRole = "user";
let sliderDbRecords = null;
let nicknameConflict = false;
const navigations = [];
const mediaWrites = [];
const mediaFiles = new Map();
const fakeTeamMembers = { teamId: "teamId", userId: "userId", status: "status" };
const fakePlayerTeams = { id: "id" };
const fakeMediaAssets = { file: "file", ownerId: "ownerId" };
const fakeEventRegistrations = { id: "id", eventKey: "eventKey" };
const removedAvatars = [];
let adminUrl = "/admin/news";
const adminHistory = [adminUrl];
const pushAdmin = (url) => {
  adminUrl = url;
  adminHistory.push(url);
};
let interfaceLanguage = "uk";
let authIdentity = { email: "test@example.com", role: "admin" };
let uploadBlocked = false;
let imageLinkFails = false;
let imageLinkProbes = 0;
let failMediaRename = false;
const testEnvironment = {};
const fakeUsers = {
  id: "id",
  email: "email",
  createdAt: "createdAt",
  firstName: "firstName",
  lastName: "lastName",
  nickname: "nickname",
  displayName: "displayName",
  role: "role",
};
const memberFixtures = Array.from({ length: 27 }, (_, index) => ({
  id: index + 1,
  publicId: String(87654321 - index),
  email: `member${index + 1}@example.com`,
  displayName: "",
  firstName: `Test ${index + 1}`,
  nickname: `Player${index + 1}`,
  lastName: "Member",
  role: index === 0 ? "owner" : index === 1 ? "admin" : index === 2 ? "editor" : "user",
  createdAt: new Date(Date.UTC(2026, 8, 1 + index)).toISOString(),
}));
const reactMock = {
  useSyncExternalStore: (_subscribe, _getSnapshot, getServerSnapshot) => getServerSnapshot(),
  useMemo: (factory) => factory(),
  useCallback: (callback) => callback,
  useImperativeHandle: (ref, create) => {
    if (ref) ref.current = create();
  },
  useId: () => "date-field",
  createContext: () => ({ Provider: "provider" }),
  useContext: () => null,
  createElement: () => null,
  useEffect: (effect) => {
    if (captureEffects) pendingEffects.push(effect);
  },
  useLayoutEffect: () => {},
  useRef: (value) => ({ current: value }),
  useState: (initial) => {
    const i = cursor++;
    if (!(i in state)) state[i] = initial;
    return [state[i], (next) => (state[i] = typeof next === "function" ? next(state[i]) : next)];
  },
};
let previousNews = null;
const fakeDb = {
  insert: (table) => ({
    values: (values) => {
      if (table === fakeUsers && nicknameConflict)
        throw { code: "23505", constraint_name: "users_nickname_unique" };
      if (table === "audit" && failAudit) throw new Error("Audit unavailable");
      (table === "audit" ? auditWrites : writes).push({ table, values });
      const result = Promise.resolve();
      result.onConflictDoUpdate = () => result;
      result.returning = async () => [{ id: 101 }];
      return result;
    },
  }),
  select: (fields) => ({
    from: (table) => {
      if ([fakeTeamMembers, fakePlayerTeams, fakeMediaAssets].includes(table)) {
        const query = {
          where: () => query,
          orderBy: () => query,
          for: () => query,
          then: (resolve) => Promise.resolve([]).then(resolve),
        };
        return query;
      }
      if (table === fakeEventRegistrations) return { where: () => ({ limit: async () => [] }) };
      if (table === "content" && sliderDbRecords) {
        let rows = sliderDbRecords;
        const findValues = (node) =>
          !node
            ? []
            : [
                ...(typeof node.value === "string" ? [node.value] : []),
                ...(node.queryChunks || []).flatMap(findValues),
              ];
        const query = {
          where: (condition) => {
            const values = findValues(condition);
            rows = sliderDbRecords.filter((row) => !values.length || values.includes(row.kind));
            return query;
          },
          for: () => {
            rows = sliderDbRecords.filter((row) => row.kind === "partner-slider");
            return query;
          },
          then: (resolve) => Promise.resolve(rows).then(resolve),
        };
        return query;
      }
      if (table === "audit") {
        let limit = 50,
          offset = 0;
        const logs = auditWrites
          .map((row, index) => ({
            ...row.values,
            id: index + 1,
            createdAt: new Date().toISOString(),
          }))
          .reverse();
        const query = {
          where: () => query,
          orderBy: () => query,
          limit: (value) => {
            limit = value;
            return query;
          },
          offset: (value) => {
            offset = value;
            return query;
          },
          then: (resolve) =>
            Promise.resolve(
              fields ? [{ total: logs.length }] : logs.slice(offset, offset + limit),
            ).then(resolve),
        };
        return query;
      }
      if (table !== fakeUsers) {
        const rows =
          table === "news"
            ? previousNews
              ? [previousNews]
              : []
            : storedContent
              ? [storedContent]
              : [];
        const query = {
          where: () => query,
          for: () => query,
          then: (resolve) => Promise.resolve(rows).then(resolve),
        };
        return query;
      }
      let limit = 50,
        offset = 0;
      const query = {
        where: () => query,
        for: () => query,
        orderBy: () => query,
        limit: (value) => {
          limit = value;
          return query;
        },
        offset: (value) => {
          offset = value;
          return query;
        },
        then: (resolve) => {
          const rows = memberFixtures.map((row, index) => ({
            ...row,
            email: index === 0 ? "owner@example.com" : row.email,
            role: index === 0 ? "user" : row.role,
          }));
          return Promise.resolve(
            !fields
              ? [{ id: 2, email: "member@example.com", role: previousUserRole }]
              : fields.value
                ? [{ value: rows.length }]
                : rows
                    .slice(offset, offset + limit)
                    .map((row) =>
                      Object.fromEntries(Object.keys(fields).map((key) => [key, row[key]])),
                    ),
          ).then(resolve);
        },
      };
      return query;
    },
  }),
  update: (table) => ({
    set: (values) => ({
      where: () => {
        if (table === fakeUsers && nicknameConflict)
          throw { cause: { code: "23505", constraint_name: "users_nickname_unique" } };
        writes.push({ table, values });
        if (table === fakeUsers && values.role) previousUserRole = values.role;
        const result = Promise.resolve();
        result.returning = async () => [{ id: 1 }];
        return result;
      },
    }),
  }),
  delete: (table) => ({
    where: () => {
      writes.push({ table, deleted: true });
      const result = Promise.resolve();
      result.returning = async () => (previousNews ? [previousNews] : []);
      return result;
    },
  }),
  transaction: async (callback) => {
    const contentCount = writes.length,
      auditCount = auditWrites.length,
      oldRole = previousUserRole;
    try {
      return await callback(fakeDb);
    } catch (error) {
      writes.length = contentCount;
      auditWrites.length = auditCount;
      previousUserRole = oldRole;
      throw error;
    }
  },
  execute: async () => {},
};
let testFetch = () => {
  throw new Error("Unexpected fetch");
};
function load(file) {
  file = path.resolve(file);
  if (cache[file]) return cache[file].exports;
  if (file.endsWith(".json")) return JSON.parse(fs.readFileSync(file, "utf8"));
  const testModule = { exports: {} };
  cache[file] = testModule;
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (name) => {
    if (name.endsWith("/security-log"))
      return {
        logSecurityEvent: async () => {},
        securityDeniedResponse: async (body, init) => Response.json(body, init),
      };
    if (name.endsWith("/confirmation")) return { confirmAction: async () => true };
    // Raster decoding/quota integration is exercised against real files and SQL separately.
    if (name.endsWith("/cms/safe-image"))
      return { safeImage: async (bytes) => ({ bytes, width: 320, height: 320 }) };
    if (name.endsWith("/cms/owned-media"))
      return {
        storeOwnedMedia: async (bytes, extension, _user, namespace) => {
          if (namespace === "avatars") {
            if (nicknameConflict) throw new Error("Simulated transaction failure");
            return "avatars/11111111-1111-4111-8111-111111111111.png";
          }
          return load("app/lib/cms/media-storage.ts").storeMedia(bytes, extension);
        },
      };
    if (name.endsWith("/crop-source"))
      return {
        loadCropImage: async (source, signal) => {
          if (signal.aborted) throw new Error("Cancelled");
          return { src: source, naturalWidth: 1280, naturalHeight: 720 };
        },
        releaseCropImage: () => {},
      };
    if (name === "./news-upload" && file.endsWith("image-link-dialog.tsx"))
      return {
        readUploadDimensions: async () => {
          imageLinkProbes++;
          if (imageLinkFails) throw new Error("Image unavailable");
          return { width: 1280, height: 720 };
        },
      };
    if (name === "node:fs")
      return {
        ...fs,
        createReadStream: (filename, { start, end }) =>
          require("node:stream").Readable.from([mediaFiles.get(filename).subarray(start, end + 1)]),
      };
    if (name === "node:fs/promises")
      return {
        mkdir: async () => {},
        stat: async (filename) => {
          if (!mediaFiles.has(filename)) throw new Error("ENOENT");
          return { size: mediaFiles.get(filename).length };
        },
        readFile: async (filename) => {
          if (!mediaFiles.has(filename)) throw new Error("ENOENT");
          return mediaFiles.get(filename);
        },
        rename: async (from, to) => {
          if (failMediaRename && from.endsWith(".part")) throw new Error("Storage unavailable");
          if (mediaFiles.has(from)) {
            mediaFiles.set(to, mediaFiles.get(from));
            mediaFiles.delete(from);
          }
        },
        unlink: async (filename) => {
          if (!filename.endsWith(".part")) removedAvatars.push(filename);
          mediaFiles.delete(filename);
        },
        writeFile: async (filename, data) => {
          mediaWrites.push({ filename, size: data.length });
          mediaFiles.set(filename, Buffer.from(data));
        },
      };
    if (name === "react") return reactMock;
    if (name.endsWith("/site-data"))
      return {
        useSiteData: () => ({
          records: [],
          news: [],
          session: { authenticated: false, canAccessAdmin: false },
        }),
      };
    if (name.endsWith("use-language")) return { useLanguage: () => ({ lang: interfaceLanguage }) };
    if (name === "next/navigation")
      return { useRouter: () => ({ push: pushAdmin, prefetch: () => {} }) };
    if (name.endsWith("/draft-session"))
      return {
        persistDraftWorkspace: async () => {},
        useAdminSnapshot: () => ({ current: null }),
        useAdminContentRecords: (_preview, defaults) => {
          const [records, setRecords] = reactMock.useState(defaults);
          return [records, setRecords, false];
        },
        useDraftSession: () => {
          const [workspace, setWorkspace] = reactMock.useState({
            section: "news",
            language: "uk",
            drafts: {},
            active: {},
          });
          return { workspace, setWorkspace, ready: true, storageError: "" };
        },
      };
    if (name === "next/link" || name === "next/image") return name === "next/link" ? "a" : "img";
    if (name.endsWith("site-chrome")) return { SiteHeader: "header", SiteFooter: "footer" };
    if (name.endsWith("/lib/auth"))
      return { getCurrentUser: async () => authIdentity, requireAdminSecurity: async () => null };
    if (name.endsWith("/lib/password-policy")) return { assertNewPassword: async () => {} };
    if (name.endsWith("/lib/auth-request"))
      return {
        prepareAuthRequest: (request) => request.json(),
        limitApiRequest: async () => (uploadBlocked ? new Response(null, { status: 429 }) : null),
        consume: async () => null,
      };
    if (name.endsWith("/db")) return { getDb: () => fakeDb };
    if (name.endsWith("/db/schema"))
      return {
        newsPosts: "news",
        siteContent: "content",
        eventRegistrations: fakeEventRegistrations,
        users: fakeUsers,
        teamMembers: fakeTeamMembers,
        playerTeams: fakePlayerTeams,
        mediaAssets: fakeMediaAssets,
        adminAuditLogs: "audit",
      };
    if (name.endsWith(".css")) return {};
    if (name.startsWith(".")) {
      let resolved = path.resolve(path.dirname(file), name);
      if (!path.extname(resolved)) resolved += fs.existsSync(resolved + ".ts") ? ".ts" : ".tsx";
      return load(resolved);
    }
    return require(name);
  };
  vm.runInNewContext(
    code,
    {
      module: testModule,
      exports: testModule.exports,
      require: localRequire,
      structuredClone,
      crypto: { randomUUID },
      navigator: { doNotTrack: "1" },
      window: {
        addEventListener: (name, listener) => eventListeners.set(name, listener),
        removeEventListener: (name, listener) => {
          if (eventListeners.get(name) === listener) eventListeners.delete(name);
        },
        dispatchEvent: (event) => {
          dispatchedEvents.push(event);
          eventListeners.get(event.type)?.(event);
        },
        confirm: () => true,
        location: {
          assign: (url) => navigations.push(url),
          replace: (url) => navigations.push(url),
          set href(url) {
            navigations.push(url);
          },
        },
      },
      setTimeout,
      clearTimeout,
      TextDecoder,
      Uint8Array,
      Request,
      Response,
      Headers,
      URL,
      Event,
      CustomEvent,
      AbortController,
      AbortSignal,
      File,
      FormData,
      Buffer,
      fetch: (...args) => testFetch(...args),
      sessionStorage: {
        getItem: (key) => browserStorage.get(key) || null,
        setItem: (key, value) => browserStorage.set(key, value),
      },
      process: { env: testEnvironment, cwd: () => "/test" },
      console: { ...console, error: () => {} },
    },
    { filename: file },
  );
  return testModule.exports;
}
function all(node, predicate, result = []) {
  if (Array.isArray(node)) node.forEach((n) => all(n, predicate, result));
  else if (node && typeof node === "object") {
    if (predicate(node)) result.push(node);
    if (["AdminSidebar", "AdminSearch"].includes(node.type?.name))
      all(node.type(node.props), predicate, result);
    else all(node.props?.children, predicate, result);
  }
  return result;
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join("");
  if (node && typeof node === "object") return text(node.props?.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}
const model = load("app/lib/cms/content-model.ts");
const authValidation = load("app/lib/auth-validation.ts");
assert.equal(authValidation.cleanText("a".repeat(31), 30), "");
assert.equal(authValidation.cleanText("n".repeat(25), 24), "");
assert.equal(authValidation.cleanText("  Player  ", 24), "Player");
assert.equal(authValidation.cleanText("e\u0301", 50), "é");
assert.equal(authValidation.namePattern.test("A".repeat(30)), true);
assert.equal(authValidation.namePattern.test("A".repeat(31)), false);
assert.equal(authValidation.namePattern.test("Анна-Марія"), true);
assert.equal(authValidation.namePattern.test("Олександра-Єлизавета"), true);
for (const value of [
  "Мар'яна",
  "Мар’яна",
  "Марʼяна",
  "Лук’ян",
  "Дем’ян",
  "Мар’яна-Дар’я",
  "Анна Марія",
])
  assert.equal(authValidation.namePattern.test(value), true, value);
for (const value of [
  "'Марія",
  "Марія’",
  "ʼМарія",
  "Маріяʼ",
  "Мар’’яна",
  "Марʼʼяна",
  "Анна--Марія",
  "Анна- Марія",
  "Анна  Марія",
  "Анна-",
  "-Анна",
])
  assert.equal(authValidation.namePattern.test(value), false, value);
for (const value of ["Мар'яна", "Мар’яна", "Марʼяна"])
  assert.equal(authValidation.normalizeName(value), "Мар’яна");
assert.equal(authValidation.nicknamePattern.test("P".repeat(24)), true);
assert.equal(
  authValidation.isNicknameConflict({
    cause: { code: "23505", constraint_name: "users_nickname_unique" },
  }),
  true,
);
assert.equal(
  authValidation.isNicknameConflict({ code: "23505", constraint_name: "users_email_unique" }),
  false,
);
const retention = load("scripts/audit-retention-policy.mjs");
assert.equal(retention.auditRetentionDays(), 180);
assert.equal(retention.auditRetentionDays("30"), 30);
for (const value of ["0", "-1", "1.5", "3651", "abc"])
  assert.throws(() => retention.auditRetentionDays(value));
assert.equal(
  retention.auditCutoff(1, new Date("2026-10-14T12:00:00Z")).toISOString(),
  "2026-10-13T12:00:00.000Z",
);
const config = load("app/lib/cms/config.ts");
const views = load("app/lib/cms/content-views.tsx");
const editors = load("app/admin/content-editors.tsx");
const socialLogos = load("app/lib/cms/social-logo.tsx");
const socialSvg = load("app/lib/cms/social-svg.ts");
const validSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0 L24 24" fill="none" stroke="white"/></svg>';
assert.equal(socialSvg.validateSocialSvg(validSvg), validSvg);
for (const bad of [
  "<svg><script>alert(1)</script></svg>",
  '<svg onload="alert(1)"/>',
  '<svg><image href="https://example.com/x"/></svg>',
  "<!DOCTYPE svg><svg/>",
  '<svg><path fill="url(https://example.com/x)"/></svg>',
  "<svg><foreignObject/></svg>",
  "<svg><style>path{fill:red}</style></svg>",
  "<svg><g></svg>",
  "not an svg",
])
  assert.throws(() => socialSvg.validateSocialSvg(bad));
assert.equal(socialSvg.socialSvgSource("/assets/discord.svg"), true);
assert.equal(socialSvg.socialSvgSource("https://example.com/logo.svg?v=1"), true);
assert.equal(socialSvg.socialSvgSource("/logo.png"), false);
assert.equal(socialSvg.socialSvgSource("data:image/svg+xml;base64,PHN2Zy8+", true), true);
assert.equal(socialSvg.socialSvgSource("data:image/svg+xml;base64,PHN2Zy8+"), false);
assert.ok(
  model.recordIssues({
    id: 0,
    kind: "settings",
    data: { name: "Network", url: "https://example.com", imageUrl: "/logo.png" },
    visible: true,
    sortOrder: 0,
  }).length > 0,
);
const Admin = load("app/admin/admin-client.tsx").default;
const session = load("app/admin/draft-session.ts");
{
  const originalContext = reactMock.useContext;
  const previousState = state;
  const previousCursor = cursor;
  const shared = {
    contentRecords: null,
    setContentRecords(next) {
      this.contentRecords = typeof next === "function" ? next(this.contentRecords) : next;
    },
    adminSnapshots: { current: new Map() },
  };
  // The setter is passed between components, just like React's state setter.
  shared.setContentRecords = shared.setContentRecords.bind(shared);
  reactMock.useContext = () => shared;
  const mountRecords = (preview = false) => {
    state = [];
    cursor = 0;
    return session.useAdminContentRecords(preview, []);
  };
  try {
    assert.equal(mountRecords()[2], false, "The first section waits for its initial data");
    const record = { id: 7, kind: "team", data: { name: "Player" }, visible: true };
    mountRecords()[1]([record]);
    assert.deepEqual(mountRecords()[0], [record], "A new section immediately receives loaded data");
    assert.equal(mountRecords()[2], true);
    mountRecords()[1]((rows) => rows.map((row) => ({ ...row, visible: false })));
    assert.equal(mountRecords()[0][0].visible, false, "Edits update the shared data");
    mountRecords()[1]([]);
    assert.equal(mountRecords()[2], true, "An empty collection is still loaded");
    mountRecords(true)[1]([record]);
    assert.equal(mountRecords()[0].length, 0, "Preview data stays separate from live content");
    const snapshot = session.useAdminSnapshot("members");
    snapshot.current = { users: [record] };
    assert.equal(
      session.useAdminSnapshot("members"),
      snapshot,
      "Snapshots survive section remounts",
    );
    assert.equal(session.useAdminSnapshot("logs").current, null, "Lists use separate snapshots");
  } finally {
    reactMock.useContext = originalContext;
    state = previousState;
    cursor = previousCursor;
  }
}
const crop = load("app/admin/image-crop.tsx");
const textEditor = load("app/admin/text-editor.tsx");
const richText = load("app/admin/rich-text-codec.ts");
const newsLocale = load("app/lib/cms/news-localization.ts");
const adminLocale = load("app/admin/admin-i18n.ts");
const geometry = load("app/admin/crop-geometry.ts");
const dates = load("app/admin/date-field.tsx");
const { EventStagesEditor } = load("app/admin/event-stages-editor.tsx");
let stageDraft = {
  name: "Keep this title",
  dateMode: "scheduled",
  currentStage: "announcement",
  stageFinalDate: "",
};
const renderStages = () =>
  EventStagesEditor({
    data: stageDraft,
    onChange: (next) => {
      stageDraft = next;
    },
  });
let stageTree = renderStages();
assert.ok(all(stageTree, (n) => n.type === dates.DateField).every((node) => node.props.required));
assert.equal(all(stageTree, (n) => n.type === "input" && n.props.type === "radio").length, 5);
all(stageTree, (n) => n.type === "input" && n.props.value === "playoffs")[0].props.onChange();
stageTree = renderStages();
assert.equal(stageDraft.currentStage, "playoffs");
assert.equal(all(stageTree, (n) => n.type === "input" && n.props.checked).length, 1);
all(stageTree, (n) => n.type === dates.DateField)[4].props.onChange("2027-01-20");
assert.equal(stageDraft.stageFinalDate, "2027-01-20");
assert.equal(stageDraft.name, "Keep this title");
stageDraft.eventType = "pubstomp";
stageDraft.currentStage = "grand-final";
stageTree = renderStages();
assert.equal(all(stageTree, (n) => n.type === "input" && n.props.type === "radio").length, 4);
assert.equal(
  all(stageTree, (n) => n.type === "input" && n.props.checked)[0].props.value,
  "main-event",
);
assert.equal(all(stageTree, (n) => n.type === dates.DateField).at(-1).props.label, "Головна подія");
all(stageTree, (n) => n.type === dates.DateField)
  .at(-1)
  .props.onChange("2027-01-20");
assert.equal(stageDraft.stageMainDate, "2027-01-20");
delete stageDraft.eventType;
stageDraft.currentStage = "playoffs";
stageDraft.stageAnnouncementDate = "2027-01-05";
stageDraft.stageRegistrationDate = "2027-01-05";
stageDraft.stageRegistrationCloseDate = "";
stageTree = renderStages();
const stageDateFields = all(stageTree, (n) => n.type === dates.DateField);
assert.ok(stageDateFields.every((n) => !n.props.label.includes(" — ")));
assert.equal(stageDateFields[0].props.min, "");
assert.equal(stageDateFields[1].props.min, "2027-01-05");
assert.equal(stageDateFields[2].props.min, "2027-01-05");
assert.equal(stageDateFields[3].props.min, "2027-01-05", "Skip dates that are not set");
assert.equal(stageDateFields[4].props.min, "2027-01-05");
stageDraft.dateMode = "soon";
const soonStageData = JSON.stringify(stageDraft);
stageTree = renderStages();
assert.equal(all(stageTree, (n) => n.type === dates.DateField).length, 0);
const soonStageFields = all(stageTree, (n) => n.type === "input" && n.props.type === "text");
assert.equal(soonStageFields.length, 5);
assert.ok(soonStageFields.every((n) => n.props.value === "Незабаром" && n.props.readOnly));
const pendingStageChoices = all(stageTree, (n) => n.type === "input" && n.props.type === "radio");
assert.equal(pendingStageChoices.find((n) => n.props.checked).props.value, "announcement");
assert.ok(
  pendingStageChoices
    .filter((n) => n.props.value !== "announcement")
    .every((n) => n.props.disabled),
);
assert.ok(!pendingStageChoices.find((n) => n.props.value === "announcement").props.disabled);
pendingStageChoices.find((n) => n.props.value === "registration").props.onChange();
assert.equal(
  JSON.stringify(stageDraft),
  soonStageData,
  "Coming soon preserves the saved stage dates",
);
stageDraft.dateMode = "scheduled";
stageTree = renderStages();
assert.equal(all(stageTree, (n) => n.type === dates.DateField)[0].props.value, "2027-01-05");
const stageTimeFields = all(stageTree, (n) => n.type === "input" && n.props.type === "time");
assert.equal(stageTimeFields.length, 5);
assert.ok(stageTimeFields.every((n) => !n.props.required));
stageTimeFields[1].props.onChange({ target: { value: "14:30" } });
assert.equal(stageDraft.stageRegistrationTime, "14:30");
assert.equal(stageDraft.name, "Keep this title");
const routes = load("app/admin/routes.ts");
const sliderModel = load("app/lib/cms/partner-slider-layout.ts");
const sliderEditor = load("app/admin/partner-slider-editor.tsx");
const Advertising = load("app/admin/advertising-client.tsx").default;
const sliderBar = load("app/lib/cms/partner-slider-bar.tsx");
const sliderFixtures = Array.from({ length: 3 }, (_, index) => ({
  id: index + 1,
  kind: "sponsors",
  visible: true,
  sortOrder: index,
  data: {
    name: `Partner ${index + 1}`,
    header: true,
    sliderImageUrl: `/slider-${index}.png`,
    url: "https://example.com",
  },
  updatedAt: "",
}));
const autoSlots = sliderModel.defaultSliderSlots();
assert.equal(autoSlots.length, 6);
assert.equal(
  sliderModel
    .resolveSliderItems(autoSlots, [sliderFixtures[0]])
    .every((row) => row.key === "partner:1"),
  true,
);
assert.equal(
  JSON.stringify(sliderModel.resolveSliderItems(autoSlots, sliderFixtures).map((row) => row.key)),
  JSON.stringify(["partner:1", "partner:2", "partner:3", "partner:1", "partner:2", "partner:3"]),
);
assert.equal(
  sliderModel.sliderSequence(
    autoSlots,
    Array.from({ length: 7 }, (_, index) => ({ ...sliderFixtures[0], id: index + 1 })),
  ).length,
  6,
);
assert.throws(() => sliderModel.validateSliderSlots([{ type: "auto" }], sliderFixtures));
assert.throws(() =>
  sliderModel.validateSliderSlots(
    [{ type: "partner", partnerId: 999 }, ...autoSlots.slice(1)],
    sliderFixtures,
  ),
);
assert.throws(() =>
  sliderModel.validateSliderSlots(
    [
      { type: "custom", imageUrl: "javascript:evil", name: "Custom", url: "" },
      ...autoSlots.slice(1),
    ],
    sliderFixtures,
  ),
);
assert.throws(() =>
  sliderModel.validateSliderSlots(
    [{ type: "custom", imageUrl: "/image.png", name: "", url: "" }, ...autoSlots.slice(1)],
    sliderFixtures,
  ),
);
const customSlot = { type: "custom", imageUrl: "/custom.png", name: "Community banner", url: "" };
assert.equal(
  sliderModel.validateSliderSlots([customSlot, ...autoSlots.slice(1)], sliderFixtures)[0].type,
  "custom",
);
assert.equal(
  sliderModel.resolveSliderItems([customSlot, ...autoSlots.slice(1)], sliderFixtures)[0].imageUrl,
  "/custom.png",
);
let sliderSaved = null;
function renderSliderEditor() {
  cursor = 0;
  return sliderEditor.PartnerSliderEditor({
    records: sliderSaved ? [...sliderFixtures, sliderSaved] : sliderFixtures,
    preview: true,
    onSaved: (record) => {
      sliderSaved = record;
    },
  });
}
state = [];
let sliderTree = renderSliderEditor();
all(
  sliderTree,
  (node) => node.type === "button" && text(node) === "Редагувати слайдер",
)[0].props.onClick();
sliderTree = renderSliderEditor();
assert.equal(
  all(
    all(sliderTree, (node) => node.type === "select")[0],
    (node) => node.type === "option" && node.props.value >= 0,
  ).length,
  6,
);
all(sliderTree, (node) => node.type === "select")[0].props.onChange({ target: { value: "1" } });
sliderTree = renderSliderEditor();
assert.equal(all(sliderTree, (node) => node.type === "select").length, 1);
all(
  sliderTree,
  (node) => node.type === "input" && node.props.placeholder === "https://",
)[0].props.onChange({ target: { value: "https://example.com/manual" } });
sliderTree = renderSliderEditor();
assert.equal(
  JSON.parse(state[0].drafts["partner-slider:new"].data.slotsJson)[1].url,
  "https://example.com/manual",
);
all(sliderTree, (node) => node.type === editors.PhotoPicker)[0].props.onChange(
  "/manual-banner.png",
);
sliderTree = renderSliderEditor();
assert.equal(
  JSON.parse(state[0].drafts["partner-slider:new"].data.slotsJson)[1].imageUrl,
  "/manual-banner.png",
);
assert.equal(
  all(sliderTree, (node) => node.type === editors.PhotoPicker)[0].props.preset,
  "slider",
);
state = [];
cursor = 0;
const permissions = load("app/lib/access.ts");
const memberList = load("app/admin/members/member-list.ts");
const sidebar = load("app/admin/admin-sidebar.tsx");
for (const role of ["user", "editor", "admin", "owner"])
  for (const section of ["news", "events", "pantheon", "sponsors", "team", "settings", "analytics"])
    assert.equal(
      permissions.canManageSection(role, section),
      ["owner", "admin"].includes(role) ||
        (role === "editor" && ["news", "events", "pantheon"].includes(section)),
    );
assert.equal(permissions.canAccessAdmin("user"), false);
assert.equal(permissions.canViewMembers("editor"), false);
assert.equal(permissions.canViewMembers("admin"), true);
assert.equal(
  all(sidebar.AdminSidebar({ section: "news", role: "editor" }), (node) => node.type === "button")
    .length,
  2,
);
assert.equal(
  all(sidebar.AdminSidebar({ section: "news", role: "admin" }), (node) => node.type === "button")
    .length,
  8,
);
const analyticsNavigation = all(
  sidebar.AdminSidebar({ section: "analytics", role: "admin" }),
  (node) => node.type === "button",
);
assert.equal(analyticsNavigation.at(-1).key, "analytics");
assert.equal(analyticsNavigation.at(-1).props["aria-current"], "page");
const beforeAnalyticsUrl = adminUrl;
const beforeAnalyticsHistory = adminHistory.length;
analyticsNavigation.at(-1).props.onClick();
assert.equal(adminUrl, "/admin/analytics");
adminUrl = beforeAnalyticsUrl;
adminHistory.length = beforeAnalyticsHistory;
const Analytics = load("app/admin/analytics/analytics-client.tsx").default;
const beforeAnalyticsState = state;
const beforeAnalyticsCursor = cursor;
state = [];
cursor = 0;
const analyticsTree = Analytics({
  role: "admin",
  stats: {
    period: "30",
    registeredUsers: 12,
    verifiedUsers: 9,
    newUsers: 3,
    events: 3,
    activeParticipants: 4,
    newParticipants: 2,
    returningParticipants: 1,
    registrations: 7,
    teams: 2,
    visitors: 10,
    views: 25,
    eventVisitors: 4,
    registrationVisitors: 2,
    convertedVisitors: 1,
    trackingSince: null,
    trend: [],
    eventRows: [],
    popular: [],
  },
});
assert.equal(all(analyticsTree, (node) => node.type === "dt").length, 9);
assert.deepEqual(
  all(analyticsTree, (node) => node.type === "dd" && !node.props.className).map(text),
  ["12", "9", "4", "2", "1", "7", "2", "10", "25"],
);
const analyticsCharts = load("app/admin/analytics/charts.tsx");
assert.equal(all(analyticsTree, (node) => node.type === analyticsCharts.TrendChart).length, 2);
state = [];
cursor = 0;
assert.equal(
  all(Analytics({ role: "admin", stats: null }), (node) => node.props?.role === "alert").length,
  1,
  "Unavailable statistics must show an error rather than fabricated zeroes",
);
state = [];
cursor = 0;
const zeroChart = analyticsCharts.TrendChart({
  rows: [{ date: "2026-11-26", users: 0, registrations: 0, views: 0 }],
  series: [{ key: "users", label: "Users", color: "white" }],
  en: true,
  monthly: false,
});
const line = all(zeroChart, (node) => node.type === "polyline")[0];
assert.ok(
  !/NaN|Infinity/.test(line.props.points),
  "An empty series must have valid chart coordinates",
);
const zeroDonut = analyticsCharts.StatusChart({
  items: [{ label: "Upcoming", value: 0, color: "red" }],
  total: 0,
  label: "Events",
});
assert.equal(
  all(zeroDonut, (node) => node.type === "circle").length,
  1,
  "No invalid arcs for an empty donut",
);
state = beforeAnalyticsState;
cursor = beforeAnalyticsCursor;
assert.equal(
  all(
    sidebar.AdminSidebar({ section: "news", role: "admin" }),
    (node) => node.type === "button" && node.key === "advertising",
  ).length,
  1,
);
assert.equal(
  all(
    sidebar.AdminSidebar({ section: "news", role: "admin" }),
    (node) => node.type === "button" && node.key === "settings",
  ).length,
  0,
);
assert.equal(routes.adminPath("advertising", "new"), "/admin/advertising/new");
assert.equal(routes.parseAdminRoute(["advertising"]).section, "advertising");
assert.equal(routes.parseAdminRoute(["socials"]).section, "settings");
state = [];
cursor = 0;
let advertisingTree = Advertising({
  role: "owner",
  preview: true,
  route: { section: "advertising", mode: "list" },
});
assert.equal(all(advertisingTree, (node) => node.type === "h1")[0].props.children, "Реклама");
assert.equal(
  all(advertisingTree, (node) => node.type === "button" && text(node).includes("Додати рекламу"))
    .length,
  1,
);
assert.equal(
  all(advertisingTree, (node) => node.type === "a" && node.props.href === "/admin/socials").length,
  0,
);
assert.equal(
  all(advertisingTree, (node) => node.type === Admin && node.props.embeddedSocials).length,
  0,
);
cursor = 0;
advertisingTree = Advertising({
  role: "owner",
  preview: true,
  route: { section: "advertising", mode: "new" },
});
assert.equal(
  all(advertisingTree, (node) => node.type === sliderEditor.PartnerSliderEditor)[0].props
    .startEditing,
  true,
);
assert.equal(
  all(advertisingTree, (node) => node.type === Admin && node.props.embeddedSocials).length,
  1,
);
assert.equal(
  all(advertisingTree, (node) => node.props.className?.includes("cms-advertising-editor-card"))
    .length,
  1,
);
assert.equal(
  all(advertisingTree, (node) => node.type === "button" && text(node) === "Зберегти").length,
  1,
);
assert.equal(
  all(advertisingTree, (node) => node.type === "button" && text(node) === "Скасувати").length,
  1,
);
assert.equal(
  all(advertisingTree, (node) => node.type === sliderEditor.PartnerSliderEditor)[0].props
    .hideActions,
  true,
);
assert.equal(all(advertisingTree, (node) => node.type === Admin)[0].props.hideActions, true);
assert.equal(all(advertisingTree, (node) => node.props.role === "tab").length, 2);
const renderAdvertisingTabs = () => {
  cursor = 0;
  return Advertising({
    role: "owner",
    preview: true,
    route: { section: "advertising", mode: "new" },
  });
};
const panel = (tree, key) => all(tree, (node) => node.props.id === `advertising-panel-${key}`)[0];
assert.equal(panel(advertisingTree, "slider").props.hidden, false);
assert.equal(panel(advertisingTree, "socials").props.hidden, true);
all(advertisingTree, (node) => node.props.id === "advertising-tab-socials")[0].props.onClick();
advertisingTree = renderAdvertisingTabs();
assert.equal(panel(advertisingTree, "slider").props.hidden, true);
assert.equal(panel(advertisingTree, "socials").props.hidden, false);
assert.equal(
  all(advertisingTree, (node) => node.type === sliderEditor.PartnerSliderEditor).length,
  1,
  "Keep the slider editor mounted when switching to social links",
);
all(advertisingTree, (node) => node.props.id === "advertising-tab-slider")[0].props.onClick();
advertisingTree = renderAdvertisingTabs();
assert.equal(panel(advertisingTree, "slider").props.hidden, false);
assert.equal(all(advertisingTree, (node) => node.type === Admin).length, 1);
const advertisingToolbar = all(
  advertisingTree,
  (node) => node.props.className === "cms-event-editor-toolbar",
)[0];
assert.equal(all(advertisingToolbar, (node) => text(node) === "Зберегти").length, 1);
state = [];
cursor = 0;
const embeddedSocialTree = Admin({
  owner: true,
  role: "owner",
  preview: true,
  embeddedSocials: true,
  route: { section: "settings", mode: "list" },
});
assert.equal(
  all(
    embeddedSocialTree,
    (node) => node.type === "form" && node.props.className === "cms-social-form",
  ).length,
  1,
);
assert.equal(all(embeddedSocialTree, (node) => node.type === "input").length, 5);
assert.equal(
  all(
    embeddedSocialTree,
    (node) => node.type === "header" || node.type === "footer" || node.type === "main",
  ).length,
  0,
);
state = [];
cursor = 0;
assert.equal(memberList.membersPerPage, 15);
assert.equal(
  JSON.stringify(memberList.memberPages(5, 12)),
  JSON.stringify([1, "…", 4, 5, 6, "…", 12]),
);
function render(overrides = {}) {
  cursor = 0;
  return Admin({
    owner: false,
    preview: true,
    route: routes.parseAdminRoute(adminUrl.slice(7).split("/")),
    ...overrides,
  });
}
function addMaterial(tree) {
  all(tree, (n) => n.type === "button" && n.props.className === "cms-primary")[0].props.onClick();
  return render();
}
function button(tree, key) {
  return all(tree, (n) => n.type === "button" && n.key === key)[0];
}

assert.equal(
  model.memberName({ firstName: "Ім’я", nickname: "Nickname", lastName: "Прізвище" }),
  'Ім’я "Nickname" Прізвище',
);
assert.equal(model.validDate("2026-02-30"), false);
assert.equal(model.validDate("2028-02-29"), true);
const event = {
  prize: "1000",
  bannerUrl: "/assets/test.png",
  startDate: "2026-10-13",
  startTime: "12:00",
  endDate: "2026-10-13",
  endTime: "14:00",
  stageAnnouncementDate: "2026-10-13",
  stageRegistrationDate: "2026-10-13",
  stageRegistrationCloseDate: "2026-10-13",
};
assert.doesNotThrow(() => model.validateEventDates(event));
const rangeNow = new Date("2026-10-14T12:00:00Z");
assert.equal(model.eventDateRange(rangeNow).min, "2020-01-01");
assert.equal(model.eventDateRange(rangeNow).max, "2027-12-31");
assert.doesNotThrow(() =>
  model.validateEventDates({ ...event, startDate: "2020-01-01", endDate: "2027-12-31" }, rangeNow),
);
for (const key of ["startDate", "endDate"])
  for (const date of ["1006-01-01", "2019-12-31", "2028-01-01", "3605-01-01"]) {
    assert.throws(
      () => model.validateEventDates({ ...event, [key]: date }, rangeNow),
      /01\.01\.2020.*31\.12\.2027/,
    );
  }
assert.equal(model.eventDateRange(new Date("2026-12-31T22:30:00Z")).max, "2028-12-31");

assert.throws(() => model.validateEventDates({ ...event, endTime: "11:00" }));
assert.throws(() => model.validateEventDates({ ...event, endTime: "25:00" }));
assert.equal(model.eventStatus({ status: "registration" }, "uk"), "Реєстрація триває");
assert.equal(model.imageSource("htt"), "");
assert.equal(model.imageSource("javascript:alert(1)"), "");
const person = {
  id: "member-1",
  firstName: "First",
  nickname: "Player",
  lastName: "Last",
  roleUk: "Гравець",
  roleEn: "Player",
  imageUrl: "",
  bioUk: "",
  bioEn: "",
};
const achievementRoster = load("app/lib/cms/achievement-roster.ts");
const achievementEditor = load("app/admin/achievement-roster-editor.tsx");
for (const name of [
  "Іван Player Петренко",
  'Іван "Player" Петренко',
  "Іван «Player» Петренко",
  "Іван “Player” Петренко",
]) {
  assert.equal(
    JSON.stringify(achievementRoster.parseAchievementName(name)),
    JSON.stringify({ firstName: "Іван", nickname: "Player", lastName: "Петренко" }),
  );
}
assert.equal(achievementRoster.parseAchievementName('Іван "Player').nickname, "");
assert.equal(achievementRoster.parseAchievementName("Іван Петренко").nickname, "");
const fivePlayers = Array.from({ length: 5 }, (_, index) => ({
  ...person,
  id: `player-${index + 1}`,
  imageUrl: "/player.jpg",
}));
const achievementData = {
  name: "Team",
  tournamentUk: "Cup",
  imageUrl: "/logo.png",
  rosterJson: JSON.stringify(fivePlayers),
};
assert.ok(!config.collections.pantheon.fields.some((field) => field.key.startsWith("title")));
const { withEventStageStatus } = load("app/lib/cms/event-winners.ts");
for (const [currentStage, status] of [
  ["announcement", "upcoming"],
  ["registration", "registration"],
  ["registration-closed", "registration"],
  ["playoffs", "live"],
  ["grand-final", "live"],
])
  assert.equal(
    withEventStageStatus({ currentStage, status: "upcoming" }).status,
    status,
    `The ${currentStage} stage determines the event status`,
  );
const finalWithWinners = {
  currentStage: "grand-final",
  winnersJson: JSON.stringify({ visible: true, data: achievementData }),
};
assert.equal(withEventStageStatus(finalWithWinners).status, "finished");
assert.equal(
  withEventStageStatus({
    ...finalWithWinners,
    winnersJson: JSON.stringify({ visible: true, data: { ...achievementData, rosterJson: "[]" } }),
  }).status,
  "live",
  "Incomplete winners do not finish a tournament",
);
assert.equal(
  withEventStageStatus({
    ...finalWithWinners,
    winnersJson: JSON.stringify({ visible: false, data: achievementData }),
  }).status,
  "live",
);
assert.equal(achievementRoster.achievementRosterIssues("[]").length, 5);
assert.equal(achievementRoster.achievementRosterIssues(JSON.stringify(fivePlayers)).length, 0);
const playersWithoutPhotos = fivePlayers.map((member) => ({ ...member, imageUrl: "" }));
assert.equal(
  achievementRoster.achievementRosterIssues(JSON.stringify(playersWithoutPhotos)).length,
  0,
);
assert.equal(
  model.recordIssues({
    id: 0,
    kind: "pantheon",
    visible: true,
    sortOrder: 0,
    data: { ...achievementData, rosterJson: JSON.stringify(playersWithoutPhotos) },
  }).length,
  0,
);
assert.equal(
  withEventStageStatus({
    ...finalWithWinners,
    winnersJson: JSON.stringify({
      visible: true,
      data: { ...achievementData, rosterJson: JSON.stringify(playersWithoutPhotos) },
    }),
  }).status,
  "finished",
);
assert.equal(
  achievementRoster.achievementRosterIssues(JSON.stringify(fivePlayers.slice(0, 4))).length,
  1,
);
assert.equal(
  achievementRoster.achievementRosterIssues(
    JSON.stringify([...fivePlayers, { ...person, id: "coach", roleEn: "Coach", imageUrl: "" }]),
  ).length,
  0,
);
assert.equal(
  model.recordIssues({
    id: 0,
    kind: "pantheon",
    visible: false,
    sortOrder: 0,
    data: achievementData,
  }).length,
  0,
);
assert.equal(
  model.recordIssues({
    id: 0,
    kind: "pantheon",
    visible: false,
    sortOrder: 0,
    data: { ...achievementData, imageUrl: "" },
  }).length,
  0,
);
let achievementValue = "[]";
function renderAchievement() {
  cursor = 0;
  return achievementEditor.AchievementRosterEditor({
    value: achievementValue,
    onChange: (value) => {
      achievementValue = value;
    },
    preview: true,
    disabled: false,
    onBusy: () => {},
    onNotice: () => {},
  });
}
let achievementTree = renderAchievement();
assert.equal(all(achievementTree, (node) => node.props?.role === "tab").length, 0);
assert.equal(
  all(achievementTree, (node) => node.props.className === "cms-achievement-player").length,
  5,
);
assert.equal(all(achievementTree, (node) => node.type === editors.PhotoPicker).length, 5);
for (let index = 0; index < 5; index++) {
  all(achievementTree, (node) => node.type === "input")[index].props.onChange({
    target: {
      value: `First ${String.fromCharCode(65 + index)} "Nickname ${String.fromCharCode(65 + index)}" Last ${String.fromCharCode(65 + index)}`,
    },
  });
  achievementTree = renderAchievement();
  all(achievementTree, (node) => node.type === editors.PhotoPicker)[index].props.onChange(
    `/player-${index}.jpg`,
  );
  achievementTree = renderAchievement();
  assert.equal(
    achievementRoster.achievementSlots(achievementValue)[index].imageUrl,
    `/player-${index}.jpg`,
  );
}
assert.equal(achievementRoster.achievementRosterIssues(achievementValue, true).length, 0);
achievementTree = renderAchievement();
assert.equal(
  all(achievementTree, (node) => node.type === "input")[0].props.value,
  'First A "Nickname A" Last A',
);
assert.equal(
  achievementRoster.achievementSlots(
    JSON.stringify([...fivePlayers, { ...person, id: "coach", roleEn: "Coach" }]),
  ).length,
  5,
);
assert.equal(
  all(
    views.PantheonCard({
      data: {
        ...achievementData,
        rosterJson: JSON.stringify([...fivePlayers, { ...person, id: "coach", roleEn: "Coach" }]),
      },
      id: 1,
      lang: "uk",
    }),
    (node) => node.type === views.TeamCard,
  ).length,
  5,
);
assert.equal(
  all(achievementTree, (node) => node.type === "input")[4].props.value,
  'First E "Nickname E" Last E',
);
state = [];
cursor = 0;
assert.equal(model.readRoster(model.validateRoster(JSON.stringify([person]))).length, 1);
assert.throws(() => model.validateRoster(JSON.stringify([person, person])));
assert.throws(() =>
  model.validateRoster(JSON.stringify([{ ...person, imageUrl: "javascript:alert(1)" }])),
);
assert.throws(() => model.validateRoster(JSON.stringify([{ ...person, firstName: "" }])));
assert.match(
  text(views.MemberProfile({ member: person, lang: "uk" })),
  /Про цього гравця поки нічого невідомо/,
);
assert.match(
  views.TeamCard({ member: person, lang: "uk", href: "/team/1" }).props.href,
  /^\/team\/1$/,
);
const formatted = views.FormattedText({ text: "## Title\n\n**Bold** text\n\n- One\n- Two" });
assert.equal(all(formatted, (n) => n.type === "h2").length, 1);
assert.equal(all(formatted, (n) => n.type === "strong").length, 1);
assert.equal(all(formatted, (n) => n.type === "li").length, 2);
const styled = views.FormattedText({
  text: "*Italic* and [link](https://example.com)\n\n1. One\n2. Two\n\n> Quote\n\n[unsafe](javascript:evil)",
});
assert.equal(all(styled, (n) => n.type === "em").length, 1);
assert.equal(all(styled, (n) => n.type === "a").length, 1);
assert.equal(all(styled, (n) => n.type === "ol").length, 1);
assert.equal(all(styled, (n) => n.type === "blockquote").length, 1);
let selection = textEditor.formatSelection("Hello world", 6, 11, "bold");
assert.equal(selection.text, "Hello **world**");
selection = textEditor.formatSelection(selection.text, selection.start, selection.end, "bold");
assert.equal(selection.text, "Hello world");
assert.equal(textEditor.formatSelection("Hello", 0, 5, "italic").text, "*Hello*");
assert.equal(textEditor.formatSelection("**Hello**", 2, 7, "italic").text, "***Hello***");
assert.equal(textEditor.formatSelection("**Hello**", 0, 9, "bold").text, "Hello");
assert.equal(textEditor.formatSelection("One\nTwo", 0, 7, "list").text, "- One\n- Two");
assert.equal(
  textEditor.formatSelection("Link", 0, 4, "link", "https://example.com").text,
  "[Link](https://example.com)",
);
const linkAncestor = {
  nodeType: 1,
  closest: (selector) => (selector === "a" ? linkAncestor : null),
};
const headingAncestor = {
  nodeType: 1,
  closest: (selector) => (selector === "h2" ? headingAncestor : null),
};
const quoteAncestor = {
  nodeType: 1,
  closest: (selector) => (selector === "blockquote" ? quoteAncestor : null),
};
const plainAncestor = { nodeType: 1, closest: () => null };
const linkedText = { nodeType: 3, textContent: "linked", parentElement: linkAncestor };
const plainText = { nodeType: 3, textContent: "plain", parentElement: plainAncestor };
const headingText = { nodeType: 3, textContent: "heading", parentElement: headingAncestor };
const quoteText = { nodeType: 3, textContent: "quote", parentElement: quoteAncestor };
const selectable = [linkedText, plainText, headingText, quoteText];
const field = {
  nodeType: 1,
  contains: () => true,
  ownerDocument: {
    queryCommandState: () => false,
    createTreeWalker: () => {
      let index = 0;
      return { nextNode: () => selectable[index++] || null };
    },
  },
};
function rangeFor(nodes) {
  return {
    collapsed: false,
    startContainer: field,
    endContainer: field,
    startOffset: 0,
    endOffset: 4,
    intersectsNode: (node) => nodes.includes(node),
  };
}
assert.equal(textEditor.selectedTools(field, rangeFor([plainText])).link, false);
assert.equal(textEditor.selectedTools(field, rangeFor([linkedText])).link, true);
assert.equal(textEditor.selectedTools(field, rangeFor([linkedText, plainText])).link, false);
const headingState = textEditor.selectedTools(field, rangeFor([headingText]));
assert.equal(headingState.heading, true);
assert.equal(textEditor.blockToggleCommand("heading", headingState).argument, "p");
assert.equal(
  textEditor.blockToggleCommand("heading", { ...headingState, heading: false }).argument,
  "h2",
);
const quoteState = textEditor.selectedTools(field, rangeFor([quoteText]));
assert.equal(quoteState.quote, true);
assert.equal(textEditor.blockToggleCommand("quote", quoteState).name, "outdent");
assert.equal(
  textEditor.blockToggleCommand("quote", { ...quoteState, quote: false }).argument,
  "blockquote",
);
assert.match(
  richText.markdownToEditorHtml("**Bold** and *italic*"),
  /<strong>Bold<\/strong> and <em>italic<\/em>/,
);
assert.ok(
  !richText
    .markdownToEditorHtml("<script>alert(1)</script> [bad](javascript:evil)")
    .includes("<script>"),
);
assert.ok(!richText.markdownToEditorHtml("[bad](javascript:evil)").includes("<a "));
const textNode = (text) => ({ nodeType: 3, textContent: text });
function element(tag, kids = [], attributes = {}) {
  return {
    nodeType: 1,
    tagName: tag,
    childNodes: kids,
    children: kids.filter((kid) => kid.nodeType === 1),
    getAttribute: (key) => attributes[key] || null,
  };
}
const visual = element("DIV", [
  element("P", [
    element("B", [textNode("Bold")]),
    textNode(" and "),
    element("I", [textNode("italic")]),
    textNode(" "),
    element("A", [textNode("link")], { href: "https://example.com" }),
  ]),
]);
assert.equal(
  richText.editorToMarkdown(visual),
  "**Bold** and *italic* [link](https://example.com)",
);
assert.equal(
  richText.editorToMarkdown(
    element("DIV", [textNode("First"), element("DIV", [textNode("Second")])]),
  ),
  "First\n\nSecond",
);
assert.equal(
  richText.editorToMarkdown(
    element("DIV", [element("A", [textNode("unsafe")], { href: "javascript:evil" })]),
  ),
  "unsafe",
);
const untranslated = {
  id: 123,
  titleUk: "Український заголовок",
  bodyUk: "Український опис",
  excerptUk: "Анонс",
  titleEn: "",
  bodyEn: "",
  excerptEn: "",
};
assert.equal(newsLocale.newsText(untranslated, "en").title, untranslated.titleUk);
assert.equal(
  newsLocale.newsText({ ...untranslated, titleEn: "English title" }, "en").language,
  "uk",
);
assert.equal(
  newsLocale.newsText({ ...untranslated, titleEn: "English title", bodyEn: "English body" }, "en")
    .title,
  "English title",
);
assert.equal(
  newsLocale.newsText({ ...untranslated, titleEn: "English title", bodyEn: "English body" }, "uk")
    .title,
  untranslated.titleUk,
);
assert.equal(newsLocale.newsMatchesQuery(untranslated, "#000123"), true);

for (const [slug, kind] of Object.entries(routes.adminSections)) {
  assert.equal(routes.adminPath(kind), `/admin/${slug}`);
  assert.equal(routes.parseAdminRoute([slug]).mode, "list");
  assert.equal(routes.parseAdminRoute([slug, "new"]).mode, "new");
  assert.equal(routes.parseAdminRoute([slug, "123", "edit"]).id, 123);
  assert.equal(routes.parseAdminRoute([slug, "-106", "edit"]).id, -106);
}
for (const segments of [
  ["unknown"],
  ["news", "0", "edit"],
  ["news", "abc", "edit"],
  ["news", "new", "edit"],
  ["news", "123"],
  ["news", "1", "edit", "extra"],
  ["__proto__"],
])
  assert.equal(routes.parseAdminRoute(segments), null);
assert.equal(dates.parseDateInput("29.02.2024"), "2024-02-29");
assert.equal(dates.parseDateInput("29.02.2025"), "29.02.2025");
assert.equal(dates.parseDateInput("14/10/2026"), "2026-10-14");
assert.equal(dates.parseDateInput("14102026"), "2026-10-14");
assert.equal(dates.formatDateTyping("1").text, "1");
assert.equal(dates.formatDateTyping("14").text, "14.");
assert.equal(dates.formatDateTyping("14.1").text, "14.1");
assert.equal(dates.formatDateTyping("14.10").text, "14.10.");
assert.equal(dates.formatDateTyping("14102026").text, "14.10.2026");
assert.equal(dates.formatDateTyping("14", "14.", 2, "deleteContentBackward").text, "1");
assert.equal(dates.formatDateTyping("14.10", "14.10.", 5, "deleteContentBackward").text, "14.1");
assert.equal(
  dates.formatDateTyping("14.10.202", "14.10.2026", 9, "deleteContentBackward").text,
  "14.10.202",
);
assert.equal(dates.formatDateTyping("2026-10-14").text, "14.10.2026");
assert.equal(dates.formatDateTyping("14.10.1006").text, "14.10.1006");
assert.equal(dates.formatDateTyping("14.10.3605").text, "14.10.3605");

assert.equal(dates.formatDateTyping("32", "3", 2, "insertText").text, "2");
assert.equal(dates.formatDateTyping("4", "", 1, "insertText").text, "");
assert.equal(dates.formatDateTyping("4", "", 1, "insertText").warning, true);
assert.equal(dates.formatDateTyping("34", "3", 2, "insertText").text, "3");
assert.equal(dates.formatDateTyping("14.2", "14.", 4, "insertText").text, "14.");
assert.equal(dates.formatDateTyping("14.2", "14.", 4, "insertText").warning, true);
assert.equal(dates.formatDateTyping("14.3", "14.1", 4, "insertText").text, "14.1");
assert.equal(dates.formatDateTyping("14.01", "14.0", 5, "insertText").text, "14.01.");
assert.equal(dates.formatDateTyping("99", "9", 2, "insertText").text, "9");
assert.equal(dates.formatDateTyping("14.13", "14.1", 5, "insertText").text, "14.1");
assert.equal(dates.formatDateTyping("00", "0", 2, "insertText").text, "0");
assert.equal(dates.formatDateTyping("14.00", "14.0", 5, "insertText").text, "14.0");
assert.equal(dates.formatDateTyping("31.04", "31.0", 5, "insertText").text, "31.0");
assert.equal(dates.formatDateTyping("30.04.2026").text, "30.04.2026");
assert.equal(dates.formatDateTyping("29.02.2024").text, "29.02.2024");
assert.equal(dates.formatDateTyping("29.02.2025", "29.02.202", 10, "insertText").text, "29.02.202");
assert.equal(dates.formatDateTyping("32.13.2026", "", 10, "insertFromPaste").text, "");

assert.equal(dates.displayDate("2026-10-14"), "14.10.2026");
assert.equal(dates.calendarDays("2024-01")[0], "2024-01-01");
assert.equal(dates.calendarDays("2024-02").filter(Boolean).length, 29);
assert.equal(dates.calendarDays("2025-02").filter(Boolean).length, 28);
assert.equal(dates.shiftMonth("2024-01-31", 1), "2024-02-29");
assert.equal(dates.shiftMonth("2025-01-31", 1), "2025-02-28");
assert.equal(dates.shiftDate("2026-12-31", 1), "2027-01-01");
let tree = render();
assert.equal(
  all(tree, (n) => n.props.className === "cms-list-heading cms-section-controls").length,
  1,
);
assert.equal(all(tree, (n) => n.props.className === "cms-content-start").length, 1);
assert.equal(all(tree, (n) => n.props.className === "cms-admin-search-row").length, 1);
assert.equal(
  all(
    all(tree, (n) => n.props.className === "cms-list-heading cms-section-controls")[0],
    (n) => n.props.className === "cms-admin-search-row",
  ).length,
  1,
  "Search and add controls share the row below the description",
);
assert.equal(
  all(
    tree,
    (n) =>
      n.props["aria-label"] ===
      "\u041c\u043e\u0432\u0430 \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0443",
  ).length,
  0,
);
assert.equal(all(tree, (n) => n.type === "button" && String(n.key).startsWith("page-")).length, 0);
all(tree, (n) => n.type === "button" && n.props.className === "cms-primary")[0].props.onClick();
tree = render();
assert.equal(
  all(tree, (n) => n.props.className === "cms-list-heading cms-section-controls").length,
  1,
);
assert.equal(
  all(
    all(tree, (n) => n.props.className === "cms-content-start")[0],
    (n) => n.type === editors.PhotoPicker,
  ).length,
  1,
);
function saveButton(tree) {
  return all(tree, (n) => n.type === "button" && n.props.type === "submit")[0];
}
assert.equal(saveButton(tree).props["aria-disabled"], false);
assert.equal(all(tree, (n) => n.props.className === "cms-required-hint").length, 0);
assert.equal(
  all(tree, (n) => n.type === "button" && n.props.type === "submit")[0].props["aria-disabled"],
  false,
);
all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
tree = render();
assert.equal(all(tree, (n) => n.props.className === "cms-required-hint").length, 1);
assert.equal(state[0].savedRecords?.length || 0, 0);
assert.equal(
  all(tree, (n) => n.type === "button" && n.props.type === "submit")[0].props.disabled,
  false,
);
all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
tree = render();
assert.equal(all(tree, (n) => n.props.className === "cms-required-hint").length, 1);
assert.ok(
  !text(all(tree, (n) => n.props.className === "cms-required-hint")[0]).includes("українською"),
);
all(tree, (n) => n.type === editors.PhotoPicker)[0].props.onChange("/assets/test.jpg");
tree = render();
const writingCard = all(tree, (n) => n.props.id === "news-editor-panel-general")[0];
const publicationField = all(writingCard, (n) => n.type === dates.DateField)[0];
assert.equal(publicationField.props.label, "Дата публікації");
assert.equal(publicationField.props.value, "");
assert.equal(publicationField.props.placeholder, "Поточна дата");
publicationField.props.onChange("2020-02-29");
tree = render();
assert.equal(all(tree, (n) => n.type === dates.DateField)[0].props.value, "2020-02-29");
all(tree, (n) => n.type === dates.DateField)[0].props.onChange("");
tree = render();
assert.equal(all(writingCard, (n) => n.type === "button" && n.key === "en").length, 0);
assert.equal(all(writingCard, (n) => n.type === textEditor.NewsTitleField).length, 1);
assert.equal(all(writingCard, (n) => n.type === textEditor.NewsDescriptionEditor).length, 2);
const summaryEditor = all(writingCard, (n) => n.type === textEditor.NewsDescriptionEditor)[0];
assert.equal(summaryEditor.props.label, "Короткий опис");
assert.equal(Boolean(summaryEditor.props.required), false);
assert.equal(summaryEditor.props.value, "");
assert.equal(all(tree, (n) => n.props.className === "cms-translation").length, 0);
all(tree, (n) => n.type === textEditor.NewsTitleField)[0].props.onChange("News draft");
tree = render();
all(
  all(tree, (node) => node.key === "category")[0],
  (node) => node.type === "select",
)[0].props.onChange({ target: { value: "amaterasu" } });
tree = render();
all(
  tree,
  (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk",
)[0].props.onChange("News body");
tree = render();
assert.equal(saveButton(tree).props["aria-disabled"], false);
const beforeLanguageChange = JSON.stringify(state[0]);
interfaceLanguage = "en";
tree = render();
assert.equal(text(all(tree, (n) => n.type === "h1")[0]), "News");
assert.equal(text(all(tree, (n) => n.type === "button" && n.props.type === "submit")[0]), "Save");
assert.equal(all(tree, (n) => n.type === textEditor.NewsTitleField)[0].props.label, "News title");
assert.equal(
  all(tree, (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk")[0].props
    .label,
  "News description",
);
assert.equal(
  all(tree, (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk")[0].props
    .value,
  "News body",
);
assert.equal(all(tree, (n) => n.type === editors.PhotoPicker)[0].props.value, "/assets/test.jpg");
assert.equal(state[0].language, "uk");
assert.equal(JSON.stringify(state[0]), beforeLanguageChange);
for (const collection of Object.values(config.collections)) {
  assert.ok(!/[\u0400-\u04ff]/.test(adminLocale.translateAdmin(collection.label, "en")));
  for (const field of collection.fields)
    assert.ok(!/[\u0400-\u04ff]/.test(adminLocale.translateAdmin(field.label, "en")));
}
const originalBody = state[0].drafts["news:new"].data.bodyUk;
state[0].drafts["news:new"].data.bodyUk = "\u041d\u043e\u0432\u0438\u043d\u0438";
tree = render();
assert.equal(
  all(tree, (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk")[0].props
    .value,
  "\u041d\u043e\u0432\u0438\u043d\u0438",
);
state[0].drafts["news:new"].data.bodyUk = originalBody;
interfaceLanguage = "uk";
tree = render();
assert.equal(saveButton(tree).props["aria-disabled"], false);
assert.equal(all(tree, (n) => n.props.id === "cms-preview").length, 0);
button(tree, "events").props.onClick();
tree = render();
button(tree, "news").props.onClick();
tree = addMaterial(render());
assert.equal(all(tree, (n) => n.type === textEditor.NewsTitleField)[0].props.value, "News draft");
adminUrl = adminHistory[adminHistory.length - 3];
assert.equal(routes.parseAdminRoute(adminUrl.slice(7).split("/")).section, "events");
tree = render();
adminUrl = "/admin/news/new";
tree = render();
button(tree, "events").props.onClick();
tree = render();
all(tree, (n) => n.type === "button" && n.props.className === "cms-primary")[0].props.onClick();
tree = render();
assert.equal(all(tree, (n) => n.type === dates.DateField).length, 0);
const eventDateMode = all(tree, (node) => node.type === "label" && node.key === "dateMode")[0];
all(eventDateMode, (node) => node.type === "select")[0].props.onChange({
  target: { value: "soon" },
});
tree = render();
assert.equal(
  all(tree, (node) => node.type === dates.DateField).length,
  0,
  "Coming soon hides the calendar fields",
);
assert.equal(all(tree, (node) => node.type === "input" && node.props.type === "time").length, 0);
all(
  all(tree, (node) => node.type === "label" && node.key === "dateMode")[0],
  (node) => node.type === "select",
)[0].props.onChange({ target: { value: "scheduled" } });
tree = render();
assert.equal(all(tree, (n) => n.type === "input" && n.props.type === "time").length, 0);
assert.equal(all(tree, (n) => n.props.className === "cms-event-dates").length, 0);
const eventTypeField = all(tree, (n) => n.type === "label" && n.key === "eventType")[0];
assert.deepEqual(
  all(eventTypeField, (n) => n.type === "option").map((node) => node.props.value),
  ["", "tournament", "pubstomp"],
);
assert.equal(all(tree, (n) => n.type === "label" && n.key === "name").length, 1);
for (const key of [
  "nameEn",
  "descriptionEn",
  "roadmapUk",
  "regulationsUk",
  "conditionsUk",
  "teamSize",
  "showTypeTag",
])
  assert.equal(all(tree, (n) => n.type === "label" && n.key === key).length, 0);
const participantField = all(tree, (n) => n.type === "label" && n.key === "participantCount")[0];
assert.deepEqual(
  all(participantField, (n) => n.type === "option").map((n) => n.props.value),
  ["", "4", "8", "12", "16", "32", "64"],
);
all(eventTypeField, (n) => n.type === "select")[0].props.onChange({
  target: { value: "pubstomp" },
});
tree = render();
assert.equal(all(tree, (n) => n.type === "label" && n.key === "regulationsUk").length, 0);
assert.equal(all(tree, (n) => n.type === "label" && n.key === "location").length, 1);
assert.equal(all(tree, (n) => n.type === "label" && n.key === "tournamentName").length, 1);
assert.equal(
  all(tree, (n) => n.type === dates.DateField).length,
  0,
  "Pubstomps use stage dates instead of duplicate calendar fields",
);
assert.equal(all(tree, (n) => n.props.className === "cms-event-dates").length, 0);
assert.equal(all(tree, (n) => n.type === EventStagesEditor).length, 0);
assert.equal(all(tree, (n) => n.props.id === "event-editor-tab-winners").length, 0);
all(tree, (n) => n.props.id === "event-editor-tab-stages")[0].props.onClick();
tree = render();
assert.equal(all(tree, (n) => n.type === EventStagesEditor).length, 1);
all(tree, (n) => n.props.id === "event-editor-tab-general")[0].props.onClick();
tree = render();
assert.equal(all(tree, (n) => n.type === "label" && n.key === "discipline").length, 1);
for (const key of [
  "prize",
  "currency",
  "registrationMode",
  "bracketFormat",
  "tournamentFormat",
  "participantCount",
])
  assert.equal(all(tree, (n) => n.type === "label" && n.key === key).length, 0);
all(
  all(tree, (n) => n.type === "label" && n.key === "eventType")[0],
  (n) => n.type === "select",
)[0].props.onChange({ target: { value: "tournament" } });
tree = render();
assert.equal(all(tree, (n) => n.props.id === "event-editor-tab-winners").length, 1);
assert.equal(all(tree, (n) => n.props.id === "event-editor-tab-winners")[0].props.disabled, true);
all(tree, (n) => n.props.id === "event-editor-tab-winners")[0].props.onClick();
tree = render();
assert.equal(all(tree, (n) => n.props.id === "event-editor-panel-winners").length, 0);
all(tree, (n) => n.props.id === "event-editor-tab-stages")[0].props.onClick();
tree = render();
const winnerStageEditor = all(tree, (n) => n.type === EventStagesEditor)[0];
winnerStageEditor.props.onChange({
  ...winnerStageEditor.props.data,
  dateMode: "scheduled",
  currentStage: "grand-final",
});
assert.equal(state[0].drafts["events:new"].data.status, "live");
tree = render();
assert.equal(all(tree, (n) => n.props.id === "event-editor-tab-winners")[0].props.disabled, false);
const beforeViewingWinners = JSON.stringify(state[0].drafts);
all(tree, (n) => n.props.id === "event-editor-tab-winners")[0].props.onClick();
tree = render();
assert.equal(
  all(tree, (n) => n.type === load("app/admin/event-winners-editor.tsx").EventWinnersEditor).length,
  1,
);
assert.equal(
  JSON.stringify(state[0].drafts),
  beforeViewingWinners,
  "Opening the winners tab does not create or publish winners",
);
all(
  tree,
  (n) => n.type === load("app/admin/event-winners-editor.tsx").EventWinnersEditor,
)[0].props.onChange(finalWithWinners.winnersJson);
assert.equal(state[0].drafts["events:new"].data.status, "finished");
tree = render();
all(
  tree,
  (n) => n.type === load("app/admin/event-winners-editor.tsx").EventWinnersEditor,
)[0].props.onChange("");
assert.equal(state[0].drafts["events:new"].data.status, "live");
winnerStageEditor.props.onChange({
  ...state[0].drafts["events:new"].data,
  currentStage: "playoffs",
});
tree = render();
assert.equal(all(tree, (n) => n.props.id === "event-editor-tab-winners")[0].props.disabled, true);
assert.equal(all(tree, (n) => n.props.id === "event-editor-panel-winners").length, 0);
assert.equal(all(tree, (n) => n.props.id === "event-editor-panel-stages").length, 1);
all(tree, (n) => n.props.id === "event-editor-tab-general")[0].props.onClick();
tree = render();
const currencyField = all(
  tree,
  (n) => n.key === "currency" && typeof n.props.onChange === "function",
)[0];
assert.ok(currencyField);
assert.equal(currencyField.props.value, "");
currencyField.props.onChange("EUR");
tree = render();
assert.equal(state[0].drafts["events:new"].data.currency, "EUR");
button(tree, "news").props.onClick();
tree = addMaterial(render());
all(
  tree,
  (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk",
)[0].props.onChange("UA draft");
tree = render();
assert.equal(all(tree, (n) => n.type === textEditor.NewsTitleField).length, 1);
assert.equal(all(tree, (n) => n.type === textEditor.NewsDescriptionEditor).length, 2);
assert.equal(saveButton(tree).props["aria-disabled"], false);
assert.equal(state[0].drafts["news:new"].data.titleEn, "");
assert.equal(state[0].drafts["news:new"].data.bodyEn, "");
assert.equal(
  all(tree, (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk")[0].props
    .value,
  "UA draft",
);
assert.equal(
  all(tree, (n) => n.type === "button" && n.props.type === "submit")[0].props.disabled,
  false,
);
const cancel = all(
  tree,
  (n) =>
    n.type === "button" && text(n) === "\u0421\u043a\u0430\u0441\u0443\u0432\u0430\u0442\u0438",
)[0];
assert.ok(cancel);
assert.equal(
  text(all(tree, (n) => n.type === "button" && n.props.type === "submit")[0]),
  "\u0417\u0431\u0435\u0440\u0435\u0433\u0442\u0438",
);
assert.equal(
  all(
    tree,
    (n) => n.type === "button" && text(n) === "\u0414\u043e \u0441\u043f\u0438\u0441\u043a\u0443",
  ).length,
  0,
);
const uncancelledWorkspace = structuredClone(state[0]);
cancel.props.onClick();
tree = render();
assert.equal(adminUrl, "/admin/news");
assert.equal(state[0].drafts["news:new"], undefined);
assert.equal(state[0].drafts["events:new"].data.currency, "EUR");
assert.equal(state[0].savedRecords?.length || 0, 0);
tree = addMaterial(tree);
assert.equal(all(tree, (n) => n.type === textEditor.NewsDescriptionEditor)[0].props.value, "");
assert.equal(all(tree, (n) => n.type === textEditor.NewsTitleField)[0].props.value, "");
assert.equal(all(tree, (n) => n.type === editors.PhotoPicker)[0].props.value, "");
assert.equal(
  all(tree, (n) => n.props.className === "cms-primary cms-publication-toggle")[0].props[
    "data-published"
  ],
  false,
);
assert.equal(
  all(tree, (n) => n.type === "button" && n.props.type === "submit")[0].props["aria-disabled"],
  false,
);
state[0] = uncancelledWorkspace;
tree = render();
const restored = session.restoreWorkspace(JSON.parse(JSON.stringify(state[0])));
assert.equal(session.restoreWorkspace({ ...state[0], section: "page-about" }).section, "news");
assert.equal(restored.drafts["news:new"].data.titleUk, "News draft");
state = [restored];
tree = render();
assert.equal(
  all(tree, (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk")[0].props
    .value,
  "UA draft",
);
button(tree, "news").props.onClick();
tree = addMaterial(render());
assert.equal(saveButton(tree).props["aria-disabled"], false);
const area = crop.cropArea(1600, 1200, 1200, 630, 1, 50, 50);
assert.equal(area.sw, 1600);
assert.equal(area.sh, 840);
assert.equal(area.sx, 0);
assert.equal(area.sy, 180);
const zoomed = crop.cropArea(1600, 1200, 1200, 630, 2, 100, 100);
assert.equal(zoomed.sw, 800);
assert.equal(zoomed.sh, 420);
assert.equal(zoomed.sx + zoomed.sw, 1600);
assert.equal(zoomed.sy + zoomed.sh, 1200);
assert.equal(crop.imagePresets.portrait.width / crop.imagePresets.portrait.height, 0.8);
const cropRatio = 1200 / 630;
const frame = geometry.initialCrop(1600, 1200, cropRatio);
for (const [sourceWidth, sourceHeight] of [
  [1850, 850],
  [600, 750],
  [360, 60],
  [100, 100],
])
  for (const [availableWidth, availableHeight] of [
    [810, 200],
    [810, 500],
    [280, 160],
  ]) {
    const plane = geometry.fitImagePlane(
      sourceWidth,
      sourceHeight,
      availableWidth,
      availableHeight,
    );
    assert.ok(plane.width <= availableWidth + 1e-8 && plane.height <= availableHeight + 1e-8);
    assert.ok(Math.abs(plane.width / plane.height - sourceWidth / sourceHeight) < 1e-8);
  }
assert.equal(frame.width, 1600);
assert.equal(frame.height, 840);
assert.equal(frame.y, 180);
for (const corner of ["nw", "ne", "sw", "se"])
  for (const dx of [-10000, -100, 100, 10000])
    for (const dy of [-10000, 10000]) {
      const resized = geometry.resizeCrop(frame, corner, dx, dy, 1600, 1200);
      assert.ok(Math.abs(resized.width / resized.height - cropRatio) < 1e-8);
      assert.ok(
        resized.x >= -1e-8 &&
          resized.y >= -1e-8 &&
          resized.x + resized.width <= 1600 + 1e-8 &&
          resized.y + resized.height <= 1200 + 1e-8,
      );
    }
const reduced = geometry.scaleCrop(frame, 0.5, 1600, 1200);
assert.equal(geometry.cropNeedsUpscale(frame, 1200, 630), false);
assert.equal(geometry.cropNeedsUpscale(reduced, 1200, 630), true);
const moved = geometry.moveCrop(reduced, 10000, -10000, 1600, 1200);
assert.equal(moved.x + moved.width, 1600);
assert.equal(moved.y, 0);

let roster = JSON.stringify([person]);
const props = {
  value: roster,
  onChange: (value) => {
    roster = value;
  },
  language: "uk",
  preview: true,
  onBusy: () => {},
  onNotice: () => {},
};
let rosterTree = editors.RosterEditor(props);
all(
  rosterTree,
  (n) => n.type === "button" && text(n).includes("Додати учасника"),
)[0].props.onClick();
let members = model.readRoster(roster);
assert.equal(members.length, 2);
assert.notEqual(members[0].id, members[1].id);
rosterTree = editors.RosterEditor({ ...props, value: roster });
all(rosterTree, (n) => n.type === "input")[4].props.onChange({ target: { value: "Second" } });
members = model.readRoster(roster);
assert.equal(members[0].firstName, "First");
assert.equal(members[1].firstName, "Second");
assert.equal(
  config.collections.sponsors.fields.find((f) => f.key === "partnerPage").defaultValue,
  true,
);
assert.equal(
  config.collections.sponsors.fields.find((f) => f.key === "sliderImageUrl").imagePreset,
  "slider",
);
assert.equal(crop.imagePresets.slider.width, 510);
assert.equal(crop.imagePresets.slider.height, 93);
const partnerRecord = {
  id: 0,
  kind: "sponsors",
  data: {
    name: "Partner",
    status: "official",
    imageUrl: "/assets/main.png",
    url: "https://example.com",
    header: true,
    descriptionUk: "Partner description",
  },
  visible: true,
  sortOrder: 0,
  updatedAt: "",
};
assert.equal(model.recordIssues(partnerRecord).length, 0);
partnerRecord.data.sliderImageUrl = "/assets/slider.png";
assert.equal(model.recordIssues(partnerRecord).length, 0);
assert.equal(
  all(views.SliderPartnerLogo({ data: partnerRecord.data }), (n) => n.props.src)[0].props.src,
  "/assets/slider.png",
);
assert.equal(
  all(views.PartnerCard({ data: partnerRecord.data, lang: "uk" }), (n) => n.props.src)[0].props.src,
  "/assets/main.png",
);
delete partnerRecord.data.sliderImageUrl;
partnerRecord.data.header = false;
assert.equal(model.recordIssues(partnerRecord).length, 0);
for (const key of ["name", "url", "imageUrl", "descriptionUk"]) {
  const complete = {
    ...partnerRecord,
    data: { ...partnerRecord.data, sliderImageUrl: "/assets/slider.png" },
  };
  complete.data[key] = "";
  assert.ok(model.recordIssues(complete).length > 0);
}
assert.equal(config.collections.news.fields.find((field) => field.key === "sourceUrl").type, "url");
assert.equal(
  config.collections.news.fields.find((field) => field.key === "sourceName").required,
  false,
);

(async () => {
  const api = load("app/api/admin/content/route.ts");
  function request(kind, data, visible = true, id) {
    return new Request("http://localhost:3000/api/admin/content", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
      body: JSON.stringify({ kind, data, visible, sortOrder: 0, id }),
    });
  }
  let response = await api.POST(
    request("news", {
      titleUk: "Новина",
      bodyUk: "Опис новини",
      excerptUk: "Короткий анонс",
      category: "dota2",
      titleEn: "",
      bodyEn: "",
      imageUrl: "/assets/test.jpg",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(writes.length, 1);
  assert.match(writes[0].values.slug, /^news-[a-f0-9-]+$/);
  assert.equal(writes[0].values.excerptUk, "Короткий анонс");
  assert.equal(writes[0].values.category, "dota2");
  const longSummary = await api.POST(
    request("news", {
      titleUk: "News",
      bodyUk: "Full story",
      imageUrl: "/assets/test.jpg",
      excerptUk: "x".repeat(221),
    }),
  );
  assert.equal(longSummary.status, 400, "Summary length is enforced by the server");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].values.status, "published");
  response = await api.POST(
    request("events", {
      name: "Event",
      status: "registration",
      ...event,
      startDate: "1006-01-01",
      stageAnnouncementDate: "1006-01-01",
      stageRegistrationDate: "1006-01-01",
      stageRegistrationCloseDate: "1006-01-01",
      descriptionUk: "Description",
    }),
  );
  assert.equal(response.status, 400);
  assert.equal(writes.length, 1);
  const dateRangeResponse = await response.json();
  assert.match(dateRangeResponse.error, /01\.01\.2020/);
  response = await api.POST(
    request("events", {
      name: "Event",
      status: "registration",
      ...event,
      endTime: "11:00",
      descriptionUk: "Description",
    }),
  );
  assert.equal(response.status, 400);
  assert.equal(writes.length, 1);
  response = await api.POST(
    request("events", {
      name: "Event",
      status: "registration",
      ...event,
      descriptionUk: "Description",
      winnersJson: JSON.stringify({ visible: true, data: achievementData }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(writes.length, 2);
  assert.equal(JSON.parse(writes[1].values.data.winnersJson).data.name, achievementData.name);
  assert.equal(writes[1].values.data.status, "finished", "The server finishes events with winners");
  response = await api.POST(
    request("events", {
      name: "Invalid winners",
      status: "registration",
      ...event,
      descriptionUk: "Description",
      winnersJson: JSON.stringify({
        visible: true,
        data: { ...achievementData, rosterJson: "[]" },
      }),
    }),
  );
  assert.equal(response.status, 400, "Tournament winners must have a complete five-player roster");
  assert.equal(writes.length, 2);
  response = await api.POST(request("pantheon", achievementData));
  assert.equal(response.status, 200);
  response = await api.POST(
    request("pantheon", {
      ...achievementData,
      rosterJson: JSON.stringify(fivePlayers.slice(0, 4)),
    }),
  );
  assert.equal(response.status, 400);
  assert.equal(writes.length, 3);
  response = await api.POST(request("news", { titleUk: "Title", bodyUk: "Body" }));
  assert.equal(response.status, 400);
  assert.equal(writes.length, 3);
  response = await api.POST(
    request("pantheon", { name: "Team", tournamentUk: "Cup", titleUk: "Winner", rosterJson: "[]" }),
  );
  assert.equal(response.status, 400);
  assert.equal(writes.length, 3);
  previousNews = {
    id: 1,
    slug: "old-news",
    publishedAt: new Date("2026-10-01T10:00:00Z"),
    category: "amaterasu",
  };
  response = await api.POST(
    request("news", { titleUk: "Title", bodyUk: "Body", imageUrl: "/assets/test.jpg" }, false, 1),
  );
  assert.equal(response.status, 200);
  assert.equal(writes[3].values.publishedAt.toISOString(), "2026-10-01T10:00:00.000Z");
  response = await api.POST(
    request("sponsors", {
      name: "Partner",
      imageUrl: "/assets/main.png",
      url: "https://example.com",
      header: true,
    }),
  );
  assert.equal(response.status, 400);
  assert.equal(writes.length, 4);
  response = await api.POST(
    request("sponsors", {
      name: "Partner",
      imageUrl: "/assets/main.png",
      sliderImageUrl: "/assets/slider.png",
      url: "https://example.com",
      header: true,
      descriptionUk: "Partner description",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(writes.length, 5);
  tree = render();
  assert.equal(
    all(tree, (n) => n.type === "button" && n.props.type === "submit")[0].props.disabled,
    false,
  );
  all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.ok(text(tree).includes("Матеріал збережено для поточної сесії."));
  assert.equal(writes.length, 5);
  assert.equal(all(tree, (n) => n.type === "form").length, 0);
  assert.equal(adminUrl, "/admin/news");
  const savedSession = session.restoreWorkspace(JSON.parse(JSON.stringify(state[0])));
  assert.equal(savedSession.savedRecords.length, 1);
  assert.equal(savedSession.savedRecords[0].data.titleUk, "News draft");
  state = [savedSession];
  tree = render();
  const savedList = all(tree, (n) => n.props.className === "cms-list")[0];
  assert.equal(all(savedList, (n) => n.type === "button").length, 1);
  all(savedList, (n) => n.type === "button")[0].props.onClick();
  tree = render();
  assert.equal(all(tree, (n) => n.type === textEditor.NewsTitleField)[0].props.value, "News draft");
  all(
    tree,
    (n) => n.type === textEditor.NewsDescriptionEditor && n.key === "bodyUk",
  )[0].props.onChange("Updated description");
  tree = render();
  all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.equal(state[0].savedRecords.length, 1);
  assert.equal(state[0].savedRecords[0].data.bodyUk, "Updated description");
  assert.equal(all(tree, (n) => n.type === "form").length, 0);
  assert.equal(adminUrl, "/admin/news");
  adminUrl = "/admin/socials";
  tree = render();
  const socialForm = all(
    tree,
    (n) => n.type === "form" && n.props.className === "cms-social-form",
  )[0];
  assert.ok(socialForm);
  assert.equal(all(tree, (n) => n.props.className === "cms-list-heading").length, 0);
  assert.equal(all(tree, (n) => n.props.className === "cms-social-row").length, 5);
  assert.equal(all(tree, (n) => n.type === socialLogos.SocialLogo).length, 5);
  assert.equal(socialLogos.socialLogoSource("Discord"), "/assets/discord.svg");
  assert.equal(socialLogos.socialLogoSource("Custom", "/logo.png"), "/logo.png");
  assert.equal(
    socialLogos.SocialLogo({ name: "Custom", imageUrl: "/logo.png" }).props.className,
    "social-icon",
  );
  let socialInputs = all(tree, (n) => n.type === "input");
  socialInputs[0].props.onChange({ target: { value: "invalid-url" } });
  tree = render();
  all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.equal(state[0].savedRecords.filter((row) => row.kind === "settings").length, 0);
  assert.match(text(all(tree, (n) => n.props.role === "status")), /Discord/);
  socialInputs = all(tree, (n) => n.type === "input");
  socialInputs[0].props.onChange({ target: { value: "https://discord.gg/new-link" } });
  tree = render();
  all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.equal(
    state[0].savedRecords.find((row) => row.kind === "settings").data.url,
    "https://discord.gg/new-link",
  );
  assert.equal(state[0].drafts["settings:-100"], undefined);
  assert.equal(all(tree, (n) => n.type === "input")[0].props.value, "https://discord.gg/new-link");
  assert.equal(writes.length, 5);
  const addLink = all(
    tree,
    (n) => n.type === "button" && n.props.type === "button" && n.props.className === "cms-primary",
  )[0];
  assert.ok(addLink);
  addLink.props.onClick();
  tree = render();
  assert.equal(adminUrl, "/admin/socials/new");
  assert.equal(
    all(tree, (n) => n.props.className === "cms-social-editor-card cms-field-wide").length,
    1,
  );
  assert.equal(all(tree, (n) => n.type === "select").length, 0);
  let socialFields = all(tree, (n) => n.type === "input");
  socialFields[0].props.onChange({ target: { value: "Custom network" } });
  tree = render();
  const socialPicker = all(tree, (n) => n.type === editors.PhotoPicker)[0];
  assert.equal(socialPicker.props.preset, "social");
  socialPicker.props.onChange("data:image/svg+xml;base64,PHN2Zy8+");
  tree = render();
  socialFields = all(tree, (n) => n.type === "input");
  socialFields[1].props.onChange({ target: { value: "https://example.com/community" } });
  tree = render();
  assert.equal(
    all(tree, (n) => n.type === "button" && n.props.type === "submit")[0].props["aria-disabled"],
    false,
  );
  all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.equal(adminUrl, "/admin/socials");
  assert.equal(
    state[0].savedRecords.find((row) => row.data.name === "Custom network").data.imageUrl,
    "data:image/svg+xml;base64,PHN2Zy8+",
  );
  adminUrl = "/admin/partners/new";
  tree = render();
  assert.equal(
    all(tree, (n) => n.props.className === "cms-partner-editor-card cms-field-wide").length,
    1,
  );
  assert.equal(all(tree, (n) => n.props.className === "cms-section-help").length, 0);
  assert.equal(
    all(tree, (n) => n.type === sliderEditor.PartnerSliderEditor).length,
    0,
    "Slider editing belongs exclusively to advertising",
  );
  assert.equal(all(tree, (n) => n.type === editors.PhotoPicker).length, 1);
  assert.equal(all(tree, (n) => n.type === "label" && n.key === "header").length, 0);
  assert.equal(all(tree, (n) => n.type === textEditor.NewsDescriptionEditor).length, 1);
  assert.equal(all(tree, (n) => n.props.className === "cms-publishing").length, 0);
  const partnerControl = (key) =>
    all(all(tree, (n) => n.key === key)[0], (n) => n.type === "input" || n.type === "select")[0];
  partnerControl("name").props.onChange({ target: { value: "Partner test" } });
  tree = render();
  all(
    tree,
    (node) => node.key === "status" && typeof node.props.onChange === "function",
  )[0].props.onChange("technical");
  tree = render();
  partnerControl("url").props.onChange({ target: { value: "https://example.com" } });
  tree = render();
  all(tree, (n) => n.type === editors.PhotoPicker)[0].props.onChange("/assets/partner.png");
  tree = render();
  all(tree, (n) => n.type === textEditor.NewsDescriptionEditor)[0].props.onChange(
    "**Partner** description",
  );
  tree = render();
  assert.equal(state[0].drafts["sponsors:new"].visible, false);
  assert.equal(all(tree, (n) => n.type === "input" && n.props.type === "checkbox").length, 0);
  assert.equal(saveButton(tree).props["aria-disabled"], false);
  assert.equal(crop.imagePresets.partner.width, 600);
  assert.equal(crop.imagePresets.partner.height, 300);
  assert.equal(crop.imagePresets.slider.width, 510);
  assert.equal(crop.imagePresets.slider.height, 93);
  assert.match(
    text(views.PartnerCard({ data: state[0].drafts["sponsors:new"].data, lang: "en" })),
    /Technical partner/,
  );
  assert.equal(
    all(
      views.PartnerCard({ data: state[0].drafts["sponsors:new"].data, lang: "uk" }),
      (n) => n.type === views.FormattedText,
    )[0].props.text,
    "**Partner** description",
  );
  all(tree, (n) => n.props.className === "cms-primary cms-publication-toggle")[0].props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.equal(adminUrl, "/admin/partners/new", "Publishing a new entry keeps its editor open");
  const savedPartner = state[0].savedRecords.find((row) => row.kind === "sponsors");
  assert.equal(savedPartner.data.status, "technical");
  assert.equal(savedPartner.data.header, false);
  assert.equal(savedPartner.data.partnerPage, true);
  assert.equal(savedPartner.data.sliderImageUrl, "");
  assert.equal(savedPartner.visible, true);
  assert.equal(savedPartner.data.descriptionUk, "**Partner** description");
  assert.equal(state[0].drafts["sponsors:new"].id, savedPartner.id);
  for (const visible of [false, true]) {
    all(tree, (n) => n.props.className === "cms-primary cms-publication-toggle")[0].props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    tree = render();
    assert.equal(adminUrl, "/admin/partners/new");
    const saved = state[0].savedRecords.filter((row) => row.kind === "sponsors");
    assert.equal(saved.length, 1, "Repeated publication toggles must not duplicate new entries");
    assert.equal(saved[0].visible, visible);
  }
  adminUrl = `/admin/partners/${savedPartner.id}/edit`;
  tree = render();
  assert.equal(saveButton(tree).props.disabled, false, "Save stays available without changes");
  partnerControl("name").props.onChange({ target: { value: "Unsaved partner name" } });
  tree = render();
  all(tree, (n) => n.props.className === "cms-primary cms-publication-toggle")[0].props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  const hiddenPartner = state[0].savedRecords.find((row) => row.id === savedPartner.id);
  assert.equal(hiddenPartner.visible, false);
  assert.equal(hiddenPartner.data.name, "Partner test", "Hide does not save pending edits");
  assert.equal(partnerControl("name").props.value, "Unsaved partner name");
  assert.equal(adminUrl, `/admin/partners/${savedPartner.id}/edit`);
  all(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  const updatedPartner = state[0].savedRecords.find((row) => row.id === savedPartner.id);
  assert.equal(updatedPartner.visible, false, "Save preserves hidden visibility");
  assert.equal(updatedPartner.data.name, "Unsaved partner name");
  response = await api.POST(
    request("sponsors", {
      name: "Partner",
      status: "technical",
      imageUrl: "/assets/main.png",
      sliderImageUrl: "/assets/slider.png",
      url: "https://example.com",
      header: true,
      partnerPage: false,
      descriptionUk: "**Partner** description",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(writes[5].values.data.status, "technical");
  adminUrl = "/admin/pantheon/new";
  state = [];
  tree = render();
  assert.equal(
    all(tree, (node) => node.props.className === "cms-achievement-editor-card cms-field-wide")
      .length,
    1,
  );
  assert.equal(
    all(tree, (node) => node.type === "button" && node.props.type === "submit")[0].props[
      "aria-disabled"
    ],
    false,
  );
  all(tree, (node) => node.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.equal(adminUrl, "/admin/pantheon/new");
  const achievementRecord = {
    id: 0,
    kind: "pantheon",
    visible: true,
    sortOrder: 0,
    data: achievementData,
  };
  state[0] = { ...state[0], drafts: { "pantheon:new": achievementRecord } };
  tree = render();
  assert.equal(
    all(tree, (node) => node.type === "button" && node.props.type === "submit")[0].props[
      "aria-disabled"
    ],
    false,
  );
  assert.equal(all(tree, (node) => node.type === "button" && text(node) === "Скасувати").length, 1);
  all(tree, (node) => node.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  tree = render();
  assert.equal(adminUrl, "/admin/pantheon");
  const savedAchievement = state[0].savedRecords.find((row) => row.kind === "pantheon");
  assert.equal(JSON.parse(savedAchievement.data.rosterJson).length, 5);
  assert.equal(
    achievementRoster.achievementRosterIssues(savedAchievement.data.rosterJson, true).length,
    0,
  );
  for (const preset of ["news", "partner", "slider", "portrait", "logo", "banner", "social"]) {
    const imageChanges = [];
    const photoProps = {
      label: "Image",
      preview: true,
      preset,
      onChange: (value) => imageChanges.push(value),
      onBusy: () => {},
      onNotice: () => {},
    };
    state = [];
    cursor = 0;
    const empty = editors.PhotoPicker({ ...photoProps, value: "" });
    state = [];
    cursor = 0;
    const selected = editors.PhotoPicker({ ...photoProps, value: "data:image/png;base64,AAAA" });
    const frame = (node) =>
      all(
        node,
        (n) => n.props.className?.split(" ").includes("cms-image-frame") && n.type === "div",
      )[0];
    assert.ok(frame(empty));
    assert.ok(frame(selected));
    assert.ok(
      frame(empty).props.style.aspectRatio,
      "The empty placeholder keeps its preset proportions",
    );
    assert.equal(
      frame(selected).props.style,
      undefined,
      "Loaded images use their own proportions without side padding",
    );
    assert.equal(all(empty, (n) => n.type === "input" && !n.props.hidden).length, 0);
    assert.equal(all(selected, (n) => n.type === "input" && !n.props.hidden).length, 0);
    assert.equal(all(selected, (n) => n.type === "img").length, 1);
    let uploadClicks = 0;
    all(empty, (n) => n.type === "input" && n.props.type === "file")[0].props.ref.current = {
      click: () => {
        uploadClicks++;
      },
    };
    all(
      empty,
      (n) => n.type === "button" && n.props.className === "cms-pick-file",
    )[0].props.onClick();
    assert.equal(uploadClicks, 1, "Every image preset keeps file upload without a URL field");
    all(
      empty,
      (node) => node.props.className === "cms-pick-file cms-add-image-link",
    )[0].props.onClick();
    cursor = 0;
    const linked = editors.PhotoPicker({ ...photoProps, value: "" });
    const linkDialog = load("app/admin/image-link-dialog.tsx");
    assert.equal(
      all(linked, (node) => node.type === linkDialog.ImageLinkDialog).length,
      1,
      `${preset} supports linked images`,
    );
    await all(linked, (node) => node.type === linkDialog.ImageLinkDialog)[0].props.onAdd(
      "https://example.com/image.png",
      new AbortController().signal,
    );
    cursor = 0;
    const cropping = editors.PhotoPicker({ ...photoProps, value: "" });
    if (preset !== "social") {
      assert.equal(
        imageChanges.length,
        0,
        "Linked image is not committed before cropping is applied",
      );
      const panel = all(
        cropping,
        (node) => node.type === load("app/admin/image-crop.tsx").ImageCropper,
      )[0];
      assert.ok(panel, `${preset} opens cropping immediately after a URL`);
      panel.props.onClose();
      assert.equal(imageChanges.length, 0, "Cancelling crop preserves the current image");
    }
    const oversized = new File(
      [new Uint8Array((preset === "social" ? 5 : 10) * 1024 * 1024 + 1)],
      "large.png",
      { type: "image/png" },
    );
    all(linked, (node) => node.type === "input" && node.props.type === "file")[0].props.onChange({
      target: { files: [oversized], value: "" },
    });
    cursor = 0;
    const rejected = editors.PhotoPicker({ ...photoProps, value: "" });
    assert.ok(
      all(rejected, (node) => node.props.role === "alert")[0],
      "Oversized files show an alert next to the picker",
    );
  }
  const linkedImages = load("app/admin/image-link-dialog.tsx");
  assert.equal(
    linkedImages.externalImageUrl("https://cdn.example.com/image?id=42"),
    "https://cdn.example.com/image?id=42",
  );
  assert.equal(
    linkedImages.externalImageUrl("https://cdn.example.com/logo.svg?token=42", true),
    "https://cdn.example.com/logo.svg?token=42",
  );
  for (const value of [
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "http://example.com/image.png",
    "https://user:pass@example.com/image.png",
    "https://example.com:3000/image.png",
  ])
    assert.equal(linkedImages.externalImageUrl(value), null);
  assert.equal(linkedImages.externalImageUrl("https://example.com/image.png", true), null);
  let appliedImage = "https://example.com/previous.png",
    linkClosed = false;
  const linkProps = {
    value: appliedImage,
    svgOnly: false,
    onAdd: (url) => {
      appliedImage = url;
    },
    onClose: () => {
      linkClosed = true;
    },
  };
  state = [];
  const renderImageDialog = () => {
    cursor = 0;
    return linkedImages.ImageLinkDialog(linkProps);
  };
  let imageDialog = renderImageDialog();
  const enterImageUrl = (value) => {
    all(imageDialog, (node) => node.type === "input")[0].props.onChange({ target: { value } });
    imageDialog = renderImageDialog();
    all(imageDialog, (node) => node.props.className === "cms-primary")[0].props.onClick();
  };
  const probesBefore = imageLinkProbes;
  enterImageUrl("javascript:alert(1)");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(imageLinkProbes, probesBefore, "Reject unsafe protocols before loading");
  assert.equal(appliedImage, linkProps.value);
  imageDialog = renderImageDialog();
  imageLinkFails = true;
  enterImageUrl("https://example.com/unavailable.png");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(linkClosed, false);
  assert.equal(appliedImage, linkProps.value);
  imageDialog = renderImageDialog();
  assert.ok(all(imageDialog, (node) => node.props.role === "alert").length);
  imageLinkFails = false;
  enterImageUrl("https://cdn.example.com/image?id=42");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(appliedImage, "https://cdn.example.com/image?id=42");
  assert.equal(linkClosed, true);
  console.log(
    "PASS: linked images for every picker preset, local file-size alerts, unsafe URL rejection, failed image retention and successful replacement without upload.",
  );
  state = [];
  cursor = 0;
  let pickedDate = "";
  const dateProps = {
    label: "End date",
    value: "2026-10-16",
    min: "2026-10-14",
    required: true,
    onChange: (value) => {
      pickedDate = value;
    },
  };
  let dateTree = dates.DateField(dateProps);
  all(
    dateTree,
    (n) => n.type === "button" && n.props.className === "cms-date-trigger",
  )[0].props.onClick();
  cursor = 0;
  dateTree = dates.DateField(dateProps);
  assert.equal(all(dateTree, (n) => n.props["data-date"] === "2026-10-13")[0].props.disabled, true);
  assert.equal(
    all(dateTree, (n) => n.props["data-date"] === "2026-10-14")[0].props.disabled,
    false,
  );
  all(dateTree, (n) => n.props["data-date"] === "2026-10-15")[0].props.onClick();
  assert.equal(pickedDate, "2026-10-15");
  cursor = 0;
  dateTree = dates.DateField({ ...dateProps, value: pickedDate });
  assert.equal(all(dateTree, (n) => n.props.role === "dialog").length, 0);
  assert.equal(all(dateTree, (n) => n.type === "input")[0].props.value, "15.10.2026");
  let flashes = 0;
  const invalidInput = {
    value: "45.10.2026",
    selectionStart: 1,
    setSelectionRange: () => {},
    animate: () => {
      flashes++;
    },
  };
  all(dateTree, (n) => n.type === "input")[0].props.onChange({
    target: invalidInput,
    nativeEvent: { inputType: "insertText" },
  });
  assert.equal(flashes, 1);
  assert.equal(invalidInput.value, "15.10.2026");
  assert.equal(pickedDate, "2026-10-15");
  cursor = 0;
  dateTree = dates.DateField({ ...dateProps, value: "3" });
  const replacementInput = {
    value: "32",
    selectionStart: 2,
    setSelectionRange: () => {},
    animate: () => {
      flashes++;
    },
  };
  all(dateTree, (n) => n.type === "input")[0].props.onChange({
    target: replacementInput,
    nativeEvent: { inputType: "insertText" },
  });
  assert.equal(replacementInput.value, "2");
  assert.equal(pickedDate, "2");
  const usersApi = load("app/api/admin/users/route.ts");
  const roleRequest = (email, role, origin = "http://localhost:3000") =>
    new Request("http://localhost:3000/api/admin/users", {
      method: "PATCH",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
  testEnvironment.OWNER_EMAIL = "owner@example.com";
  const writesBefore = writes.length;
  for (const identity of [
    null,
    { email: "member@example.com", role: "user" },
    { email: "editor@example.com", role: "editor" },
  ]) {
    authIdentity = identity;
    assert.equal(
      (await usersApi.GET(new Request("http://localhost:3000/api/admin/users"))).status,
      403,
    );
    assert.equal((await usersApi.PATCH(roleRequest("member@example.com", "admin"))).status, 403);
  }
  authIdentity = { email: "admin@example.com", role: "admin" };
  let membersResponse = await usersApi.GET(
    new Request("http://localhost:3000/api/admin/users?page=2&pageSize=5"),
  );
  assert.equal(membersResponse.status, 200);
  let membersPayload = await membersResponse.json();
  assert.equal(membersPayload.users.length, 5);
  assert.equal(membersPayload.users[0].id, 6);
  assert.equal(membersPayload.total, 27);
  assert.equal(membersPayload.page, 2);
  const defaultMemberPage = await (
    await usersApi.GET(new Request("http://localhost:3000/api/admin/users"))
  ).json();
  assert.equal(defaultMemberPage.pageSize, 15);
  assert.equal(defaultMemberPage.users.length, 15);
  const defaultSecondPage = await (
    await usersApi.GET(new Request("http://localhost:3000/api/admin/users?page=2"))
  ).json();
  assert.equal(defaultSecondPage.users.length, 12);
  assert.equal(defaultSecondPage.users[0].id, 16);
  membersResponse = await usersApi.GET(
    new Request("http://localhost:3000/api/admin/users?page=999&pageSize=5"),
  );
  membersPayload = await membersResponse.json();
  assert.equal(membersPayload.page, 6);
  assert.equal(membersPayload.users.length, 2);
  membersResponse = await usersApi.GET(
    new Request("http://localhost:3000/api/admin/users?pageSize=999"),
  );
  membersPayload = await membersResponse.json();
  assert.equal(membersPayload.pageSize, 50);
  assert.equal(membersPayload.users[0].role, "owner");
  assert.equal(membersPayload.users[0].passwordHash, undefined);
  assert.equal((await usersApi.PATCH(roleRequest("member@example.com", "admin"))).status, 403);
  authIdentity = { email: "editor@example.com", role: "editor" };
  for (const kind of ["sponsors", "team", "settings"]) {
    assert.equal((await api.POST(request(kind, {}))).status, 403);
    assert.equal(
      (
        await api.DELETE(
          new Request("http://localhost:3000/api/admin/content", {
            method: "DELETE",
            headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
            body: JSON.stringify({ kind, id: 1 }),
          }),
        )
      ).status,
      403,
    );
  }
  authIdentity = { email: "member@example.com", role: "user" };
  assert.equal((await api.POST(request("news", {}))).status, 403);
  assert.equal(writes.length, writesBefore);
  authIdentity = { email: "owner@example.com", role: "user" };
  assert.equal((await usersApi.PATCH(roleRequest("owner@example.com", "user"))).status, 400);
  assert.equal((await usersApi.PATCH(roleRequest("member@example.com", "owner"))).status, 400);
  assert.equal(
    (await usersApi.PATCH(roleRequest("member@example.com", "admin", "https://other.example")))
      .status,
    403,
  );
  assert.equal((await usersApi.PATCH(roleRequest("member@example.com", "editor"))).status, 200);
  assert.equal(writes.at(-1).values.role, "editor");
  assert.equal(auditWrites.at(-1).values.action, "role_change");
  assert.equal(auditWrites.at(-1).values.details.beforeRole, "user");
  assert.equal(auditWrites.at(-1).values.details.afterRole, "editor");
  const noOpCount = auditWrites.length;
  assert.equal((await usersApi.PATCH(roleRequest("member@example.com", "editor"))).status, 200);
  assert.equal(auditWrites.length, noOpCount);
  const contentFixtures = {
    news: { titleUk: "Audit news", bodyUk: "Secret body not in logs", imageUrl: "/news.png" },
    sponsors: {
      name: "Audit partner",
      status: "official",
      imageUrl: "/logo.png",
      sliderImageUrl: "/slider.png",
      url: "https://example.com",
      descriptionUk: "Partner description",
    },
    team: { firstName: "First", lastName: "Last", roleUk: "Player" },
    events: {
      name: "Audit event",
      status: "upcoming",
      ...event,
      descriptionUk: "Event description",
    },
    pantheon: achievementData,
    settings: { name: "Discord", url: "https://discord.gg/test", imageUrl: "/assets/discord.svg" },
  };
  for (const [kind, data] of Object.entries(contentFixtures)) {
    previousNews = null;
    storedContent = null;
    assert.equal((await api.POST(request(kind, data))).status, 200);
    assert.equal(auditWrites.at(-1).values.action, "create");
    assert.equal(auditWrites.at(-1).values.targetKind, kind);
    assert.equal(auditWrites.at(-1).values.targetId, 101);
    previousNews = { id: 101, slug: "audit-news", publishedAt: null, titleUk: "Audit news" };
    storedContent = { id: 101, kind, data };
    assert.equal((await api.POST(request(kind, data, true, 101))).status, 200);
    assert.equal(auditWrites.at(-1).values.action, "update");
    assert.equal(
      (
        await api.DELETE(
          new Request("http://localhost:3000/api/admin/content", {
            method: "DELETE",
            headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
            body: JSON.stringify({ kind, id: 101 }),
          }),
        )
      ).status,
      200,
    );
    assert.equal(auditWrites.at(-1).values.action, "delete");
  }
  const beforeFailedWrite = writes.length,
    beforeFailedAudit = auditWrites.length;
  failAudit = true;
  assert.equal((await api.POST(request("news", contentFixtures.news))).status, 400);
  assert.equal(writes.length, beforeFailedWrite);
  assert.equal(auditWrites.length, beforeFailedAudit);
  assert.equal((await usersApi.PATCH(roleRequest("member@example.com", "admin"))).status, 400);
  assert.equal(previousUserRole, "editor");
  failAudit = false;
  assert.equal(JSON.stringify(auditWrites).includes("Secret body not in logs"), false);
  const logsApi = load("app/api/admin/logs/route.ts");
  for (const identity of [
    null,
    { email: "member@example.com", role: "user" },
    { email: "editor@example.com", role: "editor" },
  ]) {
    authIdentity = identity;
    assert.equal(
      (await logsApi.GET(new Request("http://localhost:3000/api/admin/logs"))).status,
      403,
    );
  }
  authIdentity = { email: "admin@example.com", role: "admin" };
  const logResponse = await logsApi.GET(
    new Request("http://localhost:3000/api/admin/logs?page=2&pageSize=5"),
  );
  assert.equal(logResponse.status, 200);
  const logPayload = await logResponse.json();
  assert.equal(logPayload.logs.length, 5);
  assert.equal(logPayload.total, auditWrites.length);
  assert.equal(logPayload.page, 2);
  assert.equal(logsApi.PATCH, undefined);
  assert.equal(logsApi.DELETE, undefined);
  const localAudit = load("app/lib/cms/audit.ts").readPreviewAudit();
  assert.ok(localAudit.some((row) => row.targetKind === "settings" && row.action === "update"));
  assert.ok(localAudit.some((row) => row.targetKind === "news" && row.action === "create"));
  assert.ok(localAudit.some((row) => row.targetKind === "news" && row.action === "update"));
  assert.equal(
    localAudit.every((row) => row.actorName === "GOD MODE (preview)"),
    true,
  );
  const registerApi = load("app/api/auth/register/route.ts"),
    profileApi = load("app/api/profile/route.ts");
  const profileData = { firstName: "First", lastName: "Last", nickname: "Player" };
  const profileRequest = (data) =>
    new Request("http://localhost:3000/api/profile", {
      method: "PATCH",
      headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  const registrationRequest = (data) =>
    new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ ...data, email: "new@example.com", password: "Secure123!testLong" }),
    });
  authIdentity = { id: 4, email: "member@example.com", role: "user" };
  const beforeInvalidProfile = writes.length;
  for (const [key, length] of [
    ["firstName", 31],
    ["lastName", 31],
    ["nickname", 25],
  ]) {
    assert.equal(
      (await profileApi.PATCH(profileRequest({ ...profileData, [key]: "X".repeat(length) })))
        .status,
      400,
    );
    assert.equal(
      (await registerApi.POST(registrationRequest({ ...profileData, [key]: "X".repeat(length) })))
        .status,
      400,
    );
  }
  assert.equal(writes.length, beforeInvalidProfile);
  for (const name of ["'Марія", "Марія’", "Мар’’яна", "Анна--Марія"]) {
    assert.equal(
      (await profileApi.PATCH(profileRequest({ ...profileData, firstName: name }))).status,
      400,
    );
    assert.equal(
      (await registerApi.POST(registrationRequest({ ...profileData, firstName: name }))).status,
      400,
    );
  }
  assert.equal(
    (
      await profileApi.PATCH(
        profileRequest({ ...profileData, firstName: "Марʼяна", lastName: "Лук'ян" }),
      )
    ).status,
    200,
  );
  assert.equal(writes.at(-1).values.firstName, "Мар’яна");
  assert.equal(writes.at(-1).values.lastName, "Лук’ян");
  nicknameConflict = true;
  assert.equal((await profileApi.PATCH(profileRequest(profileData))).status, 409);
  assert.equal((await registerApi.POST(registrationRequest(profileData))).status, 200);
  nicknameConflict = false;
  const sliderApi = load("app/api/admin/partner-slider/route.ts");
  const sliderRequest = (slots, publish = false, hide = false) =>
    new Request("http://localhost:3000/api/admin/partner-slider", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
      body: JSON.stringify({ slots, publish, hide }),
    });
  for (const identity of [
    null,
    { email: "member@example.com", role: "user" },
    { email: "editor@example.com", role: "editor" },
  ]) {
    authIdentity = identity;
    assert.equal((await sliderApi.POST(sliderRequest(autoSlots))).status, 403);
  }
  authIdentity = { id: 3, email: "admin@example.com", role: "admin" };
  sliderDbRecords = sliderFixtures.map((row) => ({ ...row, updatedAt: new Date() }));
  assert.equal(
    (
      await sliderApi.POST(
        sliderRequest([{ type: "partner", partnerId: 999 }, ...autoSlots.slice(1)]),
      )
    ).status,
    400,
  );
  assert.equal(
    (await sliderApi.POST(sliderRequest([customSlot, ...autoSlots.slice(1)]))).status,
    200,
  );
  assert.equal(auditWrites.at(-1).values.targetKind, "advertising");
  assert.equal(auditWrites.at(-1).values.action, "create");
  assert.equal(auditWrites.at(-1).values.details.publication, "draft");
  const privateLayout = writes.at(-1).values;
  assert.equal(
    JSON.stringify(sliderModel.publicSliderRecord({ id: 101, ...privateLayout }).data).includes(
      "/custom.png",
    ),
    false,
  );
  sliderDbRecords.push({
    id: 101,
    kind: "partner-slider",
    data: { slotsJson: JSON.stringify(autoSlots) },
    visible: true,
    sortOrder: 0,
    updatedAt: new Date(),
  });
  assert.equal((await sliderApi.POST(sliderRequest(autoSlots))).status, 200);
  assert.equal(auditWrites.at(-1).values.action, "update");
  const publishedResponse = await sliderApi.POST(
    sliderRequest([customSlot, ...autoSlots.slice(1)], true),
  );
  assert.equal(publishedResponse.status, 200);
  const publishedRecord = (await publishedResponse.json()).record;
  assert.equal(
    JSON.stringify(sliderModel.publicSliderRecord(publishedRecord).data).includes("/custom.png"),
    true,
  );
  sliderDbRecords[sliderDbRecords.length - 1] = { ...publishedRecord, updatedAt: new Date() };
  const draftResponse = await sliderApi.POST(
    sliderRequest(
      [{ ...customSlot, imageUrl: "/private-draft.png" }, ...autoSlots.slice(1)],
      false,
    ),
  );
  const subsequentDraft = (await draftResponse.json()).record;
  assert.equal(
    JSON.stringify(sliderModel.publicSliderRecord(subsequentDraft).data).includes("/custom.png"),
    true,
  );
  assert.equal(
    JSON.stringify(sliderModel.publicSliderRecord(subsequentDraft).data).includes(
      "/private-draft.png",
    ),
    false,
  );
  const hiddenResponse = await sliderApi.POST(sliderRequest(autoSlots, false, true));
  assert.equal(hiddenResponse.status, 200);
  const hiddenRecord = (await hiddenResponse.json()).record;
  assert.equal(hiddenRecord.data.publish, false);
  assert.equal(
    sliderModel.publishedSliderSlots(hiddenRecord.data).every((slot) => slot.type === "empty"),
    true,
  );
  assert.equal((await sliderApi.POST(sliderRequest(autoSlots, true, true))).status, 400);
  sliderDbRecords = null;
  state = [];
  sliderTree = renderSliderEditor();
  all(
    sliderTree,
    (node) => node.type === "button" && text(node) === "Редагувати слайдер",
  )[0].props.onClick();
  sliderTree = renderSliderEditor();
  all(sliderTree, (node) => node.type === "form")[0].props.onSubmit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sliderSaved.kind, "partner-slider");
  assert.equal(JSON.parse(sliderSaved.data.slotsJson).length, 6);
  assert.equal(sliderSaved.data.publish, false);
  const restoredSlider = session.restoreWorkspace(JSON.parse(JSON.stringify(state[0])));
  assert.equal(
    restoredSlider.savedRecords.find((row) => row.kind === "partner-slider").data.slotsJson,
    sliderSaved.data.slotsJson,
  );
  sliderTree = renderSliderEditor();
  all(
    sliderTree,
    (node) => node.type === "button" && text(node) === "Редагувати слайдер",
  )[0].props.onClick();
  sliderTree = renderSliderEditor();
  all(sliderTree, (node) => node.type === "select")[0].props.onChange({ target: { value: "0" } });
  sliderTree = renderSliderEditor();
  all(sliderTree, (node) => node.type === editors.PhotoPicker)[0].props.onChange(
    "/preview-custom.png",
  );
  sliderTree = renderSliderEditor();
  all(
    sliderTree,
    (node) => node.props.className === "cms-primary cms-publication-toggle",
  )[0].props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    JSON.stringify(sliderModel.publishedSliderSlots(sliderSaved.data)).includes(
      "/preview-custom.png",
    ),
    false,
  );
  assert.equal(sliderSaved.data.publish, true);
  assert.equal(
    state[0].drafts["partner-slider:new"].data.slotsJson.includes("/preview-custom.png"),
    true,
  );
  sliderTree = renderSliderEditor();
  all(sliderTree, (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sliderSaved.data.publish, true, "Saving slider edits keeps publication unchanged");
  assert.equal(
    JSON.stringify(sliderModel.publishedSliderSlots(sliderSaved.data)).includes(
      "/preview-custom.png",
    ),
    true,
  );
  sliderTree = renderSliderEditor();
  all(
    sliderTree,
    (node) => node.type === "button" && text(node) === "Редагувати слайдер",
  )[0].props.onClick();
  sliderTree = renderSliderEditor();
  all(sliderTree, (node) => node.type === editors.PhotoPicker)[0].props.onChange(
    "/cancelled-image.png",
  );
  sliderTree = renderSliderEditor();
  all(
    sliderTree,
    (node) => node.type === "button" && text(node) === "Скасувати",
  )[0].props.onClick();
  sliderTree = renderSliderEditor();
  assert.equal(state[0].drafts["partner-slider:new"], undefined);
  assert.equal(JSON.stringify(sliderSaved).includes("/cancelled-image.png"), false);
  state = [null];
  cursor = 0;
  let headerSlider = sliderBar.PartnerSliderBar({ records: sliderFixtures, label: "Partners" });
  assert.equal(
    all(headerSlider, (node) =>
      node.props.className?.includes("partner-slider-viewport"),
    )[0].props.className.includes("is-moving"),
    true,
  );
  const cycles = all(headerSlider, (node) => node.props.className === "partner-slider-cycle");
  assert.equal(cycles.length, 2);
  assert.equal(cycles[1].props["aria-hidden"], "true");
  for (const cycle of cycles)
    assert.equal(
      all(cycle, (node) => node.props.className?.split(" ").includes("partner-static-slot")).length,
      6,
    );
  const visibleImages = all(headerSlider, (node) => node.type === "img").length;
  cursor = 0;
  const hiddenHeaderSlider = sliderBar.PartnerSliderBar({
    records: [...sliderFixtures, sliderModel.publicSliderRecord(hiddenRecord)],
    label: "Partners",
  });
  assert.equal(hiddenHeaderSlider.props.className, "partner-bar is-hidden");
  assert.equal(hiddenHeaderSlider.props.inert, true);
  assert.equal(hiddenHeaderSlider.props["aria-hidden"], true);
  assert.equal(
    all(hiddenHeaderSlider, (node) => node.type === "img").length,
    visibleImages,
    "Hiding keeps the images mounted for the bar's fade-out animation",
  );
  cursor = 0;
  const republishedHeaderSlider = sliderBar.PartnerSliderBar({
    records: [...sliderFixtures, sliderModel.publicSliderRecord(publishedRecord)],
    label: "Partners",
  });
  assert.equal(republishedHeaderSlider.props.className, "partner-bar");
  assert.equal(republishedHeaderSlider.props.inert, false);
  const publishedRecords = [...sliderFixtures, sliderModel.publicSliderRecord(publishedRecord)];
  for (const preview of [
    { slots: [customSlot, ...autoSlots.slice(1)], records: sliderFixtures, selected: 0 },
    null,
  ]) {
    state[0] = preview;
    cursor = 0;
    const publishedBar = sliderBar.PartnerSliderBar({
      records: publishedRecords,
      label: "Partners",
    });
    assert.equal(
      publishedBar.props.className,
      republishedHeaderSlider.props.className,
      "Entering and leaving the editor must keep the published bar expanded and header offset unchanged",
    );
    assert.equal(publishedBar.props.inert, false);
    assert.equal(publishedBar.props["aria-hidden"], undefined);
  }
  const unpublishedRecords = [...sliderFixtures, sliderModel.publicSliderRecord(hiddenRecord)];
  state = [{ slots: [customSlot, ...autoSlots.slice(1)], records: sliderFixtures, selected: 0 }];
  cursor = 0;
  const unpublishedPreview = sliderBar.PartnerSliderBar({
    records: unpublishedRecords,
    label: "Partners",
  });
  assert.equal(unpublishedPreview.props.className, "partner-bar");
  assert.equal(unpublishedPreview.props.inert, false);
  assert.equal(
    all(unpublishedPreview, (node) => node.type === "img" && node.props.src === "/custom.png")
      .length,
    2,
    "Editing exposes the unpublished draft without publishing it",
  );
  state[0] = null;
  cursor = 0;
  const closedPreview = sliderBar.PartnerSliderBar({
    records: unpublishedRecords,
    label: "Partners",
  });
  assert.equal(
    closedPreview.props.className,
    "partner-bar is-hidden",
    "Leaving the editor collapses the unpublished slider",
  );
  assert.equal(
    all(closedPreview, (node) => node.type === "img" && node.props.src === "/custom.png").length,
    2,
    "The draft remains mounted while the preview slides out",
  );
  assert.equal(hiddenRecord.data.publish, false);
  state = [{ slots: [customSlot, ...autoSlots.slice(1)], records: sliderFixtures, selected: 0 }];
  cursor = 0;
  headerSlider = sliderBar.PartnerSliderBar({ records: sliderFixtures, label: "Partners" });
  assert.equal(
    all(headerSlider, (node) =>
      node.props.className?.includes("partner-slider-viewport"),
    )[0].props.className.includes("is-moving"),
    false,
  );
  assert.equal(
    all(headerSlider, (node) => node.props.className?.split(" ").includes("partner-static-slot"))
      .length,
    12,
  );
  assert.equal(
    all(headerSlider, (node) =>
      node.props.className?.includes("partner-slider-viewport"),
    )[0].props.className.includes("is-editing"),
    true,
  );
  assert.equal(
    all(headerSlider, (node) => node.props.className === "partner-static-slot is-selected").length,
    2,
  );
  assert.equal(all(headerSlider, (node) => node.type === "a").length, 0);
  assert.equal(
    all(headerSlider, (node) => node.type === "img" && node.props.src === "/custom.png").length,
    2,
  );
  const playControl = all(
    headerSlider,
    (node) => node.type === "button" && node.props.className === "partner-slider-play",
  )[0];
  assert.ok(playControl);
  playControl.props.onClick();
  cursor = 0;
  headerSlider = sliderBar.PartnerSliderBar({ records: sliderFixtures, label: "Partners" });
  assert.equal(
    all(headerSlider, (node) =>
      node.props.className?.includes("partner-slider-viewport"),
    )[0].props.className.includes("is-moving"),
    true,
  );
  const playbackKey = all(
    headerSlider,
    (node) => node.props.className === "partner-slider-strip",
  )[0].key;
  all(headerSlider, (node) => node.props.className === "partner-slider-play")[0].props.onClick();
  cursor = 0;
  headerSlider = sliderBar.PartnerSliderBar({ records: sliderFixtures, label: "Partners" });
  assert.equal(
    all(headerSlider, (node) =>
      node.props.className?.includes("partner-slider-viewport"),
    )[0].props.className.includes("is-moving"),
    false,
  );
  assert.notEqual(
    all(headerSlider, (node) => node.props.className === "partner-slider-strip")[0].key,
    playbackKey,
  );
  all(headerSlider, (node) => node.props.className === "partner-slider-play")[0].props.onClick();
  cursor = 0;
  headerSlider = sliderBar.PartnerSliderBar({ records: sliderFixtures, label: "Partners" });
  const loopingSlots = all(
    headerSlider,
    (node) => node.type === "button" && node.props["data-slider-slot"] !== undefined,
  );
  assert.equal(loopingSlots.length, 12);
  assert.equal(
    loopingSlots.every(
      (node) => node.props["data-slider-slot"] >= 0 && node.props["data-slider-slot"] < 6,
    ),
    true,
  );
  assert.equal(
    loopingSlots.slice(6).every((node) => node.props.tabIndex === -1),
    true,
  );
  loopingSlots[8].props.onClick();
  assert.equal(dispatchedEvents.at(-1).detail, 2);
  cursor = 0;
  headerSlider = sliderBar.PartnerSliderBar({ records: sliderFixtures, label: "Partners" });
  assert.equal(
    all(headerSlider, (node) =>
      node.props.className?.includes("partner-slider-viewport"),
    )[0].props.className.includes("is-moving"),
    false,
  );
  const clickableSlots = all(
    headerSlider,
    (node) => node.type === "button" && node.props["data-slider-slot"] !== undefined,
  );
  assert.equal(clickableSlots.length, 12);
  state = [];
  cursor = 0;
  captureEffects = true;
  pendingEffects = [];
  sliderEditor.PartnerSliderEditor({
    records: sliderFixtures,
    preview: true,
    startEditing: true,
    onSaved: () => {},
  });
  captureEffects = false;
  const cleanupSlider = pendingEffects.map((effect) => effect());
  clickableSlots[4].props.onClick();
  assert.equal(dispatchedEvents.at(-1).type, "amaterasu-slider-select");
  assert.equal(dispatchedEvents.at(-1).detail, 4);
  cursor = 0;
  const selectedByClick = sliderEditor.PartnerSliderEditor({
    records: sliderFixtures,
    preview: true,
    startEditing: true,
    onSaved: () => {},
  });
  assert.equal(all(selectedByClick, (node) => node.type === "select")[0].props.value, 4);
  assert.equal(
    all(selectedByClick, (node) => node.type === editors.PhotoPicker)[0].props.value,
    "/slider-1.png",
  );
  eventListeners.get("amaterasu-slider-select")(
    new CustomEvent("amaterasu-slider-select", { detail: 999 }),
  );
  assert.equal(state[1], 4);
  const draftBeforeDeselect = JSON.stringify(state[0].drafts);
  eventListeners.get("pointerdown")({ target: { closest: () => ({}) } });
  assert.equal(state[1], 4);
  eventListeners.get("pointerdown")({ target: { closest: () => null } });
  assert.equal(state[1], -1);
  assert.equal(JSON.stringify(state[0].drafts), draftBeforeDeselect);
  cursor = 0;
  const clearedSlider = sliderEditor.PartnerSliderEditor({
    records: sliderFixtures,
    preview: true,
    startEditing: true,
    onSaved: () => {},
  });
  assert.equal(all(clearedSlider, (node) => node.type === "select")[0].props.value, -1);
  assert.equal(
    all(clearedSlider, (node) => node.type === "input" && node.props.placeholder === "https://")[0]
      .props.disabled,
    true,
  );
  assert.equal(all(clearedSlider, (node) => node.type === editors.PhotoPicker)[0].props.value, "");
  for (const cleanup of cleanupSlider) if (typeof cleanup === "function") cleanup();
  const socialActionsRef = { current: null },
    sliderActionsRef = { current: null };
  state = [];
  cursor = 0;
  let sharedSocial = Admin({
    owner: true,
    preview: true,
    embeddedSocials: true,
    hideActions: true,
    actionsRef: socialActionsRef,
    route: { section: "settings", mode: "list" },
  });
  all(sharedSocial, (node) => node.type === "input")[0].props.onChange({
    target: { value: "https://discord.gg/shared-save" },
  });
  cursor = 0;
  sharedSocial = Admin({
    owner: true,
    preview: true,
    embeddedSocials: true,
    hideActions: true,
    actionsRef: socialActionsRef,
    route: { section: "settings", mode: "list" },
  });
  assert.equal(
    all(sharedSocial, (node) => node.type === "button" && text(node) === "Зберегти").length,
    0,
  );
  const socialResult = await socialActionsRef.current.save();
  assert.equal(socialResult.ok, true);
  state = [];
  cursor = 0;
  const sharedSlider = sliderEditor.PartnerSliderEditor({
    records: sliderFixtures,
    preview: true,
    startEditing: true,
    hideActions: true,
    actionsRef: sliderActionsRef,
    onSaved: () => {},
  });
  assert.equal(
    all(
      sharedSlider,
      (node) =>
        node.type === "button" &&
        ["Автоматичне заповнення", "Зберегти", "Скасувати"].includes(text(node)),
    ).length,
    0,
  );
  const sliderResult = await sliderActionsRef.current.save(socialResult.workspace);
  assert.equal(sliderResult.ok, true);
  assert.equal(
    sliderResult.workspace.savedRecords.find((row) => row.kind === "settings").data.url,
    "https://discord.gg/shared-save",
  );
  assert.equal(
    sliderResult.workspace.savedRecords.some((row) => row.kind === "partner-slider"),
    true,
  );
  // A language change must not refetch and overwrite an edited profile.
  const Profile = load("app/profile/profile-client.tsx").default;
  const identity = {
    id: 7,
    email: "player@example.com",
    firstName: "Anna",
    lastName: "Maria",
    nickname: "Player",
    displayName: "Anna Maria",
    avatarKey: "",
    role: "user",
  };
  const oldEffect = reactMock.useEffect;
  const profileEffects = [];
  let profileEffectCursor = 0;
  let profileReads = 0,
    profileWrites = 0,
    finishProfileWrite;
  reactMock.useEffect = (effect, deps) => {
    const index = profileEffectCursor++;
    const previous = profileEffects[index];
    if (!previous || deps.some((value, index) => value !== previous.deps[index])) {
      previous?.cleanup?.();
      profileEffects[index] = { deps, cleanup: effect() };
    }
  };
  testFetch = async (url, options) => {
    if (options?.method === "PATCH") {
      profileWrites++;
      return await new Promise((resolve) => {
        finishProfileWrite = resolve;
      });
    }
    profileReads++;
    return { ok: true, json: async () => ({ profile: identity }) };
  };
  state = [];
  interfaceLanguage = "uk";
  const renderProfile = () => {
    cursor = 0;
    profileEffectCursor = 0;
    return Profile({ identity });
  };
  renderProfile();
  await new Promise((resolve) => setImmediate(resolve));
  let profileTree = renderProfile();
  const profileSubmit = (tree) =>
    all(tree, (node) => node.type === "button" && node.props.type === "submit")[0];
  assert.equal(profileSubmit(profileTree), undefined);
  const profileForm = (tree) => all(tree, (node) => node.type === "form")[0];
  assert.equal(profileForm(profileTree).props.hidden, true);
  assert.equal(
    all(profileTree, (node) => node.type === "input" && node.props.autoComplete === "given-name")[0]
      .props.disabled,
    true,
  );
  await profileForm(profileTree).props.onSubmit({ preventDefault() {} });
  assert.equal(profileWrites, 0, "Read-only profiles cannot submit");
  const openProfileEditor = () => {
    all(
      profileTree,
      (node) => node.type === "button" && node.props.className === "account-primary",
    )[0].props.onClick();
    profileTree = renderProfile();
  };
  openProfileEditor();
  assert.equal(profileForm(profileTree).props.hidden, false);
  assert.equal(profileSubmit(profileTree).props.disabled, true);
  const profileToolbar = all(profileTree, (node) => node.props.className === "profile-toolbar")[0];
  assert.equal(profileSubmit(profileToolbar).props.form, "profile-details-form");
  assert.equal(all(profileToolbar, (node) => node.props.className === "profile-tabs").length, 1);
  all(
    profileTree,
    (node) => node.type === "input" && node.props.autoComplete === "given-name",
  )[0].props.onChange({ target: { value: "Edited" } });
  profileTree = renderProfile();
  assert.equal(profileSubmit(profileTree).props.disabled, false);
  const profileTabButtons = all(
    all(profileTree, (node) => node.props.className === "profile-tabs")[0],
    (node) => node.type === "button",
  );
  assert.equal(profileTabButtons.length, 5);
  profileTabButtons[1].props.onClick();
  profileTree = renderProfile();
  assert.equal(
    all(profileTree, (node) => node.props.className === "profile-reference")[0].props.hidden,
    true,
  );
  assert.equal(
    all(
      profileTree,
      (node) => node.type === load("app/profile/profile-empty-state.tsx").ProfileEmptyState,
    )[0].props.kind,
    "integrations",
  );
  profileTabButtons[0].props.onClick();
  profileTree = renderProfile();
  assert.equal(profileForm(profileTree).props.hidden, true, "Tabs return to the profile card");
  assert.equal(
    all(profileTree, (node) => node.type === "input" && node.props.autoComplete === "given-name")[0]
      .props.value,
    "Anna",
    "Tab navigation discards unsaved profile changes",
  );
  openProfileEditor();
  all(
    profileTree,
    (node) => node.type === "input" && node.props.autoComplete === "given-name",
  )[0].props.onChange({ target: { value: "Edited" } });
  profileTree = renderProfile();
  interfaceLanguage = "en";
  profileTree = renderProfile();
  assert.equal(profileReads, 1);
  assert.equal(
    all(profileTree, (node) => node.type === "input" && node.props.autoComplete === "given-name")[0]
      .props.value,
    "Edited",
  );
  const submit = all(profileTree, (node) => node.type === "form")[0].props.onSubmit;
  const savingProfile = submit({ preventDefault: () => {} });
  await submit({ preventDefault: () => {} });
  assert.equal(profileWrites, 1);
  finishProfileWrite({
    ok: false,
    json: async () => ({ error: "Nickname taken", fieldErrors: { nickname: "Nickname taken" } }),
  });
  await savingProfile;
  profileTree = renderProfile();
  assert.equal(
    all(profileTree, (node) => node.type === "small" && text(node) === "Nickname taken").length,
    1,
  );
  assert.equal(profileSubmit(profileTree).props.disabled, false);
  all(
    profileTree,
    (node) => node.type === "input" && node.props.autoComplete === "given-name",
  )[0].props.onChange({ target: { value: "Edited again" } });
  profileTree = renderProfile();
  testFetch = async () => {
    throw new TypeError("Network unavailable");
  };
  await all(profileTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  profileTree = renderProfile();
  assert.equal(profileSubmit(profileTree).props.disabled, false);
  assert.equal(
    all(profileTree, (node) => node.type === "input" && node.props.autoComplete === "given-name")[0]
      .props.value,
    "Edited again",
  );
  assert.equal(text(profileTree).includes("Check your connection"), true);
  testFetch = async () => ({ ok: true, json: async () => ({ ok: true }) });
  await all(profileTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  profileTree = renderProfile();
  assert.equal(profileSubmit(profileTree), undefined);
  assert.equal(profileForm(profileTree).props.hidden, true);
  openProfileEditor();
  assert.equal(profileSubmit(profileTree).props.disabled, true);
  all(
    profileTree,
    (node) => node.type === "input" && node.props.autoComplete === "given-name",
  )[0].props.onChange({ target: { value: "'Invalid" } });
  profileTree = renderProfile();
  testFetch = async () => {
    throw new Error("Invalid fields must not be submitted");
  };
  await all(profileTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  profileTree = renderProfile();
  assert.equal(
    all(profileTree, (node) => node.type === "input" && node.props.autoComplete === "given-name")[0]
      .props["aria-invalid"],
    true,
  );
  profileEffects.forEach((effect) => effect.cleanup?.());
  reactMock.useEffect = oldEffect;
  interfaceLanguage = "uk";
  const { DeleteAccount } = load("app/profile/delete-account.tsx");
  const savedDeletionState = state;
  const savedDeletionFetch = testFetch;
  const deletionRequests = [];
  let rejectDeletion = true;
  const deletionNavigationCount = navigations.length;
  state = [];
  const renderDeletion = () => {
    cursor = 0;
    return DeleteAccount({ email: "delete@example.test", en: false });
  };
  testFetch = async (url, options) => {
    assert.equal(url, "/api/profile/delete");
    deletionRequests.push(options);
    return options.method === "DELETE" && rejectDeletion
      ? { ok: false, json: async () => ({ error: "Код недійсний" }) }
      : { ok: true, json: async () => ({ ok: true }) };
  };
  let deletionTree = renderDeletion();
  all(deletionTree, (node) => node.props.className === "profile-delete-button")[0].props.onClick();
  deletionTree = renderDeletion();
  assert.ok(text(deletionTree).includes("Ви дійсно хочете видалити акаунт?"));
  assert.equal(deletionRequests.length, 0);
  all(
    deletionTree,
    (node) => node.type === "button" && text(node) === "Скасувати",
  )[0].props.onClick();
  assert.equal(state[0], null);
  all(deletionTree, (node) => node.props.className === "profile-delete-button")[0].props.onClick();
  deletionTree = renderDeletion();
  const sendDeletionCode = all(deletionTree, (node) => node.type === "form")[0].props.onSubmit;
  await Promise.all([
    sendDeletionCode({ preventDefault() {} }),
    sendDeletionCode({ preventDefault() {} }),
  ]);
  assert.equal(deletionRequests.length, 1);
  assert.equal(deletionRequests[0].method, "POST");
  deletionTree = renderDeletion();
  assert.ok(text(deletionTree).includes("Код надіслано на delete@example.test"));
  all(deletionTree, (node) => node.type === "input")[0].props.onChange({
    target: { value: "123" },
  });
  deletionTree = renderDeletion();
  await all(deletionTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault() {},
  });
  assert.equal(deletionRequests.length, 1);
  deletionTree = renderDeletion();
  all(deletionTree, (node) => node.type === "input")[0].props.onChange({
    target: { value: "123456" },
  });
  deletionTree = renderDeletion();
  await all(deletionTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault() {},
  });
  deletionTree = renderDeletion();
  assert.ok(text(deletionTree).includes("Код недійсний"));
  assert.equal(navigations.length, deletionNavigationCount);
  rejectDeletion = false;
  await all(deletionTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault() {},
  });
  assert.equal(deletionRequests.at(-1).method, "DELETE");
  assert.equal(JSON.parse(deletionRequests.at(-1).body).code, "123456");
  assert.equal(navigations.at(-1), "/");
  state = savedDeletionState;
  testFetch = savedDeletionFetch;
  console.log(
    "PASS: account deletion confirmation, cancellation, email-code step, duplicate submission guard, errors and homepage redirect.",
  );
  // Per-field feedback contains no errors belonging to unrelated fields.
  const invalidNews = {
    id: 0,
    kind: "news",
    visible: true,
    sortOrder: 0,
    updatedAt: "",
    data: { imageUrl: "", titleUk: "", bodyUk: "" },
  };
  assert.equal(model.recordIssues(invalidNews, true, "titleUk").length, 1);
  assert.equal(
    model.recordIssues(
      { ...invalidNews, data: { ...invalidNews.data, titleUk: "Title" } },
      true,
      "titleUk",
    ).length,
    0,
  );
  // Cancel discards only the current editor draft; reopening starts with private defaults.
  const previousEditorState = state,
    previousEditorUrl = adminUrl;
  for (const kind of ["news", "sponsors", "team", "events", "pantheon", "settings"]) {
    state = [];
    adminUrl = routes.adminPath(kind, "new");
    let fresh = render();
    assert.equal(
      all(fresh, (node) => node.type === "button" && /Попередній перегляд|Preview/.test(text(node)))
        .length,
      0,
      `${kind}: editors must not expose content preview actions`,
    );
    const defaultValues = all(
      fresh,
      (node) =>
        node.type === "input" ||
        node.type === "textarea" ||
        node.type === "select" ||
        node.type === editors.PhotoPicker ||
        node.type === textEditor.NewsTitleField ||
        node.type === textEditor.NewsDescriptionEditor,
    ).map((node) => node.props.value);
    const typeTagLabel = all(
      fresh,
      (node) => node.type === "label" && node.key === "showTypeTag",
    )[0];
    const typeTagCheckbox = typeTagLabel
      ? all(typeTagLabel, (node) => node.type === "input")[0]
      : undefined;
    if (kind === "events") assert.equal(typeTagCheckbox, undefined);
    for (const [checkboxIndex, checkbox] of all(
      fresh,
      (node) => node.type === "input" && node.props.type === "checkbox",
    )
      .filter((checkbox) => checkbox !== typeTagCheckbox)
      .entries())
      assert.equal(checkbox.props.checked, kind === "sponsors" && checkboxIndex === 0, kind);
    const otherDraft = {
      id: 1234,
      kind: "news",
      data: { titleUk: "Keep this unrelated draft" },
      visible: false,
      sortOrder: 0,
      updatedAt: "",
    };
    state[0] = {
      ...state[0],
      drafts: {
        ...state[0].drafts,
        "news:1234": otherDraft,
        [`${kind}:new`]: {
          id: 0,
          kind,
          data: {
            name: "Cancelled",
            firstName: "Cancelled",
            titleUk: "Cancelled",
            bodyUk: "Cancelled",
            imageUrl: "/cancelled.png",
            header: true,
            partnerPage: true,
          },
          visible: true,
          sortOrder: 0,
          updatedAt: "",
        },
      },
    };
    fresh = render();
    all(fresh, (node) => node.type === "button" && text(node) === "Скасувати")[0].props.onClick();
    assert.equal(state[0].drafts[`${kind}:new`], undefined, kind);
    assert.equal(state[0].drafts["news:1234"].data.titleUk, "Keep this unrelated draft");
    adminUrl = routes.adminPath(kind, "new");
    fresh = render();
    const reopenedValues = all(
      fresh,
      (node) =>
        node.type === "input" ||
        node.type === "textarea" ||
        node.type === "select" ||
        node.type === editors.PhotoPicker ||
        node.type === textEditor.NewsTitleField ||
        node.type === textEditor.NewsDescriptionEditor,
    ).map((node) => node.props.value);
    assert.equal(JSON.stringify(reopenedValues), JSON.stringify(defaultValues), kind);
  }
  state = previousEditorState;
  adminUrl = previousEditorUrl;
  // Each route renders one form and links to the other authentication route.
  const Login = load("app/login/login-client.tsx").default;
  state = [];
  interfaceLanguage = "en";
  let authMode = "login";
  let mfaChallenge = false;
  const renderAuth = () => {
    cursor = 0;
    return Login({ authMode, mfaChallenge });
  };
  const authFields = (tree) => all(tree, (node) => node.type?.name === "AuthField");
  const authLink = (tree) =>
    all(
      all(tree, (node) => node.props.className === "auth-mode-switch")[0],
      (node) => node.type === "a",
    )[0];
  const navigateAuth = (mode) => {
    state = [];
    mfaChallenge = false;
    authMode = mode;
    return renderAuth();
  };
  let authTree = renderAuth();
  assert.equal(all(authTree, (node) => node.type === "form").length, 1);
  assert.equal(authFields(authTree).length, 2);
  assert.equal(authFields(authTree)[1].props.autoComplete, "current-password");
  assert.equal(authLink(authTree).props.href, "/register");
  authFields(authTree)[0].props.onChange("login@example.com");
  authTree = renderAuth();
  assert.equal(all(authTree, (node) => node.props.className === "forgot-password").length, 0);
  authFields(authTree)[1].props.onRecovery();
  authTree = renderAuth();
  assert.equal(authFields(authTree).length, 1);
  assert.equal(authFields(authTree)[0].props.value, "login@example.com");
  all(authTree, (node) => node.props.className === "verification-back")[0].props.onClick();
  authTree = renderAuth();
  assert.equal(authFields(authTree).length, 2);
  assert.equal(authFields(authTree)[0].props.value, "login@example.com");
  authFields(authTree)[1].props.onChange("StrongPass123!Long");
  authTree = renderAuth();
  testFetch = async (url) => {
    assert.equal(url, "/api/auth/login");
    return { ok: true, json: async () => ({ ok: true }) };
  };
  await all(authTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  assert.equal(navigations.at(-1), "/", "Successful login returns to the home page");
  testFetch = async () => ({ ok: true, json: async () => ({ ok: true, mfaRequired: true }) });
  await all(authTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  assert.equal(navigations.at(-1), "/security");
  state = [];
  mfaChallenge = true;
  authTree = renderAuth();
  assert.ok(
    all(
      authTree,
      (node) =>
        node.props.className === "auth-card auth-card-wide auth-card-single auth-verification-card",
    ).length,
  );
  assert.equal(authFields(authTree).length, 0, "MFA has no password field");
  assert.equal(all(authTree, (node) => node.type === "input").length, 1);
  all(authTree, (node) => node.type === "input")[0].props.onChange({ target: { value: "000000" } });
  authTree = renderAuth();
  const beforeMfa = navigations.length;
  testFetch = async (url, options) => {
    assert.equal(url, "/api/security");
    assert.deepEqual(JSON.parse(options.body), { action: "verify", code: "000000" });
    return { ok: false, json: async () => ({ error: "Invalid confirmation code" }) };
  };
  await all(authTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  authTree = renderAuth();
  assert.equal(navigations.length, beforeMfa);
  assert.ok(
    text(all(authTree, (node) => node.props.role === "alert")[0]).includes(
      "Invalid confirmation code",
    ),
  );
  all(authTree, (node) => node.type === "input")[0].props.onChange({ target: { value: "123456" } });
  authTree = renderAuth();
  let mfaRequests = 0;
  testFetch = async (url, options) => {
    mfaRequests++;
    assert.equal(url, "/api/security");
    assert.deepEqual(JSON.parse(options.body), { action: "verify", code: "123456" });
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const submitMfaForm = all(authTree, (node) => node.type === "form")[0].props.onSubmit;
  await Promise.all([
    submitMfaForm({ preventDefault: () => {} }),
    submitMfaForm({ preventDefault: () => {} }),
  ]);
  assert.equal(mfaRequests, 1);
  assert.equal(navigations.at(-1), "/", "MFA always navigates straight home");
  assert.equal(all(renderAuth(), (node) => node.props.href === "/admin").length, 0);
  console.log(
    "PASS: MFA shares login design, only submits the code, reports errors and navigates straight home without duplicate requests.",
  );
  authTree = navigateAuth("register");
  assert.equal(all(authTree, (node) => node.type === "form").length, 1);
  assert.equal(authFields(authTree).length, 6);
  assert.equal(authLink(authTree).props.href, "/login");
  assert.equal(all(authTree, (node) => node.props.className === "auth-divider").length, 0);
  const registrationNames = [
    "firstName",
    "lastName",
    "nickname",
    "email",
    "password",
    "confirmPassword",
  ];
  const registrationAutocomplete = [
    "given-name",
    "family-name",
    "nickname",
    "email",
    "new-password",
    "new-password",
  ];
  authFields(authTree).forEach((field, index) => {
    assert.equal(field.props.name, registrationNames[index]);
    assert.equal(field.props.autoComplete, registrationAutocomplete[index]);
    assert.ok(field.props.id);
  });
  authFields(authTree)[0].props.onChange("Anna");
  interfaceLanguage = "uk";
  authTree = renderAuth();
  assert.equal(authFields(authTree).length, 6);
  assert.equal(authFields(authTree)[0].props.value, "Anna");
  authFields(authTree)[4].props.onChange("Abc123!");
  authTree = renderAuth();
  assert.equal(authFields(authTree)[4].props.minLength, 8);
  assert.equal(
    authFields(authTree)[4].props.error,
    "Пароль має містити щонайменше 8 символів.",
    "A short password immediately shows a specific error beneath its field",
  );
  authFields(authTree)[4].props.onChange("Abc1234!");
  authTree = renderAuth();
  assert.equal(
    authFields(authTree)[4].props.error,
    "",
    "The length error clears immediately at eight characters",
  );
  authFields(authTree)[4].props.onChange("lowercase!123");
  authTree = renderAuth();
  assert.equal(
    authFields(authTree)[4].props.error,
    "",
    "Composition hints wait for a registration attempt",
  );
  assert.equal(
    all(authTree, (node) => node.type === "button" && node.props.type === "submit")[0].props
      .disabled,
    false,
  );
  await all(authTree, (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  authTree = renderAuth();
  assert.equal(authFields(authTree)[4].props.error, "");
  authFields(authTree)[4].props.onChange("Uppercase123");
  authTree = renderAuth();
  assert.ok(authFields(authTree)[4].props.error.includes("спеціальний символ"));
  authFields(authTree)[4].props.onChange("lowercase123");
  authTree = renderAuth();
  assert.ok(authFields(authTree)[4].props.error.includes("спеціальний символ"));
  for (const [value, level] of [
    ["a", 1],
    ["Abc1234!", 2],
    ["LongerAbc123!", 3],
    ["LongerUniquePassphrase123!", 4],
  ]) {
    authFields(authTree)[4].props.onChange(value);
    authTree = renderAuth();
    const component = all(authTree, (node) => node.type?.name === "PasswordFeedback")[0];
    const feedback = component.type(component.props);
    assert.equal(feedback.props["data-level"], level);
    assert.equal(
      all(feedback, (node) => node.type === "i" && node.props["data-filled"]).length,
      level,
    );
  }
  [
    "Anna",
    "Maria",
    "NewPlayer",
    "new@example.com",
    "StrongPass123!Long",
    "StrongPass123!Long",
  ].forEach((value, index) => authFields(authTree)[index].props.onChange(value));
  authTree = renderAuth();
  assert.equal(
    all(authTree, (node) => node.type === "button" && node.props.type === "submit")[0].props
      .disabled,
    false,
  );
  testFetch = async (url) => {
    assert.equal(url, "/api/auth/register");
    return { ok: true, json: async () => ({ email: "new@example.com" }) };
  };
  await all(authTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  authTree = renderAuth();
  assert.equal(
    all(authTree, (node) => node.type === "input" && node.props.autoComplete === "one-time-code")
      .length,
    1,
  );
  const codeField = all(
    authTree,
    (node) => node.type === "input" && node.props.autoComplete === "one-time-code",
  )[0];
  codeField.props.onChange({ target: { value: "123456" } });
  authTree = renderAuth();
  testFetch = async (url) => {
    assert.equal(url, "/api/auth/verify-email");
    return { ok: true, json: async () => ({ ok: true }) };
  };
  await all(authTree, (node) => node.type === "form")[0].props.onSubmit({
    preventDefault: () => {},
  });
  assert.equal(navigations.at(-1), "/", "Successful verification returns to the home page");
  all(authTree, (node) => node.props.className === "verification-back")[0].props.onClick();
  authTree = renderAuth();
  assert.equal(authFields(authTree).length, 6);
  assert.equal(authFields(authTree)[0].props.value, "Anna");
  // Admin writes must accept the public HTTPS origin behind an internal HTTP proxy.
  const publicOrigin = "https://amaterasu-esports.pp.ua";
  const previousIdentity = authIdentity;
  const previousOwnerEmail = testEnvironment.OWNER_EMAIL;
  testEnvironment.PUBLIC_SITE_URL = publicOrigin;
  testEnvironment.OWNER_EMAIL = "owner@example.com";
  authIdentity = { id: 1, email: "owner@example.com", role: "user" };
  const adminRequest = (route, method, body, origin = publicOrigin) =>
    new Request(`http://app:3000/api/admin/${route}`, {
      method,
      headers: {
        ...(origin === undefined ? {} : { Origin: origin }),
        "Content-Type": "application/json",
        "X-Forwarded-Host": "foreign.test",
        "X-Forwarded-Proto": "https",
      },
      body: JSON.stringify(body),
    });
  const mediaApi = load("app/api/admin/media/route.ts");
  const mediaRequest = () => {
    const form = new FormData();
    form.set(
      "file",
      new File(
        [
          Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=",
            "base64",
          ),
        ],
        "crop.png",
        { type: "image/png" },
      ),
    );
    return new Request("http://app:3000/api/admin/media", {
      method: "POST",
      headers: { Origin: publicOrigin },
      body: form,
    });
  };
  const croppedUpload = await mediaApi.POST(mediaRequest());
  assert.equal(croppedUpload.status, 200, "Owner upload must work behind the proxy");
  assert.match((await croppedUpload.json()).url, /^\/api\/media\/.+\.png$/);
  assert.equal(mediaWrites.length, 1);
  const smallBlockRequest = mediaRequest();
  const smallBlockForm = await smallBlockRequest.formData();
  smallBlockForm.set("purpose", "news-block");
  const rejectedBlock = await mediaApi.POST(
    new Request(smallBlockRequest.url, {
      method: "POST",
      headers: { Origin: publicOrigin },
      body: smallBlockForm,
    }),
  );
  assert.equal(rejectedBlock.status, 400, "Tiny article images are rejected on the server");
  assert.equal(mediaWrites.length, 1, "Invalid article images are not written");
  const blockForm = new FormData();
  blockForm.set("purpose", "news-block");
  blockForm.set(
    "file",
    new File([fs.readFileSync(path.resolve("public/assets/amaterasu-logo.png"))], "article.png", {
      type: "image/png",
    }),
  );
  assert.equal(
    (
      await mediaApi.POST(
        new Request("http://app:3000/api/admin/media", {
          method: "POST",
          headers: { Origin: publicOrigin },
          body: blockForm,
        }),
      )
    ).status,
    200,
    "Article images retain their original proportions",
  );
  const mediaReadApi = load("app/api/media/[file]/route.ts");
  for (const [bytes, expectedStatus] of [
    [8 * 1024 * 1024, 200],
    [10 * 1024 * 1024, 200],
    [10 * 1024 * 1024 + 1, 413],
  ]) {
    const padded = Buffer.alloc(bytes);
    fs.readFileSync(path.resolve("public/assets/amaterasu-logo.png")).copy(padded);
    const form = new FormData();
    form.set("purpose", "news-block");
    form.set("file", new File([padded], "large.png", { type: "image/png" }));
    const result = await mediaApi.POST(
      new Request("http://app:3000/api/admin/media", {
        method: "POST",
        headers: { Origin: publicOrigin },
        body: form,
      }),
    );
    assert.equal(result.status, expectedStatus, `Image byte limit: ${bytes}`);
  }
  const videoRequest = (bytes, type, purpose = "news-block") => {
    const form = new FormData();
    form.set("purpose", purpose);
    form.set("file", new File([bytes], "clip", { type }));
    return new Request("http://app:3000/api/admin/media", {
      method: "POST",
      headers: { Origin: publicOrigin },
      body: form,
    });
  };
  for (const [type, bytes, extension] of [
    ["video/mp4", Buffer.from("0000ftypisom000000000000"), "mp4"],
    [
      "video/webm",
      Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("000webm000000000000")]),
      "webm",
    ],
  ]) {
    const uploaded = await mediaApi.POST(videoRequest(bytes, type));
    assert.equal(uploaded.status, 200);
    const { url } = await uploaded.json();
    assert.ok(url.endsWith(`.${extension}`));
    const params = { params: Promise.resolve({ file: url.split("/").at(-1) }) };
    const full = await mediaReadApi.GET(new Request(`http://app:3000${url}`), params);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("Content-Type"), type);
    assert.equal(full.headers.get("Accept-Ranges"), "bytes");
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);
    for (const [range, start, end] of [
      ["bytes=4-7", 4, 7],
      ["bytes=8-", 8, bytes.length - 1],
      ["bytes=-4", bytes.length - 4, bytes.length - 1],
    ]) {
      const partial = await mediaReadApi.GET(
        new Request(`http://app:3000${url}`, { headers: { Range: range } }),
        params,
      );
      assert.equal(partial.status, 206);
      assert.equal(partial.headers.get("Content-Range"), `bytes ${start}-${end}/${bytes.length}`);
      assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(start, end + 1));
    }
    for (const range of ["bytes=99999-", "bytes=8-2", "bytes=-0", "bytes=-", "bytes=1-2,4-5"]) {
      const invalid = await mediaReadApi.GET(
        new Request(`http://app:3000${url}`, { headers: { Range: range } }),
        params,
      );
      assert.equal(invalid.status, 416);
    }
    assert.equal((await mediaApi.POST(videoRequest(bytes, type, "social"))).status, 400);
    assert.equal((await mediaApi.POST(videoRequest(bytes, type, "image"))).status, 400);
  }
  assert.equal(
    (await mediaApi.POST(videoRequest(Buffer.from("not a real video file"), "video/mp4"))).status,
    400,
  );
  assert.equal(
    (
      await mediaReadApi.GET(new Request("http://app:3000/api/media/x"), {
        params: Promise.resolve({ file: "../clip.mp4" }),
      })
    ).status,
    404,
  );
  const avatarApi = load("app/api/profile/avatar/route.ts");
  const gameApis = [];
  for (const removed of ["app/api/games/cs2/route.ts", "app/api/games/dota2/route.ts"])
    assert.equal(fs.existsSync(removed), false, "Unverified game-account binding must be removed");
  const profileProxyRequest = (body, origin = publicOrigin) =>
    new Request("http://app:3000/api/profile", {
      method: "PATCH",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await profileApi.PATCH(profileProxyRequest(profileData))).status, 200);
  for (const origin of ["https://foreign.test", "null", ""]) {
    assert.equal((await profileApi.PATCH(profileProxyRequest(profileData, origin))).status, 403);
    for (const handler of [avatarApi.POST, ...gameApis.map((api) => api.POST)]) {
      assert.equal(
        (
          await handler(
            new Request("http://app:3000/api/profile", {
              method: "POST",
              headers: { Origin: origin },
            }),
          )
        ).status,
        403,
      );
    }
  }
  for (const gameApi of gameApis) {
    for (const body of [null, {}, { identifier: 12345 }, { identifier: [] }]) {
      const request = new Request("http://app:3000/api/games/test", {
        method: "POST",
        headers: { Origin: publicOrigin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(
        (await gameApi.POST(request)).status,
        400,
        "Invalid game identifiers must not cause a server error",
      );
    }
  }
  const avatarRequest = () => {
    const form = new FormData();
    form.set(
      "avatar",
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "avatar.png", { type: "image/png" }),
    );
    return new Request("http://app:3000/api/profile/avatar", {
      method: "POST",
      headers: { Origin: publicOrigin },
      body: form,
    });
  };
  authIdentity = { ...authIdentity, avatarKey: "avatars/1.jpg" };
  nicknameConflict = true;
  assert.equal((await avatarApi.POST(avatarRequest())).status, 500);
  assert.equal(
    removedAvatars.length,
    0,
    "A failed database update must preserve the previous avatar",
  );
  nicknameConflict = false;
  assert.equal((await avatarApi.POST(avatarRequest())).status, 200);
  assert.equal(
    removedAvatars.length,
    0,
    "The storage service queues old avatar removal after committing its replacement",
  );
  for (const kind of ["news", "team", "sponsors", "events", "pantheon", "settings"]) {
    const validation = await api.POST(
      adminRequest("content", "POST", { kind, data: {}, visible: false, sortOrder: 0 }),
    );
    assert.equal(validation.status, 400, `${kind}: owner must reach field validation, not a 403`);
  }
  const savedBehindProxy = await api.POST(
    adminRequest("content", "POST", {
      kind: "news",
      data: {
        titleUk: "Proxy news",
        bodyUk: "News body",
        imageUrl: "/assets/test.jpg",
        titleEn: "",
        bodyEn: "",
      },
      visible: true,
      sortOrder: 0,
    }),
  );
  assert.equal(savedBehindProxy.status, 200, JSON.stringify(await savedBehindProxy.json()));
  sliderDbRecords = sliderFixtures.map((row) => ({ ...row, updatedAt: new Date() }));
  const proxySlider = await sliderApi.POST(
    adminRequest("partner-slider", "POST", { slots: autoSlots, publish: false }),
  );
  assert.equal(proxySlider.status, 200, JSON.stringify(await proxySlider.json()));
  const removableSlider = {
    id: 901,
    kind: "partner-slider",
    data: { slotsJson: JSON.stringify(autoSlots), publish: true },
    visible: true,
    sortOrder: 0,
    updatedAt: new Date(),
  };
  sliderDbRecords.push(removableSlider);
  const deletionRequest = (id) => adminRequest("partner-slider", "DELETE", { id });
  const beforeDeletion = writes.length;
  for (const id of [0, -1, "901", 1.5, Number.MAX_SAFE_INTEGER + 1])
    assert.equal((await sliderApi.DELETE(deletionRequest(id))).status, 400);
  assert.equal((await sliderApi.DELETE(deletionRequest(902))).status, 404);
  assert.equal(writes.length, beforeDeletion, "Invalid and stale IDs cannot delete another slider");
  failAudit = true;
  assert.equal((await sliderApi.DELETE(deletionRequest(901))).status, 400);
  assert.equal(writes.length, beforeDeletion, "A failed audit rolls deletion back");
  failAudit = false;
  assert.equal((await sliderApi.DELETE(deletionRequest(901))).status, 200);
  assert.ok(writes.at(-1).deleted);
  assert.equal(auditWrites.at(-1).values.action, "delete");
  assert.equal(auditWrites.at(-1).values.targetId, 901);
  assert.equal(
    (await usersApi.PATCH(adminRequest("users", "PATCH", { email: "", role: "admin" }))).status,
    400,
  );
  const protectedWrites = [
    [api.POST, "content", "POST"],
    [api.DELETE, "content", "DELETE"],
    [mediaApi.POST, "media", "POST"],
    [sliderApi.POST, "partner-slider", "POST"],
    [sliderApi.DELETE, "partner-slider", "DELETE"],
    [usersApi.PATCH, "users", "PATCH"],
  ];
  const beforeRejectedWrites = writes.length,
    beforeRejectedMedia = mediaWrites.length;
  for (const [handler, route, method] of protectedWrites) {
    for (const origin of ["https://foreign.test", "null", ""]) {
      assert.equal(
        (await handler(adminRequest(route, method, {}, origin))).status,
        403,
        `${route}: reject untrusted origin`,
      );
    }
  }
  assert.equal(writes.length, beforeRejectedWrites);
  assert.equal(mediaWrites.length, beforeRejectedMedia);
  for (const identity of [null, { email: "member@example.com", role: "user" }]) {
    authIdentity = identity;
    for (const [handler, route, method] of protectedWrites)
      assert.equal(
        (await handler(adminRequest(route, method, {}))).status,
        403,
        `${route}: preserve role restrictions`,
      );
  }
  authIdentity = previousIdentity;
  const deletionIdentity = authIdentity;
  authIdentity = { email: "editor@example.com", role: "editor" };
  assert.equal((await sliderApi.DELETE(deletionRequest(901))).status, 403);
  authIdentity = deletionIdentity;
  sliderDbRecords = null;
  testEnvironment.OWNER_EMAIL = previousOwnerEmail;
  delete testEnvironment.PUBLIC_SITE_URL;
  for (const excerpt of [undefined, "", "**Bold** and *italic*\n\n- First\n- Second"]) {
    const saved = await api.POST(
      request("news", {
        titleUk: "Optional summary",
        bodyUk: "Full body must not become the summary",
        bodyEn: "English body must not become the summary",
        titleEn: "English title",
        category: "amaterasu",
        imageUrl: "/assets/test.jpg",
        ...(excerpt === undefined ? {} : { excerptUk: excerpt }),
      }),
    );
    assert.equal(saved.status, 200, "News can be saved without a summary");
    assert.equal(writes.at(-1).values.excerptUk, excerpt || "");
    assert.ok(!writes.at(-1).values.excerptEn, "English summaries are not derived from the body");
  }
  console.log(
    "PASS: owner media upload, content publication and slider writes behind HTTPS-to-HTTP proxy; foreign origins and unauthorized users rejected.",
  );
  const expired = {
    ...localAudit[0],
    id: 999,
    createdAt: new Date(Date.now() - 181 * 86400000).toISOString(),
  };
  browserStorage.set("amaterasu-preview-audit-v1", JSON.stringify([...localAudit, expired]));
  assert.equal(
    load("app/lib/cms/audit.ts")
      .readPreviewAudit()
      .some((row) => row.id === 999),
    false,
  );
  console.log(
    "PASS: role boundaries, owner-only grants, member pagination, session drafts and content editors.",
  );
  const removal = load("app/admin/delete-content.ts");
  const deleteUi = load("app/admin/delete-content-button.tsx");
  const deleteCandidate = {
    id: -501,
    kind: "news",
    data: { titleUk: "Remove me" },
    visible: true,
    sortOrder: 0,
    updatedAt: "",
  };
  const retainedCandidate = { ...deleteCandidate, id: -502 };
  const deletionWorkspace = {
    section: "news",
    language: "uk",
    drafts: { "news:-501": deleteCandidate, "news:-502": retainedCandidate },
    active: { news: "news:-501", team: "news:-502" },
    savedRecords: [deleteCandidate, retainedCandidate],
  };
  let removalRequests = 0;
  testFetch = async () => {
    removalRequests++;
    throw new Error("Preview must stay local");
  };
  const cleaned = await removal.deleteContentRecord(deleteCandidate, true, deletionWorkspace);
  assert.equal(removalRequests, 0);
  assert.equal(cleaned.savedRecords.length, 1);
  assert.equal(cleaned.savedRecords[0].id, -502);
  assert.equal(cleaned.drafts["news:-501"], undefined);
  assert.equal(cleaned.active.news, undefined);
  assert.equal(
    deletionWorkspace.savedRecords.length,
    2,
    "Deleting must not mutate the old snapshot",
  );

  state = [];
  cursor = 0;
  let deletionCallbacks = 0;
  const deleteProps = {
    record: { ...deleteCandidate, id: 501 },
    name: "Remove me",
    preview: false,
    workspace: deletionWorkspace,
    onDeleted: () => deletionCallbacks++,
  };
  const renderDelete = () => {
    cursor = 0;
    return deleteUi.DeleteContentButton(deleteProps);
  };
  let deleteTree = renderDelete();
  all(deleteTree, (node) =>
    node.props.className?.includes("cms-delete-trigger"),
  )[0].props.onClick();
  deleteTree = renderDelete();
  all(deleteTree, (node) => node.type === "dialog")[0].props.onCancel({ preventDefault() {} });
  assert.equal(state[0], false);
  assert.equal(removalRequests, 0, "Opening and cancelling cannot issue a deletion request");
  all(deleteTree, (node) =>
    node.props.className?.includes("cms-delete-trigger"),
  )[0].props.onClick();
  testFetch = async () => {
    removalRequests++;
    return Response.json({ error: "Denied" }, { status: 403 });
  };
  deleteTree = renderDelete();
  const confirmRemoval = all(
    deleteTree,
    (node) => node.type === "button" && node.props.className === "cms-primary",
  )[0];
  await Promise.all([confirmRemoval.props.onClick(), confirmRemoval.props.onClick()]);
  assert.equal(removalRequests, 1, "Repeated confirmation must not send duplicate requests");
  assert.equal(deletionCallbacks, 0);
  assert.equal(state[0], true, "A failed deletion keeps the dialog open");
  assert.ok(state[2], "A failed deletion shows an error inside the modal");
  testFetch = async (url, options) => {
    assert.equal(url, "/api/admin/content");
    assert.equal(options.method, "DELETE");
    assert.equal(JSON.parse(options.body).id, 501);
    return Response.json({ ok: true });
  };
  deleteTree = renderDelete();
  await all(
    deleteTree,
    (node) => node.type === "button" && node.props.className === "cms-primary",
  )[0].props.onClick();
  assert.equal(deletionCallbacks, 1);
  assert.equal(state[0], false);
  console.log(
    "PASS: deletion confirmation, cancellation, retry, duplicate request guard, local preview cleanup and audited slider deletion with origin/role checks.",
  );
  state = [];
  cursor = 0;
  const publishedSliderProps = {
    records: [
      ...sliderFixtures,
      {
        id: 701,
        kind: "partner-slider",
        visible: true,
        sortOrder: 0,
        updatedAt: "",
        data: {
          slotsJson: JSON.stringify(autoSlots),
          publishedSlotsJson: JSON.stringify(autoSlots),
          publish: true,
        },
      },
    ],
    preview: true,
    startEditing: true,
    onSaved() {},
  };
  let publishedSliderTree = sliderEditor.PartnerSliderEditor(publishedSliderProps);
  all(publishedSliderTree, (node) => node.type === "select")[0].props.onChange({
    target: { value: "0" },
  });
  cursor = 0;
  publishedSliderTree = sliderEditor.PartnerSliderEditor(publishedSliderProps);
  assert.equal(
    all(
      publishedSliderTree,
      (node) => node.props.className === "cms-primary cms-publication-toggle",
    )[0].props["data-published"],
    true,
  );
  all(publishedSliderTree, (node) => node.type === editors.PhotoPicker)[0].props.onChange(
    "/replacement.png",
  );
  assert.equal(
    state[0].drafts["partner-slider:new"].data.publish,
    true,
    "Replacing a published banner must retain publication in both admin sections",
  );
  const bannerOnlyPartner = await api.POST(
    request("sponsors", {
      name: "Banner only partner",
      imageUrl: "/assets/banner.png",
      url: "https://example.com",
      descriptionUk: "Partner description",
      partnerPage: true,
    }),
  );
  assert.equal(bannerOnlyPartner.status, 200, "Saving a partner must not require a slider asset");
  const MembersClient = load("app/admin/members/members-client.tsx").default;
  const previousMemberLanguage = interfaceLanguage;
  interfaceLanguage = "uk";
  state = [];
  cursor = 0;
  let membersTree = MembersClient({ role: "owner", preview: true });
  assert.ok(text(membersTree).includes("Учасників поки немає"));
  assert.ok(text(membersTree).includes("Після реєстрації учасники з’являться тут."));
  assert.equal(all(membersTree, (node) => node.props.role === "table").length, 0);
  assert.ok(!text(membersTree).includes("Демонстраційні дані"));
  all(
    membersTree,
    (node) => node.type === "input" && node.props.type === "search",
  )[0].props.onChange({ target: { value: "missing" } });
  cursor = 0;
  membersTree = MembersClient({ role: "owner", preview: true });
  assert.ok(text(membersTree).includes("Учасників не знайдено"));
  assert.ok(text(membersTree).includes("Спробуйте інше"));
  state[0] = [memberFixtures[0]];
  state[1] = "";
  cursor = 0;
  membersTree = MembersClient({ role: "owner", preview: false });
  assert.equal(all(membersTree, (node) => node.props.role === "table").length, 1);
  assert.equal(all(membersTree, (node) => node.props.className === "cms-member-row").length, 1);
  assert.ok(text(membersTree).includes("ID: #87654321"));
  for (const count of [4, 15, 16]) {
    state = [
      memberFixtures.slice(0, Math.min(count, 15)),
      "",
      "",
      1,
      count,
      count,
      false,
      "",
      null,
      0,
    ];
    cursor = 0;
    const memberPage = MembersClient({ role: "owner", preview: false });
    assert.equal(
      all(memberPage, (node) => node.props.className === "cms-member-row").length,
      Math.min(count, 15),
    );
    assert.equal(
      all(memberPage, (node) => node.props.className === "cms-member-pagination").length,
      count > 15 ? 1 : 0,
      "Pagination starts with the sixteenth member",
    );
  }
  interfaceLanguage = previousMemberLanguage;
  const { NewsBlockEditor } = load("app/admin/news-block-editor.tsx");
  const { readNewsDocument } = load("app/lib/cms/news-blocks.ts");
  state = [];
  let articleBody = "Original description";
  const renderBlocks = () => {
    cursor = 0;
    return NewsBlockEditor({
      value: articleBody,
      onChange: (value) => {
        articleBody = value;
      },
      preview: true,
      disabled: false,
      onBusy: () => {},
    });
  };
  let blockTree = renderBlocks();
  const mediaInput = all(
    blockTree,
    (node) => node.type === "input" && node.props.type === "file",
  )[0];
  assert.ok(mediaInput.props.accept.includes("video/mp4"));
  assert.ok(mediaInput.props.accept.includes("video/webm"));
  assert.equal(all(blockTree, (node) => node.type === "select")[0].props.value, "");
  assert.equal(
    all(blockTree, (node) => node.props.className === "cms-add-news-block")[0].props.disabled,
    true,
  );
  all(blockTree, (node) => node.type === "select")[0].props.onChange({
    target: { value: "image-text-right" },
  });
  blockTree = renderBlocks();
  all(
    blockTree,
    (node) => node.type === "button" && node.props.className === "cms-add-news-block",
  )[0].props.onClick();
  blockTree = renderBlocks();
  all(blockTree, (node) => node.type === textEditor.NewsDescriptionEditor)[0].props.onChange(
    "Right-side text",
  );
  blockTree = renderBlocks();
  assert.equal(
    all(blockTree, (node) => node.type === "select")[0].props.value,
    "",
    "Adding a block clears the type selection",
  );
  assert.match(text(all(blockTree, (node) => node.type === "header")[0]), /^1\./);
  assert.equal(
    all(blockTree, (node) => node.type === "input" && node.props.type === "url").length,
    0,
  );
  const mediaTitleField = all(
    blockTree,
    (node) => node.type === "label" && text(node).includes("Заголовок зображення/відео"),
  )[0];
  const mediaTitleInput = all(mediaTitleField, (node) => node.type === "input")[0];
  assert.equal(Boolean(mediaTitleInput.props.required), false);
  mediaTitleInput.props.onChange({ target: { value: "Media title" } });
  blockTree = renderBlocks();
  const mediaCaptionField = all(
    blockTree,
    (node) => node.type === "label" && text(node).includes("Підпис зображення/відео"),
  )[0];
  const mediaCaptionInput = all(mediaCaptionField, (node) => node.type === "input")[0];
  assert.equal(Boolean(mediaCaptionInput.props.required), false);
  mediaCaptionInput.props.onChange({ target: { value: "Media caption" } });
  const existingArticle = readNewsDocument(articleBody);
  assert.equal(existingArticle.blocks[0].mediaTitle, "Media title");
  assert.equal(existingArticle.blocks[0].mediaCaption, "Media caption");
  existingArticle.blocks[0].imageUrl = "/api/media/clip.mp4";
  existingArticle.blocks[0].mediaType = "video";
  existingArticle.blocks[0].width = 1920;
  existingArticle.blocks[0].height = 1080;
  articleBody = load("app/lib/cms/news-blocks.ts").writeNewsDocument(existingArticle);
  blockTree = renderBlocks();
  const nativeVideo = "video";
  const videoPreview = all(blockTree, (node) => node.type === nativeVideo)[0];
  assert.equal(videoPreview.props.src, "/api/media/clip.mp4");
  assert.equal(videoPreview.props.controls, true);
  const videoSwitch = all(
    blockTree,
    (node) => node.type === "button" && node.props.role === "switch",
  )[0];
  assert.equal(videoSwitch.props["aria-checked"], true);
  videoSwitch.props.onClick();
  assert.equal(readNewsDocument(articleBody).blocks[0].allowSeeking, true);
  blockTree = renderBlocks();
  assert.equal(
    all(blockTree, (node) => node.type === "button" && node.props.role === "switch")[0].props[
      "aria-checked"
    ],
    false,
  );
  assert.equal(all(blockTree, (node) => node.type === "img").length, 0);
  const enterVideoUrl = async (url) => {
    all(
      blockTree,
      (node) =>
        node.type === "button" &&
        /Use photo\/video URL|Додати фото\/відео за посиланням/.test(text(node)),
    )[0].props.onClick();
    blockTree = renderBlocks();
    assert.equal(all(blockTree, (node) => node.type === "dialog").length, 1);
    all(blockTree, (node) => node.type === "input" && node.props.type === "url")[0].props.onChange({
      target: { value: url },
    });
    blockTree = renderBlocks();
    await all(
      blockTree,
      (node) => node.type === "button" && /^(Add|Додати)$/.test(text(node)),
    )[0].props.onClick();
    blockTree = renderBlocks();
  };
  await enterVideoUrl("https://youtu.be/M7lc1UVf-VE?si=test");
  assert.equal(all(blockTree, (node) => node.type === "dialog").length, 0);
  assert.equal(
    readNewsDocument(articleBody).blocks[0].imageUrl,
    "https://www.youtube.com/watch?v=M7lc1UVf-VE",
  );
  assert.equal(
    all(
      blockTree,
      (node) => node.type === load("app/news/news-embedded-video.tsx").NewsEmbeddedVideo,
    ).length,
    1,
  );
  assert.equal(
    all(blockTree, (node) => node.type === "input" && node.props.type === "checkbox").length,
    0,
  );
  all(
    blockTree,
    (node) => node.type === "button" && node.props.role === "switch",
  )[0].props.onClick();
  blockTree = renderBlocks();
  assert.equal(readNewsDocument(articleBody).blocks[0].allowSeeking, false);
  assert.equal(
    all(
      blockTree,
      (node) => node.type === load("app/news/news-embedded-video.tsx").NewsEmbeddedVideo,
    )[0].props.allowSeeking,
    false,
  );
  all(
    blockTree,
    (node) => node.type === "button" && node.props.role === "switch",
  )[0].props.onClick();
  blockTree = renderBlocks();
  assert.equal(readNewsDocument(articleBody).blocks[0].allowSeeking, true);
  await enterVideoUrl("javascript:alert(1)");
  assert.equal(all(blockTree, (node) => node.type === "dialog").length, 1);
  assert.ok(all(blockTree, (node) => node.props.role === "alert").length);
  let cancelPrevented = false;
  all(blockTree, (node) => node.type === "dialog")[0].props.onCancel({
    preventDefault: () => {
      cancelPrevented = true;
    },
  });
  blockTree = renderBlocks();
  assert.equal(cancelPrevented, true);
  assert.equal(all(blockTree, (node) => node.type === "dialog").length, 0);
  assert.equal(
    readNewsDocument(articleBody).blocks[0].imageUrl,
    "https://www.youtube.com/watch?v=M7lc1UVf-VE",
  );
  await enterVideoUrl("https://cdn.example.com/video.webm?token=test");
  assert.equal(
    readNewsDocument(articleBody).blocks[0].imageUrl,
    "https://cdn.example.com/video.webm?token=test",
  );
  assert.equal(
    all(blockTree, (node) => node.type === nativeVideo)[0].props.src,
    "https://cdn.example.com/video.webm?token=test",
  );
  console.log(
    "PASS: editor applies YouTube/direct video links, preserves media after invalid input and supports switching sources.",
  );
  const beforeImageCrop = articleBody;
  await enterVideoUrl("https://cdn.example.com/photo.webp?token=test");
  assert.equal(articleBody, beforeImageCrop, "Linked block image waits for crop confirmation");
  const blockCrop = all(
    blockTree,
    (node) => node.type === load("app/admin/image-crop.tsx").ImageCropper,
  )[0];
  assert.ok(blockCrop, "Linked block image opens the crop panel automatically");
  blockCrop.props.onClose();
  assert.equal(articleBody, beforeImageCrop, "Cancelling a linked block crop preserves its media");
  existingArticle.blocks[0] = {
    ...existingArticle.blocks[0],
    mediaType: "image",
    imageUrl: "https://cdn.example.com/photo.webp?token=test",
    width: 0,
    height: 0,
  };
  articleBody = load("app/lib/cms/news-blocks.ts").writeNewsDocument(existingArticle);
  blockTree = renderBlocks();
  assert.equal(readNewsDocument(articleBody).blocks[0].mediaType, "image");
  assert.equal(readNewsDocument(articleBody).blocks[0].width, 0);
  const linkedPhoto = all(blockTree, (node) => typeof node.props.onLoad === "function")[0];
  assert.equal(linkedPhoto.props.src, "https://cdn.example.com/photo.webp?token=test");
  linkedPhoto.props.onLoad({ currentTarget: { naturalWidth: 1280, naturalHeight: 720 } });
  assert.equal(readNewsDocument(articleBody).blocks[0].width, 1280);
  assert.equal(readNewsDocument(articleBody).blocks[0].height, 720);
  blockTree = renderBlocks();
  const mediaActions = all(
    blockTree,
    (node) => node.props.className === "cms-news-block-image-source",
  )[0];
  assert.equal(all(mediaActions, (node) => node.type === "button").length, 2);
  assert.equal(all(mediaActions, (node) => node.props.className === "cms-crop-image").length, 0);
  assert.ok(!text(blockTree).includes("Відеофайл залишається на зовнішньому сервісі"));
  existingArticle.blocks[0].mediaType = "image";
  existingArticle.blocks[0].imageUrl = "https://example.com/article.png";
  articleBody = load("app/lib/cms/news-blocks.ts").writeNewsDocument(existingArticle);
  blockTree = renderBlocks();
  all(blockTree, (node) => typeof node.props.onLoad === "function")[0].props.onLoad({
    currentTarget: { naturalWidth: 1200, naturalHeight: 800 },
  });
  assert.equal(readNewsDocument(articleBody).blocks[0].imageUrl, "https://example.com/article.png");
  assert.equal(readNewsDocument(articleBody).blocks[0].width, 1200);
  blockTree = renderBlocks();
  all(blockTree, (node) => node.type === "select")[0].props.onChange({ target: { value: "text" } });
  blockTree = renderBlocks();
  all(
    blockTree,
    (node) => node.type === "button" && node.props.className === "cms-add-news-block",
  )[0].props.onClick();
  blockTree = renderBlocks();
  all(blockTree, (node) => node.type === textEditor.NewsDescriptionEditor)[1].props.onChange(
    "Another paragraph",
  );
  blockTree = renderBlocks();
  all(blockTree, (node) => node.type === "button" && text(node) === "↑")[1].props.onClick();
  assert.equal(readNewsDocument(articleBody).blocks[0].text, "Another paragraph");
  assert.equal(readNewsDocument(articleBody).blocks[1].text, "Right-side text");
  blockTree = renderBlocks();
  all(
    blockTree,
    (node) => node.type === "button" && /Прибрати блок|Remove block/.test(text(node)),
  )[0].props.onClick();
  assert.equal(readNewsDocument(articleBody).blocks.length, 1);
  assert.equal(readNewsDocument(articleBody).intro, "Original description");
  const { EventWinnersEditor } = load("app/admin/event-winners-editor.tsx");
  state = [];
  let winnersValue = "";
  const renderWinners = () => {
    cursor = 0;
    return EventWinnersEditor({
      record: {
        id: 12,
        kind: "events",
        visible: true,
        sortOrder: 0,
        updatedAt: "",
        data: { name: "Test Cup", winnersJson: winnersValue },
      },
      records: [],
      preview: true,
      disabled: false,
      onChange: (value) => {
        winnersValue = value;
      },
      onBusy: () => {},
      onNotice: () => {},
    });
  };
  let winnersTree = renderWinners();
  assert.equal(
    all(
      winnersTree,
      (node) => node.props.className === "cms-achievement-editor-card cms-field-wide",
    ).length,
    0,
  );
  assert.equal(
    all(winnersTree, (node) => node.type === "input" && node.props.type === "checkbox").length,
    0,
  );
  const { EventStagesEditor } = load("app/admin/event-stages-editor.tsx");
  cursor = 0;
  const stageWinnerTree = EventStagesEditor({
    data: { name: "Test Cup", currentStage: "grand-final" },
    onChange: () => {},
  });
  assert.equal(
    all(stageWinnerTree, (node) => node.type === "button").length,
    0,
    "Stage cards no longer create winners",
  );
  state = [];
  adminUrl = "/admin/events/701/edit";
  render();
  const incompleteEvent = {
    id: 701,
    kind: "events",
    visible: false,
    sortOrder: 0,
    updatedAt: "",
    data: {
      ...Object.fromEntries(
        config.collections.events.fields.map((field) => [field.key, field.defaultValue ?? ""]),
      ),
      name: "Completed cup",
      location: "Online",
      status: "finished",
      currentStage: "grand-final",
      prize: "1000",
      descriptionUk: "Tournament description",
      winnersJson: JSON.stringify({
        visible: true,
        data: {
          ...achievementData,
          rosterJson: JSON.stringify(
            fivePlayers.map((member) => ({ ...member, nickname: "", lastName: "" })),
          ),
        },
      }),
    },
  };
  const completedEvent = {
    ...incompleteEvent,
    data: {
      ...incompleteEvent.data,
      bannerUrl: "/completed-banner.png",
      stageAnnouncementDate: "2026-11-12",
      stageRegistrationDate: "2026-11-13",
      stageRegistrationCloseDate: "2026-11-14",
      stagePlayoffsDate: "2026-11-15",
      stageFinalDate: "2026-11-16",
      winnersJson: JSON.stringify({ visible: true, data: achievementData }),
    },
  };
  assert.ok(model.recordIssues(incompleteEvent, true).length > 0);
  assert.equal(model.recordIssues(completedEvent, true).length, 0);
  const winnersWithoutLogo = {
    ...completedEvent.data,
    winnersJson: JSON.stringify({ visible: true, data: { ...achievementData, imageUrl: "" } }),
  };
  assert.equal(
    model.recordIssues({ ...completedEvent, data: winnersWithoutLogo }, true).length,
    0,
    "The winner's logo is optional when publishing",
  );
  assert.equal(
    load("app/lib/cms/event-winners.ts").withEventStageStatus(winnersWithoutLogo).status,
    "finished",
    "A complete winner roster finishes the tournament without a team logo",
  );
  state[0] = {
    ...state[0],
    savedRecords: [incompleteEvent],
    drafts: { "events:701": completedEvent },
  };
  tree = render({ returnToEvent: true });
  all(
    tree,
    (node) => node.props.className === "cms-primary cms-publication-toggle",
  )[0].props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  const publishedEvent = state[0].savedRecords.find((row) => row.id === 701);
  assert.equal(publishedEvent.visible, true, "Publish validates the completed editor draft");
  assert.equal(publishedEvent.data.bannerUrl, completedEvent.data.bannerUrl);
  assert.equal(publishedEvent.data.stageFinalDate, completedEvent.data.stageFinalDate);
  assert.equal(publishedEvent.data.winnersJson, completedEvent.data.winnersJson);
  assert.equal(state[0].drafts["events:701"].visible, true);
  assert.equal(adminUrl, "/admin/events/701/edit", "Publishing keeps the event editor open");
  tree = render({ returnToEvent: true });
  const navigationCount = adminHistory.length;
  all(
    tree,
    (node) => node.props.className === "cms-primary cms-publication-toggle",
  )[0].props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state[0].savedRecords.find((row) => row.id === 701).visible, false);
  assert.equal(adminHistory.length, navigationCount, "Hiding does not navigate");
  state = [];
  adminUrl = "/admin/events/new";
  render({ preview: false });
  state[4] = true;
  state[0] = {
    ...state[0],
    drafts: { "events:new": { ...completedEvent, id: 0 } },
  };
  const previousFetch = testFetch;
  let persistedEvent;
  const postedIds = [];
  testFetch = async (url, options) => {
    assert.equal(url, "/api/admin/content");
    if (options.method === "POST") {
      const body = JSON.parse(options.body);
      postedIds.push(body.id);
      persistedEvent = { ...body, id: body.id || 801, updatedAt: "" };
      return Response.json({ ok: true, id: persistedEvent.id });
    }
    return Response.json({ records: persistedEvent ? [persistedEvent] : [] });
  };
  const productionNavigationCount = adminHistory.length;
  for (const visible of [true, false, true]) {
    tree = render({ preview: false });
    all(
      tree,
      (node) => node.props.className === "cms-primary cms-publication-toggle",
    )[0].props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(persistedEvent.visible, visible);
    assert.equal(state[0].drafts["events:new"].id, 801);
    assert.equal(adminHistory.length, productionNavigationCount);
  }
  assert.deepEqual(postedIds, [undefined, 801, 801]);
  testFetch = previousFetch;
  for (const section of ["news", "sponsors", "team"]) {
    state = [];
    cursor = 0;
    const singleTabProps = {
      owner: true,
      preview: true,
      route: { section, mode: "new" },
    };
    let singleTabTree = Admin(singleTabProps);
    const tabs = all(singleTabTree, (node) => node.props.role === "tab");
    assert.equal(tabs.length, section === "sponsors" ? 1 : section === "news" ? 3 : 2);
    tabs[0].props.onClick();
    cursor = 0;
    singleTabTree = Admin(singleTabProps);
    assert.equal(
      all(singleTabTree, (node) => node.props.role === "tabpanel" && !node.props.hidden).length,
      1,
    );
    const toolbar = all(
      singleTabTree,
      (node) => node.props.className === "cms-event-editor-toolbar",
    )[0];
    assert.equal(
      all(toolbar, (node) => node.type === "button" && node.props.type === "submit").length,
      1,
    );
    assert.equal(
      all(toolbar, (node) => node.props.className === "cms-primary cms-publication-toggle").length,
      1,
    );
    assert.equal(all(singleTabTree, (node) => node.props.className === "cms-actions").length, 1);
    if (section === "news") {
      const importPanel = () =>
        all(singleTabTree, (node) => node.props.id === "news-editor-panel-import")[0];
      const importer = all(
        importPanel(),
        (node) => node.type === load("app/admin/news-import.tsx").NewsImport,
      )[0];
      assert.ok(importer, "News import has its own panel");
      assert.equal(importer.props.onChange, undefined, "Import cannot modify the edited news");
      all(singleTabTree, (node) => node.props.id === "news-editor-tab-import")[0].props.onClick();
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      assert.equal(importPanel().props.hidden, false);
      all(singleTabTree, (node) => node.props.id === "news-editor-tab-general")[0].props.onClick();
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      const general = () =>
        all(singleTabTree, (node) => node.props.id === "news-editor-panel-general")[0];
      const blocks = () =>
        all(singleTabTree, (node) => node.props.id === "news-editor-panel-blocks")[0];
      assert.equal(
        all(
          general(),
          (node) => node.type === load("app/admin/news-block-editor.tsx").NewsBlockEditor,
        ).length,
        0,
      );
      all(
        general(),
        (node) => node.type === textEditor.NewsDescriptionEditor && node.key === "bodyUk",
      )[0].props.onChange("News introduction");
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      all(singleTabTree, (node) => node.props.id === "news-editor-tab-blocks")[0].props.onClick();
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      assert.equal(general().props.hidden, true);
      assert.equal(blocks().props.hidden, false);
      const blockEditor = all(
        blocks(),
        (node) => node.type === load("app/admin/news-block-editor.tsx").NewsBlockEditor,
      )[0];
      blockEditor.props.onBusy(true);
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      assert.ok(
        all(singleTabTree, (node) => node.type === "button" && node.props.type === "submit").every(
          (node) => node.props.disabled,
        ),
        "Wait for background uploads before saving",
      );
      assert.ok(
        all(
          singleTabTree,
          (node) => node.props.className === "cms-primary cms-publication-toggle",
        ).every((node) => node.props.disabled),
        "Do not publish while media is transferring",
      );
      assert.ok(
        all(singleTabTree, (node) => node.type === "fieldset").every(
          (node) => !node.props.disabled,
        ),
        "The editor remains usable while uploading media",
      );
      assert.equal(
        all(
          blocks(),
          (node) => node.type === load("app/admin/news-block-editor.tsx").NewsBlockEditor,
        )[0].props.disabled,
        false,
      );
      blockEditor.props.onBusy(false);
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      assert.ok(
        all(singleTabTree, (node) => node.type === "button" && node.props.type === "submit").every(
          (node) => !node.props.disabled,
        ),
      );
      const newsDocument = load("app/lib/cms/news-blocks.ts");
      const document = newsDocument.readNewsDocument(blockEditor.props.value);
      assert.equal(document.intro, "News introduction");
      document.blocks.push({
        id: "test-block",
        type: "text",
        text: "Additional content",
        imageUrl: "",
      });
      blockEditor.props.onChange(newsDocument.writeNewsDocument(document));
      all(singleTabTree, (node) => node.props.id === "news-editor-tab-general")[0].props.onClick();
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      all(
        general(),
        (node) => node.type === textEditor.NewsDescriptionEditor && node.key === "bodyUk",
      )[0].props.onChange("Updated introduction");
      const savedDocument = newsDocument.readNewsDocument(state[0].drafts["news:new"].data.bodyUk);
      assert.equal(savedDocument.intro, "Updated introduction");
      assert.equal(savedDocument.blocks[0].text, "Additional content");
    }
    if (section === "team") {
      const nameRow = all(
        singleTabTree,
        (node) => node.props.className === "cms-team-field-section cms-team-name-row",
      )[0];
      assert.equal(all(nameRow, (node) => node.type === "input").length, 2);
      const nameInput = () => all(singleTabTree, (node) => node.props.id === "team-member-name")[0];
      for (const [text, nickname, lastName] of [
        ['Іван "Player" Петренко', "Player", "Петренко"],
        ["Іван Петренко", "", "Петренко"],
        ['Іван "', "", ""],
      ]) {
        nameInput().props.onChange({ target: { value: text } });
        cursor = 0;
        singleTabTree = Admin(singleTabProps);
        assert.equal(nameInput().props.value, text, "Preserve partially typed names");
        assert.equal(state[0].drafts["team:new"].data.nickname, nickname);
        assert.equal(state[0].drafts["team:new"].data.lastName, lastName);
      }
      nameInput().props.onChange({ target: { value: 'Іван "Player" Петренко' } });
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      all(
        all(singleTabTree, (node) => node.key === "roleUk")[0],
        (node) => node.type === "input",
      )[0].props.onChange({ target: { value: "Менеджер" } });
      assert.equal(state[0].drafts["team:new"].data.firstName, "Іван");
      assert.equal(state[0].drafts["team:new"].data.roleUk, "Менеджер");
      all(
        singleTabTree,
        (node) => node.props.id === "team-editor-tab-biography",
      )[0].props.onClick();
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      assert.equal(
        all(singleTabTree, (node) => node.props.id === "team-editor-panel-card")[0].props.hidden,
        true,
      );
      assert.equal(
        all(singleTabTree, (node) => node.props.id === "team-editor-panel-biography")[0].props
          .hidden,
        false,
      );
      all(
        singleTabTree,
        (node) => node.type === textEditor.NewsDescriptionEditor && node.key === "bioUk",
      )[0].props.onChange("**Біографія** учасника");
      all(singleTabTree, (node) => node.props.id === "team-editor-tab-card")[0].props.onClick();
      cursor = 0;
      singleTabTree = Admin(singleTabProps);
      assert.equal(nameInput().props.value, 'Іван "Player" Петренко');
      assert.equal(state[0].drafts["team:new"].data.bioUk, "**Біографія** учасника");
      assert.equal(state[0].drafts["team:new"].data.roleUk, "Менеджер");
    }
  }
  for (const section of ["news", "sponsors", "events"]) {
    state = [];
    cursor = 0;
    const blankEditor = Admin({ owner: true, preview: true, route: { section, mode: "new" } });
    const statusSelect =
      section === "events"
        ? all(
            all(blankEditor, (node) => node.type === "label" && node.key === "status")[0],
            (node) => node.type === "select",
          )[0]
        : undefined;
    for (const select of all(
      blankEditor,
      (node) => node.type === "select" && !node.props.disabled && node !== statusSelect,
    )) {
      assert.equal(select.props.value, "", `${section}: start with no selection`);
      const placeholder = all(
        select,
        (node) => node.type === "option" && node.props.value === "",
      )[0];
      assert.equal(text(placeholder), "Вибрати");
    }
    for (const select of all(blankEditor, (node) => node.type?.name === "CurrencySelect"))
      assert.equal(select.props.value, "", `${section}: combined fields start with no selection`);
    if (statusSelect) {
      assert.ok(!statusSelect.props.disabled);
      statusSelect.props.onChange({ target: { value: "live" } });
      assert.equal(state[0].drafts["events:new"].data.status, "live");
      assert.equal(state[0].drafts["events:new"].data.statusManual, true);
      cursor = 0;
      let eventEditor = Admin({ owner: true, preview: true, route: { section, mode: "new" } });
      all(eventEditor, (node) => node.props.id === "event-editor-tab-stages")[0].props.onClick();
      cursor = 0;
      eventEditor = Admin({ owner: true, preview: true, route: { section, mode: "new" } });
      const stages = all(eventEditor, (node) => node.type === EventStagesEditor)[0];
      stages.props.onChange({ ...stages.props.data, currentStage: "registration" });
      assert.equal(state[0].drafts["events:new"].data.status, "registration");
      assert.equal(state[0].drafts["events:new"].data.statusManual, false);
    }
  }
  state = [];
  const socialActionRef = { current: null };
  const socialEditorProps = {
    owner: true,
    preview: true,
    embeddedSocials: true,
    actionsRef: socialActionRef,
    route: { section: "settings", mode: "list" },
  };
  cursor = 0;
  let socialEditor = Admin(socialEditorProps);
  all(socialEditor, (node) => node.type === "input")[0].props.onChange({
    target: { value: "https://discord.gg/new-link" },
  });
  cursor = 0;
  socialEditor = Admin(socialEditorProps);
  const socialNavigationCount = adminHistory.length;
  await socialActionRef.current.save(undefined, false);
  assert.equal(
    state[0].savedRecords.filter((row) => row.kind === "settings" && !row.visible).length,
    5,
  );
  assert.ok(state[0].drafts["settings:-100"], "Hiding keeps pending link edits");
  assert.ok(!state[0].savedRecords.some((row) => row.data.name === "Contact"));
  cursor = 0;
  Admin(socialEditorProps);
  await socialActionRef.current.save(undefined, true);
  assert.equal(state[0].savedRecords.filter((row) => row.visible).length, 5);
  assert.equal(
    state[0].savedRecords.find((row) => row.data.name === "Discord").data.url,
    "https://discord.gg/new-link",
  );
  assert.equal(adminHistory.length, socialNavigationCount);
  state = [];
  cursor = 0;
  const advertisingProps = {
    role: "owner",
    preview: true,
    route: { section: "advertising", mode: "new" },
  };
  let socialAdvertising = Advertising(advertisingProps);
  all(socialAdvertising, (node) => node.props.id === "advertising-tab-socials")[0].props.onClick();
  for (const publication of [false, true]) {
    cursor = 0;
    socialAdvertising = Advertising(advertisingProps);
    const toggle = all(
      socialAdvertising,
      (node) => node.props.className === "cms-primary cms-publication-toggle",
    )[0];
    assert.equal(toggle.props["data-published"], !publication);
    const socialProps = all(
      socialAdvertising,
      (node) => node.type === Admin && node.props.embeddedSocials,
    )[0].props;
    let requested;
    socialProps.actionsRef.current = {
      busy: false,
      save: async (_workspace, value) => {
        requested = value;
        socialProps.onSocialRecordsChange(
          load("app/lib/cms/social-defaults.ts").socialDefaults.map((row) => ({
            ...row,
            visible: value,
          })),
        );
        return { ok: true };
      },
    };
    toggle.props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(
      requested,
      publication,
      "Social publication works independently of slider actions",
    );
  }
  assert.equal(adminHistory.length, socialNavigationCount);
  winnersValue = JSON.stringify({ visible: true, data: {} });
  winnersTree = renderWinners();
  assert.equal(
    all(
      winnersTree,
      (node) => node.props.className === "cms-achievement-editor-card cms-field-wide",
    ).length,
    1,
  );
  all(winnersTree, (node) => node.type === "input")[0].props.onChange({
    target: { value: "Champion team" },
  });
  assert.equal(JSON.parse(winnersValue).data.tournamentUk, "Test Cup");
  assert.equal(
    all(winnersTree, (node) => node.type === achievementEditor.AchievementRosterEditor).length,
    1,
  );
  console.log(
    "PASS: members show an empty state without demo users, distinguish empty searches and render real registered users.",
  );
  authIdentity = { email: "admin@example.com", role: "admin" };
  previousNews = {
    id: 1,
    slug: "old-news",
    publishedAt: new Date("2026-10-01T10:00:00Z"),
    sourceUrl: "https://news.example/original",
    sourceName: "Original source",
  };
  const newsData = { titleUk: "Backdated news", bodyUk: "Body", imageUrl: "/assets/test.jpg" };
  assert.equal(
    (await api.POST(request("news", { ...newsData, publicationDate: "2020-02-29" }, true, 1)))
      .status,
    200,
  );
  assert.equal(writes.at(-1).values.publishedAt.toISOString(), "2020-02-29T00:00:00.000Z");
  assert.equal(Object.hasOwn(writes.at(-1).values, "publicationDate"), false);
  assert.equal(
    writes.at(-1).values.sourceUrl,
    previousNews.sourceUrl,
    "Editing an existing article preserves attribution",
  );
  assert.equal(
    (
      await api.POST(
        request(
          "news",
          {
            ...newsData,
            sourceUrl: "https://news.example/imported",
            sourceName: "Imported source",
          },
          true,
          1,
        ),
      )
    ).status,
    200,
  );
  assert.equal(writes.at(-1).values.sourceUrl, "https://news.example/imported");
  assert.equal(writes.at(-1).values.sourceName, "Imported source");
  for (const publicationDate of ["2025-02-29", "2020-13-01", "yesterday"])
    assert.equal(
      (await api.POST(request("news", { ...newsData, publicationDate }, true, 1))).status,
      400,
    );
  const beforeCurrent = Date.now();
  assert.equal(
    (await api.POST(request("news", { ...newsData, publicationDate: "" }, true, 1))).status,
    200,
  );
  assert.ok(writes.at(-1).values.publishedAt.getTime() >= beforeCurrent);
  assert.ok(writes.at(-1).values.publishedAt.getTime() <= Date.now());
  const { newsPublicationDay, newsPublicationTimestamp } = load("app/lib/cms/content-model.ts");
  const original = new Date("2026-10-01T22:30:00Z");
  assert.equal(newsPublicationDay(original), "2026-10-02");
  assert.equal(newsPublicationTimestamp("2026-10-02", original, true), original);
  assert.equal(newsPublicationTimestamp("", null, false), null);
  assert.equal(newsPublicationTimestamp(undefined, original, true), original);
  console.log(
    "PASS: manual news publication date, current-date default, leap-day validation, Kyiv dates and unchanged publication time.",
  );
  // The real multipart parser must accept a video near the advertised 50 MiB limit.
  authIdentity = { email: "admin@example.com", role: "admin" };
  const largeVideo = Buffer.alloc(49 * 1024 * 1024);
  testEnvironment.PUBLIC_SITE_URL = publicOrigin;
  largeVideo.write("ftyp", 4);
  largeVideo.write("isom", 8);
  const largeUpload = await mediaApi.POST(videoRequest(largeVideo, "video/mp4"));
  assert.equal(largeUpload.status, 200);
  assert.equal(mediaWrites.at(-1).size, largeVideo.byteLength);
  const binaryRequest = (bytes, headers = {}) =>
    new Request("http://app:3000/api/admin/media", {
      method: "POST",
      headers: {
        Origin: publicOrigin,
        "Content-Type": "video/mp4",
        "X-Upload-Purpose": "news-block",
        ...headers,
      },
      body: bytes,
    });
  const binaryUpload = await mediaApi.POST(binaryRequest(largeVideo));
  assert.equal(binaryUpload.status, 200);
  assert.equal(binaryUpload.headers.get("Cache-Control"), "private, no-store");
  const binaryUrl = (await binaryUpload.json()).url;
  assert.deepEqual(
    mediaFiles.get(path.join("/test", "data", "uploads", "content", binaryUrl.split("/").at(-1))),
    largeVideo,
  );
  const writtenBefore = mediaWrites.length;
  assert.equal(
    (
      await mediaApi.POST(
        binaryRequest(largeVideo, { "Content-Length": String(largeVideo.length + 1) }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await mediaApi.POST(binaryRequest(largeVideo, { "Content-Length": String(51 * 1024 * 1024) })))
      .status,
    413,
  );
  assert.equal(
    (await mediaApi.POST(binaryRequest(largeVideo, { "X-Upload-Purpose": "social" }))).status,
    400,
  );
  uploadBlocked = true;
  assert.equal((await mediaApi.POST(binaryRequest(largeVideo))).status, 429);
  uploadBlocked = false;
  assert.equal(mediaWrites.length, writtenBefore, "Rejected binary uploads must not write files");
  assert.ok(
    [...mediaFiles.keys()].every((filename) => !filename.endsWith(".part")),
    "No temporary file remains after storage",
  );
  failMediaRename = true;
  assert.equal((await mediaApi.POST(binaryRequest(largeVideo))).status, 500);
  failMediaRename = false;
  assert.ok(
    [...mediaFiles.keys()].every((filename) => !filename.endsWith(".part")),
    "Failed storage removes the temporary file",
  );
  console.log("PASS: full 49 MiB video reaches media storage without truncation.");
  {
    const Registration = load("app/events/event-registration-client.tsx").default;
    const { RegistrationFields } = load("app/events/registration-fields.tsx");
    const { TeamPanels } = load("app/profile/team-panels.tsx");
    interfaceLanguage = "uk";
    const roster = Array.from({ length: 5 }, (_, index) => ({
      firstName: "Anna",
      nickname: `Player${index}`,
      lastName: "Maria",
      email: `player${index}@example.test`,
      discord: `player${index}`,
      telegram: `@player${index}`,
      photoUrl: "",
    }));
    const record = {
      id: 23,
      kind: "events",
      data: {
        name: "Cup",
        eventType: "tournament",
        discipline: "dota2",
        status: "registration",
        dateMode: "soon",
      },
    };
    const selector = load("app/events/team-selector.tsx");
    const { RegistrationChecklist } = load("app/events/registration-checklist.tsx");
    const readyTeam = {
      id: 9,
      name: "Team Alpha",
      logoUrl: "/logo.png",
      captain: true,
      ready: true,
      roster,
      members: roster.map((player, slot) => ({
        id: slot + 1,
        captain: slot === 0,
        slot,
        nickname: player.nickname,
        photoUrl: "",
        status: "accepted",
        verified: true,
      })),
      entries: [
        {
          id: 4,
          eventKey: 23,
          status: "pending",
          ready: true,
          rulesCurrent: true,
          members: roster.map((player, slot) => ({
            memberId: slot + 1,
            slot,
            nickname: player.nickname,
            status: "accepted",
          })),
        },
      ],
    };
    state = [
      {
        solo: [],
        teams: [],
        mine: null,
        viewer: { email: roster[0].email, nickname: roster[0].nickname },
      },
      [readyTeam],
      9,
      "Team Alpha",
      roster,
      true,
      false,
      0,
      "",
      false,
      Date.now(),
    ];
    const renderRegistration = () => {
      cursor = 0;
      return Registration({ id: 23, initialRecord: record });
    };
    let registrationTree = renderRegistration();
    assert.equal(
      all(registrationTree, (node) => node.type === RegistrationFields).length,
      0,
      "Tournament form selects a saved team instead of editing players",
    );
    assert.equal(all(registrationTree, (node) => node.type === selector.TeamSelector).length, 1);
    const checklistWithoutTeam = RegistrationChecklist({ eventId: 23, accepted: false, en: true });
    assert.equal(all(checklistWithoutTeam, (node) => node.type === "li").length, 5);
    assert.equal(
      all(checklistWithoutTeam, (node) => node.props["data-complete"] === true).length,
      0,
    );
    const checklistBeforeCaptain = RegistrationChecklist({
      team: readyTeam,
      eventId: 23,
      accepted: false,
      en: true,
    });
    assert.equal(
      all(checklistBeforeCaptain, (node) => node.props["data-complete"] === true).length,
      4,
    );
    const completeChecklist = RegistrationChecklist({
      team: readyTeam,
      eventId: 23,
      accepted: true,
      en: true,
    });
    assert.equal(all(completeChecklist, (node) => node.props["data-complete"] === true).length, 5);
    const submissions = [];
    testFetch = async (_url, options) => {
      submissions.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ ok: true, status: "confirmed" }) };
    };
    const submitRegistration = all(registrationTree, (node) => node.type === "form")[0].props
      .onSubmit;
    await Promise.all([
      submitRegistration({ preventDefault() {} }),
      submitRegistration({ preventDefault() {} }),
    ]);
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].sourceTeamId, 9);
    assert.equal(submissions[0].players, undefined, "The server loads the authoritative roster");
    assert.equal(selector.teamUnavailableReason(readyTeam, 23, true), "");
    assert.ok(
      selector
        .teamUnavailableReason(
          {
            ...readyTeam,
            members: readyTeam.members.map((row, index) =>
              index === 1 ? { ...row, verified: false } : row,
            ),
          },
          23,
          true,
        )
        .includes("verify"),
    );
    assert.ok(
      selector.teamUnavailableReason({ ...readyTeam, entries: [] }, 23, true).includes("Send"),
    );
    const { TeamEditor } = load("app/profile/team-editor.tsx");
    state = ["New team", "/logo.png", 0, [roster[1].email, "", "", "", "", ""], ""];
    const teamSaves = [];
    const renderTeamEditor = () => {
      cursor = 0;
      return TeamEditor({
        data: { viewer: roster[0] },
        en: true,
        busy: false,
        onSave: async (body) => {
          teamSaves.push(body);
          return true;
        },
        onInvite: async () => ({ ok: true, id: 701 }),
        onCancel() {},
      });
    };
    let editorTree = renderTeamEditor();
    assert.equal(
      all(editorTree, (node) => node.type === RegistrationFields).length,
      0,
      "Captain cannot edit another player's personal data",
    );
    assert.equal(
      all(editorTree, (node) => node.type === "input" && node.props.type === "email").length,
      0,
    );
    await all(editorTree, (node) => node.type === "form")[0].props.onSubmit({
      preventDefault() {},
      currentTarget: { querySelector: () => null },
    });
    assert.equal(teamSaves[0].action, "save");
    assert.equal(teamSaves[0].players, undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(teamSaves[0].invitations)), [
      { email: roster[1].email, slot: 1 },
    ]);
    let focused = false,
      reported = false;
    await all(editorTree, (node) => node.type === "form")[0].props.onSubmit({
      preventDefault() {},
      currentTarget: {
        querySelector: () => ({
          focus() {
            focused = true;
          },
          reportValidity() {
            reported = true;
          },
        }),
      },
    });
    assert.equal(teamSaves.length, 1);
    assert.ok(focused && reported);
    assert.ok(all(renderTeamEditor(), (node) => node.props.role === "alert").length);
    const { TeamRosterRow } = load("app/profile/team-roster-row.tsx");
    const { TeamInviteDialog } = load("app/profile/team-invite-dialog.tsx");
    const rosterCards = all(renderTeamEditor(), (node) => node.type === TeamRosterRow);
    assert.equal(rosterCards.length, 7);
    assert.equal(rosterCards[0].props.player.nickname, roster[0].nickname);
    assert.equal(rosterCards[0].props.role, "captain");
    rosterCards[2].props.onInvite();
    let inviteDialog = all(renderTeamEditor(), (node) => node.type === TeamInviteDialog)[0];
    assert.ok(inviteDialog);
    assert.equal(
      (await inviteDialog.props.onInvite(roster[1].email)).ok,
      false,
      "Duplicate recipients are rejected before sending",
    );
    assert.equal((await inviteDialog.props.onInvite("new-player@example.test")).ok, true);
    inviteDialog.props.onClose();
    await all(renderTeamEditor(), (node) => node.type === "form")[0].props.onSubmit({
      preventDefault() {},
      currentTarget: { querySelector: () => null },
    });
    assert.equal(teamSaves.at(-1).id, 701, "Saving after invitation updates the same draft team");
    state = [false];
    cursor = 0;
    const noTeams = selector.TeamSelector({ teams: [], eventId: 23, en: true, onChange() {} });
    assert.ok(text(noTeams).includes("Create a team"));
    assert.ok(all(noTeams, (node) => node.props.href === "/profile?tab=teams").length);
    state = [false];
    cursor = 0;
    const incomplete = selector.TeamSelector({
      teams: [{ ...readyTeam, members: readyTeam.members.slice(0, 2) }],
      eventId: 23,
      en: true,
      onChange() {},
    });
    assert.ok(text(incomplete).includes("Full team: 5 starting players"));
    const confirmedRow = TeamRosterRow({
      player: roster[1],
      role: "player",
      status: "accepted",
      verified: true,
      en: true,
      onTransfer() {},
    });
    assert.ok(text(confirmedRow).includes("Anna"));
    assert.ok(text(confirmedRow).includes("Player1"));
    assert.ok(all(confirmedRow, (node) => node.props["aria-label"] === "Email verified").length);
    assert.ok(
      all(confirmedRow, (node) => node.type === "button" && text(node) === "Make captain").length,
    );
    let captainTransfers = 0;
    for (const status of ["empty", "pending", "accepted"]) {
      const row = TeamRosterRow({
        player: {},
        role: "player",
        status,
        verified: false,
        en: true,
        onInvite() {},
        onTransfer() {
          captainTransfers++;
        },
      });
      const transfer = all(
        row,
        (node) => node.type === "button" && text(node) === "Make captain",
      )[0];
      assert.equal(transfer.props.disabled, true);
      await transfer.props.onClick();
    }
    assert.equal(captainTransfers, 0, "Only joined players with verified email can become captain");
    const joinedControls = TeamRosterRow({
      player: roster[1],
      role: "player",
      status: "accepted",
      verified: true,
      en: true,
      onRemove() {},
      onTransfer() {
        captainTransfers++;
      },
    });
    const joinedButtons = all(joinedControls, (node) => node.type === "button");
    assert.deepEqual(
      joinedButtons.map((node) => text(node)),
      ["Kick player", "Make captain"],
    );
    assert.equal(joinedButtons[1].props.disabled, false);
    await joinedButtons[1].props.onClick();
    assert.equal(captainTransfers, 1);
    const pendingRow = TeamRosterRow({
      player: { email: roster[1].email },
      role: "reserve",
      status: "pending",
      en: true,
      onInvite() {},
    });
    assert.equal(
      all(pendingRow, (node) => node.props.className?.includes("team-account-badge")).length,
      0,
    );
    assert.equal(
      all(pendingRow, (node) => node.type === "button" && text(node) === "Make captain").length,
      0,
      "Pending players cannot become captain",
    );
    state = [
      "Team Alpha",
      "/logo.png",
      0,
      [...roster.slice(1).map((player) => player.email), "", ""],
      "",
      false,
      9,
      null,
    ];
    cursor = 0;
    const transferred = [],
      closed = [],
      leftTeams = [],
      deletedTeamIds = [],
      removedMemberIds = [];
    let removalAllowed = false;
    const existingEditor = TeamEditor({
      data: { viewer: roster[0], teams: [readyTeam] },
      team: readyTeam,
      en: true,
      busy: false,
      onSave: async () => true,
      onRemoveMember: async (memberId, teamId) => {
        removedMemberIds.push([memberId, teamId]);
        return removalAllowed;
      },
      onLeave: async (teamId) => {
        leftTeams.push(teamId);
        return true;
      },
      onDelete: async (teamId) => {
        deletedTeamIds.push(teamId);
        return true;
      },
      onTransfer: async (memberId, teamId) => {
        transferred.push([memberId, teamId]);
        return true;
      },
      onCancel: () => closed.push(true),
    });
    const { RosterSection } = load("app/profile/roster-section.tsx");
    const lineupSections = all(existingEditor, (node) => node.type === RosterSection);
    assert.equal(lineupSections.length, 2);
    assert.equal(lineupSections[0].props.defaultOpen, true);
    assert.equal(lineupSections[1].props.defaultOpen, undefined);
    assert.equal(all(lineupSections[0], (node) => node.type === TeamRosterRow).length, 5);
    assert.equal(all(lineupSections[1], (node) => node.type === TeamRosterRow).length, 2);
    const memberRows = all(existingEditor, (node) => node.type === TeamRosterRow);
    const beforeRemoval = state[3][1];
    await memberRows[2].props.onRemove();
    assert.equal(state[3][1], beforeRemoval, "Failed removal keeps the player in the editor");
    removalAllowed = true;
    await memberRows[2].props.onRemove();
    assert.equal(state[3][1], "", "Confirmed removal clears the slot only after persistence");
    assert.deepEqual(removedMemberIds, [
      [3, 9],
      [3, 9],
    ]);
    assert.equal(memberRows[1].props.status, "accepted");
    assert.equal(typeof memberRows[1].props.onTransfer, "function");
    await memberRows[1].props.onTransfer();
    assert.deepEqual(transferred, [[2, 9]]);
    assert.equal(closed.length, 1, "The editor closes once captain permissions are transferred");
    const footer = all(
      existingEditor,
      (node) => node.props.className === "profile-details-actions team-editor-actions",
    )[0];
    const footerButtons = all(footer, (node) => node.type === "button");
    assert.deepEqual(
      footerButtons.map((node) => text(node)),
      ["Leave", "Delete", "Cancel", "Save"],
    );
    assert.ok(
      footerButtons
        .slice(0, 2)
        .every((node) => node.props.className.includes("team-editor-secondary")),
    );
    await footerButtons[0].props.onClick();
    assert.deepEqual(leftTeams, [9]);
    await footerButtons[1].props.onClick();
    assert.deepEqual(deletedTeamIds, [9]);
    cursor = 0;
    const nonCaptainEditor = TeamEditor({
      data: { viewer: roster[0], teams: [{ ...readyTeam, captain: false }] },
      team: { ...readyTeam, captain: false },
      en: true,
      busy: false,
      onSave: async () => true,
      onDelete: async () => true,
      onCancel() {},
    });
    assert.equal(
      all(nonCaptainEditor, (node) => node.type === "button" && text(node) === "Delete").length,
      0,
    );

    const { TeamSummaryCard } = load("app/profile/team-summary-card.tsx");
    const opened = [],
      deleted = [],
      left = [];
    const summary = TeamSummaryCard({
      team: readyTeam,
      en: true,
      busy: false,
      onOpen: () => opened.push(true),
      onDelete: () => deleted.push(true),
      onLeave: () => left.push(true),
    });
    assert.ok(text(summary).includes("Full roster"));
    all(summary, (node) => node.props.className === "profile-team-summary-edit")[0].props.onClick();
    all(
      summary,
      (node) => node.props.className === "profile-team-summary-delete",
    )[0].props.onClick();
    assert.equal(opened.length, 1);
    assert.equal(deleted.length, 1);
    const memberSummary = TeamSummaryCard({
      team: { ...readyTeam, captain: false, ready: false },
      en: true,
      busy: false,
      onOpen() {},
      onDelete: () => deleted.push(true),
      onLeave: () => left.push(true),
    });
    assert.ok(text(memberSummary).includes("Forming a team"));
    const leaveButton = all(
      memberSummary,
      (node) => node.props.className === "profile-team-summary-delete",
    )[0];
    assert.equal(text(leaveButton), "Leave");
    leaveButton.props.onClick();
    assert.equal(left.length, 1, "A member can leave from the summary card");
    assert.equal(deleted.length, 1, "Leaving must not call the captain's delete action");
    const listData = {
      viewer: roster[0],
      teams: Array.from({ length: 4 }, (_, index) => ({ ...readyTeam, id: 9 + index })),
      requests: [],
      events: [],
      commitments: [],
      membershipCount: 4,
    };
    state = [listData, "", false, null, {}, 0, {}];
    cursor = 0;
    const compactTeams = TeamPanels({ tab: "teams", en: true, onPending() {} });
    const summaries = all(compactTeams, (node) => node.type === TeamSummaryCard);
    assert.equal(summaries.length, 4);
    assert.equal(all(compactTeams, (node) => node.type === TeamEditor).length, 0);
    assert.equal(
      all(compactTeams, (node) => node.type === selector.TeamPlayerCards).length,
      0,
      "The team list contains compact summaries only",
    );
    summaries[0].props.onOpen();
    cursor = 0;
    const openTeam = TeamPanels({ tab: "teams", en: true, onPending() {} });
    const openEditor = all(openTeam, (node) => node.type === TeamEditor)[0];
    assert.ok(openEditor, "Edit opens the matching team editor");
    assert.ok(!text(openEditor.props.children).includes("Send tournament invitations"));
    assert.equal(all(openEditor.props.children, (node) => node.type === "select").length, 0);
    assert.ok(
      all(openEditor.props.children, (node) => node.props.href === "/events/23/register").length,
      "Tournament registration remains available inside editing",
    );
    state = [{ ...listData, teams: [{ ...readyTeam, captain: false }] }, "", false, 9, {}, 0, {}];
    cursor = 0;
    const readonlyTeam = TeamPanels({ tab: "teams", en: true, onPending() {} });
    assert.equal(
      all(readonlyTeam, (node) => node.type === TeamEditor).length,
      0,
      "Non-captains cannot open an editing form",
    );
    assert.equal(all(readonlyTeam, (node) => node.type === selector.TeamPlayerCards).length, 1);
    const selectedTeams = [];
    state = [true];
    cursor = 0;
    const selectorTree = selector.TeamSelector({
      teams: [
        readyTeam,
        { ...readyTeam, id: 10, entries: [] },
        { ...readyTeam, id: 11, members: readyTeam.members.slice(0, 4) },
      ],
      eventId: 23,
      en: true,
      onChange: (team) => selectedTeams.push(team.id),
    });
    const options = all(
      selectorTree,
      (node) => node.type === "button" && node.props["aria-disabled"] !== undefined,
    );
    assert.equal(options.length, 3);
    options[1].props.onClick();
    assert.deepEqual(
      selectedTeams,
      [10],
      "A complete verified team can be selected before gathering",
    );
    assert.equal(options[1].props.title, "");
    options[2].props.onClick();
    assert.deepEqual(selectedTeams, [10], "Incomplete teams remain visible but cannot be selected");
    options[0].props.onClick();
    assert.deepEqual(selectedTeams, [10, 9]);
    state = [];
    cursor = 0;
    const fields = RegistrationFields({
      player: roster[0],
      onChange() {},
      emailLocked: true,
      en: false,
      onBusy() {},
    });
    assert.deepEqual(
      all(fields, (node) => node.type === "input").map((node) => node.props.value),
      ["Anna", "Player0", "Maria", "player0@example.test", "player0", "@player0"],
    );
    assert.ok(all(fields, (node) => node.type === "input").every((node) => node.props.required));
    assert.ok(!text(fields).includes("Підтверджена пошта вашого акаунта."));
    const { RegistrationImage } = load("app/events/registration-fields.tsx");
    const { ImageCropper } = load("app/admin/image-crop.tsx");
    state = [];
    const imageChanges = [],
      imageBusy = [],
      imageUploads = [];
    const renderRegistrationImage = () => {
      cursor = 0;
      return RegistrationImage({
        label: "Лого команди",
        value: "",
        preset: "logo",
        en: false,
        onChange: (value) => imageChanges.push(value),
        onBusy: (value) => imageBusy.push(value),
      });
    };
    let imageTree = renderRegistrationImage();
    assert.equal(
      all(imageTree, (node) => node.props.className === "registration-image-frame")[0].props.style
        .aspectRatio,
      "600/600",
    );
    const chooseImage = all(
      imageTree,
      (node) => node.type === "input" && node.props.type === "file",
    )[0].props.onChange;
    chooseImage({ target: { files: [{ size: 10 * 1024 * 1024 + 1 }], value: "" } });
    assert.ok(text(renderRegistrationImage()).includes("Максимальний розмір"));
    testFetch = async (url, options) => {
      imageUploads.push({ url, options });
      return { ok: true, json: async () => ({ url: "/api/media/cropped-logo.png" }) };
    };
    chooseImage({
      target: { files: [new File(["test"], "logo.png", { type: "image/png" })], value: "" },
    });
    await new Promise((resolve) => setImmediate(resolve));
    imageTree = renderRegistrationImage();
    const cropDialog = all(imageTree, (node) => node.type === ImageCropper)[0];
    assert.ok(cropDialog, "The same cropper as the admin editor opens before upload");
    assert.equal(imageUploads.length, 0);
    await cropDialog.props.onApply(new File(["cropped"], "logo.png", { type: "image/png" }));
    cropDialog.props.onClose();
    assert.equal(imageUploads[0].url, "/api/profile/team-media");
    assert.deepEqual(imageChanges, ["/api/media/cropped-logo.png"]);
    assert.equal(
      imageBusy.reduce((sum, value) => sum + value, 0),
      0,
    );
    state = [];
    cursor = 0;
    const optionalFields = RegistrationFields({
      player: {
        firstName: "",
        nickname: "",
        lastName: "",
        email: "",
        discord: "",
        telegram: "",
        photoUrl: "",
      },
      required: false,
      en: false,
      onChange() {},
      onBusy() {},
    });
    assert.ok(
      all(optionalFields, (node) => node.type === "input").every((node) => !node.props.required),
    );
    const invitation = {
      id: 123,
      teamName: "Team Alpha",
      eventKey: 23,
      eventName: "Cup",
      player: roster[1],
      status: "pending",
      kind: "event",
      open: true,
      canAccept: true,
      blockedTeam: "",
      rules: { rulesHash: "test", conditionsUk: "Requirements", regulationsUk: "Regulations" },
    };
    state = [
      { viewer: { ...roster[0], emailVerified: true }, teams: [], requests: [invitation] },
      "",
      false,
      null,
      {},
      0,
    ];
    const renderRequests = () => {
      cursor = 0;
      return TeamPanels({ tab: "requests", en: false, onPending() {} });
    };
    const requestTree = renderRequests();
    const { RequestCard } = load("app/profile/request-card.tsx");
    const requestProps = all(requestTree, (node) => node.type === RequestCard)[0].props;
    state = [];
    cursor = 0;
    let card = RequestCard({ ...requestProps, en: true });
    assert.equal(
      all(card, (node) => node.type === "input").length,
      0,
      "Consent is not shown inline",
    );
    const acceptRequest = all(card, (node) => node.type === "button" && text(node) === "Accept")[0];
    assert.equal(
      acceptRequest.props.disabled,
      false,
      "Accept opens the consent dialog before checking consent",
    );
    acceptRequest.props.onClick();
    cursor = 0;
    card = RequestCard({ ...requestProps, en: true });
    assert.equal(
      all(
        card,
        (node) => typeof node.type === "function" && node.type.name === "RequestConsentDialog",
      ).length,
      1,
    );
    state = [];
    cursor = 0;
    const blockedCard = RequestCard({
      ...requestProps,
      request: { ...invitation, canAccept: false, blockedTeam: "Other team" },
      en: true,
    });
    assert.equal(
      all(blockedCard, (node) => node.type === "button" && text(node) === "Accept")[0].props
        .disabled,
      true,
    );
    assert.ok(text(blockedCard).includes("Other team"));
    const { TournamentConsent } = load("app/profile/tournament-consent.tsx");
    const proof = [];
    const consentTree = TournamentConsent({
      rules: invitation.rules,
      en: true,
      accepted: false,
      locked: false,
      onAccepted: (value) => proof.push(["rules", value]),
      onLocked: (value) => proof.push(["lock", value]),
    });
    all(consentTree, (node) => node.type === "input")[0].props.onChange({
      target: { checked: true },
    });
    assert.deepEqual(
      proof,
      [
        ["rules", true],
        ["lock", true],
      ],
      "The regulations checkbox includes the team commitment",
    );
    state = [];
    const renderPreviewTeams = () => {
      cursor = 0;
      return TeamPanels({
        tab: "teams",
        en: false,
        preview: true,
        viewer: roster[0],
        onPending() {},
      });
    };
    let previewTree = renderPreviewTeams();
    const createTeamButton = all(
      previewTree,
      (node) => node.type === "button" && node.props.className === "account-primary",
    )[0];
    assert.equal(
      createTeamButton.props.disabled,
      false,
      "Creating the first team must be available in preview",
    );
    createTeamButton.props.onClick();
    previewTree = renderPreviewTeams();
    const previewEditor = all(previewTree, (node) => node.type === TeamEditor)[0];
    assert.ok(previewEditor, "The create action must open the editor");
    let previewNetwork = 0;
    testFetch = async () => {
      previewNetwork++;
      throw new Error("Preview must not call authenticated write endpoints");
    };
    const localLogo = await previewEditor.props.previewUpload(
      new File(["cropped"], "logo.png", { type: "image/png" }),
    );
    assert.equal(
      await previewEditor.props.onSave({
        action: "save",
        teamName: "Local team",
        logoUrl: localLogo,
        invitations: roster
          .slice(1)
          .map((player, index) => ({ email: player.email, slot: index + 1 })),
      }),
      true,
    );
    assert.equal(state[0].teams.length, 1);
    assert.equal(state[0].teams[0].logoUrl, localLogo);
    assert.equal(state[0].requests.length, 0);
    assert.equal(previewNetwork, 0, "Preview teams and media remain local");
    URL.revokeObjectURL(localLogo);
    state = [null, "", false, null, {}, 0];
    cursor = 0;
    const loadingTeams = TeamPanels({ tab: "teams", en: false, viewer: roster[0], onPending() {} });
    assert.equal(
      all(
        loadingTeams,
        (node) => node.type === "button" && node.props.className === "account-primary",
      )[0].props.disabled,
      false,
      "A known profile can open the form before the team list finishes loading",
    );
    console.log(
      "PASS: registration fields, team selection, invitation consent and creating the first team in preview without backend writes.",
    );
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
