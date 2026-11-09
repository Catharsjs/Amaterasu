// Collection definitions drive both editor fields and content validation.
export type Field = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "checkbox" | "url" | "date" | "time" | "image" | "roster";
  required?: boolean;
  options?: string[];
  optionLabels?: Record<string, string>;
  defaultValue?: string | number | boolean;
  imagePreset?: "news" | "portrait" | "logo" | "partner" | "slider" | "banner" | "social";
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
      f("bodyUk", "Опис новини", "textarea", true),
      f("bodyEn", "Опис новини EN", "textarea"),
    ],
  },
  sponsors: {
    label: "Партнери",
    fields: [
      f("name", "Назва партнера", "text", true),
      {
        key: "status",
        label: "Статус",
        options: ["general", "official", "technical", "information"],
        optionLabels: {
          general: "Генеральний партнер",
          official: "Офіційний партнер",
          technical: "Технічний партнер",
          information: "Інформаційний партнер",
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
        label: "Загальнодоступно: банер",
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
      f("bioUk", "Біографія UA", "textarea"),
      f("bioEn", "Біографія EN", "textarea"),
    ],
  },
  events: {
    label: "Події",
    fields: [
      f("name", "Назва події UA", "text", true),
      f("nameEn", "Назва події EN"),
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
        label: "\u0412\u0430\u043b\u044e\u0442\u0430",
        options: ["USD", "UAH", "EUR"],
        defaultValue: "USD",
      },
      f("prize", "Призовий фонд (для турнірів)"),
      f("startDate", "Дата початку", "date", true),
      f("startTime", "Час початку", "time", true),
      f("endDate", "Дата завершення", "date", true),
      f("endTime", "Час завершення", "time", true),
      f("descriptionUk", "Опис", "textarea", true),
      f("descriptionEn", "Опис події EN", "textarea"),
      photo("bannerUrl", "Банер", "banner"),
      photo("gameLogoUrl", "Логотип гри (для турнірів)", "logo"),
    ],
  },
  pantheon: {
    label: "Пантеон",
    fields: [
      f("name", "Назва команди UA", "text", true),
      f("nameEn", "Назва команди EN"),
      f("tournamentUk", "Назва турніру UA", "text", true),
      f("tournamentEn", "Назва турніру EN"),
      f("titleUk", "Титул UA", "text", true),
      f("titleEn", "Титул EN"),
      photo("imageUrl", "Логотип команди", "logo", true),
      {
        key: "rosterJson",
        label: "Учасники команди",
        type: "roster",
        required: true,
        defaultValue: "[]",
      },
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
