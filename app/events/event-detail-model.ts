import type { ContentData } from "../lib/cms/content-model";
import { eventSchedule, localized, validDate, validTime } from "../lib/cms/content-model";
import {
  currentEventStage,
  eventStageDate,
  eventStageTime,
  eventStagesFor,
} from "../lib/events/event-stages";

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

export function eventConditions(data: ContentData, lang: "uk" | "en") {
  const specific = localized(data, "conditions", lang);
  if (!isTournament(data)) return specific;
  const general =
    lang === "uk"
      ? "Турнір відкритий для гравців віком від 14 років; для осіб молодше 18 років необхідна попередня згода батьків. Зареєструватися не можуть громадяни Росії та Білорусі, особи, які проживають у цих країнах, а також гравці, щодо яких діють обмеження Amaterasu Esports, зокрема за участь у змаганнях, організованих чи спонсорованих російськими компаніями, або виступи у складі російських команд. Перед реєстрацією рекомендуємо ознайомитися з регламентом турніру, щоб дізнатися більше про правила, формат проведення та вимоги до учасників."
      : "The tournament is open to players aged 14 and over; anyone under 18 needs prior parental consent. Registration is unavailable to citizens of Russia or Belarus, people residing in either country, and players subject to current Amaterasu Esports restrictions, including those related to participation in competitions organised or sponsored by Russian companies, or playing for Russian teams. Before registering, we recommend reading the tournament regulations for details on the rules, format and player requirements.";
  return [general, specific].filter(Boolean).join("\n\n");
}

export function eventRoadmap(data: ContentData, lang: "uk" | "en") {
  const soon = data.dateMode === "soon";
  const soonLabel = lang === "uk" ? "Незабаром" : "Coming soon";
  const custom = localized(data, "roadmap", lang)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const configured =
    Boolean(data.currentStage) ||
    eventStagesFor(data).some((stage) => Object.hasOwn(data, stage.dateKey));
  if (custom.length && !configured && !soon)
    return custom.slice(0, 8).map((line) => {
      const [label, ...caption] = line.split("|");
      return {
        label: label.trim(),
        caption: soon ? soonLabel : caption.join("|").trim(),
        current: false,
      };
    });
  const active = currentEventStage(data);
  return eventStagesFor(data).map((stage) => {
    const date = eventStageDate(data, stage);
    const time = eventStageTime(data, stage);
    return {
      label: stage[lang],
      caption: soon
        ? soonLabel
        : validDate(date)
          ? `${eventSchedule({ startDate: date }, lang)}${validTime(time) ? ` · ${time}` : ""}`
          : lang === "uk"
            ? "Дата буде оголошена"
            : "Date to be announced",
      current: stage.key === active,
    };
  });
}

export function eventPrize(data: ContentData) {
  const amount = String(data.prize || "");
  return /\b(?:USD|UAH|EUR)\b|[$€₴]/i.test(amount)
    ? amount
    : `${amount} ${String(data.currency || "USD")}`;
}
