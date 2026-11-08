import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { verifyPassword } from "../../../lib/password";
import { eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { users } from "../../../../db/schema";
import { createSession } from "../../../lib/auth";
import { normalizeEmail } from "../../../lib/auth-validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  try {
    const body = (await request.json()) as { email?: unknown; password?: unknown };
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    const [user] = await getDb()
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
        verified: users.emailVerified,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return Response.json({ error: "Неправильний email або пароль." }, { status: 401 });
    }
    if (!user.verified) {
      return Response.json(
        { error: "Спочатку підтвердьте електронну пошту.", needsVerification: true },
        { status: 403 },
      );
    }

    await createSession(user.id);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Login failed", error);
    return Response.json({ error: "Не вдалося виконати вхід." }, { status: 500 });
  }
}
