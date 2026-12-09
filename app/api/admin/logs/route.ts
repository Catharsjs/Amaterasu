import { securityDeniedResponse } from "../../../lib/security-log";
import { requireAdminSecurity } from "../../../lib/auth";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { getDb } from "../../../../db";
import { adminAuditLogs } from "../../../../db/schema";
import { getCurrentUser } from "../../../lib/auth";
import { canViewLogs, effectiveRole } from "../../../lib/access";
import { pruneAuditLogs } from "../../../lib/cms/audit-retention-server";
export async function GET(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  const user = await getCurrentUser();
  if (!user || !canViewLogs(effectiveRole(user.email, user.role)))
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/logs",
      false,
    );
  try {
    const params = new URL(request.url).searchParams;
    const bounded = (value: string | null, fallback: number, max: number) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 1 ? Math.min(max, Math.floor(parsed)) : fallback;
    };
    const pageSize = bounded(params.get("pageSize"), 10, 50),
      requestedPage = bounded(params.get("page"), 1, 1000000);
    const q = (params.get("q") || "").trim().slice(0, 200),
      action = params.get("action"),
      kind = params.get("kind");
    const where = and(
      q
        ? or(
            ilike(adminAuditLogs.actorName, `%${q}%`),
            ilike(adminAuditLogs.actorEmail, `%${q}%`),
            ilike(adminAuditLogs.targetName, `%${q}%`),
          )
        : undefined,
      action
        ? eq(adminAuditLogs.action, action as typeof adminAuditLogs.$inferSelect.action)
        : undefined,
      kind ? eq(adminAuditLogs.targetKind, kind) : undefined,
    );
    const db = getDb(),
      retentionDays = await pruneAuditLogs(),
      [summary] = await db.select({ total: count() }).from(adminAuditLogs).where(where);
    const total = Number(summary.total),
      page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
    const logs = await db
      .select()
      .from(adminAuditLogs)
      .where(where)
      .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    return Response.json({ logs, total, page, pageSize, retentionDays });
  } catch {
    console.error("Request processing failed.");
    return Response.json(
      { error: "Не вдалося завантажити логи. Перевірте міграції БД." },
      { status: 503 },
    );
  }
}
