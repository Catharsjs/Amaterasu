import type { ContentData } from "../cms/content-model";
import { isTournament } from "../../events/event-detail-model";
import {
  currentEventStage,
  eventStageDate,
  eventStageTime,
  eventStages,
  withStageSchedule,
} from "./event-stages";

export function eventStartTime(data: ContentData): number | null {
  data = withStageSchedule(data);
  if (data.dateMode === "soon") return null;
  const date = String(data.startDate || "");
  const time = String(data.startTime || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const guess = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(guess)) return null;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(guess).map((p) => [p.type, p.value]));
  const wall = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const result = guess - (wall - guess);
  const actual = Object.fromEntries(formatter.formatToParts(result).map((p) => [p.type, p.value]));
  return `${actual.year}-${actual.month}-${actual.day}` === date &&
    `${actual.hour}:${actual.minute}` === time
    ? result
    : null;
}

export function eventRegistrationDeadline(data: ContentData): number | null {
  if (data.dateMode === "soon") return null;
  const closeDate = eventStageDate(data, eventStages[2]);
  if (closeDate)
    return eventStartTime({
      startDate: closeDate,
      startTime: eventStageTime(data, eventStages[2]) || "23:59",
    });
  return eventStartTime(data);
}

export function registrationOpen(data: ContentData, now = Date.now()) {
  const start = eventRegistrationDeadline(data);
  return (
    isTournament(data) &&
    data.status === "registration" &&
    currentEventStage(data) === "registration" &&
    (data.dateMode === "soon" || (start !== null && start > now))
  );
}
export function registrationRemaining(start: number, now: number, lang: "uk" | "en") {
  const minutes = Math.ceil(Math.max(0, start - now) / 60000);
  if (!minutes) return lang === "uk" ? "Реєстрацію завершено" : "Registration closed";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  const duration = [
    days ? `${days}${lang === "uk" ? " дн." : "d"}` : "",
    hours || days ? `${hours}${lang === "uk" ? " год." : "h"}` : "",
    `${rest}${lang === "uk" ? " хв." : "m"}`,
  ]
    .filter(Boolean)
    .join(" ");
  return `${duration} ${lang === "uk" ? "до кінця реєстрації" : "left to register"}`;
}
export function registrationSettings(data: ContentData) {
  return {
    discipline:
      data.discipline === "dota2" || data.discipline === "cs2"
        ? (data.discipline as "dota2" | "cs2")
        : null,
    mode:
      data.registrationMode === "solo" || data.registrationMode === "team"
        ? data.registrationMode
        : "both",
    teamSize: 5,
    maxParticipants: data.participantCount
      ? Number(data.participantCount) * (data.registrationMode === "solo" ? 1 : 5)
      : Number(data.maxParticipants || 320),
  };
}
export function selectedPartnerIds(data: ContentData) {
  return String(data.partnerIds || "")
    .split(",")
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
}
export const bracketLabels = {
  single: "Single elimination",
  double: "Double elimination",
  "round-robin": "Round robin",
  swiss: "Swiss",
};
export const bracketLabelsUk = {
  single: "Вибування після однієї поразки",
  double: "Вибування після двох поразок",
  "round-robin": "Кругова система",
  swiss: "Швейцарська система",
};

export class RegistrationError extends Error {
  constructor(
    public code: keyof typeof registrationMessages,
    public status = 400,
  ) {
    super(registrationMessages[code][0]);
  }
}
export const registrationMessages = {
  closed: [
    "Реєстрацію закрито або подія вже почалася.",
    "Registration is closed or the event has started.",
  ],
  invalid: ["Перевірте введені дані.", "Check the submitted information."],
  profile: [
    "Кожен гравець має підтвердити email і заповнити ім’я, прізвище та нікнейм у профілі сайту.",
    "Every player needs a verified email and a completed name and nickname in their site profile.",
  ],
  settings: [
    "Організатор ще не завершив налаштування реєстрації.",
    "The organiser has not finished configuring registration.",
  ],
  duplicate: [
    "Один з учасників, ігровий профіль або назва команди вже зареєстровані на цю подію.",
    "A player, game profile or team name is already registered for this event.",
  ],
  full: ["Вільних місць більше немає.", "There are no places left."],
  login: ["Увійдіть у підтверджений акаунт.", "Sign in to a verified account."],
  notFound: ["Подію не знайдено.", "Event not found."],
  unavailable: [
    "Не вдалося виконати дію. Спробуйте ще раз.",
    "The action could not be completed. Please try again.",
  ],
} as const;

export type RegistrationInput = {
  action: "solo" | "team";
  discord: string;
  playerRole: string;
  teamName: string;
  members: { userId: number; playerRole: string; discord: string }[];
  acceptedRules: boolean;
};
export function registrationInput(value: unknown): RegistrationInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new RegistrationError("invalid");
  const body = value as Record<string, unknown>;
  if (!["solo", "team"].includes(String(body.action))) throw new RegistrationError("invalid");
  const text = (key: string, max: number) => {
    if (body[key] === undefined) return "";
    if (
      typeof body[key] !== "string" ||
      body[key].length > max ||
      /[\u0000-\u001f\u007f]/.test(body[key])
    )
      throw new RegistrationError("invalid");
    return body[key].trim();
  };
  const result = {
    action: body.action as RegistrationInput["action"],
    discord: text("discord", 100),
    playerRole: text("playerRole", 60),
    teamName: text("teamName", 60),
    members: [] as RegistrationInput["members"],
    acceptedRules: body.acceptedRules === true,
  };
  if (!result.acceptedRules || result.discord.length < 2) throw new RegistrationError("invalid");
  if (result.action === "team") {
    if (
      result.teamName.length < 2 ||
      !Array.isArray(body.members) ||
      body.members.length < 1 ||
      body.members.length > 10
    )
      throw new RegistrationError("invalid");
    const ids = new Set<number>();
    for (const value of body.members) {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new RegistrationError("invalid");
      const member = value as Record<string, unknown>;
      if (
        !Number.isSafeInteger(member.userId) ||
        Number(member.userId) < 1 ||
        ids.has(Number(member.userId))
      )
        throw new RegistrationError("invalid");
      const playerRole = member.playerRole ?? "";
      const discord = member.discord ?? "";
      if (
        typeof playerRole !== "string" ||
        playerRole.length > 60 ||
        typeof discord !== "string" ||
        discord.length > 100 ||
        /[\u0000-\u001f\u007f]/.test(playerRole + discord)
      )
        throw new RegistrationError("invalid");
      ids.add(Number(member.userId));
      result.members.push({
        userId: Number(member.userId),
        playerRole: playerRole.trim(),
        discord: discord.trim(),
      });
    }
  }
  return result;
}
