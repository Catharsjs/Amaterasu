import type { Metadata } from "next";
import type { Member } from "./cms/content-model";
import { memberName, readRoster } from "./cms/content-model";
import { eventWinnerData } from "./cms/event-winners";
import { publishedRecord } from "./cms/published-record";
import { noIndex, pageMetadata, type SeoCopy } from "./seo";
import { seoLanguage } from "./seo-metadata";

export async function eventMetadata(id: string, regulations = false): Promise<Metadata> {
  const record = await publishedRecord("events", id);
  if (!record) return noIndex;
  const name = String(record.data.name || "Amaterasu Esports");
  const nameEn = String(record.data.nameEn || name);
  const discipline =
    record.data.discipline === "dota2"
      ? "Dota 2"
      : record.data.discipline === "cs2"
        ? "Counter-Strike 2"
        : "";
  const copy: SeoCopy = {
    uk: {
      title: `${regulations ? "Регламент — " : ""}${name} — Amaterasu Esports`,
      description: regulations
        ? `Регламент ${name}: правила та умови участі в турнірі Amaterasu Esports.`
        : `${name}${discipline ? ` — ${discipline}` : ""}. Подія Amaterasu Esports: дати, умови участі, учасники та актуальна інформація.`,
    },
    en: {
      title: `${regulations ? "Rules — " : ""}${nameEn} — Amaterasu Esports`,
      description: regulations
        ? `Rules and participation requirements for ${nameEn} by Amaterasu Esports.`
        : `${nameEn}${discipline ? ` — ${discipline}` : ""}. An Amaterasu Esports event: dates, participation requirements, participants and updates.`,
    },
  };
  return pageMetadata(
    `/events/${id}${regulations ? "/regulations" : ""}`,
    copy,
    await seoLanguage(),
  );
}

function memberCopy(
  member: Partial<Member> & { name?: string },
  contextUk: string,
  contextEn: string,
): SeoCopy {
  const name = memberName(member);
  return {
    uk: {
      title: `${name} — ${contextUk} — Amaterasu Esports`,
      description: `${name}${member.roleUk ? ` — ${member.roleUk}` : ""}. ${contextUk} Amaterasu Esports — української кіберспортивної організації та спільноти Dota 2 і CS2.`,
    },
    en: {
      title: `${name} — ${contextEn} — Amaterasu Esports`,
      description: `${name}${member.roleEn || member.roleUk ? ` — ${member.roleEn || member.roleUk}` : ""}. ${contextEn} at Amaterasu Esports, a Ukrainian esports organisation and Dota 2 and CS2 community.`,
    },
  };
}

export async function teamMetadata(id: string): Promise<Metadata> {
  const record = await publishedRecord("team", id);
  if (!record) return noIndex;
  const member = Object.fromEntries(
    Object.entries(record.data).filter(([, value]) => typeof value === "string"),
  ) as Partial<Member>;
  return pageMetadata(`/team/${id}`, memberCopy(member, "Команда", "Team"), await seoLanguage());
}

export async function pantheonMetadata(id: string, memberId: string): Promise<Metadata> {
  const fromEvent = id.startsWith("event-");
  const record = await publishedRecord(
    fromEvent ? "events" : "pantheon",
    fromEvent ? id.slice(6) : id,
  );
  if (!record) return noIndex;
  const data = fromEvent
    ? eventWinnerData({ ...record, updatedAt: record.updatedAt.toISOString() })
    : record.data;
  if (!data) return noIndex;
  const member = readRoster(data.rosterJson).find((row) => row.id === memberId);
  if (!member) return noIndex;
  return pageMetadata(
    `/pantheon/${encodeURIComponent(id)}/${encodeURIComponent(memberId)}`,
    memberCopy(member, "Пантеон", "Hall of fame"),
    await seoLanguage(),
  );
}
