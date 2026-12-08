"use client";
import Image from "next/image";
import { TeamRosterRow } from "../profile/team-roster-row";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ProfileTeamData } from "../profile/team-panels";
import { teamRequirements, teamSelectionReason, tournamentMemberReady } from "./team-readiness";
export { teamUnavailableReason } from "./team-readiness";
type Team = ProfileTeamData["teams"][number];
export function TeamPlayerCards({
  team,
  en,
  busy = false,
  onTransfer,
  eventId,
  captainAccepted = false,
}: {
  team: Team;
  en: boolean;
  busy?: boolean;
  onTransfer?: (memberId: number) => void;
  eventId?: number;
  captainAccepted?: boolean;
}) {
  return (
    <ul className="registration-team-players team-roster-list">
      {team.members
        .filter((member) => eventId === undefined || member.status === "accepted")
        .map((member) => (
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
              ready={
                eventId === undefined
                  ? undefined
                  : tournamentMemberReady(team, member, eventId, captainAccepted)
              }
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
  captainAccepted = false,
}: {
  teams: Team[];
  eventId: number;
  selected?: number;
  onChange: (team: Team) => void;
  en: boolean;
  membershipCount?: number;
  captainAccepted?: boolean;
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
      <div className="team-select-control">
        <button
          ref={trigger}
          type="button"
          className={`team-select-trigger${current ? " has-team" : ""}`}
          aria-expanded={open}
          aria-controls="registration-team-options"
          onClick={() => setOpen((value) => !value)}
        >
          {current?.logoUrl && (
            <Image src={current.logoUrl} alt="" width={80} height={80} unoptimized />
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
              const reason = teamSelectionReason(team, en);
              const requirements = teamRequirements(team);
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
                    <span className="team-option-checklist" role="list">
                      {[
                        {
                          done: requirements.complete,
                          text: en
                            ? "Full team: 5 starting players"
                            : "\u041a\u043e\u043c\u0430\u043d\u0434\u0430 \u0432 \u043f\u043e\u0432\u043d\u043e\u043c\u0443 \u0441\u043a\u043b\u0430\u0434\u0456 (5 \u0433\u0440\u0430\u0432\u0446\u0456\u0432)",
                        },
                        {
                          done: requirements.verified,
                          text: en
                            ? "All team members verified"
                            : "\u0423\u0441\u0456 \u0443\u0447\u0430\u0441\u043d\u0438\u043a\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0438 \u0432\u0435\u0440\u0438\u0444\u0456\u043a\u043e\u0432\u0430\u043d\u0456",
                        },
                      ].map((item) => (
                        <span key={item.text} role="listitem" data-complete={item.done}>
                          <span
                            aria-label={
                              item.done
                                ? en
                                  ? "Completed"
                                  : "\u0412\u0438\u043a\u043e\u043d\u0430\u043d\u043e"
                                : en
                                  ? "Not completed"
                                  : "\u041d\u0435 \u0432\u0438\u043a\u043e\u043d\u0430\u043d\u043e"
                            }
                          >
                            {item.done ? "\u2713" : "\u00d7"}
                          </span>
                          <span>{item.text}</span>
                        </span>
                      ))}
                    </span>
                  </span>
                </button>
              );
            })
          ) : (
            <p>
              {en
                ? membershipCount
                  ? "Only the captain can register a team. "
                  : "Create a team in your profile first. "
                : membershipCount
                  ? "\u0417\u0430\u0440\u0435\u0454\u0441\u0442\u0440\u0443\u0432\u0430\u0442\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0443 \u043c\u043e\u0436\u0435 \u043b\u0438\u0448\u0435 \u043a\u0430\u043f\u0456\u0442\u0430\u043d. "
                  : "\u0421\u043f\u043e\u0447\u0430\u0442\u043a\u0443 \u0441\u0442\u0432\u043e\u0440\u0456\u0442\u044c \u043a\u043e\u043c\u0430\u043d\u0434\u0443 \u0443 \u043f\u0440\u043e\u0444\u0456\u043b\u0456. "}
              <Link href="/profile?tab=teams">
                {en
                  ? "Create a team"
                  : "\u0421\u0442\u0432\u043e\u0440\u0438\u0442\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0443"}{" "}
                \u2197
              </Link>
            </p>
          )}
        </div>
      </div>
      {current && (
        <TeamPlayerCards
          team={current}
          en={en}
          eventId={eventId}
          captainAccepted={captainAccepted}
        />
      )}
    </div>
  );
}
