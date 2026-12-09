import { createHmac, randomUUID } from "node:crypto";
import { getDb } from "../../db";
import { securityEvents } from "../../db/schema";

export type SecurityEvent =
  | "authorization_denied"
  | "origin_rejected"
  | "mfa_required"
  | "logout"
  | "login_success"
  | "login_failed"
  | "rate_limited"
  | "password_reset"
  | "account_deleted"
  | "mfa_success"
  | "mfa_failed"
  | "mfa_enrolled"
  | "sessions_revoked";
const recentDenials = new Map<string, number>();
export async function logSecurityEvent(
  event: SecurityEvent,
  identity = "",
  context: { route?: string; status?: number } = {},
) {
  const secret = process.env.AUTH_SECRET;
  const subject = secret
    ? createHmac("sha256", secret).update(identity.trim().toLowerCase()).digest("hex")
    : "unavailable";
  if (["authorization_denied", "origin_rejected", "mfa_required"].includes(event)) {
    const key = `${event}:${subject}:${context.route || ""}`;
    const now = Date.now();
    if ((recentDenials.get(key) || 0) > now - 10000) return;
    if (recentDenials.size >= 1024) recentDenials.delete(recentDenials.keys().next().value!);
    recentDenials.set(key, now);
  }
  // Structured container logs can be collected by the operator without exposing credentials.
  console.info(
    JSON.stringify({
      type: "security",
      event,
      subject,
      correlationId: randomUUID(),
      route: context.route?.replace(/[^a-zA-Z0-9/_.\[\]-]/g, "").slice(0, 160),
      status: context.status,
      at: new Date().toISOString(),
    }),
  );
  try {
    await getDb().insert(securityEvents).values({ event, subject });
  } catch {
    console.error("Security event persistence unavailable.");
  }
}

export async function securityDeniedResponse(
  body: unknown,
  init: ResponseInit,
  route: string,
  origin = false,
) {
  let identity = "";
  try {
    identity =
      (await (await import("./auth")).getCurrentUser({ allowPendingMfa: true }))?.email || "";
  } catch {
    /* Denials must still succeed when auth storage is unavailable. */
  }
  await logSecurityEvent(origin ? "origin_rejected" : "authorization_denied", identity, {
    route,
    status: init.status,
  });
  return Response.json(body, init);
}
