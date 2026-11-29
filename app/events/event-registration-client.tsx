"use client";
import { analyticsVisitor } from "../lib/analytics/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { BackLink } from "../back-link";
import { SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import { readPreviewPublishedRecords } from "../admin/draft-session";
import type { ContentRecord } from "../lib/cms/config";
import { FormattedText } from "../lib/cms/content-views";
import { eventConditions } from "./event-detail-model";
import {
  registrationMessages,
  registrationOpen,
  registrationSettings,
  type RegistrationInput,
} from "../lib/events/registration-model";
import type { PublicEventRegistrations } from "../lib/events/registration-types";
import { PlayerSelector, type RosterPlayer } from "./player-selector";
import "./event-detail.css";

export default function EventRegistrationClient({
  id,
  initialRecord,
  localPreview = false,
}: {
  id: number;
  initialRecord?: ContentRecord;
  localPreview?: boolean;
}) {
  const { lang } = useLanguage();
  const uk = lang === "uk";
  const [record, setRecord] = useState(initialRecord);
  const [data, setData] = useState<PublicEventRegistrations | null>(null);
  const [mode, setMode] = useState<RegistrationInput["action"]>(
    initialRecord?.data.registrationMode === "team" ? "team" : "solo",
  );
  const [discord, setDiscord] = useState("");
  const [playerRole, setPlayerRole] = useState("");
  const [teamName, setTeamName] = useState("");
  const [roster, setRoster] = useState<(RosterPlayer | null)[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const operation = useRef(false);
  const endpoint = `/api/events/${id}/registrations`;
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (localPreview) {
      readPreviewPublishedRecords()
        .then((rows) => {
          if (active) setRecord(rows.find((row) => row.kind === "events" && row.id === id));
        })
        .catch(() => {
          if (active) setError(uk ? "Подію не знайдено." : "Event not found.");
        });
    } else {
      fetch(endpoint, { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error();
          return response.json();
        })
        .then((result: PublicEventRegistrations) => {
          if (!active) return;
          setData(result);
          if (result.viewer)
            setRoster((current) =>
              current.length
                ? current
                : Array.from({ length: 5 }, (_, index) =>
                    index === 0
                      ? {
                          id: result.viewer!.id,
                          publicId: result.viewer!.publicId,
                          nickname: result.viewer!.nickname,
                          playerRole: "",
                          discord: "",
                        }
                      : null,
                  ),
            );
        })
        .catch(() => {
          if (!controller.signal.aborted && active)
            setError(
              uk
                ? "Не вдалося завантажити реєстрацію. Оновіть сторінку."
                : "Could not load registration. Refresh the page.",
            );
        });
    }
    return () => {
      active = false;
      controller.abort();
    };
  }, [id, endpoint, initialRecord, localPreview, uk]);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (operation.current) return;
    if (mode === "team" && roster.some((player) => !player)) {
      setError(uk ? "Заповніть увесь склад команди." : "Complete the entire team roster.");
      return;
    }
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const members = roster
        .filter((player): player is RosterPlayer => player !== null)
        .map((player) => ({
          userId: player.id,
          playerRole: player.playerRole,
          discord: player.discord,
        }));
      const visitorId = analyticsVisitor();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(visitorId ? { "x-analytics-visitor": visitorId } : {}),
        },
        body: JSON.stringify({
          action: mode,
          discord,
          playerRole,
          teamName,
          members,
          acceptedRules: accepted,
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          registrationMessages[result.code as keyof typeof registrationMessages]?.[uk ? 0 : 1] ||
            result.error ||
            (uk ? "Не вдалося зберегти заявку." : "Could not save the registration."),
        );
      setSaved(true);
      try {
        const refresh = await fetch(endpoint, { cache: "no-store" });
        if (refresh.ok) setData(await refresh.json());
      } catch {
        /* Preserve the acknowledged submission. */
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : uk
            ? "Не вдалося зберегти заявку."
            : "Could not save the registration.",
      );
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  const settings = record ? registrationSettings(record.data) : null;
  const open = record && now !== null && registrationOpen(record.data, now);
  const mineTeam = data?.teams.find((team) => team.id === data.mine?.teamId);
  const name = String(record?.data[uk ? "name" : "nameEn"] || record?.data.name || "");
  return (
    <>
      <main className="event-detail-page event-registration-page">
        <BackLink className="event-back" fallback={`/events/${id}`} />
        <header className="event-detail-heading">
          <p className="kicker">AMATERASU / REGISTRATION</p>
          <div className="event-detail-title">
            <h1>{uk ? "Реєстрація" : "Registration"}</h1>
          </div>
          <p>{name}</p>
        </header>
        {error && (
          <p className="event-form-notice" role="alert">
            {error}
          </p>
        )}
        {localPreview ? (
          <div className="event-tab-empty">
            <p>
              {uk
                ? "Тестова подія зберігається лише у вкладці браузера. Для реєстрації учасників відкрийте подію з локальної бази даних."
                : "This preview event is stored in the browser tab. To register participants, use an event stored in the local database."}
            </p>
          </div>
        ) : !data ? (
          !error && <p role="status">{uk ? "Завантаження…" : "Loading…"}</p>
        ) : !data.viewer ? (
          <section className="event-tab-empty">
            <h2>{uk ? "Увійдіть для реєстрації" : "Sign in to register"}</h2>
            <p>
              {uk
                ? "Участь прив’язується до профілю гравця на сайті."
                : "Participation is linked to the player’s site profile."}
            </p>
            <Link
              className="primary-btn"
              href={`/login?returnTo=${encodeURIComponent(`/events/${id}/register`)}`}
            >
              {uk ? "Увійти" : "Sign in"} ↗
            </Link>
          </section>
        ) : data.mine || saved ? (
          <section className="event-registration-success">
            <p className="kicker">{uk ? "ЗАЯВКУ ЗБЕРЕЖЕНО" : "REGISTRATION SAVED"}</p>
            <h2>{mineTeam?.name || (uk ? "Ви зареєстровані" : "You are registered")}</h2>
            <p>
              {uk
                ? "Інформація про турнір збережена в історії профілю кожного учасника."
                : "The tournament has been saved in each participant’s profile history."}
            </p>
            {mineTeam && (
              <ul>
                {mineTeam.members.map((member) => (
                  <li key={member.id}>{member.nickname}</li>
                ))}
              </ul>
            )}
            <Link className="primary-btn" href="/profile">
              {uk ? "Мій профіль" : "My profile"} ↗
            </Link>
            <Link className="text-btn" href={`/events/${id}`}>
              {uk ? "До турніру" : "Back to tournament"} ↗
            </Link>
          </section>
        ) : !open ? (
          <div className="event-tab-empty">
            <h2>{uk ? "Реєстрацію закрито" : "Registration closed"}</h2>
            <p>
              {uk
                ? "Заявки приймаються лише під час відкритої реєстрації й до старту події."
                : "Entries are accepted only while registration is open and before the event starts."}
            </p>
          </div>
        ) : !data.viewer.profileReady ? (
          <section className="event-tab-empty">
            <h2>{uk ? "Заповніть профіль гравця" : "Complete your player profile"}</h2>
            <p>
              {uk
                ? "Потрібні ім’я, прізвище, нікнейм і підключений ігровий профіль дисципліни турніру."
                : "Add your name, nickname and the connected game profile for this tournament’s discipline."}
            </p>
            <Link className="primary-btn" href="/profile">
              {uk ? "Мій профіль" : "My profile"} ↗
            </Link>
          </section>
        ) : (
          <form className="event-registration-form" onSubmit={(event) => void onSubmit(event)}>
            <fieldset disabled={busy}>
              <legend>{uk ? "Як ви берете участь?" : "How will you participate?"}</legend>
              <div className="event-registration-modes">
                {settings?.mode !== "team" && (
                  <button
                    type="button"
                    aria-pressed={mode === "solo"}
                    onClick={() => setMode("solo")}
                  >
                    {uk ? "Соло" : "Solo"}
                  </button>
                )}
                {settings?.mode !== "solo" && (
                  <button
                    type="button"
                    aria-pressed={mode === "team"}
                    onClick={() => setMode("team")}
                  >
                    {uk ? "Командою" : "As a team"}
                  </button>
                )}
              </div>
              <p>
                {uk ? "Гравець" : "Player"}: <strong>{data.viewer.nickname}</strong>
              </p>
              {mode === "team" && (
                <>
                  <label>
                    {uk ? "Назва команди" : "Team name"}
                    <input
                      required
                      minLength={2}
                      maxLength={60}
                      value={teamName}
                      onChange={(event) => setTeamName(event.target.value)}
                    />
                  </label>
                  <p>
                    {uk
                      ? `Склад: ${settings?.teamSize} гравців. Ви — капітан. Оберіть профіль кожного учасника.`
                      : `Roster: ${settings?.teamSize} players. You are the captain. Select each player’s site profile.`}
                  </p>
                  <p className="event-registration-help">
                    {uk
                      ? "Гравець має створити акаунт, заповнити профіль і підключити відповідну гру, щоб з’явитися в пошуку."
                      : "Players must create an account, verify their email and complete their profile to appear in search."}
                  </p>
                  <div className="event-roster-editor">
                    {roster.map((player, index) => (
                      <article key={index}>
                        <h3>
                          {index === 0
                            ? uk
                              ? "Капітан"
                              : "Captain"
                            : `${uk ? "Гравець" : "Player"} ${index + 1}`}
                        </h3>
                        <PlayerSelector
                          eventId={id}
                          value={player}
                          excludedIds={roster
                            .filter((row): row is RosterPlayer => row !== null)
                            .map((row) => row.id)}
                          locked={index === 0}
                          lang={lang}
                          onChange={(value) =>
                            setRoster((current) =>
                              current.map((row, rowIndex) => (rowIndex === index ? value : row)),
                            )
                          }
                        />
                      </article>
                    ))}
                  </div>
                </>
              )}
              <label>
                {mode === "team" ? (uk ? "Discord капітана" : "Captain’s Discord") : "Discord"}
                <input
                  required
                  autoComplete="off"
                  minLength={2}
                  maxLength={100}
                  value={discord}
                  onChange={(event) => setDiscord(event.target.value)}
                />
              </label>
              {mode === "solo" && (
                <label>
                  {uk ? "Ігрова роль (необов’язково)" : "In-game role (optional)"}
                  <input
                    maxLength={60}
                    value={playerRole}
                    onChange={(event) => setPlayerRole(event.target.value)}
                  />
                </label>
              )}
              {record && eventConditions(record.data, lang) && (
                <details className="event-form-conditions">
                  <summary>{uk ? "Умови участі" : "Participation requirements"}</summary>
                  <FormattedText text={eventConditions(record.data, lang)} />
                </details>
              )}
              <label className="event-rules-consent">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(event) => setAccepted(event.target.checked)}
                  required
                />
                <span>
                  {mode === "team"
                    ? uk
                      ? "Як капітан підтверджую дані всього складу та погоджуюся з умовами участі й "
                      : "As captain, I confirm the roster information and agree to the requirements and "
                    : uk
                      ? "Підтверджую свої дані та погоджуюся з умовами участі й "
                      : "I confirm my information and agree to the requirements and "}
                  <Link href={`/events/${id}/regulations`} target="_blank">
                    {uk ? "регламентом турніру" : "tournament regulations"}
                  </Link>
                  .
                </span>
              </label>
              <button
                className="primary-btn"
                disabled={
                  busy ||
                  !accepted ||
                  !open ||
                  (mode === "team" && roster.some((player) => !player))
                }
                type="submit"
              >
                {busy
                  ? uk
                    ? "Зберігаємо…"
                    : "Saving…"
                  : uk
                    ? "Підтвердити участь"
                    : "Confirm participation"}
              </button>
            </fieldset>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
