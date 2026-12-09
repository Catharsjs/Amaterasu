import "server-only";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { getDb } from "../../../db";
import { eventRegistrations, eventTeams } from "../../../db/schema";
import { RegistrationError } from "./registration-model";
export async function eventRegistrationRows(
  eventId?: number,
  cursor = "",
  viewerId?: number,
  publicOnly = false,
) {
  if (cursor && !/^\d{1,10}:\d{1,10}$/.test(cursor)) throw new RegistrationError("notFound", 400);
  const [afterSolo, afterTeam] = (cursor || "0:0").split(":").map(Number);
  const db = getDb();
  const [soloPage, teamPage] = await Promise.all([
    db
      .select()
      .from(eventRegistrations)
      .where(
        and(
          eventId === undefined ? undefined : eq(eventRegistrations.eventKey, eventId),
          eq(eventRegistrations.mode, "solo"),
          gt(eventRegistrations.id, afterSolo),
        ),
      )
      .orderBy(asc(eventRegistrations.id))
      .limit(101),
    db
      .select()
      .from(eventTeams)
      .where(
        and(
          eventId === undefined ? undefined : eq(eventTeams.eventKey, eventId),
          publicOnly ? eq(eventTeams.status, "confirmed") : undefined,
          gt(eventTeams.id, afterTeam),
        ),
      )
      .orderBy(asc(eventTeams.id))
      .limit(101),
  ]);
  const solo = soloPage.slice(0, 100),
    teams = teamPage.slice(0, 100);
  const members = teams.length
    ? await db
        .select()
        .from(eventRegistrations)
        .where(
          inArray(
            eventRegistrations.teamId,
            teams.map((team) => team.id),
          ),
        )
        .orderBy(asc(eventRegistrations.id))
        .limit(2000)
    : [];
  const [mineRow] =
    viewerId === undefined || eventId === undefined
      ? []
      : await db
          .select()
          .from(eventRegistrations)
          .where(
            and(eq(eventRegistrations.eventKey, eventId), eq(eventRegistrations.userId, viewerId)),
          )
          .limit(1);
  const [mineTeam] = mineRow?.teamId
    ? await db.select().from(eventTeams).where(eq(eventTeams.id, mineRow.teamId)).limit(1)
    : [];
  return {
    registrations: [...solo, ...members],
    teams,
    mineRow,
    mineTeam,
    nextCursor:
      soloPage.length > 100 || teamPage.length > 100
        ? `${solo.at(-1)?.id ?? afterSolo}:${teams.at(-1)?.id ?? afterTeam}`
        : null,
  };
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
    reserve: row.playerSnapshot.reserve === true,
    photoUrl: row.playerSnapshot.photoUrl || "",
  });
  const mine = rows.mineRow || rows.registrations.find((row) => row.userId === userId);
  return {
    nextCursor: rows.nextCursor,
    solo: rows.registrations.filter((row) => row.mode === "solo").map(player),
    teams: rows.teams
      .filter((team) => team.status === "confirmed")
      .map((team) => ({
        id: team.id,
        name: team.name,
        logoUrl: team.logoUrl,
        rosterSize: team.rosterSize,
        members: rows.registrations.filter((row) => row.teamId === team.id).map(player),
      })),
    mine: mine
      ? {
          id: mine.id,
          mode: mine.mode,
          teamId: mine.teamId,
          captain:
            rows.mineTeam?.captainId === userId ||
            rows.teams.some((team) => team.id === mine.teamId && team.captainId === userId),
          snapshot: mine.playerSnapshot,
        }
      : null,
  };
}

export function registrationResponseError(error: unknown) {
  if (error instanceof RegistrationError)
    return Response.json(
      { error: error.message, code: error.code, retryAt: error.retryAt },
      {
        status: error.status,
        headers: error.retryAt
          ? { "Retry-After": String(Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000))) }
          : undefined,
      },
    );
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
