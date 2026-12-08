import "server-only";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventInvitations,
  eventRegistrations,
  eventTeams,
  playerTeams,
  teamMembers,
} from "../../../db/schema";
import type { AuthUser } from "../auth";
import { RegistrationError } from "./registration-model";
import {
  accountUser,
  verifiedUser,
  ownedTeam,
  rosterRows,
  invitationBudget,
  invalidatePending,
  lockReplacementEvent,
  lockedNoShows,
} from "./team-management-server";
import { lockEvent, snapshotEvent, type Tx } from "./registration-transaction";
import { eventConsent } from "./event-consent";

async function refreshRoster(db: Tx, id: number) {
  const rows = await rosterRows(db, id);
  await db
    .update(playerTeams)
    .set({ roster: rows.map((row) => row.member.player), updatedAt: new Date() })
    .where(eq(playerTeams.id, id));
}
export async function removeTeamMember(user: AuthUser, teamId: number, memberId: number) {
  return getDb().transaction(async (db) => {
    await accountUser(db, user);
    const team = await ownedTeam(db, user, teamId);
    const target = (await rosterRows(db, teamId)).find((row) => row.member.id === memberId);
    if (!target || target.member.userId === team.captainId) throw new RegistrationError("invalid");
    if (
      (await lockedNoShows(db, teamId)).some(
        (row) => row.playerSnapshot.email === target.member.email,
      )
    )
      throw new RegistrationError("rosterLocked", 409);
    await invalidatePending(db, teamId);
    await db.delete(teamMembers).where(eq(teamMembers.id, memberId));
    await refreshRoster(db, teamId);
    return { ok: true };
  });
}
// Reinsert both rows in one transaction to respect immediate unique slot constraints.
async function swapTeamSlots(
  db: Tx,
  a: typeof teamMembers.$inferSelect,
  b: typeof teamMembers.$inferSelect,
) {
  await db.delete(teamMembers).where(inArray(teamMembers.id, [a.id, b.id]));
  await db.insert(teamMembers).values([
    { ...a, slot: b.slot },
    { ...b, slot: a.slot },
  ]);
}
export async function transferCaptain(user: AuthUser, teamId: number, memberId: number) {
  return getDb().transaction(async (db) => {
    await accountUser(db, user);
    await ownedTeam(db, user, teamId);
    const target = (await rosterRows(db, teamId)).find(
      (row) =>
        row.member.id === memberId &&
        row.member.status === "accepted" &&
        row.account?.id !== user.id,
    );
    if (!target?.account) throw new RegistrationError("invalid");
    if (!target.account.emailVerified) throw new RegistrationError("verifyEmail", 403);
    await db
      .update(playerTeams)
      .set({ captainId: target.account.id, updatedAt: new Date() })
      .where(eq(playerTeams.id, teamId));
    await db
      .update(eventTeams)
      .set({ captainId: target.account.id })
      .where(eq(eventTeams.playerTeamId, teamId));
    return { ok: true };
  });
}
export async function swapTeamPlayers(
  user: AuthUser,
  teamId: number,
  starterId: number,
  reserveId: number,
) {
  return getDb().transaction(async (db) => {
    await accountUser(db, user);
    await ownedTeam(db, user, teamId);
    const rows = await rosterRows(db, teamId);
    const a = rows.find(
      (row) =>
        row.member.id === starterId && row.member.slot < 5 && row.member.status === "accepted",
    );
    const b = rows.find(
      (row) =>
        row.member.id === reserveId && row.member.slot >= 5 && row.member.status === "accepted",
    );
    if (!a || !b) throw new RegistrationError("invalid");
    await swapTeamSlots(db, a.member, b.member);
    await invalidatePending(db, teamId);
    await refreshRoster(db, teamId);
    return { ok: true };
  });
}
export async function inviteEventReserve(user: AuthUser, entryId: number, memberId: number) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const [candidate] = await db.select().from(eventTeams).where(eq(eventTeams.id, entryId));
    if (!candidate?.playerTeamId) throw new RegistrationError("notFound", 404);
    const event =
      candidate.status === "confirmed"
        ? await lockReplacementEvent(db, candidate.eventKey)
        : await lockEvent(db, candidate.eventKey);
    await ownedTeam(db, user, candidate.playerTeamId);
    const [entry] = await db
      .select()
      .from(eventTeams)
      .where(eq(eventTeams.id, entryId))
      .for("update");
    if (
      !["pending", "confirmed"].includes(entry.status) ||
      eventConsent(entry.eventSnapshot).rulesHash !== eventConsent(snapshotEvent(event)).rulesHash
    )
      throw new RegistrationError("teamReady", 409);
    const rows = await rosterRows(db, candidate.playerTeamId);
    const target = rows.find(
      (row) =>
        row.member.id === memberId &&
        row.member.slot >= 5 &&
        row.member.status === "accepted" &&
        row.account?.emailVerified,
    );
    if (!target?.account) throw new RegistrationError("teamReady", 409);
    const registrations = await db
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.teamId, entry.id));
    if (registrations.some((row) => row.userId === target.account!.id) || registrations.length >= 7)
      throw new RegistrationError("rosterLocked", 409);
    const previous = await db
      .select()
      .from(eventInvitations)
      .where(eq(eventInvitations.teamId, entryId));
    // A no-show still occupies a tournament reserve slot, even if global roles changed.
    const used = new Set(previous.map((row) => row.slot));
    const old = previous.find((row) => row.userId === target.account!.id);
    if (old?.status === "accepted" || old?.status === "pending")
      throw new RegistrationError("duplicate", 409);
    const slot = old?.slot ?? [5, 6].find((slot) => !used.has(slot));
    if (slot === undefined) throw new RegistrationError("rosterLocked", 409);
    await invitationBudget(db, [target.member.email], user.id);
    if (old) await db.delete(eventInvitations).where(eq(eventInvitations.id, old.id));
    await db.insert(eventInvitations).values({
      eventKey: entry.eventKey,
      teamId: entry.id,
      email: target.member.email,
      userId: target.account.id,
      slot,
      replacement: entry.status === "confirmed",
      player: target.member.player,
    });
    return { ok: true };
  });
}
export async function swapEventPlayers(
  user: AuthUser,
  entryId: number,
  starterId: number,
  reserveId: number,
) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const [candidate] = await db.select().from(eventTeams).where(eq(eventTeams.id, entryId));
    if (!candidate?.playerTeamId) throw new RegistrationError("notFound", 404);
    await lockReplacementEvent(db, candidate.eventKey);
    await ownedTeam(db, user, candidate.playerTeamId);
    const [entry] = await db
      .select()
      .from(eventTeams)
      .where(eq(eventTeams.id, entryId))
      .for("update");
    if (entry.status !== "confirmed") throw new RegistrationError("teamReady", 409);
    const registrations = await db
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.teamId, entryId));
    const a = registrations.find((row) => row.id === starterId && !row.playerSnapshot.reserve);
    const b = registrations.find(
      (row) => row.id === reserveId && row.playerSnapshot.reserve && !row.playerSnapshot.noShow,
    );
    if (!a || !b || !a.userId || !b.userId) throw new RegistrationError("invalid");
    const members = await rosterRows(db, candidate.playerTeamId);
    if (
      !members.some(
        (row) =>
          row.member.userId === b.userId &&
          row.member.status === "accepted" &&
          row.account?.emailVerified,
      )
    )
      throw new RegistrationError("teamReady", 409);
    const time = new Date().toISOString();
    await db
      .update(eventRegistrations)
      .set({
        playerSnapshot: { ...a.playerSnapshot, reserve: true, noShow: true, substitutedAt: time },
      })
      .where(eq(eventRegistrations.id, a.id));
    await db
      .update(eventRegistrations)
      .set({
        playerSnapshot: { ...b.playerSnapshot, reserve: false, noShow: false, substitutedAt: time },
      })
      .where(eq(eventRegistrations.id, b.id));
    const invitations = await db
      .select()
      .from(eventInvitations)
      .where(eq(eventInvitations.teamId, entryId));
    const ia = invitations.find((row) => row.userId === a.userId),
      ib = invitations.find((row) => row.userId === b.userId);
    if (ia && ib) {
      await db.delete(eventInvitations).where(inArray(eventInvitations.id, [ia.id, ib.id]));
      await db.insert(eventInvitations).values([
        { ...ia, slot: ib.slot },
        { ...ib, slot: ia.slot },
      ]);
    }
    return { ok: true };
  });
}
