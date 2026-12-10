"use client";

import Image from "next/image";
import Link from "next/link";
import type { ContentData, Member } from "./content-model";
import {
  eventSchedule,
  eventStatus,
  imageSource,
  localized,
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
function inlineText(text: string, depth = 0, links = true): ReactNode {
  if (depth > 8) return text;
  return text
    .split(/(\[[^\]\n]+\]\([^\s()]+\)|\*\*\*[^*\n]+\*\*\*|\*\*[^\n]+?\*\*|\*[^*\n]+\*)/g)
    .map((part, index) => {
      const link = part.match(/^\[([^\]]+)\]\(([^\s()]+)\)$/);
      if (link && safeUrl(link[2]))
        return links ? (
          <a key={index} href={link[2]} target="_blank" rel="noopener noreferrer">
            {inlineText(link[1], depth + 1, links)}
          </a>
        ) : (
          inlineText(link[1], depth + 1, links)
        );
      if (part.startsWith("***") && part.endsWith("***"))
        return (
          <strong key={index}>
            <em>{part.slice(3, -3)}</em>
          </strong>
        );
      if (part.startsWith("**") && part.endsWith("**"))
        return <strong key={index}>{inlineText(part.slice(2, -2), depth + 1, links)}</strong>;
      if (part.startsWith("*") && part.endsWith("*"))
        return <em key={index}>{part.slice(1, -1)}</em>;
      return part;
    });
}
export function FormattedText({ text, links = true }: { text: string; links?: boolean }) {
  const format = (value: string) => inlineText(value, 0, links);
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
          <h2 key={key}>{format(heading[2])}</h2>
        ) : (
          <h3 key={key}>{format(heading[2])}</h3>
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
        items.push(<li key={i}>{format(lines[i].replace(pattern, ""))}</li>);
        i++;
      }
      blocks.push(ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>);
      continue;
    }
    if (lines[i].startsWith("> ")) {
      const quote: ReactNode[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        if (quote.length) quote.push(<br key={`br-${i}`} />);
        quote.push(<span key={i}>{format(lines[i].slice(2))}</span>);
        i++;
      }
      blocks.push(<blockquote key={key}>{quote}</blockquote>);
      continue;
    }
    const paragraph: ReactNode[] = [];
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      if (paragraph.length) paragraph.push(<br key={`br-${i}`} />);
      paragraph.push(<span key={i}>{format(lines[i])}</span>);
      i++;
    }
    blocks.push(<p key={key}>{paragraph}</p>);
  }
  return <div className="formatted-content">{blocks}</div>;
}
function PersonPhotoPlaceholder() {
  return (
    <svg
      className="person-photo-placeholder"
      viewBox="0 0 64 80"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
    >
      <circle cx="32" cy="22" r="13" />
      <path d="M8 72v-8a24 24 0 0 1 48 0v8" />
    </svg>
  );
}
function WinnerLogoPlaceholder() {
  return (
    <svg
      className="pantheon-team-logo pantheon-team-logo-placeholder"
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinejoin="round"
      role="img"
      aria-label="Dota 2"
    >
      <path d="M8 7 57 10 54 57 7 53Z" />
      <path d="m15 15 34 31-7 3L13 23Zm24 1 10 2-1 12ZM16 36l11 12-12-1Z" />
    </svg>
  );
}
export function TeamCard({
  member,
  href,
  onClick,
  lang,
  showRole = true,
  staticCard = false,
  portrait,
}: {
  member: Person;
  href?: string;
  onClick?: () => void;
  lang: Language;
  showRole?: boolean;
  staticCard?: boolean;
  portrait?: ReactNode;
}) {
  const name = memberName(member) || (lang === "uk" ? "Учасник команди" : "Team member");
  const body = (
    <>
      <div className="person-photo">
        {portrait ||
          (member.imageUrl ? (
            <Photo src={member.imageUrl} alt={name} />
          ) : (
            <PersonPhotoPlaceholder />
          ))}
      </div>
      <h3>{name}</h3>
      {showRole && <p>{lang === "en" ? member.roleEn || member.roleUk : member.roleUk}</p>}
    </>
  );
  return staticCard ? (
    <article className="person-card">{body}</article>
  ) : onClick ? (
    <button type="button" className="person-card" onClick={onClick}>
      {body}
    </button>
  ) : (
    <Link className="person-card" href={href || "/"} scroll={false}>
      {body}
    </Link>
  );
}
export function TeamCardPlaceholder({ lang, role }: { lang: Language; role?: string }) {
  return (
    <article className="person-card person-card-placeholder">
      <div className="person-photo">
        <PersonPhotoPlaceholder />
      </div>
      <h3>{lang === "uk" ? "Це можете бути ви" : "This could be you"}</h3>
      {role && <p>{role}</p>}
    </article>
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
            <PersonPhotoPlaceholder />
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
                prefetch
                scroll={false}
              >
                {lang === "uk" ? "Докладніше" : "Details"}
              </Link>
            )}
            {(prize || location) && (
              <div
                className={`content-event-prize${location ? " content-event-location" : ""}`}
                data-long-location={location.length > 28 || undefined}
                title={location || undefined}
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
          prefetch
          scroll={false}
        >
          {lang === "uk" ? "Докладніше" : "Details"}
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
  memberOrigin = "pantheon",
}: {
  data: ContentData;
  id: number;
  lang: Language;
  actionLabel?: string;
  memberOrigin?: "home" | "pantheon" | "event";
}) {
  const members = achievementPlayers(readRoster(data.rosterJson));
  const groupPhoto = imageSource(String(data.groupPhotoUrl || ""));
  const teamLogo = imageSource(String(data.imageUrl || ""));
  return (
    <article className="content-pantheon-card">
      <header
        className={`pantheon-achievement-heading${actionLabel ? " pantheon-heading-with-action" : ""}`}
      >
        {actionLabel && (
          <Link
            className="primary-btn pantheon-card-action"
            href={data.eventId ? `/events/${data.eventId}` : "/events"}
          >
            {actionLabel}
            <span>↗</span>
          </Link>
        )}
        <div className="pantheon-team-lockup">
          {teamLogo ? (
            <Photo className="pantheon-team-logo" src={teamLogo} alt={String(data.name || "")} />
          ) : (
            <WinnerLogoPlaceholder />
          )}
          <div className="pantheon-team-copy">
            <h3>{String(lang === "en" ? data.nameEn || data.name || "" : data.name || "")}</h3>
            <strong className="pantheon-title">Tournament Champions</strong>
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
            showRole={false}
            href={`/pantheon/${data.eventId ? `event-${data.eventId}` : id}/${member.id}?from=${memberOrigin}`}
          />
        ))}
      </div>
      {groupPhoto && (
        <figure className="pantheon-group-photo">
          <Image
            src={groupPhoto}
            alt={`${lang === "uk" ? "Спільне фото переможців" : "Winners’ group photo"} — ${String(lang === "en" ? data.nameEn || data.name || "" : data.name || "")}`}
            width={1800}
            height={900}
            unoptimized
          />
        </figure>
      )}
    </article>
  );
}
