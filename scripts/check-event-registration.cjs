/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real routes and PostgreSQL transactions in isolation. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq } = require("drizzle-orm");
let database,
  identity = null;
const origin = "https://registration.test";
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
      .sort()) {
      if (name.startsWith("0017_")) {
        const legacyPlayer = {
          firstName: "Legacy",
          nickname: "LegacyMate",
          lastName: "Player",
          email: "legacy-mate@example.test",
          discord: "legacy",
          telegram: "@legacy",
          photoUrl: "",
        };
        const captainPlayer = {
          ...legacyPlayer,
          nickname: "LegacyCaptain",
          email: "legacy-captain@example.test",
        };
        const captain = (
          await client.query(
            "INSERT INTO users (email,password_hash,email_verified,display_name) VALUES ($1,'test',true,'Legacy') RETURNING id",
            [captainPlayer.email],
          )
        ).rows[0];
        const mate = (
          await client.query(
            "INSERT INTO users (email,password_hash,email_verified,display_name) VALUES ($1,'test',true,'Legacy') RETURNING id",
            [legacyPlayer.email],
          )
        ).rows[0];
        const team = (
          await client.query(
            "INSERT INTO player_teams (captain_id,name,roster) VALUES ($1,'Legacy team',$2) RETURNING id",
            [captain.id, JSON.stringify([captainPlayer, legacyPlayer])],
          )
        ).rows[0];
        const entry = (
          await client.query(
            "INSERT INTO event_teams (event_key,player_team_id,name,roster_size,status,event_snapshot) VALUES (99999,$1,'Legacy team',5,'pending','{}') RETURNING id",
            [team.id],
          )
        ).rows[0];
        await client.query(
          "INSERT INTO event_invitations (event_key,team_id,email,user_id,slot,status,player) VALUES (99999,$1,$2,$3,1,'accepted',$4)",
          [entry.id, legacyPlayer.email, mate.id, JSON.stringify(legacyPlayer)],
        );
      }
      await client.exec(fs.readFileSync(path.join("drizzle-pg", name), "utf8"));
    }
    const migrated = await client.query(
      "SELECT status FROM team_members WHERE email LIKE 'legacy-%' ORDER BY slot",
    );
    assert.equal(migrated.rows.length, 2);
    assert.ok(
      migrated.rows.every((row) => row.status === "accepted"),
      "Existing consent for the current verified roster survives migration",
    );
    assert.equal(
      (await client.query("SELECT status FROM event_teams WHERE event_key=99999")).rows[0].status,
      "cancelled",
    );
    assert.equal(
      (await client.query("SELECT * FROM event_invitations WHERE event_key=99999")).rows.length,
      0,
    );
    database = drizzle(client);
    const execute = database.execute.bind(database);
    database.execute = async (...args) => (await execute(...args)).rows;
    const schema = load("db/schema.ts");
    const model = load("app/lib/events/team-registration-model.ts");
    const settings = load("app/lib/events/registration-model.ts");
    const api = load("app/api/events/[id]/registrations/route.ts");
    const profileApi = load("app/api/profile/teams/route.ts");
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

    const call = async (user, payload) => {
      identity = user;
      return profileApi.POST(request(payload));
    };
    const create = (user, start, name, extra = {}) =>
      call(user, { ...body(start, 5, name), action: "save", ...extra });
    const teamRows = (id) =>
      database.select().from(schema.teamMembers).where(eq(schema.teamMembers.teamId, id));
    const acceptMembers = async (id) => {
      for (const member of await teamRows(id)) {
        if (member.status !== "pending") continue;
        const user = people.find((person) => person.email === member.email);
        assert.equal((await call(user, { action: "team-accept", id: member.id })).status, 200);
      }
    };
    const invite = async (user, id, event) =>
      call(user, { action: "invite-event", id, eventId: event.id });
    const acceptEvent = async (event, id) => {
      for (const invitation of (await invites(event)).filter(
        (row) => row.teamId === id && row.status === "pending",
      ))
        assert.equal(
          (
            await respond(
              people.find((person) => person.email === invitation.email),
              invitation.id,
            )
          ).status,
          200,
        );
    };
    const finalize = (event, user, id) =>
      post(event, user, { action: "team", sourceTeamId: id, acceptedRules: true });
    const clearBudgets = async () => {
      await budget();
      await database.delete(schema.teamInvitationLimits);
    };
    assert.equal(settings.registrationSettings({ eventType: "tournament" }).mode, "team");
    for (const key of ["firstName", "lastName", "nickname", "email", "discord", "telegram"]) {
      const invalid = body();
      invalid.players[2][key] = "";
      assert.throws(() => model.teamRegistrationInput(invalid));
    }
    assert.equal((await create(null, 0, "Unauthorized")).status, 401);
    const foreign = await profileApi.POST(
      request({ action: "save", ...body() }, "/api/profile/teams", "https://foreign.test"),
    );
    assert.equal(foreign.status, 403);
    assert.equal((await create(people[0], 0, "No logo", { logoUrl: "" })).status, 400);
    const original = await create(people[0], 0, "Original");
    assert.equal(original.status, 200);
    const firstId = (await original.json()).id;
    identity = people[1];
    let profile = await (await profileApi.GET()).json();
    assert.equal(profile.requests.filter((row) => row.kind === "team").length, 1);
    assert.ok(
      !JSON.stringify(profile).includes(people[2].email),
      "Only captain sees teammate contacts",
    );
    const firstMember = (await teamRows(firstId)).find((row) => row.slot === 1);
    assert.equal(
      (await call(people[17], { action: "team-accept", id: firstMember.id })).status,
      404,
    );
    const secondPayload = {
      ...body(7, 5, "Competing"),
      action: "save",
      players: [player(people[7]), player(people[1]), ...people.slice(8, 11).map(player)],
    };
    let second = await call(people[7], secondPayload);
    assert.equal(second.status, 200);
    const secondId = (await second.json()).id;
    identity = people[1];
    profile = await (await profileApi.GET()).json();
    assert.equal(
      profile.requests.filter((row) => row.kind === "team").length,
      2,
      "Multiple team invitations are allowed",
    );
    const event = await createEvent({ participantCount: "1" });
    assert.equal(
      (await invite(people[0], firstId, event)).status,
      409,
      "Team members must accept first",
    );
    await acceptMembers(firstId);
    await acceptMembers(secondId);
    // Saving an unchanged roster retains confirmations and does not consume invitation quota.
    assert.equal((await create(people[0], 0, "Original", { id: firstId })).status, 200);
    assert.ok((await teamRows(firstId)).every((row) => row.status === "accepted"));
    await clearBudgets();
    let invited = await invite(people[0], firstId, event);
    assert.equal(invited.status, 200);
    const entryA = (await invited.json()).id;
    invited = await invite(people[7], secondId, event);
    assert.equal(
      invited.status,
      200,
      "Pending requests reserve no capacity and do not block the same player",
    );
    const entryB = (await invited.json()).id;
    assert.equal((await entries(event)).length, 0);
    assert.equal(
      (await finalize(event, people[0], firstId)).status,
      409,
      "Tournament consent is mandatory",
    );
    assert.equal(
      (await finalize(event, people[17], firstId)).status,
      404,
      "Only captain can submit",
    );
    await acceptEvent(event, entryA);
    await acceptEvent(event, entryB);
    identity = people[7];
    profile = await (await profileApi.GET()).json();
    assert.equal(
      profile.teams.find((row) => row.id === secondId).entries.find((row) => row.id === entryB)
        .ready,
      true,
    );
    // Confirmation does not silently submit: the captain explicitly accepts rules in registration.
    assert.equal((await entries(event)).length, 0);
    assert.equal(
      (
        await post(event, people[7], {
          action: "team",
          sourceTeamId: secondId,
          acceptedRules: false,
        })
      ).status,
      400,
    );
    assert.equal((await finalize(event, people[7], secondId)).status, 200);
    assert.equal((await entries(event)).length, 5);
    assert.equal(
      (await finalize(event, people[0], firstId)).status,
      409,
      "A participant cannot register with two teams",
    );
    identity = null;
    const publicView = await (await api.GET(new Request(origin), context(event.id))).json();
    assert.ok(!JSON.stringify(publicView).includes("@example.test"));
    // A separate event verifies atomic capacity checks after every consent is ready.
    await clearBudgets();
    const race = await createEvent({ participantCount: "1" });
    const a = await (await invite(people[0], firstId, race)).json();
    const b = await (await invite(people[7], secondId, race)).json();
    await acceptEvent(race, a.id);
    await acceptEvent(race, b.id);
    const management = load("app/lib/events/team-management-server.ts");
    const parsed = (id) =>
      model.teamRegistrationInput({ action: "team", sourceTeamId: id, acceptedRules: true });
    const outcomes = await Promise.allSettled([
      management.submitTeamRegistration(race.id, people[0], parsed(firstId)),
      management.submitTeamRegistration(race.id, people[7], parsed(secondId)),
    ]);
    assert.equal(outcomes.filter((row) => row.status === "fulfilled").length, 1);
    assert.equal((await entries(race)).length, 5);
    // Reserves are optional: only consenting reserves are included in the final roster.
    await clearBudgets();
    const backupResponse = await create(people[11], 11, "With reserves", {
      players: body(11, 7).players,
    });
    assert.equal(backupResponse.status, 200);
    const backupId = (await backupResponse.json()).id;
    await acceptMembers(backupId);
    const backupEvent = await createEvent();
    const backupEntry = await (await invite(people[11], backupId, backupEvent)).json();
    assert.ok(Number.isInteger(backupEntry.id));
    for (const item of (await invites(backupEvent)).filter((row) => row.slot > 0 && row.slot <= 5))
      assert.equal(
        (
          await respond(
            people.find((person) => person.email === item.email),
            item.id,
          )
        ).status,
        200,
      );
    assert.equal((await finalize(backupEvent, people[11], backupId)).status, 200);
    assert.equal((await entries(backupEvent)).length, 6);
    // Community events retain solo registration and the participant's own contacts.
    const soloEvent = await createEvent({
      eventType: "event",
      discipline: "",
      participantCount: "4",
    });
    assert.equal(
      (
        await post(soloEvent, people[17], {
          action: "solo",
          players: [player(people[17])],
          acceptedRules: true,
        })
      ).status,
      200,
    );
    assert.equal((await entries(soloEvent)).length, 1);
    assert.equal(
      (
        await post(soloEvent, people[16], {
          action: "solo",
          players: [player(people[17])],
          acceptedRules: true,
        })
      ).status,
      400,
    );
    // Verified mail is rechecked on the server, even after prior acceptance.
    await clearBudgets();
    await database
      .update(schema.users)
      .set({ emailVerified: false })
      .where(eq(schema.users.id, people[2].id));
    const verificationEvent = await createEvent();
    assert.equal((await invite(people[0], firstId, verificationEvent)).status, 409);
    await database
      .update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.id, people[2].id));
    // Leaving revokes current membership and all pending tournament invitations immediately.
    assert.equal((await call(people[0], { action: "leave", id: firstId })).status, 200);
    identity = people[0];
    profile = await (await profileApi.GET()).json();
    assert.equal(profile.teams.length, 0);
    const [transferred] = await database
      .select()
      .from(schema.playerTeams)
      .where(eq(schema.playerTeams.id, firstId));
    assert.equal(transferred.captainId, people[1].id);
    assert.equal((await call(people[0], { action: "delete", id: firstId })).status, 404);
    assert.equal((await call(people[2], { action: "delete", id: firstId })).status, 404);
    assert.equal((await call(people[2], { action: "leave", id: firstId })).status, 200);
    identity = people[2];
    assert.equal((await (await profileApi.GET()).json()).teams.length, 0);
    assert.equal((await call(people[1], { action: "delete", id: firstId })).status, 200);
    assert.equal((await teamRows(firstId)).length, 0);
    // Three invitations per recipient per rolling hour; deleting teams cannot reset the budget.
    await clearBudgets();
    const rateIds = [];
    for (let i = 0; i < 3; i++) {
      const r = await create(people[11], 11, `Rate ${i}`);
      assert.equal(r.status, 200);
      rateIds.push((await r.json()).id);
    }
    assert.equal((await create(people[11], 11, "Fourth")).status, 429);
    assert.equal((await call(people[11], { action: "delete", id: rateIds[0] })).status, 200);
    assert.equal((await create(people[11], 11, "Still blocked")).status, 429);
    await database.update(schema.teamInvitationLimits).set({ sentAt: [Date.now() - 3600001] });
    assert.equal((await create(people[11], 11, "After one hour")).status, 200);
    // A new account with the same email does not inherit accepted team access.
    await database.delete(schema.users).where(eq(schema.users.id, people[8].id));
    const [replacement] = await database
      .insert(schema.users)
      .values({
        email: people[8].email,
        firstName: "New",
        lastName: "Account",
        nickname: "Replacement",
        displayName: "New",
        emailVerified: true,
        passwordHash: "test",
      })
      .returning();
    identity = replacement;
    assert.equal((await (await profileApi.GET()).json()).teams.length, 0);
    // Closing registration deletes all event invitations, keeping confirmed historical results.
    await database
      .update(schema.siteContent)
      .set({ data: { ...event.data, status: "finished" } })
      .where(eq(schema.siteContent.id, event.id));
    identity = people[7];
    await profileApi.GET();
    assert.equal((await invites(event)).length, 0);
    assert.equal((await entries(event)).length, 5);
    // The maintenance worker runs the same scheduling functions without Next or browser traffic.
    const { execFileSync } = require("node:child_process");
    execFileSync(process.execPath, ["scripts/build-registration-window.mjs"], { stdio: "pipe" });
    const { cleanupEventInvitations } = await import("./cleanup-event-invitations.mjs");
    const { registrationOpen: workerOpen } = await import("./registration-window.generated.mjs");
    for (const fixture of [
      event.data,
      { ...event.data, status: "finished" },
      { ...event.data, dateMode: "soon" },
      {
        ...event.data,
        stageRegistrationCloseDate: "2000-01-01",
        stageRegistrationCloseTime: "12:00",
      },
    ]) {
      assert.equal(workerOpen(fixture), settings.registrationOpen(fixture));
    }
    await database
      .update(schema.siteContent)
      .set({ data: { ...race.data, status: "finished" } })
      .where(eq(schema.siteContent.id, race.id));
    const tagged = async (strings, ...values) => {
      const text = strings.reduce(
        (sql, part, index) => sql + part + (index < values.length ? `$${index + 1}` : ""),
        "",
      );
      const result = await client.query(text, values);
      const rows = result.rows;
      rows.count = result.affectedRows ?? rows.length;
      return rows;
    };
    await cleanupEventInvitations({ begin: async (callback) => callback(tagged) });
    assert.equal((await invites(race)).length, 0);
    assert.equal(
      (await entries(race)).length,
      5,
      "Cleanup preserves confirmed participation history",
    );
    console.log(
      "PASS: independent team membership, multiple invitations, rolling recipient quota, verified email, two-stage tournament consent, captain-only finalization, atomic capacity, leave/transfer/delete, contact privacy, account reincarnation isolation and closed-event cleanup.",
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
