// Run with: node scripts/check-auth-security.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- Isolated regression tests for server routes. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const tables = {
  users: "users",
  emailVerificationCodes: "verification",
  passwordResetCodes: "reset",
  sessions: "sessions",
};
let rows, sessionsCreated, queue;
const originEnvironment = {};
const matches = (row, condition) => !condition || condition(row);
const column = (key) => ({ key });
const schema = Object.fromEntries(
  Object.entries(tables).map(([name, table]) => [
    name,
    new Proxy({ table }, { get: (target, key) => (key in target ? target[key] : column(key)) }),
  ]),
);
const orm = {
  eq: (field, value) => (row) => row[field.key] === value,
  gt: (field, value) => (row) => row[field.key] > value,
  lt: (field, value) => (row) => row[field.key] < value,
  and:
    (...conditions) =>
    (row) =>
      conditions.every((condition) => condition(row)),
};
const db = {
  select: () => ({
    from: (table) => {
      let condition;
      const query = {
        where: (value) => {
          condition = value;
          return query;
        },
        for: () => query,
        then: (resolve) =>
          Promise.resolve(
            rows[table.table].filter((row) => matches(row, condition)).map((row) => ({ ...row })),
          ).then(resolve),
      };
      return query;
    },
  }),
  update: (table) => ({
    set: (values) => ({
      where: async (condition) => {
        rows[table.table]
          .filter((row) => matches(row, condition))
          .forEach((row) => Object.assign(row, values));
      },
    }),
  }),
  delete: (table) => ({
    where: async (condition) => {
      rows[table.table] = rows[table.table].filter((row) => !matches(row, condition));
    },
  }),
  // Serializes transactions like the row locks used by the real routes.
  transaction: (callback) => {
    const result = queue.then(() => callback(db));
    queue = result.catch(() => {});
    return result;
  },
};
function load(relative, dependencies = {}) {
  const filename = path.resolve(relative),
    testModule = { exports: {} };
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const mockedRequire = (name) => {
    if (name in dependencies) return dependencies[name];
    if (name === "./security-log") return { logSecurityEvent: async () => {} };
    if (name === "./access") return load("app/lib/access.ts");
    if (name.endsWith("/lib/password-policy")) return { assertNewPassword: async () => {} };
    if (name.endsWith("/lib/security-log"))
      return {
        logSecurityEvent: async () => {},
        securityDeniedResponse: async (body, init) => Response.json(body, init),
      };
    if (name.endsWith("/lib/request-body")) return { RequestBodyError: class extends Error {} };
    if (name.endsWith("/lib/auth-request"))
      return { prepareAuthRequest: (request) => request.json() };
    if (name.endsWith("/lib/request-origin")) return load("app/lib/request-origin.ts");
    if (name === "drizzle-orm") return orm;
    if (name === "bcryptjs") return { hash: async (value) => `hashed:${value}` };
    if (name.endsWith("/lib/password")) return { hashPassword: async (value) => `hashed:${value}` };
    if (name.endsWith("/db")) return { getDb: () => db };
    if (name.endsWith("/db/schema")) return schema;
    if (name.endsWith("/lib/auth"))
      return {
        createSession: async (id) => sessionsCreated.push(id),
        deleteCurrentSession: async () => {},
      };
    if (name.endsWith("/lib/email"))
      return {
        emailDevMode: () => false,
        sendVerificationEmail: async () => {},
        sendPasswordResetEmail: async () => {},
      };
    if (name.endsWith("/lib/verification"))
      return {
        verificationCodeMatches: (_id, code, expected) => code === expected,
        passwordResetCodeMatches: (_id, code, expected) => code === expected,
      };
    if (name.endsWith("/lib/auth-validation"))
      return {
        normalizeEmail: (value) => (typeof value === "string" ? value.trim().toLowerCase() : ""),
        validPassword: (value) => typeof value === "string" && value.length >= 10,
      };
    return require(name);
  };
  vm.runInNewContext(compiled, {
    module: testModule,
    exports: testModule.exports,
    require: mockedRequire,
    Response,
    Date,
    URL,
    console,
    process: { env: originEnvironment },
  });
  return testModule.exports;
}
function reset(verified = false) {
  rows = {
    users: [
      { id: 1, email: "user@example.com", emailVerified: verified, passwordHash: "original" },
    ],
    verification: [
      {
        id: 1,
        userId: 1,
        attempts: 0,
        codeHash: "123456",
        expiresAt: new Date(Date.now() + 60000),
      },
    ],
    reset: [
      {
        id: 1,
        userId: 1,
        attempts: 0,
        codeHash: "123456",
        expiresAt: new Date(Date.now() + 60000),
      },
    ],
    sessions: [{ userId: 1 }],
  };
  sessionsCreated = [];
  queue = Promise.resolve();
}
const request = (code, password = "StrongPass123!") =>
  new Request("https://site.test/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://site.test" },
    body: JSON.stringify({ email: "user@example.com", code, password }),
  });
