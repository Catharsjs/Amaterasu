import { getCurrentUser } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { consume, limitApiRequest } from "../../../lib/auth-request";
import { readRequestBytes, RequestBodyError } from "../../../lib/request-body";
import { imageDimensions } from "../../../lib/cms/image-dimensions";
import { storeOwnedMedia } from "../../../lib/cms/owned-media";
import { safeImage } from "../../../lib/cms/safe-image";
export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request)) return new Response(null, { status: 403 });
  try {
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 401 });
    const blocked =
      (await limitApiRequest(request, "upload")) || (await consume("upload", "email", user.email));
    if (blocked) return blocked;
    const formats = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
    const format = formats[request.headers.get("content-type") as keyof typeof formats];
    if (!format) return Response.json({ error: "Оберіть PNG, JPG або WebP." }, { status: 415 });
    const bytes = await readRequestBytes(request, 10 * 1024 * 1024);
    const b = Buffer.from(bytes);
    const signature =
      format === "png"
        ? b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : format === "jpg"
          ? b[0] === 255 && b[1] === 216 && b[2] === 255
          : b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";
    if (!signature)
      return Response.json({ error: "Некоректний формат зображення." }, { status: 400 });
    const size = imageDimensions(bytes, format);
    if (!size || size.width < 1 || size.height < 1 || size.width > 8192 || size.height > 8192)
      return Response.json({ error: "Некоректне зображення. Максимум 8192 px." }, { status: 400 });
    return Response.json(
      { url: await storeOwnedMedia((await safeImage(bytes, format)).bytes, format, user) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof RequestBodyError)
      return Response.json(
        { error: error.status === 413 ? "Файл завеликий. Максимум 10 МБ." : error.message },
        { status: error.status },
      );
    return Response.json({ error: "Не вдалося завантажити зображення." }, { status: 503 });
  }
}
