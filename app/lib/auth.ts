import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { canAccessAdmin, effectiveRole } from "./access";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db";
import { logSecurityEvent } from "./security-log";
import type { Tx } from "./events/registration-transaction";
import { sessions, users, type StoredRole } from "../../db/schema";

export const SESSION_COOKIE =
  process.env.NODE_ENV === "production" ? "__Host-amaterasu_session" : "amaterasu_session";
const SESSION_DAYS = 30;

export type AuthUser = {
  id: number;
  publicId: string;
  email: string;
  displayName: string;
  firstName: string;
  lastName: string;
  nickname: string;
  avatarKey: string;
  photoUrl?: string;
  telegram?: string;
  discord?: string;
  emailVerified?: boolean;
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

export function newSessionToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, id: hashToken(token), expires: new Date(Date.now() + SESSION_DAYS * 86400000) };
}
export async function setSessionCookie(token: string, expires: Date) {
  const store = await cookies();
  if (process.env.NODE_ENV === "production")
    store.set("amaterasu_session", "", { ...cookieOptions(new Date(0)), maxAge: 0 });
  store.set(SESSION_COOKIE, token, cookieOptions(expires));
}
export async function rotateSession(tx: Tx, userId: number, oldId: string) {
  const [old] = await tx
    .delete(sessions)
    .where(
      and(eq(sessions.id, oldId), eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())),
    )
    .returning();
  if (!old) throw new Error("Session expired");
  const next = newSessionToken();
  const now = new Date();
  await tx
    .insert(sessions)
    .values({
      ...old,
      id: next.id,
      publicId: randomBytes(16).toString("hex"),
      mfaVerifiedAt: now,
      authenticatedAt: now,
      lastSeenAt: now,
    });
  return { token: next.token, expires: old.expiresAt };
}
export async function createSession(userId: number, verifiedHash?: string) {
  const next = newSessionToken();
  const oldToken = (await cookies()).get(SESSION_COOKIE)?.value;
  const created = await getDb().transaction(async (tx) => {
    // Serialize with credential changes and MFA/revocation operations.
    const [account] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!account || (verifiedHash !== undefined && account.passwordHash !== verifiedHash))
      return false;
    if (oldToken) await tx.delete(sessions).where(eq(sessions.id, hashToken(oldToken)));
    await tx.insert(sessions).values({ id: next.id, userId, expiresAt: next.expires });
    return true;
  });
  if (!created) return false;
  await setSessionCookie(next.token, next.expires);
  return true;
}

export async function deleteCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const user = await getCurrentUser({ allowPendingMfa: true });
  if (token)
    await getDb()
      .delete(sessions)
      .where(eq(sessions.id, hashToken(token)));
  await logSecurityEvent("logout", user?.email);
  await clearSessionCookie();
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, "", { ...cookieOptions(new Date(0)), maxAge: 0 });
  if (process.env.NODE_ENV === "production")
    cookieStore.set("amaterasu_session", "", { ...cookieOptions(new Date(0)), maxAge: 0 });
}

export async function getCurrentUser(
  options: { allowPendingMfa?: boolean; token?: string } = {},
): Promise<AuthUser | null> {
  const token = options.token ?? (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const [row] = await getDb()
    .select({
      id: users.id,
      publicId: users.publicId,
      email: users.email,
      displayName: users.displayName,
      firstName: users.firstName,
      lastName: users.lastName,
      nickname: users.nickname,
      avatarKey: users.avatarKey,
      photoUrl: users.photoUrl,
      telegram: users.telegram,
      discord: users.discord,
      emailVerified: users.emailVerified,
      role: users.role,
      sessionId: sessions.id,
      mfaVerifiedAt: sessions.mfaVerifiedAt,
      authenticatedAt: sessions.authenticatedAt,
      mfaEnabled: sql<boolean>`${users.mfaSecret} is not null`,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (!row) return null;
  const now = new Date();
  // A password-only session must not authenticate account APIs before the second factor.
  if (row.mfaEnabled && !row.mfaVerifiedAt && !options.allowPendingMfa) return null;
  const active = await getDb()
    .update(sessions)
    .set({ lastSeenAt: now })
    .where(and(eq(sessions.id, row.sessionId), gt(sessions.expiresAt, now)))
    .returning({ id: sessions.id });
  return active.length ? row : null;
}

export function hasAdminMfa(user: AuthUser | null) {
  // getCurrentUser enforces the session's 30-day expiry and revocation.
  // Successful MFA remains valid for that entire session.
  return Boolean(user?.mfaEnabled && user.mfaVerifiedAt && user.authenticatedAt);
}

export async function requireAdminSecurity() {
  const user = await getCurrentUser({ allowPendingMfa: true });
  if (!user || !canAccessAdmin(effectiveRole(user.email, user.role))) {
    await logSecurityEvent("authorization_denied", user?.email);
    return Response.json({ error: "Доступ заборонено." }, { status: 403 });
  }
  if (!hasAdminMfa(user)) {
    await logSecurityEvent("mfa_required", user.email);
    return Response.json(
      { error: "Введіть код підтвердження на сторінці /security.", securityUrl: "/security" },
      { status: 428 },
    );
  }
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
