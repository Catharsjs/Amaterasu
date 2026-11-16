import type { ContentRecord } from "./config";
import { currentEventStage, withStageSchedule } from "../events/event-stages";
import { achievementRosterIssues } from "./achievement-roster";

export type WinnersDocument = {
  visible: boolean;
  data: ContentRecord["data"];
  legacyId?: number;
};
export function readEventWinners(value: unknown): WinnersDocument | null {
  if (!value) return null;
  try {
    const doc = JSON.parse(String(value));
    if (
      !doc ||
      typeof doc.visible !== "boolean" ||
      !doc.data ||
      Array.isArray(doc.data) ||
      typeof doc.data !== "object"
    )
      return null;
    if (
      Object.values(doc.data).some(
        (value) => !["string", "number", "boolean"].includes(typeof value),
      )
    )
      return null;
    if (doc.legacyId !== undefined && !Number.isSafeInteger(doc.legacyId)) return null;
    return doc;
  } catch {
    return null;
  }
}
export function eventWinnerData(record: ContentRecord): ContentRecord["data"] | null {
  if (record.data.eventType === "pubstomp" || record.data.eventType === "event") return null;
  const doc = readEventWinners(record.data.winnersJson);
  return doc?.visible
    ? {
        ...doc.data,
        tournamentUk: String(record.data.name || ""),
        tournamentEn: String(record.data.nameEn || record.data.name || ""),
      }
    : null;
}

export function withEventStageStatus<T extends Record<string, unknown>>(data: T): T {
  if (data.statusManual === true) return data;
  const pubstomp = data.eventType === "pubstomp" || data.eventType === "event";
  const winners = pubstomp ? null : readEventWinners(data.winnersJson);
  const completed =
    winners?.visible &&
    ["name", "imageUrl"].every((key) => String(winners.data[key] || "").trim()) &&
    achievementRosterIssues(winners.data.rosterJson, true).length === 0;
  const stage = currentEventStage(data);
  const status =
    data.dateMode === "soon"
      ? "upcoming"
      : completed || (pubstomp && data.status === "finished")
        ? "finished"
        : stage === "announcement"
          ? "upcoming"
          : stage === "registration" || stage === "registration-closed"
            ? "registration"
            : "live";
  return { ...data, status };
}
export function pantheonRecords(records: ContentRecord[]): ContentRecord[] {
  const events = records.filter((row) => row.kind === "events" && row.visible);
  const linked = new Set(
    events
      .map((row) => readEventWinners(row.data.winnersJson)?.legacyId)
      .filter((id) => id !== undefined),
  );
  return [
    ...records.filter((row) => row.kind === "pantheon" && row.visible && !linked.has(row.id)),
    ...events.flatMap((row) => {
      const data = eventWinnerData(row);
      return data ? [{ ...row, kind: "pantheon", data: { ...data, eventId: row.id } }] : [];
    }),
  ];
}

export function latestTournamentWinners(records: ContentRecord[]): ContentRecord | undefined {
  const completed = records.filter(
    (row) => row.kind === "events" && row.data.status === "finished",
  );
  const finish = (row: ContentRecord) => {
    const schedule = withStageSchedule(row.data);
    return `${schedule.endDate || ""}T${schedule.endTime || "23:59"}`;
  };
  completed.sort((a, b) => finish(b).localeCompare(finish(a)) || Math.abs(b.id) - Math.abs(a.id));
  return pantheonRecords(completed)[0];
}
