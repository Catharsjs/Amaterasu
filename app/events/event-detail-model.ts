import type { ContentData } from "../lib/cms/content-model";
import { eventSchedule, localized } from "../lib/cms/content-model";

export function isTournament(data: ContentData) {
  return data.eventType ? data.eventType === "tournament" : Boolean(data.prize || data.gameLogoUrl);
}
export function eventGameLogo(data: ContentData) {
  if (!isTournament(data)) return "";
  return data.discipline === "dota2"
    ? "/assets/games/dota2.svg"
    : data.discipline === "cs2"
      ? "/assets/games/cs2.svg"
      : "";
}

export function eventRoadmap(data: ContentData, lang: "uk" | "en") {
  const custom = localized(data, "roadmap", lang)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (custom.length)
    return custom.slice(0, 8).map((line) => {
      const [label, ...caption] = line.split("|");
      return { label: label.trim(), caption: caption.join("|").trim(), current: false };
    });
  const uk = lang === "uk";
  const active = data.status === "finished" ? 2 : data.status === "live" ? 1 : 0;
  return [
    { label: uk ? "Анонс" : "Announcement", caption: "AMATERASU ESPORTS" },
    { label: uk ? "Початок" : "Start", caption: eventSchedule(data, lang) },
    {
      label: uk ? "Завершення" : "Finish",
      caption: eventSchedule({ ...data, startDate: data.endDate || "", date: "" }, lang),
    },
  ].map((step, index) => ({ ...step, current: index === active }));
}

export function eventPrize(data: ContentData) {
  const amount = String(data.prize || "");
  return /\b(?:USD|UAH|EUR)\b|[$€₴]/i.test(amount)
    ? amount
    : `${amount} ${String(data.currency || "USD")}`;
}
