import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { canAccessAdmin, effectiveRole } from "./access";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db";
import { sessions, users, type StoredRole } from "../../db/schema";

const SESSION_COOKIE = "amaterasu_session";
const SESSION_DAYS = 30;

export type AuthUser = {
  id: number;
  email: string;
  displayName: string;
  firstName: string;
  lastName: string;
  nickname: string;
  avatarKey: string;
  role: StoredRole;
  sessionId?: string;
  mfaVerifiedAt?: Date | null;
  authenticatedAt?: Date;
  mfaEnabled?: boolean;
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expires: Date) {
  const secure =
    process.env.NODE_ENV === "production" ||
    (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : false);
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await getDb()
    .insert(sessions)
    .values({
      id: hashToken(token),
      userId,
      expiresAt: expires,
    });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, cookieOptions(expires));
}

export async function deleteCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token)
    await getDb()
      .delete(sessions)
      .where(eq(sessions.id, hashToken(token)));
  cookieStore.set(SESSION_COOKIE, "", { ...cookieOptions(new Date(0)), maxAge: 0 });
}

export async function getCurrentUser(
  options: { allowPendingMfa?: boolean } = {},
): Promise<AuthUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const [row] = await getDb()
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      firstName: users.firstName,
      lastName: users.lastName,
      nickname: users.nickname,
      avatarKey: users.avatarKey,
      role: users.role,
      sessionId: sessions.id,
      mfaVerifiedAt: sessions.mfaVerifiedAt,
      authenticatedAt: sessions.authenticatedAt,
      mfaEnabled: sql<boolean>`${users.mfaSecret} is not null`,
      sessionCreatedAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (!row) return null;
  const now = new Date();
  const privileged = canAccessAdmin(effectiveRole(row.email, row.role));
  const idleMs = privileged ? 15 * 60 * 1000 : 24 * 60 * 60 * 1000;
  if (
    now.getTime() - row.lastSeenAt.getTime() > idleMs ||
    (privileged && now.getTime() - row.sessionCreatedAt.getTime() > 8 * 60 * 60 * 1000)
  )
    return null;
  // A password-only session must not authenticate account APIs before the second factor.
  if (row.mfaEnabled && !row.mfaVerifiedAt && !options.allowPendingMfa) return null;
  await getDb()
    .update(sessions)
    .set({ lastSeenAt: now })
    .where(
      and(
        eq(sessions.id, row.sessionId),
        gt(sessions.lastSeenAt, new Date(now.getTime() - idleMs)),
      ),
    );
  // Keep session credentials and internal timestamps out of profile JSON.
  const { sessionCreatedAt: _created, lastSeenAt: _seen, ...identity } = row;
  void _created;
  void _seen;
  return identity;
}

export function hasAdminMfa(user: AuthUser | null, recent = false) {
  return Boolean(
    user?.mfaEnabled &&
    user.mfaVerifiedAt &&
    user.authenticatedAt &&
    Date.now() - new Date(user.mfaVerifiedAt).getTime() <
      (recent ? 5 * 60 * 1000 : 8 * 60 * 60 * 1000) &&
    (!recent || Date.now() - new Date(user.authenticatedAt).getTime() < 5 * 60 * 1000),
  );
}

export async function requireAdminSecurity(recent = false) {
  const user = await getCurrentUser({ allowPendingMfa: true });
  if (!user || !canAccessAdmin(effectiveRole(user.email, user.role)))
    return Response.json({ error: "Доступ заборонено." }, { status: 403 });
  if (!hasAdminMfa(user, recent))
    return Response.json(
      { error: "Введіть код підтвердження на сторінці /security.", securityUrl: "/security" },
      { status: 428 },
    );
  return null;
}

export async function requireUser(returnTo: string): Promise<AuthUser> {
  const user = await getCurrentUser({ allowPendingMfa: true });
  if (user) {
    if (user.mfaEnabled && !user.mfaVerifiedAt) redirect("/security");
    return user;
  }
  redirect(`/login?returnTo=${encodeURIComponent(safeReturnPath(returnTo))}`);
}

export function safeReturnPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const url = new URL(value, "https://local.invalid");
    return url.origin === "https://local.invalid" ? `${url.pathname}${url.search}` : "/";
  } catch {
    return "/";
  }
}
