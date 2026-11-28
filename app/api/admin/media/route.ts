import { readMultipartBody, RequestBodyError } from "../../../lib/request-body";
import { requireAdminSecurity } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { getCurrentUser } from "../../../lib/auth";
import { isOwner, effectiveRole, canManageSection } from "../../../lib/access";
import { canManageContent } from "../../../lib/cms/config";
import { validateSocialSvg } from "../../../lib/cms/social-svg";
import { validNewsImageSize } from "../../../lib/cms/news-blocks";
import { imageDimensions } from "../../../lib/cms/image-dimensions";
import { newsVideoTypes, newsVideoLimit } from "../../../lib/cms/news-media";
import { mediaUploadBodyTimeoutMs } from "../../../lib/upload-policy";
export async function POST(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || !canManageContent(user, isOwner(user.email)))
    return Response.json({ error: "Доступ заборонено." }, { status: 403 });
  try {
    const form = await readMultipartBody(request, 53477376, mediaUploadBodyTimeoutMs),
      file = form.get("file"),
      social = form.get("purpose") === "social",
      newsBlock = form.get("purpose") === "news-block",
      video = file instanceof File && newsBlock && newsVideoTypes.includes(file.type);
    if (newsBlock && !canManageSection(effectiveRole(user.email, user.role), "news"))
      return Response.json({ error: "Доступ заборонено." }, { status: 403 });
    if (social && !canManageSection(effectiveRole(user.email, user.role), "settings"))
      return Response.json({ error: "Доступ заборонено." }, { status: 403 });
    if (
      !(file instanceof File) ||
      file.size < 12 ||
      file.size > (video ? newsVideoLimit : 5 * 1024 * 1024)
    )
      return Response.json(
        {
          error: social
            ? "Оберіть SVG до 5 МБ."
            : video
              ? "Оберіть MP4 або WebM до 50 МБ."
              : "Оберіть JPG, PNG або WebP до 5 МБ.",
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
      const name = `${randomUUID()}.svg`,
        root = path.join(process.cwd(), "data", "uploads", "content");
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, name), svg, { flag: "wx" });
      return Response.json({ url: `/api/media/${name}` });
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
      const name = `${randomUUID()}.${mp4 ? "mp4" : "webm"}`;
      const root = path.join(process.cwd(), "data", "uploads", "content");
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, name), b, { flag: "wx" });
      return Response.json({ url: `/api/media/${name}` });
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
        return Response.json({ error: "Доступ заборонено." }, { status: 403 });
      const size = imageDimensions(b, ext);
      if (!size || !validNewsImageSize(size.width, size.height))
        return Response.json(
          { error: "Фото: від 320 до 3840 px по кожній стороні. Пропорції — від 1:3 до 3:1." },
          { status: 400 },
        );
    }
    const name = `${randomUUID()}.${ext}`,
      root = path.join(process.cwd(), "data", "uploads", "content");
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, name), b, { flag: "wx" });
    return Response.json({ url: `/api/media/${name}` });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error(error);
    return Response.json({ error: "Не вдалося завантажити файл." }, { status: 500 });
  }
}
