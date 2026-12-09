/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real routes, authentication and SQL in isolation. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq } = require("drizzle-orm");
const env = {
  NODE_ENV: "test",
  AUTH_SECRET: "isolated-deletion-test-secret-".repeat(3),
  PUBLIC_SITE_URL: "https://deletion.test",
};
const cache = new Map();
const cookies = new Map();
const deliveries = [];
let database,
  mailFails = false;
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
    if (name === "next/headers")
      return {
        cookies: async () => ({
          get: (key) => (cookies.has(key) ? { value: cookies.get(key) } : undefined),
          set: (key, value) => cookies.set(key, value),
        }),
      };
    if (name === "next/navigation")
      return {
        redirect: () => {
          throw new Error("Unexpected redirect");
        },
      };
    if (!name.startsWith(".")) return require(name);
    let target = path.resolve(path.dirname(file), name);
    if (target === path.resolve("db")) return { getDb: () => database };
    if (target === path.resolve("app/lib/email"))
      return {
        emailDevMode: () => false,
        sendAccountDeletionEmail: async (email, code) => {
          if (mailFails) throw new Error("Test SMTP failure");
          deliveries.push({ email, code });
        },
      };
    if (!path.extname(target)) target += ".ts";
    return load(target);
  };
  vm.runInNewContext(
    code,
    {
      module: testModule,
      exports: testModule.exports,
      require: localRequire,
      process: { env },
      console: { info() {}, error() {} },
      Date,
      Buffer,
      Request,
      Response,
      URL,
      TextDecoder,
      Uint8Array,
      setTimeout,
      clearTimeout,
    },
    { filename: file },
  );
  return testModule.exports;
}
const request = (body, method = "POST", origin = env.PUBLIC_SITE_URL) =>
  new Request(`${env.PUBLIC_SITE_URL}/api/profile/delete`, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
async function main() {
  const client = new PGlite();
  try {
    for (const name of fs
      .readdirSync("drizzle-pg")
      .filter((file) => file.endsWith(".sql"))
      .sort()) {
      await client.exec(fs.readFileSync(path.join("drizzle-pg", name), "utf8"));
    }
    database = drizzle(client);
    const execute = database.execute.bind(database);
    database.execute = async (...args) => (await execute(...args)).rows;
    const schema = load("db/schema.ts");
    const auth = load("app/lib/auth.ts");
    const verification = load("app/lib/verification.ts");
    let nextCode = 234567;
    verification.generateVerificationCode = () => String(nextCode++);
    const api = load("app/api/profile/delete/route.ts");
    const [user, other] = await database
      .insert(schema.users)
      .values([
        {
          email: "delete@example.test",
          passwordHash: "test-only",
          displayName: "Delete me",
          emailVerified: true,
        },
        {
          email: "keep@example.test",
          passwordHash: "test-only",
          displayName: "Keep me",
          emailVerified: true,
        },
      ])
      .returning();
    const clearBudget = () => database.delete(schema.authRateLimits);
    assert.equal((await api.POST(request({ confirmed: true }))).status, 401);
    await auth.createSession(user.id);
    const firstCookie = cookies.get("amaterasu_session");
    const firstSession = (await auth.getCurrentUser()).sessionId;
    assert.equal(
      (await api.POST(request({ confirmed: true }, "POST", "https://foreign.test"))).status,
      403,
    );
    assert.equal((await api.POST(request({}))).status, 400);
    assert.equal(deliveries.length, 0);
    let response = await api.POST(request({ confirmed: true, email: other.email }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).devCode, undefined);
    assert.equal(deliveries.at(-1).email, user.email);
    const firstCode = deliveries.at(-1).code;
    let challenge = (await database.select().from(schema.accountDeletionCodes))[0];
    assert.notEqual(challenge.codeHash, firstCode);
    assert.equal(
      verification.accountDeletionCodeMatches(user.id, firstSession, firstCode, challenge.codeHash),
      true,
    );
    assert.equal(
      verification.accountDeletionCodeMatches(
        other.id,
        firstSession,
        firstCode,
        challenge.codeHash,
      ),
      false,
    );
    assert.equal(
      verification.accountDeletionCodeMatches(
        user.id,
        firstSession,
        firstCode,
        verification.hashPasswordResetCode(user.id, firstCode),
      ),
      false,
    );

    // A different device session cannot confirm even with the correct code.
    cookies.delete("amaterasu_session");
    await auth.createSession(user.id);
    const secondCookie = cookies.get("amaterasu_session");
    assert.equal(
      (await api.DELETE(request({ confirmed: true, code: firstCode }, "DELETE"))).status,
      400,
    );
    cookies.set("amaterasu_session", firstCookie);
    const wrong = firstCode === "111111" ? "222222" : "111111";
    const failures = await Promise.all(
      Array.from({ length: 5 }, () =>
        api.DELETE(request({ confirmed: true, code: wrong }, "DELETE")),
      ),
    );
    assert.ok(failures.every((entry) => entry.status === 400));
    challenge = (await database.select().from(schema.accountDeletionCodes))[0];
    assert.equal(challenge.attempts, 5);
    assert.equal(
      (await api.DELETE(request({ confirmed: true, code: firstCode }, "DELETE"))).status,
      400,
    );

    await clearBudget();
    assert.equal((await api.POST(request({ confirmed: true }))).status, 200);
    await database.update(schema.accountDeletionCodes).set({ expiresAt: new Date(0) });
    assert.equal(
      (await api.DELETE(request({ confirmed: true, code: deliveries.at(-1).code }, "DELETE")))
        .status,
      400,
    );
    mailFails = true;
    assert.equal((await api.POST(request({ confirmed: true }))).status, 503);
    assert.equal((await database.select().from(schema.accountDeletionCodes)).length, 0);
    mailFails = false;
    await clearBudget();
    for (let index = 0; index < 3; index++)
      assert.equal((await api.POST(request({ confirmed: true }))).status, 200);
    assert.equal((await api.POST(request({ confirmed: true }))).status, 429);
    await clearBudget();
    const oldHash = (await database.select().from(schema.accountDeletionCodes))[0].codeHash;
    assert.equal((await api.POST(request({ confirmed: true }))).status, 200);
    assert.notEqual(
      (await database.select().from(schema.accountDeletionCodes))[0].codeHash,
      oldHash,
    );

    await database
      .insert(schema.passwordResetCodes)
      .values({ userId: user.id, codeHash: "test-only", expiresAt: new Date(Date.now() + 60000) });
    await database
      .insert(schema.emailVerificationCodes)
      .values({ userId: user.id, codeHash: "test-only", expiresAt: new Date(Date.now() + 60000) });
    const [pendingTeam] = await database
      .insert(schema.eventTeams)
      .values({
        eventKey: 12345,
        captainId: user.id,
        name: "Pending team",
        rosterSize: 5,
        status: "pending",
        eventSnapshot: {},
      })
      .returning();
    await database.insert(schema.eventInvitations).values({
      eventKey: 12345,
      teamId: pendingTeam.id,
      email: user.email,
      userId: user.id,
      slot: 0,
      status: "accepted",
      player: {
        firstName: "Test",
        lastName: "Player",
        nickname: "Delete",
        email: user.email,
        discord: "discord",
        telegram: "telegram",
        photoUrl: "",
      },
    });
    const player = {
      firstName: "Private",
      lastName: "Person",
      nickname: "PrivateName",
      email: user.email,
      discord: "private-discord",
      telegram: "private-telegram",
      photoUrl: "https://example.test/private-photo.png",
    };
    const [ownedTeam] = await database
      .insert(schema.playerTeams)
      .values({ captainId: user.id, name: "Private roster", roster: [player] })
      .returning();
    const teammate = {
      ...player,
      firstName: "Other",
      lastName: "Member",
      nickname: "OtherMember",
      email: other.email,
      discord: "other-discord",
      telegram: "other-telegram",
      photoUrl: "",
    };
    await database
      .update(schema.playerTeams)
      .set({ roster: [player, teammate] })
      .where(eq(schema.playerTeams.id, ownedTeam.id));
    await database.insert(schema.teamMembers).values({
      teamId: ownedTeam.id,
      userId: other.id,
      email: other.email,
      slot: 1,
      status: "accepted",
      player: teammate,
    });
    await database.insert(schema.teamMembers).values({
      teamId: ownedTeam.id,
      userId: user.id,
      email: user.email,
      slot: 0,
      status: "accepted",
      player,
    });
    await database.insert(schema.eventRegistrations).values({
      eventKey: 333,
      userId: user.id,
      submittedById: user.id,
      mode: "solo",
      game: "community",
      playerSnapshot: {
        ...player,
        game: "community",
        externalId: "private-external-id",
        gameNickname: "PrivateName",
        playerRole: "",
        submittedBy: "PrivateName",
      },
      eventSnapshot: {},
      rulesHash: "test",
    });
    await database.insert(schema.adminAuditLogs).values({
      actorId: user.id,
      actorName: "Private Person",
      actorEmail: user.email,
      actorRole: "user",
      action: "update",
      targetKind: "users",
      targetId: user.id,
      targetName: "Private Person",
      details: { email: user.email },
    });
    assert.equal(
      (await api.DELETE(request({ confirmed: true, code: deliveries.at(-1).code }, "DELETE")))
        .status,
      200,
    );
    assert.equal(cookies.get("amaterasu_session"), "");
    const [survivingTeam] = await database
      .select()
      .from(schema.playerTeams)
      .where(eq(schema.playerTeams.id, ownedTeam.id));
    assert.equal(
      survivingTeam.captainId,
      other.id,
      "Deleting the captain transfers the team without erasing other players",
    );
    assert.equal(survivingTeam.roster[0].email, other.email);
    for (const table of [
      schema.playerTeams,
      schema.teamMembers,
      schema.eventInvitations,
      schema.eventRegistrations,
      schema.adminAuditLogs,
    ]) {
      const text = JSON.stringify(await database.select().from(table));
      for (const value of [
        user.email,
        "PrivateName",
        "private-discord",
        "private-telegram",
        "private-photo.png",
        "private-external-id",
      ])
        assert.ok(
          !text.includes(value),
          "Deletion must remove private identity from rosters, invitations and history",
        );
    }
    assert.equal(
      (await database.select().from(schema.eventRegistrations)).length,
      1,
      "Anonymous participation history is retained",
    );
    assert.equal(
      (
        await database
          .select()
          .from(schema.eventTeams)
          .where(eq(schema.eventTeams.id, pendingTeam.id))
      )[0].status,
      "cancelled",
    );
    assert.equal(
      (await database.select().from(schema.users).where(eq(schema.users.id, user.id))).length,
      0,
    );
    for (const table of [
      schema.sessions,
      schema.accountDeletionCodes,
      schema.passwordResetCodes,
      schema.emailVerificationCodes,
    ])
      assert.equal(
        (await database.select().from(table).where(eq(table.userId, user.id))).length,
        0,
      );
    assert.equal(
      (
        await database
          .select()
          .from(schema.userPublicIds)
          .where(eq(schema.userPublicIds.publicId, user.publicId))
      ).length,
      1,
    );
    assert.equal(
      (await database.select().from(schema.users).where(eq(schema.users.id, other.id))).length,
      1,
    );
    cookies.set("amaterasu_session", secondCookie);
    assert.equal(await auth.getCurrentUser(), null);
    assert.equal(
      (await api.DELETE(request({ confirmed: true, code: deliveries.at(-1).code }, "DELETE")))
        .status,
      401,
    );
    console.log(
      "PASS: account deletion requires confirmation and session-bound email code; expiry, five attempts, resend, SMTP failure, rate limits, cascades, all-session revocation and public-ID reservation.",
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
