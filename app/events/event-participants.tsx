"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import type { PublicEventRegistrations } from "../lib/events/registration-types";
export function EventParticipants({ id, lang }: { id: number; lang: "uk" | "en" }) {
  const [data, setData] = useState<PublicEventRegistrations | null>(null);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState("");
  const [retry, setRetry] = useState(0);
  const uk = lang === "uk";
  useEffect(() => {
    if (id < 0) return;
    const controller = new AbortController();
    fetch(`/api/events/${id}/registrations?cursor=${encodeURIComponent(cursor)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id, retry, cursor]);
  if (failed)
    return (
      <div className="event-tab-empty">
        <p>{uk ? "Не вдалося завантажити учасників." : "Could not load participants."}</p>
        <button
          className="text-btn"
          onClick={() => {
            setFailed(false);
            setRetry(retry + 1);
          }}
        >
          {uk ? "Спробувати ще раз" : "Try again"}
        </button>
      </div>
    );
  if (!data && id > 0) return <p role="status">{uk ? "Завантаження…" : "Loading…"}</p>;
  if (!data || (!data.solo.length && !data.teams.length))
    return (
      <div className="event-tab-empty">
        <svg className="event-participants-icon" viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="19" r="7" />
          <circle cx="14" cy="25" r="5" />
          <circle cx="50" cy="25" r="5" />
          <path d="M20 51V40a12 12 0 0 1 24 0v11ZM5 49v-8a9 9 0 0 1 14-7M59 49v-8a9 9 0 0 0-14-7" />
        </svg>
        <h2>{uk ? "Учасників поки немає" : "No participants yet"}</h2>
        <p>
          {uk
            ? "Після реєстрації тут з’являться гравці та склади команд."
            : "Registered players and team rosters will appear here."}
        </p>
      </div>
    );
  return (
    <div className="event-participants">
      {(cursor || data.nextCursor) && (
        <nav aria-label={uk ? "Сторінки учасників" : "Participant pages"}>
          {cursor && (
            <button onClick={() => setCursor("")}>{uk ? "На початок" : "First page"}</button>
          )}
          {data.nextCursor && (
            <button onClick={() => setCursor(data.nextCursor!)}>
              {uk ? "Наступні" : "Next page"}
            </button>
          )}
        </nav>
      )}
      {data.teams.length > 0 && (
        <section>
          <h2>
            {uk ? "Команди" : "Teams"} <small>{data.teams.length}</small>
          </h2>
          <div className="event-teams-grid">
            {data.teams.map((team) => (
              <article key={team.id}>
                <header>
                  {team.logoUrl && (
                    <Image src={team.logoUrl} alt="" width={48} height={48} unoptimized />
                  )}
                  <h3>{team.name}</h3>
                  <span>
                    {team.members.filter((member) => !member.reserve).length}/{team.rosterSize} ·{" "}
                    {team.members.filter((member) => !member.reserve).length === team.rosterSize
                      ? uk
                        ? "Склад зібрано"
                        : "Roster complete"
                      : uk
                        ? "Набір складу"
                        : "Forming roster"}
                  </span>
                </header>
                <ul>
                  {team.members.map((player) => (
                    <li key={player.id}>
                      {player.photoUrl && (
                        <Image src={player.photoUrl} alt="" width={32} height={32} unoptimized />
                      )}
                      <strong>{player.nickname}</strong>
                      <span>
                        {player.reserve
                          ? uk
                            ? "Запасний"
                            : "Reserve"
                          : player.playerRole || player.gameNickname}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      )}
      {data.solo.length > 0 && (
        <section>
          <h2>
            {uk ? "Соло-гравці" : "Solo players"} <small>{data.solo.length}</small>
          </h2>
          <div className="event-solo-list">
            {data.solo.map((player) => (
              <article key={player.id}>
                <strong>{player.nickname}</strong>
                <span>{player.playerRole || player.gameNickname}</span>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
