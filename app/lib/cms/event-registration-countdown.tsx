"use client";
import { useEffect, useState } from "react";
import type { ContentData } from "./content-model";
import { eventRegistrationDeadline, registrationRemaining } from "../events/registration-model";
export function EventRegistrationRemaining({
  data,
  lang,
}: {
  data: ContentData;
  lang: "uk" | "en";
}) {
  const start = eventRegistrationDeadline(data);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (start === null || data.status !== "registration") return;
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [start, data.status]);
  if (data.status !== "registration" || start === null) return null;
  return (
    <span className="event-registration-remaining">
      {" "}
      ·{" "}
      {now === null
        ? lang === "uk"
          ? "— до кінця реєстрації"
          : "— left to register"
        : registrationRemaining(start, now, lang)}
    </span>
  );
}
