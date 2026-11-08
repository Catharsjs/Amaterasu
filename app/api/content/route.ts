import { asc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { siteContent } from "../../../db/schema";
import { socialDefaults } from "../../lib/cms/social-defaults";
import { publicSliderRecord } from "../../lib/cms/partner-slider-layout";
export const dynamic = "force-dynamic";
export async function GET() {
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true")
    return Response.json(
      { records: socialDefaults, preview: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  try {
    const rows = await getDb()
      .select()
      .from(siteContent)
      .where(eq(siteContent.visible, true))
      .orderBy(asc(siteContent.sortOrder), asc(siteContent.id));
    return Response.json(
      {
        records: rows.map((row) =>
          publicSliderRecord({ ...row, updatedAt: row.updatedAt.toISOString() }),
        ),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Content read failed", error);
    return Response.json({ error: "Контент тимчасово недоступний." }, { status: 503 });
  }
}
