import { auditRetentionDays } from "../../../scripts/audit-retention-policy.mjs";
// Retention mutations run only in the dedicated maintenance worker.
export async function pruneAuditLogs() {
  return auditRetentionDays();
}
