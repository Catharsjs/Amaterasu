import { securityDeniedResponse } from "../../../lib/security-log";
import { prepareAuthRequest } from "../../../lib/auth-request";
import { assertNewPassword } from "../../../lib/password-policy";
import { RequestBodyError } from "../../../lib/request-body";
import { logSecurityEvent } from "../../../lib/security-log";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { hashPassword } from "../../../lib/password";
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb } from "../../../../db";
import { passwordResetCodes, sessions, users } from "../../../../db/schema";
import { normalizeEmail, validPassword } from "../../../lib/auth-validation";
import { passwordResetCodeMatches } from "../../../lib/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Invalid request origin." },
      { status: 403 },
      "/api/auth/reset-password",
      true,
    );
  try {
    const body = await prepareAuthRequest(request, "reset-password");
    if (body instanceof Response) return body;
    const email = normalizeEmail(body.email);
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code) || !validPassword(body.password)) {
      return Response.json({ error: "Перевірте код і вимоги до нового пароля." }, { status: 400 });
    }

    const changed = await getDb().transaction(async (tx) => {
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .for("update");
      if (!user) return false;
      const [reset] = await tx
        .select()
        .from(passwordResetCodes)
        .where(
          and(
            eq(passwordResetCodes.userId, user.id),
            gt(passwordResetCodes.expiresAt, new Date()),
            lt(passwordResetCodes.attempts, 5),
          ),
        )
        .for("update");
      if (!reset) return false;
      if (!passwordResetCodeMatches(user.id, code, reset.codeHash)) {
        await tx
          .update(passwordResetCodes)
          .set({ attempts: reset.attempts + 1 })
          .where(eq(passwordResetCodes.id, reset.id));
        return false;
      }
      await assertNewPassword(body.password as string);
      const passwordHash = await hashPassword(body.password as string);
      await tx
        .update(users)
        .set({ passwordHash, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.userId, user.id));
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
      return true;
    });
    if (!changed)
      return Response.json({ error: "Код недійсний або прострочений." }, { status: 400 });
    await logSecurityEvent("password_reset", email);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Password reset failed");
    return Response.json({ error: "Не вдалося змінити пароль." }, { status: 500 });
  }
}
