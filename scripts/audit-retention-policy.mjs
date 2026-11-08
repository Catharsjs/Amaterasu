export const DEFAULT_AUDIT_RETENTION_DAYS = 180;
export function auditRetentionDays(value = process.env.AUDIT_RETENTION_DAYS) {
  if (value === undefined || value === "") return DEFAULT_AUDIT_RETENTION_DAYS;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 3650)
    throw new Error("AUDIT_RETENTION_DAYS must be an integer between 1 and 3650.");
  return days;
}
export function auditCutoff(days, now = new Date()) {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}
