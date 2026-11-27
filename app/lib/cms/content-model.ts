import { collections, safeUrl, eventFieldAvailable, type ContentRecord } from "./config";
import {
  eventStageDate,
  eventStageTime,
  eventStagesFor,
  hasStageSchedule,
  withStageSchedule,
} from "../events/event-stages";
import { newsDocumentIssues } from "./news-blocks";
import { achievementRosterIssues } from "./achievement-roster";
import { readEventWinners, eventWinnerData } from "./event-winners";
import { socialSvgSource } from "./social-svg";
import { profileLimits, namePattern, normalizeName } from "../auth-validation";

export type ContentData = ContentRecord["data"];
export function imageSource(value: string) {
  return /^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(value) ||
    (/^(https?:\/\/|\/(?!\/))/.test(value) && safeUrl(value))
    ? value
    : "";
}
export type Member = {
  id: string;
  firstName: string;
  nickname: string;
  lastName: string;
  roleUk: string;
  roleEn: string;
  imageUrl: string;
  bioUk: string;
  bioEn: string;
};
export const memberFields = [
  "firstName",
  "nickname",
  "lastName",
  "roleUk",
  "roleEn",
  "imageUrl",
  "bioUk",
  "bioEn",
] as const;
export function memberName(data: Partial<Member> & { name?: string }) {
  return (
    [data.firstName, data.nickname ? `"${data.nickname}"` : "", data.lastName]
      .filter(Boolean)
      .join(" ") ||
    data.name ||
    ""
  );
}
export function memberInitials(data: Partial<Member> & { name?: string }) {
  return (
    data.firstName && data.lastName
      ? data.firstName[0] + data.lastName[0]
      : memberName(data)
          .split(/\s+/)
          .map((part) => part[0])
          .slice(0, 2)
          .join("")
  ).toUpperCase();
}
export function localized(data: ContentData, key: string, lang: string) {
  return String(
    lang === "en" ? data[key + "En"] || data[key + "Uk"] || "" : data[key + "Uk"] || "",
  );
}
export function readRoster(value: unknown): Member[] {
  try {
    const parsed = JSON.parse(typeof value === "string" ? value : "[]");
    return Array.isArray(parsed)
      ? parsed.filter((row) => row && typeof row === "object" && typeof row.id === "string")
      : [];
  } catch {
    return [];
  }
}
export function validateRoster(value: unknown, allowPreviewImages = false): string {
  if (typeof value !== "string" || value.length > (allowPreviewImages ? 100000000 : 200000))
    throw new Error("Некоректний склад команди.");
  let rows: unknown;
  try {
    rows = JSON.parse(value);
  } catch {
    throw new Error("Некоректний склад команди.");
  }
  if (!Array.isArray(rows) || rows.length > 30)
    throw new Error("У складі може бути до 30 учасників.");
  const ids = new Set<string>();
  const result = rows.map((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      typeof row.id !== "string" ||
      !/^[a-zA-Z0-9-]{1,80}$/.test(row.id) ||
      ids.has(row.id)
    )
      throw new Error("Некоректний учасник команди.");
    ids.add(row.id);
    const member = { id: row.id } as Member;
    for (const key of memberFields) {
      const text = row[key] ?? "";
      if (
        typeof text !== "string" ||
        text.length >
          (key.startsWith("bio")
            ? 10000
            : key === "imageUrl"
              ? allowPreviewImages
                ? 7000000
                : 2000
              : profileLimits[key as keyof typeof profileLimits] || 200)
      )
        throw new Error("Некоректні дані учасника.");
      member[key] = key === "firstName" || key === "lastName" ? normalizeName(text) : text.trim();
    }
    if (!member.firstName || !member.lastName || !member.roleUk)
      throw new Error("Вкажіть ім’я, прізвище та посаду кожного учасника.");
    if (!namePattern.test(member.firstName) || !namePattern.test(member.lastName))
      throw new Error("Перевірте ім’я та прізвище учасника.");
    if (member.imageUrl && !imageSource(member.imageUrl))
      throw new Error("Некоректне посилання на фотографію.");
    if (!allowPreviewImages && !safeUrl(member.imageUrl))
      throw new Error("Некоректне посилання на фотографію.");
    return member;
  });
  return JSON.stringify(result);
}
export function recordIssues(
  record: ContentRecord,
  allowPreviewImages = false,
  fieldKey?: string,
): string[] {
  const issues: string[] = [];
  const eventStages = eventStagesFor(record.data);
  if (record.kind === "events") record = { ...record, data: withStageSchedule(record.data) };
  if (record.kind === "events" && record.data.dateMode === "scheduled")
    for (const stage of eventStages)
      if (
        (!fieldKey || ["dateMode", "currentStage", stage.dateKey].includes(fieldKey)) &&
        !eventStageDate(record.data, stage).trim()
      )
        issues.push(`Заповніть: ${stage.uk}`);
  if (
    record.kind === "events" &&
    record.data.status === "finished" &&
    record.data.dateMode === "soon" &&
    (!fieldKey || ["status", "dateMode"].includes(fieldKey))
  )
    issues.push("Щоб завершити подію, виберіть конкретну дату початку замість «Незабаром».");
  for (const field of collections[record.kind]?.fields || []) {
    if (
      record.kind === "events" &&
      hasStageSchedule(record.data) &&
      ["startDate", "startTime", "endDate", "endTime"].includes(field.key)
    )
      continue;
    if (record.kind === "events" && !eventFieldAvailable(field.key, record.data)) continue;
    if (fieldKey && field.key !== fieldKey) continue;
    if (
      record.kind === "events" &&
      record.data.dateMode === "soon" &&
      ["startDate", "startTime", "endDate", "endTime"].includes(field.key)
    )
      continue;
    const value = record.data[field.key];
    if (record.kind === "events" && field.key === "winnersJson" && value) {
      const winners = readEventWinners(value);
      if (!winners) issues.push("Некоректні дані переможців турніру.");
      else if (winners.visible)
        issues.push(
          ...recordIssues(
            { ...record, kind: "pantheon", data: eventWinnerData(record)! },
            allowPreviewImages,
          ),
        );
    }
    if (field.maxLength && String(value || "").length > field.maxLength)
      issues.push(`${field.label}: максимум ${field.maxLength} символів.`);
    if (record.kind === "news" && field.key.startsWith("body"))
      issues.push(...newsDocumentIssues(String(value || ""), allowPreviewImages));
    if (
      record.kind === "events" &&
      ["teamSize", "maxParticipants"].includes(field.key) &&
      value !== undefined &&
      (!Number.isInteger(value) ||
        Number(value) < 1 ||
        Number(value) > (field.key === "teamSize" ? 10 : 10000))
    )
      issues.push(
        field.key === "teamSize"
          ? "У команді може бути від 1 до 10 гравців."
          : "Ліміт учасників: від 1 до 10000.",
      );
    if (
      record.kind === "events" &&
      field.key === "maxParticipants" &&
      Number(value) < Number(record.data.teamSize || 5)
    )
      issues.push("Ліміт учасників не може бути меншим за склад команди.");
    if (
      record.kind === "events" &&
      field.key.startsWith("roadmap") &&
      String(value || "")
        .split(/\r?\n/)
        .filter((line) => line.trim()).length > 8
    )
      issues.push("У roadmap може бути до 8 етапів.");
    const maxLength = profileLimits[field.key as keyof typeof profileLimits];
    if (maxLength && String(value || "").length > maxLength)
      issues.push(`${field.label}: максимум ${maxLength} символів.`);
    if (
      ["firstName", "lastName"].includes(field.key) &&
      value &&
      !namePattern.test(normalizeName(value))
    )
      issues.push(`Перевірте: ${field.label}`);
    if (field.type === "roster") {
      if (record.kind === "pantheon") {
        const missing = achievementRosterIssues(value, allowPreviewImages);
        if (missing.length) {
          issues.push(...missing);
          continue;
        }
      }
      try {
        const roster = readRoster(validateRoster(value, allowPreviewImages));
        if (field.required && !roster.length)
          issues.push("Додайте хоча б одного учасника команди.");
      } catch (error) {
        issues.push(error instanceof Error ? error.message : "Перевірте склад команди.");
      }
      continue;
    }
    if (field.required && !String(value ?? "").trim()) {
      issues.push(`Заповніть: ${field.label}`);
      continue;
    }
    if (
      record.kind === "settings" &&
      field.type === "image" &&
      value &&
      !socialSvgSource(String(value), allowPreviewImages)
    ) {
      issues.push(
        "Логотип соцмережі має бути у форматі SVG. Посилання повинне вести на файл .svg.",
      );
      continue;
    }
    if (
      field.type === "image" &&
      value &&
      (!imageSource(String(value)) || (!allowPreviewImages && !safeUrl(String(value))))
    )
      issues.push(`Оберіть коректне зображення: ${field.label}`);
    if (field.type === "url" && value && !safeUrl(String(value)))
      issues.push(`Перевірте посилання: ${field.label}`);
    if (field.options && value && !field.options.includes(String(value)))
      issues.push(`Оберіть значення: ${field.label}`);
    if (field.type === "date" && value && !validDate(String(value)))
      issues.push(`Некоректна дата: ${field.label}`);
    if (field.type === "time" && value && !validTime(String(value)))
      issues.push(`Некоректний час: ${field.label}`);
  }
  if (
    record.kind === "events" &&
    (!fieldKey ||
      fieldKey === "currentStage" ||
      eventStages.some((stage) => stage.dateKey === fieldKey || stage.timeKey === fieldKey))
  ) {
    const dates = eventStages
      .map((stage) => String(record.data[stage.dateKey] || ""))
      .filter(validDate);
    if (dates.some((date, index) => index > 0 && date < dates[index - 1]))
      issues.push("Дати етапів мають іти в хронологічному порядку.");
    const timedStages = eventStages
      .map((stage) => ({
        date: eventStageDate(record.data, stage),
        time: eventStageTime(record.data, stage),
      }))
      .filter((stage) => validDate(stage.date) && validTime(stage.time));
    if (
      timedStages.some(
        (stage, index) =>
          index > 0 &&
          stage.date === timedStages[index - 1].date &&
          stage.time < timedStages[index - 1].time,
      )
    )
      issues.push("Час етапів у межах одного дня має іти в хронологічному порядку.");
  }
  if (
    record.kind === "events" &&
    (!fieldKey ||
      [
        "dateMode",
        "startDate",
        "startTime",
        "endDate",
        "endTime",
        ...eventStages.flatMap((stage) => [stage.dateKey, stage.timeKey]),
      ].includes(fieldKey)) &&
    (hasStageSchedule(record.data) ||
      ["startDate", "startTime", "endDate", "endTime"].every((key) => record.data[key]))
  ) {
    try {
      validateEventDates(record.data);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Перевірте дати події.";
      if (!issues.includes(message)) issues.push(message);
    }
  }
  return issues;
}
export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function newsPublicationDay(value: string | Date | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function newsPublicationTimestamp(
  value: unknown,
  previous: Date | null | undefined,
  visible: boolean,
  now = new Date(),
): Date | null {
  // Older clients omit the new field; preserve their existing publication date.
  if (value === undefined) return previous ?? (visible ? now : null);
  if (value === "") return visible || previous ? now : null;
  if (typeof value !== "string" || !validDate(value))
    throw new Error("Некоректна дата: Дата публікації");
  // Keep the exact original time when only other news settings are edited.
  if (previous && newsPublicationDay(previous) === value) return previous;
  return new Date(`${value}T00:00:00.000Z`);
}
export function validTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
export function eventDateRange(now = new Date()) {
  const currentYear = Number(
    new Intl.DateTimeFormat("en", { timeZone: "Europe/Kyiv", year: "numeric" }).format(now),
  );
  return { min: "2020-01-01", max: `${currentYear + 1}-12-31` };
}
export function validateEventDates(data: ContentData, now = new Date()) {
  const staged = hasStageSchedule(data);
  data = withStageSchedule(data);
  if (data.dateMode === "soon" && data.status === "finished")
    throw new Error("Щоб завершити подію, виберіть конкретну дату початку замість «Незабаром».");
  if (data.dateMode === "soon") return;
  if (data.dateMode === "scheduled")
    for (const stage of eventStagesFor(data))
      if (!eventStageDate(data, stage).trim()) throw new Error(`Заповніть: ${stage.uk}`);
  if (staged && !data.startDate) throw new Error("Вкажіть дату хоча б одного етапу.");
  for (const key of ["startDate", "endDate"])
    if (!validDate(String(data[key] ?? ""))) throw new Error("Оберіть коректні дати події.");
  const range = eventDateRange(now);
  if (
    ["startDate", "endDate"].some(
      (key) => String(data[key]) < range.min || String(data[key]) > range.max,
    )
  )
    throw new Error(
      `Дата початку та дата завершення мають бути в діапазоні від 01.01.2020 до 31.12.${range.max.slice(0, 4)}.`,
    );
  for (const key of ["startTime", "endTime"])
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(data[key] ?? "")))
      throw new Error("Оберіть коректний час події.");
  if (
    `${data.endDate}T${data.endTime}` < `${data.startDate}T${data.startTime}` ||
    (!staged && `${data.endDate}T${data.endTime}` === `${data.startDate}T${data.startTime}`)
  )
    throw new Error("Завершення події має бути пізніше початку.");
}
export const eventStatuses = {
  uk: {
    upcoming: "Майбутня подія",
    registration: "Реєстрація триває",
    live: "В процесі",
    finished: "Завершена подія",
  },
  en: {
    upcoming: "Upcoming event",
    registration: "Registration open",
    live: "In progress",
    finished: "Finished event",
  },
};
export function eventStatus(data: ContentData, lang: "uk" | "en") {
  return eventStatuses[lang][String(data.status) as keyof typeof eventStatuses.uk] || "";
}
export function eventSchedule(data: ContentData, lang: string) {
  data = withStageSchedule(data);
  if (data.dateMode === "soon") return lang === "uk" ? "Незабаром" : "Coming soon";
  if (!validDate(String(data.startDate ?? ""))) return String(data.date || "");
  return new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
    .formatToParts(new Date(String(data.startDate) + "T00:00:00Z"))
    .filter((part) => ["day", "month", "year"].includes(part.type))
    .map((part) => (part.type === "month" ? `${part.value},` : part.value))
    .join(" ");
}
