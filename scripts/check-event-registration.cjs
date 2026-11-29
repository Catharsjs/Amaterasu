/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real PostgreSQL queries from isolated TS modules. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq, and } = require("drizzle-orm");
const origin = "https://amaterasu.test";
const now = Date.parse("2026-11-14T10:00:00Z");
let identity = null;
let database;
const cache = new Map();
class TestDate extends Date {
  static now() {
    return now;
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
  const requireLocal = (name) => {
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
      require: requireLocal,
      process: { env: { NODE_ENV: "test", PUBLIC_SITE_URL: origin } },
      Date: TestDate,
      setTimeout,
      clearTimeout,
      TextDecoder,
      Uint8Array,
      Request,
      Response,
      URL,
      structuredClone,
      console,
    },
    { filename: file },
  );
  return testModule.exports;
}
async function main() {
  const client = new PGlite();
  try {
    for (const file of fs
      .readdirSync("drizzle-pg")
      .filter((file) => file.endsWith(".sql"))
      .sort()) {
      for (const statement of fs
        .readFileSync(path.join("drizzle-pg", file), "utf8")
        .split("--> statement-breakpoint"))
        if (statement.trim()) await client.exec(statement);
    }
    database = drizzle(client);
    const schema = load("db/schema.ts");
    const model = load("app/lib/events/registration-model.ts");
    const service = load("app/lib/events/registration-server.ts");
    const api = load("app/api/events/[id]/registrations/route.ts");
    const adminApi = load("app/api/admin/event-registrations/route.ts");
    const historyApi = load("app/api/profile/events/route.ts");
    const searchApi = load("app/api/events/[id]/players/route.ts");
    const contentApi = load("app/api/admin/content/route.ts");
    const people = [];
    for (let index = 1; index <= 12; index++) {
      const [user] = await database
        .insert(schema.users)
        .values({
          email: `player${index}@example.com`,
          passwordHash: "test-only",
          emailVerified: true,
          firstName: "Player",
          lastName: `Number${index}`,
          nickname: `Player${index}`,
          displayName: `Player ${index}`,
        })
        .returning();
      people.push(user);
      await database.insert(schema.gameProfiles).values(
        ["dota2", "cs2"].map((game) => ({
          userId: user.id,
          game,
          externalId: `${game}-${user.id}`,
          nickname: `Game${user.id}`,
        })),
      );
    }
    const eventData = {
      name: "Original tournament",
      nameEn: "Original tournament EN",
      eventType: "tournament",
      discipline: "dota2",
      tournamentFormat: "Online",
      prize: "1000",
      bannerUrl: "/assets/test.png",
      bracketFormat: "double",
      status: "registration",
      registrationMode: "both",
      teamSize: 5,
      maxParticipants: 10,
      startDate: "2027-01-20",
      startTime: "12:00",
      endDate: "2027-01-21",
      endTime: "18:00",
      descriptionUk: "Description",
      conditionsUk: "Original requirements",
      regulationsUk: "Original rules",
    };
    const createEvent = async (overrides = {}, visible = true) =>
      (
        await database
          .insert(schema.siteContent)
          .values({ kind: "events", data: { ...eventData, ...overrides }, visible })
          .returning()
      )[0];
    const context = (id) => ({ params: Promise.resolve({ id: String(id) }) });
    const request = (body, source = origin) =>
      new Request(`${origin}/api/events/1/registrations`, {
        method: "POST",
        headers: { origin: source, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const solo = {
      action: "solo",
      discord: "captain.discord",
      playerRole: "Support",
      acceptedRules: true,
    };
    const team = (ids, name = "Team Alpha") => ({
      action: "team",
      discord: "captain.discord",
      teamName: name,
      acceptedRules: true,
      members: ids.map((userId) => ({ userId, playerRole: "Player", discord: `discord${userId}` })),
    });
    const post = async (event, user, body, source = origin) => {
      identity = user;
      return api.POST(request(body, source), context(event.id));
    };
    const entries = (id) =>
      database
        .select()
        .from(schema.eventRegistrations)
        .where(eq(schema.eventRegistrations.eventKey, id));

    assert.equal(
      model.eventStartTime({ startDate: "2027-01-20", startTime: "12:00" }),
      Date.parse("2027-01-20T10:00:00Z"),
    );
    assert.equal(
      model.eventStartTime({ dateMode: "soon", startDate: "2026-01-01", startTime: "12:00" }),
      null,
    );
    assert.equal(
      model.registrationOpen({ eventType: "tournament", dateMode: "soon", status: "registration" }),
      false,
    );
    identity = { ...people[0], role: "editor" };
    for (const currentStage of ["announcement", "registration-closed", "playoffs", "grand-final"])
      assert.equal(
        model.registrationOpen({
          eventType: "tournament",
          dateMode: "soon",
          status: "registration",
          currentStage,
        }),
        false,
        `Registration closed at ${currentStage}`,
      );
    assert.equal(
      model.registrationOpen({
        eventType: "tournament",
        dateMode: "soon",
        status: "registration",
        currentStage: "registration",
      }),
      false,
    );
    const soonData = {
      name: "Soon tournament",
      eventType: "tournament",
      status: "registration",
      discipline: "dota2",
      dateMode: "soon",
      descriptionUk: "The date will be announced later",
      prize: "1000",
      bannerUrl: "/assets/test.png",
      startDate: "stale-date",
      startTime: "stale-time",
    };
    const saveEvent = (data, id) =>
      contentApi.POST(
        new Request(`${origin}/api/admin/content`, {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({
            kind: "events",
            data,
            visible: true,
            sortOrder: 0,
            ...(id ? { id } : {}),
          }),
        }),
      );
    assert.equal(
      (await saveEvent(soonData)).status,
      200,
      "Coming soon events can be published without dates",
    );
    const soonEvent = (await database.select().from(schema.siteContent)).find(
      (row) => row.data.name === "Soon tournament",
    );
    assert.ok(soonEvent);
    const scheduledStages = {
      ...soonData,
      name: "Stage schedule event",
      dateMode: "scheduled",
      currentStage: "registration",
      stageAnnouncementDate: "2027-01-01",
      stageRegistrationDate: "2027-01-05",
      stageRegistrationTime: "09:00",
      stageRegistrationCloseDate: "2027-01-10",
      stageRegistrationCloseTime: "12:00",
      stagePlayoffsDate: "2027-01-10",
      stagePlayoffsTime: "14:00",
      stageFinalDate: "2027-01-10",
      stageFinalTime: "19:00",
    };
    assert.equal(
      (await saveEvent(scheduledStages)).status,
      200,
      "Stage dates need no separate schedule fields",
    );
    const stageScheduledEvent = (await database.select().from(schema.siteContent)).find(
      (row) => row.data.name === scheduledStages.name,
    );
    const stagesModel = load("app/lib/events/event-stages.ts");
    const contentModel = load("app/lib/cms/content-model.ts");
    for (const eventType of ["tournament", "pubstomp"]) {
      const complete = {
        ...scheduledStages,
        eventType,
        location: "Kyiv",
        tournamentName: "The International 2027",
        stageMainDate: "2027-01-11",
      };
      for (const stage of stagesModel.eventStagesFor(complete)) {
        const missingDate = { ...complete, [stage.dateKey]: "" };
        const errors = contentModel.recordIssues({ ...stageScheduledEvent, data: missingDate });
        assert.ok(errors.includes(`Заповніть: ${stage.uk}`));
        const rejected = await saveEvent(missingDate, stageScheduledEvent.id);
        assert.equal(rejected.status, 400, `${eventType}: ${stage.uk} requires a date`);
        assert.ok((await rejected.json()).error.includes(stage.uk));
      }
    }
    assert.equal(stageScheduledEvent.data.startDate, "2027-01-10");
    assert.equal(stageScheduledEvent.data.startTime, "14:00");
    assert.equal(stageScheduledEvent.data.endDate, "2027-01-10");
    assert.equal(stageScheduledEvent.data.endTime, "19:00");
    for (const [currentStage, status] of [
      ["announcement", "upcoming"],
      ["registration", "registration"],
      ["registration-closed", "registration"],
      ["playoffs", "live"],
      ["grand-final", "live"],
    ]) {
      assert.equal(
        (
          await saveEvent(
            { ...scheduledStages, currentStage, status: "upcoming" },
            stageScheduledEvent.id,
          )
        ).status,
        200,
      );
      const [persisted] = await database
        .select()
        .from(schema.siteContent)
        .where(eq(schema.siteContent.id, stageScheduledEvent.id));
      assert.equal(persisted.data.status, status, `Persist the status for ${currentStage}`);
    }
    assert.equal(
      model.eventStartTime(stageScheduledEvent.data),
      Date.parse("2027-01-10T12:00:00Z"),
    );
    const deadline = Date.parse("2027-01-10T10:00:00Z");
    for (const [statusManual, expected] of [
      [true, "live"],
      [false, "registration"],
    ]) {
      assert.equal(
        (
          await saveEvent(
            { ...scheduledStages, status: "live", statusManual },
            stageScheduledEvent.id,
          )
        ).status,
        200,
      );
      const [persisted] = await database
        .select()
        .from(schema.siteContent)
        .where(eq(schema.siteContent.id, stageScheduledEvent.id));
      assert.equal(
        persisted.data.status,
        expected,
        "Persist manual choices and derive automatic statuses",
      );
    }
    assert.equal(model.registrationOpen(stageScheduledEvent.data, deadline - 1), true);
    assert.equal(model.registrationOpen(stageScheduledEvent.data, deadline), false);
    const undatedTimes = { ...scheduledStages, name: "Optional stage times" };
    for (const key of [
      "stageRegistrationTime",
      "stageRegistrationCloseTime",
      "stagePlayoffsTime",
      "stageFinalTime",
    ])
      undatedTimes[key] = "";
    assert.equal((await saveEvent(undatedTimes)).status, 200, "All stage times are optional");
    const noTimesEvent = (await database.select().from(schema.siteContent)).find(
      (row) => row.data.name === undatedTimes.name,
    );
    assert.equal(noTimesEvent.data.startTime, "00:00");
    assert.equal(noTimesEvent.data.endTime, "23:59");
    assert.equal(noTimesEvent.data.stagePlayoffsTime, "");
    assert.equal((await saveEvent({ ...scheduledStages, stageFinalTime: "25:00" })).status, 400);
    assert.equal(
      (await saveEvent({ ...scheduledStages, stageRegistrationCloseTime: "15:00" })).status,
      400,
      "Same-day stages cannot move backwards in time",
    );
    assert.equal(
      (await saveEvent({ ...scheduledStages, stageRegistrationCloseTime: "14:00" })).status,
      200,
      "Equal stage times are allowed",
    );
    const stageData = {
      ...soonData,
      currentStage: "registration",
      stageAnnouncementDate: "2027-01-01",
      stageRegistrationDate: "2027-01-05",
      stageRegistrationCloseDate: "2027-01-10",
      stagePlayoffsDate: "",
      stageFinalDate: "2027-01-20",
    };
    assert.equal((await saveEvent(stageData, soonEvent.id)).status, 200);
    const savedStages = (await database.select().from(schema.siteContent)).find(
      (row) => row.id === soonEvent.id,
    );
    for (const key of [
      "currentStage",
      "stageAnnouncementDate",
      "stageRegistrationDate",
      "stageRegistrationCloseDate",
      "stagePlayoffsDate",
      "stageFinalDate",
    ])
      assert.equal(
        savedStages.data[key],
        key === "currentStage" ? "announcement" : stageData[key],
        `Persist ${key}`,
      );
    assert.equal(
      (await saveEvent({ ...stageData, currentStage: "registration-closed" }, soonEvent.id)).status,
      200,
    );
    const closedStageRecord = (await database.select().from(schema.siteContent)).find(
      (row) => row.id === soonEvent.id,
    );
    assert.equal(closedStageRecord.data.currentStage, "announcement");
    assert.equal((await saveEvent(stageData, soonEvent.id)).status, 200);
    assert.equal(
      (await saveEvent({ ...stageData, stageFinalDate: "2027-01-02" }, soonEvent.id)).status,
      400,
    );
    assert.equal(
      (await saveEvent({ ...stageData, stageFinalDate: "2027-02-30" }, soonEvent.id)).status,
      400,
    );
    assert.equal(
      (await saveEvent({ ...stageData, currentStage: "unknown" }, soonEvent.id)).status,
      400,
    );
    const finishUndated = await saveEvent({ ...soonData, status: "finished" });
    assert.equal(finishUndated.status, 400, "An event without a date cannot be marked finished");
    assert.match((await finishUndated.json()).error, /конкретну дату початку/);
    assert.equal(soonEvent.data.teamSize, 5, "Team rosters are fixed at five players");
    const pubstompResponse = await saveEvent({
      name: "Local pubstomp",
      tournamentName: "The International 2027",
      eventType: "pubstomp",
      status: "upcoming",
      dateMode: "soon",
      descriptionUk: "Watch the finals together",
      bannerUrl: "/assets/test.png",
      location: "Kyiv, gaming club",
      discipline: "dota2",
      participantCount: "invalid-hidden-value",
      prize: "9999",
    });
    assert.equal(pubstompResponse.status, 200, "Pubstomps need no tournament settings");
    const pubstomp = (await database.select().from(schema.siteContent)).find(
      (row) => row.data.name === "Local pubstomp",
    );
    assert.equal(pubstomp.data.location, "Kyiv, gaming club");
    assert.equal(pubstomp.data.discipline, "dota2");
    assert.equal(pubstomp.data.tournamentName, "The International 2027");
    const missingTournament = await saveEvent({ ...pubstomp.data, tournamentName: "" });
    assert.equal(missingTournament.status, 400, "Pubstomps require a tournament name");
    assert.match((await missingTournament.json()).error, /Турнір/);
    assert.equal(pubstomp.data.prize, undefined);
    assert.equal(pubstomp.data.participantCount, undefined);
    assert.equal(pubstomp.data.showTypeTag, true);
    assert.equal(
      (
        await saveEvent({
          ...scheduledStages,
          name: "Scheduled pubstomp",
          tournamentName: "The International 2027",
          eventType: "pubstomp",
          location: "Kyiv, gaming club",
        })
      ).status,
      200,
      "Pubstomps accept stage dates without duplicate start/end fields",
    );
    const stagedPubstomp = (await database.select().from(schema.siteContent)).find(
      (row) => row.data.name === "Scheduled pubstomp",
    );
    assert.equal(stagedPubstomp.data.startDate, "2027-01-10");
    assert.equal(stagedPubstomp.data.startTime, "14:00");
    assert.equal(stagedPubstomp.data.stageMainDate, "2027-01-10");
    assert.equal(stagedPubstomp.data.stageMainTime, "14:00");
    assert.equal(stagedPubstomp.data.endTime, "14:00");
    const mainEventResponse = await saveEvent({
      ...scheduledStages,
      name: "Main event pubstomp",
      tournamentName: "The International 2027",
      eventType: "pubstomp",
      location: "Kyiv",
      currentStage: "grand-final",
      stageMainDate: "2027-01-11",
      stageMainTime: "18:00",
      stagePlayoffsDate: "unused-old-value",
      stageFinalDate: "unused-old-value",
    });
    assert.equal(
      mainEventResponse.status,
      200,
      "Inactive tournament stages do not affect pubstomps",
    );
    const mainEventPubstomp = (await database.select().from(schema.siteContent)).find(
      (row) => row.data.name === "Main event pubstomp",
    );
    assert.equal(mainEventPubstomp.data.currentStage, "main-event");
    assert.equal(mainEventPubstomp.data.startDate, "2027-01-11");
    assert.equal(mainEventPubstomp.data.startTime, "18:00");
    assert.equal(mainEventPubstomp.data.stagePlayoffsDate, undefined);
    assert.equal(
      model.registrationSettings({ participantCount: "4", registrationMode: "team" })
        .maxParticipants,
      20,
    );
    assert.equal(
      model.registrationSettings({ participantCount: "4", registrationMode: "solo" })
        .maxParticipants,
      4,
    );
    assert.equal(model.registrationSettings({ teamSize: 1 }).teamSize, 5);
    assert.ok(
      ["startDate", "startTime", "endDate", "endTime"].every((key) => soonEvent.data[key] === ""),
      "Discard stale dates when saving Coming soon",
    );
    assert.equal(
      (await saveEvent({ ...soonEvent.data, dateMode: "scheduled" }, soonEvent.id)).status,
      400,
    );
    assert.equal(
      (await post(soonEvent, people[10], solo)).status,
      409,
      "Coming soon events remain at announcement and cannot accept registrations",
    );
    assert.equal(
      model.registrationRemaining(now + 3600000, now, "uk"),
      "1 год. 0 хв. до кінця реєстрації",
    );
    assert.equal(model.registrationRemaining(now, now, "uk"), "Реєстрацію завершено");
    assert.equal(model.registrationRemaining(now - 60000, now, "en"), "Registration closed");
    assert.equal(
      model.eventStartTime({ startDate: "2026-07-20", startTime: "12:00" }),
      Date.parse("2026-07-20T09:00:00Z"),
    );
    assert.equal(
      model.eventStartTime({ startDate: "2026-03-29", startTime: "03:30" }),
      null,
      "Reject nonexistent Kyiv DST wall time",
    );
    const event = await createEvent();
    const defaultRulesEvent = await createEvent({ regulationsUk: "", regulationsEn: "" });
    assert.equal((await post(defaultRulesEvent, people[0], solo)).status, 200);
    const [acceptedDefaultRules] = await entries(defaultRulesEvent.id);
    assert.ok(acceptedDefaultRules.eventSnapshot.regulationsUk.includes("7. Правила Dota 2"));
    assert.ok(acceptedDefaultRules.eventSnapshot.regulationsEn.includes("7. Dota 2 rules"));
    assert.equal(acceptedDefaultRules.rulesHash.length, 64);
    const cs2RulesEvent = await createEvent({
      discipline: "cs2",
      regulationsUk: "",
      regulationsEn: "",
    });
    assert.equal((await post(cs2RulesEvent, people[0], solo)).status, 200);
    const [acceptedCs2Rules] = await entries(cs2RulesEvent.id);
    const { eventRegulations } = load("app/lib/events/event-regulations.ts");
    for (const lang of ["uk", "en"]) {
      const rules = eventRegulations(cs2RulesEvent.data, lang);
      assert.equal(
        acceptedCs2Rules.eventSnapshot[`regulations${lang === "uk" ? "Uk" : "En"}`],
        rules,
      );
      assert.ok(
        rules.includes(lang === "uk" ? "7. Правила Counter-Strike 2" : "7. Counter-Strike 2 rules"),
      );
      assert.ok(rules.includes("MR12"));
      assert.ok(rules.includes("12:12"));
      assert.ok(!/Captains Mode|Radiant|Dire|Ancient/.test(rules));
      assert.ok(!/Amaterasu|UESF|FACEIT|Logitech|TeamSpeak/.test(rules));
      assert.deepEqual(
        Array.from(rules.matchAll(/^### (\d+)\./gm), (match) => Number(match[1])),
        Array.from({ length: 12 }, (_, index) => index + 1),
      );
      const dotaRules = eventRegulations(defaultRulesEvent.data, lang);
      assert.ok(!dotaRules.includes("MR12"));
      assert.ok(dotaRules.includes("Captains Mode"));
      assert.equal(eventRegulations({ ...cs2RulesEvent.data, eventType: "pubstomp" }, lang), "");
      assert.equal(
        eventRegulations(
          {
            ...cs2RulesEvent.data,
            regulationsUk: "Custom event rules",
            regulationsEn: "Custom event rules",
          },
          lang,
        ),
        "Custom event rules",
      );
    }
    assert.ok(acceptedCs2Rules.eventSnapshot.regulationsUk.includes("внеском від команди"));
    assert.ok(acceptedCs2Rules.eventSnapshot.regulationsEn.includes("team fee"));
    assert.equal(acceptedCs2Rules.rulesHash.length, 64);
    assert.notEqual(acceptedCs2Rules.rulesHash, acceptedDefaultRules.rulesHash);
    for (const currentStage of ["announcement", "registration-closed", "playoffs", "grand-final"]) {
      const closedStage = await createEvent({ currentStage });
      assert.equal((await post(closedStage, people[0], solo)).status, 409);
      assert.equal((await entries(closedStage.id)).length, 0);
    }
    assert.equal((await post(event, people[0], solo, "https://foreign.test")).status, 403);
    assert.equal((await post(event, null, solo)).status, 401);
    assert.equal((await post(event, people[0], { ...solo, acceptedRules: false })).status, 400);
    assert.equal((await post(event, people[5], solo)).status, 200);
    assert.equal((await post(event, people[5], solo)).status, 409);
    assert.equal((await entries(event.id)).length, 1);
    const siteProfilesOnly = await createEvent();
    await database.delete(schema.gameProfiles).where(eq(schema.gameProfiles.userId, people[10].id));
    await database.delete(schema.gameProfiles).where(eq(schema.gameProfiles.userId, people[11].id));
    await database
      .update(schema.users)
      .set({ emailVerified: false })
      .where(eq(schema.users.id, people[11].id));
    assert.equal(
      (await post(siteProfilesOnly, people[11], solo)).status,
      409,
      "Unverified players cannot register",
    );
    await database
      .update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.id, people[11].id));
    assert.equal((await post(siteProfilesOnly, people[10], solo)).status, 200);
    assert.equal(
      (await post(siteProfilesOnly, people[11], solo)).status,
      200,
      "Registration links site profiles without requiring future external integrations",
    );
    for (const status of ["upcoming", "live", "finished"])
      assert.equal((await post(await createEvent({ status }), people[0], solo)).status, 409);
    assert.equal(
      (await post(await createEvent({ eventType: "pubstomp" }), people[0], solo)).status,
      409,
    );
    assert.equal(
      (await post(await createEvent({ startDate: "2026-11-13" }), people[0], solo)).status,
      409,
    );
    assert.equal((await post(await createEvent({}, false), people[0], solo)).status, 404);
    const teamEvent = await createEvent({ maxParticipants: 5 });
    const captain = people[0];
    const roster = people.slice(0, 5).map((person) => person.id);
    assert.equal((await post(teamEvent, captain, team(roster.slice(0, 4)))).status, 400);
    assert.equal((await post(teamEvent, captain, team([1, 2, 3, 4, 4]))).status, 400);
    assert.equal(
      (await post(teamEvent, captain, team([2, 3, 4, 5, 6]))).status,
      400,
      "Captain must be in the roster",
    );
    assert.equal((await post(teamEvent, captain, team([1, 2, 3, 4, 9999]))).status, 409);
    assert.equal(
      (await entries(teamEvent.id)).length,
      0,
      "An invalid roster creates no partial entries",
    );
    assert.equal((await post(teamEvent, captain, team(roster))).status, 200);
    const stored = await entries(teamEvent.id);
    assert.equal(stored.length, 5, "Captain registers every account in one submission");
    assert.equal(new Set(stored.map((entry) => entry.teamId)).size, 1);
    assert.ok(
      stored.every(
        (entry) =>
          entry.submittedById === captain.id &&
          entry.playerSnapshot.submittedBy === captain.nickname,
      ),
    );
    assert.ok(stored.every((entry) => entry.rulesHash.length === 64));
    assert.ok(
      stored.every((entry) => entry.eventSnapshot.conditionsUk.includes("від 14 років")),
      "Keep the accepted participation requirements in registration history",
    );
    assert.equal(
      (
        await post(
          teamEvent,
          people[5],
          team(
            people.slice(5, 10).map((person) => person.id),
            "Team Beta",
          ),
        )
      ).status,
      409,
    );
    assert.equal((await entries(teamEvent.id)).length, 5);

    identity = null;
    const publicData = await (
      await api.GET(
        new Request(`${origin}/api/events/${teamEvent.id}/registrations`),
        context(teamEvent.id),
      )
    ).json();
    assert.equal(publicData.teams[0].members.length, 5);
    assert.equal(publicData.mine, null);
    assert.ok(!JSON.stringify(publicData).includes("@example.com"));
    assert.ok(!JSON.stringify(publicData).includes("captain.discord"));
    assert.equal(
      (await adminApi.GET(new Request(`${origin}/api/admin/event-registrations`))).status,
      403,
    );
    identity = people[1];
    assert.equal(
      (await adminApi.GET(new Request(`${origin}/api/admin/event-registrations`))).status,
      403,
    );
    const memberData = await (await api.GET(new Request(origin), context(teamEvent.id))).json();
    assert.equal(memberData.mine.snapshot.email, people[1].email);
    assert.equal(memberData.mine.captain, false);
    const search = await (
      await searchApi.GET(
        new Request(`${origin}/api/events/${teamEvent.id}/players?q=Player`),
        context(teamEvent.id),
      )
    ).json();
    assert.ok(search.players.some((row) => row.id === people[1].id && row.registered));
    const byPublicId = await (
      await searchApi.GET(
        new Request(`${origin}/api/events/${teamEvent.id}/players?q=%23${people[1].publicId}`),
        context(teamEvent.id),
      )
    ).json();
    assert.equal(byPublicId.players.length, 1);
    assert.equal(byPublicId.players[0].publicId, people[1].publicId);
    assert.equal(byPublicId.players[0].id, people[1].id);
    assert.ok(!JSON.stringify(search).includes("@example.com"));

    const rollbackEvent = await createEvent();
    assert.equal((await post(rollbackEvent, people[5], solo)).status, 200);
    await database
      .update(schema.gameProfiles)
      .set({ externalId: "dota2-6" })
      .where(
        and(eq(schema.gameProfiles.userId, people[2].id), eq(schema.gameProfiles.game, "dota2")),
      );
    assert.equal((await post(rollbackEvent, captain, team(roster, "Atomic roster"))).status, 409);
    assert.equal((await entries(rollbackEvent.id)).length, 1);
    assert.equal(
      (
        await database
          .select()
          .from(schema.eventTeams)
          .where(eq(schema.eventTeams.eventKey, rollbackEvent.id))
      ).length,
      0,
      "Unique game ID failure rolls back the entire team",
    );
    await database
      .update(schema.gameProfiles)
      .set({ externalId: "dota2-3" })
      .where(
        and(eq(schema.gameProfiles.userId, people[2].id), eq(schema.gameProfiles.game, "dota2")),
      );
    const capacityEvent = await createEvent({ maxParticipants: 1, registrationMode: "solo" });
    const concurrent = await Promise.allSettled([
      service.submitRegistration(capacityEvent.id, people[7], model.registrationInput(solo)),
      service.submitRegistration(capacityEvent.id, people[8], model.registrationInput(solo)),
    ]);
    assert.equal(concurrent.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal((await entries(capacityEvent.id)).length, 1);

    identity = { ...captain, role: "editor" };
    const protectedChange = await contentApi.POST(
      new Request(`${origin}/api/admin/content`, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({
          id: teamEvent.id,
          kind: "events",
          data: { ...teamEvent.data, discipline: "cs2" },
          visible: true,
          sortOrder: 0,
        }),
      }),
    );
    assert.equal(
      protectedChange.status,
      400,
      "Roster discipline cannot change after entries exist",
    );
    await database
      .update(schema.users)
      .set({ nickname: "UpdatedPlayer2", email: "updated@example.com" })
      .where(eq(schema.users.id, people[1].id));
    await database
      .update(schema.siteContent)
      .set({ data: { ...teamEvent.data, name: "Renamed event", status: "finished" } })
      .where(eq(schema.siteContent.id, teamEvent.id));
    identity = people[1];
    const history = await (await historyApi.GET()).json();
    assert.equal(history.events[0].name, "Original tournament");
    assert.equal(history.events[0].status, "finished");
    assert.equal(history.events[0].teamName, "Team Alpha");
    assert.equal(history.events[0].submittedBy, captain.nickname);
    identity = { ...captain, role: "editor" };
    const adminHistory = await (
      await adminApi.GET(
        new Request(`${origin}/api/admin/event-registrations?eventId=${teamEvent.id}`),
      )
    ).json();
    assert.equal(
      adminHistory.registrations.find((row) => row.userId === people[1].id).playerSnapshot.email,
      people[1].email,
    );
    await database.delete(schema.siteContent).where(eq(schema.siteContent.id, teamEvent.id));
    identity = people[1];
    const archived = await (await historyApi.GET()).json();
    assert.equal(archived.events[0].public, false);
    assert.equal(archived.events[0].name, "Original tournament");
    const preserved = await entries(teamEvent.id);
    assert.ok(preserved.every((entry) => entry.eventId === null));
    await database.delete(schema.users).where(eq(schema.users.id, people[1].id));
    assert.ok(
      (await entries(teamEvent.id)).some(
        (entry) => entry.userId === null && entry.playerSnapshot.nickname === "Player2",
      ),
    );
    console.log(
      "PASS: SQL migrations, solo/captain roster registration, profile links, capacity, atomic rollback, private/public access and immutable event history.",
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
