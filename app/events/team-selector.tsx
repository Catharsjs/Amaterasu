"use client";
import Image from "next/image";
import { TeamRosterRow } from "../profile/team-roster-row";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ProfileTeamData } from "../profile/team-panels";
type Team = ProfileTeamData["teams"][number];
export function teamUnavailableReason(team: Team, eventId: number, en: boolean) {
  const starters = team.members.filter((member) => member.slot < 5);
  if (starters.length !== 5 || starters.some((member) => member.status !== "accepted"))
    return en
      ? "Invite players to the team. All five starters must accept their invitations."
      : "Запросіть гравців до команди. Усі 5 основних гравців мають прийняти запрошення.";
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
export function TeamPlayerCards({
  team,
  en,
  busy = false,
  onTransfer,
}: {
  team: Team;
  en: boolean;
  busy?: boolean;
  onTransfer?: (memberId: number) => void;
}) {
  return (
    <ul className="registration-team-players team-roster-list">
      {team.members.map((member) => (
        <li key={member.id}>
          <TeamRosterRow
            player={{
              ...member,
              email: team.captain ? team.roster[team.members.indexOf(member)]?.email : "",
            }}
            role={member.captain ? "captain" : member.slot >= 5 ? "reserve" : "player"}
            status={member.status}
            verified={member.verified}
            en={en}
            busy={busy}
            onTransfer={onTransfer && !member.captain ? () => onTransfer(member.id) : undefined}
          />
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
  membershipCount = teams.length,
}: {
  teams: Team[];
  eventId: number;
  selected?: number;
  onChange: (team: Team) => void;
  en: boolean;
  membershipCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = teams.find((team) => team.id === selected);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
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
      {!teams.length && (
        <p className="registration-team-hint" role="note">
          {en
            ? membershipCount
              ? "Only the captain can register a team."
              : "You need a team to register for the tournament."
            : membershipCount
              ? "Зареєструвати команду може лише капітан."
              : "Для реєстрації на турнір потрібно створити команду."}{" "}
          <Link href="/profile?tab=teams">
            {membershipCount
              ? en
                ? "View your teams"
                : "Переглянути свої команди"
              : en
                ? "Create a team"
                : "Створити команду"}{" "}
            ↗
          </Link>
        </p>
      )}
      {teams
        .filter(
          (team) =>
            team.members.filter((member) => member.slot < 5 && member.status === "accepted")
              .length < 5,
        )
        .map((team) => (
          <p key={team.id} className="registration-team-hint" role="note">
            <strong>{team.name}</strong>
            {": "}
            {en
              ? "the team is incomplete or waiting for confirmations."
              : "команда неповна або очікує підтвердження гравців."}{" "}
            <Link href="/profile?tab=teams">
              {en ? "Invite players to the team" : "Запросити гравців до команди"} ↗
            </Link>
          </p>
        ))}
      <div className="team-select-control">
        <button
          ref={trigger}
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
          <svg
            className="team-select-arrow"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="square"
            strokeLinejoin="miter"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <div
          id="registration-team-options"
          className="team-select-options"
          data-open={open}
          aria-hidden={!open}
          inert={!open}
        >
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
                      trigger.current?.focus();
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
      </div>
      {current && <TeamPlayerCards team={current} en={en} />}
    </div>
  );
}
