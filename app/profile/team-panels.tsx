"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { RegistrationPlayer } from "../../db/schema";

export type ProfileTeamData = {
  teams: {
    id: number;
    name: string;
    logoUrl: string;
    captain: boolean;
    roster: RegistrationPlayer[];
    entries: {
      id: number;
      eventKey: number;
      eventName: string;
      status: string;
      members: { slot: number; nickname: string; photoUrl: string; status: string }[];
    }[];
  }[];
  requests: {
    id: number;
    teamName: string;
    logoUrl: string;
    eventKey: number;
    eventName: string;
    status: string;
    teamStatus: string;
    reserve: boolean;
    player: RegistrationPlayer;
    open: boolean;
  }[];
};
const statuses: Record<string, [string, string]> = {
  pending: ["Очікує підтверджень", "Awaiting confirmations"],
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
  const [data, setData] = useState<ProfileTeamData | null>(
    preview ? { teams: [], requests: [] } : null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consents, setConsents] = useState<Record<number, boolean>>({});
  const [refresh, setRefresh] = useState(0);
  const operation = useRef(false);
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
  async function act(id: number, action: "accept" | "decline" | "cancel") {
    if (operation.current) return;
    if (
      action === "cancel" &&
      !window.confirm(en ? "Cancel this team application?" : "Скасувати заявку команди?")
    )
      return;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/profile/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, acceptedRules: consents[id] === true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setRefresh((n) => n + 1);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : en ? "Please try again." : "Спробуйте ще раз.",
      );
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  const label = (status: string) => statuses[status]?.[en ? 1 : 0] || status;
  return (
    <section className="profile-team-panel">
      <h2>{tab === "teams" ? (en ? "Teams" : "Команди") : en ? "Requests" : "Запити"}</h2>
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={() => setRefresh((n) => n + 1)}>
            {en ? "Retry" : "Повторити"}
          </button>
        </p>
      )}
      {!data && !error && <p role="status">{en ? "Loading…" : "Завантаження…"}</p>}
      {tab === "teams" &&
        data &&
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
              {team.entries.map((entry) => (
                <section key={entry.id}>
                  <Link href={`/events/${entry.eventKey}`}>{entry.eventName}</Link>
                  <p className={`team-status team-status-${entry.status}`}>{label(entry.status)}</p>
                  <p>
                    {
                      entry.members.filter(
                        (member) => member.slot < 5 && member.status === "accepted",
                      ).length
                    }
                    /5 {en ? "starters confirmed" : "основних гравців підтвердили участь"}
                  </p>
                  <ul className="profile-team-roster">
                    {entry.members.map((member) => (
                      <li key={member.slot}>
                        {member.photoUrl && (
                          <Image src={member.photoUrl} alt="" width={36} height={36} unoptimized />
                        )}
                        <span>
                          {member.nickname}{" "}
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
                        </span>
                        <span>{label(member.status)}</span>
                      </li>
                    ))}
                  </ul>
                  {team.captain && entry.status === "pending" && (
                    <button
                      type="button"
                      className="text-btn"
                      disabled={busy}
                      onClick={() => void act(entry.id, "cancel")}
                    >
                      {en ? "Cancel application" : "Скасувати заявку"}
                    </button>
                  )}
                </section>
              ))}
              {team.captain && (
                <Link className="text-btn" href="/events">
                  {en ? "Register for another event" : "Зареєструвати на іншу подію"} ↗
                </Link>
              )}
            </article>
          ))
        ) : (
          <div className="profile-tab-empty">
            <p>
              {en
                ? "You have no teams yet. Create a team when registering for a tournament, or accept an invitation."
                : "Команд поки немає. Створіть команду під час реєстрації на турнір або прийміть запрошення."}
            </p>
            <Link className="text-btn" href="/events">
              {en ? "View events" : "Переглянути події"} ↗
            </Link>
          </div>
        ))}
      {tab === "requests" &&
        data &&
        (data.requests.length ? (
          data.requests.map((request) => (
            <article className="profile-team-card" key={request.id}>
              <header>
                {request.logoUrl && (
                  <Image src={request.logoUrl} alt="" width={56} height={56} unoptimized />
                )}
                <div>
                  <h3>{request.teamName}</h3>
                  <Link href={`/events/${request.eventKey}`}>{request.eventName}</Link>
                </div>
              </header>
              <p>
                {request.reserve
                  ? en
                    ? "Invitation as a reserve"
                    : "Запрошення до запасного складу"
                  : en
                    ? "Invitation to the starting roster"
                    : "Запрошення до основного складу"}
              </p>
              <p>
                {request.player.firstName} «{request.player.nickname}» {request.player.lastName}
              </p>
              <p>
                {en ? "Team application: " : "Заявка команди: "}
                {label(request.teamStatus)}
              </p>
              <p>
                {request.player.email} · Discord: {request.player.discord} · Telegram:{" "}
                {request.player.telegram}
              </p>
              {request.status === "pending" && request.open ? (
                <>
                  <label className="profile-request-consent">
                    <input
                      type="checkbox"
                      checked={consents[request.id] || false}
                      onChange={(event) =>
                        setConsents((previous) => ({
                          ...previous,
                          [request.id]: event.target.checked,
                        }))
                      }
                    />
                    <span>
                      {en
                        ? "I confirm my details and agree to the "
                        : "Підтверджую свої дані та погоджуюся з "}
                      <Link href={`/events/${request.eventKey}/regulations`} target="_blank">
                        {en ? "participation rules" : "умовами участі та регламентом"}
                      </Link>
                      .
                    </span>
                  </label>
                  <div className="profile-request-actions">
                    <button
                      className="account-primary"
                      type="button"
                      disabled={busy || !consents[request.id]}
                      onClick={() => void act(request.id, "accept")}
                    >
                      {en ? "Accept invitation" : "Прийняти запрошення"}
                    </button>
                    <button
                      className="text-btn"
                      type="button"
                      disabled={busy}
                      onClick={() => void act(request.id, "decline")}
                    >
                      {en ? "Decline" : "Відхилити"}
                    </button>
                  </div>
                </>
              ) : (
                <p className="team-status">
                  {request.status === "pending"
                    ? en
                      ? "Registration closed"
                      : "Реєстрацію завершено"
                    : label(request.status)}
                </p>
              )}
            </article>
          ))
        ) : (
          <div className="profile-tab-empty">
            <p>
              {en
                ? "No invitations yet. Invitations sent to your verified email will appear here."
                : "Запрошень поки немає. Тут з’являтимуться запити, надіслані на вашу підтверджену пошту."}
            </p>
          </div>
        ))}
    </section>
  );
}
