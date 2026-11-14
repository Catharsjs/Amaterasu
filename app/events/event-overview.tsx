"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { ContentRecord } from "../lib/cms/config";
import { safeUrl } from "../lib/cms/config";
import { FormattedText } from "../lib/cms/content-views";
import { eventSchedule, eventStatus, imageSource, localized } from "../lib/cms/content-model";
import { eventPrize, eventRoadmap, isTournament, eventGameLogo } from "./event-detail-model";
import {
  bracketLabels,
  bracketLabelsUk,
  registrationSettings,
  selectedPartnerIds,
} from "../lib/events/registration-model";
import { EventRegistrationCTA } from "./event-countdown";
import { EventParticipants } from "./event-participants";

export function EventDetailContent({
  record,
  lang,
  partners = [],
  contactUrl = "https://discord.gg/Xgzv2ChtQt",
  rulesOnly = false,
  initialTab = "home",
}: {
  record: ContentRecord;
  lang: "uk" | "en";
  partners?: ContentRecord[];
  contactUrl?: string;
  rulesOnly?: boolean;
  initialTab?: string;
}) {
  const [tab, setTab] = useState(initialTab);
  const tabList = useRef<HTMLElement>(null);
  const data = record.data;
  const uk = lang === "uk";
  const name = String(!uk ? data.nameEn || data.name || "" : data.name || "");
  const banner = imageSource(String(data.bannerUrl || ""));
  const logo = eventGameLogo(data);
  const tournament = isTournament(data);
  const roadmap = eventRoadmap(data, lang);
  const regulations = localized(data, "regulations", lang);
  const conditions = localized(data, "conditions", lang);
  const settings = registrationSettings(data);
  const selectedPartners = partners.filter(
    (partner) =>
      partner.kind === "sponsors" &&
      partner.visible &&
      selectedPartnerIds(data).includes(partner.id),
  );
  const tabs = [
    ["home", uk ? "Головна" : "Overview"],
    ...(tournament ? [["conditions", uk ? "Умови участі" : "Requirements"]] : []),
    ["partners", uk ? "Партнери" : "Partners"],
    ...(tournament
      ? [
          ["participants", uk ? "Учасники" : "Participants"],
          ["bracket", uk ? "Сітка" : "Bracket"],
        ]
      : []),
  ];
  const pending = (
    <p className="event-regulations-pending">
      {uk ? "Регламент ще не опубліковано." : "Regulations have not been published yet."}
    </p>
  );
  return (
    <main className="event-detail-page">
      <header className="event-detail-heading">
        <Link className="event-back" href={rulesOnly ? `/events/${record.id}` : "/#events"}>
          ← {rulesOnly ? (uk ? "До події" : "Back to event") : uk ? "До подій" : "Back to events"}
        </Link>
        <p className="kicker">
          AMATERASU / {tournament ? (uk ? "ТУРНІР" : "TOURNAMENT") : uk ? "ПАБСТОМП" : "PUBSTOMP"}
        </p>
        <div className="event-detail-title">
          {logo && (
            <Image
              src={logo}
              alt={uk ? "Логотип гри" : "Game logo"}
              width={56}
              height={56}
              unoptimized
            />
          )}
          <h1>{name}</h1>
        </div>
        <div className="event-detail-facts">
          <span className="event-detail-status">
            <i />
            {eventStatus(data, lang)}
          </span>
          {data.dateMode === "soon" ? (
            <span>{eventSchedule(data, lang)}</span>
          ) : (
            <time dateTime={String(data.startDate || "")}>{eventSchedule(data, lang)}</time>
          )}
        </div>
      </header>
      {rulesOnly ? (
        <section className="event-detail-copy event-detail-regulations">
          <div className="event-detail-section-label">
            <span>AMATERASU / RULES</span>
            <h2>{uk ? "Регламент турніру" : "Tournament regulations"}</h2>
          </div>
          {tournament && regulations ? <FormattedText text={regulations} /> : pending}
        </section>
      ) : (
        <>
          <nav
            ref={tabList}
            className="event-tabs"
            role="tablist"
            aria-label={uk ? "Розділи події" : "Event sections"}
            onKeyDown={(event) => {
              const buttons = [
                ...(tabList.current?.querySelectorAll<HTMLButtonElement>('button[role="tab"]') ||
                  []),
              ];
              const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
              const next =
                event.key === "ArrowRight"
                  ? (current + 1) % buttons.length
                  : event.key === "ArrowLeft"
                    ? (current + buttons.length - 1) % buttons.length
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? buttons.length - 1
                        : -1;
              if (next >= 0) {
                event.preventDefault();
                buttons[next].click();
                buttons[next].focus();
              }
            }}
          >
            {tabs.map(([key, label]) => (
              <button
                role="tab"
                id={`event-tab-${key}`}
                aria-controls={`event-panel-${key}`}
                aria-selected={tab === key}
                tabIndex={tab === key ? 0 : -1}
                key={key}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div
            className="event-tab-content"
            role="tabpanel"
            id={`event-panel-${tab}`}
            aria-labelledby={`event-tab-${tab}`}
            tabIndex={0}
          >
            {tab === "home" && (
              <>
                <section className="event-roadmap" aria-labelledby="event-roadmap-title">
                  <div className="event-detail-section-label">
                    <span>ROADMAP</span>
                    <h2 id="event-roadmap-title">{uk ? "Шлях події" : "Event roadmap"}</h2>
                  </div>
                  <ol>
                    {roadmap.map((step, index) => (
                      <li key={index} aria-current={step.current ? "step" : undefined}>
                        <svg viewBox="0 0 32 32" aria-hidden="true">
                          <path d="M16 2 30 16 16 30 2 16Z" />
                          <circle cx="16" cy="16" r="3" />
                        </svg>
                        <span className="event-roadmap-number">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <h3>{step.label}</h3>
                        {step.caption && <p>{step.caption}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
                {banner && (
                  <figure className="event-detail-banner">
                    <Image src={banner} alt={name} width={1920} height={720} unoptimized />
                  </figure>
                )}
                <section className="event-about-grid">
                  <div>
                    <div className="event-detail-section-label">
                      <span>{uk ? "ПОДІЯ" : "EVENT"}</span>
                      <h2>
                        {tournament
                          ? uk
                            ? "Про турнір"
                            : "About the tournament"
                          : uk
                            ? "Про пабстомп"
                            : "About the pubstomp"}
                      </h2>
                    </div>
                    <FormattedText text={localized(data, "description", lang)} />
                    {!tournament && data.location && (
                      <p className="event-pubstomp-location">
                        <strong>{uk ? "Локація: " : "Location: "}</strong>
                        {String(data.location)}
                      </p>
                    )}
                  </div>
                  {tournament && (
                    <dl className="event-tournament-facts">
                      <div>
                        <dt>{uk ? "Призовий фонд" : "Prize pool"}</dt>
                        <dd className="event-detail-prize">
                          {data.prize ? eventPrize(data) : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt>{uk ? "Дисципліна" : "Game"}</dt>
                        <dd>
                          {settings.discipline === "cs2"
                            ? "Counter-Strike 2"
                            : settings.discipline === "dota2"
                              ? "Dota 2"
                              : uk
                                ? "Буде оголошено"
                                : "To be announced"}
                        </dd>
                      </div>
                      <div>
                        <dt>{uk ? "Формат турніру" : "Tournament format"}</dt>
                        <dd>
                          {String(
                            data.tournamentFormat || (uk ? "Буде оголошено" : "To be announced"),
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{uk ? "Формат сітки" : "Bracket format"}</dt>
                        <dd>
                          {(uk ? bracketLabelsUk : bracketLabels)[
                            data.bracketFormat as keyof typeof bracketLabels
                          ] || "—"}
                        </dd>
                      </div>
                    </dl>
                  )}
                </section>
                {tournament && <EventRegistrationCTA id={record.id} data={data} lang={lang} />}
              </>
            )}
            {tab === "conditions" && (
              <section className="event-tab-reading">
                <div className="event-detail-section-label">
                  <span>AMATERASU / PARTICIPATION</span>
                  <h2>{uk ? "Умови участі" : "Participation requirements"}</h2>
                </div>
                {conditions ? (
                  <FormattedText text={conditions} />
                ) : (
                  <p>
                    {uk
                      ? "Умови участі ще не опубліковано."
                      : "Participation requirements have not been published yet."}
                  </p>
                )}
                <Link className="primary-btn" href={`/events/${record.id}/regulations`}>
                  {uk ? "Читати регламент" : "Read regulations"} ↗
                </Link>
              </section>
            )}
            {tab === "partners" &&
              (selectedPartners.length ? (
                <section className="event-partner-grid">
                  {selectedPartners.map((partner) => {
                    const image = imageSource(String(partner.data.imageUrl || ""));
                    return (
                      <article key={partner.id}>
                        {image && (
                          <Image
                            src={image}
                            alt={String(partner.data.name || "")}
                            width={480}
                            height={240}
                            unoptimized
                          />
                        )}
                        <h2>{String(partner.data.name || "")}</h2>
                        {partner.data.url && safeUrl(String(partner.data.url)) && (
                          <a
                            className="text-btn"
                            href={String(partner.data.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {uk ? "Відвідати сайт" : "Visit website"} ↗
                          </a>
                        )}
                      </article>
                    );
                  })}
                </section>
              ) : (
                <section className="event-tab-empty">
                  <h2>{uk ? "Створюймо цю подію разом" : "Let’s build this event together"}</h2>
                  <p>
                    {uk ? "Відкриті до співпраці з партнерами." : "We welcome new partnerships."}
                  </p>
                  <a
                    className="primary-btn"
                    href={safeUrl(contactUrl) ? contactUrl : "https://discord.gg/Xgzv2ChtQt"}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {uk ? "Зв’язатися з нами" : "Contact us"} ↗
                  </a>
                </section>
              ))}
            {tab === "participants" && <EventParticipants id={record.id} lang={lang} />}
            {tab === "bracket" && (
              <section className="event-tab-empty">
                <svg className="event-bracket-icon" viewBox="0 0 64 64" aria-hidden="true">
                  <path d="M6 8h16v12H6zM6 44h16v12H6zM22 14h12v36H22M34 32h12M46 26h12v12H46z" />
                </svg>
                <h2>
                  {uk ? "Сітка ще не опублікована" : "The bracket has not been published yet"}
                </h2>
                <p>
                  {uk
                    ? "Матчі та результати з’являться після формування турнірної сітки."
                    : "Matches and results will appear once the bracket is ready."}
                </p>
              </section>
            )}
          </div>
        </>
      )}
    </main>
  );
}
