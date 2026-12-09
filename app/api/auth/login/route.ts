import { securityDeniedResponse } from "../../../lib/security-log";
import { prepareAuthRequest } from "../../../lib/auth-request";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { verifyPassword } from "../../../lib/password";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../../../db";
import { users } from "../../../../db/schema";
import { createSession } from "../../../lib/auth";
import { normalizeEmail } from "../../../lib/auth-validation";
import { logSecurityEvent } from "../../../lib/security-log";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Invalid request origin." },
      { status: 403 },
      "/api/auth/login",
      true,
    );
  try {
    const body = await prepareAuthRequest(request, "login");
    if (body instanceof Response) return body;
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    const [user] = await getDb()
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
        verified: users.emailVerified,
        mfaEnabled: sql<boolean>`${users.mfaSecret} is not null`,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const dummyHash = `scrypt-v1$${"0".repeat(32)}$${"0".repeat(128)}`;
    const matches = await verifyPassword(password, user?.passwordHash || dummyHash);
    if (!user || !matches) {
      await logSecurityEvent("login_failed", email);
      return Response.json({ error: "Неправильний email або пароль." }, { status: 401 });
    }
    if (!user.verified) {
      return await securityDeniedResponse(
        { error: "Спочатку підтвердьте електронну пошту.", needsVerification: true },
        { status: 403 },
        "/api/auth/login",
        false,
      );
    }

    if (!(await createSession(user.id, user.passwordHash))) {
      await logSecurityEvent("login_failed", email);
      return Response.json(
        { error: "Invalid credentials. Please sign in again." },
        { status: 401 },
      );
    }
    await logSecurityEvent("login_success", email);
    return Response.json(
      { ok: true, mfaRequired: Boolean(user.mfaEnabled) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    console.error("Login failed");
    return Response.json({ error: "Не вдалося виконати вхід." }, { status: 500 });
  }
}
