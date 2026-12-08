import "server-only";
import { cache } from "react";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { newsPosts, siteContent } from "../../../db/schema";
import { socialDefaults } from "./social-defaults";
import { publicSliderRecord } from "./partner-slider-layout";
import type { ContentRecord } from "./config";
import type { NewsPost } from "../../news/news-data";

export async function readPublicContent(): Promise<{ records: ContentRecord[]; preview: boolean }> {
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true")
    return { records: socialDefaults, preview: true };
  const rows = await getDb()
    .select()
    .from(siteContent)
    .where(eq(siteContent.visible, true))
    .orderBy(asc(siteContent.sortOrder), asc(siteContent.id));
  return {
    records: rows.map((row) =>
      publicSliderRecord({ ...row, updatedAt: row.updatedAt.toISOString() }),
    ),
    preview: false,
  };
}

export const readPublicNews = cache(async (): Promise<NewsPost[]> => {
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true") return [];
  const rows = await getDb()
    .select({
      id: newsPosts.id,
      slug: newsPosts.slug,
      category: newsPosts.category,
      titleUk: newsPosts.titleUk,
      titleEn: newsPosts.titleEn,
      excerptUk: newsPosts.excerptUk,
      excerptEn: newsPosts.excerptEn,
      bodyUk: newsPosts.bodyUk,
      bodyEn: newsPosts.bodyEn,
      imageUrl: newsPosts.imageUrl,
      sourceUrl: newsPosts.sourceUrl,
      sourceName: newsPosts.sourceName,
      reactions: newsPosts.reactions,
      comments: newsPosts.comments,
      publishedAt: newsPosts.publishedAt,
    })
    .from(newsPosts)
    .where(and(eq(newsPosts.status, "published"), eq(newsPosts.publishWebsite, true)))
    .orderBy(desc(newsPosts.publishedAt), desc(newsPosts.id));
  return rows.map((row) => ({ ...row, publishedAt: row.publishedAt?.toISOString() ?? null }));
});
