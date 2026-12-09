import { securityDeniedResponse } from "../../../lib/security-log";
import { requireAdminSecurity } from "../../../lib/auth";
import { getCurrentUser } from "../../../lib/auth";
import { canManageSection, effectiveRole } from "../../../lib/access";
import { analyticsPeriod } from "../../../lib/analytics/model";
import { readAnalytics } from "../../../admin/analytics/stats-server";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  const user = await getCurrentUser();
  if (!user || !canManageSection(effectiveRole(user.email, user.role), "analytics"))
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/analytics",
      false,
    );
  const period = analyticsPeriod(new URL(request.url).searchParams.get("period") ?? "30");
  if (!period) return Response.json({ error: "Некоректний період." }, { status: 400 });
  try {
    return Response.json(await readAnalytics(period), {
      headers: { "Cache-Control": "no-store", Vary: "Cookie" },
    });
  } catch {
    console.error("Failed to load admin analytics");
    return Response.json({ error: "Не вдалося завантажити статистику." }, { status: 503 });
  }
}
