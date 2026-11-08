import { readPublicContent } from "../../lib/cms/public-data";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return Response.json(await readPublicContent(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Content read failed", error);
    return Response.json({ error: "Контент тимчасово недоступний." }, { status: 503 });
  }
}
