/* eslint-disable @typescript-eslint/no-require-imports -- Execute real security code and SQL in isolation. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const ts = require("typescript");
const { createHash } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
let database,
  clock = Date.now(),
  breachMode = "clean";
const env = {
  NODE_ENV: "test",
  AUTH_SECRET: "testing-only-secret-".repeat(3),
  MFA_ENCRYPTION_KEY: "ab".repeat(32),
  OWNER_EMAIL: "admin@example.com",
  PUBLIC_SITE_URL: "https://security.test",
};
const cookieJar = new Map(),
  cache = new Map(),
  cookieOptions = [];
const password = "A unique long test passphrase 4938!";
class TestDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [clock]));
  }
  static now() {
    return clock;
  }
}
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const testModule = { exports: {} };
  cache.set(file, testModule);
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (name) => {
    if (name === "server-only") return {};
    if (name === "next/headers")
      return {
        cookies: async () => ({
          get: (key) => (cookieJar.has(key) ? { value: cookieJar.get(key) } : undefined),
          set: (key, value, options) => {
            cookieJar.set(key, value);
            cookieOptions.push(options);
          },
        }),
      };
    if (name === "next/navigation")
      return {
        redirect: () => {
          throw new Error("redirect");
        },
      };
    if (!name.startsWith(".")) return require(name);
    let target = path.resolve(path.dirname(file), name);
    if (target === path.resolve("db")) return { getDb: () => database };
    if (!path.extname(target)) target += ".ts";
    return load(target);
  };
  vm.runInNewContext(
    source,
    {
      module: testModule,
      exports: testModule.exports,
      require: localRequire,
      process: { env, cwd: () => process.cwd() },
      console: { info: () => {}, error: () => {} },
      Date: TestDate,
      Buffer,
      Request,
      Response,
      Headers,
      URL,
      Uint8Array,
      TextDecoder,
      setTimeout,
      clearTimeout,
      AbortSignal,
      fetch: async (url) => {
        assert.match(String(url), /^https:\/\/api\.pwnedpasswords\.com\/range\/[A-F0-9]{5}$/);
        const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
        if (breachMode === "offline") return new Response("", { status: 503 });
        return new Response(
          breachMode === "breached" ? `${hash.slice(5)}:42\r\n` : `${"0".repeat(35)}:0\r\n`,
        );
      },
    },
    { filename: file },
  );
  return testModule.exports;
}
const request = (body, origin = env.PUBLIC_SITE_URL) =>
  new Request(`${env.PUBLIC_SITE_URL}/api/security`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ password, ...body }),
  });
async function main() {
  const { validateProduction } = await import("./check-production-config.mjs");
  const production = {
    NODE_ENV: "production",
    AUTH_SECRET: "c".repeat(64),
    APP_DB_PASSWORD: "d".repeat(64),
    MFA_ENCRYPTION_KEY: "e".repeat(64),
    AUTH_TRUST_PROXY: "true",
    EVENT_COMMITMENT_KEY: "test-event-only-".repeat(4),
    DATABASE_URL: "postgres://amaterasu_app:password@db/app",
    PUBLIC_SITE_URL: "https://site.test",
    SMTP_HOST: "smtp.test",
    SMTP_FROM: "test@site.test",
    SMTP_USER: "test",
    SMTP_PASSWORD: "test",
  };
  assert.doesNotThrow(() => validateProduction(production));
  for (const patch of [
    { AUTH_TRUST_PROXY: "false" },
    { PUBLIC_SITE_URL: "http://site.test" },
    { MFA_ENCRYPTION_KEY: "bad" },
    { ADMIN_PREVIEW: "true" },
    { AUTH_SECRET: "local-development-secret-".repeat(3) },
  ])
    assert.throws(() => validateProduction({ ...production, ...patch }));
  const client = new PGlite();
  try {
    const { rolePasswordCommand } = await import("./db-role-command.mjs");
    const roleSql = async (strings, ...values) => {
      const statement = strings.reduce(
        (sql, part, index) => sql + (index ? `$${index}` : "") + part,
        "",
      );
      return (await client.query(statement, values)).rows;
    };
    assert.equal(
      await rolePasswordCommand(roleSql, "test_app", "test-only-password", false),
      "CREATE ROLE test_app WITH LOGIN PASSWORD 'test-only-password'",
    );
    assert.equal(
      await rolePasswordCommand(roleSql, "test_app", "test'password", true),
      "ALTER ROLE test_app WITH LOGIN PASSWORD 'test''password'",
    );
    console.log("PASS: PostgreSQL role command parameter types and password quoting.");
    for (const name of fs
      .readdirSync("drizzle-pg")
      .filter((name) => name.endsWith(".sql"))
      .sort())
      for (const statement of fs
        .readFileSync(path.join("drizzle-pg", name), "utf8")
        .split("--> statement-breakpoint"))
        if (statement.trim()) await client.exec(statement);
    database = drizzle(client);
    const execute = database.execute.bind(database);
    database.execute = async (...args) => (await execute(...args)).rows;
    const mfa = load("app/lib/mfa.ts");
    const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    for (const [seconds, expected] of [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
      [20000000000, "65353130"],
    ])
      assert.equal(mfa.totp(rfcSecret, Math.floor(seconds / 30), 8), expected);
    const encrypted = mfa.encryptMfaSecret(rfcSecret, 1);
    assert.equal(mfa.decryptMfaSecret(encrypted, 1), rfcSecret);
    assert.throws(() => mfa.decryptMfaSecret(encrypted, 2));
    assert.throws(() => mfa.decryptMfaSecret(encrypted.slice(0, -4) + "AAAA", 1));
    const policy = load("app/lib/password-policy.ts");
    await policy.assertNewPassword(password);
    await policy.assertNewPassword("Abc1234!");
    await assert.rejects(policy.assertNewPassword("Abc123!"), /8–64/);
    breachMode = "breached";
    await assert.rejects(policy.assertNewPassword(password), /витоках/);
    breachMode = "offline";
    await assert.rejects(policy.assertNewPassword(password));
    breachMode = "clean";
    console.log(
      "PASS: RFC 6238 TOTP vectors, authenticated MFA encryption, user binding and k-anonymous breached-password rejection.",
    );

    const { readRequestBytes, readJsonBody, readMultipartBody } = load("app/lib/request-body.ts");
    const flood = new FormData();
    for (let index = 0; index < 30; index++) flood.append(`field${index}`, "x");
    await assert.rejects(
      readMultipartBody(new Request("https://test", { method: "POST", body: flood }), 65536),
      (error) => error.status === 413,
    );
    await assert.rejects(
      readRequestBytes(
        new Request("https://test", { method: "POST", body: "x".repeat(1000) }),
        100,
      ),
      (e) => e.status === 413,
    );
    const slow = new Request("https://test", {
      method: "POST",
      body: new ReadableStream({ start() {} }),
      duplex: "half",
    });
    await assert.rejects(readRequestBytes(slow, 100, 20), (e) => e.status === 408);
    const multipart = new FormData();
    multipart.set("purpose", "news-block");
    const encoded = new Response(multipart);
    const encodedBytes = new Uint8Array(await encoded.arrayBuffer());
    const delayedMultipart = () =>
      new Request("https://test", {
        method: "POST",
        headers: { "Content-Type": encoded.headers.get("content-type") },
        duplex: "half",
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(encodedBytes.slice(0, 10));
            const timer = setTimeout(() => {
              controller.enqueue(encodedBytes.slice(10));
              controller.close();
            }, 60);
            this.timer = timer;
          },
          cancel() {
            clearTimeout(this.timer);
          },
        }),
      });
    await assert.rejects(
      readMultipartBody(delayedMultipart(), 65536, 20),
      (error) => error.status === 408,
    );
    assert.equal(
      (await readMultipartBody(delayedMultipart(), 65536, 300)).get("purpose"),
      "news-block",
      "A media-specific time budget allows a slower multipart request to finish",
    );
    await assert.rejects(
      readJsonBody(
        new Request("https://test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "null",
        }),
      ),
      (e) => e.status === 400,
    );
    const schema = load("db/schema.ts"),
      auth = load("app/lib/auth.ts");
    const storedPassword = await load("app/lib/password.ts").hashPassword(password);
    const [admin] = await database
      .insert(schema.users)
      .values({
        email: env.OWNER_EMAIL,
        displayName: "Admin",
        passwordHash: storedPassword,
        emailVerified: true,
        role: "admin",
      })
      .returning();
    env.NODE_ENV = "production";
    env.COOKIE_SECURE = "false";
    await auth.createSession(admin.id);
    assert.equal(cookieOptions.at(-1).secure, true);
    env.NODE_ENV = "test";
    assert.equal((await auth.requireAdminSecurity()).status, 428);
    const adminApi = load("app/api/admin/users/route.ts");
    for (const folder of fs.readdirSync("app/api/admin")) {
      const file = `app/api/admin/${folder}/route.ts`;
      if (!fs.existsSync(file)) continue;
      const handlers = load(file);
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"])
        if (typeof handlers[method] === "function")
          assert.equal(
            (
              await handlers[method](
                new Request(`https://security.test/api/admin/${folder}`, { method }),
              )
            ).status,
            428,
            `${folder} ${method} must enforce MFA inside the route`,
          );
    }
    assert.equal(
      (await adminApi.GET(new Request("https://security.test/api/admin/users"))).status,
      428,
    );
    const security = load("app/api/security/route.ts");
    assert.equal(
      (await security.POST(request({ action: "setup" }, "https://evil.test"))).status,
      403,
    );
    const setup = await security.POST(request({ action: "setup" }));
    assert.equal(setup.status, 200);
    const { secret } = await setup.json();
    assert.match(secret, /^[A-Z2-7]{32}$/);
    const enrollment = await security.POST(
      request({ action: "enroll", code: mfa.totp(secret, Math.floor(clock / 30000)) }),
    );
    assert.equal(enrollment.status, 200);
    const recoveryCodes = (await enrollment.json()).recoveryCodes;
    assert.equal(recoveryCodes.length, 10);
    assert.equal(await auth.requireAdminSecurity(), null);
    assert.equal(
      (await adminApi.GET(new Request("https://security.test/api/admin/users"))).status,
      200,
    );
    assert.equal(await auth.requireAdminSecurity(), null);
    assert.equal(
      (
        await security.POST(
          request({ action: "verify", code: mfa.totp(secret, Math.floor(clock / 30000)) }),
        )
      ).status,
      400,
      "TOTP replay must fail",
    );
    assert.equal(
      (await security.POST(request({ action: "verify", code: recoveryCodes[0] }))).status,
      200,
    );
    assert.equal(
      (await security.POST(request({ action: "verify", code: recoveryCodes[0] }))).status,
      400,
      "Recovery codes are single-use",
    );
    const user = await auth.getCurrentUser();
    const profile = load("app/api/profile/route.ts");
    const profileJson = await (await profile.GET()).json();
    assert.equal(
      JSON.stringify(profileJson).includes(user.sessionId),
      false,
      "Session hashes must never reach profile JSON",
    );
    clock += 30000;
    const loginRoute = load("app/api/auth/login/route.ts");
    const loginResponse = await loginRoute.POST(
      new Request(`${env.PUBLIC_SITE_URL}/api/auth/login`, {
        method: "POST",
        headers: { Origin: env.PUBLIC_SITE_URL, "Content-Type": "application/json" },
        body: JSON.stringify({ email: env.OWNER_EMAIL, password }),
      }),
    );
    assert.equal(loginResponse.status, 200);
    assert.equal((await loginResponse.json()).mfaRequired, true);
    assert.equal(
      await auth.getCurrentUser(),
      null,
      "Password alone cannot authenticate an MFA account",
    );
    const pendingUser = await auth.getCurrentUser({ allowPendingMfa: true });
    assert.equal(pendingUser.id, admin.id);
    assert.notEqual(pendingUser.sessionId, user.sessionId, "Login creates a fresh session");
    assert.equal((await profile.GET()).status, 401);
    assert.equal(
      (await adminApi.GET(new Request(`${env.PUBLIC_SITE_URL}/api/admin/users`))).status,
      428,
    );
    const failedCode = await security.POST(
      request({ action: "verify", code: "invalid", password: undefined }),
    );
    assert.equal(failedCode.status, 400);
    assert.match((await failedCode.json()).error, /код/);
    assert.equal(await auth.getCurrentUser(), null);
    const currentCode = mfa.totp(secret, Math.floor(clock / 30000));
    const verifiedCode = await security.POST(
      request({ action: "verify", code: currentCode, password: undefined }),
    );
    assert.equal(
      verifiedCode.status,
      200,
      "MFA login accepts the code without asking for the password again",
    );
    const verifiedUser = await auth.getCurrentUser();
    assert.ok(auth.hasAdminMfa(verifiedUser));
    assert.notEqual(verifiedUser.sessionId, pendingUser.sessionId);
    assert.equal((await profile.GET()).status, 200);
    assert.equal(
      (await adminApi.GET(new Request(`${env.PUBLIC_SITE_URL}/api/admin/users`))).status,
      200,
      "Fresh navigation after MFA does not return to the challenge",
    );
    assert.equal(
      (await security.POST(request({ action: "verify", code: currentCode, password: undefined })))
        .status,
      400,
      "Passwordless verification still rejects TOTP replay",
    );
    console.log(
      "PASS: password → pending session → code-only MFA → authenticated profile/admin access; invalid/replayed codes stay blocked.",
    );
    clock += 6 * 60000;
    assert.equal(await auth.requireAdminSecurity(), null);
    assert.equal(
      (await adminApi.PATCH(request({ email: "other@example.com", role: "admin" }))).status,
      404,
      "Role management does not introduce a separate MFA timer",
    );
    clock += 29 * 24 * 60 * 60000;
    assert.equal(
      await auth.requireAdminSecurity(),
      null,
      "Inactivity does not expire an admin session or MFA before 30 days",
    );
    const oldToken = cookieJar.get("amaterasu_session");
    const logout = load("app/api/auth/logout/route.ts");
    assert.equal((await logout.POST(request({}))).status, 200);
    assert.equal(await auth.getCurrentUser(), null);
    cookieJar.set("amaterasu_session", oldToken);
    assert.equal(
      await auth.getCurrentUser(),
      null,
      "Logout revokes the database session, including a copied cookie",
    );
    const sessionStart = clock;
    await auth.createSession(admin.id);
    assert.equal((await auth.requireAdminSecurity()).status, 428, "A new login requires MFA again");
    assert.equal(
      (
        await security.POST(
          request({
            action: "verify",
            code: mfa.totp(secret, Math.floor(clock / 30000)),
            password: undefined,
          }),
        )
      ).status,
      200,
    );
    const adminToken = cookieJar.get("amaterasu_session");
    const [member] = await database
      .insert(schema.users)
      .values({
        email: "member@example.com",
        displayName: "Member",
        passwordHash: storedPassword,
        emailVerified: true,
        role: "user",
      })
      .returning();
    cookieJar.delete("amaterasu_session"); // Separate browser device.
    await auth.createSession(member.id);
    const memberToken = cookieJar.get("amaterasu_session");
    assert.equal(cookieOptions.at(-1).expires.getTime(), sessionStart + 30 * 24 * 60 * 60000);
    clock = sessionStart + 30 * 24 * 60 * 60000 - 1;
    assert.equal(
      (await auth.getCurrentUser()).id,
      member.id,
      "An inactive ordinary user remains signed in for 30 days",
    );
    cookieJar.set("amaterasu_session", adminToken);
    assert.equal(await auth.requireAdminSecurity(), null, "MFA lasts until the session expires");
    clock++;
    assert.equal(
      await auth.getCurrentUser(),
      null,
      "Admin session expires at exactly 30 days, even after recent activity",
    );
    assert.equal((await auth.requireAdminSecurity()).status, 403);
    cookieJar.set("amaterasu_session", memberToken);
    assert.equal(
      await auth.getCurrentUser(),
      null,
      "Ordinary user session expires at exactly 30 days",
    );
    env.NODE_ENV = "production";
    const guard = load("app/lib/auth-request.ts");
    assert.equal(
      (await guard.prepareAuthRequest(request({}), "login")).status,
      503,
      "Missing trusted IP must not create a shared global lockout",
    );
    console.log(
      "PASS: production Secure cookies, mandatory admin MFA, enrollment, replay/recovery protection, 30-day admin/member sessions, session-long MFA, logout revocation, safe profile serialization and missing-IP failure.",
    );
  } finally {
    await client.close();
  }

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amaterasu-backup-test-"));
  try {
    const input = path.join(directory, "input"),
      encrypted = path.join(directory, "encrypted"),
      output = path.join(directory, "output");
    fs.writeFileSync(input, Buffer.from("test database backup\n".repeat(1000)));
    const options = {
      env: { ...process.env, BACKUP_ENCRYPTION_PASSWORD: "only-a-test-backup-secret-".repeat(3) },
      stdio: "pipe",
    };
    execFileSync(
      process.execPath,
      ["scripts/encrypt-backup.mjs", "encrypt", input, encrypted],
      options,
    );
    execFileSync(
      process.execPath,
      ["scripts/encrypt-backup.mjs", "decrypt", encrypted, output],
      options,
    );
    assert.deepEqual(fs.readFileSync(input), fs.readFileSync(output));
    const damaged = fs.readFileSync(encrypted);
    damaged[50] ^= 1;
    fs.writeFileSync(encrypted, damaged);
    assert.throws(() =>
      execFileSync(
        process.execPath,
        ["scripts/encrypt-backup.mjs", "decrypt", encrypted, path.join(directory, "tampered")],
        options,
      ),
    );
    console.log("PASS: backup encryption round-trip and ciphertext tampering rejection.");
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
