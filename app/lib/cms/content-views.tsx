"use client";

import Image from "next/image";
import Link from "next/link";
import type { ContentData, Member } from "./content-model";
import {
  eventSchedule,
  eventStatus,
  imageSource,
  localized,
  memberInitials,
  memberName,
  readRoster,
} from "./content-model";
import { achievementPlayers } from "./achievement-roster";
import "./content-views.css";
import { partnerStatusLabel } from "./partner-status";
import { safeUrl } from "./config";
import type { ReactNode } from "react";
import { isTournament, eventGameLogo } from "../../events/event-detail-model";
import { EventRegistrationRemaining } from "./event-registration-countdown";

type Language = "uk" | "en";
type Person = Partial<Member> & { name?: string };
function Photo({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const source = imageSource(src);
  return source ? (
    <Image className={className} src={source} alt={alt} width={720} height={720} unoptimized />
  ) : (
    <span className={className}>{alt}</span>
  );
}
function inlineText(text: string, depth = 0): ReactNode {
  if (depth > 8) return text;
  return text
    .split(/(\[[^\]\n]+\]\([^\s()]+\)|\*\*\*[^*\n]+\*\*\*|\*\*[^\n]+?\*\*|\*[^*\n]+\*)/g)
    .map((part, index) => {
      const link = part.match(/^\[([^\]]+)\]\(([^\s()]+)\)$/);
      if (link && safeUrl(link[2]))
        return (
          <a key={index} href={link[2]} target="_blank" rel="noopener noreferrer">
            {inlineText(link[1], depth + 1)}
          </a>
        );
      if (part.startsWith("***") && part.endsWith("***"))
        return (
          <strong key={index}>
            <em>{part.slice(3, -3)}</em>
          </strong>
        );
      if (part.startsWith("**") && part.endsWith("**"))
        return <strong key={index}>{inlineText(part.slice(2, -2), depth + 1)}</strong>;
      if (part.startsWith("*") && part.endsWith("*"))
        return <em key={index}>{part.slice(1, -1)}</em>;
      return part;
    });
}
export function FormattedText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n"),
    blocks: ReactNode[] = [];
  const startsBlock = (line: string) => /^(#{2,3} |[-*] |\d+\. |> )/.test(line);
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) {
      i++;
      continue;
    }
    const key = i,
      heading = lines[i].match(/^(#{2,3}) (.*)$/);
    if (heading) {
      blocks.push(
        heading[1].length === 2 ? (
          <h2 key={key}>{inlineText(heading[2])}</h2>
        ) : (
          <h3 key={key}>{inlineText(heading[2])}</h3>
        ),
      );
      i++;
      continue;
    }
    if (/^([-*] |\d+\. )/.test(lines[i])) {
      const ordered = /^\d+\. /.test(lines[i]),
        pattern = ordered ? /^\d+\. / : /^[-*] /,
        items: ReactNode[] = [];
      while (i < lines.length && pattern.test(lines[i])) {
        items.push(<li key={i}>{inlineText(lines[i].replace(pattern, ""))}</li>);
        i++;
      }
      blocks.push(ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>);
      continue;
    }
    if (lines[i].startsWith("> ")) {
      const quote: ReactNode[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        if (quote.length) quote.push(<br key={`br-${i}`} />);
        quote.push(<span key={i}>{inlineText(lines[i].slice(2))}</span>);
        i++;
      }
      blocks.push(<blockquote key={key}>{quote}</blockquote>);
      continue;
    }
    const paragraph: ReactNode[] = [];
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      if (paragraph.length) paragraph.push(<br key={`br-${i}`} />);
      paragraph.push(<span key={i}>{inlineText(lines[i])}</span>);
      i++;
    }
    blocks.push(<p key={key}>{paragraph}</p>);
  }
  return <div className="formatted-content">{blocks}</div>;
}
export function TeamCard({
  member,
  href,
  onClick,
  lang,
}: {
  member: Person;
  href?: string;
  onClick?: () => void;
  lang: Language;
}) {
  const name = memberName(member) || (lang === "uk" ? "Учасник команди" : "Team member");
  const body = (
    <>
      <div className="person-photo">
        {member.imageUrl ? (
          <Photo src={member.imageUrl} alt={name} />
        ) : (
          <span>{memberInitials(member) || "A"}</span>
        )}
      </div>
      <h3>{name}</h3>
      <p>{lang === "en" ? member.roleEn || member.roleUk : member.roleUk}</p>
    </>
  );
  return onClick ? (
    <button type="button" className="person-card" onClick={onClick}>
      {body}
    </button>
  ) : (
    <Link className="person-card" href={href || "/"}>
      {body}
    </Link>
  );
}
export function MemberProfile({
  member,
  lang,
  context,
}: {
  member: Person;
  lang: Language;
  context?: string;
}) {
  const biography = lang === "en" ? member.bioEn || member.bioUk : member.bioUk;
  return (
    <article className="member-profile">
      <div className="member-profile-hero">
        <div className="member-profile-photo">
          {member.imageUrl ? (
            <Photo src={member.imageUrl} alt={memberName(member)} />
          ) : (
            <span>{memberInitials(member) || "A"}</span>
          )}
        </div>
        <div>
          <p className="kicker">AMATERASU / {context || (lang === "uk" ? "КОМАНДА" : "TEAM")}</p>
          <h1>{memberName(member) || (lang === "uk" ? "Учасник команди" : "Team member")}</h1>
          <p className="member-profile-role">
            {lang === "en" ? member.roleEn || member.roleUk : member.roleUk}
          </p>
        </div>
      </div>
      <section className="member-biography">
        <p className="kicker">{lang === "uk" ? "БІОГРАФІЯ" : "BIOGRAPHY"}</p>
        {biography?.trim() ? (
          <FormattedText text={biography} />
        ) : (
          <p className="member-biography-empty">
            {lang === "uk"
              ? "Про цього гравця поки нічого невідомо."
              : "Nothing is known about this player yet."}
          </p>
        )}
      </section>
    </article>
  );
}
export function EventCard({
  data,
  lang,
  compact = false,
  id,
}: {
  data: ContentData;
  lang: Language;
  compact?: boolean;
  id?: number;
}) {
  const description = localized(data, "description", lang);
  const gameLogo = eventGameLogo(data);
  const location = !isTournament(data) ? String(data.location || "") : "";
  const prize = isTournament(data) ? String(data.prize || "") : "";
  const prizeLabel = /\b(?:USD|UAH|EUR)\b|[$€₴]/i.test(prize)
    ? prize
    : `${prize} ${String(data.currency || "USD")}`;
  const typeTag = (
    <div className="event-card-tags">
      <span>
        {isTournament(data)
          ? lang === "uk"
            ? "Турнір"
            : "Tournament"
          : lang === "uk"
            ? "Пабстомп"
            : "Pubstomp"}
      </span>
    </div>
  );
  if (compact) {
    return (
      <article className="content-event-card content-event-card-compact">
        {data.bannerUrl && (
          <div className="event-banner-frame">
            <Photo
              className="event-banner"
              src={String(data.bannerUrl)}
              alt={String(data.name || "")}
            />
            {typeTag}
          </div>
        )}
        {!data.bannerUrl && typeTag}
        <div className="compact-event-body">
          <header className="compact-event-identity">
            <div>
              <div className="content-event-status">
                <i />
                {eventStatus(data, lang)}
              </div>
              <div className="compact-event-title">
                {gameLogo && (
                  <Photo
                    className="event-game-logo"
                    src={gameLogo}
                    alt={lang === "uk" ? "Логотип гри" : "Game logo"}
                  />
                )}
                <h3>{String(lang === "en" ? data.nameEn || data.name || "" : data.name || "")}</h3>
              </div>
            </div>
          </header>
          <div className="compact-event-meta">
            <p className="content-event-dates">
              {eventSchedule(data, lang)}
              <EventRegistrationRemaining data={data} lang={lang} />
            </p>
          </div>
          <div className="compact-event-footer">
            {id !== undefined && (
              <Link
                className="primary-btn event-details-link"
                href={`/events/${id}`}
                scroll={false}
                onNavigate={() => window.scrollTo({ top: 0, left: 0, behavior: "instant" })}
              >
                {lang === "uk" ? "Докладніше про подію" : "About this event"}
              </Link>
            )}
            {(prize || location) && (
              <div
                className={`content-event-prize${location ? " content-event-location" : ""}`}
                aria-label={
                  location
                    ? lang === "uk"
                      ? "Локація"
                      : "Location"
                    : lang === "uk"
                      ? "Призовий фонд"
                      : "Prize pool"
                }
              >
                <span
                  className={`event-prize-icon${location ? " event-location-icon" : ""}`}
                  aria-hidden="true"
                />
                <b>{location || prizeLabel}</b>
              </div>
            )}
          </div>
        </div>
      </article>
    );
  }
  return (
    <article className="content-event-card">
      {data.bannerUrl && (
        <div className="event-banner-frame">
          <Photo
            className="event-banner"
            src={String(data.bannerUrl)}
            alt={String(data.name || "")}
          />
          {typeTag}
        </div>
      )}
      {!data.bannerUrl && typeTag}
      <div className="content-event-status">
        <i />
        {eventStatus(data, lang)}
      </div>
      {gameLogo && (
        <Photo
          className="event-game-logo"
          src={gameLogo}
          alt={lang === "uk" ? "Логотип гри" : "Game logo"}
        />
      )}
      <h3>{String(lang === "en" ? data.nameEn || data.name || "" : data.name || "")}</h3>
      <p className="content-event-dates">
        {eventSchedule(data, lang)}
        <EventRegistrationRemaining data={data} lang={lang} />
      </p>
      {description && <FormattedText text={description} />}
      {id !== undefined && (
        <Link
          className="primary-btn event-details-link"
          href={`/events/${id}`}
          scroll={false}
          onNavigate={() => window.scrollTo({ top: 0, left: 0, behavior: "instant" })}
        >
          {lang === "uk" ? "Докладніше про подію" : "About this event"}
        </Link>
      )}
      {(prize || location) && (
        <div
          className={`content-event-prize${location ? " content-event-location" : ""}`}
          aria-label={
            location
              ? lang === "uk"
                ? "Локація"
                : "Location"
              : lang === "uk"
                ? "Призовий фонд"
                : "Prize pool"
          }
        >
          <span
            className={`event-prize-icon${location ? " event-location-icon" : ""}`}
            aria-hidden="true"
          />
          <b>{location || prizeLabel}</b>
        </div>
      )}
    </article>
  );
}
export function PartnerCard({ data, lang }: { data: ContentData; lang: Language }) {
  const status = partnerStatusLabel(data.status, lang);
  return (
    <article className="content-partner-card">
      <a
        className="partner-logo-link"
        href={String(data.url || "/partners")}
        target="_blank"
        rel="noreferrer"
        aria-label={String(data.name || "")}
      >
        {data.imageUrl ? (
          <Photo src={String(data.imageUrl)} alt={String(data.name || "")} />
        ) : (
          <span>{String(data.name || "")}</span>
        )}
      </a>
      <h3>{String(data.name || "")}</h3>
      {status && <p className="content-partner-status">{status}</p>}
      <FormattedText text={localized(data, "description", lang)} />
    </article>
  );
}
export function SliderPartnerLogo({ data, tabIndex }: { data: ContentData; tabIndex?: number }) {
  const source = String(data.sliderImageUrl || data.imageUrl || "");
  return (
    <a
      className="partner-slider-link"
      href={String(data.url || "/partners")}
      target="_blank"
      rel="noreferrer"
      tabIndex={tabIndex}
      aria-label={String(data.name || "")}
    >
      {source ? (
        <Photo className="partner-slider-image" src={source} alt={String(data.name || "")} />
      ) : (
        <b>{String(data.name || "")}</b>
      )}
    </a>
  );
}
export function PantheonCard({
  data,
  id,
  lang,
  actionLabel,
}: {
  data: ContentData;
  id: number;
  lang: Language;
  actionLabel?: string;
}) {
  const members = achievementPlayers(readRoster(data.rosterJson));
  const groupPhoto = imageSource(String(data.groupPhotoUrl || ""));
  return (
    <article className="content-pantheon-card">
      <header
        className={`pantheon-achievement-heading${actionLabel ? " pantheon-heading-with-action" : ""}`}
      >
        {actionLabel && (
          <Link className="primary-btn pantheon-card-action" href="/pantheon">
            {actionLabel}
            <span>↗</span>
          </Link>
        )}
        <div className="pantheon-team-lockup">
          {data.imageUrl && (
            <Photo
              className="pantheon-team-logo"
              src={String(data.imageUrl)}
              alt={String(data.name || "")}
            />
          )}
          <div className="pantheon-team-copy">
            <h3>{String(lang === "en" ? data.nameEn || data.name || "" : data.name || "")}</h3>
            <strong className="pantheon-title">{localized(data, "title", lang)}</strong>
          </div>
        </div>
        <p className="kicker pantheon-tournament-name">{localized(data, "tournament", lang)}</p>
      </header>
      <div className="pantheon-roster">
        {members.map((member) => (
          <TeamCard
            key={member.id}
            member={member}
            lang={lang}
            href={`/pantheon/${id}/${member.id}`}
          />
        ))}
      </div>
      {groupPhoto && (
        <figure className="pantheon-group-photo">
          <Image
            src={groupPhoto}
            alt={`${lang === "uk" ? "Спільне фото переможців" : "Winners’ group photo"} — ${String(lang === "en" ? data.nameEn || data.name || "" : data.name || "")}`}
            width={1800}
            height={1200}
            unoptimized
          />
        </figure>
      )}
    </article>
  );
}
