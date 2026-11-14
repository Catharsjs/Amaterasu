import type { ContentRecord } from "./config";
import type { NewsPost } from "../../news/news-data";
import { newsExcerpt } from "./news-excerpt";

export function previewNews(records: ContentRecord[]): NewsPost[] {
  return records
    .filter((record) => record.kind === "news" && record.visible)
    .map(({ id, data, updatedAt }) => ({
      id,
      slug: String(data.slug || `local-news-${id}`),
      category: String(data.category || "amaterasu"),
      titleUk: String(data.titleUk || data.name || ""),
      titleEn: String(data.titleEn || ""),
      bodyUk: String(data.bodyUk || ""),
      bodyEn: String(data.bodyEn || ""),
      excerptUk: String(data.excerptUk || newsExcerpt(String(data.bodyUk || ""))).slice(0, 220),
      excerptEn: newsExcerpt(String(data.bodyEn || "")),
      imageUrl: String(data.imageUrl || ""),
      reactions: 0,
      comments: 0,
      publishedAt: String(data.publishedAt || data.createdAt || updatedAt) || null,
    }))
    .sort(
      (a, b) =>
        (Date.parse(b.publishedAt || "") || 0) - (Date.parse(a.publishedAt || "") || 0) ||
        Math.abs(b.id) - Math.abs(a.id),
    );
}
