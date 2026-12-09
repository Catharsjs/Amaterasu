import { createHmac } from "node:crypto";
import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventInvitations,
  eventCommitments,
  eventIdentityCommitments,
  eventRegistrations,
  eventTeams,
  playerTeams,
  siteContent,
  teamInvitationLimits,
  teamMembers,
  users,
} from "../../../db/schema";
import type { AuthUser } from "../auth";
import {
  RegistrationError,
  registrationOpen,
  registrationSettings,
  replacementOpen,
} from "./registration-model";
import { teamDraftInput, type TeamRegistrationInput } from "./team-registration-model";
import {
  addPlayer,
  assertCapacity,
  assertFree,
  lockEvent,
  snapshotEvent,
  type Tx,
} from "./registration-transaction";
import type { RegistrationPlayer } from "../../../db/schema";
import { playerFromProfile, pendingPlayer, firstJoined } from "./player-profile";
import { eventConsent, type ConsentProof } from "./event-consent";
export async function accountUser(db: Tx, user: AuthUser) {
  const [account] = await db.select().from(users).where(eq(users.id, user.id)).for("update");
  if (!account || account.email !== user.email) throw new RegistrationError("login", 401);
  return account;
}
export async function verifiedUser(db: Tx, user: AuthUser) {
  const account = await accountUser(db, user);
  if (!account.emailVerified) throw new RegistrationError("verifyEmail", 403);
  return account;
}
export async function commitToTeam(
  db: Tx,
  eventKey: number,
  userId: number,
  teamKey: number,
  teamName: string,
  rulesHash: string,
) {
  const [account] = await db
    .select({ email: users.email, verified: users.emailVerified })
    .from(users)
    .where(eq(users.id, userId));
  if (!account?.verified) throw new RegistrationError("verifyEmail", 403);
  const secret = process.env.EVENT_COMMITMENT_KEY;
  if (!secret || secret.length < 32)
    throw new Error("EVENT_COMMITMENT_KEY is required (32+ characters)");
  const subject = createHmac("sha256", secret)
    .update(account.email.trim().toLowerCase())
    .digest("hex");
  // Retain for the event lifetime plus 30 days. No raw email or account FK survives erasure.
  const [event] = await db.select().from(siteContent).where(eq(siteContent.id, eventKey));
  const dates = Object.entries(event?.data || {})
    .filter(([key]) => /date|end|deadline/i.test(key))
    .map(([, value]) => Date.parse(String(value)))
    .filter(Number.isFinite);
  const active = event?.visible && (registrationOpen(event.data) || replacementOpen(event.data));
  const end = Math.max(Date.now(), ...dates);
  const expires = active ? new Date("9999-12-31T00:00:00Z") : new Date(end + 30 * 86400000);
  const retained = await db
    .insert(eventIdentityCommitments)
    .values({ eventKey, subject, teamKey, expiresAt: expires })
    .onConflictDoUpdate({
      target: [eventIdentityCommitments.eventKey, eventIdentityCommitments.subject],
      set: { teamKey, expiresAt: sql`greatest(${eventIdentityCommitments.expiresAt}, ${expires})` },
      setWhere: sql`${eventIdentityCommitments.teamKey} = ${teamKey} or (${eventIdentityCommitments.expiresAt} <= statement_timestamp() and ${!active})`,
    })
    .returning();
  if (!retained.length) throw new RegistrationError("committed", 409);
  await db
    .insert(eventCommitments)
    .values({ eventKey, userId, teamKey, teamName, rulesHash })
    .onConflictDoNothing();
  const result = await db
    .update(eventCommitments)
    .set({ rulesHash })
    .where(
      and(
        eq(eventCommitments.eventKey, eventKey),
        eq(eventCommitments.userId, userId),
        eq(eventCommitments.teamKey, teamKey),
      ),
    )
    .returning();
  if (!result.length) throw new RegistrationError("committed", 409);
}
export function requireConsent(proof: ConsentProof | undefined, snapshot: Record<string, unknown>) {
  if (proof?.acceptedRules !== true || proof.lockedConsent !== true)
    throw new RegistrationError("consent");
  const hash = eventConsent(snapshot).rulesHash;
  if (proof.rulesHash !== hash) throw new RegistrationError("teamReady", 409);
  return hash;
}
export async function ownedTeam(db: Tx, user: AuthUser, id: number) {
  const [team] = await db
    .select()
    .from(playerTeams)
    .where(and(eq(playerTeams.id, id), eq(playerTeams.captainId, user.id)))
    .for("update");
  if (!team) throw new RegistrationError("notFound", 404);
  return team;
}
export async function rosterRows(db: Tx, id: number) {
  const rows = await db
    .select({ member: teamMembers, account: users })
    .from(teamMembers)
    .leftJoin(users, eq(users.id, teamMembers.userId))
    .where(eq(teamMembers.teamId, id))
    .orderBy(asc(teamMembers.slot));
  return rows.map((row) => ({
    ...row,
    member: {
      ...row.member,
      player:
        row.member.status === "accepted" && row.account
          ? playerFromProfile(row.account)
          : pendingPlayer(row.member.email),
    },
  }));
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
export async function invitationBudget(
  db: Tx,
  emails: string[],
  senderId: number,
  cooldown = false,
) {
  if (!emails.length) return;
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required");
  const now = Date.now();
  const keys = [
    ...emails.map((email) => ({ label: email, amount: 1, maximum: 3, recipient: true, gap: 0 })),
    { label: `sender:${senderId}`, amount: emails.length, maximum: 20, recipient: false, gap: 0 },
    { label: "global", amount: emails.length, maximum: 500, recipient: false, gap: 0 },
    ...(cooldown
      ? emails.map((email) => ({
          label: `cooldown:${senderId}:${email}`,
          amount: 1,
          maximum: 3,
          recipient: true,
          gap: 60000,
        }))
      : []),
  ]
    .map((bucket) => ({
      ...bucket,
      key: createHmac("sha256", secret).update(`invitation-budget:${bucket.label}`).digest("hex"),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
  for (const bucket of keys) {
    await db
      .insert(teamInvitationLimits)
      .values({ email: bucket.key, sentAt: [] })
      .onConflictDoNothing();
    const [row] = await db
      .select()
      .from(teamInvitationLimits)
      .where(eq(teamInvitationLimits.email, bucket.key))
      .for("update");
    const times = row.sentAt.filter((time) => time > now - 3600000);
    if (times.length + bucket.amount > bucket.maximum)
      throw new RegistrationError(
        bucket.recipient
          ? "invitations"
          : bucket.label === "global"
            ? "invitationGlobal"
            : "invitationTotal",
        429,
      );
    const retryAt = Math.max(0, ...times) + bucket.gap;
    if (bucket.gap && retryAt > now)
      throw new RegistrationError("invitationCooldown", 429, retryAt);
    await db
      .update(teamInvitationLimits)
      .set({ sentAt: [...times, ...Array.from({ length: bucket.amount }, () => now)] })
      .where(eq(teamInvitationLimits.email, bucket.key));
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
      const [replacementEntry] = await db
        .select()
        .from(eventInvitations)
        .where(and(eq(eventInvitations.eventKey, event.id), eq(eventInvitations.replacement, true)))
        .limit(1);
      if (replacementEntry && current?.visible && replacementOpen(current.data)) {
        const pending = await db
          .select({ id: eventTeams.id })
          .from(eventTeams)
          .where(and(eq(eventTeams.eventKey, event.id), eq(eventTeams.status, "pending")));
        if (pending.length)
          await db.delete(eventInvitations).where(
            inArray(
              eventInvitations.teamId,
              pending.map((row) => row.id),
            ),
          );
      } else await db.delete(eventInvitations).where(eq(eventInvitations.eventKey, event.id));
      await db
        .update(eventTeams)
        .set({ status: "cancelled" })
        .where(and(eq(eventTeams.eventKey, event.id), eq(eventTeams.status, "pending")));
    }
  });
}
export async function savePlayerTeam(
  user: AuthUser,
  body: unknown,
  id?: number,
  resendSlot?: number,
) {
  const input = teamDraftInput(body);
  if (input.invitations.some((row) => row.email === user.email.toLowerCase()))
    throw new RegistrationError("duplicateEmail");
  return getDb().transaction(async (db) => {
    const account = await accountUser(db, user);
    const existing = id ? await ownedTeam(db, user, id) : null;
    if (!existing) await assertTeamLimit(db, user.id);
    const previous = existing ? await rosterRows(db, existing.id) : [];
    const captainSlot =
      previous.find((row) => row.member.userId === user.id && row.member.status === "accepted")
        ?.member.slot ?? 0;
    if (input.invitations.some((row) => row.slot === captainSlot))
      throw new RegistrationError("invalid");
    if (existing) {
      const protectedRows = await lockedNoShows(db, existing.id);
      if (
        protectedRows.some(
          (row) =>
            !input.invitations.some((next) => next.email === row.playerSnapshot.email) &&
            row.userId !== user.id,
        )
      )
        throw new RegistrationError("rosterLocked", 409);
    }
    const newInvites = input.invitations.filter(
      (row) =>
        !previous.some(
          (old) => old.member.email === row.email && old.member.status !== "declined",
        ) ||
        (row.slot === resendSlot &&
          previous.some(
            (old) => old.member.email === row.email && old.member.status === "pending",
          )),
    );
    if (newInvites.length && !account.emailVerified)
      throw new RegistrationError("verifyEmail", 403);
    await invitationBudget(
      db,
      newInvites.map((row) => row.email),
      user.id,
      true,
    );
    const players = [{ slot: captainSlot, email: account.email }, ...input.invitations].sort(
      (a, b) => a.slot - b.slot,
    );
    const values = {
      name: input.teamName,
      logoUrl: input.logoUrl,
      roster: [] as RegistrationPlayer[],
      updatedAt: new Date(),
    };
    const [team] = existing
      ? await db.update(playerTeams).set(values).where(eq(playerTeams.id, existing.id)).returning()
      : await db
          .insert(playerTeams)
          .values({ ...values, captainId: user.id })
          .returning();
    if (existing) {
      const changed =
        existing.name !== input.teamName ||
        existing.logoUrl !== input.logoUrl ||
        previous.length !== players.length ||
        previous.some(
          (old) =>
            !players.some(
              (next) => next.email === old.member.email && next.slot === old.member.slot,
            ),
        );
      if (changed) await invalidatePending(db, team.id);
      await db.delete(teamMembers).where(eq(teamMembers.teamId, team.id));
    }
    await db.insert(teamMembers).values(
      players.map((row) => {
        const old = previous.find(
          (old) => old.member.email === row.email && old.member.status !== "declined",
        );
        const captain = row.email === account.email;
        return {
          id: old?.member.id,
          teamId: team.id,
          email: row.email,
          slot: row.slot,
          userId: captain ? user.id : old?.member.userId || null,
          status: captain ? ("accepted" as const) : old?.member.status || ("pending" as const),
          joinedAt: captain ? old?.member.joinedAt || new Date() : old?.member.joinedAt || null,
          createdAt: old?.member.createdAt || new Date(),
          player: captain
            ? playerFromProfile(account)
            : old?.member.status === "accepted"
              ? old.member.player
              : pendingPlayer(row.email),
        };
      }),
    );
    const rows = await rosterRows(db, team.id);
    await db
      .update(playerTeams)
      .set({ roster: rows.map((row) => row.member.player) })
      .where(eq(playerTeams.id, team.id));
    return { ok: true, id: team.id };
  });
}
export async function respondToTeam(user: AuthUser, id: number, accept: boolean) {
  return getDb().transaction(async (db) => {
    const account = await accountUser(db, user);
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
    if (accept) await assertTeamLimit(db, user.id);
    await db
      .update(teamMembers)
      .set({
        userId: user.id,
        status: accept ? "accepted" : "declined",
        joinedAt: accept ? new Date() : null,
        player: accept ? playerFromProfile(account) : pendingPlayer(member.email),
        updatedAt: new Date(),
      })
      .where(eq(teamMembers.id, id));
    const updated = await rosterRows(db, candidate.teamId);
    await db
      .update(playerTeams)
      .set({ roster: updated.map((row) => row.member.player) })
      .where(eq(playerTeams.id, candidate.teamId));
    return { ok: true };
  });
}
export async function leaveOrDeleteTeam(user: AuthUser, id: number, remove: boolean) {
  return getDb().transaction(async (db) => {
    await accountUser(db, user);
    const [team] = await db.select().from(playerTeams).where(eq(playerTeams.id, id)).for("update");
    if (!team) throw new RegistrationError("notFound", 404);
    const rows = await rosterRows(db, id);
    const own = rows.find(
      (row) => row.member.userId === user.id && row.member.status === "accepted",
    );
    if (!own || (remove && team.captainId !== user.id))
      throw new RegistrationError("notFound", 404);
    const protectedRows = await lockedNoShows(db, id);
    if (protectedRows.some((row) => row.userId === user.id))
      throw new RegistrationError("rosterLocked", 409);
    const confirmed = await db
      .select()
      .from(eventTeams)
      .where(and(eq(eventTeams.playerTeamId, id), eq(eventTeams.status, "confirmed")));
    if (remove && confirmed.some((entry) => !tournamentFinished(entry.eventSnapshot))) {
      const current = await db
        .select()
        .from(siteContent)
        .where(
          inArray(
            siteContent.id,
            confirmed.map((entry) => entry.eventKey),
          ),
        );
      if (
        confirmed.some((entry) => {
          const event = current.find((event) => event.id === entry.eventKey);
          return event && !tournamentFinished(event.data);
        })
      )
        throw new RegistrationError("rosterLocked", 409);
    }
    await invalidatePending(db, id);
    if (remove) {
      await db.delete(playerTeams).where(eq(playerTeams.id, id));
    } else {
      await db.delete(teamMembers).where(eq(teamMembers.id, own.member.id));
      const rest = rows.filter((row) => row.member.id !== own.member.id);
      if (team.captainId === user.id) {
        const successor = firstJoined(rest);
        if (!successor) {
          await db.delete(playerTeams).where(eq(playerTeams.id, id));
          return { ok: true };
        }
        await db
          .update(playerTeams)
          .set({ captainId: successor.account!.id })
          .where(eq(playerTeams.id, id));
        await db
          .update(eventTeams)
          .set({ captainId: successor.account!.id })
          .where(eq(eventTeams.playerTeamId, id));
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
export async function inviteTeamToEvent(
  user: AuthUser,
  teamId: number,
  eventId: number,
  proof?: ConsentProof,
  acceptCaptain = true,
) {
  return getDb().transaction(async (db) => {
    await verifiedUser(db, user);
    const event = await lockEvent(db, eventId);
    if (registrationSettings(event.data).mode !== "team") throw new RegistrationError("invalid");
    const team = await ownedTeam(db, user, teamId);
    const snapshot = snapshotEvent(event);
    const hash = acceptCaptain ? requireConsent(proof, snapshot) : eventConsent(snapshot).rulesHash;
    const rows = await rosterRows(db, teamId);
    if (!rosterReady(rows)) throw new RegistrationError("teamReady", 409);
    if (
      rows.some(
        ({ member, account }) =>
          member.status === "accepted" &&
          (!account?.emailVerified || account.email !== member.email),
      )
    )
      throw new RegistrationError("teamReady", 409);
    const [commitment] = await db
      .select()
      .from(eventCommitments)
      .where(and(eq(eventCommitments.eventKey, eventId), eq(eventCommitments.userId, user.id)))
      .limit(1);
    if (commitment && commitment.teamKey !== teamId) throw new RegistrationError("committed", 409);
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
    if (!acceptCaptain) {
      const [pending] = await db
        .select()
        .from(eventTeams)
        .where(
          and(
            eq(eventTeams.eventKey, eventId),
            eq(eventTeams.playerTeamId, teamId),
            eq(eventTeams.status, "pending"),
          ),
        )
        .limit(1)
        .for("update");
      if (pending && sameRules(pending.eventSnapshot, snapshot)) {
        const previous = await db
          .select()
          .from(eventInvitations)
          .where(eq(eventInvitations.teamId, pending.id));
        if (
          previous.length === included.length &&
          included.every(({ member, account }) =>
            previous.some((invite) => invite.slot === member.slot && invite.userId === account!.id),
          )
        ) {
          const declined = previous.filter((invite) => invite.status === "declined");
          if (declined.length) {
            await invitationBudget(
              db,
              declined.map((invite) => invite.email),
              user.id,
            );
            await db
              .update(eventInvitations)
              .set({ status: "pending" })
              .where(
                inArray(
                  eventInvitations.id,
                  declined.map((invite) => invite.id),
                ),
              );
          }
          return { ok: true, id: pending.id };
        }
      }
    }
    await invitationBudget(
      db,
      included.filter((row) => row.account?.id !== user.id).map((row) => row.member.email),
      user.id,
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
        eventSnapshot: {
          ...snapshot,
          ...(!acceptCaptain ? { captainConsentOnRegistration: true } : {}),
        },
      })
      .returning();
    if (acceptCaptain) await commitToTeam(db, eventId, user.id, teamId, team.name, hash);
    await db.insert(eventInvitations).values(
      included.map(({ member, account }) => ({
        eventKey: eventId,
        teamId: entry.id,
        email: member.email,
        userId: account!.id,
        slot: member.slot,
        status:
          acceptCaptain && account!.id === user.id ? ("accepted" as const) : ("pending" as const),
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
export async function respondToInvitation(
  user: AuthUser,
  id: number,
  accept: boolean,
  proof?: ConsentProof,
) {
  return getDb().transaction(async (db) => {
    const account = accept ? await verifiedUser(db, user) : await accountUser(db, user);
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
    const event = candidate.replacement
      ? await lockReplacementEvent(db, candidate.eventKey)
      : await lockEvent(db, candidate.eventKey);
    const [team] = await db
      .select()
      .from(eventTeams)
      .where(eq(eventTeams.id, candidate.teamId))
      .for("update");
    if (
      !team ||
      (team.status !== "pending" && !(team.status === "confirmed" && candidate.replacement)) ||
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
          (candidate.replacement ? row.member.slot >= 5 : row.member.slot === candidate.slot),
      )
    )
      throw new RegistrationError("notFound", 404);
    if (accept)
      await commitToTeam(
        db,
        event.id,
        user.id,
        team.playerTeamId,
        team.name,
        requireConsent(proof, snapshotEvent(event)),
      );
    const [updated] = await db
      .update(eventInvitations)
      .set({ status: accept ? "accepted" : "declined", player: playerFromProfile(account) })
      .where(and(eq(eventInvitations.id, id), eq(eventInvitations.status, "pending")))
      .returning();
    if (!updated) throw new RegistrationError("invalid", 409);
    if (accept && candidate.replacement && team.status === "confirmed") {
      const existing = await db
        .select()
        .from(eventRegistrations)
        .where(eq(eventRegistrations.teamId, team.id));
      if (existing.length >= 7) throw new RegistrationError("rosterLocked", 409);
      await assertFree(db, event.id, [account.email]);
      await addPlayer(
        db,
        event.id,
        playerFromProfile(account),
        snapshotEvent(event),
        team.captainId,
        team.id,
        true,
      );
    }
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
    if (
      rows.some(
        ({ member, account }) =>
          member.status === "accepted" &&
          (!account?.emailVerified || account.email !== member.email),
      )
    )
      throw new RegistrationError("teamReady", 409);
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
    let invitations = await db
      .select()
      .from(eventInvitations)
      .where(eq(eventInvitations.teamId, entry.id));
    if (entry.eventSnapshot.captainConsentOnRegistration === true) {
      const hash = requireConsent(input, snapshot);
      if (
        rows.some(
          ({ member, account }) =>
            member.status === "accepted" &&
            (!account?.emailVerified || account.email !== member.email),
        )
      )
        throw new RegistrationError("teamReady", 409);
      const captain = rows.find(
        ({ member }) => member.userId === user.id && member.status === "accepted",
      );
      const invitation =
        captain &&
        invitations.find(
          (invite) => invite.userId === user.id && invite.slot === captain.member.slot,
        );
      if (!invitation || !["pending", "accepted", "declined"].includes(invitation.status))
        throw new RegistrationError("teamReady", 409);
      await commitToTeam(db, eventId, user.id, team.id, team.name, hash);
      await db
        .update(eventInvitations)
        .set({ status: "accepted" })
        .where(eq(eventInvitations.id, invitation.id));
      invitations = invitations.map((invite) =>
        invite.id === invitation.id ? { ...invite, status: "accepted" as const } : invite,
      );
    }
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
    if (
      rows
        .filter(({ member }) => member.status === "accepted")
        .some(({ member }) => !included.some((row) => row.member.id === member.id))
    )
      throw new RegistrationError("teamReady", 409);
    const commitments = await db
      .select()
      .from(eventCommitments)
      .where(and(eq(eventCommitments.eventKey, eventId), eq(eventCommitments.teamKey, team.id)));
    if (
      included.some(
        (row) =>
          !commitments.some(
            (lock) =>
              lock.userId === row.account?.id &&
              lock.rulesHash === eventConsent(snapshot).rulesHash,
          ),
      )
    )
      throw new RegistrationError("consent", 409);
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

export async function assertTeamLimit(db: Tx, userId: number) {
  const memberships = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(and(eq(teamMembers.userId, userId), eq(teamMembers.status, "accepted")));
  if (new Set(memberships.map((row) => row.teamId)).size >= 4)
    throw new RegistrationError("teamLimit", 409);
}
export function tournamentFinished(data: Record<string, unknown>) {
  return ["finished", "cancelled"].includes(String(data.status));
}
export async function lockedNoShows(db: Tx, teamId: number) {
  const entries = await db
    .select({ entry: eventTeams, event: siteContent })
    .from(eventTeams)
    .innerJoin(siteContent, eq(siteContent.id, eventTeams.eventKey))
    .where(and(eq(eventTeams.playerTeamId, teamId), eq(eventTeams.status, "confirmed")));
  const active = entries
    .filter((row) => !tournamentFinished(row.event.data))
    .map((row) => row.entry.id);
  if (!active.length) return [];
  return (
    await db.select().from(eventRegistrations).where(inArray(eventRegistrations.teamId, active))
  ).filter((row) => row.playerSnapshot.noShow);
}
export async function lockReplacementEvent(db: Tx, id: number) {
  const [event] = await db
    .select()
    .from(siteContent)
    .where(and(eq(siteContent.id, id), eq(siteContent.kind, "events")))
    .for("update");
  if (!event?.visible) throw new RegistrationError("notFound", 404);
  if (!replacementOpen(event.data)) throw new RegistrationError("replacementClosed", 409);
  return event;
}
