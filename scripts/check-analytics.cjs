/* eslint-disable @typescript-eslint/no-require-imports -- Run analytics SQL against PostgreSQL in isolation. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq, count } = require("drizzle-orm");
const origin = "https://amaterasu.test";
const now = new Date("2026-11-26T12:00:00Z");
let database,
  identity = null;
const cache = new Map();
class TestDate extends Date {
  static now() {
    return now.getTime();
  }
}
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
    if (!name.startsWith(".")) return require(name);
    let target = path.resolve(path.dirname(file), name);
    if (target === path.resolve("db")) return { getDb: () => database };
    if (target === path.resolve("app/lib/auth"))
      return { getCurrentUser: async () => identity, requireAdminSecurity: async () => null };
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
      Date: TestDate,
      process: { env: { NODE_ENV: "test", PUBLIC_SITE_URL: origin } },
      setTimeout,
      clearTimeout,
      TextDecoder,
      Uint8Array,
      Request,
      Response,
      URL,
      console,
      Intl,
      structuredClone,
    },
    { filename: file },
  );
  return testModule.exports;
}
async function main() {
  const client = new PGlite();
  try {
    for (const name of fs
      .readdirSync("drizzle-pg")
      .filter((name) => name.endsWith(".sql"))
      .sort())
      for (const statement of fs
        .readFileSync(path.join("drizzle-pg", name), "utf8")
        .split("--> statement-breakpoint"))
        if (statement.trim()) await client.exec(statement);
    database = drizzle(client);
    const schema = load("db/schema.ts");
    const { readAnalytics } = load("app/admin/analytics/stats-server.ts");
    const model = load("app/lib/analytics/model.ts");
    const api = load("app/api/admin/analytics/route.ts");
    const collector = load("app/api/analytics/route.ts");
    const registrationTracking = load("app/lib/analytics/registration-server.ts");
    assert.equal(model.analyticsPath("/profile"), null);
    assert.equal(model.analyticsPath("/admin/analytics"), null);
    assert.equal(model.analyticsPath("/news/story?email=private@example.com"), null);
    assert.equal(model.analyticsPath("/events/12/register"), "/events/12/register");
    assert.equal(model.analyticsPeriod("7"), null);
    assert.equal(model.percentage(0, 0), 0);
    const empty = await readAnalytics("30", now);
    assert.equal(empty.activeParticipants, 0);
    assert.equal(empty.views, 0);
    assert.equal(empty.trend.length, 31);
    assert.ok(empty.trend.every((row) => row.users === 0 && row.views === 0));
    const old = new Date("2026-10-01T10:00:00Z"),
      recent = new Date("2026-11-20T10:00:00Z");
    const people = await database
      .insert(schema.users)
      .values([
        {
          email: "one@example.com",
          displayName: "One",
          passwordHash: "test",
          role: "admin",
          emailVerified: true,
          createdAt: old,
        },
        {
          email: "two@example.com",
          displayName: "Two",
          passwordHash: "test",
          emailVerified: true,
          createdAt: recent,
        },
        {
          email: "three@example.com",
          displayName: "Three",
          passwordHash: "test",
          createdAt: recent,
        },
      ])
      .returning();
    const events = await database
      .insert(schema.siteContent)
      .values([
        {
          kind: "events",
          data: {
            name: "First cup",
            status: "finished",
            statusManual: true,
            registrationMode: "team",
            participantCount: 8,
          },
          visible: false,
          createdAt: old,
        },
        {
          kind: "events",
          data: {
            name: "Second cup",
            status: "registration",
            statusManual: true,
            registrationMode: "solo",
            participantCount: 16,
          },
          createdAt: recent,
        },
        {
          kind: "events",
          data: { name: "Pubstomp", eventType: "pubstomp", status: "upcoming", statusManual: true },
          createdAt: recent,
        },
        { kind: "team", data: { name: "Not an event" }, createdAt: recent },
      ])
      .returning();
    const [team] = await database
      .insert(schema.eventTeams)
      .values({
        eventKey: events[1].id,
        eventId: events[1].id,
        name: "Team",
        rosterSize: 5,
        eventSnapshot: {},
        createdAt: recent,
      })
      .returning();
    await database.insert(schema.eventRegistrations).values([
      {
        eventKey: events[0].id,
        eventId: events[0].id,
        userId: people[0].id,
        mode: "solo",
        game: "dota2",
        externalId: "one",
        playerSnapshot: {},
        eventSnapshot: {},
        rulesHash: "test",
        acceptedAt: old,
      },
      {
        eventKey: events[1].id,
        eventId: events[1].id,
        userId: people[0].id,
        mode: "solo",
        game: "dota2",
        externalId: "one",
        playerSnapshot: {},
        eventSnapshot: {},
        rulesHash: "test",
        acceptedAt: recent,
      },
      {
        eventKey: events[1].id,
        eventId: events[1].id,
        userId: people[1].id,
        mode: "solo",
        game: "dota2",
        externalId: "two",
        playerSnapshot: {},
        eventSnapshot: {},
        rulesHash: "test",
        acceptedAt: recent,
      },
      {
        eventKey: events[1].id,
        eventId: events[1].id,
        userId: null,
        teamId: team.id,
        mode: "team",
        game: "dota2",
        externalId: "guest",
        playerSnapshot: {},
        eventSnapshot: {},
        rulesHash: "test",
        acceptedAt: recent,
      },
    ]);
    const a = randomUUID(),
      b = randomUUID(),
      c = randomUUID();
    const eventPath = `/events/${events[1].id}`;
    const view = (visitorId, path, kind = "page_view", at = "2026-11-20T10:01:00Z") => ({
      id: randomUUID(),
      visitorId,
      path,
      kind,
      createdAt: new Date(at),
    });
    await database
      .insert(schema.siteAnalytics)
      .values([
        view(a, eventPath),
        view(a, eventPath),
        view(b, eventPath),
        view(c, eventPath + "/register"),
        view(a, eventPath + "/register", "page_view", "2026-11-20T10:02:00Z"),
        view(a, eventPath, "registration_success", "2026-11-20T10:03:00Z"),
        view(a, eventPath, "registration_success", "2026-11-20T10:04:00Z"),
        view(b, eventPath, "registration_success", "2026-11-20T10:04:00Z"),
        view(a, "/news/story"),
      ]);
    const stats = await readAnalytics("30", now);
    assert.equal(stats.registeredUsers, 3);
    assert.equal(stats.verifiedUsers, 2);
    assert.equal(stats.newUsers, 2);
    assert.equal(stats.events, 3);
    assert.equal(stats.activeParticipants, 2);
    assert.equal(stats.newParticipants, 1);
    assert.equal(stats.returningParticipants, 1);
    assert.equal(stats.registrations, 3);
    assert.equal(stats.teams, 1);
    assert.equal(stats.views, 6);
    assert.equal(stats.visitors, 3);
    assert.equal(stats.eventVisitors, 2);
    assert.equal(stats.registrationVisitors, 1);
    assert.equal(stats.convertedVisitors, 1);
    assert.equal(model.percentage(stats.convertedVisitors, stats.eventVisitors), 50);
    assert.equal(stats.eventRows.find((row) => row.id === events[0].id).occupied, 1);
    assert.equal(stats.eventRows.find((row) => row.id === events[0].id).players, 0);
    assert.equal(stats.eventRows.find((row) => row.id === events[1].id).capacity, 16);
    assert.equal(stats.eventRows.find((row) => row.id === events[2].id).capacity, 0);
    assert.equal(stats.popular[0].title, "Second cup");
    assert.equal(
      stats.trend.reduce((sum, row) => sum + row.views, 0),
      6,
    );
    assert.equal(
      stats.trend.reduce((sum, row) => sum + row.registrations, 0),
      3,
    );
    const all = await readAnalytics("all", now);
    assert.equal(all.newUsers, 3);
    assert.equal(all.registrations, 4);
    assert.equal(all.trend.length, 2);
    const ninety = await readAnalytics("90", now);
    assert.equal(ninety.registrations, 4);
    // Buckets use Kyiv time, including dates that differ from UTC.
    await database
      .insert(schema.siteAnalytics)
      .values(view(b, "/", "page_view", "2026-11-22T22:30:00Z"));
    const kyiv = await readAnalytics("30", now);
    assert.equal(kyiv.trend.find((row) => row.date === "2026-11-23").views, 1);
    assert.equal((await api.GET(new Request(`${origin}/api/admin/analytics`))).status, 403);
    identity = { ...people[2], role: "editor" };
    assert.equal((await api.GET(new Request(`${origin}/api/admin/analytics`))).status, 403);
    identity = people[0];
    assert.equal(
      (await api.GET(new Request(`${origin}/api/admin/analytics?period=bad`))).status,
      400,
    );
    const response = await api.GET(new Request(`${origin}/api/admin/analytics?period=all`));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const payload = { id: randomUUID(), visitorId: randomUUID(), path: "/news/story" };
    const post = (body, headers = {}) =>
      collector.POST(
        new Request(`${origin}/api/analytics`, {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json", ...headers },
          body: JSON.stringify(body),
        }),
      );
    assert.equal((await post(payload, { Origin: "https://foreign.test" })).status, 403);
    assert.equal((await post({ ...payload, path: "/profile" })).status, 400);
    assert.equal((await post({ ...payload, visitorId: "invalid" })).status, 400);
    assert.equal((await post(null)).status, 400);
    assert.equal((await post(payload, { dnt: "1" })).status, 204);
    assert.equal((await post(payload)).status, 204);
    assert.equal((await post(payload)).status, 204);
    const [dedup] = await database
      .select({ total: count() })
      .from(schema.siteAnalytics)
      .where(eq(schema.siteAnalytics.id, payload.id));
    assert.equal(dedup.total, 1, "Repeated delivery cannot duplicate a page view");
    const trackedVisitor = randomUUID();
    await registrationTracking.recordRegistrationAnalytics(
      new Request(origin, { headers: { "x-analytics-visitor": trackedVisitor } }),
      events[1].id,
    );
    const trusted = await database
      .select()
      .from(schema.siteAnalytics)
      .where(eq(schema.siteAnalytics.visitorId, trackedVisitor));
    assert.equal(trusted[0].kind, "registration_success");
    assert.equal(trusted[0].path, eventPath);
    const limitedVisitor = randomUUID();
    await database
      .insert(schema.siteAnalytics)
      .values(
        Array.from({ length: 120 }, () =>
          view(limitedVisitor, "/", "page_view", now.toISOString()),
        ),
      );
    assert.equal(
      (await post({ ...payload, id: randomUUID(), visitorId: limitedVisitor })).status,
      429,
    );
    console.log(
      "PASS: analytics migrations, period filters, unique/repeat participants, Kyiv buckets, occupancy, conversion deduplication, origin/privacy validation and admin permissions.",
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
