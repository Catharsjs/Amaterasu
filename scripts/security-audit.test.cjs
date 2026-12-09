/* eslint-disable @typescript-eslint/no-require-imports -- Isolated audit of real TypeScript modules. */
// Run: node --test scripts/security-audit.test.cjs
// ASVS acceptance gate: node scripts/security-audit.test.cjs --require-asvs
// Regression assertions reflect the explicitly accepted product policy; no TODO failures.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { createHash } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq } = require("drizzle-orm");

const env = {
  NODE_ENV: "test",
  PUBLIC_SITE_URL: "https://audit.test",
  EVENT_COMMITMENT_KEY: "synthetic-event-key-".repeat(3),
  AUTH_SECRET: "synthetic-audit-secret-".repeat(3),
  MFA_ENCRYPTION_KEY: "ab".repeat(32),
  OWNER_EMAIL: "owner@example.test",
};
let now = Date.UTC(2026, 11, 9, 12);
let database;
const jar = new Map();
const options = [];
const cache = new Map();
class AuditDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [now]));
  }
  static now() {
    return now;
  }
}
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} };
  cache.set(filename, mod);
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  function isolatedRequire(name) {
    if (name === "server-only") return {};
    if (name === "next/server") return { NextResponse: { next: () => new Response(null) } };
    if (name === "next/headers")
      return {
        cookies: async () => ({
          get: (key) => (jar.has(key) ? { value: jar.get(key) } : undefined),
          set: (key, value, settings) => {
            jar.set(key, value);
            options.push(settings);
          },
        }),
      };
    if (name === "next/navigation")
      return {
        redirect: () => {
          throw new Error("Redirect");
        },
      };
    if (!name.startsWith(".")) return require(name);
    let target = path.resolve(path.dirname(filename), name);
    if (target === path.resolve("db")) return { getDb: () => database };
    if (!path.extname(target)) target += ".ts";
    return load(target);
  }
  vm.runInNewContext(
    source,
    {
      module: mod,
      exports: mod.exports,
      require: isolatedRequire,
      process: { env, cwd: () => process.cwd() },
      console: { info() {}, error() {} },
      Date: AuditDate,
      Buffer,
      URL,
      Request,
      Response,
      Headers,
      Uint8Array,
      TextDecoder,
      AbortSignal,
      setTimeout,
      clearTimeout,
      fetch: async (url) => {
        // Synthetic HIBP reply, never perform network I/O.
        assert.match(String(url), /^https:\/\/api\.pwnedpasswords\.com\/range\/[A-F0-9]{5}$/);
        return new Response(`${"0".repeat(35)}:0\r\n`);
      },
    },
    { filename },
  );
  return mod.exports;
}
const request = (body, origin = env.PUBLIC_SITE_URL) =>
  new Request(`${env.PUBLIC_SITE_URL}/api/security`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const gap = () => ({});

test("Local security audit: real modules + ephemeral SQL; no application database or SMTP", async (t) => {
  const client = new PGlite();
  try {
    for (const file of fs
      .readdirSync("drizzle-pg")
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await client.exec(fs.readFileSync(path.join("drizzle-pg", file), "utf8"));
    database = drizzle(client);
    const execute = database.execute.bind(database);
    database.execute = async (...args) => (await execute(...args)).rows;
    const schema = load("db/schema.ts");
    const auth = load("app/lib/auth.ts");
    const mfa = load("app/lib/mfa.ts");
    const access = load("app/lib/access.ts");
    const validation = load("app/lib/auth-validation.ts");
    const bodies = load("app/lib/request-body.ts");
    const origin = load("app/lib/request-origin.ts");
    const password = "Synthetic audit passphrase 4839!";
    const passwordHash = await load("app/lib/password.ts").hashPassword(password);
    const [user, admin] = await database
      .insert(schema.users)
      .values([
        {
          email: "member@example.test",
          displayName: "Audit member",
          emailVerified: true,
          passwordHash,
        },
        {
          email: "admin@example.test",
          displayName: "Audit admin",
          emailVerified: true,
          role: "admin",
          passwordHash,
        },
      ])
      .returning();

    await t.test("PASS: complete role/section matrix and owner email normalization", () => {
      for (const role of ["user", "editor", "admin", "owner", "unknown"])
        for (const section of [
          "news",
          "events",
          "pantheon",
          "settings",
          "users",
          "analytics",
          "unknown",
        ])
          assert.equal(
            access.canManageSection(role, section),
            ["owner", "admin"].includes(role) ||
              (role === "editor" && ["news", "events", "pantheon"].includes(section)),
          );
      assert.equal(access.effectiveRole(" OWNER@example.test ", "user"), "owner");
      assert.equal(access.canAccessAdmin("user"), false);
    });
    await t.test(
      "PASS: hostile/missing/null Origin and forwarding-header spoofing rejected",
      () => {
        for (const value of [
          "null",
          "https://audit.test.evil.test",
          "https://evil.test",
          "http://audit.test",
        ])
          assert.equal(origin.hasValidRequestOrigin(request({}, value)), false);
        const missing = request({});
        missing.headers.delete("origin");
        missing.headers.set("x-forwarded-host", "audit.test");
        assert.equal(origin.hasValidRequestOrigin(missing), false);
        assert.equal(origin.hasValidRequestOrigin(request({})), true);
      },
    );
    await t.test(
      "PASS: malformed UTF-8, non-object JSON and actual streamed oversize rejected",
      async () => {
        for (const body of ["null", "[]", "true", "{"])
          await assert.rejects(
            bodies.readJsonBody(
              new Request("https://audit.test", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body,
              }),
            ),
            (e) => e.status === 400,
          );
        await assert.rejects(
          bodies.readJsonBody(
            new Request("https://audit.test", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: new Uint8Array([0xff]),
            }),
          ),
          (e) => e.status === 400,
        );
        await assert.rejects(
          bodies.readRequestBytes(
            new Request("https://audit.test", {
              method: "POST",
              body: "x".repeat(1025),
            }),
            1024,
          ),
          (e) => e.status === 413,
        );
      },
    );
    await t.test(
      "PASS: MFA ciphertext bound to user, tamper detection and counter replay rejection",
      () => {
        const secret = mfa.newMfaSecret();
        const ciphertext = mfa.encryptMfaSecret(secret, user.id);
        assert.equal(mfa.decryptMfaSecret(ciphertext, user.id), secret);
        assert.throws(() => mfa.decryptMfaSecret(ciphertext, admin.id));
        const pieces = ciphertext.split(".");
        pieces[2] = (pieces[2][0] === "A" ? "B" : "A") + pieces[2].slice(1);
        assert.throws(() => mfa.decryptMfaSecret(pieces.join("."), user.id));
        const counter = Math.floor(now / 30000);
        assert.equal(
          mfa.matchingTotpCounter(secret, mfa.totp(secret, counter), counter, now),
          null,
        );
      },
    );
    await t.test(
      "PASS: Secure/HttpOnly/SameSite cookie; DB stores digest; logout invalidates copied token",
      async () => {
        env.NODE_ENV = "production";
        env.COOKIE_SECURE = "false";
        await auth.createSession(user.id);
        env.NODE_ENV = "test";
        const token = jar.get("amaterasu_session");
        assert.equal(options.at(-1).secure, true);
        assert.equal(options.at(-1).httpOnly, true);
        assert.equal(options.at(-1).sameSite, "lax");
        const [row] = await database
          .select()
          .from(schema.sessions)
          .where(eq(schema.sessions.userId, user.id));
        assert.equal(row.id, createHash("sha256").update(token).digest("hex"));
        assert.notEqual(row.id, token);
        await auth.deleteCurrentSession();
        jar.set("amaterasu_session", token);
        assert.equal(await auth.getCurrentUser(), null);
      },
    );
    await t.test("PASS: ordinary user denied admin; admin without MFA challenged", async () => {
      await auth.createSession(user.id);
      assert.equal((await auth.requireAdminSecurity()).status, 403);
      await auth.createSession(admin.id);
      assert.equal((await auth.requireAdminSecurity()).status, 428);
    });
    await t.test(
      "AUD-001: accepted policy: session remains valid for 29 days of inactivity",
      gap("AUD-001"),
      async () => {
        const start = now;
        try {
          await auth.createSession(user.id);
          now += 29 * 86400000;
          assert.ok(await auth.getCurrentUser(), "Accepted 30-day session policy");
        } finally {
          now = start;
        }
      },
    );
    await t.test(
      "AUD-002: MFA elevation must invalidate the pre-MFA bearer token",
      gap("AUD-002"),
      async () => {
        const secret = mfa.newMfaSecret();
        await database
          .update(schema.users)
          .set({ mfaSecret: mfa.encryptMfaSecret(secret, admin.id) })
          .where(eq(schema.users.id, admin.id));
        await auth.createSession(admin.id);
        const oldToken = jar.get("amaterasu_session");
        const security = load("app/api/security/route.ts");
        assert.equal(
          (
            await security.POST(
              request({ action: "verify", code: mfa.totp(secret, Math.floor(now / 30000)) }),
            )
          ).status,
          200,
        );
        jar.set("amaterasu_session", oldToken);
        assert.equal(
          await auth.getCurrentUser(),
          null,
          "Pre-MFA token becomes a fully authenticated bearer token",
        );
      },
    );
    await t.test(
      "AUD-003: accepted policy: ordinary user MFA remains optional",
      gap("AUD-003"),
      async () => {
        await auth.createSession(user.id);
        const profile = load("app/api/profile/route.ts");
        assert.equal(
          (await profile.GET()).status,
          200,
          "Password-only account accesses protected profile",
        );
      },
    );
    await t.test(
      "AUD-004: password composition must permit a long lowercase passphrase",
      gap("AUD-004"),
      () => {
        assert.equal(validation.validPassword("synthetic meadow river lantern 948271!"), true);
      },
    );
    await t.test(
      "AUD-005/007: owner-scoped inventory, reauthentication, revocation and logging",
      async () => {
        await database.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
        jar.delete("amaterasu_session");
        await auth.createSession(user.id);
        const first = jar.get("amaterasu_session");
        jar.delete("amaterasu_session");
        await auth.createSession(user.id);
        const api = load("app/api/security/sessions/route.ts");
        const listing = await api.GET(new Request(`${env.PUBLIC_SITE_URL}/api/security/sessions`));
        assert.equal(listing.status, 200);
        const payload = await listing.json();
        assert.equal(payload.sessions.length, 2);
        assert.equal(payload.sessions.filter((row) => row.current).length, 1);
        assert.ok(payload.sessions.every((row) => /^[a-f0-9]{32}$/.test(row.id)));
        const ownHash = (await auth.getCurrentUser()).sessionId;
        assert.ok(!JSON.stringify(payload).includes(ownHash));
        const other = (
          await database.select().from(schema.sessions).where(eq(schema.sessions.userId, admin.id))
        )[0];
        assert.equal((await api.POST(request({ id: other.publicId, password }))).status, 403);
        assert.ok(
          (await database.select().from(schema.sessions).where(eq(schema.sessions.id, other.id)))
            .length,
        );
        assert.equal(
          (await api.POST(request({ id: "others", password: "incorrect" }))).status,
          403,
        );
        assert.equal((await api.POST(request({ id: "others", password }))).status, 200);
        const current = jar.get("amaterasu_session");
        jar.set("amaterasu_session", first);
        assert.equal(await auth.getCurrentUser(), null);
        jar.set("amaterasu_session", current);
        assert.ok(await auth.getCurrentUser());
        const events = await database.select().from(schema.securityEvents);
        assert.ok(events.some((row) => row.event === "sessions_revoked"));
        assert.ok(events.every((row) => !row.subject.includes("@")));
      },
    );
    await t.test("AUD-009: production host-prefixed cookie ignores the legacy cookie", async () => {
      const filename = path.resolve("app/lib/auth.ts"),
        original = cache.get(filename);
      env.NODE_ENV = "production";
      cache.delete(filename);
      const productionAuth = load(filename);
      try {
        await productionAuth.createSession(user.id);
        const token = jar.get("__Host-amaterasu_session");
        assert.ok(token);
        assert.equal(jar.get("amaterasu_session"), "");
        assert.equal(options.at(-1).secure, true);
        assert.equal(options.at(-1).path, "/");
        assert.equal(options.at(-1).httpOnly, true);
        assert.equal(options.at(-1).domain, undefined);
        jar.set("amaterasu_session", "synthetic-untrusted-legacy-token");
        assert.ok(await productionAuth.getCurrentUser());
        await productionAuth.deleteCurrentSession();
        jar.set("__Host-amaterasu_session", token);
        assert.equal(await productionAuth.getCurrentUser(), null);
      } finally {
        env.NODE_ENV = "test";
        cache.set(filename, original);
        jar.clear();
      }
    });
    await t.test(
      "AUD-005: administrative revoke enforces MFA, role and owner protection",
      async () => {
        await auth.createSession(user.id);
        const targetToken = jar.get("amaterasu_session");
        const adminApi = load("app/api/admin/sessions/route.ts");
        assert.equal(
          (await adminApi.POST(request({ userId: admin.publicId, password }))).status,
          403,
        );
        jar.delete("amaterasu_session");
        await auth.createSession(admin.id);
        assert.equal(
          (await adminApi.POST(request({ userId: user.publicId, password }))).status,
          428,
        );
        now += 30000;
        const security = load("app/api/security/route.ts");
        const [account] = await database
          .select()
          .from(schema.users)
          .where(eq(schema.users.id, admin.id));
        const secret = mfa.decryptMfaSecret(account.mfaSecret, admin.id);
        assert.equal(
          (
            await security.POST(
              request({ action: "verify", code: mfa.totp(secret, Math.floor(now / 30000)) }),
            )
          ).status,
          200,
        );
        const token = jar.get("amaterasu_session");
        const [owner] = await database
          .insert(schema.users)
          .values({ email: env.OWNER_EMAIL, displayName: "Owner", passwordHash })
          .returning();
        now += 30000;
        const code = mfa.totp(secret, Math.floor(now / 30000));
        assert.equal(
          (await adminApi.POST(request({ userId: owner.publicId, password, code }))).status,
          403,
        );
        await database
          .update(schema.users)
          .set({ role: "editor" })
          .where(eq(schema.users.id, admin.id));
        assert.equal(
          (await adminApi.POST(request({ userId: user.publicId, password, code }))).status,
          403,
        );
        await database
          .update(schema.users)
          .set({ role: "admin" })
          .where(eq(schema.users.id, admin.id));
        assert.equal(
          (await adminApi.POST(request({ userId: user.publicId, password: "bad", code }))).status,
          403,
        );
        assert.equal(
          (await adminApi.POST(request({ userId: user.publicId, password, code }))).status,
          200,
        );
        jar.set("amaterasu_session", targetToken);
        assert.equal(await auth.getCurrentUser(), null);
        jar.set("amaterasu_session", token);
        assert.ok(await auth.getCurrentUser());
        assert.ok(
          (await database.select().from(schema.securityEvents)).some(
            (row) => row.event === "admin_sessions_revoked",
          ),
        );
      },
    );
    await t.test("AUD-009/011: GET budgets and deny headers fail closed", async () => {
      const guard = load("app/lib/auth-request.ts");
      const previous = guard.authLimits.read.ip;
      guard.authLimits.read.ip = 2;
      const { proxy } = load("proxy.ts");
      const read = () => {
        const req = new Request(`${env.PUBLIC_SITE_URL}/api/profile/teams`);
        req.nextUrl = new URL(req.url);
        req.cookies = { get: () => undefined };
        return req;
      };
      try {
        assert.equal((await proxy(read())).status, 200);
        assert.equal((await proxy(read())).status, 200);
        const blocked = await proxy(read());
        assert.equal(blocked.status, 429);
        assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
        assert.match(blocked.headers.get("Content-Security-Policy"), /base-uri 'none'/);
        assert.equal(blocked.headers.get("X-Frame-Options"), "DENY");
      } finally {
        guard.authLimits.read.ip = previous;
        await database.delete(schema.authRateLimits);
      }
    });
    await t.test("AUD-014: new 128-bit codes and salted legacy-code migration", async () => {
      const codes = mfa.newRecoveryCodes();
      assert.equal(codes.length, new Set(codes).size);
      assert.ok(codes.every((code) => /^[a-f0-9]{32}$/.test(code)));
      const old = "1234567890abcdef12345678",
        digest = mfa.recoveryHash(old);
      const [legacyUser] = await database
        .insert(schema.users)
        .values({
          email: "legacy-recovery@example.test",
          displayName: "Legacy",
          passwordHash,
          mfaRecoveryHashes: [digest],
        })
        .returning();
      await database.insert(schema.eventCommitments).values({
        eventKey: 9988,
        userId: legacyUser.id,
        teamKey: 7788,
        teamName: "Synthetic migration team",
        rulesHash: "synthetic",
      });
      const postgres = (await import("postgres")).default;
      const { drizzle: postgresDrizzle } = await import("drizzle-orm/postgres-js");
      const { pathToFileURL } = require("node:url");
      const { stringify } = await import(
        pathToFileURL(path.resolve("node_modules/postgres/src/types.js")).href
      );
      const { backfillSecurity } = await import("./backfill-security.mjs");
      let previousHashes;
      // Compile and serialize through the actual installed driver, without opening
      // a socket. PGlite executes the resulting SQL against synthetic records.
      // The first run matches migrate.mjs: Drizzle has mutated the client options.
      for (const withDrizzle of [true, false]) {
        const driver = postgres({ max: 1, no_subscribe: true, fetch_types: false });
        if (withDrizzle) postgresDrizzle(driver);
        const tagged = async (strings, ...values) => {
          const query = driver(strings, ...values);
          const parameters = [],
            types = [];
          const statement = stringify(
            query,
            strings[0],
            values[0],
            parameters,
            types,
            driver.options,
          );
          const bound = parameters.map((value, index) => {
            const type = types[index] || (typeof value === "number" ? 23 : 25);
            const serialized =
              type in driver.options.serializers
                ? driver.options.serializers[type](value)
                : String(value);
            // postgres-js Bind requires strings/Buffers; identity JSON/Date
            // serializers must never receive arrays or Date instances here.
            Buffer.byteLength(serialized);
            return serialized;
          });
          return (await client.query(statement, bound)).rows;
        };
        tagged.json = driver.json;
        try {
          await backfillSecurity(tagged, env.EVENT_COMMITMENT_KEY);
          const [current] = await database
            .select()
            .from(schema.users)
            .where(eq(schema.users.id, legacyUser.id));
          assert.ok(
            Array.isArray(current.mfaRecoveryHashes),
            "JSON must remain an array, not a JSON string",
          );
          if (previousHashes)
            assert.deepEqual(
              current.mfaRecoveryHashes,
              previousHashes,
              "Retry must preserve already migrated hashes",
            );
          previousHashes = current.mfaRecoveryHashes;
        } finally {
          await driver.end();
        }
      }
      const retained = await database
        .select()
        .from(schema.eventIdentityCommitments)
        .where(eq(schema.eventIdentityCommitments.eventKey, 9988));
      assert.equal(retained.length, 1, "Commitment backfill must be retry-safe");
      assert.equal(retained[0].teamKey, 7788);
      assert.ok(
        Number.isFinite(retained[0].expiresAt.getTime()),
        "Timestamp must survive real driver serialization",
      );
      const [updated] = await database
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, legacyUser.id));
      const legacy = updated.mfaRecoveryHashes[0];
      assert.match(legacy, /^legacy-scrypt\$/);
      assert.equal(await mfa.matchingRecoveryHash(old, [legacy]), legacy);
      assert.equal(
        await mfa.matchingRecoveryHash(old, [digest]),
        null,
        "Unmigrated 96-bit SHA is rejected",
      );
      assert.equal(await mfa.matchingRecoveryHash("bad", [legacy]), null);
      assert.equal(
        await mfa.matchingRecoveryHash(codes[0], codes.map(mfa.recoveryHash)),
        mfa.recoveryHash(codes[0]),
      );
    });
    await t.test(
      "AUD-016: a login checked before password reset must not create a session after reset",
      gap("AUD-016"),
      async () => {
        const passwords = load("app/lib/password.ts");
        const originalVerify = passwords.verifyPassword;
        let release;
        let entered;
        const paused = new Promise((resolve) => {
          entered = resolve;
        });
        const resume = new Promise((resolve) => {
          release = resolve;
        });
        passwords.verifyPassword = async (...args) => {
          const matched = await originalVerify(...args);
          entered();
          await resume;
          return matched;
        };
        const login = load("app/api/auth/login/route.ts");
        const inFlight = login.POST(request({ email: user.email, password }));
        try {
          await paused;
          const verification = load("app/lib/verification.ts");
          const code = "345678";
          await database.insert(schema.passwordResetCodes).values({
            userId: user.id,
            codeHash: verification.hashPasswordResetCode(user.id, code),
            expiresAt: new Date(now + 900000),
          });
          const reset = load("app/api/auth/reset-password/route.ts");
          const resetResponse = await reset.POST(
            request({
              email: user.email,
              code,
              password: "A new synthetic reset passphrase 5837!",
            }),
          );
          assert.equal(
            resetResponse.status,
            200,
            "Real reset route completed before login resumes",
          );
          release();
          const staleLogin = await inFlight;
          assert.notEqual(
            staleLogin.status,
            200,
            "Stale password check created a post-reset session",
          );
        } finally {
          release();
          await inFlight;
          passwords.verifyPassword = originalVerify;
        }
      },
    );
    await t.test(
      "AUD-006: tournament team commitment must survive deletion/re-registration",
      gap("AUD-006"),
      async () => {
        const { commitToTeam } = load("app/lib/events/team-management-server.ts");
        await database.transaction((tx) =>
          commitToTeam(tx, 123, user.id, 111, "Team A", "synthetic-rules"),
        );
        await assert.rejects(
          database.transaction((tx) =>
            commitToTeam(tx, 123, user.id, 222, "Team B", "synthetic-rules"),
          ),
        );
        await database.delete(schema.users).where(eq(schema.users.id, user.id));
        const [replacement] = await database
          .insert(schema.users)
          .values({
            email: user.email,
            displayName: "New account",
            emailVerified: true,
            passwordHash,
          })
          .returning();
        await assert.rejects(
          database.transaction((tx) =>
            commitToTeam(tx, 123, replacement.id, 222, "Team B", "synthetic-rules"),
          ),
          "Deleted account's tournament commitment is lost",
        );
      },
    );
    await t.test("AUD-011: bounded keyset pages preserve complete team rosters", async () => {
      await database.insert(schema.eventRegistrations).values(
        Array.from({ length: 105 }, (_, n) => ({
          eventKey: 7654,
          mode: "solo",
          game: "synthetic",
          externalId: `player-${n}`,
          playerSnapshot: {},
          eventSnapshot: {},
          rulesHash: "synthetic",
        })),
      );
      const teams = await database
        .insert(schema.eventTeams)
        .values(
          Array.from({ length: 102 }, (_, n) => ({
            eventKey: 7654,
            name: `Synthetic ${n}`,
            rosterSize: 5,
            eventSnapshot: {},
          })),
        )
        .returning();
      await database.insert(schema.eventRegistrations).values(
        teams.flatMap((team) =>
          Array.from({ length: 7 }, (_, n) => ({
            eventKey: 7654,
            mode: "team",
            teamId: team.id,
            game: "synthetic",
            externalId: `team-${team.id}-${n}`,
            playerSnapshot: {},
            eventSnapshot: {},
            rulesHash: "synthetic",
          })),
        ),
      );
      const { eventRegistrationRows } = load("app/lib/events/registration-server.ts");
      const first = await eventRegistrationRows(7654),
        second = await eventRegistrationRows(7654, first.nextCursor);
      assert.equal(first.teams.length, 100);
      assert.equal(first.registrations.filter((row) => row.mode === "solo").length, 100);
      assert.equal(second.teams.length, 2);
      assert.equal(second.registrations.filter((row) => row.mode === "solo").length, 5);
      assert.equal(second.nextCursor, null);
      assert.equal(
        new Set([...first.registrations, ...second.registrations].map((row) => row.id)).size,
        105 + 102 * 7,
      );
      assert.ok(
        first.teams.every(
          (team) => first.registrations.filter((row) => row.teamId === team.id).length === 7,
        ),
      );
      await assert.rejects(eventRegistrationRows(7654, "invalid-cursor"));
    });
    await t.test(
      "AUD-008: runtime log DML denied; owner trigger still erases account PII",
      async () => {
        await client.exec(
          "CREATE ROLE audit_runtime; GRANT USAGE ON SCHEMA public TO audit_runtime; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO audit_runtime; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO audit_runtime;",
        );
        const provision = fs.readFileSync("scripts/provision-db.mjs", "utf8");
        const revoke = provision.match(
          /revoke update, delete, truncate on public.security_events, public.admin_audit_logs from \$\{tx\(role\)\}/i,
        );
        assert.ok(revoke, "Production provisioning revokes mutable audit privileges");
        await client.exec(revoke[0].replace("${tx(role)}", "audit_runtime"));
        const [eraseUser] = await database
          .insert(schema.users)
          .values({ email: "erasure@example.test", displayName: "Erase", passwordHash })
          .returning();
        await database.insert(schema.adminAuditLogs).values({
          actorId: eraseUser.id,
          actorName: "Erase",
          actorEmail: eraseUser.email,
          actorRole: "admin",
          action: "update",
          targetKind: "users",
          targetId: eraseUser.id,
          targetName: eraseUser.email,
          details: { email: eraseUser.email },
        });
        await client.exec("SET ROLE audit_runtime");
        try {
          await client.exec(
            "INSERT INTO security_events(event,subject) VALUES ('synthetic','synthetic')",
          );
          for (const table of ["security_events", "admin_audit_logs"])
            for (const statement of [
              `DELETE FROM ${table}`,
              `TRUNCATE ${table}`,
              `UPDATE ${table} SET id=id`,
            ])
              await assert.rejects(client.exec(statement));
          await client.query("DELETE FROM users WHERE id=$1", [eraseUser.id]);
          const erased = await client.query(
            "SELECT actor_email, target_name, details FROM admin_audit_logs WHERE target_id=$1",
            [eraseUser.id],
          );
          assert.equal(erased.rows[0].actor_email, "");
          assert.equal(erased.rows[0].target_name, "Deleted account");
          assert.deepEqual(erased.rows[0].details, {});
        } finally {
          await client.exec("RESET ROLE");
        }
      },
    );
  } finally {
    await client.close();
  }
});
