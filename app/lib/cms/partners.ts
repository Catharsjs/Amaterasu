import type { ContentRecord } from "./config";

export function publishedPartners(records: ContentRecord[]) {
  return records
    .filter((row) => row.kind === "sponsors" && row.visible && row.data.partnerPage !== false)
    .sort((a, b) => a.sortOrder - b.sortOrder || Math.abs(a.id) - Math.abs(b.id));
}
