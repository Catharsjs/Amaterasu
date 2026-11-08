import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "../../../db";
import { newsPosts } from "../../../db/schema";

export async function GET() {
  try {
    const db = await getDb();
    const posts = await db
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

    return NextResponse.json({ posts });
  } catch {
    return NextResponse.json({ posts: [] });
  }
}
