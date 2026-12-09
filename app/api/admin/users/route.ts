import { securityDeniedResponse } from "../../../lib/security-log";
import { readJsonBody, RequestBodyError } from "../../../lib/request-body";
import { requireAdminSecurity } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { asc, desc, eq, ilike, or, sql, count } from "drizzle-orm";
import { getDb } from "../../../../db";
import { users } from "../../../../db/schema";
import { getCurrentUser } from "../../../lib/auth";
import { writeAudit } from "../../../lib/cms/audit-server";
import { isOwner, effectiveRole, canViewMembers, type StoredRole } from "../../../lib/access";
export async function GET(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  const identity = await getCurrentUser();
  if (!identity || !canViewMembers(effectiveRole(identity.email, identity.role)))
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/users",
      false,
    );
  try {
    const params = new URL(request.url).searchParams;
    const pageSize = Math.max(1, Math.min(50, Math.floor(Number(params.get("pageSize")) || 10)));
    const requestedPage = Math.max(1, Math.floor(Number(params.get("page")) || 1));
    const query = (params.get("q") || "").trim().slice(0, 200),
      sort = params.get("sort");
    const where = query
      ? or(
          ilike(users.email, `%${query}%`),
          ilike(
            sql`concat_ws(' ', ${users.firstName}, ${users.nickname}, ${users.lastName}, ${users.displayName})`,
            `%${query}%`,
          ),
          ilike(users.publicId, `%${query.replace(/^#/, "")}%`),
        )
      : undefined;
    const db = getDb();
    const [[totalRow], [filteredRow]] = await Promise.all([
      db.select({ value: count() }).from(users),
      db.select({ value: count() }).from(users).where(where),
    ]);
    const total = Number(totalRow.value),
      filteredTotal = Number(filteredRow.value),
      page = Math.min(requestedPage, Math.max(1, Math.ceil(filteredTotal / pageSize)));
    const rows = await db
      .select({
        id: users.id,
        publicId: users.publicId,
        email: users.email,
        displayName: users.displayName,
        firstName: users.firstName,
        lastName: users.lastName,
        nickname: users.nickname,
        photoUrl: users.photoUrl,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(where)
      .orderBy(
        sort === "name"
          ? asc(users.firstName)
          : sort === "oldest"
            ? asc(users.createdAt)
            : desc(users.createdAt),
        asc(users.id),
      )
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    return Response.json({
      users: rows.map((row) => ({ ...row, role: effectiveRole(row.email, row.role) })),
      total,
      filteredTotal,
      page,
      pageSize,
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Request processing failed.");
    return Response.json({ error: "Не вдалося завантажити учасників." }, { status: 503 });
  }
}
export async function PATCH(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  const identity = await getCurrentUser();
  if (!identity || !isOwner(identity.email))
    return await securityDeniedResponse(
      { error: "Лише власник може змінювати права." },
      { status: 403 },
      "/api/admin/users",
      false,
    );
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Некоректне джерело запиту." },
      { status: 403 },
      "/api/admin/users",
      true,
    );
  try {
    const body = (await readJsonBody(request, 8192)) as { email?: string; role?: StoredRole };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || isOwner(email))
      return Response.json({ error: "Роль власника не можна змінити." }, { status: 400 });
    if (!body.role || !["user", "editor", "admin"].includes(body.role))
      return Response.json({ error: "Некоректна роль." }, { status: 400 });
    return await getDb().transaction(async (db) => {
      const [previous] = await db.select().from(users).where(eq(users.email, email)).for("update");
      if (!previous) return Response.json({ error: "Учасника не знайдено." }, { status: 404 });
      if (previous.role === body.role) return Response.json({ ok: true });
      await db
        .update(users)
        .set({ role: body.role, updatedAt: new Date() })
        .where(eq(users.id, previous.id));
      await writeAudit(db, identity, {
        action: "role_change",
        targetKind: "users",
        targetId: previous.id,
        targetName: email,
        details: { beforeRole: previous.role, afterRole: body.role! },
      });
      return Response.json({ ok: true });
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Request processing failed.");
    return Response.json({ error: "Не вдалося змінити права." }, { status: 400 });
  }
}
