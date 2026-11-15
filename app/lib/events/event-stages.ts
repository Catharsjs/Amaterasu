export const eventStages = [
  { key: "announcement", dateKey: "stageAnnouncementDate", uk: "Анонс", en: "Announcement" },
  {
    key: "registration",
    dateKey: "stageRegistrationDate",
    uk: "Початок реєстрації",
    en: "Registration opens",
  },
  {
    key: "registration-closed",
    dateKey: "stageRegistrationCloseDate",
    uk: "Закриття реєстрації",
    en: "Registration closes",
  },
  {
    key: "playoffs",
    dateKey: "stagePlayoffsDate",
    uk: "Плей-офф",
    en: "Playoffs",
  },
  {
    key: "grand-final",
    dateKey: "stageFinalDate",
    uk: "Гранд фінал",
    en: "Grand final",
  },
] as const;

export type EventStageKey = (typeof eventStages)[number]["key"];

export function currentEventStage(data: Record<string, unknown>): EventStageKey {
  const explicit = eventStages.find((stage) => stage.key === data.currentStage);
  if (explicit) return explicit.key;
  return data.status === "finished"
    ? "grand-final"
    : data.status === "live"
      ? "playoffs"
      : data.status === "registration"
        ? "registration"
        : "announcement";
}

export function eventStageDate(data: Record<string, unknown>, stage: (typeof eventStages)[number]) {
  if (Object.hasOwn(data, stage.dateKey)) return String(data[stage.dateKey] || "");
  // Existing events retain their schedule until dedicated stage dates are saved.
  if (data.dateMode === "soon") return "";
  if (stage.key === "playoffs") return String(data.startDate || "");
  if (stage.key === "grand-final") return String(data.endDate || "");
  return "";
}
