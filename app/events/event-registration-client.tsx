"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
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
import type { EventConsent } from "../lib/events/event-consent";
import { teamEventEntry, teamSelectionReason } from "./team-readiness";
import { RegistrationFields } from "./registration-fields";
import { eventConditions } from "./event-detail-model";
import { ParticipationRequirements } from "./participation-requirements";
import { RegistrationChecklist } from "./registration-checklist";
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
  const [gathering, setGathering] = useState(false);
  const [invitationNotice, setInvitationNotice] = useState("");
  const [rules, setRules] = useState<EventConsent | null>(null);
  const rulesVersion = useRef<string | undefined>(undefined);
  const teamRead = useRef(0);
  const operation = useRef(false);
  const settings = initialRecord ? registrationSettings(initialRecord.data) : null;
  const team = settings?.mode === "team";
  const endpoint = `/api/events/${id}/registrations`;
  const refreshTeams = useCallback(
    async (signal?: AbortSignal) => {
      const version = ++teamRead.current;
      const response = await fetch("/api/profile/teams", { cache: "no-store", signal });
      if (!response.ok)
        throw new Error(en ? "Could not load teams." : "Не вдалося завантажити команди.");
      const profile: ProfileTeamData = await response.json();
      if (signal?.aborted || version !== teamRead.current) return;
      const nextRules = profile.events.find((event) => event.id === id)?.rules || null;
      if (rulesVersion.current !== nextRules?.rulesHash) {
        setAccepted(false);
        rulesVersion.current = nextRules?.rulesHash;
      }
      setRules(nextRules);
      setMembershipCount(profile.membershipCount);
      setTeams(profile.teams.filter((entry) => entry.captain));
    },
    [en, id],
  );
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
        if (result.viewer && team) await refreshTeams(controller.signal);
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
  }, [endpoint, localPreview, team, en, refreshTeams]);
  useEffect(() => {
    if (!team || !data?.viewer || typeof window.addEventListener !== "function") return;
    const controller = new AbortController();
    let fetching = false;
    const update = () => {
      if (document.visibilityState !== "visible" || operation.current || fetching) return;
      fetching = true;
      refreshTeams(controller.signal)
        .catch(() => {})
        .finally(() => {
          fetching = false;
        });
    };
    const timer = setInterval(update, 5000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [team, data?.viewer, refreshTeams]);
  const open = initialRecord && now !== null && registrationOpen(initialRecord.data, now);
  const selectedTeam = teams.find((row) => row.id === sourceTeamId);
  const selectedEntry = selectedTeam && teamEventEntry(selectedTeam, id);
  const gathered = Boolean(selectedEntry?.rulesCurrent);
  const declined = selectedEntry?.members.some((member) => member.status === "declined");
  async function gatherTeam() {
    if (operation.current || !open || !selectedTeam || teamSelectionReason(selectedTeam, en))
      return;
    operation.current = true;
    setBusy(true);
    setGathering(true);
    setError("");
    setInvitationNotice("");
    try {
      const response = await fetch("/api/profile/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "gather-team", id: selectedTeam.id, eventId: id }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          registrationMessages[result.code as keyof typeof registrationMessages]?.[en ? 1 : 0] ||
            result.error,
        );
      await refreshTeams();
      setInvitationNotice(
        en
          ? "Participation requests are in each player's Requests tab."
          : "\u0417\u0430\u043f\u0438\u0442\u0438 \u043d\u0430 \u0443\u0447\u0430\u0441\u0442\u044c \u043d\u0430\u0434\u0456\u0441\u043b\u0430\u043d\u043e \u0443 \u0432\u043a\u043b\u0430\u0434\u043a\u0443 \u00ab\u0417\u0430\u043f\u0438\u0442\u0438\u00bb \u043a\u043e\u0436\u043d\u043e\u0433\u043e \u0433\u0440\u0430\u0432\u0446\u044f.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : en
            ? "Could not send invitations."
            : "\u041d\u0435 \u0432\u0434\u0430\u043b\u043e\u0441\u044f \u043d\u0430\u0434\u0456\u0441\u043b\u0430\u0442\u0438 \u0437\u0430\u043f\u0438\u0442\u0438.",
      );
    } finally {
      operation.current = false;
      setGathering(false);
      setBusy(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (operation.current || uploads || !open || !settings) return;
    const selected = teams.find((row) => row.id === sourceTeamId);
    if (team && (!selected || teamUnavailableReason(selected, id, en, accepted))) {
      setError(
        selected
          ? teamUnavailableReason(selected, id, en, accepted)
          : en
            ? "Choose a team."
            : "Оберіть команду.",
      );
      return;
    }
    const body = team
      ? {
          action: "team",
          sourceTeamId,
          acceptedRules: accepted,
          lockedConsent: accepted,
          rulesHash: rules?.rulesHash || data?.rulesHash,
        }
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
                    captainAccepted={accepted}
                    eventId={id}
                    selected={sourceTeamId}
                    en={en}
                    onChange={(selected) => {
                      setAccepted(false);
                      setError("");
                      setInvitationNotice("");
                      setSourceTeamId(selected.id);
                      setName(selected.name);
                    }}
                  />
                  {selectedTeam && (
                    <div className="registration-gather-actions">
                      <button
                        type="button"
                        className="primary-btn"
                        onClick={gatherTeam}
                        disabled={
                          busy ||
                          Boolean(teamSelectionReason(selectedTeam, en)) ||
                          (gathered && !declined)
                        }
                      >
                        {gathering
                          ? en
                            ? "Sending..."
                            : "\u041d\u0430\u0434\u0441\u0438\u043b\u0430\u043d\u043d\u044f..."
                          : gathered && !declined
                            ? en
                              ? "Team gathered"
                              : "\u041a\u043e\u043c\u0430\u043d\u0434\u0443 \u0441\u043a\u043b\u0438\u043a\u0430\u043d\u043e"
                            : en
                              ? "Gather team"
                              : "\u0421\u043a\u043b\u0438\u043a\u0430\u0442\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0443"}
                      </button>
                      {invitationNotice && <p role="status">{invitationNotice}</p>}
                    </div>
                  )}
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
              {team && (
                <RegistrationChecklist
                  team={selectedTeam}
                  eventId={id}
                  accepted={accepted}
                  en={en}
                />
              )}
              {initialRecord && (
                <ParticipationRequirements
                  text={
                    rules
                      ? en
                        ? rules.conditionsEn || rules.conditionsUk
                        : rules.conditionsUk
                      : eventConditions(initialRecord.data, lang)
                  }
                  en={en}
                >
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
                    {team && (
                      <>
                        {" "}
                        {en
                          ? "I understand that after confirming I cannot change teams for this tournament."
                          : "\u0420\u043e\u0437\u0443\u043c\u0456\u044e, \u0449\u043e \u043f\u0456\u0441\u043b\u044f \u043f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043d\u043d\u044f \u043d\u0435 \u0437\u043c\u043e\u0436\u0443 \u0437\u043c\u0456\u043d\u0438\u0442\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0443 \u0434\u043b\u044f \u0443\u0447\u0430\u0441\u0442\u0456 \u0432 \u0446\u044c\u043e\u043c\u0443 \u0442\u0443\u0440\u043d\u0456\u0440\u0456."}
                      </>
                    )}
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
                          (row) =>
                            row.id === sourceTeamId &&
                            !teamUnavailableReason(row, id, en, accepted),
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
