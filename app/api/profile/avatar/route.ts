import { securityDeniedResponse } from "../../../lib/security-log";
import { storeOwnedMedia } from "../../../lib/cms/owned-media";
import { safeImage } from "../../../lib/cms/safe-image";
import { consume, limitApiRequest } from "../../../lib/auth-request";
import { readMultipartBody, RequestBodyError } from "../../../lib/request-body";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCurrentUser } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";

export const runtime = "nodejs";

const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const signatures: Record<string, (bytes: Uint8Array) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/webp": (b) =>
    String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...b.slice(8, 12)) === "WEBP",
};

function uploadRoot() {
  return path.join(process.cwd(), "data", "uploads");
}

function safeAvatarPath(key: string) {
  if (!/^avatars\/(?:\d+|[a-f0-9-]{36})\.(jpg|png|webp)$/.test(key)) return null;
  return path.join(uploadRoot(), key);
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  if (!user.avatarKey) return new Response(null, { status: 404 });
  const avatarPath = safeAvatarPath(user.avatarKey);
  if (!avatarPath) return new Response(null, { status: 404 });
  try {
    const bytes = await readFile(avatarPath);
    const contentType = user.avatarKey.endsWith(".png")
      ? "image/png"
      : user.avatarKey.endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
    return new Response(bytes, {
      headers: {
        "content-type": contentType,
        "cache-control": "private, no-cache",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return new Response(null, { status: 404 });
  }
}

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Некоректне джерело запиту." },
      { status: 403 },
      "/api/profile/avatar",
      true,
    );
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const blocked =
      (await limitApiRequest(request, "upload")) || (await consume("upload", "email", user.email));
    if (blocked) return blocked;
    const form = await readMultipartBody(request, 6291456);
    const file = form.get("avatar");
    if (!(file instanceof File))
      return Response.json({ error: "Файл не вибрано." }, { status: 400 });
    const extension = allowedTypes.get(file.type);
    if (!extension)
      return Response.json({ error: "Дозволені лише JPG, PNG або WEBP." }, { status: 415 });
    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      return Response.json({ error: "Зображення має бути не більше 5 МБ." }, { status: 413 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!signatures[file.type]?.(bytes))
      return Response.json({ error: "Формат зображення не підтверджено." }, { status: 415 });

    const clean = await safeImage(bytes, extension as "png" | "jpg" | "webp");
    const relativeKey = await storeOwnedMedia(
      clean.bytes,
      extension as "png" | "jpg" | "webp",
      user,
      "avatars",
    );
    return Response.json({ avatarKey: relativeKey });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    console.error("Avatar upload failed");
    return Response.json({ error: "Не вдалося завантажити аватарку." }, { status: 500 });
  }
}
