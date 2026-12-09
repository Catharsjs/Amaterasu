import { securityDeniedResponse } from "../../../lib/security-log";
import { readMultipartBody, readRequestBytes, RequestBodyError } from "../../../lib/request-body";
import { requireAdminSecurity } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { storeOwnedMedia } from "../../../lib/cms/owned-media";
import { safeImage } from "../../../lib/cms/safe-image";
import { getCurrentUser } from "../../../lib/auth";
import { isOwner, effectiveRole, canManageSection } from "../../../lib/access";
import { canManageContent } from "../../../lib/cms/config";
import { validateSocialSvg } from "../../../lib/cms/social-svg";
import { validNewsImageSize } from "../../../lib/cms/news-blocks";
import { imageDimensions } from "../../../lib/cms/image-dimensions";
import { newsVideoTypes, newsVideoLimit, newsImageLimit } from "../../../lib/cms/news-media";
import { mediaUploadBodyTimeoutMs } from "../../../lib/upload-policy";
import { limitApiRequest } from "../../../lib/auth-request";
export async function POST(request: Request) {
  const response = await uploadMedia(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

async function uploadMedia(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Некоректне джерело запиту." },
      { status: 403 },
      "/api/admin/media",
      true,
    );
  const user = await getCurrentUser();
  if (!user || !canManageContent(user, isOwner(user.email)))
    return await securityDeniedResponse(
      { error: "Доступ заборонено." },
      { status: 403 },
      "/api/admin/media",
      false,
    );
  // This route bypasses Next Proxy's body buffering, so enforce its own budget.
  const blocked = await limitApiRequest(request, "upload");
  if (blocked) return blocked;
  const startedAt = Date.now();
  const contentLength = request.headers.get("content-length");
  console.info("Media upload received", {
    contentLength: contentLength === null ? undefined : Number(contentLength),
  });
  try {
    const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    const binaryVideo = contentType && newsVideoTypes.includes(contentType);
    if (binaryVideo && request.headers.get("x-upload-purpose") !== "news-block")
      return new Response(null, { status: 400 });
    // Videos arrive as binary, avoiding multipart parsing and proxy body copies.
    // Keep multipart for existing image/SVG callers.
    const form = binaryVideo
      ? new FormData()
      : await readMultipartBody(request, 53477376, mediaUploadBodyTimeoutMs);
    if (binaryVideo) {
      if (!canManageSection(effectiveRole(user.email, user.role), "news"))
        return new Response(null, { status: 403 });
      const bytes = await readRequestBytes(request, newsVideoLimit, mediaUploadBodyTimeoutMs);
      if (request.signal.aborted) throw new RequestBodyError(408);
      const declaredSize = request.headers.get("content-length");
      if (declaredSize !== null && Number(declaredSize) !== bytes.byteLength)
        throw new RequestBodyError(400);
      form.set("purpose", "news-block");
      form.set("file", new File([bytes], "video", { type: contentType }));
    }
    const file = form.get("file"),
      social = form.get("purpose") === "social",
      newsBlock = form.get("purpose") === "news-block",
      video = file instanceof File && newsBlock && newsVideoTypes.includes(file.type);
    if (newsBlock && !canManageSection(effectiveRole(user.email, user.role), "news"))
      return await securityDeniedResponse(
        { error: "Доступ заборонено." },
        { status: 403 },
        "/api/admin/media",
        false,
      );
    if (social && !canManageSection(effectiveRole(user.email, user.role), "settings"))
      return await securityDeniedResponse(
        { error: "Доступ заборонено." },
        { status: 403 },
        "/api/admin/media",
        false,
      );
    const limit = video ? newsVideoLimit : social ? 5 * 1024 * 1024 : newsImageLimit;
    if (file instanceof File && file.size > limit)
      return Response.json(
        { error: `Файл завеликий. Максимальний розмір — ${limit / 1024 / 1024} МБ.` },
        { status: 413 },
      );
    if (!(file instanceof File) || file.size < 12)
      return Response.json(
        {
          error: social
            ? "Оберіть SVG до 5 МБ."
            : video
              ? "Оберіть MP4 або WebM до 50 МБ."
              : "Оберіть JPG, PNG або WebP до 10 МБ.",
        },
        { status: 400 },
      );
    if (social) {
      if (!/\.svg$/i.test(file.name) || file.type !== "image/svg+xml")
        return Response.json({ error: "Оберіть SVG до 5 МБ." }, { status: 400 });
      let svg: string;
      try {
        svg = validateSocialSvg(await file.text());
      } catch (error) {
        if (error instanceof RequestBodyError) return error.response();
        return Response.json(
          { error: error instanceof Error ? error.message : "Некоректний SVG." },
          { status: 400 },
        );
      }
      return Response.json({ url: await storeOwnedMedia(svg, "svg", user) });
    }
    const b = Buffer.from(await file.arrayBuffer());
    if (video) {
      const mp4 =
        file.type === "video/mp4" &&
        b.toString("ascii", 4, 8) === "ftyp" &&
        /^(isom|iso[2-9]|mp4[12]|avc1|M4V |dash)$/.test(b.toString("ascii", 8, 12));
      const webm =
        file.type === "video/webm" &&
        b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
        b.subarray(0, 4096).includes(Buffer.from("webm"));
      if (!mp4 && !webm)
        return Response.json(
          { error: "Некоректний формат відео. Оберіть MP4 або WebM." },
          { status: 400 },
        );
      if (request.signal.aborted) throw new RequestBodyError(408);
      const url = await storeOwnedMedia(b, mp4 ? "mp4" : "webm", user);
      console.info("Media upload stored", { bytes: b.length, elapsedMs: Date.now() - startedAt });
      return Response.json({ url });
    }
    const ext =
      file.type === "image/png" &&
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        ? "png"
        : file.type === "image/jpeg" && b[0] === 255 && b[1] === 216 && b[2] === 255
          ? "jpg"
          : file.type === "image/webp" &&
              b.toString("ascii", 0, 4) === "RIFF" &&
              b.toString("ascii", 8, 12) === "WEBP"
            ? "webp"
            : null;
    if (!ext) return Response.json({ error: "Некоректний формат зображення." }, { status: 400 });
    if (form.get("purpose") === "news-block") {
      if (!canManageSection(effectiveRole(user.email, user.role), "news"))
        return await securityDeniedResponse(
          { error: "Доступ заборонено." },
          { status: 403 },
          "/api/admin/media",
          false,
        );
      const size = imageDimensions(b, ext);
      if (!size || !validNewsImageSize(size.width, size.height))
        return Response.json(
          { error: "Фото: від 320 до 3840 px по кожній стороні. Пропорції — від 1:3 до 3:1." },
          { status: 400 },
        );
    }
    const raster = await safeImage(b, ext);
    return Response.json({ url: await storeOwnedMedia(raster.bytes, ext, user) });
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error ? String(error.code) : undefined;
    console.error("Media upload failed", {
      status: error instanceof RequestBodyError ? error.status : 500,
      code: code && /^[A-Z0-9_]{1,40}$/.test(code) ? code : undefined,
      elapsedMs: Date.now() - startedAt,
    });
    if (error instanceof RequestBodyError) return error.response();
    return Response.json({ error: "Не вдалося завантажити файл." }, { status: 500 });
  }
}
