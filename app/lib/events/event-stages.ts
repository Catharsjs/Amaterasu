export const eventStages = [
  {
    key: "announcement",
    dateKey: "stageAnnouncementDate",
    timeKey: "stageAnnouncementTime",
    uk: "Анонс",
    en: "Announcement",
  },
  {
    key: "registration",
    dateKey: "stageRegistrationDate",
    timeKey: "stageRegistrationTime",
    uk: "Початок реєстрації",
    en: "Registration opens",
  },
  {
    key: "registration-closed",
    dateKey: "stageRegistrationCloseDate",
    timeKey: "stageRegistrationCloseTime",
    uk: "Закриття реєстрації",
    en: "Registration closes",
  },
  {
    key: "playoffs",
    dateKey: "stagePlayoffsDate",
    timeKey: "stagePlayoffsTime",
    uk: "Плей-офф",
    en: "Playoffs",
  },
  {
    key: "grand-final",
    dateKey: "stageFinalDate",
    timeKey: "stageFinalTime",
    uk: "Гранд фінал",
    en: "Grand final",
  },
] as const;

export const mainEventStage = {
  key: "main-event",
  dateKey: "stageMainDate",
  timeKey: "stageMainTime",
  uk: "Головна подія",
  en: "Main event",
} as const;
export const allEventStages = [...eventStages, mainEventStage] as const;
export type EventStage = (typeof allEventStages)[number];
export type EventStageKey = EventStage["key"];

export function eventStagesFor(data: Record<string, unknown>): readonly EventStage[] {
  return data.eventType === "pubstomp" || data.eventType === "event"
    ? [...eventStages.slice(0, 3), mainEventStage]
    : eventStages;
}

export function currentEventStage(data: Record<string, unknown>): EventStageKey {
  if (data.dateMode === "soon") return "announcement";
  const stages = eventStagesFor(data);
  const pubstomp = stages.at(-1)?.key === "main-event";
  if (pubstomp && ["playoffs", "grand-final"].includes(String(data.currentStage)))
    return "main-event";
  if (!pubstomp && data.currentStage === "main-event") return "playoffs";
  const explicit = stages.find((stage) => stage.key === data.currentStage);
  if (explicit) return explicit.key;
  return data.status === "finished"
    ? pubstomp
      ? "main-event"
      : "grand-final"
    : data.status === "live"
      ? pubstomp
        ? "main-event"
        : "playoffs"
      : data.status === "registration"
        ? "registration"
        : "announcement";
}

export function eventStageDate(data: Record<string, unknown>, stage: EventStage) {
  if (Object.hasOwn(data, stage.dateKey)) return String(data[stage.dateKey] || "");
  // Existing events retain their schedule until dedicated stage dates are saved.
  if (data.dateMode === "soon") return "";
  if (stage.key === "main-event")
    return String(
      data.stagePlayoffsDate || data.startDate || data.stageFinalDate || data.endDate || "",
    );
  if (stage.key === "playoffs") return String(data.startDate || "");
  if (stage.key === "grand-final") return String(data.endDate || "");
  return "";
}

export function eventStageTime(data: Record<string, unknown>, stage: EventStage) {
  if (Object.hasOwn(data, stage.timeKey)) return String(data[stage.timeKey] || "");
  if (data.dateMode === "soon") return "";
  if (stage.key === "main-event") {
    const date = eventStageDate(data, stage);
    if (date === data.stagePlayoffsDate) return eventStageTime(data, eventStages[3]);
    if (date === data.startDate) return String(data.startTime || "");
    if (date === data.stageFinalDate) return eventStageTime(data, eventStages[4]);
    if (date === data.endDate) return String(data.endTime || "");
    return "";
  }
  if (
    stage.key === "playoffs" &&
    (!Object.hasOwn(data, stage.dateKey) || data[stage.dateKey] === data.startDate)
  )
    return String(data.startTime || "");
  if (
    stage.key === "grand-final" &&
    (!Object.hasOwn(data, stage.dateKey) || data[stage.dateKey] === data.endDate)
  )
    return String(data.endTime || "");
  return "";
}

export function hasStageSchedule(data: Record<string, unknown>) {
  return allEventStages.some((stage) => Object.hasOwn(data, stage.dateKey));
}

// Keep the existing calendar/API fields in sync; stage dates are the editor's source of truth.
export function withStageSchedule<T extends Record<string, unknown>>(data: T): T {
  if (!hasStageSchedule(data)) return data;
  const normalized = ["playoffs", "grand-final", "main-event"].includes(String(data.currentStage))
    ? { ...data, currentStage: currentEventStage(data) }
    : data;
  if (data.dateMode === "soon")
    return {
      ...normalized,
      currentStage:
        data.currentStage === undefined ||
        allEventStages.some((stage) => stage.key === data.currentStage)
          ? "announcement"
          : data.currentStage,
      startDate: "",
      startTime: "",
      endDate: "",
      endTime: "",
    };
  const dated = eventStagesFor(data).filter((stage) => eventStageDate(data, stage));
  const start =
    dated.find((stage) => stage.key === "main-event" || stage.key === "playoffs") ||
    dated.find((stage) => stage.key === "grand-final") ||
    dated[0];
  const end = dated.find((stage) => stage.key === "grand-final") || dated.at(-1);
  return {
    ...normalized,
    startDate: start ? eventStageDate(data, start) : "",
    startTime: start ? eventStageTime(data, start) || "00:00" : "",
    endDate: end ? eventStageDate(data, end) : "",
    endTime: end ? eventStageTime(data, end) || "23:59" : "",
  };
}
