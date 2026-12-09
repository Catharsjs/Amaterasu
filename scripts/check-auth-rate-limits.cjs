/* eslint-disable @typescript-eslint/no-require-imports -- Isolated PostgreSQL security checks. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const origin = "https://security.test";
const env = { AUTH_SECRET: "test-secret-".repeat(4), PUBLIC_SITE_URL: origin };
const cache = new Map();
let database,
  identity = null,
  passwordChecks = 0,
  mailCount = 0,
  sessions = 0;
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const testModule = { exports: {} };
  cache.set(file, testModule);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (name) => {
    if (name === "server-only") return {};
    if (name.endsWith("/lib/password-policy")) return { assertNewPassword: async () => {} };
    if (name.endsWith("/lib/security-log"))
      return {
        logSecurityEvent: async () => {},
        securityDeniedResponse: async (body, init) => Response.json(body, init),
      };
    if (!name.startsWith(".")) return require(name);
    let target = path.resolve(path.dirname(file), name);
    if (target === path.resolve("app/lib/security-log"))
      return {
        logSecurityEvent: async () => {},
        securityDeniedResponse: async (body, init) => Response.json(body, init),
      };
    if (target === path.resolve("db")) return { getDb: () => database };
    if (target === path.resolve("app/lib/auth"))
      return {
        getCurrentUser: async () => identity,
        requireAdminSecurity: async () =>
          identity && identity.role !== "user"
            ? Response.json({}, { status: 428 })
            : Response.json({}, { status: 403 }),
        createSession: async () => {
          sessions++;
        },
      };
    if (target === path.resolve("app/lib/password"))
      return {
        hashPassword: async () => "test-hash",
        verifyPassword: async () => {
          passwordChecks++;
          return false;
        },
      };
    if (target === path.resolve("app/lib/email"))
      return {
        emailDevMode: () => false,
        sendVerificationEmail: async () => {
          mailCount++;
        },
        sendPasswordResetEmail: async () => {
          mailCount++;
        },
      };
    if (!path.extname(target)) target += ".ts";
    if (target.endsWith(".json")) return JSON.parse(fs.readFileSync(target, "utf8"));
    return load(target);
  };
  vm.runInNewContext(
    code,
    {
      module: testModule,
      exports: testModule.exports,
      require: localRequire,
      setTimeout,
      clearTimeout,
      Request,
      Response,
      URL,
      Headers,
      TextDecoder,
      Uint8Array,
      Buffer,
      File,
      Date,
      SyntaxError,
      TypeError,
      process: { env, cwd: () => process.cwd() },
      console: { ...console, error: () => {} },
      fetch: () => {
        throw new Error("External requests are forbidden in security tests");
      },
    },
    { filename: file },
  );
  return testModule.exports;
}
function request(email = "user@example.com", headers = {}, body) {
  return new Request(`${origin}/api/auth`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body:
      body === undefined
        ? JSON.stringify({
            email,
            password: "StrongPass123!Extra",
            firstName: "Anna",
            lastName: "Maria",
            nickname: "Player",
          })
        : body,
  });
}
async function main() {
  const client = new PGlite();
  try {
    for (const name of fs
      .readdirSync("drizzle-pg")
      .filter((name) => name.endsWith(".sql"))
      .sort())
      for (const sql of fs
        .readFileSync(path.join("drizzle-pg", name), "utf8")
        .split("--> statement-breakpoint"))
        if (sql.trim()) await client.exec(sql);
    database = drizzle(client);
    // postgres-js returns a RowList; PGlite wraps that list in { rows }.
    const execute = database.execute.bind(database);
    database.execute = async (...args) => (await execute(...args)).rows;
    const clear = () => client.exec("TRUNCATE auth_rate_limits");
    const { prepareAuthRequest: guard, authLimits } = load("app/lib/auth-request.ts");
    for (const [action, limits] of Object.entries(authLimits)) {
      await clear();
      const results = await Promise.all(
        Array.from({ length: limits.email + 4 }, (_, i) =>
          guard(request(i % 2 ? " USER@EXAMPLE.COM " : "user@example.com"), action),
        ),
      );
      assert.equal(
        results.filter((result) => !(result instanceof Response)).length,
        limits.email,
        action,
      );
      for (const blocked of results.filter((result) => result instanceof Response)) {
        assert.equal(blocked.status, 429);
        assert.ok(Number(blocked.headers.get("Retry-After")) >= 1);
        assert.ok(Number(blocked.headers.get("Retry-After")) <= 900);
        assert.equal(blocked.headers.get("Cache-Control"), "no-store");
      }
      await clear();
      const networks = await Promise.all(
        Array.from({ length: limits.ip + 3 }, (_, i) =>
          guard(
            request(`person${i}@example.com`, {
              "X-Forwarded-For": `192.0.2.${i}`,
              Forwarded: `for=192.0.2.${i}`,
              "X-Amaterasu-Client-IP": `192.0.2.${i}`,
              "CF-Connecting-IP": `192.0.2.${i}`,
            }),
            action,
          ),
        ),
      );
      assert.equal(
        networks.filter((result) => !(result instanceof Response)).length,
        limits.ip,
        action,
      );
      assert.ok(networks.slice(limits.ip).every((result) => result.status === 429));
    }
    console.log(
      "PASS: all five auth budgets, concurrent requests, normalized emails, rotating emails and spoofed proxy headers.",
    );

    await clear();
    env.AUTH_TRUST_PROXY = "true";
    for (let i = 0; i < 10; i++)
      await guard(
        request("user@example.com", { "X-Amaterasu-Client-IP": `192.0.2.${i}` }),
        "login",
      );
    assert.equal(
      (
        await guard(
          request("user@example.com", { "X-Amaterasu-Client-IP": "192.0.2.100" }),
          "login",
        )
      ).status,
      429,
    );
    assert.ok(
      !(
        (await guard(
          request("other@example.com", { "X-Amaterasu-Client-IP": "192.0.2.100" }),
          "login",
        )) instanceof Response
      ),
    );
    await clear();
    for (let i = 0; i < 10; i++)
      await guard(
        request("user@example.com", {
          "X-Amaterasu-Client-IP":
            i % 2 ? "2001:db8::1" : "2001:0db8:0000:0000:0000:0000:0000:0001",
        }),
        "register",
      );
    assert.equal(
      (
        await guard(
          request("new@example.com", { "X-Amaterasu-Client-IP": "2001:db8::1" }),
          "register",
        )
      ).status,
      429,
    );
    delete env.AUTH_TRUST_PROXY;
    cache.delete(path.resolve("app/lib/auth-request.ts"));
    const restarted = load("app/lib/auth-request.ts").prepareAuthRequest;
    assert.equal(
      (await restarted(request(), "register")).status,
      429,
      "module restart preserves account limit",
    );
    await client.exec("UPDATE auth_rate_limits SET expires_at = now() - interval '1 second'");
    assert.ok(!((await guard(request(), "register")) instanceof Response));
    const stored = await client.query("SELECT key, attempts FROM auth_rate_limits");
    assert.ok(stored.rows.every((row) => /^[a-f0-9]{64}$/.test(row.key) && row.attempts === 1));
    assert.equal(stored.rows.length, 2, "expired keys are cleaned up");
    console.log(
      "PASS: trusted proxy opt-in, IPv6 canonicalization, distributed account limit, persistence, expiry and private keys.",
    );

    for (const [body, headers, status] of [
      ["{", {}, 400],
      ["null", {}, 400],
      ["[]", {}, 400],
      ["1", {}, 400],
      ["{}", { "Content-Type": "text/plain" }, 415],
      [JSON.stringify({ value: "x".repeat(9000) }), {}, 413],
      ["{}", { "Content-Length": "9000" }, 413],
    ]) {
      await clear();
      assert.equal((await guard(request(undefined, headers, body), "login")).status, status);
    }
    await clear();
    const savedDb = database;
    database = {
      execute: async () => {
        throw new Error("offline");
      },
    };
    assert.equal((await guard(request(), "login")).status, 503);
    database = savedDb;
    console.log(
      "PASS: malformed JSON, body size without Content-Length, media types and fail-closed storage failure.",
    );

    // Exercise actual routes with the real guard and SQL, without sending email.
    await clear();
    const register = load("app/api/auth/register/route.ts").POST;
    for (let i = 0; i < 3; i++) assert.equal((await register(request())).status, 200);
    assert.equal((await register(request())).status, 429);
    assert.equal(mailCount, 3);
    const user = (await client.query("SELECT id FROM users WHERE email = 'user@example.com'"))
      .rows[0];
    await clear();
    const login = load("app/api/auth/login/route.ts").POST;
    for (let i = 0; i < 10; i++) assert.equal((await login(request())).status, 401);
    assert.equal((await login(request())).status, 429);
    assert.equal(
      passwordChecks,
      10,
      "blocked requests must not perform expensive password verification",
    );
    assert.equal(sessions, 0);
    await clear();
    assert.equal((await login(request(undefined, { Origin: "https://evil.test" }))).status, 403);
    assert.equal((await client.query("SELECT * FROM auth_rate_limits")).rows.length, 0);
    await client.exec(`UPDATE users SET email_verified = true WHERE id = ${Number(user.id)}`);
    const reset = load("app/api/auth/request-password-reset/route.ts").POST;
    for (let i = 0; i < 3; i++) assert.equal((await reset(request())).status, 200);
    assert.equal((await reset(request())).status, 429);
    assert.equal(mailCount, 6);
    console.log(
      "PASS: actual registration/login/reset routes block before email, password hashing or session creation; Origin precedes limiter.",
    );

    // Authorization probes stop at access guards and never touch external services.
    const protectedRoutes = [
      ["admin/users", ["GET", "PATCH"], 403],
      ["admin/logs", ["GET"], 403],
      ["admin/content", ["GET", "POST", "DELETE"], 403],
      ["admin/media", ["POST"], 403],
      ["admin/media/source", ["POST"], 403],
      ["admin/news/import", ["POST"], 403],
      ["admin/partner-slider", ["DELETE", "POST"], 403],
      ["admin/analytics", ["GET"], 403],
      ["admin/event-registrations", ["GET"], 403],
      ["profile", ["GET", "PATCH"], 401],
      ["profile/avatar", ["POST"], 401],
      ["profile/teams", ["GET", "POST"], 401],
      ["profile/team-media", ["POST"], 401],
    ];
    let probes = 0;
    for (const [route, methods, status] of protectedRoutes) {
      const handlers = load(`app/api/${route}/route.ts`);
      for (const method of methods) {
        assert.equal(typeof handlers[method], "function", `${route} ${method}`);
        identity = null;
        assert.equal(
          (await handlers[method](request())).status,
          status,
          `${route} ${method} anonymous`,
        );
        probes++;
        if (route.startsWith("admin/")) {
          identity = { id: 123, email: "ordinary@example.com", role: "user" };
          assert.equal(
            (await handlers[method](request())).status,
            403,
            `${route} ${method} ordinary user`,
          );
          probes++;
        }
      }
    }
    identity = null;
    const { validateSocialSvg } = load("app/lib/cms/social-svg.ts");
    for (const svg of [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg onload="alert(1)"></svg>',
      '<svg><image href="https://evil.test/a"/></svg>',
      '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>',
      '<svg><path fill="url(https://evil.test/a)"/></svg>',
    ])
      assert.throws(() => validateSocialSvg(svg));
    const media = load("app/api/media/[file]/route.ts").GET;
    for (const file of ["../.env", "..%2f.env", "file.svg.html", "not-a-uuid.svg"])
      assert.equal((await media(request(), { params: Promise.resolve({ file }) })).status, 404);
    console.log(
      `PASS: ${probes} anonymous/user authorization probes, SVG script/XXE/external-resource rejection and media path traversal.`,
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
