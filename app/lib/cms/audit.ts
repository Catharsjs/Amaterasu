export type AuditAction = "create" | "update" | "delete" | "role_change" | "user_delete";
export type AuditEntry = {
  id: number;
  actorId: number | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: AuditAction;
  targetKind: string;
  targetId: number;
  targetName: string;
  details: Record<string, string>;
  createdAt: string;
};
export function auditTargetName(kind: string, data: Record<string, unknown>) {
  const name =
    kind === "team"
      ? [data.firstName, data.nickname ? `"${data.nickname}"` : "", data.lastName]
          .filter(Boolean)
          .join(" ")
      : kind === "news"
        ? data.titleUk || kind
        : data.name || data.email || kind;
  return String(name).slice(0, 250);
}
const previewKey = "amaterasu-preview-audit-v1";
export function readPreviewAudit(): AuditEntry[] {
  try {
    const rows = JSON.parse(sessionStorage.getItem(previewKey) || "[]");
    if (!Array.isArray(rows)) return [];
    const cutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
    const retained = rows.filter((row) => row && new Date(row.createdAt).getTime() >= cutoff);
    if (retained.length !== rows.length)
      sessionStorage.setItem(previewKey, JSON.stringify(retained));
    return retained;
  } catch {
    return [];
  }
}
export function appendPreviewAudit(
  entry: Pick<AuditEntry, "action" | "targetKind" | "targetId" | "targetName"> & {
    details?: Record<string, string>;
  },
) {
  // Preview history is local and never submitted as evidence of a real administrator action.
  try {
    const rows = readPreviewAudit();
    rows.unshift({
      ...entry,
      details: entry.details || {},
      id: Math.max(0, ...rows.map((row) => row.id)) + 1,
      actorId: null,
      actorName: "GOD MODE (preview)",
      actorEmail: "",
      actorRole: "owner",
      createdAt: new Date().toISOString(),
    });
    sessionStorage.setItem(previewKey, JSON.stringify(rows));
    window.dispatchEvent(new Event("amaterasu-audit"));
  } catch {}
}
