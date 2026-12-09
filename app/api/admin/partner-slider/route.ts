import { securityDeniedResponse } from "../../../lib/security-log";
import { readJsonBody, RequestBodyError } from "../../../lib/request-body";
import { requireAdminSecurity } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../../../db";
import { siteContent } from "../../../../db/schema";
import { getCurrentUser } from "../../../lib/auth";
import { effectiveRole, canManageSection } from "../../../lib/access";
import {
  sliderLayoutKind,
  validateSliderSlots,
  publishedSliderSlots,
} from "../../../lib/cms/partner-slider-layout";
import { writeAudit } from "../../../lib/cms/audit-server";
export async function DELETE(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  const user = await getCurrentUser();
  if (!user || !canManageSection(effectiveRole(user.email, user.role), "advertising"))
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/partner-slider",
      false,
    );
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Некоректне джерело запиту." },
      { status: 403 },
      "/api/admin/partner-slider",
      true,
    );
  try {
    const { id } = await readJsonBody(request, 65536);
    if (!Number.isSafeInteger(id) || id < 1)
      return Response.json({ error: "Некоректний запис." }, { status: 400 });
    return await getDb().transaction(async (db) => {
      await db.execute(sql`select pg_advisory_xact_lock(hashtext('partner-slider-layout'))`);
      const [row] = await db
        .select()
        .from(siteContent)
        .where(eq(siteContent.kind, sliderLayoutKind))
        .for("update");
      if (!row || row.id !== id)
        return Response.json({ error: "Запис не знайдено." }, { status: 404 });
      await db.delete(siteContent).where(eq(siteContent.id, row.id));
      await writeAudit(db, user, {
        action: "delete",
        targetKind: "advertising",
        targetId: row.id,
        targetName: "Розподіл слотів слайдера",
      });
      return Response.json({ ok: true });
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return Response.json({ error: "Не вдалося видалити запис." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  const user = await getCurrentUser();
  if (!user || !canManageSection(effectiveRole(user.email, user.role), "advertising"))
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/partner-slider",
      false,
    );
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Некоректне джерело запиту." },
      { status: 403 },
      "/api/admin/partner-slider",
      true,
    );
  try {
    const body = await readJsonBody(request, 65536);
    if (typeof body.publish !== "boolean")
      return Response.json({ error: "Вкажіть загальнодоступність слайдера." }, { status: 400 });
    if (
      (body.hide !== undefined && typeof body.hide !== "boolean") ||
      (body.hide === true && body.publish)
    )
      return Response.json({ error: "Некоректна дія публікації." }, { status: 400 });
    return await getDb().transaction(async (db) => {
      await db.execute(sql`select pg_advisory_xact_lock(hashtext('partner-slider-layout'))`);
      const partners = await db.select().from(siteContent).where(eq(siteContent.kind, "sponsors"));
      const slots = validateSliderSlots(
        body.slots,
        partners.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })),
      );
      const [previous] = await db
        .select()
        .from(siteContent)
        .where(eq(siteContent.kind, sliderLayoutKind))
        .for("update");
      const values = {
        kind: sliderLayoutKind,
        data: {
          slotsJson: JSON.stringify(slots),
          publishedSlotsJson: JSON.stringify(
            body.hide === true
              ? slots.map(() => ({ type: "empty" }))
              : body.publish
                ? slots
                : publishedSliderSlots(previous?.data),
          ),
          publish: body.publish,
        },
        visible: true,
        sortOrder: 0,
        updatedAt: new Date(),
      };
      const [saved] = await db
        .insert(siteContent)
        .values(values)
        .onConflictDoUpdate({
          target: siteContent.kind,
          targetWhere: sql`${siteContent.kind} = 'partner-slider'`,
          set: values,
        })
        .returning({ id: siteContent.id });
      await writeAudit(db, user, {
        action: previous ? "update" : "create",
        targetKind: "advertising",
        targetId: saved.id,
        targetName: "Розподіл слотів слайдера",
        details: { publication: body.publish ? "published" : "draft" },
      });
      return Response.json({ record: { ...values, id: saved.id } });
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Request processing failed.");
    const failure = error as { code?: string; cause?: unknown };
    return Response.json(
      {
        error:
          error instanceof Error && !failure.code && !failure.cause
            ? error.message
            : "Не вдалося зберегти слайдер.",
      },
      { status: 400 },
    );
  }
}
