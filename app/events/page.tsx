"use client";

import Image from "next/image";
import { useContent } from "../lib/cms/use-content";
import { EventCard } from "../lib/cms/content-views";
import { SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import { chronologicalEvents } from "./timeline-model";
import { PageMasthead } from "../page-masthead";
import "./timeline.css";
import { useSiteData } from "../site-data";
import { ContentUnavailable } from "../content-unavailable";

const copy = {
  uk: {
    title: "Календар подій",
    intro: "Турніри та зустрічі спільноти Amaterasu Esports — у порядку їх початку.",
    empty: "Подій поки немає",
  },
  en: {
    title: "Event calendar",
    intro: "Amaterasu Esports tournaments and community meetups, ordered by their start date.",
    empty: "No events yet",
  },
};

export default function EventsPage() {
  const { lang } = useLanguage();
  const t = copy[lang];
  const content = useContent();
  const { contentUnavailable, retry } = useSiteData();
  const { entries } = chronologicalEvents(content);
  const total = entries.reduce((count, entry) => count + entry.records.length, 0);
  // Anchor alternation at the oldest event, so new events extend the track upward.

  return (
    <>
      <main className="event-calendar">
        <PageMasthead
          theme="events"
          eyebrow={`AMATERASU / ${lang === "uk" ? "ПОДІЇ" : "EVENTS"}`}
          title={t.title}
          intro={t.intro}
        />
        <div className="event-calendar-content">
          {!total && contentUnavailable ? (
            <ContentUnavailable en={lang === "en"} onRetry={retry} />
          ) : (
            !total && (
              <section className="content-empty event-calendar-empty">
                <Image src="/assets/amaterasu-logo-vector.svg" alt="" width={44} height={44} />
                <h2>{t.empty}</h2>
              </section>
            )
          )}
          <div className="event-calendar-track">
            <ol className="event-calendar-timeline">
              {entries.map((entry) => {
                const paired = entry.records.length === 2;
                const side = (total - 1 - entry.index) % 2 === 0 ? "right" : "left";
                return (
                  <li
                    className={`event-calendar-entry event-calendar-entry-${paired ? "paired" : side}`}
                    key={entry.records[0].id}
                  >
                    {entry.records.map((row) => (
                      <EventCard key={row.id} id={row.id} data={row.data} lang={lang} compact />
                    ))}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
