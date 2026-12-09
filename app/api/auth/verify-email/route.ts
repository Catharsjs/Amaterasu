import { securityDeniedResponse } from "../../../lib/security-log";
import { prepareAuthRequest } from "../../../lib/auth-request";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb } from "../../../../db";
import { emailVerificationCodes, users } from "../../../../db/schema";
import { createSession } from "../../../lib/auth";
import { normalizeEmail } from "../../../lib/auth-validation";
import { verificationCodeMatches } from "../../../lib/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Invalid request origin." },
      { status: 403 },
      "/api/auth/verify-email",
      true,
    );
  try {
    const body = await prepareAuthRequest(request, "verify-email");
    if (body instanceof Response) return body;
    const email = normalizeEmail(body.email);
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!email || !/^\d{6}$/.test(code)) {
      return Response.json({ error: "Введіть шестизначний код." }, { status: 400 });
    }

    const userId = await getDb().transaction(async (tx) => {
      const [user] = await tx
        .select({ id: users.id, verified: users.emailVerified })
        .from(users)
        .where(eq(users.email, email))
        .for("update");
      // A verified email is never proof of identity. Only an unused valid code can sign in.
      if (!user || user.verified) return null;
      const [verification] = await tx
        .select()
        .from(emailVerificationCodes)
        .where(
          and(
            eq(emailVerificationCodes.userId, user.id),
            gt(emailVerificationCodes.expiresAt, new Date()),
            lt(emailVerificationCodes.attempts, 5),
          ),
        )
        .for("update");
      if (!verification) return null;
      if (!verificationCodeMatches(user.id, code, verification.codeHash)) {
        await tx
          .update(emailVerificationCodes)
          .set({ attempts: verification.attempts + 1 })
          .where(eq(emailVerificationCodes.id, verification.id));
        return null;
      }
      await tx
        .update(users)
        .set({ emailVerified: true, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      await tx.delete(emailVerificationCodes).where(eq(emailVerificationCodes.userId, user.id));
      return user.id;
    });
    if (!userId)
      return Response.json(
        {
          error:
            "Код недійсний або прострочений. Запросіть новий код або увійдіть у підтверджений акаунт.",
        },
        { status: 400 },
      );
    await createSession(userId);
    return Response.json({ ok: true });
  } catch {
    console.error("Email verification failed");
    return Response.json({ error: "Не вдалося підтвердити email." }, { status: 500 });
  }
}
