/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real routes and PostgreSQL transactions in isolation. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq, inArray } = require("drizzle-orm");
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
          EVENT_COMMITMENT_KEY: "synthetic-event-key-".repeat(3),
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
      if (name.startsWith("0019_")) {
        const [legacy] = (
          await client.query("SELECT id,captain_id FROM player_teams WHERE name='Legacy team'")
        ).rows;
        const [confirmed] = (
          await client.query(
            "INSERT INTO event_teams (event_key,player_team_id,name,roster_size,status,event_snapshot) VALUES (99998,$1,'Legacy confirmed',5,'confirmed','{}') RETURNING id",
            [legacy.id],
          )
        ).rows;
        await client.query(
          "INSERT INTO event_registrations (event_key,user_id,team_id,mode,game,player_snapshot,event_snapshot,rules_hash) VALUES (99998,$1,$2,'team','dota2','{}','{}','legacy-rules')",
          [legacy.captain_id, confirmed.id],
        );
      }
      await client.exec(fs.readFileSync(path.join("drizzle-pg", name), "utf8"));
    }
    const legacyCommitment = (
      await client.query("SELECT team_name,rules_hash FROM event_commitments WHERE event_key=99998")
    ).rows;
    assert.equal(legacyCommitment.length, 1);
    assert.equal(legacyCommitment[0].rules_hash, "legacy-rules");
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
        Array.from({ length: 90 }, (_, index) => ({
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
    const eventConsent = load("app/lib/events/event-consent.ts").eventConsent;
    const snapshotEvent = load("app/lib/events/registration-transaction.ts").snapshotEvent;
    const respond = async (user, id, action = "accept", consent = true) => {
      identity = user;
      const [invitation] = await database
        .select()
        .from(schema.eventInvitations)
        .where(eq(schema.eventInvitations.id, id));
      const [team] = invitation
        ? await database
            .select()
            .from(schema.eventTeams)
            .where(eq(schema.eventTeams.id, invitation.teamId))
        : [];
      return profileApi.POST(
        request({
          id,
          action,
          acceptedRules: consent,
          lockedConsent: consent,
          rulesHash: team ? eventConsent(team.eventSnapshot).rulesHash : "",
        }),
      );
    };
    const budget = () => database.delete(schema.authRateLimits);

    const call = async (user, payload) => {
      identity = user;
      if (payload.action === "save" && payload.players && !payload.invitations)
        payload = {
          ...payload,
          invitations: payload.players
            .slice(1)
            .map((player, index) => ({ slot: index + 1, email: player.email })),
        };
      // Existing scenarios isolate hourly budgets. Raw route tests below cover the minute cooldown.
      if (user && payload.invitations?.length) {
        const keys = payload.invitations.map((row) =>
          require("node:crypto")
            .createHmac("sha256", "registration-test-only-secret-".repeat(3))
            .update(`invitation-budget:cooldown:${user.id}:${row.email.toLowerCase()}`)
            .digest("hex"),
        );
        await database
          .delete(schema.teamInvitationLimits)
          .where(inArray(schema.teamInvitationLimits.email, keys));
      }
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
      call(user, {
        action: "invite-event",
        id,
        eventId: event.id,
        acceptedRules: true,
        lockedConsent: true,
        rulesHash: eventConsent(snapshotEvent(event)).rulesHash,
      });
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
    const firstEventInvite = (await invites(event)).find(
      (row) => row.teamId === entryA && row.email === people[1].email,
    );
    assert.equal((await respond(people[1], firstEventInvite.id, "accept", false)).status, 400);
    assert.equal(
      (
        await call(people[1], {
          action: "accept",
          id: firstEventInvite.id,
          acceptedRules: true,
          lockedConsent: true,
          rulesHash: "stale",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await database
          .select()
          .from(schema.eventCommitments)
          .where(eq(schema.eventCommitments.userId, people[1].id))
      ).length,
      0,
      "Failed consent never creates a commitment",
    );
    await acceptEvent(event, entryA);
    const competing = (await invites(event)).find(
      (row) => row.teamId === entryB && row.email === people[1].email,
    );
    assert.equal(
      (await respond(people[1], competing.id)).status,
      409,
      "First acceptance binds player to their team",
    );
    identity = people[1];
    profile = await (await profileApi.GET()).json();
    const blocked = profile.requests.find((row) => row.id === competing.id && row.kind === "event");
    assert.equal(blocked.canAccept, false);
    assert.equal(blocked.blockedTeam, "Original");
    assert.equal((await entries(event)).length, 0, "Acceptance does not silently register team");
    assert.equal((await finalize(event, people[0], firstId)).status, 200);
    assert.equal((await finalize(event, people[7], secondId)).status, 409);
    assert.equal((await entries(event)).length, 5);
    identity = people[1];
    assert.ok(
      (await (await profileApi.GET()).json()).requests.some((row) => row.id === competing.id),
      "Competing invitation stays visible after registration",
    );
    identity = null;
    const publicView = await (await api.GET(new Request(origin), context(event.id))).json();
    assert.ok(!JSON.stringify(publicView).includes("@example.test"));
    // A separate event verifies atomic capacity checks after every consent is ready.
    await clearBudgets();
    const secondRoster = [player(people[7]), player(people[6]), ...people.slice(8, 11).map(player)];
    assert.equal(
      (
        await call(people[7], {
          ...body(7, 5, "Competing"),
          id: secondId,
          players: secondRoster,
          action: "save",
        })
      ).status,
      200,
    );
    await acceptMembers(secondId);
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
    // Reserve membership is optional; every joined member must consent before final registration.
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
    assert.equal((await finalize(backupEvent, people[11], backupId)).status, 409);
    const lastReserve = (await invites(backupEvent)).find((row) => row.slot === 6);
    assert.equal((await respond(people[17], lastReserve.id)).status, 200);
    assert.equal((await finalize(backupEvent, people[11], backupId)).status, 200);
    assert.equal((await entries(backupEvent)).length, 7);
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
    assert.equal(
      (await call(people[1], { action: "delete", id: firstId })).status,
      409,
      "Active tournament teams cannot be deleted",
    );
    await database
      .update(schema.siteContent)
      .set({ data: { ...event.data, status: "finished" } })
      .where(eq(schema.siteContent.id, event.id));
    await database
      .update(schema.siteContent)
      .set({ data: { ...race.data, status: "finished" } })
      .where(eq(schema.siteContent.id, race.id));
    assert.equal((await call(people[1], { action: "delete", id: firstId })).status, 200);
    assert.equal((await teamRows(firstId)).length, 0);
    assert.ok(
      (
        await database
          .select()
          .from(schema.eventCommitments)
          .where(eq(schema.eventCommitments.userId, people[1].id))
      ).some((row) => row.teamKey === firstId),
      "Leaving and deleting the team cannot erase tournament commitments",
    );
    // Three invitations per recipient per rolling hour; deleting teams cannot reset the budget.
    await clearBudgets();
    const rateIds = [];
    for (let i = 0; i < 3; i++) {
      const r = await create(people[11], 11, `Rate ${i}`);
      assert.equal(r.status, 200);
      rateIds.push((await r.json()).id);
    }
    assert.equal((await create(people[11], 11, "Fourth")).status, 409);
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
    const pendingBeforeRead = (await invites(event)).length;
    await profileApi.GET();
    assert.equal(
      (await invites(event)).length,
      pendingBeforeRead,
      "GET must not perform global cleanup",
    );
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
    assert.equal((await invites(event)).length, 0);
    assert.equal((await invites(race)).length, 0);
    assert.equal(
      (await entries(race)).length,
      5,
      "Cleanup preserves confirmed participation history",
    );
    // Email-only drafts, authoritative profile fields and profile-owned uploads.
    await clearBudgets();
    const draft = (user, name, invitations = []) =>
      call(user, { action: "save", teamName: name, logoUrl: body().logoUrl, invitations });
    const emptyTeam = await draft(people[5], "Captain only");
    assert.equal(emptyTeam.status, 200);
    const emptyId = (await emptyTeam.json()).id;
    assert.equal((await teamRows(emptyId)).length, 1);
    const edited = await call(people[5], {
      action: "save",
      id: emptyId,
      teamName: "Captain only",
      logoUrl: body().logoUrl,
      invitations: [{ slot: 1, email: people[6].email.toUpperCase() }],
      players: [{ firstName: "Forged" }],
    });
    assert.equal(edited.status, 200);
    let pending = (await teamRows(emptyId)).find((row) => row.slot === 1);
    assert.equal(pending.player.firstName, "");
    await call(people[6], { action: "team-accept", id: pending.id });
    assert.equal(
      (await teamRows(emptyId)).find((row) => row.slot === 1).player.nickname,
      people[6].nickname,
    );
    const ownPhoto = "22222222-2222-4222-8222-222222222222.png";
    await database
      .insert(schema.mediaAssets)
      .values({ file: ownPhoto, ownerId: people[6].id, bytes: 100 });
    const userProfile = load("app/api/profile/route.ts");
    const patch = async (user, values) => {
      identity = user;
      return userProfile.PATCH(
        new Request(origin + "/api/profile", {
          method: "PATCH",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify({ ...player(user), ...values }),
        }),
      );
    };
    assert.equal(
      (await patch(people[6], { photoUrl: "https://external.test/photo.png" })).status,
      400,
    );
    assert.equal((await patch(people[5], { photoUrl: "/api/media/" + ownPhoto })).status, 400);
    assert.equal(
      (
        await patch(people[6], {
          firstName: "Updated",
          photoUrl: "/api/media/" + ownPhoto,
          telegram: "@ownhandle",
          discord: "ownhandle",
        })
      ).status,
      200,
    );
    pending = (await teamRows(emptyId)).find((row) => row.slot === 1);
    assert.equal(pending.player.firstName, "Updated");
    assert.equal(pending.player.telegram, "@ownhandle");
    assert.equal(pending.player.photoUrl, "/api/media/" + ownPhoto);
    assert.equal((await patch(people[6], { discord: "x".repeat(101) })).status, 400);

    // Unverified accounts can join a team, but cannot invite others or play an event.
    await clearBudgets();
    await database
      .update(schema.users)
      .set({ emailVerified: false })
      .where(eq(schema.users.id, people[50].id));
    const unverified = { ...people[50], emailVerified: false };
    assert.equal((await draft(unverified, "Unverified captain")).status, 200);
    assert.equal(
      (await draft(unverified, "Cannot invite", [{ slot: 1, email: people[51].email }])).status,
      403,
    );
    const joining = await draft(people[51], "Join without verified email", [
      { slot: 1, email: unverified.email },
    ]);
    const joiningId = (await joining.json()).id;
    const unverifiedInvite = (await teamRows(joiningId)).find((row) => row.slot === 1);
    assert.equal(
      (await call(unverified, { action: "team-accept", id: unverifiedInvite.id })).status,
      200,
    );

    // Join time, rather than roster slot, controls captain succession, including reserves.
    await clearBudgets();
    const succession = await draft(people[45], "Succession", [
      { slot: 5, email: people[46].email },
      { slot: 1, email: people[47].email },
    ]);
    const successionId = (await succession.json()).id;
    let rows = await teamRows(successionId);
    await call(people[46], { action: "team-accept", id: rows.find((row) => row.slot === 5).id });
    await database
      .update(schema.teamMembers)
      .set({ joinedAt: new Date(Date.now() - 10000) })
      .where(eq(schema.teamMembers.id, rows.find((row) => row.slot === 5).id));
    await call(people[47], { action: "team-accept", id: rows.find((row) => row.slot === 1).id });
    await call(people[45], { action: "leave", id: successionId });
    assert.equal(
      (
        await database
          .select()
          .from(schema.playerTeams)
          .where(eq(schema.playerTeams.id, successionId))
      )[0].captainId,
      people[46].id,
    );
    assert.equal((await call(people[47], { action: "delete", id: successionId })).status, 404);
    assert.equal((await call(people[46], { action: "delete", id: successionId })).status, 200);

    // Sender totals apply across different teams and unrelated recipient emails.
    await clearBudgets();
    for (let group = 0; group < 3; group++) {
      const result = await draft(
        people[41],
        `Sender budget ${group}`,
        people
          .slice(20 + group * 6, 26 + group * 6)
          .map((person, index) => ({ slot: index + 1, email: person.email })),
      );
      assert.equal(result.status, 200);
    }
    const lastBudget = await draft(people[41], "Sender last", [
      { slot: 1, email: people[38].email },
      { slot: 2, email: people[39].email },
    ]);
    assert.equal(lastBudget.status, 200);
    const lastBudgetId = (await lastBudget.json()).id;
    assert.equal(
      (
        await call(people[41], {
          action: "save",
          id: lastBudgetId,
          teamName: "Sender last",
          logoUrl: body().logoUrl,
          invitations: [
            { slot: 1, email: people[38].email },
            { slot: 2, email: people[39].email },
            { slot: 3, email: people[40].email },
          ],
        })
      ).status,
      429,
    );
    await clearBudgets();
    const globalKey = require("node:crypto")
      .createHmac("sha256", "registration-test-only-secret-".repeat(3))
      .update("invitation-budget:global")
      .digest("hex");
    await database
      .insert(schema.teamInvitationLimits)
      .values({ email: globalKey, sentAt: Array(500).fill(Date.now()) });
    assert.equal(
      (await draft(people[44], "Global blocked", [{ slot: 1, email: people[43].email }])).status,
      429,
    );
    assert.equal(
      (
        await database
          .select()
          .from(schema.playerTeams)
          .where(eq(schema.playerTeams.captainId, people[44].id))
      ).length,
      0,
      "Rate limit rejection rolls back the entire draft",
    );
    // Four memberships total (captain and player), including concurrent accept/create attempts.
    await clearBudgets();
    const limitIds = [];
    for (let i = 0; i < 3; i++) {
      const result = await draft(people[60], `Limit ${i}`);
      assert.equal(result.status, 200);
      limitIds.push((await result.json()).id);
    }
    const joinIds = [];
    for (const index of [61, 62, 63]) {
      const result = await draft(people[index], `Invitation ${index}`, [
        { slot: 1, email: people[60].email },
      ]);
      assert.equal(result.status, 200);
      const teamId = (await result.json()).id;
      joinIds.push((await teamRows(teamId)).find((row) => row.email === people[60].email).id);
    }
    assert.equal((await call(people[60], { action: "team-accept", id: joinIds[0] })).status, 200);
    assert.equal((await draft(people[60], "Fifth team")).status, 409);
    assert.equal((await call(people[60], { action: "team-accept", id: joinIds[1] })).status, 409);
    identity = people[60];
    let limitProfile = await (await profileApi.GET()).json();
    assert.equal(limitProfile.membershipCount, 4);
    assert.equal(
      limitProfile.requests.find((row) => row.kind === "team" && row.id === joinIds[1]).canAccept,
      false,
    );
    await call(people[60], { action: "leave", id: limitIds[0] });
    const concurrent = await Promise.allSettled(
      joinIds.slice(1).map((id) => management.respondToTeam(people[60], id, true)),
    );
    assert.equal(
      concurrent.filter((row) => row.status === "fulfilled").length,
      1,
      "Concurrent acceptance cannot exceed 4 teams",
    );
    assert.equal(
      (
        await call(people[61], {
          action: "save",
          teamName: "Duplicate",
          logoUrl: body().logoUrl,
          invitations: [
            { slot: 1, email: "DUP@example.test" },
            { slot: 2, email: "dup@example.test" },
          ],
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(people[61], {
          action: "save",
          teamName: "Self duplicate",
          logoUrl: body().logoUrl,
          invitations: [{ slot: 1, email: people[61].email.toUpperCase() }],
        })
      ).status,
      400,
    );

    // A newly recruited reserve must join the team, consent to the event, then be swapped.
    await clearBudgets();
    const replacementTeam = await create(people[65], 65, "Replacement team");
    assert.equal(replacementTeam.status, 200);
    const replacementTeamId = (await replacementTeam.json()).id;
    await acceptMembers(replacementTeamId);
    const replacementEvent = await createEvent();
    const replacementEntry = await (
      await invite(people[65], replacementTeamId, replacementEvent)
    ).json();
    await acceptEvent(replacementEvent, replacementEntry.id);
    assert.equal((await finalize(replacementEvent, people[65], replacementTeamId)).status, 200);
    const invitations = people
      .slice(66, 70)
      .map((person, index) => ({ slot: index + 1, email: person.email }));
    invitations.push({ slot: 5, email: people[70].email });
    assert.equal(
      (
        await call(people[65], {
          action: "save",
          id: replacementTeamId,
          teamName: "Replacement team",
          logoUrl: body().logoUrl,
          invitations,
        })
      ).status,
      200,
    );
    const reserveMember = (await teamRows(replacementTeamId)).find((row) => row.slot === 5);
    assert.equal(
      (
        await call(people[65], {
          action: "invite-reserve",
          id: replacementEntry.id,
          memberId: reserveMember.id,
        })
      ).status,
      409,
      "Team membership must precede tournament invitation",
    );
    await call(people[70], { action: "team-accept", id: reserveMember.id });
    assert.equal(
      (
        await call(people[65], {
          action: "invite-reserve",
          id: replacementEntry.id,
          memberId: reserveMember.id,
        })
      ).status,
      200,
    );
    await database
      .update(schema.siteContent)
      .set({
        data: {
          ...replacementEvent.data,
          stageRegistrationCloseDate: "2000-01-01",
          stageRegistrationCloseTime: "12:00",
        },
      })
      .where(eq(schema.siteContent.id, replacementEvent.id));
    identity = people[70];
    let replacementProfile = await (await profileApi.GET()).json();
    const reserveRequest = replacementProfile.requests.find(
      (row) => row.kind === "event" && row.eventKey === replacementEvent.id,
    );
    assert.ok(
      reserveRequest.open,
      "Replacement invitations survive the normal registration deadline",
    );
    await cleanupEventInvitations({ begin: async (callback) => callback(tagged) });
    assert.ok(
      (await invites(replacementEvent)).some((row) => row.id === reserveRequest.id),
      "Maintenance preserves valid replacement invitations",
    );
    assert.equal((await respond(people[70], reserveRequest.id, "accept", false)).status, 400);
    assert.equal((await respond(people[70], reserveRequest.id)).status, 200);
    const registered = await entries(replacementEvent);
    const absent = registered.find((row) => row.userId === people[66].id),
      reservePlayer = registered.find((row) => row.userId === people[70].id);
    assert.equal(reservePlayer.playerSnapshot.reserve, true);
    assert.equal(registered.filter((row) => !row.playerSnapshot.reserve).length, 5);
    assert.equal(
      (
        await call(people[67], {
          action: "swap-event",
          id: replacementEntry.id,
          starterId: absent.id,
          reserveId: reservePlayer.id,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call(people[65], {
          action: "swap-event",
          id: replacementEntry.id,
          starterId: absent.id,
          reserveId: reservePlayer.id,
        })
      ).status,
      200,
    );
    let afterSwap = await entries(replacementEvent);
    assert.equal(afterSwap.find((row) => row.id === absent.id).playerSnapshot.noShow, true);
    assert.equal(afterSwap.find((row) => row.id === absent.id).playerSnapshot.reserve, true);
    assert.equal(afterSwap.filter((row) => !row.playerSnapshot.reserve).length, 5);
    assert.equal(
      (await call(people[66], { action: "leave", id: replacementTeamId })).status,
      409,
      "No-show remains a reserve until tournament end",
    );
    assert.equal(
      (
        await call(people[65], {
          action: "save",
          id: replacementTeamId,
          teamName: "Replacement team",
          logoUrl: body().logoUrl,
          invitations: invitations.filter((row) => row.email !== people[66].email),
        })
      ).status,
      409,
      "Captain cannot remove the locked no-show",
    );
    assert.equal(
      (
        await call(people[65], {
          action: "swap-event",
          id: replacementEntry.id,
          starterId: reservePlayer.id,
          reserveId: absent.id,
        })
      ).status,
      400,
      "A locked no-show cannot return as an eligible substitute",
    );
    const captainRows = await teamRows(replacementTeamId);
    assert.equal(
      (
        await call(people[65], {
          action: "remove-player",
          id: replacementTeamId,
          memberId: captainRows.find((row) => row.email === people[66].email).id,
        })
      ).status,
      409,
      "Immediate removal preserves the locked no-show restriction",
    );
    assert.equal(
      (
        await call(people[67], {
          action: "transfer-captain",
          id: replacementTeamId,
          memberId: reserveMember.id,
        })
      ).status,
      404,
    );
    await database
      .update(schema.users)
      .set({ emailVerified: false })
      .where(eq(schema.users.email, reserveMember.email));
    assert.equal(
      (
        await call(people[65], {
          action: "transfer-captain",
          id: replacementTeamId,
          memberId: reserveMember.id,
        })
      ).status,
      403,
      "Captain transfer requires the target's verified email",
    );
    await database
      .update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.email, reserveMember.email));
    assert.equal(
      (
        await call(people[65], {
          action: "transfer-captain",
          id: replacementTeamId,
          memberId: reserveMember.id,
        })
      ).status,
      200,
    );
    assert.equal(
      (await teamRows(replacementTeamId)).find((row) => row.id === reserveMember.id).slot,
      5,
      "Captain transfer does not change positions",
    );
    assert.equal(
      (
        await call(people[65], {
          action: "swap-team",
          id: replacementTeamId,
          starterId: captainRows.find((row) => row.slot === 0).id,
          reserveId: reserveMember.id,
        })
      ).status,
      404,
      "Previous captain loses permissions",
    );
    assert.equal(
      (
        await call(people[70], {
          action: "swap-team",
          id: replacementTeamId,
          starterId: captainRows.find((row) => row.slot === 0).id,
          reserveId: reserveMember.id,
        })
      ).status,
      200,
    );
    assert.equal(
      (await entries(replacementEvent)).find((row) => row.id === absent.id).playerSnapshot.noShow,
      true,
      "Global changes do not rewrite tournament lineups",
    );
    await database
      .update(schema.siteContent)
      .set({ data: { ...replacementEvent.data, startDate: "2000-01-01" } })
      .where(eq(schema.siteContent.id, replacementEvent.id));
    assert.equal(
      (
        await call(people[70], {
          action: "swap-event",
          id: replacementEntry.id,
          starterId: reservePlayer.id,
          reserveId: absent.id,
        })
      ).status,
      409,
      "Substitution closes at tournament start",
    );
    await database
      .update(schema.siteContent)
      .set({ data: { ...replacementEvent.data, status: "finished" } })
      .where(eq(schema.siteContent.id, replacementEvent.id));
    assert.equal((await call(people[66], { action: "leave", id: replacementTeamId })).status, 200);
    // Real invite-card endpoint: persistence, minute cooldown and hourly attempts.
    await clearBudgets();
    identity = people[80];
    const invitationBody = {
      action: "invite-player",
      slot: 1,
      teamName: "Card invitations",
      logoUrl: body().logoUrl,
      invitations: [{ slot: 1, email: people[81].email }],
    };
    const firstCardInvite = await profileApi.POST(request(invitationBody));
    assert.equal(firstCardInvite.status, 200);
    invitationBody.id = (await firstCardInvite.json()).id;
    let cooldownResponse = await profileApi.POST(request(invitationBody));
    assert.equal(cooldownResponse.status, 429);
    const cooldownError = await cooldownResponse.json();
    assert.equal(cooldownError.code, "invitationCooldown");
    assert.ok(cooldownError.retryAt > Date.now());
    assert.ok(Number(cooldownResponse.headers.get("Retry-After")) > 0);
    const cooldownKey = require("node:crypto")
      .createHmac("sha256", "registration-test-only-secret-".repeat(3))
      .update(`invitation-budget:cooldown:${people[80].id}:${people[81].email}`)
      .digest("hex");
    for (let sent = 1; sent < 3; sent++) {
      await database
        .update(schema.teamInvitationLimits)
        .set({ sentAt: Array(sent).fill(Date.now() - 60001) })
        .where(eq(schema.teamInvitationLimits.email, cooldownKey));
      assert.equal((await profileApi.POST(request(invitationBody))).status, 200);
    }
    await database
      .update(schema.teamInvitationLimits)
      .set({ sentAt: Array(3).fill(Date.now() - 60001) })
      .where(eq(schema.teamInvitationLimits.email, cooldownKey));
    cooldownResponse = await profileApi.POST(request(invitationBody));
    assert.equal(cooldownResponse.status, 429);
    assert.equal((await cooldownResponse.json()).code, "invitations");
    assert.equal(
      (await teamRows(invitationBody.id)).length,
      2,
      "Resends never duplicate teams or players",
    );
    // Gather from the registration page: selection/invitations do not mean consent or registration.
    await clearBudgets();
    const gatheredDraft = await create(people[82], 82, "Gathered team", {
      players: body(82, 7).players,
    });
    assert.equal(gatheredDraft.status, 200);
    const gatheredTeamId = (await gatheredDraft.json()).id;
    const gatheredEvent = await createEvent({
      participantCount: "1",
      conditionsUk: "Conditions",
      regulationsUk: "Regulations",
    });
    const gather = () =>
      call(people[82], { action: "gather-team", id: gatheredTeamId, eventId: gatheredEvent.id });
    assert.equal((await gather()).status, 409, "Incomplete/unaccepted teams cannot be gathered");
    await acceptMembers(gatheredTeamId);
    assert.equal(
      (
        await call(people[83], {
          action: "gather-team",
          id: gatheredTeamId,
          eventId: gatheredEvent.id,
        })
      ).status,
      404,
    );
    await database
      .update(schema.users)
      .set({ emailVerified: false })
      .where(eq(schema.users.id, people[88].id));
    assert.equal((await gather()).status, 409, "Every joined reserve must also be verified");
    await database
      .update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.id, people[88].id));
    const gathered = await gather();
    assert.equal(gathered.status, 200);
    const gatheredEntryId = (await gathered.json()).id;
    const gatheredInvites = await invites(gatheredEvent);
    assert.equal(gatheredInvites.length, 7);
    assert.ok(gatheredInvites.every((row) => row.status === "pending"));
    assert.equal(
      (await entries(gatheredEvent)).length,
      0,
      "Gathering never reserves a tournament place",
    );
    assert.equal(
      (
        await database
          .select()
          .from(schema.eventCommitments)
          .where(eq(schema.eventCommitments.eventKey, gatheredEvent.id))
      ).length,
      0,
      "Gathering never implies anyone's consent",
    );
    const duplicateGather = await gather();
    assert.equal((await duplicateGather.json()).id, gatheredEntryId);
    assert.deepEqual(
      (await invites(gatheredEvent)).map((row) => row.id),
      gatheredInvites.map((row) => row.id),
    );
    identity = people[83];
    const gatheredProfile = await (await profileApi.GET()).json();
    assert.ok(
      gatheredProfile.requests.some(
        (row) => row.kind === "event" && row.eventKey === gatheredEvent.id && row.canAccept,
      ),
    );
    const gatheredProof = {
      action: "team",
      sourceTeamId: gatheredTeamId,
      acceptedRules: true,
      lockedConsent: true,
      rulesHash: eventConsent(snapshotEvent(gatheredEvent)).rulesHash,
    };
    assert.equal(
      (await post(gatheredEvent, people[82], { ...gatheredProof, lockedConsent: false })).status,
      400,
    );
    assert.equal(
      (await post(gatheredEvent, people[82], gatheredProof)).status,
      409,
      "Captain consent cannot replace teammate confirmations",
    );
    assert.equal(
      (
        await database
          .select()
          .from(schema.eventCommitments)
          .where(eq(schema.eventCommitments.eventKey, gatheredEvent.id))
      ).length,
      0,
      "Failed finalization rolls back captain consent",
    );
    for (const request of gatheredInvites.filter((row) => row.slot > 0 && row.slot < 6))
      assert.equal(
        (
          await respond(
            people.find((person) => person.email === request.email),
            request.id,
          )
        ).status,
        200,
      );
    assert.equal(
      (await post(gatheredEvent, people[82], gatheredProof)).status,
      409,
      "Joined reserves also confirm participation",
    );
    const finalReserve = gatheredInvites.find((row) => row.slot === 6);
    assert.equal((await respond(people[88], finalReserve.id, "decline")).status, 200);
    assert.equal((await gather()).status, 200);
    assert.equal(
      (await invites(gatheredEvent)).filter((row) => row.status === "accepted").length,
      5,
      "Resending preserves existing confirmations",
    );
    assert.equal((await respond(people[88], finalReserve.id, "accept", false)).status, 400);
    assert.equal((await respond(people[88], finalReserve.id)).status, 200);
    const captainRequest = gatheredInvites.find((row) => row.slot === 0);
    assert.equal((await respond(people[82], captainRequest.id, "decline")).status, 200);
    assert.equal(
      (await post(gatheredEvent, people[82], { ...gatheredProof, rulesHash: "stale" })).status,
      409,
    );
    assert.equal((await post(gatheredEvent, people[82], gatheredProof)).status, 200);
    assert.equal((await entries(gatheredEvent)).length, 7);
    assert.equal((await post(gatheredEvent, people[82], gatheredProof)).status, 409);
    const removalRows = await teamRows(gatheredTeamId);
    const removedMember = removalRows.find((row) => row.email === people[83].email);
    assert.equal(
      (
        await call(people[83], {
          action: "remove-player",
          id: gatheredTeamId,
          memberId: removedMember.id,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call(people[82], {
          action: "remove-player",
          id: gatheredTeamId,
          memberId: removalRows.find((row) => row.email === people[82].email).id,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(people[82], {
          action: "remove-player",
          id: gatheredTeamId,
          memberId: removedMember.id,
        })
      ).status,
      200,
    );
    assert.ok(
      !(await teamRows(gatheredTeamId)).some((row) => row.id === removedMember.id),
      "Removal is persisted without saving the editor",
    );
    assert.equal(
      (await entries(gatheredEvent)).length,
      7,
      "Global team removal does not rewrite a confirmed event roster",
    );
    assert.equal(
      (
        await database
          .select()
          .from(schema.eventCommitments)
          .where(eq(schema.eventCommitments.eventKey, gatheredEvent.id))
      ).length,
      7,
      "Tournament commitments survive global team removal",
    );
    await clearBudgets();
    const removalDraft = await create(people[89], 83, "Removal before registration");
    assert.equal(removalDraft.status, 200);
    const removalTeamId = (await removalDraft.json()).id;
    await acceptMembers(removalTeamId);
    const removalEvent = await createEvent();
    assert.equal(
      (
        await call(people[89], {
          action: "gather-team",
          id: removalTeamId,
          eventId: removalEvent.id,
        })
      ).status,
      200,
    );
    const pendingRemoval = (await teamRows(removalTeamId)).find(
      (row) => row.email === people[84].email,
    );
    assert.equal(
      (
        await call(people[89], {
          action: "remove-player",
          id: removalTeamId,
          memberId: pendingRemoval.id,
        })
      ).status,
      200,
    );
    assert.equal(
      (await invites(removalEvent)).length,
      0,
      "A changed pending roster invalidates its old participation requests",
    );
    assert.equal(
      (
        await database
          .select()
          .from(schema.playerTeams)
          .where(eq(schema.playerTeams.id, removalTeamId))
      )[0].roster.length,
      4,
    );
    console.log(
      "PASS: immediate member removal, no-show preservation, confirmed event roster retention and pending invitation invalidation.",
    );
    console.log(
      "PASS: registration-page gathering, complete verified roster, pending requests, idempotent/resend-safe invitations, every player consent and atomic captain consent/finalization.",
    );
    console.log(
      "PASS: card invitations, durable 60-second cooldown, Retry-After, three sends/hour and safe resends.",
    );
    console.log(
      "PASS: four-team cap, concurrent invitation acceptance, duplicate emails, explicit captain transfer, recruitment then event consent, replacement deadline/cleanup, atomic no-show substitution, permanent event commitment and independent tournament/global lineups.",
    );
    console.log(
      "PASS: email-only teams, profile ownership and propagation, optional contacts/photo, unverified membership, earliest-joined succession, separate rules/lock consent, immutable per-event team commitments and sender/recipient/global invitation limits.",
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
