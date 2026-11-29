import "server-only";
import { desc, eq, inArray, or } from "drizzle-orm";
import { getDb } from "../../../db";
import { eventInvitations, eventTeams, playerTeams, siteContent } from "../../../db/schema";
import type { AuthUser } from "../auth";
import { registrationOpen } from "./registration-model";

export async function profileTeams(user: AuthUser) {
  const db = getDb();
  const ownInvitations = await db
    .select({ request: eventInvitations, team: eventTeams, event: siteContent })
    .from(eventInvitations)
    .innerJoin(eventTeams, eq(eventTeams.id, eventInvitations.teamId))
    .leftJoin(siteContent, eq(siteContent.id, eventTeams.eventId))
    .where(eq(eventInvitations.email, user.email.toLowerCase()))
    .orderBy(desc(eventInvitations.createdAt))
    .limit(200);
  const joinedTeamIds = ownInvitations
    .filter(({ request }) => request.status === "accepted")
    .map(({ team }) => team.playerTeamId)
    .filter((id): id is number => id !== null);
  const teams = await db
    .select()
    .from(playerTeams)
    .where(
      or(
        eq(playerTeams.captainId, user.id),
        joinedTeamIds.length ? inArray(playerTeams.id, joinedTeamIds) : undefined,
      ),
    )
    .orderBy(desc(playerTeams.updatedAt))
    .limit(100);
  const ids = teams.map((team) => team.id);
  const entries = ids.length
    ? await db
        .select()
        .from(eventTeams)
        .where(inArray(eventTeams.playerTeamId, ids))
        .orderBy(desc(eventTeams.createdAt))
    : [];
  const entryIds = entries.map((entry) => entry.id);
  const members = entryIds.length
    ? await db.select().from(eventInvitations).where(inArray(eventInvitations.teamId, entryIds))
    : [];
  return {
    teams: teams.map((team) => ({
      id: team.id,
      name: team.name,
      logoUrl: team.logoUrl,
      captain: team.captainId === user.id,
      // Only the captain may read teammates' contact information or reuse the roster.
      roster: team.captainId === user.id ? team.roster : [],
      entries: entries
        .filter((entry) => entry.playerTeamId === team.id)
        .map((entry) => ({
          id: entry.id,
          eventKey: entry.eventKey,
          eventName: String(entry.eventSnapshot.name || ""),
          status: entry.status,
          members: members
            .filter((member) => member.teamId === entry.id)
            .sort((a, b) => a.slot - b.slot)
            .map((member) => ({
              slot: member.slot,
              nickname: member.player.nickname,
              photoUrl: member.player.photoUrl,
              status: member.status,
            })),
        })),
    })),
    requests: ownInvitations
      .filter(({ request }) => request.slot !== 0)
      .map(({ request, team, event }) => ({
        id: request.id,
        teamName: team.name,
        logoUrl: team.logoUrl,
        eventKey: team.eventKey,
        eventName: String(team.eventSnapshot.name || ""),
        status: request.status,
        teamStatus: team.status,
        reserve: request.slot >= 5,
        player: request.player,
        open: Boolean(
          event?.visible &&
          registrationOpen(event.data) &&
          ["pending", "confirmed"].includes(team.status),
        ),
      })),
  };
}
