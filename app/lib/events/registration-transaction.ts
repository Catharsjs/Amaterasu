import "server-only";
import { createHash } from "node:crypto";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventRegistrations,
  siteContent,
  users,
  type RegistrationPlayer,
} from "../../../db/schema";
import { RegistrationError, registrationOpen, registrationSettings } from "./registration-model";
import { eventConditions } from "../../events/event-detail-model";
import { eventRegulations } from "./event-regulations";

export type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
export async function lockEvent(db: Tx, eventId: number) {
  const [event] = await db
    .select()
    .from(siteContent)
    .where(and(eq(siteContent.id, eventId), eq(siteContent.kind, "events")))
    .for("update");
  if (!event?.visible) throw new RegistrationError("notFound", 404);
  if (!registrationOpen(event.data)) throw new RegistrationError("closed", 409);
  return event;
}
export function snapshotEvent(event: typeof siteContent.$inferSelect) {
  return {
    ...event.data,
    originalEventId: event.id,
    conditionsUk: eventConditions(event.data, "uk"),
    conditionsEn: eventConditions(event.data, "en"),
    regulationsUk: eventRegulations(event.data, "uk"),
    regulationsEn: eventRegulations(event.data, "en"),
  };
}
export async function assertFree(db: Tx, eventId: number, emails: string[]) {
  const registrations = await db
    .select({ id: eventRegistrations.id })
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventKey, eventId),
        inArray(sql<string>`lower(${eventRegistrations.playerSnapshot}->>'email')`, emails),
      ),
    );
  if (registrations.length) throw new RegistrationError("duplicate", 409);
}
export async function assertCapacity(db: Tx, eventId: number, maximum: number, needed: number) {
  if (!Number.isInteger(maximum) || maximum < needed || maximum > 10000)
    throw new RegistrationError("settings", 409);
  const [used] = await db
    .select({ value: count() })
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventKey, eventId),
        sql`coalesce(${eventRegistrations.playerSnapshot}->>'reserve', 'false') <> 'true'`,
      ),
    );
  if (Number(used.value) + needed > maximum) throw new RegistrationError("full", 409);
}
export async function addPlayer(
  db: Tx,
  eventId: number,
  player: RegistrationPlayer,
  eventSnapshot: ReturnType<typeof snapshotEvent>,
  submittedById: number | null,
  teamId: number | null,
  reserve = false,
) {
  const [profile] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, player.email), eq(users.emailVerified, true)));
  if (!profile) throw new RegistrationError("profile", 409);
  const discipline = registrationSettings(eventSnapshot).discipline || "community";
  const rulesHash = createHash("sha256")
    .update(
      JSON.stringify([
        eventSnapshot.conditionsUk,
        eventSnapshot.conditionsEn,
        eventSnapshot.regulationsUk,
        eventSnapshot.regulationsEn,
      ]),
    )
    .digest("hex");
  const [entry] = await db
    .insert(eventRegistrations)
    .values({
      eventKey: eventId,
      eventId,
      userId: profile.id,
      submittedById,
      teamId,
      mode: teamId ? "team" : "solo",
      game: discipline,
      externalId: null,
      playerSnapshot: {
        ...player,
        game: discipline,
        externalId: "",
        gameNickname: "",
        playerRole: reserve ? "Запасний" : "",
        reserve,
        submittedBy: teamId ? "Captain" : player.nickname,
      },
      eventSnapshot,
      rulesHash,
    })
    .returning({ id: eventRegistrations.id });
  return entry.id;
}
