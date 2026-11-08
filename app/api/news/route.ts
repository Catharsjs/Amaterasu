import { readPublicNews } from "../../lib/cms/public-data";

export async function GET() {
  try {
    return Response.json({ posts: await readPublicNews() });
  } catch {
    return Response.json({ posts: [] }, { status: 503 });
  }
}
