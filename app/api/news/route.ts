import { readPublicNews } from "../../lib/cms/public-data";

export async function GET() {
  try {
    return Response.json({
      posts: await readPublicNews(),
      preview: process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true",
    });
  } catch {
    return Response.json({ posts: [] }, { status: 503 });
  }
}
