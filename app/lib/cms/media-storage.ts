import { mkdir, writeFile, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

// Only complete files receive a public filename. Caddy cannot serve .part files.
export async function storeMedia(
  bytes: Uint8Array | string,
  extension: "png" | "jpg" | "webp" | "svg" | "mp4" | "webm",
) {
  const root = path.join(process.cwd(), "data", "uploads", "content");
  const name = `${randomUUID()}.${extension}`;
  const temporary = path.join(root, `${name}.part`);
  await mkdir(root, { recursive: true });
  try {
    await writeFile(temporary, bytes, { flag: "wx" });
    await rename(temporary, path.join(root, name));
  } finally {
    await unlink(temporary).catch(() => {});
  }
  return `/api/media/${name}`;
}
