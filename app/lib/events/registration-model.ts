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
    data.status === "registration" &&
    (data.dateMode === "soon" ||
      !isTournament(data) ||
      currentEventStage(data) === "registration") &&
    (data.dateMode === "soon" || (start !== null && start > now))
  );
}
export function replacementOpen(data: ContentData, now = Date.now()) {
  if (data.dateMode === "soon") return false;
  const start = eventStartTime({
    startDate: String(data.stagePlayoffsDate || data.stageMainDate || data.startDate || ""),
    startTime: String(data.stagePlayoffsTime || data.stageMainTime || data.startTime || "00:00"),
  });
  return (
    !["finished", "cancelled", "live", "ongoing"].includes(String(data.status)) &&
    start !== null &&
    start > now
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
    mode: isTournament(data) ? "team" : "solo",
    teamSize: 5,
    maxParticipants: data.participantCount
      ? Number(data.participantCount) * (isTournament(data) ? 5 : 1)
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
    public retryAt?: number,
  ) {
    super(registrationMessages[code][0]);
  }
}
export const registrationMessages = {
  invitationCooldown: [
    "Повторне запрошення можна надіслати через 60 секунд.",
    "Wait 60 seconds before sending another invitation.",
  ],
  verifyEmail: [
    "Для того, щоб приймати участь в подіях, необхідно підтвердити електронну пошту.",
    "Verify your email address to participate in events.",
  ],
  committed: [
    "Ви вже підтвердили участь у цьому турнірі у складі іншої команди й не можете змінити команду.",
    "You already accepted participation with another team and cannot switch teams for this tournament.",
  ],
  consent: [
    "Погодьтеся з правилами, регламентом та неможливістю змінити команду після підтвердження.",
    "Agree to the rules, regulations and the commitment to this team before accepting.",
  ],
  invitationTotal: [
    "Ліміт запрошень вичерпано. Капітан може надіслати до 20 запрошень за годину.",
    "Invitation limit reached. A captain can send up to 20 invitations per hour.",
  ],
  invitationGlobal: [
    "Загальний ліміт запрошень сайту тимчасово вичерпано. Спробуйте пізніше.",
    "The site invitation limit is temporarily reached. Please try later.",
  ],
  teamLimit: [
    "Ви вже перебуваєте в 4 командах. Покиньте одну з них, щоб створити команду або прийняти запрошення.",
    "You already belong to 4 teams. Leave one before creating a team or accepting an invitation.",
  ],
  duplicateEmail: [
    "У команді не може бути двох гравців з однаковою поштою.",
    "Two players in a team cannot share the same email.",
  ],
  rosterLocked: [
    "Склад цього турніру закріплено. Використайте заміну із запасу; гравець, який не з’явився, залишається запасним до завершення турніру.",
    "This tournament roster is locked. Use a reserve substitution; an absent player stays a reserve until the tournament ends.",
  ],
  replacementClosed: [
    "Заміни доступні лише до початку турніру.",
    "Substitutions are only available before the tournament starts.",
  ],
  invitations: [
    "Не більше трьох запрошень одному гравцю за годину. Спробуйте пізніше.",
    "At most three invitations per player per hour. Please try later.",
  ],
  teamReady: [
    "Команда ще не виконала всі умови. Перевірте підтвердження у профілі.",
    "The team has not met all requirements. Check confirmations in your profile.",
  ],

  logo: ["Додайте лого команди.", "Add a team logo."],
  closed: [
    "Реєстрацію закрито або подія вже почалася.",
    "Registration is closed or the event has started.",
  ],
  invalid: ["Перевірте введені дані.", "Check the submitted information."],
  profile: [
    "Для підтвердження участі кожен гравець має увійти в акаунт із підтвердженою поштою, вказаною у заявці.",
    "Each player must sign in to an account with the verified email listed in the application.",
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
