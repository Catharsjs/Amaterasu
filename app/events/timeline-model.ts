import type { ContentRecord } from "../lib/cms/config";
import { eventStartTime } from "../lib/events/registration-model";
import { withStageSchedule } from "../lib/events/event-stages";

export function chronologicalEvents(records: ContentRecord[]) {
  const rows = records
    .filter((row) => row.kind === "events" && row.visible)
    .map((row) => ({ ...row, data: withStageSchedule(row.data) }))
    .map((row) => ({
      row,
      start: eventStartTime({ ...row.data, startTime: row.data.startTime || "00:00" }),
    }))
    .sort(
      (a, b) =>
        (b.start ?? Infinity) - (a.start ?? Infinity) || Math.abs(b.row.id) - Math.abs(a.row.id),
    );
  const groups: { key: string; year: string | null; records: ContentRecord[] }[] = [];
  for (const { row, start } of rows) {
    const year = start === null ? null : String(row.data.startDate).slice(0, 4);
    const key = year || "soon";
    const previous = groups.at(-1);
    if (previous?.key === key) previous.records.push(row);
    else groups.push({ key, year, records: [row] });
  }
  return {
    entries: rows.reduce<{ records: ContentRecord[]; date: string | null; index: number }[]>(
      (entries, { row, start }, index) => {
        const date = start === null ? null : String(row.data.startDate);
        const previous = entries.at(-1);
        if (date && previous?.date === date && previous.records.length === 1) {
          previous.records.push(row);
        } else {
          entries.push({ records: [row], date, index });
        }
        return entries;
      },
      [],
    ),
    groups,
    scheduled: rows.filter((entry) => entry.start !== null).map((entry) => entry.row),
    undated: rows.filter((entry) => entry.start === null).map((entry) => entry.row),
  };
}
