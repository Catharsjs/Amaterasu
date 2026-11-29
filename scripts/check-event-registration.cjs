/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real routes and PostgreSQL transactions in isolation. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq, and } = require("drizzle-orm");
let database,
  identity = null;
const origin = "https://registration.test";
let mediaStored = 0;
const cache = new Map();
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
    if (target === path.resolve("app/lib/cms/media-storage"))
      return {
        storeMedia: async (_bytes, extension) => {
          mediaStored++;
          return `/api/media/11111111-1111-4111-8111-111111111111.${extension}`;
        },
      };
    if (target === path.resolve("app/lib/auth"))
      return { getCurrentUser: async () => identity, requireAdminSecurity: async () => null };
    if (target === path.resolve("app/lib/analytics/registration-server"))
      return { recordRegistrationAnalytics: async () => {} };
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
      process: {
        env: {
          NODE_ENV: "test",
          AUTH_SECRET: "registration-test-only-secret-".repeat(3),
          PUBLIC_SITE_URL: origin,
        },
      },
      Date,
      Buffer,
      Request,
      Response,
      Headers,
      URL,
      TextDecoder,
      Uint8Array,
      setTimeout,
      clearTimeout,
      console: { info() {}, error: console.error },
    },
    { filename: file },
  );
  return testModule.exports;
}
const request = (body, url = "/api/profile/teams", suppliedOrigin = origin) =>
  new Request(origin + url, {
    method: "POST",
    headers: { Origin: suppliedOrigin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const context = (id) => ({ params: Promise.resolve({ id: String(id) }) });
async function main() {
  const client = new PGlite();
  try {
    for (const name of fs
      .readdirSync("drizzle-pg")
      .filter((file) => file.endsWith(".sql"))
      .sort())
      await client.exec(fs.readFileSync(path.join("drizzle-pg", name), "utf8"));
    database = drizzle(client);
    const execute = database.execute.bind(database);
    database.execute = async (...args) => (await execute(...args)).rows;
    const schema = load("db/schema.ts");
    const model = load("app/lib/events/team-registration-model.ts");
    const settings = load("app/lib/events/registration-model.ts");
    const api = load("app/api/events/[id]/registrations/route.ts");
    const profileApi = load("app/api/profile/teams/route.ts");
    const historyApi = load("app/api/profile/events/route.ts");
    const adminApi = load("app/api/admin/event-registrations/route.ts");
    const mediaApi = load("app/api/profile/team-media/route.ts");
    const people = await database
      .insert(schema.users)
      .values(
        Array.from({ length: 18 }, (_, index) => ({
          email: `player${index}@example.test`,
          firstName: "Player",
          lastName: "Test",
          nickname: `Player${index}`,
          displayName: `Player ${index}`,
          emailVerified: true,
          passwordHash: "test-only",
        })),
      )
      .returning();
    const player = (person) => ({
      firstName: person.firstName,
      nickname: person.nickname,
      lastName: person.lastName,
      email: person.email,
      discord: `discord-${person.id}`,
      telegram: `@telegram${person.id}`,
      photoUrl: "",
    });
    let serial = 0;
    const createEvent = async (changes = {}) =>
      (
        await database
          .insert(schema.siteContent)
          .values({
            kind: "events",
            visible: true,
            sortOrder: serial++,
            data: {
              name: "Original event",
              nameEn: "Original event",
              eventType: "tournament",
              discipline: "dota2",
              status: "registration",
              currentStage: "registration",
              dateMode: "scheduled",
              startDate: "2099-11-30",
              startTime: "12:00",
              registrationMode: "solo",
              participantCount: "4",
              ...changes,
            },
          })
          .returning()
      )[0];
    const body = (start = 0, length = 5, name = "Team Alpha") => ({
      action: "team",
      teamName: name,
      logoUrl: "/api/media/11111111-1111-4111-8111-111111111111.png",
      players: people.slice(start, start + length).map(player),
      acceptedRules: true,
    });
    const post = async (event, user, payload, suppliedOrigin) => {
      identity = user;
      return api.POST(
        request(payload, `/api/events/${event.id}/registrations`, suppliedOrigin),
        context(event.id),
      );
    };
    const entries = async (event) =>
      database
        .select()
        .from(schema.eventRegistrations)
        .where(eq(schema.eventRegistrations.eventKey, event.id));
    const invites = async (event) =>
      (
        await database
          .select()
          .from(schema.eventInvitations)
          .where(eq(schema.eventInvitations.eventKey, event.id))
      ).sort((a, b) => a.slot - b.slot);
    const respond = async (user, id, action = "accept", consent = true) => {
      identity = user;
      return profileApi.POST(request({ id, action, acceptedRules: consent }));
    };
    const budget = () => database.delete(schema.authRateLimits);

    assert.equal(
      settings.registrationSettings({ eventType: "tournament", registrationMode: "solo" }).mode,
      "team",
    );
    assert.equal(
      settings.registrationSettings({ eventType: "pubstomp", registrationMode: "team" }).mode,
      "solo",
    );
    assert.equal(
      settings.registrationOpen({ eventType: "event", status: "registration", dateMode: "soon" }),
      true,
    );
    assert.equal(
      settings.registrationOpen({
        eventType: "tournament",
        status: "registration",
        dateMode: "soon",
      }),
      true,
    );
    assert.equal(settings.eventStartTime({ startDate: "2026-02-30", startTime: "12:00" }), null);
    for (const count of [0, 1, 4, 8])
      assert.throws(() => model.teamRegistrationInput(body(0, count)));
    for (const key of ["firstName", "lastName", "nickname", "email", "discord", "telegram"]) {
      const invalid = body();
      invalid.players[2][key] = "";
      assert.throws(() => model.teamRegistrationInput(invalid));
    }
    const duplicate = body();
    duplicate.players[1].email = duplicate.players[0].email.toUpperCase();
    assert.throws(() => model.teamRegistrationInput(duplicate));
    assert.throws(() => model.registrationImageUrl("javascript:alert(1)"));
    assert.throws(() => model.registrationImageUrl("//foreign.test/photo.png"));
    assert.throws(() => model.registrationImageUrl("https://user:pass@foreign.test/photo.png"));
    const event = await createEvent();
    assert.equal((await post(event, people[0], { ...body(), logoUrl: "" })).status, 400);
    assert.equal((await post(event, null, body())).status, 401);
    assert.equal((await post(event, people[0], body(), "https://foreign.test")).status, 403);
    assert.equal(
      (await post(event, people[0], { ...body(), action: "solo", players: [player(people[0])] }))
        .status,
      400,
    );
    assert.equal((await post(event, people[0], { ...body(), acceptedRules: false })).status, 400);
    const forged = body();
    forged.players[0].email = people[17].email;
    assert.equal((await post(event, people[0], forged)).status, 400);

    let response = await post(event, people[0], body(0, 7));
    assert.equal(response.status, 200);
    const submitted = await response.json();
    assert.equal(submitted.status, "pending");
    assert.equal((await entries(event)).length, 0);
    let requests = await invites(event);
    assert.equal(requests.length, 7);
    assert.equal(requests[0].status, "accepted");
    identity = { ...people[0], role: "admin" };
    const adminPending = await (
      await adminApi.GET(new Request(`${origin}/api/admin/event-registrations?eventId=${event.id}`))
    ).json();
    assert.equal(adminPending.teams[0].status, "pending");
    assert.equal(adminPending.invitations.length, 7);
    identity = null;
    const anonymous = await (await api.GET(new Request(origin), context(event.id))).json();
    assert.equal(anonymous.teams.length, 0);
    assert.ok(!JSON.stringify(anonymous).includes("@example.test"));
    identity = people[1];
    let profile = await (await profileApi.GET()).json();
    assert.equal(profile.requests.length, 1);
    assert.equal(profile.requests[0].player.email, people[1].email);
    assert.ok(!JSON.stringify(profile).includes(people[2].email));
    assert.equal((await respond(people[17], requests[1].id)).status, 404);
    assert.equal((await respond(people[1], requests[1].id, "accept", false)).status, 400);
    for (let i = 1; i <= 3; i++)
      assert.equal((await respond(people[i], requests[i].id)).status, 200);
    assert.equal((await entries(event)).length, 0);
    assert.equal((await respond(people[4], requests[4].id)).status, 200);
    assert.equal((await entries(event)).length, 5);
    assert.equal(
      (
        await database
          .select()
          .from(schema.eventTeams)
          .where(eq(schema.eventTeams.id, submitted.teamId))
      )[0].status,
      "confirmed",
    );
    assert.equal((await respond(people[4], requests[4].id)).status, 409);
    assert.equal((await respond(people[5], requests[5].id)).status, 200);
    assert.equal((await entries(event)).filter((row) => row.playerSnapshot.reserve).length, 1);
    assert.equal((await respond(people[6], requests[6].id, "decline")).status, 200);
    assert.equal((await entries(event)).length, 6);
    identity = null;
    const confirmed = await (await api.GET(new Request(origin), context(event.id))).json();
    assert.equal(confirmed.teams.length, 1);
    assert.equal(confirmed.teams[0].members.length, 6);
    assert.ok(!JSON.stringify(confirmed).includes("@example.test"));
    assert.ok(!JSON.stringify(confirmed).includes("discord-"));
    assert.ok(!JSON.stringify(confirmed).includes("@telegram"));
    identity = people[1];
    profile = await (await profileApi.GET()).json();
    assert.equal(profile.teams.length, 1);
    assert.equal(profile.teams[0].roster.length, 0);
    identity = people[0];
    profile = await (await profileApi.GET()).json();
    assert.equal(profile.teams[0].roster.length, 7);
    assert.equal((await post(event, people[0], body())).status, 409);
    await budget();

    // Pending lineups reserve only five places; a starter's refusal releases them.
    const limited = await createEvent({ participantCount: "1" });
    assert.equal((await post(limited, people[0], body(0, 7))).status, 200);
    assert.equal((await post(limited, people[7], body(7, 5, "Team Beta"))).status, 409);
    assert.equal((await respond(people[1], (await invites(limited))[1].id, "decline")).status, 200);
    assert.equal((await post(limited, people[7], body(7, 5, "Team Beta"))).status, 200);
    const pendingBeta = (
      await database
        .select()
        .from(schema.eventTeams)
        .where(
          and(eq(schema.eventTeams.eventKey, limited.id), eq(schema.eventTeams.status, "pending")),
        )
    )[0];
    assert.equal((await respond(people[0], pendingBeta.id, "cancel")).status, 404);
    assert.equal((await respond(people[7], pendingBeta.id, "cancel")).status, 200);
    assert.equal((await post(limited, people[7], body(7, 5, "Team Beta"))).status, 200);
    await budget();

    // Reuse is restricted to the captain and preserves the earlier event snapshot.
    const nextEvent = await createEvent();
    const reused = { ...body(), sourceTeamId: submitted.playerTeamId };
    assert.equal(
      (
        await post(nextEvent, people[7], {
          ...body(7, 5, "Forged ownership"),
          sourceTeamId: submitted.playerTeamId,
        })
      ).status,
      403,
    );
    assert.equal((await post(nextEvent, people[0], reused)).status, 200);
    const concurrentEvent = await createEvent();
    identity = people[0];
    const concurrent = await Promise.all([
      api.POST(request(body()), context(concurrentEvent.id)),
      api.POST(request(body()), context(concurrentEvent.id)),
    ]);
    assert.deepEqual(concurrent.map((entry) => entry.status).sort(), [200, 409]);
    await budget();

    // Invitations work for an email without an account; only its verified owner may accept.
    const lateEvent = await createEvent();
    const lateBody = body();
    lateBody.players[4] = { ...lateBody.players[4], email: "late@example.test" };
    assert.equal((await post(lateEvent, people[0], lateBody)).status, 200);
    const [late] = await database
      .insert(schema.users)
      .values({
        email: "late@example.test",
        passwordHash: "test-only",
        displayName: "Late player",
        emailVerified: false,
      })
      .returning();
    const lateRequest = (await invites(lateEvent))[4];
    assert.equal((await respond(late, lateRequest.id)).status, 401);
    await database
      .update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.id, late.id));
    assert.equal((await respond(late, lateRequest.id)).status, 200);
    await database
      .update(schema.siteContent)
      .set({ data: { ...lateEvent.data, status: "live" } })
      .where(eq(schema.siteContent.id, lateEvent.id));
    assert.equal((await respond(people[1], (await invites(lateEvent))[1].id)).status, 409);
    assert.equal((await post(lateEvent, people[7], body(7, 5, "Closed"))).status, 409);
    await budget();

    const community = await createEvent({
      eventType: "event",
      discipline: "",
      participantCount: "1",
    });
    const solo = { action: "solo", players: [player(people[0])], acceptedRules: true };
    assert.equal((await post(community, people[0], solo)).status, 200);
    assert.equal((await entries(community))[0].game, "community");
    assert.equal(
      (await post(community, people[1], { ...solo, players: [player(people[1])] })).status,
      409,
    );
    assert.equal(
      (await post(await createEvent({ eventType: "pubstomp" }), people[0], body())).status,
      400,
    );

    // A failure while committing the final lineup rolls back every player and the acceptance.
    const atomic = await createEvent();
    await database.insert(schema.gameProfiles).values(
      [0, 1].map((i) => ({
        userId: people[i].id,
        game: "dota2",
        externalId: "same-external-id",
        nickname: `Game${i}`,
      })),
    );
    assert.equal((await post(atomic, people[0], body())).status, 200);
    const atomicInvites = await invites(atomic);
    for (let i = 1; i <= 3; i++)
      assert.equal((await respond(people[i], atomicInvites[i].id)).status, 200);
    assert.equal((await respond(people[4], atomicInvites[4].id)).status, 409);
    assert.equal((await entries(atomic)).length, 0);
    assert.equal((await invites(atomic))[4].status, "pending");
    identity = people[1];
    const history = await (await historyApi.GET()).json();
    assert.ok(history.events.some((entry) => entry.eventKey === event.id));
    assert.equal(
      (await adminApi.GET(new Request(origin + "/api/admin/event-registrations"))).status,
      403,
    );
    await database.delete(schema.siteContent).where(eq(schema.siteContent.id, event.id));
    assert.equal((await entries(event))[0].eventSnapshot.name, "Original event");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU1kAAAAASUVORK5CYII=",
      "base64",
    );
    const imageRequest = (bytes, type = "image/png", headers = {}) =>
      new Request(`${origin}/api/profile/team-media`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": type, ...headers },
        body: bytes,
      });
    identity = null;
    assert.equal((await mediaApi.POST(imageRequest(png))).status, 401);
    identity = people[0];
    assert.equal(
      (await mediaApi.POST(imageRequest(png, "image/png", { Origin: "https://foreign.test" })))
        .status,
      403,
    );
    assert.equal(
      (await mediaApi.POST(imageRequest(Buffer.from("<svg/>"), "image/svg+xml"))).status,
      415,
    );
    assert.equal((await mediaApi.POST(imageRequest(Buffer.from("<svg/>")))).status, 400);
    assert.equal(
      (
        await mediaApi.POST(
          imageRequest(png, "image/png", { "Content-Length": String(10 * 1024 * 1024 + 1) }),
        )
      ).status,
      413,
    );
    assert.equal(mediaStored, 0);
    assert.equal((await mediaApi.POST(imageRequest(png))).status, 200);
    assert.equal(mediaStored, 1);
    console.log(
      "PASS: team-only tournaments, solo community events, required contacts, 5+2 rosters, verified email invitations, consent, privacy, captain ownership, reuse, capacity, refusal/cancellation, concurrency, expiry, atomic finalization and immutable history.",
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
