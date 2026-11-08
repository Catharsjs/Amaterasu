import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp|svg)$/.test(file)) return new Response(null, { status: 404 });
  try {
    const bytes = await readFile(path.join(process.cwd(), "data", "uploads", "content", file));
    return new Response(bytes, {
      headers: {
        "Content-Type": file.endsWith("svg")
          ? "image/svg+xml"
          : file.endsWith("png")
            ? "image/png"
            : file.endsWith("jpg")
              ? "image/jpeg"
              : "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'none'",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
