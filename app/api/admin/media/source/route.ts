import { requireAdminSecurity, getCurrentUser } from "../../../../lib/auth";
import { hasValidRequestOrigin } from "../../../../lib/request-origin";
import { canManageContent } from "../../../../lib/cms/config";
import { isOwner } from "../../../../lib/access";
import { readJsonBody, RequestBodyError } from "../../../../lib/request-body";
import { fetchRemoteImage } from "../../../../lib/cms/remote-image";
import { limitApiRequest } from "../../../../lib/auth-request";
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
    if (!user || !canManageContent(user, isOwner(user.email)))
      return new Response(null, { status: 403 });
  }
  const blocked = preview
    ? limitLocalContentPreview(request)
    : await limitApiRequest(request, "upload");
  if (blocked) return blocked;
  try {
    const body = await readJsonBody(request, 8192);
    if (typeof body.url !== "string") return new Response(null, { status: 400 });
    const { bytes, type } = await fetchRemoteImage(body.url, request.signal);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
      },
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return Response.json(
      {
        error:
          "Не вдалося відкрити зображення для обрізання. Перевірте посилання та розмір файлу (до 10 МБ).",
      },
      { status: 400 },
    );
  }
}
