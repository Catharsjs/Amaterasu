import "server-only";
import { createHash } from "node:crypto";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventRegistrations,
  eventTeams,
  gameProfiles,
  siteContent,
  users,
  type EventPlayerSnapshot,
} from "../../../db/schema";
import type { AuthUser } from "../auth";
import { eventConditions } from "../../events/event-detail-model";
import { eventRegulations } from "./event-regulations";
import {
  RegistrationError,
  registrationOpen,
  registrationSettings,
  type RegistrationInput,
} from "./registration-model";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export async function submitRegistration(
  eventId: number,
  user: AuthUser,
  input: RegistrationInput,
) {
  return getDb().transaction(async (db) => {
    // The shared event lock serializes complete-roster submissions and capacity checks.
    const [event] = await db
      .select()
      .from(siteContent)
      .where(and(eq(siteContent.id, eventId), eq(siteContent.kind, "events")))
      .for("update");
    if (!event?.visible) throw new RegistrationError("notFound", 404);
    if (!registrationOpen(event.data)) throw new RegistrationError("closed", 409);
    const settings = registrationSettings(event.data);
    if (
      !settings.discipline ||
      !Number.isInteger(settings.teamSize) ||
      settings.teamSize < 1 ||
      settings.teamSize > 10 ||
      !Number.isInteger(settings.maxParticipants) ||
      settings.maxParticipants < (settings.mode === "solo" ? 1 : settings.teamSize) ||
      settings.maxParticipants > 10000
    )
      throw new RegistrationError("settings", 409);
    if (
      (input.action === "solo" && settings.mode === "team") ||
      (input.action === "team" && settings.mode === "solo")
    )
      throw new RegistrationError("settings", 409);
    const members =
      input.action === "solo"
        ? [{ userId: user.id, playerRole: input.playerRole, discord: input.discord }]
        : input.members;
    if (
      input.action === "team" &&
      (members.length !== settings.teamSize || !members.some((member) => member.userId === user.id))
    )
      throw new RegistrationError("invalid");
    if (new Set(members.map((member) => member.userId)).size !== members.length)
      throw new RegistrationError("invalid");
    const ids = members.map((member) => member.userId);
    const profiles = await db
      .select()
      .from(users)
      .where(and(inArray(users.id, ids), eq(users.emailVerified, true)));
    const games = await db
      .select()
      .from(gameProfiles)
      .where(and(inArray(gameProfiles.userId, ids), eq(gameProfiles.game, settings.discipline)));
    const snapshots: { userId: number; snapshot: EventPlayerSnapshot }[] = [];
    const gameIds = new Set<string>();
    for (const member of members) {
      const profile = profiles.find((row) => row.id === member.userId);
      const game = games.find((row) => row.userId === member.userId);
      if (!profile?.firstName || !profile.lastName || !profile.nickname)
        throw new RegistrationError("profile", 409);
      const externalId = game?.externalId?.trim().toLowerCase() || "";
      if (externalId && gameIds.has(externalId)) throw new RegistrationError("duplicate", 409);
      if (externalId) gameIds.add(externalId);
      snapshots.push({
        userId: profile.id,
        snapshot: {
          firstName: profile.firstName,
          lastName: profile.lastName,
          nickname: profile.nickname,
          email: profile.email,
          discord: member.userId === user.id ? input.discord : member.discord,
          playerRole: member.playerRole,
          game: settings.discipline,
          externalId,
          gameNickname: game?.nickname || "",
          submittedBy: user.nickname || user.displayName,
        },
      });
    }
    const existing = await db
      .select({ id: eventRegistrations.id })
      .from(eventRegistrations)
      .where(
        and(eq(eventRegistrations.eventKey, eventId), inArray(eventRegistrations.userId, ids)),
      );
    if (existing.length) throw new RegistrationError("duplicate", 409);
    const [used] = await db
      .select({ value: count() })
      .from(eventRegistrations)
      .where(eq(eventRegistrations.eventKey, eventId));
    if (used.value + members.length > settings.maxParticipants)
      throw new RegistrationError("full", 409);
    const eventSnapshot = {
      ...event.data,
      conditionsUk: eventConditions(event.data, "uk"),
      conditionsEn: eventConditions(event.data, "en"),
      regulationsUk: eventRegulations(event.data, "uk"),
      regulationsEn: eventRegulations(event.data, "en"),
      originalEventId: event.id,
    };
    let teamId: number | null = null;
    if (input.action === "team") {
      const [team] = await db
        .insert(eventTeams)
        .values({
          eventKey: eventId,
          eventId,
          captainId: user.id,
          name: input.teamName,
          rosterSize: settings.teamSize,
          eventSnapshot,
        })
        .returning({ id: eventTeams.id });
      teamId = team.id;
    }
    const created = await db
      .insert(eventRegistrations)
      .values(
        snapshots.map(({ userId, snapshot }) => ({
          eventKey: eventId,
          eventId,
          userId,
          submittedById: user.id,
          teamId,
          mode: teamId ? ("team" as const) : ("solo" as const),
          game: settings.discipline!,
          externalId: snapshot.externalId || null,
          playerSnapshot: snapshot,
          eventSnapshot,
          rulesHash: hash(
            JSON.stringify([
              eventSnapshot.conditionsUk,
              eventSnapshot.conditionsEn,
              eventSnapshot.regulationsUk,
              eventSnapshot.regulationsEn,
            ]),
          ),
        })),
      )
      .returning({ id: eventRegistrations.id });
    return { ok: true, teamId, registrationIds: created.map((entry) => entry.id) };
  });
}

