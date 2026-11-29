"use client";
import { useRef, useState, type CSSProperties } from "react";
import { BackLink } from "../back-link";
import Image from "next/image";
import type { ContentRecord } from "../lib/cms/config";
import { safeUrl } from "../lib/cms/config";
import { publishedPartners } from "../lib/cms/partners";
import { eventRegulations } from "../lib/events/event-regulations";
import { FormattedText, PantheonCard } from "../lib/cms/content-views";
import { eventWinnerData } from "../lib/cms/event-winners";
import { eventSchedule, eventStatus, imageSource, localized } from "../lib/cms/content-model";
import {
  eventPrize,
  eventRoadmap,
  isTournament,
  eventGameLogo,
  eventConditions,
} from "./event-detail-model";
import {
  bracketLabels,
  bracketLabelsUk,
  registrationSettings,
} from "../lib/events/registration-model";
import { EventRegistrationCTA, EventRegistrationDate } from "./event-countdown";
import { EventParticipants } from "./event-participants";

export function EventDetailContent({
  record,
  lang,
  partners = [],
  rulesOnly = false,
  initialTab = "home",
  canEdit = false,
}: {
  record: ContentRecord;
  lang: "uk" | "en";
  partners?: ContentRecord[];
  rulesOnly?: boolean;
  initialTab?: string;
  canEdit?: boolean;
}) {
  const [tab, setTab] = useState(initialTab === "conditions" ? "home" : initialTab);
  const tabList = useRef<HTMLElement>(null);
  const data = record.data;
  const uk = lang === "uk";
  const name = String(!uk ? data.nameEn || data.name || "" : data.name || "");
  const banner = imageSource(String(data.bannerUrl || ""));
  const logo = eventGameLogo(data);
  const tournament = isTournament(data);
  const tournamentLogo = imageSource(String(data.tournamentLogoUrl || ""));
  const winners = tournament ? eventWinnerData(record) : null;
  const roadmap = eventRoadmap(data, lang);
  const activeStage = roadmap.findIndex((step) => step.current);
  const regulations = eventRegulations(data, lang);
  const conditions = eventConditions(data, lang);
  const settings = registrationSettings(data);
  const selectedPartners = publishedPartners(partners);
  const tabs = [
    ["home", uk ? "Головна" : "Overview"],
    ...(tournament ? [["regulations", uk ? "Регламент" : "Regulations"]] : []),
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
        <BackLink
          className="event-back"
          fallback={rulesOnly ? `/events/${record.id}` : "/events"}
        />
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
                {winners && (
                  <section
                    className="event-winners"
                    aria-label={uk ? "Переможці турніру" : "Tournament winners"}
                  >
                    <PantheonCard
                      data={{ ...winners, eventId: record.id }}
                      memberOrigin="event"
                      id={record.id}
                      lang={lang}
                    />
                  </section>
                )}
                <section className="event-roadmap" aria-labelledby="event-roadmap-title">
                  <div className="event-detail-section-label">
                    <h2 id="event-roadmap-title">{uk ? "Шлях події" : "Event roadmap"}</h2>
                  </div>
                  <ol
                    style={
                      {
                        "--roadmap-progress":
                          activeStage > 0 && roadmap.length > 1
                            ? activeStage / (roadmap.length - 1)
                            : 0,
                      } as CSSProperties
                    }
                  >
                    {roadmap.map((step, index) => (
                      <li
                        key={index}
                        aria-current={step.current ? "step" : undefined}
                        data-complete={index < activeStage}
                      >
                        <svg viewBox="0 0 32 32" aria-hidden="true">
                          <path d="M16 2 30 16 16 30 2 16Z" />
                          <circle cx="16" cy="16" r="3" />
                        </svg>
                        <h3>{step.label}</h3>
                        {step.caption && <p>{step.caption}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
                <section className="event-about-grid">
                  <div className="event-about-media">
                    {banner && (
                      <figure className="event-detail-banner">
                        <Image src={banner} alt={name} width={1920} height={720} unoptimized />
                      </figure>
                    )}
                    <dl className="event-tournament-facts">
                      {!tournament && (
                        <div>
                          <dt>{uk ? "Турнір" : "Tournament"}</dt>
                          <dd className="event-discipline-value">
                            {tournamentLogo && (
                              <Image
                                src={tournamentLogo}
                                alt=""
                                width={16}
                                height={16}
                                unoptimized
                              />
                            )}
                            {String(data.tournamentName || "—")}
                          </dd>
                        </div>
                      )}
                      {tournament ? (
                        <div>
                          <dt>{uk ? "Призовий фонд" : "Prize pool"}</dt>
                          <dd className="event-detail-prize">
                            {data.prize && <span className="event-prize-icon" aria-hidden="true" />}
                            {data.prize ? eventPrize(data) : "—"}
                          </dd>
                        </div>
                      ) : (
                        <div>
                          <dt>{uk ? "Локація" : "Location"}</dt>
                          <dd className="event-discipline-value">
                            <span
                              className="event-prize-icon event-location-icon"
                              aria-hidden="true"
                            />
                            <span>{String(data.location || "—")}</span>
                          </dd>
                        </div>
                      )}
                      {(tournament || settings.discipline) && (
                        <div>
                          <dt>{uk ? "Дисципліна" : "Game"}</dt>
                          <dd className="event-discipline-value">
                            {logo && <Image src={logo} alt="" width={16} height={16} unoptimized />}
                            {settings.discipline === "cs2"
                              ? "Counter-Strike 2"
                              : settings.discipline === "dota2"
                                ? "Dota 2"
                                : uk
                                  ? "Буде оголошено"
                                  : "To be announced"}
                          </dd>
                        </div>
                      )}
                      {tournament && (
                        <>
                          <div>
                            <dt>{uk ? "Формат турніру" : "Tournament format"}</dt>
                            <dd>
                              {String(
                                data.tournamentFormat ||
                                  (uk ? "Буде оголошено" : "To be announced"),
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
                        </>
                      )}
                      <div>
                        <EventRegistrationDate data={data} lang={lang} />
                      </div>
                    </dl>
                  </div>
                  <div className="event-about-copy">
                    <div className="event-detail-section-label">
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
                    {(tournament || data.status === "registration") && (
                      <EventRegistrationCTA
                        id={record.id}
                        data={data}
                        lang={lang}
                        canEdit={canEdit}
                      />
                    )}
                  </div>
                </section>
                {tournament && conditions && (
                  <section
                    className="event-participation-block"
                    aria-labelledby="event-participation-title"
                  >
                    <div className="event-detail-section-label">
                      <h2 id="event-participation-title">
                        {uk ? "Умови участі" : "Participation requirements"}
                      </h2>
                    </div>
                    <FormattedText text={conditions} />
                    <button
                      className="primary-btn"
                      type="button"
                      onClick={() => {
                        setTab("regulations");
                        tabList.current
                          ?.querySelector<HTMLButtonElement>("#event-tab-regulations")
                          ?.focus({ preventScroll: true });
                        tabList.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                    >
                      {uk ? "РЕГЛАМЕНТ" : "REGULATIONS"} ↗
                    </button>
                  </section>
                )}
              </>
            )}
            {tab === "regulations" && tournament && (
              <section className="event-tab-reading" aria-labelledby="event-regulations-title">
                <div className="event-detail-section-label">
                  <h2 id="event-regulations-title">
                    {uk ? "Регламент турніру" : "Tournament regulations"}
                  </h2>
                </div>
                {regulations ? <FormattedText text={regulations} /> : pending}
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
                  <svg className="event-partners-icon" viewBox="0 0 64 64" aria-hidden="true">
                    <path d="M6 26 16 16l10 4M58 26 48 16l-13 3-12 12a5 5 0 0 0 7 7l7-6 15 13M11 32l15 16 7 5a5 5 0 0 0 6-1l13-12M38 52l-9-8M45 47l-10-9M4 25l9 10M60 25l-9 10" />
                  </svg>
                  <h2>{uk ? "Партнерів поки немає" : "No partners yet"}</h2>
                  <p>
                    {uk
                      ? "Інформація про партнерів з’явиться після їхнього оголошення. Відкриті до співпраці."
                      : "Partners will appear here once announced. We welcome new partnerships."}
                  </p>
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
