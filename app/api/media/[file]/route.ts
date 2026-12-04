import { stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp|svg|mp4|webm)$/.test(file))
    return new Response(null, { status: 404 });
  try {
    if (/\.(mp4|webm)$/.test(file)) {
      const filename = path.join(process.cwd(), "data", "uploads", "content", file);
      const { size } = await stat(filename);
      const headers = new Headers({
        "Content-Type": file.endsWith("mp4") ? "video/mp4" : "video/webm",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Accept-Ranges": "bytes",
      });
      let start = 0,
        end = size - 1;
      const range = request.headers.get("range");
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (match && (match[1] || match[2])) {
          start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
          end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
        }
        if (
          !match ||
          (!match[1] && !match[2]) ||
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start > end ||
          start >= size ||
          (match[1] === "" && Number(match[2]) === 0)
        ) {
          headers.set("Content-Range", `bytes */${size}`);
          return new Response(null, { status: 416, headers });
        }
        headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
      }
      headers.set("Content-Length", String(end - start + 1));
      const stream = createReadStream(filename, { start, end });
      return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
        status: range ? 206 : 200,
        headers,
      });
    }
    const filename = path.join(process.cwd(), "data", "uploads", "content", file);
    const { size } = await stat(filename);
    const stream = createReadStream(filename, { start: 0, end: size - 1 });
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": file.endsWith("svg")
          ? "image/svg+xml"
          : file.endsWith("png")
            ? "image/png"
            : file.endsWith("jpg")
              ? "image/jpeg"
              : "image/webp",
        "Content-Length": String(size),
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'none'",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
