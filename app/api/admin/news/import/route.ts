import { requireAdminSecurity, getCurrentUser } from "../../../../lib/auth";
import { effectiveRole, canManageSection } from "../../../../lib/access";
import { hasValidRequestOrigin } from "../../../../lib/request-origin";
import { limitApiRequest } from "../../../../lib/auth-request";
import { readJsonBody, RequestBodyError } from "../../../../lib/request-body";
import { ukrainianNewsImport } from "../../../../lib/cms/ukrainian-news-import";
import {
  isLocalContentPreview,
  limitLocalContentPreview,
} from "../../../../lib/local-content-preview";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request)) return new Response(null, { status: 403 });
  const preview = isLocalContentPreview(request);
  if (!preview) {
    const security = await requireAdminSecurity();
    if (security) return security;
    const user = await getCurrentUser();
    if (!user || !canManageSection(effectiveRole(user.email, user.role), "news"))
      return new Response(null, { status: 403 });
  }
  const blocked = preview
    ? limitLocalContentPreview(request)
    : await limitApiRequest(request, "news-import");
  if (blocked) return blocked;
  try {
    const input = await readJsonBody(request, 8192);
    if (typeof input.url !== "string" || input.url.length > 4096)
      throw new RequestBodyError(400, "Вкажіть HTTPS-посилання на новину.");
    const metadata = await ukrainianNewsImport(input.url, request.signal);
    if (
      !metadata.title &&
      !metadata.description &&
      !metadata.body &&
      !metadata.images.length &&
      !metadata.videos.length
    )
      throw new RequestBodyError(422, "На сторінці не знайдено даних для імпорту новини.");
    return Response.json({ metadata }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return Response.json(
      { error: "Не вдалося отримати новину. Перевірте посилання або спробуйте інше джерело." },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
