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
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !canManageSection(effectiveRole(user.email, user.role), "advertising"))
    return Response.json({ error: "Доступ заборонено." }, { status: 403 });
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
  try {
    const body = await request.json();
    if (typeof body.publish !== "boolean")
      return Response.json({ error: "Вкажіть загальнодоступність слайдера." }, { status: 400 });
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
            body.publish ? slots : publishedSliderSlots(previous?.data),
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
    console.error(error);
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
