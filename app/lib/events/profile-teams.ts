import "server-only";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventInvitations,
  eventTeams,
  playerTeams,
  siteContent,
  teamMembers,
  users,
} from "../../../db/schema";
import type { AuthUser } from "../auth";
import { cleanupClosedInvitations, rosterReady } from "./team-management-server";
import { registrationOpen } from "./registration-model";
import { snapshotEvent } from "./registration-transaction";
import { isTournament } from "../../events/event-detail-model";

export async function profileTeams(user: AuthUser) {
  await cleanupClosedInvitations();
  const db = getDb();
  const ownMemberships = await db
    .select()
    .from(teamMembers)
    .where(and(eq(teamMembers.userId, user.id), eq(teamMembers.status, "accepted")));
  const teams = await db
    .select()
    .from(playerTeams)
    .where(
      or(
        eq(playerTeams.captainId, user.id),
        ownMemberships.length
          ? inArray(
              playerTeams.id,
              ownMemberships.map((row) => row.teamId),
            )
          : undefined,
      ),
    )
    .orderBy(desc(playerTeams.updatedAt))
    .limit(100);
  const ids = teams.map((team) => team.id);
  const members = ids.length
    ? await db
        .select({ member: teamMembers, account: users })
        .from(teamMembers)
        .leftJoin(users, eq(users.id, teamMembers.userId))
        .where(inArray(teamMembers.teamId, ids))
    : [];
  const entries = ids.length
    ? await db
        .select()
        .from(eventTeams)
        .where(inArray(eventTeams.playerTeamId, ids))
        .orderBy(desc(eventTeams.createdAt))
    : [];
  const invitations = entries.length
    ? await db
        .select()
        .from(eventInvitations)
        .where(
          inArray(
            eventInvitations.teamId,
            entries.map((row) => row.id),
          ),
        )
    : [];
  const events = await db
    .select()
    .from(siteContent)
    .where(and(eq(siteContent.kind, "events"), eq(siteContent.visible, true)));
  const pendingMemberships = await db
    .select({ member: teamMembers, team: playerTeams })
    .from(teamMembers)
    .innerJoin(playerTeams, eq(playerTeams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.email, user.email.toLowerCase()), eq(teamMembers.status, "pending")))
    .limit(100);
  const eventRequests = await db
    .select({ request: eventInvitations, team: eventTeams })
    .from(eventInvitations)
    .innerJoin(eventTeams, eq(eventTeams.id, eventInvitations.teamId))
    .where(
      and(
        eq(eventInvitations.userId, user.id),
        eq(eventInvitations.email, user.email.toLowerCase()),
      ),
    )
    .orderBy(desc(eventInvitations.createdAt))
    .limit(200);
  return {
    viewer: {
      firstName: user.firstName,
      lastName: user.lastName,
      nickname: user.nickname,
      email: user.email,
    },
    events: events
      .filter((event) => registrationOpen(event.data))
      .map((event) => ({
        id: event.id,
        name: String(event.data.name || ""),
        nameEn: String(event.data.nameEn || event.data.name || ""),
        tournament: isTournament(event.data),
      })),
    teams: teams.map((team) => {
      const rows = members
        .filter((row) => row.member.teamId === team.id)
        .sort((a, b) => a.member.slot - b.member.slot);
      const captain = team.captainId === user.id;
      const ready = rosterReady(rows);
      return {
        id: team.id,
        name: team.name,
        logoUrl: team.logoUrl,
        captain,
        ready,
        roster: rows.map(({ member }) =>
          captain
            ? member.player
            : {
                ...member.player,
                firstName: "",
                lastName: "",
                email: "",
                discord: "",
                telegram: "",
              },
        ),
        members: rows.map(({ member, account }) => ({
          id: member.id,
          slot: member.slot,
          nickname: member.player.nickname,
          photoUrl: member.player.photoUrl,
          status: member.status,
          verified: Boolean(account?.emailVerified && account.email === member.email),
        })),
        entries: entries
          .filter((entry) => entry.playerTeamId === team.id)
          .map((entry) => {
            const event = events.find((event) => event.id === entry.eventKey);
            const current: Record<string, unknown> | null = event ? snapshotEvent(event) : null;
            const unchangedRules =
              current &&
              ["conditionsUk", "conditionsEn", "regulationsUk", "regulationsEn"].every(
                (key) => current[key] === entry.eventSnapshot[key],
              );
            const requests = invitations.filter((invite) => invite.teamId === entry.id);
            const tournamentReady =
              ready &&
              entry.status === "pending" &&
              Boolean(unchangedRules) &&
              rows
                .filter((row) => row.member.slot < 5)
                .every((row) =>
                  requests.some(
                    (invite) =>
                      invite.slot === row.member.slot &&
                      invite.userId === row.account?.id &&
                      invite.status === "accepted",
                  ),
                );
            return {
              id: entry.id,
              eventKey: entry.eventKey,
              eventName: String(entry.eventSnapshot.name || ""),
              status: entry.status,
              ready: tournamentReady,
              members: requests.map((invite) => ({
                slot: invite.slot,
                nickname: invite.player.nickname,
                photoUrl: invite.player.photoUrl,
                status: invite.status,
              })),
              rulesCurrent: Boolean(unchangedRules),
            };
          }),
      };
    }),
    requests: [
      ...pendingMemberships.map(({ member, team }) => ({
        id: member.id,
        kind: "team" as const,
        teamName: team.name,
        logoUrl: team.logoUrl,
        eventKey: null as number | null,
        eventName: "",
        status: member.status as string,
        reserve: member.slot >= 5,
        player: member.player,
        open: true,
      })),
      ...eventRequests
        .filter(({ request }) => request.slot !== 0)
        .map(({ request, team }) => ({
          id: request.id,
          kind: "event" as const,
          teamName: team.name,
          logoUrl: team.logoUrl,
          eventKey: team.eventKey as number | null,
          eventName: String(team.eventSnapshot.name || ""),
          status: request.status as string,
          reserve: request.slot >= 5,
          player: request.player,
          open:
            team.status === "pending" &&
            Boolean(
              events.find((event) => event.id === team.eventKey && registrationOpen(event.data)),
            ),
        })),
    ],
  };
}
