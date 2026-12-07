import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { eventRegistrations, eventTeams } from "../../../db/schema";
import { RegistrationError } from "./registration-model";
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
    reserve: row.playerSnapshot.reserve === true,
    photoUrl: row.playerSnapshot.photoUrl || "",
  });
  const mine = rows.registrations.find((row) => row.userId === userId);
  return {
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
          captain: rows.teams.some((team) => team.id === mine.teamId && team.captainId === userId),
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
