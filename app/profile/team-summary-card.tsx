"use client";
import Image from "next/image";
import type { ProfileTeamData } from "./team-panels";
export function TeamSummaryCard({
  team,
  en,
  busy,
  onOpen,
  onDelete,
  onLeave,
}: {
  team: ProfileTeamData["teams"][number];
  en: boolean;
  busy: boolean;
  onOpen: () => void;
  onDelete: () => void;
  onLeave: () => void;
}) {
  return (
    <article className="profile-team-summary">
      <div className="profile-team-summary-main">
        <div className="profile-team-summary-logo">
          {team.logoUrl ? (
            <Image src={team.logoUrl} alt={team.name} width={160} height={160} unoptimized />
          ) : (
            <span aria-hidden="true">◯</span>
          )}
        </div>
        <div className="profile-team-summary-copy">
          <h3>{team.name}</h3>
          <p className={`profile-team-summary-status${team.ready ? " is-complete" : ""}`}>
            {team.ready
              ? en
                ? "Full roster"
                : "В повному складі"
              : en
                ? "Forming a team"
                : "На етапі формування"}
          </p>
        </div>
        <button
          type="button"
          className="profile-team-summary-edit"
          disabled={busy}
          onClick={onOpen}
          aria-label={`${team.captain ? (en ? "Edit team" : "Редагувати команду") : en ? "View team" : "Переглянути команду"} ${team.name}`}
        >
          {team.captain ? (en ? "Edit" : "Редагувати") : en ? "View" : "Переглянути"}{" "}
          <span aria-hidden="true">↗</span>
        </button>
      </div>
      <button
        type="button"
        className="profile-team-summary-delete"
        disabled={busy}
        onClick={team.captain ? onDelete : onLeave}
        aria-label={`${team.captain ? (en ? "Delete team" : "Видалити команду") : en ? "Leave team" : "Покинути команду"} ${team.name}`}
      >
        {team.captain ? (en ? "Delete" : "Видалити") : en ? "Leave" : "Покинути"}
      </button>
    </article>
  );
}
