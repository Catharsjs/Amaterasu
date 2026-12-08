import type { ProfileTeamData } from "../profile/team-panels";

export type RegistrationTeam = ProfileTeamData["teams"][number];
export type TeamMember = RegistrationTeam["members"][number];

export function teamRequirements(team: RegistrationTeam) {
  const active = team.members.filter((member) => member.status === "accepted");
  return {
    complete: [0, 1, 2, 3, 4].every((slot) => active.some((member) => member.slot === slot)),
    verified: active.length > 0 && active.every((member) => member.verified),
  };
}

export function teamSelectionReason(team: RegistrationTeam, en: boolean) {
  const { complete, verified } = teamRequirements(team);
  if (!complete)
    return en
      ? "All five starting positions must be occupied by players who joined the team."
      : "Усі 5 основних позицій мають займати гравці, які долучилися до команди.";
  if (!verified)
    return en
      ? "All team members must verify their email."
      : "Усі учасники команди мають підтвердити електронну пошту.";
  return "";
}

export function teamEventEntry(team: RegistrationTeam, eventId: number) {
  return team.entries.find((entry) => entry.eventKey === eventId && entry.status === "pending");
}

export function tournamentMemberReady(
  team: RegistrationTeam,
  member: TeamMember,
  eventId: number,
  captainAccepted: boolean,
) {
  const entry = teamEventEntry(team, eventId);
  if (!entry?.rulesCurrent || member.status !== "accepted" || !member.verified) return false;
  if (member.captain) return captainAccepted;
  return entry.members.some(
    (request) => request.memberId === member.id && request.status === "accepted",
  );
}

export function teamUnavailableReason(
  team: RegistrationTeam,
  eventId: number,
  en: boolean,
  captainAccepted = true,
) {
  const reason = teamSelectionReason(team, en);
  if (reason) return reason;
  const entry = teamEventEntry(team, eventId);
  if (!entry)
    return en
      ? "Send tournament invitations using Gather team."
      : "Надішліть запити на участь кнопкою «Скликати команду».";
  if (!entry.rulesCurrent)
    return en
      ? "The rules changed: gather the team again."
      : "Умови змінилися: скличте команду повторно.";
  if (
    !team.members
      .filter((member) => member.status === "accepted")
      .every((member) => tournamentMemberReady(team, member, eventId, captainAccepted))
  )
    return en
      ? "All players must confirm participation and agree to the rules."
      : "Усі гравці мають підтвердити участь і погодитися з умовами.";
  return "";
}
