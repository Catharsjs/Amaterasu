"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { BackLink } from "../back-link";
import { SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import type { ContentRecord } from "../lib/cms/config";
import { TeamSelector, teamUnavailableReason } from "./team-selector";
import type { RegistrationPlayer } from "../../db/schema";
import {
  registrationMessages,
  registrationOpen,
  registrationSettings,
} from "../lib/events/registration-model";
import {
  emptyRegistrationPlayer,
  registrationPlayerHasData,
  teamRegistrationInput,
} from "../lib/events/team-registration-model";
import type { PublicEventRegistrations } from "../lib/events/registration-types";
import type { ProfileTeamData } from "../profile/team-panels";
import { RegistrationFields } from "./registration-fields";
import { eventConditions } from "./event-detail-model";
import { ParticipationRequirements } from "./participation-requirements";
import { analyticsVisitor } from "../lib/analytics/client";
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
  const en = lang === "en";
  const [data, setData] = useState<PublicEventRegistrations | null>(null);
  const [teams, setTeams] = useState<ProfileTeamData["teams"]>([]);
  const [sourceTeamId, setSourceTeamId] = useState<number | undefined>();
  const [name, setName] = useState("");
  const [players, setPlayers] = useState<RegistrationPlayer[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [membershipCount, setMembershipCount] = useState(0);
  const operation = useRef(false);
  const settings = initialRecord ? registrationSettings(initialRecord.data) : null;
  const team = settings?.mode === "team";
  const endpoint = `/api/events/${id}/registrations`;
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (localPreview) return;
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result: PublicEventRegistrations = await response.json();
        setData(result);
        if (result.viewer)
          setPlayers((current) =>
            current.length
              ? current
              : Array.from({ length: team ? 7 : 1 }, (_, index) => ({
                  ...emptyRegistrationPlayer(),
                  ...(index === 0
                    ? {
                        firstName: result.viewer!.firstName,
                        lastName: result.viewer!.lastName,
                        nickname: result.viewer!.nickname,
                        email: result.viewer!.email,
                      }
                    : {}),
                })),
          );
        if (result.viewer && team) {
          const response = await fetch("/api/profile/teams", {
            cache: "no-store",
            signal: controller.signal,
          });
          if (response.ok) {
            const profile: ProfileTeamData = await response.json();
            setMembershipCount(profile.membershipCount);
            setTeams(profile.teams.filter((entry) => entry.captain));
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            en
              ? "Could not load registration. Refresh the page."
              : "Не вдалося завантажити реєстрацію. Оновіть сторінку.",
          );
      });
    return () => controller.abort();
  }, [endpoint, localPreview, team, en]);
  useEffect(() => {
    if (!team || !data?.viewer || typeof window.addEventListener !== "function") return;
    const controller = new AbortController();
    const update = () => {
      if (document.visibilityState !== "visible" || operation.current) return;
      fetch("/api/profile/teams", { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (response.ok) {
            const result: ProfileTeamData = await response.json();
            setTeams(result.teams.filter((team) => team.captain));
            setMembershipCount(result.membershipCount);
          }
        })
        .catch(() => {});
    };
    const timer = setInterval(update, 25000);
    window.addEventListener("focus", update);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [team, data?.viewer]);
  const open = initialRecord && now !== null && registrationOpen(initialRecord.data, now);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (operation.current || uploads || !open || !settings) return;
    const selected = teams.find((row) => row.id === sourceTeamId);
    if (team && (!selected || teamUnavailableReason(selected, id, en))) {
      setError(
        selected
          ? teamUnavailableReason(selected, id, en)
          : en
            ? "Choose a team."
            : "Оберіть команду.",
      );
      return;
    }
    const body = team
      ? { action: "team", sourceTeamId, acceptedRules: accepted }
      : {
          action: settings.mode,
          teamName: "",
          logoUrl: "",
          players: players.slice(0, 1),
          acceptedRules: accepted,
        };
    try {
      teamRegistrationInput(body);
    } catch {
      setError(
        en
          ? "Check the player details: names (2–30 characters), nickname (3–24 letters, numbers, _, . or -), email, Discord and Telegram are required."
          : "Перевірте дані гравців: ім’я та прізвище — 2–30 символів, нікнейм — 3–24 літери, цифри, _, . або -. Пошта, Discord і Telegram обов’язкові. Пошти та нікнейми не повинні повторюватися.",
      );
      return;
    }
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const visitor = analyticsVisitor();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(visitor ? { "x-analytics-visitor": visitor } : {}),
        },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          registrationMessages[result.code as keyof typeof registrationMessages]?.[en ? 1 : 0] ||
            result.error,
        );
      setSaved(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : en
            ? "Could not submit registration."
            : "Не вдалося подати заявку.",
      );
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <main className="event-detail-page event-registration-page">
        <BackLink className="event-back event-registration-back" fallback={`/events/${id}`} />
        <header className="event-detail-heading">
          <p className="kicker">AMATERASU / REGISTRATION</p>
          <h1>
            {en ? "Registration for " : "Реєстрація на "}
            <span className="registration-event-name">
              {String(
                initialRecord?.data[en ? "nameEn" : "name"] ||
                  initialRecord?.data.name ||
                  (en ? "the event" : "подію"),
              )}
            </span>
          </h1>
        </header>
        {error && (
          <p className="event-form-notice" role="alert">
            {error}
          </p>
        )}
        {localPreview ? (
          <p>
            {en
              ? "Registration is available for published events."
              : "Реєстрація доступна для опублікованих подій."}
          </p>
        ) : !data ? (
          !error && <p role="status">{en ? "Loading…" : "Завантаження…"}</p>
        ) : !data.viewer ? (
          <section className="event-tab-empty">
            <h2>{en ? "Sign in to register" : "Увійдіть для реєстрації"}</h2>
            <Link
              className="primary-btn"
              href={`/login?returnTo=${encodeURIComponent(`/events/${id}/register`)}`}
            >
              {en ? "Sign in" : "Увійти"} ↗
            </Link>
          </section>
        ) : data.mine || data.application?.status === "confirmed" || saved ? (
          <section className="event-registration-success">
            <p className="kicker">{en ? "REGISTRATION SAVED" : "ЗАЯВКУ ЗБЕРЕЖЕНО"}</p>
            <h2>
              {data.application?.name || name || (en ? "You are registered" : "Ви зареєстровані")}
            </h2>
            <p>
              {team && !saved && data.application?.status !== "confirmed"
                ? en
                  ? "Your team is waiting for all five starters. Invitations are in each player’s profile; view the status in Teams."
                  : "Команда очікує підтвердження всіх п’яти основних гравців. Запрошення — у профілях учасників, статус складу — у вкладці «Команди»."
                : en
                  ? "Participation confirmed."
                  : "Участь підтверджено."}
            </p>
            <Link className="primary-btn" href={`/profile?tab=${team ? "teams" : "profile"}`}>
              {en ? "My profile" : "Мій профіль"} ↗
            </Link>
          </section>
        ) : !open ? (
          <div className="event-tab-empty">
            <h2>{en ? "Registration closed" : "Реєстрацію закрито"}</h2>
          </div>
        ) : (
          <form
            className="event-registration-form"
            onSubmit={submit}
            onInvalidCapture={(event) => {
              const details = (event.target as HTMLElement).closest("details");
              if (details) details.open = true;
            }}
          >
            <fieldset disabled={busy}>
              {team && (
                <section className="registration-team-heading">
                  <h2>{en ? "Team" : "Команда"}</h2>
                  <TeamSelector
                    teams={teams}
                    membershipCount={membershipCount}
                    eventId={id}
                    selected={sourceTeamId}
                    en={en}
                    onChange={(selected) => {
                      setSourceTeamId(selected.id);
                      setName(selected.name);
                    }}
                  />
                  <Link className="text-btn" href="/profile?tab=teams">
                    {en ? "Manage teams and invitations" : "Керувати командами та запрошеннями"} ↗
                  </Link>
                </section>
              )}
              {!team && (
                <div className="registration-roster">
                  {players.map((player, index) => (
                    <details
                      className="registration-player-card"
                      key={index}
                      open={index === 0 ? true : undefined}
                    >
                      <summary>
                        <span>
                          {index === 0
                            ? team
                              ? en
                                ? "2. Captain"
                                : "2. Капітан"
                              : en
                                ? "Your details"
                                : "Ваші дані"
                            : index < 5
                              ? `${en ? "Player" : "Гравець"} ${index + 1}`
                              : `${en ? "Reserve" : "Запасний"} ${index - 4}`}
                        </span>
                        <small>{en ? "Fill in details" : "Заповніть дані"}</small>
                      </summary>
                      <div className="registration-player-body">
                        <RegistrationFields
                          required={index < 5 || registrationPlayerHasData(player)}
                          player={player}
                          emailLocked={index === 0}
                          en={en}
                          onBusy={(delta) => setUploads((n) => n + delta)}
                          onChange={(next) =>
                            setPlayers((current) =>
                              current.map((row, i) => (i === index ? { ...row, ...next } : row)),
                            )
                          }
                        />
                        {index >= 5 && (
                          <button
                            type="button"
                            className="text-btn"
                            disabled={uploads > 0}
                            onClick={() =>
                              setPlayers((current) =>
                                current.map((row, i) =>
                                  i === index ? emptyRegistrationPlayer() : row,
                                ),
                              )
                            }
                          >
                            {en ? "Clear details" : "Очистити дані"}
                          </button>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              )}
              {initialRecord && (
                <ParticipationRequirements text={eventConditions(initialRecord.data, lang)} en={en}>
                  {team && (
                    <Link
                      className="primary-btn"
                      href={`/events/${id}/regulations`}
                      target="_blank"
                    >
                      {en ? "REGULATIONS" : "РЕГЛАМЕНТ"} ↗
                    </Link>
                  )}
                </ParticipationRequirements>
              )}
              <div className="registration-form-actions">
                <label className="event-rules-consent">
                  <input
                    type="checkbox"
                    required
                    checked={accepted}
                    onChange={(event) => setAccepted(event.target.checked)}
                  />
                  <span>
                    {en
                      ? "I confirm my details and agree to the participation requirements"
                      : "Підтверджую свої дані та погоджуюся з умовами участі"}
                    {team && (
                      <>
                        {" "}
                        {en ? "and " : "та "}
                        <Link href={`/events/${id}/regulations`} target="_blank">
                          {en ? "tournament regulations" : "регламентом турніру"}
                        </Link>
                      </>
                    )}
                    .
                  </span>
                </label>
                <button
                  className="primary-btn"
                  type="submit"
                  disabled={
                    busy ||
                    uploads > 0 ||
                    !accepted ||
                    Boolean(
                      team &&
                      (!sourceTeamId ||
                        !teams.some(
                          (row) => row.id === sourceTeamId && !teamUnavailableReason(row, id, en),
                        )),
                    )
                  }
                >
                  {uploads > 0
                    ? en
                      ? "Uploading images…"
                      : "Завантаження зображень…"
                    : busy
                      ? en
                        ? "Submitting…"
                        : "Надсилання…"
                      : en
                        ? "Register"
                        : "Зареєструватись"}{" "}
                  ↗
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
