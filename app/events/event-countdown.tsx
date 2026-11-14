"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { ContentData } from "../lib/cms/content-model";
import { eventStartTime, registrationOpen } from "../lib/events/registration-model";
export function EventRegistrationCTA({
  id,
  data,
  lang,
}: {
  id: number;
  data: ContentData;
  lang: "uk" | "en";
}) {
  const [now, setNow] = useState<number | null>(null);
  const uk = lang === "uk";
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  const start = eventStartTime(data);
  const seconds =
    now !== null && start !== null ? Math.max(0, Math.floor((start - now) / 1000)) : null;
  const countdown =
    data.dateMode === "soon"
      ? uk
        ? "Незабаром"
        : "Coming soon"
      : seconds === null
        ? "—"
        : `${Math.floor(seconds / 86400)}${uk ? "д" : "d"} ${String(Math.floor(seconds / 3600) % 24).padStart(2, "0")}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const open = now !== null && registrationOpen(data, now);
  return (
    <div className="event-registration-cta">
      <div>
        <span className="kicker">
          {data.dateMode === "soon"
            ? uk
              ? "Дата старту"
              : "Start date"
            : seconds === 0
              ? uk
                ? "Подія почалася"
                : "The event has started"
              : uk
                ? "До старту події"
                : "Until the event starts"}
        </span>
        <strong className="event-countdown">{countdown}</strong>
      </div>
      {open ? (
        <Link className="primary-btn" href={`/events/${id}/register`}>
          {uk ? "Зареєструватися" : "Register"} <span>↗</span>
        </Link>
      ) : (
        <button className="primary-btn" disabled>
          {uk ? "Реєстрацію закрито" : "Registration closed"}
        </button>
      )}
    </div>
  );
}
