import { and, desc, eq, gt, ne, lt } from "drizzle-orm";
import { getDb } from "../../../../db";
import { sessions, users } from "../../../../db/schema";
import { getCurrentUser, clearSessionCookie } from "../../../lib/auth";
import { consume, prepareAuthRequest, limitApiRequest } from "../../../lib/auth-request";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { verifyPassword } from "../../../lib/password";
import { decryptMfaSecret, matchingTotpCounter } from "../../../lib/mfa";
import { logSecurityEvent, securityDeniedResponse } from "../../../lib/security-log";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET(request: Request) {
  try {
    const blocked = await limitApiRequest(request);
    if (blocked) return blocked;
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 401, headers });
    const accountLimit = await consume("api", "email", String(user.id));
    if (accountLimit) return accountLimit;
    const before = new URL(request.url).searchParams.get("before");
    const rows = await getDb()
      .select({
        id: sessions.publicId,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        current: sessions.id,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, user.id),
          gt(sessions.expiresAt, new Date()),
          before ? lt(sessions.publicId, before.slice(0, 32)) : undefined,
        ),
      )
      .orderBy(desc(sessions.publicId))
      .limit(51);
    return Response.json(
      {
        sessions: rows
          .slice(0, 50)
          .map((row) => ({ ...row, current: row.current === user.sessionId })),
        next: rows.length > 50 ? rows[49].id : null,
      },
      { headers },
    );
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      {},
      { status: 403, headers },
      "/api/security/sessions",
      true,
    );
  try {
    const user = await getCurrentUser();
    if (!user?.sessionId) return new Response(null, { status: 401, headers });
    const body = await prepareAuthRequest(request, "mfa");
    if (body instanceof Response) return body;
    const blocked = await consume("mfa", "email", String(user.id));
    if (blocked) return blocked;
    const result = await getDb().transaction(async (tx) => {
      const [account] = await tx.select().from(users).where(eq(users.id, user.id)).for("update");
      const [active] = await tx
        .select()
        .from(sessions)
        .where(and(eq(sessions.id, user.sessionId!), gt(sessions.expiresAt, new Date())));
      if (
        !account ||
        !active ||
        typeof body.password !== "string" ||
        !(await verifyPassword(body.password, account.passwordHash))
      )
        return null;
      if (account.mfaSecret) {
        const counter = matchingTotpCounter(
          decryptMfaSecret(account.mfaSecret, user.id),
          String(body.code || ""),
          account.mfaCounter,
        );
        if (counter === null) return null;
        await tx.update(users).set({ mfaCounter: counter }).where(eq(users.id, user.id));
      }
      if (body.id !== "others" && (typeof body.id !== "string" || !/^[a-f0-9]{32}$/.test(body.id)))
        return null;
      const removed = await tx
        .delete(sessions)
        .where(
          and(
            eq(sessions.userId, user.id),
            body.id === "others"
              ? ne(sessions.id, user.sessionId!)
              : eq(sessions.publicId, String(body.id)),
          ),
        )
        .returning({ id: sessions.id });
      if (!removed.length && body.id !== "others") return null;
      return { current: removed.some((row) => row.id === user.sessionId) };
    });
    await logSecurityEvent(result ? "sessions_revoked" : "authorization_denied", user.email);
    if (!result) return new Response(null, { status: 403, headers });
    if (result.current) await clearSessionCookie();
    return Response.json({ ok: true, ...result }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
