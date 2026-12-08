import "server-only";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  eventInvitations,
  eventCommitments,
  eventRegistrations,
  eventTeams,
  playerTeams,
  siteContent,
  teamMembers,
  users,
} from "../../../db/schema";
import type { AuthUser } from "../auth";
import { cleanupClosedInvitations, rosterReady } from "./team-management-server";
import { registrationOpen, replacementOpen } from "./registration-model";
import { snapshotEvent } from "./registration-transaction";
import { isTournament } from "../../events/event-detail-model";

import { playerFromProfile, pendingPlayer } from "./player-profile";
import { eventConsent } from "./event-consent";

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
  const rawMembers = ids.length
    ? await db
        .select({ member: teamMembers, account: users })
        .from(teamMembers)
        .leftJoin(users, eq(users.id, teamMembers.userId))
        .where(inArray(teamMembers.teamId, ids))
    : [];
  const members = rawMembers.map((row) => ({
    ...row,
    member: {
      ...row.member,
      player:
        row.member.status === "accepted" && row.account
          ? playerFromProfile(row.account)
          : pendingPlayer(row.member.email),
    },
  }));
  const commitments = await db
    .select()
    .from(eventCommitments)
    .where(eq(eventCommitments.userId, user.id));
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
    .select({
      member: teamMembers,
      team: playerTeams,
      sender: { firstName: users.firstName, nickname: users.nickname, lastName: users.lastName },
    })
    .from(teamMembers)
    .innerJoin(playerTeams, eq(playerTeams.id, teamMembers.teamId))
    .leftJoin(users, eq(users.id, playerTeams.captainId))
    .where(and(eq(teamMembers.email, user.email.toLowerCase()), eq(teamMembers.status, "pending")))
    .limit(100);
  const eventRequests = await db
    .select({
      request: eventInvitations,
      team: eventTeams,
      sender: { firstName: users.firstName, nickname: users.nickname, lastName: users.lastName },
    })
    .from(eventInvitations)
    .innerJoin(eventTeams, eq(eventTeams.id, eventInvitations.teamId))
    .leftJoin(users, eq(users.id, eventTeams.captainId))
    .where(
      and(
        eq(eventInvitations.userId, user.id),
        eq(eventInvitations.email, user.email.toLowerCase()),
      ),
    )
    .orderBy(desc(eventInvitations.createdAt))
    .limit(200);
  const registrations = entries.length
    ? await db
        .select()
        .from(eventRegistrations)
        .where(
          inArray(
            eventRegistrations.teamId,
            entries.map((row) => row.id),
          ),
        )
    : [];
  const membershipCount = new Set(ownMemberships.map((row) => row.teamId)).size;
  return {
    membershipCount,
    viewer: {
      firstName: user.firstName,
      lastName: user.lastName,
      nickname: user.nickname,
      email: user.email,
      photoUrl: user.photoUrl || "",
      telegram: user.telegram || "",
      discord: user.discord || "",
      emailVerified: user.emailVerified === true,
    },
    commitments: commitments.map((row) => ({
      eventKey: row.eventKey,
      teamKey: row.teamKey,
      teamName: row.teamName,
    })),
    events: events
      .filter((event) => registrationOpen(event.data))
      .map((event) => ({
        id: event.id,
        name: String(event.data.name || ""),
        nameEn: String(event.data.nameEn || event.data.name || ""),
        tournament: isTournament(event.data),
        rules: eventConsent(snapshotEvent(event)),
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
        captainSlot: rows.find((row) => row.member.userId === team.captainId)?.member.slot ?? 0,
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
          captain: member.userId === team.captainId,
          firstName: member.player.firstName,
          lastName: member.player.lastName,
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
                .filter((row) => row.member.slot < 5 || row.member.status === "accepted")
                .every(
                  (row) =>
                    row.account?.emailVerified &&
                    row.account.email === row.member.email &&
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
                memberId:
                  rows.find(
                    (row) => row.member.slot === invite.slot && row.account?.id === invite.userId,
                  )?.member.id ?? null,
                slot: invite.slot,
                nickname: invite.player.nickname,
                photoUrl: invite.player.photoUrl,
                status: invite.status,
              })),
              rulesCurrent: Boolean(unchangedRules),
              replacementOpen:
                entry.status === "confirmed" && !!event?.visible && replacementOpen(event.data),
              roster: registrations
                .filter((row) => row.teamId === entry.id)
                .map((row) => ({
                  id: row.id,
                  nickname: row.playerSnapshot.nickname,
                  reserve: row.playerSnapshot.reserve === true,
                  noShow: row.playerSnapshot.noShow === true,
                })),
              availableReserves: rows
                .filter(
                  (row) =>
                    row.member.slot >= 5 &&
                    row.member.status === "accepted" &&
                    row.account?.emailVerified &&
                    !registrations.some(
                      (item) => item.teamId === entry.id && item.userId === row.account?.id,
                    ) &&
                    !requests.some(
                      (item) =>
                        item.userId === row.account?.id &&
                        ["accepted", "pending"].includes(item.status),
                    ),
                )
                .map((row) => ({ id: row.member.id, nickname: row.member.player.nickname })),
            };
          }),
      };
    }),
    requests: [
      ...pendingMemberships.map(({ member, team, sender }) => ({
        senderName: sender
          ? [sender.firstName, sender.nickname ? `«${sender.nickname}»` : "", sender.lastName]
              .filter(Boolean)
              .join(" ")
          : "",
        id: member.id,
        kind: "team" as const,
        teamName: team.name,
        logoUrl: team.logoUrl,
        eventKey: null as number | null,
        eventName: "",
        status: member.status as string,
        reserve: member.slot >= 5,
        player: playerFromProfile(user),
        canAccept: membershipCount < 4,
        blockedTeam: "",
        rules: eventConsent({}),
        open: true,
      })),
      ...eventRequests
        .filter(
          ({ request, team }) => request.userId !== team.captainId || request.status === "pending",
        )
        .map(({ request, team, sender }) => ({
          senderName: sender
            ? [sender.firstName, sender.nickname ? `«${sender.nickname}»` : "", sender.lastName]
                .filter(Boolean)
                .join(" ")
            : "",
          id: request.id,
          kind: "event" as const,
          teamName: team.name,
          logoUrl: team.logoUrl,
          eventKey: team.eventKey as number | null,
          eventName: String(team.eventSnapshot.name || ""),
          status: request.status as string,
          reserve: request.slot >= 5,
          player: playerFromProfile(user),
          rules: eventConsent(team.eventSnapshot),
          blockedTeam:
            commitments.find(
              (row) => row.eventKey === team.eventKey && row.teamKey !== team.playerTeamId,
            )?.teamName || "",
          canAccept:
            user.emailVerified === true &&
            !commitments.some(
              (row) => row.eventKey === team.eventKey && row.teamKey !== team.playerTeamId,
            ) &&
            Boolean(
              events.find(
                (event) =>
                  event.id === team.eventKey &&
                  eventConsent(snapshotEvent(event)).rulesHash ===
                    eventConsent(team.eventSnapshot).rulesHash,
              ),
            ),
          open:
            (team.status === "pending" || (team.status === "confirmed" && request.replacement)) &&
            Boolean(
              events.find(
                (event) =>
                  event.id === team.eventKey &&
                  (request.replacement
                    ? replacementOpen(event.data)
                    : registrationOpen(event.data)),
              ),
            ),
        })),
    ],
  };
}
