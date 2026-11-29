import "server-only";
import { createHash } from "node:crypto";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventInvitations,
  eventRegistrations,
  eventTeams,
  gameProfiles,
  playerTeams,
  siteContent,
  users,
  type RegistrationPlayer,
} from "../../../db/schema";
import type { AuthUser } from "../auth";
import { RegistrationError, registrationOpen, registrationSettings } from "./registration-model";
import type { TeamRegistrationInput } from "./team-registration-model";
import { eventConditions } from "../../events/event-detail-model";
import { eventRegulations } from "./event-regulations";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
const active = ["pending", "confirmed"] as const;
async function lockEvent(db: Tx, eventId: number) {
  const [event] = await db
    .select()
    .from(siteContent)
    .where(and(eq(siteContent.id, eventId), eq(siteContent.kind, "events")))
    .for("update");
  if (!event?.visible) throw new RegistrationError("notFound", 404);
  if (!registrationOpen(event.data)) throw new RegistrationError("closed", 409);
  return event;
}
function snapshotEvent(event: typeof siteContent.$inferSelect) {
  return {
    ...event.data,
    originalEventId: event.id,
    conditionsUk: eventConditions(event.data, "uk"),
    conditionsEn: eventConditions(event.data, "en"),
    regulationsUk: eventRegulations(event.data, "uk"),
    regulationsEn: eventRegulations(event.data, "en"),
  };
}
async function assertFree(db: Tx, eventId: number, emails: string[]) {
  const invitations = await db
    .select({ id: eventInvitations.id })
    .from(eventInvitations)
    .innerJoin(eventTeams, eq(eventTeams.id, eventInvitations.teamId))
    .where(
      and(
        eq(eventInvitations.eventKey, eventId),
        inArray(eventInvitations.email, emails),
        inArray(eventInvitations.status, ["pending", "accepted"]),
        inArray(eventTeams.status, [...active]),
      ),
    );
  const registrations = await db
    .select({ id: eventRegistrations.id })
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventKey, eventId),
        inArray(sql<string>`lower(${eventRegistrations.playerSnapshot}->>'email')`, emails),
      ),
    );
  if (invitations.length || registrations.length) throw new RegistrationError("duplicate", 409);
}
async function assertCapacity(db: Tx, eventId: number, maximum: number, needed: number) {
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
  const [pending] = await db
    .select({ value: count() })
    .from(eventTeams)
    .where(and(eq(eventTeams.eventKey, eventId), eq(eventTeams.status, "pending")));
  if (Number(used.value) + Number(pending.value) * 5 + needed > maximum)
    throw new RegistrationError("full", 409);
}
async function addPlayer(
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
  const [game] =
    discipline === "community"
      ? []
      : await db
          .select()
          .from(gameProfiles)
          .where(and(eq(gameProfiles.userId, profile.id), eq(gameProfiles.game, discipline)));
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
      externalId: game?.externalId?.trim().toLowerCase() || null,
      playerSnapshot: {
        ...player,
        game: discipline,
        externalId: game?.externalId || "",
        gameNickname: game?.nickname || "",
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
export async function submitTeamRegistration(
  eventId: number,
  user: AuthUser,
  input: TeamRegistrationInput,
) {
  return getDb().transaction(async (db) => {
    const event = await lockEvent(db, eventId);
    const settings = registrationSettings(event.data);
    if (settings.mode === "team" && !settings.discipline)
      throw new RegistrationError("settings", 409);
    if (input.action !== settings.mode || input.players[0].email !== user.email.toLowerCase())
      throw new RegistrationError("invalid");
    const [verified] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, user.id), eq(users.emailVerified, true)));
    if (!verified) throw new RegistrationError("login", 401);
    await assertFree(
      db,
      eventId,
      input.players.map((player) => player.email),
    );
    await assertCapacity(db, eventId, settings.maxParticipants, input.action === "team" ? 5 : 1);
    const eventSnapshot = snapshotEvent(event);
    if (input.action === "solo") {
      const id = await addPlayer(db, eventId, input.players[0], eventSnapshot, user.id, null);
      return { ok: true, status: "confirmed", registrationIds: [id] };
    }
    let teamId = input.sourceTeamId;
    if (teamId) {
      const [owned] = await db
        .select()
        .from(playerTeams)
        .where(and(eq(playerTeams.id, teamId), eq(playerTeams.captainId, user.id)))
        .for("update");
      if (!owned) throw new RegistrationError("invalid", 403);
      await db
        .update(playerTeams)
        .set({
          name: input.teamName,
          logoUrl: input.logoUrl,
          roster: input.players,
          updatedAt: new Date(),
        })
        .where(eq(playerTeams.id, teamId));
    } else {
      const [created] = await db
        .insert(playerTeams)
        .values({
          captainId: user.id,
          name: input.teamName,
          logoUrl: input.logoUrl,
          roster: input.players,
        })
        .returning({ id: playerTeams.id });
      teamId = created.id;
    }
    const [entry] = await db
      .insert(eventTeams)
      .values({
        eventKey: eventId,
        eventId,
        captainId: user.id,
        playerTeamId: teamId,
        name: input.teamName,
        logoUrl: input.logoUrl,
        rosterSize: 5,
        status: "pending",
        eventSnapshot,
      })
      .returning({ id: eventTeams.id });
    await db.insert(eventInvitations).values(
      input.players.map((player, slot) => ({
        eventKey: eventId,
        teamId: entry.id,
        email: player.email,
        userId: slot === 0 ? user.id : null,
        slot,
        status: slot === 0 ? ("accepted" as const) : ("pending" as const),
        player,
      })),
    );
    return {
      ok: true,
      status: "pending",
      teamId: entry.id,
      playerTeamId: teamId,
      registrationIds: [],
    };
  });
}

