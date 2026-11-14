"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "../use-language";
import { eventSchedule } from "../lib/cms/content-model";
import "./event-history.css";
type Entry = {
  id: number;
  eventKey: number;
  name: string;
  nameEn: string;
  startDate: string;
  dateMode: string;
  mode: string;
  teamName: string | null;
  submittedBy: string;
  acceptedAt: string;
  status: string;
  public: boolean;
};
export function ProfileEventHistory({ preview = false }: { preview?: boolean }) {
  const { lang } = useLanguage();
  const uk = lang === "uk";
  const [events, setEvents] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    fetch("/api/profile/events", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((result) => setEvents(result.events))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [preview]);
  return (
    <section className="profile-event-history">
      <div className="panel-heading">
        <div>
          <p className="profile-kicker">AMATERASU / EVENTS</p>
          <h2>{uk ? "Історія турнірів" : "Tournament history"}</h2>
        </div>
      </div>
      {failed ? (
        <p role="alert">
          {uk ? "Не вдалося завантажити історію турнірів." : "Could not load tournament history."}
        </p>
      ) : !events && !preview ? (
        <p role="status">{uk ? "Завантаження…" : "Loading…"}</p>
      ) : !events?.length ? (
        <p>
          {uk
            ? "Після реєстрації тут з’являться ваші турніри й команди."
            : "Your tournaments and teams will appear here after registration."}
        </p>
      ) : (
        events.map((entry) => (
          <article key={entry.id}>
            <header>
              <div>
                <p className="profile-kicker">
                  {entry.status === "finished"
                    ? uk
                      ? "ПОДІЮ ЗАВЕРШЕНО"
                      : "EVENT COMPLETED"
                    : uk
                      ? "ЗАРЕЄСТРОВАНО"
                      : "REGISTERED"}
                </p>
                <h3>
                  {entry.public ? (
                    <Link href={`/events/${entry.eventKey}`}>
                      {uk ? entry.name : entry.nameEn} ↗
                    </Link>
                  ) : uk ? (
                    entry.name
                  ) : (
                    entry.nameEn
                  )}
                </h3>
              </div>
              <time dateTime={entry.startDate}>
                {eventSchedule({ startDate: entry.startDate, dateMode: entry.dateMode }, lang)}
              </time>
            </header>
            <p>
              {entry.mode === "team"
                ? `${uk ? "Команда" : "Team"}: ${entry.teamName}`
                : uk
                  ? "Соло-гравець"
                  : "Solo player"}
            </p>
            <p>
              {uk ? "Заявку подав" : "Registered by"}: {entry.submittedBy || "—"}
            </p>
          </article>
        ))
      )}
    </section>
  );
}
