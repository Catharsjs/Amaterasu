import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import {
  adminAuditLogs,
  eventInvitations,
  eventRegistrations,
  eventTeams,
  mediaAssets,
  mediaDeletionJobs,
  playerTeams,
  teamMembers,
  users,
} from "../../db/schema";
import type { AuthUser } from "./auth";
import type { Tx } from "./events/registration-transaction";

// Called inside the email-confirmed deletion transaction. Historical results remain anonymous.
export async function eraseAccountData(tx: Tx, user: AuthUser) {
  const email = user.email.toLowerCase();
  const pending = await tx
    .select({ id: eventTeams.id })
    .from(eventTeams)
    .innerJoin(eventInvitations, eq(eventInvitations.teamId, eventTeams.id))
    .where(
      and(
        eq(eventTeams.status, "pending"),
        eq(eventInvitations.email, email),
        sql`${eventInvitations.slot}<5`,
      ),
    );
  if (pending.length) {
    await tx
      .update(eventTeams)
      .set({ status: "cancelled" })
      .where(
        inArray(
          eventTeams.id,
          pending.map((row) => row.id),
        ),
      );
    await tx.delete(eventInvitations).where(
      inArray(
        eventInvitations.teamId,
        pending.map((row) => row.id),
      ),
    );
  }
  const affected = await tx
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(or(eq(teamMembers.userId, user.id), eq(teamMembers.email, email)));
  const teams = await tx
    .select()
    .from(playerTeams)
    .where(
      or(
        eq(playerTeams.captainId, user.id),
        affected.length
          ? inArray(
              playerTeams.id,
              affected.map((row) => row.teamId),
            )
          : undefined,
        sql`exists (select 1 from jsonb_array_elements(${playerTeams.roster}) p where lower(p->>'email')=${email})`,
      ),
    )
    .orderBy(asc(playerTeams.id))
    .for("update");
  if (teams.length) {
    const cancelled = await tx
      .update(eventTeams)
      .set({ status: "cancelled" })
      .where(
        and(
          inArray(
            eventTeams.playerTeamId,
            teams.map((row) => row.id),
          ),
          eq(eventTeams.status, "pending"),
        ),
      )
      .returning({ id: eventTeams.id });
    if (cancelled.length)
      await tx.delete(eventInvitations).where(
        inArray(
          eventInvitations.teamId,
          cancelled.map((row) => row.id),
        ),
      );
  }
  await tx
    .delete(eventInvitations)
    .where(or(eq(eventInvitations.email, email), eq(eventInvitations.userId, user.id)));
  await tx
    .delete(teamMembers)
    .where(or(eq(teamMembers.email, email), eq(teamMembers.userId, user.id)));
  for (const team of teams) {
    const remaining = await tx
      .select({ member: teamMembers, account: users })
      .from(teamMembers)
      .leftJoin(users, eq(users.id, teamMembers.userId))
      .where(eq(teamMembers.teamId, team.id))
      .orderBy(asc(teamMembers.slot));
    let captainId = team.captainId;
    if (captainId === user.id) {
      const successor = remaining.find(
        (row) =>
          row.member.slot < 5 && row.member.status === "accepted" && row.account?.emailVerified,
      );
      if (!successor) {
        await tx.delete(playerTeams).where(eq(playerTeams.id, team.id));
        continue;
      }
      captainId = successor.account!.id;
      await tx.update(teamMembers).set({ slot: 0 }).where(eq(teamMembers.id, successor.member.id));
      successor.member.slot = 0;
    }
    await tx
      .update(playerTeams)
      .set({
        captainId,
        roster: remaining
          .sort((a, b) => a.member.slot - b.member.slot)
          .map((row) => row.member.player),
        updatedAt: new Date(),
      })
      .where(eq(playerTeams.id, team.id));
  }
  await tx
    .update(eventRegistrations)
    .set({
      userId: null,
      externalId: null,
      playerSnapshot: sql`jsonb_build_object('firstName','','lastName','','nickname','Deleted player','email','','discord','','telegram','','photoUrl','','externalId','','gameNickname','','submittedBy','','game',${eventRegistrations.playerSnapshot}->>'game','reserve',coalesce(${eventRegistrations.playerSnapshot}->'reserve','false'::jsonb),'playerRole',coalesce(${eventRegistrations.playerSnapshot}->>'playerRole',''))`,
    })
    .where(
      or(
        eq(eventRegistrations.userId, user.id),
        sql`lower(${eventRegistrations.playerSnapshot}->>'email')=${email}`,
      ),
    );
  await tx
    .update(adminAuditLogs)
    .set({ actorId: null, actorName: "Deleted account", actorEmail: "" })
    .where(or(eq(adminAuditLogs.actorId, user.id), eq(adminAuditLogs.actorEmail, email)));
  await tx
    .update(adminAuditLogs)
    .set({ targetName: "Deleted account", details: {} })
    .where(
      or(
        and(
          inArray(adminAuditLogs.targetKind, ["users", "members", "user"]),
          eq(adminAuditLogs.targetId, user.id),
        ),
        sql`position(${email} in lower(${adminAuditLogs.details}::text))>0`,
      ),
    );
  const assets = await tx.select().from(mediaAssets).where(eq(mediaAssets.ownerId, user.id));
  if (assets.length)
    await tx
      .insert(mediaDeletionJobs)
      .values(
        assets.map((asset) => ({
          path: asset.file.startsWith("avatars/") ? asset.file : `content/${asset.file}`,
        })),
      )
      .onConflictDoNothing();
  // Durably queue private avatar removal; the worker retries filesystem failures after commit.
  if (/^avatars\/(?:\d+|[a-f0-9-]{36})\.(png|jpg|webp)$/.test(user.avatarKey || ""))
    await tx.insert(mediaDeletionJobs).values({ path: user.avatarKey }).onConflictDoNothing();
}
