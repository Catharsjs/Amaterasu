"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "../use-language";
import type { EventPlayerSnapshot, RegistrationPlayer } from "../../db/schema";
type Entry = {
  id: number;
  eventKey: number;
  eventId: number | null;
  userId: number | null;
  teamId: number | null;
  mode: "solo" | "team";
  playerSnapshot: EventPlayerSnapshot;
  eventSnapshot: Record<string, string | number | boolean>;
  rulesHash: string;
  acceptedAt: string;
};
type Team = {
  id: number;
  eventKey: number;
  name: string;
  captainId: number | null;
  rosterSize: number;
  createdAt: string;
  status: string;
  eventSnapshot: Record<string, string | number | boolean>;
};
export function EventRegistrationsAdmin({
  eventId,
  preview = false,
}: {
  eventId?: number;
  preview?: boolean;
}) {
  const { lang } = useLanguage();
  const uk = lang === "uk";
  const [rows, setRows] = useState<{
    nextCursor?: string | null;
    registrations: Entry[];
    teams: Team[];
    invitations?: {
      id: number;
      teamId: number;
      slot: number;
      status: string;
      player: RegistrationPlayer;
    }[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (preview || (eventId !== undefined && eventId < 1)) return;
    const controller = new AbortController();
    fetch(
      `/api/admin/event-registrations?cursor=${encodeURIComponent(cursor)}${eventId ? `&eventId=${eventId}` : ""}`,
      {
        cache: "no-store",
        signal: controller.signal,
      },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(setRows)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [eventId, preview, revision, cursor]);
  const date = (value: string) =>
    new Date(value).toLocaleString(uk ? "uk-UA" : "en-GB", { timeZone: "Europe/Kyiv" });
  const renderPlayer = (entry: Entry) => (
    <details className="cms-registration-player" key={entry.id}>
      <summary>
        <strong>{entry.playerSnapshot.nickname}</strong>
        <span>
          #{entry.id} · {date(entry.acceptedAt)}
        </span>
      </summary>
      <dl>
        {[
          [
            uk ? "Ім’я" : "Name",
            `${entry.playerSnapshot.firstName} ${entry.playerSnapshot.lastName}`,
          ],
          ["Email", entry.playerSnapshot.email],
          ["Discord", entry.playerSnapshot.discord],
          ["Telegram", entry.playerSnapshot.telegram || "—"],
          [uk ? "Заявку подав" : "Submitted by", entry.playerSnapshot.submittedBy || "—"],
          [uk ? "Роль" : "Role", entry.playerSnapshot.playerRole || "—"],
          [uk ? "Дисципліна" : "Game", entry.playerSnapshot.game],
          [uk ? "Ігровий ID" : "Game ID", entry.playerSnapshot.externalId],
          [uk ? "Ігровий нікнейм" : "Game nickname", entry.playerSnapshot.gameNickname],
          [uk ? "Версія правил" : "Rules version", entry.rulesHash],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>
          {uk ? "Дані події на момент заявки" : "Event at the time of registration"}
        </summary>
        <dl>
          {Object.entries(entry.eventSnapshot)
            .filter(([key]) => !["bannerUrl", "gameLogoUrl"].includes(key))
            .map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
        </dl>
      </details>
    </details>
  );
  const eventKeys = eventId
    ? [eventId]
    : [
        ...new Set([
          ...(rows?.registrations.map((entry) => entry.eventKey) || []),
          ...(rows?.teams.map((entry) => entry.eventKey) || []),
        ]),
      ].reverse();
  return (
    <section className="cms-event-registrations">
      <header>
        <div>
          <h2>{uk ? "Реєстрації учасників" : "Participant registrations"}</h2>
          <p>
            {uk
              ? "Дані зберігаються на момент подання заявки."
              : "Information is preserved as submitted."}
          </p>
        </div>
        <div className="cms-registration-tools">
          {cursor && <button onClick={() => setCursor("")}>First page</button>}
          {rows?.nextCursor && (
            <button onClick={() => setCursor(rows.nextCursor!)}>Next page</button>
          )}
          {eventId && (
            <Link href="/admin/event-history">
              {uk ? "Історія всіх подій" : "All event history"} ↗
            </Link>
          )}
          <button
            type="button"
            disabled={preview}
            onClick={() => {
              setFailed(false);
              setRevision(revision + 1);
            }}
          >
            {uk ? "Оновити" : "Refresh"}
          </button>
        </div>
      </header>
      {preview || (eventId !== undefined && eventId < 1) ? (
        <p>
          {uk
            ? "Заявки доступні для подій, збережених у базі даних."
            : "Registrations are available for events saved in the database."}
        </p>
      ) : failed ? (
        <p role="alert">
          {uk ? "Не вдалося завантажити заявки." : "Could not load registrations."}
        </p>
      ) : !rows ? (
        <p role="status">{uk ? "Завантаження…" : "Loading…"}</p>
      ) : !rows.registrations.length && !rows.teams.length ? (
        <div className="cms-registration-empty">
          {uk ? "Заявок на участь поки немає." : "No registrations yet."}
        </div>
      ) : (
        eventKeys.map((key) => {
          const entries = rows.registrations.filter((entry) => entry.eventKey === key);
          const teams = rows.teams.filter((team) => team.eventKey === key);
          const solo = entries.filter((entry) => entry.mode === "solo");
          return (
            <section key={key} className="cms-registration-event">
              {!eventId && (
                <h2>
                  {String(
                    entries[0]?.eventSnapshot.name || teams[0]?.eventSnapshot.name || `#${key}`,
                  )}{" "}
                  <small>
                    #{key}
                    {entries[0]?.eventId === null
                      ? uk
                        ? " · подію видалено"
                        : " · deleted event"
                      : ""}
                  </small>
                </h2>
              )}
              <h3>
                {uk ? "Соло-гравці" : "Solo players"} · {solo.length}
              </h3>
              {solo.length ? (
                solo.map(renderPlayer)
              ) : (
                <p>{uk ? "Соло-заявок немає." : "No solo registrations."}</p>
              )}
              <h3>
                {uk ? "Команди" : "Teams"} · {teams.length}
              </h3>
              {teams.length ? (
                teams.map((team) => {
                  const members = entries.filter((entry) => entry.teamId === team.id);
                  return (
                    <article className="cms-registration-team" key={team.id}>
                      <header>
                        <strong>{team.name}</strong>
                        <span>
                          {members.filter((entry) => !entry.playerSnapshot.reserve).length}/
                          {team.rosterSize} ·{" "}
                          {team.status === "pending"
                            ? uk
                              ? "Очікує підтверджень"
                              : "Awaiting confirmations"
                            : team.status === "declined" || team.status === "cancelled"
                              ? uk
                                ? "Заявку скасовано"
                                : "Application cancelled"
                              : members.filter((entry) => !entry.playerSnapshot.reserve).length ===
                                  team.rosterSize
                                ? uk
                                  ? "Повний склад"
                                  : "Complete roster"
                                : uk
                                  ? "Набирає склад"
                                  : "Forming roster"}
                        </span>
                      </header>
                      {members.map(renderPlayer)}
                      {team.status !== "confirmed" &&
                        (rows.invitations || [])
                          .filter((invitation) => invitation.teamId === team.id)
                          .sort((a, b) => a.slot - b.slot)
                          .map((invitation) => (
                            <details className="cms-registration-player" key={invitation.id}>
                              <summary>
                                <strong>{invitation.player.nickname}</strong>
                                <span>
                                  {invitation.slot >= 5
                                    ? uk
                                      ? "Запасний"
                                      : "Reserve"
                                    : uk
                                      ? "Основний"
                                      : "Starter"}{" "}
                                  · {invitation.status}
                                </span>
                              </summary>
                              <dl>
                                {Object.entries(invitation.player)
                                  .filter(([key]) => key !== "photoUrl")
                                  .map(([key, value]) => (
                                    <div key={key}>
                                      <dt>{key}</dt>
                                      <dd>{value}</dd>
                                    </div>
                                  ))}
                              </dl>
                            </details>
                          ))}
                    </article>
                  );
                })
              ) : (
                <p>{uk ? "Командних заявок немає." : "No team registrations."}</p>
              )}
            </section>
          );
        })
      )}
    </section>
  );
}
