"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { validDate, validTime, type ContentData } from "../lib/cms/content-model";
import { eventStageDate, eventStageTime, eventStages } from "../lib/events/event-stages";
import { registrationOpen } from "../lib/events/registration-model";
import { adminPath } from "../admin/routes";
function useEventClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function EventRegistrationDate({ data, lang }: { data: ContentData; lang: "uk" | "en" }) {
  const start = eventStageDate(data, eventStages[1]);
  const end = eventStageDate(data, eventStages[2]);
  const uk = lang === "uk";
  const format = (date: string, time: string) =>
    validDate(date)
      ? new Intl.DateTimeFormat(uk ? "uk-UA" : "en-GB", {
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        }).format(new Date(`${date}T00:00:00Z`)) + (validTime(time) ? `, ${time}` : "")
      : uk
        ? "дату буде оголошено"
        : "date to be announced";
  return (
    <>
      <dt>{uk ? "Реєстрація" : "Registration"}</dt>
      <dd className="event-registration-date">
        {data.dateMode !== "soon" && (validDate(start) || validDate(end))
          ? `${format(start, eventStageTime(data, eventStages[1]))} - ${format(end, eventStageTime(data, eventStages[2]))}`
          : uk
            ? "Незабаром"
            : "Coming soon"}
      </dd>
    </>
  );
}

export function EventRegistrationCTA({
  id,
  data,
  lang,
  canEdit = false,
}: {
  id: number;
  data: ContentData;
  lang: "uk" | "en";
  canEdit?: boolean;
}) {
  const now = useEventClock();
  const uk = lang === "uk";
  const open = now !== null && registrationOpen(data, now);
  return (
    <div className="event-registration-cta">
      {canEdit && (
        <Link
          className="primary-btn event-edit-link"
          href={`${adminPath("events", id)}?from=event`}
        >
          {uk ? "Редагувати" : "Edit"}
        </Link>
      )}
      {open ? (
        <Link className="primary-btn event-register-link" href={`/events/${id}/register`}>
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
