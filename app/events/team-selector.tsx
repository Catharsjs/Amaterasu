"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { ProfileTeamData } from "../profile/team-panels";
type Team = ProfileTeamData["teams"][number];
export function teamUnavailableReason(team: Team, eventId: number, en: boolean) {
  const starters = team.members.filter((member) => member.slot < 5);
  if (starters.length !== 5 || starters.some((member) => member.status !== "accepted"))
    return en
      ? "All five starters must join the team"
      : "Усі 5 основних гравців мають прийняти запрошення в команду";
  if (starters.some((member) => !member.verified))
    return en
      ? "All five starters must verify their email"
      : "Усі 5 основних гравців мають підтвердити пошту";
  const entry = team.entries.find(
    (entry) => entry.eventKey === eventId && entry.status === "pending",
  );
  if (!entry)
    return en
      ? "Send tournament invitations from Teams in your profile"
      : "Надішліть запрошення на турнір із вкладки «Команди» у профілі";
  if (!entry.rulesCurrent)
    return en
      ? "The rules changed: send new tournament invitations"
      : "Умови змінилися: надішліть нові запрошення на турнір";
  if (!entry.ready)
    return en
      ? "All five starters must accept the tournament invitation"
      : "Усі 5 основних гравців мають підтвердити участь у турнірі";
  return "";
}
export function TeamPlayerCards({ team, en }: { team: Team; en: boolean }) {
  return (
    <ul className="registration-team-players">
      {team.members.map((member) => (
        <li key={member.id}>
          {member.photoUrl ? (
            <Image src={member.photoUrl} alt="" width={120} height={120} unoptimized />
          ) : (
            <span className="team-player-placeholder" aria-hidden="true">
              ◯
            </span>
          )}
          <strong>{member.nickname}</strong>
          <small>
            {member.slot === 0
              ? en
                ? "Captain"
                : "Капітан"
              : member.slot >= 5
                ? en
                  ? "Reserve"
                  : "Запасний"
                : en
                  ? "Starter"
                  : "Основний"}
          </small>
          <small>
            {member.status === "accepted"
              ? en
                ? "Joined"
                : "У команді"
              : en
                ? "Invitation pending"
                : "Очікує підтвердження"}
          </small>
        </li>
      ))}
    </ul>
  );
}
export function TeamSelector({
  teams,
  eventId,
  selected,
  onChange,
  en,
}: {
  teams: Team[];
  eventId: number;
  selected?: number;
  onChange: (team: Team) => void;
  en: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = teams.find((team) => team.id === selected);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="registration-team-select" ref={root}>
      <button
        type="button"
        className="team-select-trigger"
        aria-expanded={open}
        aria-controls="registration-team-options"
        onClick={() => setOpen((value) => !value)}
      >
        {current?.logoUrl && (
          <Image src={current.logoUrl} alt="" width={40} height={40} unoptimized />
        )}
        <span>{current?.name || (en ? "Choose a team" : "Оберіть команду")}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div id="registration-team-options" className="team-select-options">
          {teams.length ? (
            teams.map((team) => {
              const reason = teamUnavailableReason(team, eventId, en);
              return (
                <button
                  type="button"
                  key={team.id}
                  aria-disabled={Boolean(reason)}
                  title={reason}
                  onClick={() => {
                    if (!reason) {
                      onChange(team);
                      setOpen(false);
                    }
                  }}
                >
                  {team.logoUrl && (
                    <Image src={team.logoUrl} alt="" width={44} height={44} unoptimized />
                  )}
                  <span>
                    <strong>{team.name}</strong>
                    {reason && <small>{reason}</small>}
                  </span>
                </button>
              );
            })
          ) : (
            <p>
              {en ? "Create a team in your profile first." : "Спочатку створіть команду у профілі."}
            </p>
          )}
        </div>
      )}
      {current && <TeamPlayerCards team={current} en={en} />}
    </div>
  );
}