export async function respondToInvitation(user: AuthUser, id: number, accept: boolean) {
  return getDb().transaction(async (db) => {
    // Always lock the event before the team/request: same order as submissions.
    const [candidate] = await db
      .select()
      .from(eventInvitations)
      .where(
        and(eq(eventInvitations.id, id), eq(eventInvitations.email, user.email.toLowerCase())),
      );
    if (!candidate) throw new RegistrationError("notFound", 404);
    const event = await lockEvent(db, candidate.eventKey);
    const [team] = await db
      .select()
      .from(eventTeams)
      .where(eq(eventTeams.id, candidate.teamId))
      .for("update");
    const [request] = await db
      .select()
      .from(eventInvitations)
      .where(eq(eventInvitations.id, id))
      .for("update");
    const [verified] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, user.id), eq(users.emailVerified, true)));
    if (!verified) throw new RegistrationError("login", 401);
    if (
      !team ||
      !active.includes(team.status as (typeof active)[number]) ||
      request.status !== "pending"
    )
      throw new RegistrationError("duplicate", 409);
    await db
      .update(eventInvitations)
      .set({ status: accept ? "accepted" : "declined", userId: user.id })
      .where(eq(eventInvitations.id, id));
    if (!accept) {
      if (request.slot < 5) {
        await db.update(eventTeams).set({ status: "declined" }).where(eq(eventTeams.id, team.id));
        await db
          .update(eventInvitations)
          .set({ status: "cancelled" })
          .where(and(eq(eventInvitations.teamId, team.id), eq(eventInvitations.status, "pending")));
      }
      return { ok: true, status: request.slot < 5 ? "declined" : team.status };
    }
    if (team.status === "confirmed") {
      if (request.slot < 5) throw new RegistrationError("invalid");
      await addPlayer(
        db,
        event.id,
        request.player,
        team.eventSnapshot as ReturnType<typeof snapshotEvent>,
        team.captainId,
        team.id,
        true,
      );
      return { ok: true, status: "confirmed" };
    }
    const members = await db
      .select()
      .from(eventInvitations)
      .where(eq(eventInvitations.teamId, team.id))
      .orderBy(asc(eventInvitations.slot));
    if (members.filter((member) => member.slot < 5 && member.status === "accepted").length === 5) {
      // All five starters have consented; reserves never prevent confirmation.
      for (const member of members.filter((member) => member.status === "accepted"))
        await addPlayer(
          db,
          event.id,
          member.player,
          team.eventSnapshot as ReturnType<typeof snapshotEvent>,
          team.captainId,
          team.id,
          member.slot >= 5,
        );
      await db.update(eventTeams).set({ status: "confirmed" }).where(eq(eventTeams.id, team.id));
      return { ok: true, status: "confirmed" };
    }
    return { ok: true, status: "pending" };
  });
}

export async function cancelTeamEntry(user: AuthUser, teamId: number) {
  return getDb().transaction(async (db) => {
    const [candidate] = await db
      .select()
      .from(eventTeams)
      .where(and(eq(eventTeams.id, teamId), eq(eventTeams.captainId, user.id)));
    if (!candidate) throw new RegistrationError("notFound", 404);
    // Cancellation remains available after registration closes.
    await db
      .select({ id: siteContent.id })
      .from(siteContent)
      .where(eq(siteContent.id, candidate.eventKey))
      .for("update");
    const [team] = await db
      .select()
      .from(eventTeams)
      .where(eq(eventTeams.id, teamId))
      .for("update");
    if (team.status !== "pending") throw new RegistrationError("invalid", 409);
    await db.update(eventTeams).set({ status: "cancelled" }).where(eq(eventTeams.id, teamId));
    await db
      .update(eventInvitations)
      .set({ status: "cancelled" })
      .where(and(eq(eventInvitations.teamId, teamId), eq(eventInvitations.status, "pending")));
    return { ok: true };
  });
}
