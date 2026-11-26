import { eventSchedule, localized, type ContentData } from "../cms/content-model";
import { bracketLabels, bracketLabelsUk } from "./registration-model";
import { eventPrize, isTournament } from "../../events/event-detail-model";
import copy from "./regulations-copy.json";
import cs2Copy from "./cs2-regulations-copy.json";

// Adapted from the reference supplied by the site owner:
// https://docs.google.com/document/d/1ZRi_9sqiAbM1TvF0Cu5xE-Fxzw9dr122WBbxfrkTm34/edit
// CS2: https://docs.google.com/document/d/19wvo-Dx4-HQGDtW8LD8T0w7WJTDoyAYT2RJBRMbspJE/edit
export function eventRegulations(data: ContentData, lang: "uk" | "en") {
  const custom = localized(data, "regulations", lang);
  if (custom) return custom;
  if (!isTournament(data)) return "";
  const uk = lang === "uk";
  const t = data.discipline === "cs2" ? cs2Copy[lang] : copy[lang];
  const name = String(!uk ? data.nameEn || data.name || "" : data.name || "").replace(
    /[\r\n]+/g,
    " ",
  );
  const game =
    data.discipline === "dota2"
      ? "Dota 2"
      : data.discipline === "cs2"
        ? "Counter-Strike 2"
        : uk
          ? "Буде оголошено"
          : "To be announced";
  const bracket =
    (uk ? bracketLabelsUk : bracketLabels)[data.bracketFormat as keyof typeof bracketLabels] ||
    (uk ? "Буде оголошено" : "To be announced");
  const summary = [
    name ? `**${uk ? "Подія" : "Event"}:** ${name}` : "",
    `**${uk ? "Дисципліна" : "Game"}:** ${game}`,
    `**${uk ? "Проведення" : "Format"}:** ${String(data.tournamentFormat || (uk ? "Буде оголошено" : "To be announced"))}`,
    `**${uk ? "Сітка" : "Bracket"}:** ${bracket}`,
    `**${uk ? "Початок турніру" : "Tournament start"}:** ${eventSchedule(data, lang)}`,
    `**${uk ? "Призовий фонд" : "Prize pool"}:** ${data.prize ? eventPrize(data) : uk ? "Буде оголошено" : "To be announced"}`,
  ]
    .filter(Boolean)
    .join("\n");
  const sections = [...t.sections];
  const gameRules =
    data.discipline === "dota2"
      ? copy[lang].dota
      : data.discipline === "cs2"
        ? cs2Copy[lang].game
        : copy[lang].otherGame;
  sections.splice(6, 0, gameRules);
  return [t.intro, summary, ...sections.map(([title, body]) => `### ${title}\n\n${body}`)].join(
    "\n\n",
  );
}
