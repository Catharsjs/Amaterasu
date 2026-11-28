import { and, eq, ne } from "drizzle-orm";
import { getDb } from "../../../db";
import { sessions, users } from "../../../db/schema";
import { getCurrentUser, hasAdminMfa } from "../../lib/auth";
import { hasValidRequestOrigin } from "../../lib/request-origin";
import { consume, prepareAuthRequest } from "../../lib/auth-request";
import { verifyPassword } from "../../lib/password";
import {
  decryptMfaSecret,
  encryptMfaSecret,
  matchingTotpCounter,
  newMfaSecret,
  newRecoveryCodes,
  recoveryHash,
} from "../../lib/mfa";
import { logSecurityEvent } from "../../lib/security-log";

const headers = { "Cache-Control": "no-store", Vary: "Cookie" };
export async function GET() {
  const user = await getCurrentUser({ allowPendingMfa: true });
  if (!user) return Response.json({ error: "Потрібно увійти." }, { status: 401, headers });
  return Response.json({ enabled: user.mfaEnabled, verified: hasAdminMfa(user) }, { headers });
}
export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const user = await getCurrentUser({ allowPendingMfa: true });
    if (!user?.sessionId)
      return Response.json({ error: "Потрібно увійти." }, { status: 401, headers });
    const body = await prepareAuthRequest(request, "mfa");
    if (body instanceof Response) return body;
    const blocked = await consume("mfa", "email", String(user.id));
    if (blocked) return blocked;
    const result = await getDb().transaction(async (tx) => {
      const [account] = await tx.select().from(users).where(eq(users.id, user.id)).for("update");
      if (
        !account ||
        (body.action !== "verify" &&
          (typeof body.password !== "string" ||
            !(await verifyPassword(body.password, account.passwordHash))))
      )
        return null;
      if (body.action === "setup") {
        if (account.mfaSecret && !hasAdminMfa(user, true)) return null;
        const secret = newMfaSecret();
        await tx
          .update(users)
          .set({
            mfaPendingSecret: encryptMfaSecret(secret, user.id),
            mfaPendingExpires: new Date(Date.now() + 10 * 60000),
          })
          .where(eq(users.id, user.id));
        return {
          secret,
          uri: `otpauth://totp/${encodeURIComponent(`Amaterasu:${user.email}`)}?secret=${secret}&issuer=Amaterasu&algorithm=SHA1&digits=6&period=30`,
        };
      }
      if (!["enroll", "verify", "revoke"].includes(String(body.action))) return null;
      const enrolling = body.action === "enroll";
      const encrypted = enrolling ? account.mfaPendingSecret : account.mfaSecret;
      if (
        !encrypted ||
        (enrolling && (!account.mfaPendingExpires || account.mfaPendingExpires < new Date()))
      )
        return null;
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const counter = matchingTotpCounter(
        decryptMfaSecret(encrypted, user.id),
        code,
        enrolling ? -1 : account.mfaCounter,
      );
      const recovery = !enrolling && account.mfaRecoveryHashes.includes(recoveryHash(code));
      if (counter === null && !recovery) return null;
      const recoveryCodes = enrolling ? newRecoveryCodes() : undefined;
      await tx
        .update(users)
        .set({
          ...(enrolling
            ? {
                mfaSecret: encrypted,
                mfaPendingSecret: null,
                mfaPendingExpires: null,
                mfaRecoveryHashes: recoveryCodes!.map(recoveryHash),
              }
            : {}),
          ...(counter !== null
            ? { mfaCounter: counter }
            : {
                mfaRecoveryHashes: account.mfaRecoveryHashes.filter(
                  (hash) => hash !== recoveryHash(code),
                ),
              }),
        })
        .where(eq(users.id, user.id));
      // Enrollment/recovery and explicit revocation terminate other browser sessions.
      if (enrolling || recovery || body.action === "revoke")
        await tx
          .delete(sessions)
          .where(and(eq(sessions.userId, user.id), ne(sessions.id, user.sessionId!)));
      const now = new Date();
      const elevated = await tx
        .update(sessions)
        .set({ mfaVerifiedAt: now, authenticatedAt: now })
        .where(and(eq(sessions.id, user.sessionId!), eq(sessions.userId, user.id)))
        .returning({ id: sessions.id });
      if (!elevated.length) throw new Error("Session expired");
      return { ok: true, recoveryCodes };
    });
    await logSecurityEvent(
      result ? (body.action === "enroll" ? "mfa_enrolled" : "mfa_success") : "mfa_failed",
      user.email,
    );
    return result
      ? Response.json(result, { headers })
      : Response.json(
          {
            error:
              body.action === "verify"
                ? "Не вдалося підтвердити код. Спробуйте ще раз."
                : "Пароль або код недійсний. Використайте новий код із застосунку або резервний код.",
          },
          { status: 400, headers },
        );
  } catch {
    return Response.json(
      { error: "Не вдалося перевірити безпеку. Спробуйте пізніше." },
      { status: 503, headers },
    );
  }
}
