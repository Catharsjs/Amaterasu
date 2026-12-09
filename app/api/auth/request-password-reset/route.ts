import { securityDeniedResponse } from "../../../lib/security-log";
import { prepareAuthRequest } from "../../../lib/auth-request";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { passwordResetCodes, users } from "../../../../db/schema";
import { normalizeEmail } from "../../../lib/auth-validation";
import { emailDevMode, sendPasswordResetEmail } from "../../../lib/email";
import { generateVerificationCode, hashPasswordResetCode } from "../../../lib/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Invalid request origin." },
      { status: 403 },
      "/api/auth/request-password-reset",
      true,
    );
  const genericResponse = { ok: true, message: "Якщо акаунт існує, код уже надіслано." };
  try {
    const body = await prepareAuthRequest(request, "request-password-reset");
    if (body instanceof Response) return body;
    const email = normalizeEmail(body.email);
    const db = getDb();
    const [user] = await db
      .select({ id: users.id, verified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (!user?.verified) return Response.json(genericResponse);

    const code = generateVerificationCode();
    await db
      .insert(passwordResetCodes)
      .values({
        userId: user.id,
        codeHash: hashPasswordResetCode(user.id, code),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      })
      .onConflictDoUpdate({
        target: passwordResetCodes.userId,
        set: {
          codeHash: hashPasswordResetCode(user.id, code),
          attempts: 0,
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
          createdAt: new Date(),
        },
      });
    await sendPasswordResetEmail(email, code);
    return Response.json({ ...genericResponse, ...(emailDevMode() ? { devCode: code } : {}) });
  } catch {
    console.error("Password reset request failed");
    return Response.json(genericResponse);
  }
}