export async function eventRegistrationRows(eventId?: number) {
  const db = getDb();
  const [registrations, teams] = await Promise.all([
    db
      .select()
      .from(eventRegistrations)
      .where(eventId === undefined ? undefined : eq(eventRegistrations.eventKey, eventId))
      .orderBy(asc(eventRegistrations.acceptedAt), asc(eventRegistrations.id)),
    db
      .select()
      .from(eventTeams)
      .where(eventId === undefined ? undefined : eq(eventTeams.eventKey, eventId))
      .orderBy(asc(eventTeams.id)),
  ]);
  return { registrations, teams };
}

export function publicRegistrationRows(
  rows: Awaited<ReturnType<typeof eventRegistrationRows>>,
  userId?: number,
) {
  const player = (row: (typeof rows.registrations)[number]) => ({
    id: row.id,
    nickname: row.playerSnapshot.nickname,
    gameNickname: row.playerSnapshot.gameNickname,
    playerRole: row.playerSnapshot.playerRole,
  });
  const mine = rows.registrations.find((row) => row.userId === userId);
  return {
    solo: rows.registrations.filter((row) => row.mode === "solo").map(player),
    teams: rows.teams.map((team) => ({
      id: team.id,
      name: team.name,
      rosterSize: team.rosterSize,
      members: rows.registrations.filter((row) => row.teamId === team.id).map(player),
    })),
    mine: mine
      ? {
          id: mine.id,
          mode: mine.mode,
          teamId: mine.teamId,
          captain: rows.teams.some((team) => team.id === mine.teamId && team.captainId === userId),
          snapshot: mine.playerSnapshot,
        }
      : null,
  };
}

export function registrationResponseError(error: unknown) {
  if (error instanceof RegistrationError)
    return Response.json({ error: error.message, code: error.code }, { status: error.status });
  const databaseError = error as { code?: string; cause?: { code?: string } };
  if (databaseError?.code === "23505" || databaseError?.cause?.code === "23505")
    return Response.json(
      { error: "Учасник, ігровий профіль або назва команди вже зареєстровані.", code: "duplicate" },
      { status: 409 },
    );
  console.error(
    "Event registration failed",
    error instanceof Error ? error.message : "Unknown error",
  );
  return Response.json(
    { error: "Не вдалося виконати дію. Спробуйте ще раз.", code: "unavailable" },
    { status: 503 },
  );
}
