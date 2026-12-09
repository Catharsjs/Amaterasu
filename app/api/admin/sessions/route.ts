import { eq, and, gt } from "drizzle-orm";
import { getDb } from "../../../../db";
import { sessions, users } from "../../../../db/schema";
import { getCurrentUser, requireAdminSecurity } from "../../../lib/auth";
import { effectiveRole, isOwner } from "../../../lib/access";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { prepareAuthRequest, consume } from "../../../lib/auth-request";
import { verifyPassword } from "../../../lib/password";
import { decryptMfaSecret, matchingTotpCounter } from "../../../lib/mfa";
import { logSecurityEvent, securityDeniedResponse } from "../../../lib/security-log";
export async function POST(request: Request) {
  const denied = await requireAdminSecurity();
  if (denied) return denied;
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse({}, { status: 403 }, "/api/admin/sessions", true);
  try {
    const actor = (await getCurrentUser())!;
    if (!["owner", "admin"].includes(effectiveRole(actor.email, actor.role)))
      return await securityDeniedResponse({}, { status: 403 }, "/api/admin/sessions");
    const body = await prepareAuthRequest(request, "mfa");
    if (body instanceof Response) return body;
    const blocked = await consume("mfa", "email", String(actor.id));
    if (blocked) return blocked;
    const result = await getDb().transaction(async (tx) => {
      const [account] = await tx.select().from(users).where(eq(users.id, actor.id)).for("update");
      const [active] = await tx
        .select()
        .from(sessions)
        .where(and(eq(sessions.id, actor.sessionId!), gt(sessions.expiresAt, new Date())));
      if (
        !active?.mfaVerifiedAt ||
        !account ||
        !["owner", "admin"].includes(effectiveRole(account.email, account.role)) ||
        !account.mfaSecret ||
        typeof body.password !== "string" ||
        !(await verifyPassword(body.password, account.passwordHash))
      )
        return false;
      const counter = matchingTotpCounter(
        decryptMfaSecret(account.mfaSecret, actor.id),
        String(body.code || ""),
        account.mfaCounter,
      );
      if (counter === null) return false;
      const [target] = await tx
        .select()
        .from(users)
        .where(eq(users.publicId, String(body.userId || "")));
      if (!target || (isOwner(target.email) && !isOwner(actor.email))) return false;
      await tx.update(users).set({ mfaCounter: counter }).where(eq(users.id, actor.id));
      await tx.delete(sessions).where(eq(sessions.userId, target.id));
      // Audit row is part of the revocation transaction. No raw identity is logged.
      const { securityEvents } = await import("../../../../db/schema");
      const { createHmac } = await import("node:crypto");
      await tx.insert(securityEvents).values({
        event: "admin_sessions_revoked",
        subject: createHmac("sha256", process.env.AUTH_SECRET!)
          .update(`${actor.id}:${target.id}`)
          .digest("hex"),
      });
      return true;
    });
    await logSecurityEvent(result ? "sessions_revoked" : "authorization_denied", actor.email);
    return Response.json(
      { ok: result },
      { status: result ? 200 : 403, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return new Response(null, { status: 503 });
  }
}
