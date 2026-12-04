"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { profileTeams } from "../lib/events/profile-teams";
import { TeamEditor } from "./team-editor";
import { TeamPlayerCards } from "../events/team-selector";
import "../events/event-detail.css";
export type ProfileTeamData = Awaited<ReturnType<typeof profileTeams>>;
const statuses: Record<string, [string, string]> = {
  pending: ["Очікує підтвердження", "Awaiting confirmation"],
  confirmed: ["Участь підтверджено", "Participation confirmed"],
  accepted: ["Підтверджено", "Accepted"],
  declined: ["Відхилено", "Declined"],
  cancelled: ["Скасовано", "Cancelled"],
};
export function TeamPanels({
  tab,
  en,
  preview = false,
  onPending,
}: {
  tab: "teams" | "requests";
  en: boolean;
  preview?: boolean;
  onPending: (count: number) => void;
}) {
  const [data, setData] = useState<ProfileTeamData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<number | "new" | null>(null);
  const [events, setEvents] = useState<Record<number, number>>({});
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [refresh, setRefresh] = useState(0);
  const operation = useRef(false);
  const reload = useCallback(() => setRefresh((n) => n + 1), []);
  useEffect(() => {
    if (preview || typeof window.addEventListener !== "function") return;
    const update = () => {
      if (document.visibilityState === "visible" && !operation.current) reload();
    };
    const timer = setInterval(update, 25000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [preview, reload]);
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    fetch("/api/profile/teams", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result: ProfileTeamData = await response.json();
        setData(result);
        setError("");
        onPending(
          result.requests.filter((request) => request.status === "pending" && request.open).length,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            en ? "Could not load teams and requests." : "Не вдалося завантажити команди та запити.",
          );
      });
    return () => controller.abort();
  }, [preview, refresh, en, onPending]);
  async function act(body: Record<string, unknown>) {
    if (operation.current || preview) return false;
    if (
      ["delete", "leave"].includes(String(body.action)) &&
      !window.confirm(
        body.action === "delete"
          ? en
            ? "Delete the team and its pending invitations?"
            : "Видалити команду та її поточні запрошення?"
          : en
            ? "Leave this team? The captain role will pass to the first confirmed starter."
            : "Покинути команду? Якщо ви капітан, ним стане перший підтверджений основний гравець.",
      )
    )
      return false;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/profile/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      reload();
      return true;
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : en ? "Please try again." : "Спробуйте ще раз.",
      );
      return false;
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  const label = (status: string) => statuses[status]?.[en ? 1 : 0] || status;
  return (
    <section className="profile-team-panel">
      <div className="team-panel-heading">
        <h2>{tab === "teams" ? (en ? "Teams" : "Команди") : en ? "Requests" : "Запити"}</h2>
        {tab === "teams" && editor === null && (
          <button
            type="button"
            className="primary-btn"
            disabled={busy || preview || !data}
            onClick={() => setEditor("new")}
          >
            {en ? "Create team" : "Створити команду"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" className="text-btn" disabled={busy} onClick={reload}>
            {en ? "Retry" : "Повторити"}
          </button>
        </p>
      )}
      {!data && !error && (
        <p role="status">
          {preview ? (en ? "Preview" : "Попередній перегляд") : en ? "Loading…" : "Завантаження…"}
        </p>
      )}
      {data && tab === "teams" && editor !== null && (
        <TeamEditor
          key={editor}
          data={data}
          team={editor === "new" ? undefined : data.teams.find((team) => team.id === editor)}
          en={en}
          busy={busy}
          onSave={act}
          onCancel={() => setEditor(null)}
        />
      )}
      {data &&
        tab === "teams" &&
        editor === null &&
        (data.teams.length ? (
          data.teams.map((team) => (
            <article className="profile-team-card" key={team.id}>
              <header>
                {team.logoUrl && (
                  <Image src={team.logoUrl} alt="" width={56} height={56} unoptimized />
                )}
                <div>
                  <h3>{team.name}</h3>
                  <small>
                    {team.captain
                      ? en
                        ? "You are the captain"
                        : "Ви — капітан"
                      : en
                        ? "Team member"
                        : "Гравець команди"}
                  </small>
                </div>
              </header>
              <TeamPlayerCards team={team} en={en} />
              <p>
                {team.ready
                  ? en
                    ? "All five starters joined and verified their email."
                    : "Усі 5 основних гравців прийняли запрошення та підтвердили пошту."
                  : en
                    ? "Waiting for five starters with verified email to accept team invitations."
                    : "Очікуємо 5 основних гравців із підтвердженою поштою та прийнятими запрошеннями в команду."}
              </p>
              {team.captain && (
                <div className="team-event-invitation">
                  <label>
                    {en ? "Tournament" : "Турнір"}
                    <select
                      value={events[team.id] || ""}
                      onChange={(event) =>
                        setEvents((current) => ({
                          ...current,
                          [team.id]: Number(event.target.value),
                        }))
                      }
                    >
                      <option value="">{en ? "Choose a tournament" : "Оберіть турнір"}</option>
                      {data.events
                        .filter((event) => event.tournament)
                        .map((event) => (
                          <option key={event.id} value={event.id}>
                            {en ? event.nameEn : event.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="text-btn"
                    disabled={busy || !team.ready || !events[team.id]}
                    onClick={() =>
                      void act({ action: "invite-event", id: team.id, eventId: events[team.id] })
                    }
                  >
                    {en ? "Send tournament invitations" : "Надіслати запрошення на турнір"}
                  </button>
                </div>
              )}
              {team.entries.map((entry) => (
                <section key={entry.id}>
                  <Link href={`/events/${entry.eventKey}`}>{entry.eventName}</Link>
                  <p className={`team-status team-status-${entry.status}`}>{label(entry.status)}</p>
                  {entry.status === "pending" && (
                    <>
                      <p>
                        {
                          entry.members.filter(
                            (member) => member.slot < 5 && member.status === "accepted",
                          ).length
                        }
                        /5 {en ? "tournament confirmations" : "підтверджень участі в турнірі"}
                      </p>
                      <ul className="profile-team-roster">
                        {entry.members.map((member) => (
                          <li key={member.slot}>
                            <span>{member.nickname}</span>
                            <span>{label(member.status)}</span>
                          </li>
                        ))}
                      </ul>
                      {!entry.rulesCurrent && (
                        <p>
                          {en
                            ? "Rules changed. Send new invitations."
                            : "Умови змінилися. Надішліть нові запрошення."}
                        </p>
                      )}
                      {team.captain && (
                        <div className="team-card-actions">
                          <button
                            type="button"
                            className="text-btn"
                            disabled={busy}
                            onClick={() => void act({ action: "cancel", id: entry.id })}
                          >
                            {en ? "Cancel invitations" : "Скасувати запрошення"}
                          </button>
                          {entry.ready && (
                            <Link
                              className="primary-btn"
                              href={`/events/${entry.eventKey}/register`}
                            >
                              {en ? "Register team" : "Зареєструвати команду"}
                            </Link>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </section>
              ))}
              <div className="team-card-actions">
                {team.captain && (
                  <button
                    type="button"
                    className="text-btn"
                    disabled={busy}
                    onClick={() => setEditor(team.id)}
                  >
                    {en ? "Edit" : "Редагувати"}
                  </button>
                )}
                <button
                  type="button"
                  className="text-btn"
                  disabled={busy}
                  onClick={() => void act({ action: "leave", id: team.id })}
                >
                  {en ? "Leave team" : "Покинути команду"}
                </button>
                {team.captain && (
                  <button
                    type="button"
                    className="text-btn"
                    disabled={busy}
                    onClick={() => void act({ action: "delete", id: team.id })}
                  >
                    {en ? "Delete team" : "Видалити команду"}
                  </button>
                )}
              </div>
            </article>
          ))
        ) : (
          <p className="profile-tab-empty">
            {en
              ? "Create a team or accept an invitation in Requests."
              : "Створіть команду або прийміть запрошення у вкладці «Запити»."}
          </p>
        ))}
      {data &&
        tab === "requests" &&
        (data.requests.length ? (
          data.requests.map((request) => {
            const key = `${request.kind}-${request.id}`;
            return (
              <article className="profile-team-card" key={key}>
                <header>
                  {request.logoUrl && (
                    <Image src={request.logoUrl} alt="" width={56} height={56} unoptimized />
                  )}
                  <div>
                    <h3>{request.teamName}</h3>
                    <p>
                      {request.kind === "team"
                        ? en
                          ? "Team invitation"
                          : "Запрошення в команду"
                        : `${en ? "Tournament" : "Турнір"}: ${request.eventName}`}
                    </p>
                  </div>
                </header>
                <p>
                  {request.player.firstName} «{request.player.nickname}» {request.player.lastName} ·{" "}
                  {request.reserve ? (en ? "Reserve" : "Запасний") : en ? "Starter" : "Основний"}
                </p>
                <p>{label(request.status)}</p>
                {request.open && request.status === "pending" && (
                  <>
                    <label className="event-rules-consent">
                      <input
                        type="checkbox"
                        checked={consents[key] || false}
                        onChange={(event) =>
                          setConsents((current) => ({ ...current, [key]: event.target.checked }))
                        }
                      />
                      <span>
                        {en
                          ? "I confirm my details and agree to participate"
                          : "Підтверджую свої дані та погоджуюся на участь"}
                        {request.kind === "event" && (
                          <>
                            {" "}
                            ·{" "}
                            <Link href={`/events/${request.eventKey}`} target="_blank">
                              {en ? "Participation requirements" : "Умови участі"}
                            </Link>{" "}
                            ·{" "}
                            <Link href={`/events/${request.eventKey}/regulations`} target="_blank">
                              {en ? "Regulations" : "Регламент"}
                            </Link>
                          </>
                        )}
                      </span>
                    </label>
                    <div className="team-card-actions">
                      <button
                        type="button"
                        className="text-btn"
                        disabled={busy}
                        onClick={() =>
                          void act({
                            id: request.id,
                            action: request.kind === "team" ? "team-decline" : "decline",
                          })
                        }
                      >
                        {en ? "Decline" : "Відхилити"}
                      </button>
                      <button
                        type="button"
                        className="primary-btn"
                        disabled={busy || !consents[key]}
                        onClick={() =>
                          void act({
                            id: request.id,
                            action: request.kind === "team" ? "team-accept" : "accept",
                            acceptedRules: true,
                          })
                        }
                      >
                        {en ? "Accept" : "Прийняти"}
                      </button>
                    </div>
                  </>
                )}
              </article>
            );
          })
        ) : (
          <p className="profile-tab-empty">
            {en ? "No invitations yet." : "Запрошень поки немає."}
          </p>
        ))}
    </section>
  );
}
