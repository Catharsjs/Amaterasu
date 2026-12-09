import { securityDeniedResponse } from "../../../lib/security-log";
import { readJsonBody, RequestBodyError } from "../../../lib/request-body";
import { requireAdminSecurity } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { asc, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { normalizeName } from "../../../lib/auth-validation";
import { getDb } from "../../../../db";
import { eventRegistrations, newsPosts, siteContent } from "../../../../db/schema";
import { getCurrentUser } from "../../../lib/auth";
import { isOwner, effectiveRole, canManageSection } from "../../../lib/access";
import { canManageContent, safeUrl, eventFieldAvailable } from "../../../lib/cms/config";
import { collections } from "../../../lib/cms/pages";
import {
  memberName,
  recordIssues,
  validateEventDates,
  validateRoster,
  validDate,
  newsPublicationTimestamp,
} from "../../../lib/cms/content-model";
import { writeAudit } from "../../../lib/cms/audit-server";
import { auditTargetName } from "../../../lib/cms/audit";
import { withEventStageStatus } from "../../../lib/cms/event-winners";
import {
  eventStageDate,
  eventStageTime,
  eventStagesFor,
  currentEventStage,
  hasStageSchedule,
  withStageSchedule,
} from "../../../lib/events/event-stages";
async function authorize() {
  const user = await getCurrentUser();
  return user && canManageContent(user, isOwner(user.email)) ? user : null;
}
export async function GET() {
  const security = await requireAdminSecurity();
  if (security) return security;
  const user = await authorize();
  if (!user)
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/content",
      false,
    );
  try {
    const db = getDb();
    const [records, news] = await Promise.all([
      db.select().from(siteContent).orderBy(asc(siteContent.sortOrder), asc(siteContent.id)),
      db.select().from(newsPosts).orderBy(desc(newsPosts.publishedAt), desc(newsPosts.id)),
    ]);
    return Response.json({
      records: [
        ...records.filter((row) =>
          canManageSection(effectiveRole(user.email, user.role), row.kind),
        ),
        ...news.map((p) => ({
          id: p.id,
          kind: "news",
          data: p,
          visible: p.publishWebsite,
          sortOrder: 0,
          updatedAt: p.updatedAt,
        })),
      ],
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Request processing failed.");
    return Response.json(
      { error: "Не вдалося прочитати БД. Перевірте міграції." },
      { status: 503 },
    );
  }
}
export async function POST(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  return mutate(request, false);
}
export async function DELETE(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  return mutate(request, true);
}
async function mutate(request: Request, remove: boolean) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Некоректне джерело запиту." },
      { status: 403 },
      "/api/admin/content",
      true,
    );
  const user = await authorize();
  if (!user)
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/content",
      false,
    );
  try {
    const body = await readJsonBody(request, 1048576);
    const { kind, id } = body;
    if (!canManageSection(effectiveRole(user.email, user.role), kind))
      return await securityDeniedResponse(
        { error: "Доступ заборонено." },
        { status: 403 },
        "/api/admin/content",
        false,
      );
    if (
      typeof kind !== "string" ||
      !Object.hasOwn(collections, kind) ||
      (id !== undefined && (!Number.isInteger(id) || id < 1))
    )
      throw new Error("Некоректний запис.");
    return await getDb().transaction(async (db) => {
      if (remove) {
        if (!id) throw new Error("Відсутній ID.");
        if (kind === "news") {
          const [row] = await db.delete(newsPosts).where(eq(newsPosts.id, id)).returning();
          if (!row) throw new Error("Запис не знайдено.");
          await writeAudit(db, user, {
            action: "delete",
            targetKind: kind,
            targetId: id,
            targetName: auditTargetName(kind, row),
          });
        } else {
          const [row] = await db
            .select()
            .from(siteContent)
            .where(eq(siteContent.id, id))
            .for("update");
          if (row?.kind !== kind) throw new Error("Запис не знайдено.");
          await db.delete(siteContent).where(eq(siteContent.id, id));
          await writeAudit(db, user, {
            action: "delete",
            targetKind: kind,
            targetId: id,
            targetName: auditTargetName(kind, row.data),
          });
        }
        return Response.json({ ok: true });
      }
      if (!body.data || typeof body.data !== "object" || Array.isArray(body.data))
        throw new Error("Некоректні дані.");
      const data: Record<string, string | number | boolean> = {};
      let inputData = { ...body.data };
      if (kind === "events") {
        if (inputData.dateMode === "soon" && inputData.status === "finished")
          throw new Error(
            "Щоб завершити подію, виберіть конкретну дату початку замість «Незабаром».",
          );
        // Resolve legacy stage selection before deriving the status from it.
        inputData.currentStage ??= currentEventStage(inputData);
        if (["playoffs", "grand-final", "main-event"].includes(inputData.currentStage))
          inputData.currentStage = currentEventStage(inputData);
        for (const stage of eventStagesFor(inputData)) {
          if (!Object.hasOwn(inputData, stage.timeKey))
            inputData[stage.timeKey] = eventStageTime(body.data, stage);
          if (!Object.hasOwn(inputData, stage.dateKey))
            inputData[stage.dateKey] = eventStageDate(body.data, stage);
        }
        inputData = withEventStageStatus(withStageSchedule(inputData));
      }
      for (const field of collections[kind].fields) {
        if (kind === "events" && !eventFieldAvailable(field.key, body.data)) continue;
        if (
          kind === "events" &&
          body.data.dateMode === "soon" &&
          ["startDate", "startTime", "endDate", "endTime"].includes(field.key)
        ) {
          data[field.key] = "";
          continue;
        }
        if (
          kind === "events" &&
          hasStageSchedule(inputData) &&
          ["startDate", "startTime", "endDate", "endTime"].includes(field.key)
        ) {
          data[field.key] = String(inputData[field.key] || "");
          continue;
        }
        let value =
          inputData[field.key] ??
          field.defaultValue ??
          (field.type === "checkbox"
            ? false
            : field.type === "number"
              ? 0
              : (field.options?.[0] ?? ""));
        if (["firstName", "lastName"].includes(field.key) && typeof value === "string")
          value = normalizeName(value);
        if (field.type === "roster") {
          data[field.key] = validateRoster(value);
          continue;
        }
        if (
          field.type === "checkbox"
            ? typeof value !== "boolean"
            : field.type === "number"
              ? !Number.isInteger(value) || value < 0 || value > 1000000
              : typeof value !== "string" || value.length > (field.maxLength || 50000)
        )
          throw new Error(`Некоректне поле: ${field.label}`);
        if (field.required && !String(value).trim()) throw new Error(`Заповніть: ${field.label}`);
        if (field.options && !field.options.includes(value))
          throw new Error(`Некоректне поле: ${field.label}`);
        if ((field.type === "url" || field.type === "image") && !safeUrl(value))
          throw new Error(`Некоректне посилання: ${field.label}`);
        if (field.type === "date" && value && !validDate(value))
          throw new Error(`Некоректна дата: ${field.label}`);
        if (field.type === "time" && value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
          throw new Error(`Некоректний час: ${field.label}`);
        data[field.key] = value;
      }
      if (kind === "events") {
        data.teamSize = 5;
        data.showTypeTag = true;
      }
      if (
        typeof body.visible !== "boolean" ||
        !Number.isInteger(body.sortOrder) ||
        Math.abs(body.sortOrder) > 1000000
      )
        throw new Error("Некоректна видимість або порядок.");
      const issues = recordIssues({
        id: id || 0,
        kind,
        data,
        visible: body.visible,
        sortOrder: body.sortOrder,
        updatedAt: "",
      });
      if (issues.length) throw new Error(issues[0]);
      if (kind === "events") validateEventDates(data);
      if (kind === "team")
        data.name = memberName({
          firstName: String(data.firstName),
          nickname: String(data.nickname),
          lastName: String(data.lastName),
        });
      let targetId = id;
      if (kind === "news") {
        const [previous] = id ? await db.select().from(newsPosts).where(eq(newsPosts.id, id)) : [];
        if (id && !previous) throw new Error("Запис не знайдено.");
        const status = body.visible ? "published" : "draft";
        const newsData = { ...data };
        delete newsData.publicationDate;
        const values = {
          ...newsData,
          sourceUrl: String(inputData.sourceUrl ?? previous?.sourceUrl ?? ""),
          sourceName: String(inputData.sourceName ?? previous?.sourceName ?? ""),
          slug: previous?.slug || `news-${randomUUID()}`,
          category: String(data.category || previous?.category || "amaterasu"),
          excerptUk: String(data.excerptUk || ""),
          status,
          publishWebsite: body.visible,
          updatedAt: new Date(),
          publishedAt: newsPublicationTimestamp(
            inputData.publicationDate,
            previous?.publishedAt,
            body.visible,
          ),
          approvedBy: body.visible ? user.email : "",
          approvedAt: body.visible ? new Date() : null,
        } as typeof newsPosts.$inferInsert;
        if (id) await db.update(newsPosts).set(values).where(eq(newsPosts.id, id));
        else {
          const [created] = await db
            .insert(newsPosts)
            .values(values)
            .returning({ id: newsPosts.id });
          targetId = created.id;
        }
      } else {
        if (id) {
          const [row] = await db
            .select()
            .from(siteContent)
            .where(eq(siteContent.id, id))
            .for("update");
          if (row?.kind !== kind) throw new Error("Запис не знайдено.");
          if (kind === "events") {
            const [entry] = await db
              .select({ id: eventRegistrations.id })
              .from(eventRegistrations)
              .where(eq(eventRegistrations.eventKey, id))
              .limit(1);
            if (
              entry &&
              ((row.data.eventType || "tournament") !== data.eventType ||
                row.data.discipline !== data.discipline ||
                Number(row.data.teamSize || 5) !== Number(data.teamSize))
            )
              throw new Error(
                "Після реєстрації учасників не можна змінювати тип події, дисципліну або склад команди.",
              );
          }
        }
        if (kind.startsWith("page-")) {
          const existing = await db.select().from(siteContent).where(eq(siteContent.kind, kind));
          if (existing.some((r) => r.id !== id))
            throw new Error("Тексти цієї сторінки вже створені. Відредагуйте наявний запис.");
        }
        const values = {
          kind,
          data,
          visible: body.visible,
          sortOrder: body.sortOrder,
          updatedAt: new Date(),
        };
        if (id) await db.update(siteContent).set(values).where(eq(siteContent.id, id));
        else {
          const [created] = await db
            .insert(siteContent)
            .values(values)
            .returning({ id: siteContent.id });
          targetId = created.id;
        }
      }
      await writeAudit(db, user, {
        action: id ? "update" : "create",
        targetKind: kind,
        targetId,
        targetName: auditTargetName(kind, data),
      });
      return Response.json({ ok: true, id: targetId });
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Content mutation failed");
    const dbError = error as { code?: string; cause?: { code?: string } };
    const duplicate = (dbError.code || dbError.cause?.code) === "23505";
    return Response.json(
      {
        error: duplicate
          ? "Запис із такою адресою або тексти цієї сторінки вже існують."
          : error instanceof Error &&
              !dbError.code &&
              !dbError.cause &&
              !error.message.startsWith("DATABASE_URL")
            ? error.message
            : "Не вдалося зберегти запис. Перевірте доступність БД.",
      },
      { status: 400 },
    );
  }
}
