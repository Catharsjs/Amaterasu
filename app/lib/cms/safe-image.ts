import "server-only";
import sharp from "sharp";
import { RequestBodyError } from "../request-body";

// Bound decoder memory, reject animation/truncation, strip EXIF/GPS and encode fresh pixels.
let active = 0;
export async function safeImage(bytes: Uint8Array, format: "png" | "jpg" | "webp", maximum = 8192) {
  if (active >= 2)
    throw new RequestBodyError(
      429,
      "Обробка зображень зайнята. Спробуйте ще раз за кілька секунд.",
    );
  active++;
  try {
    const decoder = sharp(Buffer.from(bytes), {
      failOn: "warning",
      limitInputPixels: 16_777_216,
      sequentialRead: true,
      animated: false,
    });
    const metadata = await decoder.metadata();
    const expected = format === "jpg" ? "jpeg" : format;
    if (
      metadata.format !== expected ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > maximum ||
      metadata.height > maximum ||
      (metadata.pages || 1) !== 1
    )
      throw new Error("Invalid raster image");
    const pipeline = decoder.rotate().timeout({ seconds: 10 });
    const { data, info } = await (
      format === "jpg"
        ? pipeline.jpeg({ quality: 90 })
        : format === "png"
          ? pipeline.png({ compressionLevel: 6 })
          : pipeline.webp({ quality: 90 })
    ).toBuffer({ resolveWithObject: true });
    if (data.length > 10 * 1024 * 1024) throw new RequestBodyError(413);
    return { bytes: data, width: info.width, height: info.height };
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    throw new RequestBodyError(
      400,
      "Зображення пошкоджене або має неприпустимий розмір чи формат.",
    );
  } finally {
    active--;
  }
}