async function main() {
  const { hasValidRequestOrigin } = load("app/lib/request-origin.ts");
  const publicOrigin = "https://amaterasu-esports.pp.ua";
  const proxiedRequest = (origin, extraHeaders = {}) =>
    new Request("http://app:3000/api/auth/register", {
      method: "POST",
      headers: { ...(origin === undefined ? {} : { Origin: origin }), ...extraHeaders },
    });
  originEnvironment.PUBLIC_SITE_URL = publicOrigin;
  assert.equal(hasValidRequestOrigin(proxiedRequest(publicOrigin)), true);
  assert.equal(hasValidRequestOrigin(proxiedRequest("http://amaterasu-esports.pp.ua")), false);
  assert.equal(hasValidRequestOrigin(proxiedRequest("https://foreign.test")), false);
  assert.equal(hasValidRequestOrigin(proxiedRequest(undefined)), false);
  assert.equal(hasValidRequestOrigin(proxiedRequest("null")), false);
  assert.equal(hasValidRequestOrigin(proxiedRequest(publicOrigin + ".foreign.test")), false);
  assert.equal(hasValidRequestOrigin(proxiedRequest(publicOrigin + "/path")), false);
  assert.equal(
    hasValidRequestOrigin(
      proxiedRequest("https://foreign.test", {
        Host: "foreign.test",
        "X-Forwarded-Host": "foreign.test",
        "X-Forwarded-Proto": "https",
        Forwarded: "host=foreign.test;proto=https",
      }),
    ),
    false,
  );
  for (const invalid of [
    "",
    "null",
    "ftp://site.test",
    publicOrigin + "/path",
    publicOrigin + "?x=1",
    publicOrigin + "#x",
    "https://user:pass@site.test",
  ]) {
    originEnvironment.PUBLIC_SITE_URL = invalid;
    assert.equal(hasValidRequestOrigin(proxiedRequest(publicOrigin)), false);
  }
  originEnvironment.PUBLIC_SITE_URL = publicOrigin;
  for (const route of [
    "register",
    "login",
    "logout",
    "verify-email",
    "request-password-reset",
    "reset-password",
  ]) {
    const handler = load(`app/api/auth/${route}/route.ts`).POST;
    for (const origin of [undefined, "null", "https://foreign.test"]) {
      assert.equal((await handler(proxiedRequest(origin))).status, 403, route);
    }
  }
  const logout = load("app/api/auth/logout/route.ts").POST;
  assert.equal((await logout(proxiedRequest(publicOrigin))).status, 200);
  // A valid proxied registration reaches field validation instead of failing Origin.
  const registerBehindProxy = load("app/api/auth/register/route.ts", {
    "../../../lib/auth-validation": {
      normalizeName: () => "",
      profileLimits: { firstName: 30, lastName: 30, nickname: 24 },
      cleanText: () => "",
      normalizeEmail: () => "",
      namePattern: /./,
      isNicknameConflict: () => false,
    },
  }).POST;
  assert.equal(
    (
      await registerBehindProxy(
        new Request("http://app:3000/api/auth/register", {
          method: "POST",
          headers: { Origin: publicOrigin, "Content-Type": "application/json" },
          body: "{}",
        }),
      )
    ).status,
    400,
  );
  delete originEnvironment.PUBLIC_SITE_URL;
  assert.equal(
    hasValidRequestOrigin(
      new Request("http://localhost:3000/api/auth", {
        method: "POST",
        headers: { Origin: "http://localhost:3000" },
      }),
    ),
    true,
  );
  assert.equal(hasValidRequestOrigin(proxiedRequest(publicOrigin)), false);
  console.log(
    "PASS: public HTTPS Origin behind internal HTTP, six auth guards, missing/null/foreign origins, spoofed proxy headers and local development.",
  );

  const verify = load("app/api/auth/verify-email/route.ts").POST;
  reset(true);
  assert.equal(
    (
      await verify(
        new Request("https://site.test/api/auth", {
          method: "POST",
          headers: { Origin: "https://foreign.test" },
        }),
      )
    ).status,
    403,
  );
  assert.deepEqual(sessionsCreated, []);
  assert.equal(
    (await verify(request("000000"))).status,
    400,
    "Verified emails must not bypass code verification",
  );
  assert.deepEqual(sessionsCreated, []);
  reset();
  const verified = await Promise.all([verify(request("123456")), verify(request("123456"))]);
  assert.deepEqual(verified.map((response) => response.status).sort(), [200, 400]);
  assert.deepEqual(sessionsCreated, [1]);
  assert.equal(rows.verification.length, 0);
  reset();
  await Promise.all(Array.from({ length: 8 }, () => verify(request("000000"))));
  assert.equal(
    rows.verification[0].attempts,
    5,
    "Concurrent incorrect codes must not lose attempts",
  );
  assert.equal((await verify(request("123456"))).status, 400);
  assert.deepEqual(sessionsCreated, []);
  reset();
  rows.verification[0].expiresAt = new Date(0);
  assert.equal((await verify(request("123456"))).status, 400);

  const changePassword = load("app/api/auth/reset-password/route.ts").POST;
  reset(true);
  const changed = await Promise.all([
    changePassword(request("123456", "FirstPass123!")),
    changePassword(request("123456", "SecondPass123!")),
  ]);
  assert.deepEqual(changed.map((response) => response.status).sort(), [200, 400]);
  assert.equal(rows.users[0].passwordHash, "hashed:FirstPass123!");
  assert.equal(rows.reset.length, 0);
  assert.equal(rows.sessions.length, 0);
  reset(true);
  await Promise.all(Array.from({ length: 8 }, () => changePassword(request("000000"))));
  assert.equal(rows.reset[0].attempts, 5);
  assert.equal((await changePassword(request("123456"))).status, 400);
  assert.equal(rows.users[0].passwordHash, "original");
  reset(true);
  rows.reset[0].expiresAt = new Date(0);
  assert.equal((await changePassword(request("123456"))).status, 400);

  const { safeReturnPath } = load("app/lib/auth.ts", { "next/headers": {}, "next/navigation": {} });
  for (const unsafe of ["//evil.test", "/\\evil.test", "/\n/evil.test", "https://evil.test"])
    assert.equal(safeReturnPath(unsafe), "/");
  assert.equal(safeReturnPath(undefined), "/");
  assert.equal(safeReturnPath("/profile"), "/profile");
  assert.equal(safeReturnPath("/admin/news?draft=1"), "/admin/news?draft=1");
  // The initial read may be stale if another request verifies the email meanwhile.
  reset(true);
  let codeWrites = 0,
    emailsSent = 0;
  const registrationDb = {
    transaction: (callback) => callback(registrationDb),
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => [{ id: 1, verified: false }] }) }),
    }),
    insert: (table) => ({
      values: (values) => ({
        onConflictDoUpdate: (options) => ({
          returning: async () => {
            if (table === schema.users) {
              assert.equal(
                typeof options.setWhere,
                "function",
                "Upsert must check current verified status",
              );
              if (!options.setWhere(rows.users[0])) return [];
              Object.assign(rows.users[0], values);
              return [{ id: 1 }];
            }
            codeWrites++;
            return [];
          },
        }),
      }),
    }),
  };
  const register = load("app/api/auth/register/route.ts", {
    "../../../../db": { getDb: () => registrationDb },
    "../../../lib/auth-validation": {
      normalizeName: (value) => value,
      cleanText: (value) => value,
      normalizeEmail: (value) => value,
      profileLimits: { firstName: 30, lastName: 30, nickname: 24 },
      namePattern: /./,
      nicknamePattern: /./,
      emailPattern: /@/,
      validPassword: () => true,
      isNicknameConflict: () => false,
    },
    "../../../lib/email": {
      emailDevMode: () => false,
      sendVerificationEmail: async () => {
        emailsSent++;
      },
    },
    "../../../lib/verification": {
      generateVerificationCode: () => "123456",
      hashVerificationCode: () => "hash",
    },
  }).POST;
  const registration = await register(
    new Request("https://site.test/api/auth/register", {
      method: "POST",
      headers: { Origin: "https://site.test", "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Anna",
        lastName: "Maria",
        nickname: "Player",
        email: "user@example.com",
        password: "StrongPass123!",
      }),
    }),
  );
  assert.equal(registration.status, 200);
  assert.equal(rows.users[0].passwordHash, "original");
  assert.equal(codeWrites, 0);
  assert.equal(emailsSent, 0);
  console.log(
    "PASS: verified-account bypass blocked, codes single-use, attempt limits under concurrency, expiry, reset session revocation, safe redirects.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
