import { createHmac } from "node:crypto";
import "server-only";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventInvitations,
  eventTeams,
  playerTeams,
  siteContent,
  teamInvitationLimits,
  teamMembers,
  users,
} from "../../../db/schema";
import type { AuthUser } from "../auth";
import { RegistrationError, registrationOpen, registrationSettings } from "./registration-model";
import { teamRegistrationInput, type TeamRegistrationInput } from "./team-registration-model";
import {
  addPlayer,
  assertCapacity,
  assertFree,
  lockEvent,
  snapshotEvent,
  type Tx,
} from "./registration-transaction";
import type { RegistrationPlayer } from "../../../db/schema";
function samePlayer(a: RegistrationPlayer, b: RegistrationPlayer) {
  return (Object.keys(a) as (keyof RegistrationPlayer)[]).every((key) => a[key] === b[key]);
}

export async function verifiedUser(db: Tx, user: AuthUser) {
  const [account] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, user.id), eq(users.emailVerified, true)))
    .for("update");
  if (!account || account.email !== user.email) throw new RegistrationError("login", 401);
  return account;
}
async function ownedTeam(db: Tx, user: AuthUser, id: number) {
  const [team] = await db
    .select()
    .from(playerTeams)
    .where(and(eq(playerTeams.id, id), eq(playerTeams.captainId, user.id)))
    .for("update");
  if (!team) throw new RegistrationError("notFound", 404);
  return team;
}
export async function rosterRows(db: Tx, id: number) {
  return db
    .select({ member: teamMembers, account: users })
    .from(teamMembers)
    .leftJoin(users, eq(users.id, teamMembers.userId))
    .where(eq(teamMembers.teamId, id))
    .orderBy(asc(teamMembers.slot));
}
export function rosterReady(rows: Awaited<ReturnType<typeof rosterRows>>) {
  return Array.from({ length: 5 }, (_, slot) => rows.find((row) => row.member.slot === slot)).every(
    (row) =>
      row?.member.status === "accepted" &&
      row.account?.emailVerified &&
      row.account.email === row.member.email,
  );
}
// The rolling recipient budget survives declined/deleted invitations and serializes across captains.
async function invitationBudget(db: Tx, emails: string[]) {
  const now = Date.now();
  for (const address of [...new Set(emails)].sort()) {
    const secret = process.env.AUTH_SECRET;
    if (!secret) throw new Error("AUTH_SECRET is required");
    const email = createHmac("sha256", secret).update(`invitation-budget:${address}`).digest("hex");
    await db.insert(teamInvitationLimits).values({ email, sentAt: [] }).onConflictDoNothing();
    const [budget] = await db
      .select()
      .from(teamInvitationLimits)
      .where(eq(teamInvitationLimits.email, email))
      .for("update");
    const times = budget.sentAt.filter((time) => time > now - 3600000);
    if (times.length >= 3) throw new RegistrationError("invitations", 429);
    await db
      .update(teamInvitationLimits)
      .set({ sentAt: [...times, now] })
      .where(eq(teamInvitationLimits.email, email));
  }
}
export async function invalidatePending(db: Tx, teamId: number) {
  const cancelled = await db
    .update(eventTeams)
    .set({ status: "cancelled" })
    .where(and(eq(eventTeams.playerTeamId, teamId), eq(eventTeams.status, "pending")))
    .returning({ id: eventTeams.id });
  if (cancelled.length)
    await db.delete(eventInvitations).where(
      inArray(
        eventInvitations.teamId,
        cancelled.map((row) => row.id),
      ),
    );
}
export async function cleanupClosedInvitations() {
  await getDb().transaction(async (db) => {
    const events = await db.select().from(siteContent).where(eq(siteContent.kind, "events"));
    // Recheck under the same event lock used by final registration and invitation responses.
    for (const event of events
      .filter((row) => !row.visible || !registrationOpen(row.data))
      .sort((a, b) => a.id - b.id)) {
      const [current] = await db
        .select()
        .from(siteContent)
        .where(eq(siteContent.id, event.id))
        .for("update");
      if (current?.visible && registrationOpen(current.data)) continue;
      await db.delete(eventInvitations).where(eq(eventInvitations.eventKey, event.id));
      await db
        .update(eventTeams)
        .set({ status: "cancelled" })
        .where(and(eq(eventTeams.eventKey, event.id), eq(eventTeams.status, "pending")));
    }
  });
}
export async function savePlayerTeam(user: AuthUser, body: unknown, id?: number) {
  const input = teamRegistrationInput({ ...(body as object), action: "team", acceptedRules: true });
  if (input.players[0].email !== user.email.toLowerCase()) throw new RegistrationError("invalid");
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const existing = id ? await ownedTeam(db, user, id) : null;
    const owned = await db
      .select({ id: playerTeams.id })
      .from(playerTeams)
      .where(eq(playerTeams.captainId, user.id));
    if (!existing && owned.length >= 10) throw new RegistrationError("teamReady", 409);
    const previous = existing ? await rosterRows(db, existing.id) : [];
    const newlyInvited = input.players.filter(
      (player, slot) =>
        slot !== 0 &&
        !previous.some(
          (row) =>
            row.member.email === player.email &&
            row.member.slot === slot &&
            row.member.status !== "declined" &&
            samePlayer(row.member.player, player),
        ),
    );
    await invitationBudget(
      db,
      newlyInvited.map((player) => player.email),
    );
    const values = {
      name: input.teamName,
      logoUrl: input.logoUrl,
      roster: input.players,
      updatedAt: new Date(),
    };
    const [team] = existing
      ? await db.update(playerTeams).set(values).where(eq(playerTeams.id, existing.id)).returning()
      : await db
          .insert(playerTeams)
          .values({ ...values, captainId: user.id })
          .returning();
    if (existing) {
      if (
        existing.roster.length !== input.players.length ||
        existing.roster.some((player, index) => !samePlayer(player, input.players[index])) ||
        existing.name !== input.teamName ||
        existing.logoUrl !== input.logoUrl
      )
        await invalidatePending(db, team.id);
      await db.delete(teamMembers).where(eq(teamMembers.teamId, team.id));
    }
    await db.insert(teamMembers).values(
      input.players.map((player, slot) => {
        const old = previous.find(
          (row) =>
            row.member.email === player.email &&
            row.member.slot === slot &&
            samePlayer(row.member.player, player) &&
            row.member.status !== "declined",
        );
        return {
          teamId: team.id,
          email: player.email,
          slot,
          player,
          userId: slot === 0 ? user.id : old?.member.userId || null,
          status: slot === 0 ? ("accepted" as const) : old?.member.status || ("pending" as const),
        };
      }),
    );
    return { ok: true, id: team.id };
  });
}
export async function respondToTeam(user: AuthUser, id: number, accept: boolean) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const [candidate] = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.id, id), eq(teamMembers.email, user.email.toLowerCase())));
    if (!candidate) throw new RegistrationError("notFound", 404);
    await db.select().from(playerTeams).where(eq(playerTeams.id, candidate.teamId)).for("update");
    const [member] = await db
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.id, id))
      .for("update");
    if (!member || member.status !== "pending") throw new RegistrationError("invalid", 409);
    await db
      .update(teamMembers)
      .set({ userId: user.id, status: accept ? "accepted" : "declined", updatedAt: new Date() })
      .where(eq(teamMembers.id, id));
    return { ok: true };
  });
}
export async function leaveOrDeleteTeam(user: AuthUser, id: number, remove: boolean) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const [team] = await db.select().from(playerTeams).where(eq(playerTeams.id, id)).for("update");
    if (!team) throw new RegistrationError("notFound", 404);
    const rows = await rosterRows(db, id);
    const own = rows.find(
      (row) => row.member.userId === user.id && row.member.status === "accepted",
    );
    if (!own || (remove && team.captainId !== user.id))
      throw new RegistrationError("notFound", 404);
    await invalidatePending(db, id);
    if (remove) {
      await db.delete(playerTeams).where(eq(playerTeams.id, id));
    } else {
      await db.delete(teamMembers).where(eq(teamMembers.id, own.member.id));
      const rest = rows.filter((row) => row.member.id !== own.member.id);
      if (team.captainId === user.id) {
        const successor = rest.find(
          (row) =>
            row.member.slot < 5 && row.member.status === "accepted" && row.account?.emailVerified,
        );
        if (!successor) {
          await db.delete(playerTeams).where(eq(playerTeams.id, id));
          return { ok: true };
        }
        await db
          .update(teamMembers)
          .set({ slot: 0 })
          .where(eq(teamMembers.id, successor.member.id));
        await db
          .update(playerTeams)
          .set({ captainId: successor.account!.id })
          .where(eq(playerTeams.id, id));
      }
      const members = await rosterRows(db, id);
      await db
        .update(playerTeams)
        .set({ roster: members.map((row) => row.member.player), updatedAt: new Date() })
        .where(eq(playerTeams.id, id));
    }
    return { ok: true };
  });
}
export async function inviteTeamToEvent(user: AuthUser, teamId: number, eventId: number) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const event = await lockEvent(db, eventId);
    if (registrationSettings(event.data).mode !== "team") throw new RegistrationError("invalid");
    const team = await ownedTeam(db, user, teamId);
    const rows = await rosterRows(db, teamId);
    if (!rosterReady(rows)) throw new RegistrationError("teamReady", 409);
    const [already] = await db
      .select()
      .from(eventTeams)
      .where(
        and(
          eq(eventTeams.eventKey, eventId),
          eq(eventTeams.playerTeamId, teamId),
          eq(eventTeams.status, "confirmed"),
        ),
      );
    if (already) throw new RegistrationError("duplicate", 409);
    // No slots or identities are reserved by a pending invitation.
    const included = rows.filter(
      (row) =>
        row.member.status === "accepted" &&
        row.account?.emailVerified &&
        row.account.email === row.member.email,
    );
    await invitationBudget(
      db,
      included.filter((row) => row.member.slot !== 0).map((row) => row.member.email),
    );
    const old = await db
      .update(eventTeams)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(eventTeams.eventKey, eventId),
          eq(eventTeams.playerTeamId, teamId),
          eq(eventTeams.status, "pending"),
        ),
      )
      .returning({ id: eventTeams.id });
    if (old.length)
      await db.delete(eventInvitations).where(
        inArray(
          eventInvitations.teamId,
          old.map((row) => row.id),
        ),
      );
    const [entry] = await db
      .insert(eventTeams)
      .values({
        eventKey: eventId,
        eventId,
        captainId: user.id,
        playerTeamId: teamId,
        name: team.name,
        logoUrl: team.logoUrl,
        rosterSize: 5,
        status: "pending",
        eventSnapshot: snapshotEvent(event),
      })
      .returning();
    await db.insert(eventInvitations).values(
      included.map(({ member, account }) => ({
        eventKey: eventId,
        teamId: entry.id,
        email: member.email,
        userId: account!.id,
        slot: member.slot,
        status: member.slot === 0 ? ("accepted" as const) : ("pending" as const),
        player: member.player,
      })),
    );
    return { ok: true, id: entry.id };
  });
}
function sameRules(a: Record<string, unknown>, b: Record<string, unknown>) {
  return ["conditionsUk", "conditionsEn", "regulationsUk", "regulationsEn"].every(
    (key) => a[key] === b[key],
  );
}
export async function respondToInvitation(user: AuthUser, id: number, accept: boolean) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const [candidate] = await db
      .select()
      .from(eventInvitations)
      .where(
        and(
          eq(eventInvitations.id, id),
          eq(eventInvitations.email, user.email.toLowerCase()),
          eq(eventInvitations.userId, user.id),
        ),
      );
    if (!candidate) throw new RegistrationError("notFound", 404);
    const event = await lockEvent(db, candidate.eventKey);
    const [team] = await db
      .select()
      .from(eventTeams)
      .where(eq(eventTeams.id, candidate.teamId))
      .for("update");
    if (
      !team ||
      team.status !== "pending" ||
      !team.playerTeamId ||
      !sameRules(team.eventSnapshot, snapshotEvent(event))
    )
      throw new RegistrationError("teamReady", 409);
    const rows = await rosterRows(db, team.playerTeamId);
    if (
      !rows.some(
        (row) =>
          row.member.userId === user.id &&
          row.member.status === "accepted" &&
          row.member.slot === candidate.slot,
      )
    )
      throw new RegistrationError("notFound", 404);
    const [updated] = await db
      .update(eventInvitations)
      .set({ status: accept ? "accepted" : "declined" })
      .where(and(eq(eventInvitations.id, id), eq(eventInvitations.status, "pending")))
      .returning();
    if (!updated) throw new RegistrationError("invalid", 409);
    return { ok: true, status: accept ? "accepted" : "declined" };
  });
}
export async function submitTeamRegistration(
  eventId: number,
  user: AuthUser,
  input: TeamRegistrationInput,
) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const event = await lockEvent(db, eventId);
    const settings = registrationSettings(event.data);
    if (input.action !== settings.mode || !input.acceptedRules)
      throw new RegistrationError("invalid");
    const snapshot = snapshotEvent(event);
    if (input.action === "solo") {
      if (input.players[0]?.email !== user.email.toLowerCase())
        throw new RegistrationError("invalid");
      await assertFree(db, eventId, [user.email]);
      await assertCapacity(db, eventId, settings.maxParticipants, 1);
      return {
        ok: true,
        status: "confirmed",
        registrationIds: [await addPlayer(db, eventId, input.players[0], snapshot, user.id, null)],
      };
    }
    if (!settings.discipline || !input.sourceTeamId) throw new RegistrationError("teamReady", 409);
    const team = await ownedTeam(db, user, input.sourceTeamId);
    const rows = await rosterRows(db, team.id);
    if (!rosterReady(rows)) throw new RegistrationError("teamReady", 409);
    const [entry] = await db
      .select()
      .from(eventTeams)
      .where(
        and(
          eq(eventTeams.eventKey, eventId),
          eq(eventTeams.playerTeamId, team.id),
          eq(eventTeams.status, "pending"),
        ),
      )
      .for("update");
    if (!entry || !sameRules(entry.eventSnapshot, snapshot))
      throw new RegistrationError("teamReady", 409);
    const invitations = await db
      .select()
      .from(eventInvitations)
      .where(eq(eventInvitations.teamId, entry.id));
    const included = rows.filter(
      ({ member, account }) =>
        member.status === "accepted" &&
        account?.emailVerified &&
        account.email === member.email &&
        invitations.some(
          (invite) =>
            invite.slot === member.slot &&
            invite.userId === account.id &&
            invite.status === "accepted",
        ),
    );
    if (included.filter((row) => row.member.slot < 5).length !== 5)
      throw new RegistrationError("teamReady", 409);
    await assertFree(
      db,
      eventId,
      included.map((row) => row.member.email),
    );
    await assertCapacity(db, eventId, settings.maxParticipants, 5);
    for (const { member } of included)
      await addPlayer(db, eventId, member.player, snapshot, user.id, entry.id, member.slot >= 5);
    await db
      .update(eventTeams)
      .set({ status: "confirmed", eventSnapshot: snapshot })
      .where(eq(eventTeams.id, entry.id));
    await db
      .update(eventInvitations)
      .set({ status: "cancelled" })
      .where(and(eq(eventInvitations.teamId, entry.id), eq(eventInvitations.status, "pending")));
    // Acceptance is tied to a single confirmed team; competing pending requests cannot block it.
    const others = await db
      .select({ id: eventTeams.id })
      .from(eventTeams)
      .where(
        and(
          eq(eventTeams.eventKey, eventId),
          eq(eventTeams.status, "pending"),
          ne(eventTeams.id, entry.id),
        ),
      );
    if (others.length)
      await db.delete(eventInvitations).where(
        and(
          inArray(
            eventInvitations.teamId,
            others.map((row) => row.id),
          ),
          inArray(
            eventInvitations.email,
            included.map((row) => row.member.email),
          ),
        ),
      );
    return { ok: true, status: "confirmed", teamId: entry.id };
  });
}
export async function cancelTeamEntry(user: AuthUser, teamId: number) {
  return getDb().transaction(async (db) => {
    const [entry] = await db
      .select()
      .from(eventTeams)
      .where(and(eq(eventTeams.id, teamId), eq(eventTeams.captainId, user.id)))
      .for("update");
    if (!entry || entry.status !== "pending") throw new RegistrationError("notFound", 404);
    await db.update(eventTeams).set({ status: "cancelled" }).where(eq(eventTeams.id, teamId));
    await db.delete(eventInvitations).where(eq(eventInvitations.teamId, teamId));
    return { ok: true };
  });
}
