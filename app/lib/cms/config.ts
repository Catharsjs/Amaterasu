// Collection definitions drive both editor fields and content validation.
import { allEventStages as eventStages } from "../events/event-stages";
export type Field = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "checkbox" | "url" | "date" | "time" | "image" | "roster";
  required?: boolean;
  maxLength?: number;
  options?: string[];
  optionLabels?: Record<string, string>;
  defaultValue?: string | number | boolean;
  imagePreset?: "news" | "portrait" | "logo" | "partner" | "slider" | "banner" | "social" | "group";
};
const f = (key: string, label: string, type: Field["type"] = "text", required = false): Field => ({
  key,
  label,
  type,
  required,
});
const photo = (
  key: string,
  label: string,
  imagePreset: Field["imagePreset"],
  required = false,
): Field => ({ key, label, type: "image", imagePreset, required });
export const collections: Record<string, { label: string; fields: Field[] }> = {
  news: {
    label: "Новини",
    fields: [
      photo("imageUrl", "Банер новини", "news", true),
      f("titleUk", "Заголовок", "text", true),
      f("titleEn", "Заголовок EN"),
      f("publicationDate", "Дата публікації", "date"),
      {
        key: "category",
        required: true,
        label: "Тематика",
        options: ["amaterasu", "dota2", "cs2"],
        optionLabels: { amaterasu: "Загальні новини", dota2: "Dota 2", cs2: "Counter Strike 2" },
        defaultValue: "amaterasu",
      },
      { ...f("excerptUk", "Короткий опис", "textarea"), maxLength: 220 },
      f("bodyUk", "Опис новини", "textarea", true),
      f("bodyEn", "Опис новини EN", "textarea"),
      { ...f("sourceUrl", "Посилання на джерело", "url"), maxLength: 4096 },
      { ...f("sourceName", "Назва джерела"), maxLength: 200 },
    ],
  },
  sponsors: {
    label: "Партнери",
    fields: [
      f("name", "Назва партнера", "text", true),
      {
        key: "status",
        label: "Статус",
        required: true,
        options: ["general", "official", "technical", "information", "media"],
        optionLabels: {
          general: "Генеральний партнер",
          official: "Офіційний партнер",
          technical: "Технічний партнер",
          information: "Інформаційний партнер",
          media: "Медіа партнер",
        },
        defaultValue: "official",
      },
      photo("imageUrl", "Банер", "partner", true),
      // Retain existing header assets when a legacy partner is edited.
      photo("sliderImageUrl", "Слайдер", "slider"),
      f("url", "Посилання", "url", true),
      f("descriptionUk", "Опис", "textarea", true),
      f("descriptionEn", "Про партнера EN", "textarea"),
      { key: "header", label: "Загальнодоступно: слайдер", type: "checkbox", defaultValue: false },
      {
        key: "partnerPage",
        label: "Загальнодоступно",
        type: "checkbox",
        defaultValue: true,
      },
    ],
  },
  team: {
    label: "Команда",
    fields: [
      f("firstName", "Ім’я", "text", true),
      f("nickname", "Нікнейм"),
      f("lastName", "Прізвище", "text", true),
      f("roleUk", "Посада UA", "text", true),
      f("roleEn", "Посада EN"),
      photo("imageUrl", "Фотографія", "portrait"),
      f("bioUk", "Біографія", "textarea"),
      f("bioEn", "Біографія EN", "textarea"),
    ],
  },
  events: {
    label: "Події",
    fields: [
      f("name", "Назва події", "text", true),
      {
        key: "eventType",
        label: "Тип події",
        required: true,
        options: ["tournament", "pubstomp"],
        optionLabels: { tournament: "Турнір", pubstomp: "Пабстомп" },
        defaultValue: "tournament",
      },
      {
        key: "discipline",
        required: true,
        label: "Дисципліна",
        options: ["dota2", "cs2"],
        optionLabels: { dota2: "Dota 2", cs2: "Counter-Strike 2" },
        defaultValue: "dota2",
      },
      {
        key: "tournamentFormat",
        required: true,
        label: "Формат турніру",
        options: ["Online", "Offline"],
        defaultValue: "Online",
      },
      {
        key: "bracketFormat",
        required: true,
        label: "Формат сітки",
        options: ["single", "double", "round-robin", "swiss"],
        optionLabels: {
          single: "Вибування після однієї поразки",
          double: "Вибування після двох поразок",
          "round-robin": "Кругова система",
          swiss: "Швейцарська система",
        },
        defaultValue: "single",
      },
      {
        key: "registrationMode",
        required: true,
        label: "Формат реєстрації",
        options: ["both", "solo", "team"],
        optionLabels: { both: "Соло та команди", solo: "Лише соло", team: "Лише команди" },
        defaultValue: "both",
      },
      {
        key: "participantCount",
        label: "Кількість учасників",
        options: ["4", "8", "12", "16", "32", "64"],
        defaultValue: "16",
        required: true,
      },
      f("location", "Локація", "text", true),
      { ...f("tournamentName", "Турнір", "text", true), maxLength: 200 },
      photo("tournamentLogoUrl", "Логотип турніру", "logo"),
      {
        key: "status",
        required: true,
        label: "Статус",
        options: ["upcoming", "registration", "live", "finished"],
        optionLabels: {
          upcoming: "Майбутня подія",
          registration: "Реєстрація триває",
          live: "В процесі",
          finished: "Завершена подія",
        },
      },
      {
        key: "currency",
        required: true,
        label: "\u0412\u0430\u043b\u044e\u0442\u0430",
        options: ["USD", "UAH", "EUR"],
        defaultValue: "USD",
      },
      f("statusManual", "Ручний статус", "checkbox"),
      f("prize", "Призовий фонд", "text", true),
      {
        key: "dateMode",
        required: true,
        label: "Дата події",
        options: ["scheduled", "soon"],
        optionLabels: { scheduled: "Конкретна дата", soon: "Незабаром" },
        defaultValue: "scheduled",
      },
      f("startDate", "Дата початку", "date", true),
      f("startTime", "Час початку", "time", true),
      f("endDate", "Дата завершення", "date", true),
      f("endTime", "Час завершення", "time", true),
      {
        key: "currentStage",
        label: "Поточний етап",
        options: eventStages.map((stage) => stage.key),
        optionLabels: Object.fromEntries(eventStages.map((stage) => [stage.key, stage.uk])),
        defaultValue: "announcement",
      },
      ...eventStages.map((stage) => f(stage.dateKey, stage.uk, "date")),
      ...eventStages.map((stage) => f(stage.timeKey, `${stage.uk} — Час`, "time")),
      f("descriptionUk", "Опис", "textarea", true),
      photo("bannerUrl", "Банер", "banner", true),
      f("winnersJson", "Переможці турніру"),
    ],
  },
  pantheon: {
    label: "Пантеон",
    fields: [
      f("name", "Назва команди UA", "text", true),
      f("nameEn", "Назва команди EN"),
      f("tournamentUk", "Назва турніру UA", "text", true),
      f("tournamentEn", "Назва турніру EN"),
      photo("imageUrl", "Логотип команди", "logo"),
      {
        key: "rosterJson",
        label: "Учасники команди",
        type: "roster",
        required: true,
        defaultValue: "[]",
      },
      photo("groupPhotoUrl", "Спільне фото переможців", "group"),
    ],
  },
  settings: {
    label: "Соцмережі",
    fields: [
      f("name", "Назва соцмережі", "text", true),
      photo("imageUrl", "Логотип соцмережі", "social"),
      f("url", "Посилання", "url", true),
    ],
  },
};
export type ContentRecord = {
  id: number;
  kind: string;
  data: Record<string, string | number | boolean>;
  visible: boolean;
  sortOrder: number;
  updatedAt: string;
};
export function canManageContent(user: { email: string; role: string }, owner: boolean) {
  return owner || user.role === "admin" || user.role === "editor";
}
export function eventFieldAvailable(key: string, data: Record<string, unknown>) {
  const pubstomp = data.eventType === "pubstomp" || data.eventType === "event";
  if (key === "winnersJson") return !pubstomp;
  if (["stagePlayoffsDate", "stagePlayoffsTime", "stageFinalDate", "stageFinalTime"].includes(key))
    return !pubstomp;
  if (["stageMainDate", "stageMainTime"].includes(key)) return pubstomp;
  if (["location", "tournamentName", "tournamentLogoUrl"].includes(key)) return pubstomp;
  return (
    !pubstomp ||
    ![
      "prize",
      "currency",
      "tournamentFormat",
      "bracketFormat",
      "registrationMode",
      "participantCount",
      "gameLogoUrl",
    ].includes(key)
  );
}
export function safeUrl(value: string) {
  return (
    !value ||
    /^\/(?!\/)[^\\]*$/.test(value) ||
    (() => {
      try {
        return ["http:", "https:", "mailto:"].includes(new URL(value).protocol);
      } catch {
        return false;
      }
    })()
  );
}
