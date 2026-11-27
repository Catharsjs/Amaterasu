import { readRequestBytes, RequestBodyError } from "../../lib/request-body";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "../../../db";
import { siteAnalytics } from "../../../db/schema";
import { hasValidRequestOrigin } from "../../lib/request-origin";
import { analyticsPath, visitorPattern } from "../../lib/analytics/model";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request)) return new Response(null, { status: 403 });
  if (request.headers.get("dnt") === "1") return new Response(null, { status: 204 });
  let raw: string;
  try {
    raw = new TextDecoder().decode(await readRequestBytes(request, 1024));
  } catch (error) {
    return error instanceof RequestBodyError
      ? error.response()
      : new Response(null, { status: 400 });
  }
  if (raw.length > 1024) return new Response(null, { status: 413 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const path = analyticsPath(body?.path);
  if (
    !path ||
    typeof body?.id !== "string" ||
    !visitorPattern.test(body.id) ||
    typeof body.visitorId !== "string" ||
    !visitorPattern.test(body.visitorId)
  )
    return new Response(null, { status: 400 });
  try {
    const db = getDb();
    const [recent] = await db
      .select({ value: count() })
      .from(siteAnalytics)
      .where(
        and(
          eq(siteAnalytics.visitorId, body.visitorId),
          gte(siteAnalytics.createdAt, new Date(Date.now() - 600000)),
        ),
      );
    if (recent.value >= 120) return new Response(null, { status: 429 });
    await db
      .insert(siteAnalytics)
      .values({ id: body.id, visitorId: body.visitorId, path, kind: "page_view" })
      .onConflictDoNothing();
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
