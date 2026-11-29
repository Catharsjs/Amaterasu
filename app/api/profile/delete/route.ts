import { and, eq, gt, lt, inArray } from "drizzle-orm";
import { getDb } from "../../../../db";
import { accountDeletionCodes, eventInvitations, eventTeams, users } from "../../../../db/schema";
import { clearSessionCookie, getCurrentUser } from "../../../lib/auth";
import { consume, limitApiRequest } from "../../../lib/auth-request";
import { emailDevMode, sendAccountDeletionEmail } from "../../../lib/email";
import { readJsonBody, RequestBodyError } from "../../../lib/request-body";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { logSecurityEvent } from "../../../lib/security-log";
import {
  accountDeletionCodeMatches,
  generateVerificationCode,
  hashAccountDeletionCode,
} from "../../../lib/verification";

export const runtime = "nodejs";

async function handle(request: Request, confirm: boolean) {
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
  try {
    const user = await getCurrentUser();
    if (!user?.sessionId) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const action = confirm ? "delete-account" : "request-account-deletion";
    const blocked =
      (await limitApiRequest(request, action)) || (await consume(action, "email", user.email));
    if (blocked) return blocked;
    const body = await readJsonBody(request, 1024);
    if (body.confirmed !== true)
      return Response.json({ error: "Підтвердьте намір видалити акаунт." }, { status: 400 });
    const db = getDb();
    if (!confirm) {
      const code = generateVerificationCode();
      const codeHash = hashAccountDeletionCode(user.id, user.sessionId, code);
      const values = {
        sessionId: user.sessionId,
        codeHash,
        attempts: 0,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      };
      await db.transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for("update");
        await tx
          .insert(accountDeletionCodes)
          .values({ userId: user.id, ...values })
          .onConflictDoUpdate({ target: accountDeletionCodes.userId, set: values });
      });
      try {
        await sendAccountDeletionEmail(user.email, code);
      } catch {
        await db
          .delete(accountDeletionCodes)
          .where(
            and(
              eq(accountDeletionCodes.userId, user.id),
              eq(accountDeletionCodes.codeHash, codeHash),
            ),
          );
        return Response.json(
          { error: "Не вдалося надіслати код. Спробуйте ще раз." },
          { status: 503 },
        );
      }
      return Response.json(
        { ok: true, ...(emailDevMode() ? { devCode: code } : {}) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code))
      return Response.json({ error: "Введіть шестизначний код із листа." }, { status: 400 });
    const deleted = await db.transaction(async (tx) => {
      // Serialize deletion with resend, profile updates and other confirmations.
      const [account] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, user.id))
        .for("update");
      if (!account) return false;
      const [challenge] = await tx
        .select()
        .from(accountDeletionCodes)
        .where(
          and(
            eq(accountDeletionCodes.userId, user.id),
            eq(accountDeletionCodes.sessionId, user.sessionId!),
            gt(accountDeletionCodes.expiresAt, new Date()),
            lt(accountDeletionCodes.attempts, 5),
          ),
        )
        .for("update");
      if (!challenge) return false;
      if (!accountDeletionCodeMatches(user.id, user.sessionId!, code, challenge.codeHash)) {
        await tx
          .update(accountDeletionCodes)
          .set({ attempts: challenge.attempts + 1 })
          .where(eq(accountDeletionCodes.userId, user.id));
        return false;
      }
      // Foreign keys revoke all sessions and remove linked authentication records.
      // The permanent public-ID registry deliberately survives deletion.
      const affected = await tx
        .select({ teamId: eventInvitations.teamId })
        .from(eventInvitations)
        .innerJoin(eventTeams, eq(eventTeams.id, eventInvitations.teamId))
        .where(
          and(
            eq(eventInvitations.email, user.email.toLowerCase()),
            lt(eventInvitations.slot, 5),
            inArray(eventInvitations.status, ["pending", "accepted"]),
            eq(eventTeams.status, "pending"),
          ),
        );
      if (affected.length) {
        const cancelled = await tx
          .update(eventTeams)
          .set({ status: "cancelled" })
          .where(
            and(
              inArray(
                eventTeams.id,
                affected.map((entry) => entry.teamId),
              ),
              eq(eventTeams.status, "pending"),
            ),
          )
          .returning({ id: eventTeams.id });
        if (cancelled.length)
          await tx
            .update(eventInvitations)
            .set({ status: "cancelled" })
            .where(
              and(
                inArray(
                  eventInvitations.teamId,
                  cancelled.map((entry) => entry.id),
                ),
                eq(eventInvitations.status, "pending"),
              ),
            );
      }
      await tx.delete(users).where(eq(users.id, user.id));
      return true;
    });
    if (!deleted)
      return Response.json(
        { error: "Код недійсний або прострочений. Запросіть новий код." },
        { status: 400 },
      );
    await clearSessionCookie();
    await logSecurityEvent("account_deleted", user.email);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Account deletion request failed.");
    return Response.json({ error: "Не вдалося виконати дію. Спробуйте ще раз." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  return handle(request, false);
}

export async function DELETE(request: Request) {
  return handle(request, true);
}
