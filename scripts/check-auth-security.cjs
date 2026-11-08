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
    if (name === "drizzle-orm") return orm;
    if (name === "bcryptjs") return { hash: async (value) => `hashed:${value}` };
    if (name.endsWith("/lib/password")) return { hashPassword: async (value) => `hashed:${value}` };
    if (name.endsWith("/db")) return { getDb: () => db };
    if (name.endsWith("/db/schema")) return schema;
    if (name.endsWith("/lib/auth"))
      return { createSession: async (id) => sessionsCreated.push(id) };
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
    assert.equal(safeReturnPath(unsafe), "/profile");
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
  assert.equal(registration.status, 409);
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
