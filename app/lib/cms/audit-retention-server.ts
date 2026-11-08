import { lt } from "drizzle-orm";
import { getDb } from "../../../db";
import { adminAuditLogs } from "../../../db/schema";
import { auditRetentionDays, auditCutoff } from "../../../scripts/audit-retention-policy.mjs";
export async function pruneAuditLogs(db = getDb(), now = new Date()) {
  const days = auditRetentionDays();
  await db.delete(adminAuditLogs).where(lt(adminAuditLogs.createdAt, auditCutoff(days, now)));
  return days;
}
