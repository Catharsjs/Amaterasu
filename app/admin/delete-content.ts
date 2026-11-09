import type { ContentRecord } from "../lib/cms/config";
import { appendPreviewAudit, auditTargetName } from "../lib/cms/audit";
import { sliderLayoutKind } from "../lib/cms/partner-slider-layout";
import { persistDraftWorkspace, type DraftWorkspace } from "./draft-session";

export async function deleteContentRecord(
  record: ContentRecord,
  preview: boolean,
  workspace: DraftWorkspace,
): Promise<DraftWorkspace | undefined> {
  const drafts = Object.fromEntries(
    Object.entries(workspace.drafts).filter(
      ([key, row]) =>
        !(row.kind === record.kind && row.id === record.id) &&
        !(record.kind === sliderLayoutKind && key === "partner-slider:new"),
    ),
  );
  const next = {
    ...workspace,
    drafts,
    active: Object.fromEntries(Object.entries(workspace.active).filter(([, key]) => key in drafts)),
    savedRecords: (workspace.savedRecords || []).filter(
      (row) => row.kind !== record.kind || row.id !== record.id,
    ),
  };
  if (preview) {
    await persistDraftWorkspace(next);
    appendPreviewAudit({
      action: "delete",
      targetKind: record.kind === sliderLayoutKind ? "advertising" : record.kind,
      targetId: record.id,
      targetName: auditTargetName(record.kind, record.data),
    });
    return next;
  }
  const response = await fetch(
    record.kind === sliderLayoutKind ? "/api/admin/partner-slider" : "/api/admin/content",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: record.kind, id: record.id }),
    },
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Не вдалося видалити запис.");
  return next;
}
