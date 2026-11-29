import { createHmac } from "node:crypto";
import { getDb } from "../../db";
import { securityEvents } from "../../db/schema";

export type SecurityEvent =
  | "login_success"
  | "login_failed"
  | "rate_limited"
  | "password_reset"
  | "account_deleted"
  | "mfa_success"
  | "mfa_failed"
  | "mfa_enrolled"
  | "sessions_revoked";
export async function logSecurityEvent(event: SecurityEvent, identity = "") {
  const secret = process.env.AUTH_SECRET;
  const subject = secret
    ? createHmac("sha256", secret).update(identity.trim().toLowerCase()).digest("hex")
    : "unavailable";
  // Structured container logs can be collected by the operator without exposing credentials.
  console.info(JSON.stringify({ type: "security", event, subject, at: new Date().toISOString() }));
  try {
    await getDb().insert(securityEvents).values({ event, subject });
  } catch {
    console.error("Security event persistence unavailable.");
  }
}
